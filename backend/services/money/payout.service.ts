import { prisma } from "@backend/lib/db";
import { writeLedgerEntry } from "@backend/services/money/ledger.service";
import {
  assertMilestonesApproved,
  assertRankedPrizeAmounts,
  MoneyError,
  phaseAmountKes,
} from "@backend/services/money/money";
import { disburse } from "@backend/services/payout";

export async function listEventPayouts(input: {
  eventId: string;
  actorId: string;
  actorRole: string;
}) {
  const event = await prisma.event.findUnique({
    where: { id: input.eventId },
    include: { escrowVault: true },
  });
  if (!event) {
    throw new MoneyError("NOT_FOUND", "Event not found");
  }
  if (event.organizerId !== input.actorId && input.actorRole !== "ADMIN") {
    throw new MoneyError("FORBIDDEN", "You do not own this event");
  }
  if (!event.escrowVault) {
    return [];
  }

  const rows = await prisma.payout.findMany({
    where: { escrowVaultId: event.escrowVault.id },
    orderBy: { createdAt: "asc" },
    include: { submission: { select: { title: true } } },
  });

  return rows.map((row) => ({
    id: row.id,
    phase: row.phase,
    status: row.status,
    amountKes: Number(row.amountKes),
    submissionTitle: row.submission?.title ?? null,
    failureReason: row.failureReason,
    createdAt: row.createdAt.toISOString(),
  }));
}

export async function declareWinners(input: {
  eventId: string;
  actorId: string;
  actorRole: string;
  winners: { submissionId: string; rank: number; amountKes: number }[];
}) {
  const event = await prisma.event.findUnique({ where: { id: input.eventId } });
  if (!event) {
    throw new MoneyError("NOT_FOUND", "Event not found");
  }
  if (event.organizerId !== input.actorId && input.actorRole !== "ADMIN") {
    throw new MoneyError("FORBIDDEN", "You do not own this event");
  }
  if (event.status !== "JUDGING" && event.status !== "CLOSED") {
    throw new MoneyError("PRECONDITION_FAILED", "Winners can only be declared during judging or after close.");
  }
  assertRankedPrizeAmounts(Math.round(Number(event.prizePoolKes)), input.winners);

  const submissionIds = input.winners.map((winner) => winner.submissionId);
  const submissions = await prisma.submission.findMany({
    where: { eventId: event.id, id: { in: submissionIds } },
  });
  if (submissions.length !== submissionIds.length) {
    throw new MoneyError("NOT_FOUND", "One or more submissions were not found on this event.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.submission.updateMany({
      where: { eventId: event.id },
      data: { isWinner: false, winnerRank: null, prizeAmountKes: null },
    });
    await tx.submission.updateMany({
      where: { eventId: event.id, NOT: { id: { in: submissionIds } } },
      data: { payoutRecipientId: null },
    });
    for (const winner of input.winners) {
      await tx.submission.update({
        where: { id: winner.submissionId },
        data: {
          isWinner: true,
          winnerRank: winner.rank,
          prizeAmountKes: winner.amountKes,
        },
      });
    }
  });

  return prisma.submission.findMany({
    where: { eventId: event.id, isWinner: true },
    orderBy: { winnerRank: "asc" },
    select: { id: true, title: true, teamId: true, winnerRank: true, prizeAmountKes: true },
  });
}

export async function runPayoutPhase(input: {
  eventId: string;
  actorId: string;
  actorRole: string;
  phase: "INSTANT_50" | "MILESTONE_50";
}) {
  const event = await prisma.event.findUnique({
    where: { id: input.eventId },
    include: {
      escrowVault: true,
      submissions: {
        where: { isWinner: true },
        orderBy: { winnerRank: "asc" },
        include: {
          payoutRecipient: true,
          milestone: true,
          team: { include: { members: { select: { userId: true } } } },
        },
      },
    },
  });
  if (!event) {
    throw new MoneyError("NOT_FOUND", "Event not found");
  }
  if (event.organizerId !== input.actorId && input.actorRole !== "ADMIN") {
    throw new MoneyError("FORBIDDEN", "You do not own this event");
  }
  if (event.status !== "CLOSED") {
    throw new MoneyError("PRECONDITION_FAILED", "Payouts start only after the event is closed.");
  }
  if (!event.escrowVault || event.escrowVault.state === "PENDING_DEPOSIT") {
    throw new MoneyError("PRECONDITION_FAILED", "Prize vault must be verified before payouts.");
  }
  if (input.phase === "MILESTONE_50" && event.escrowVault.state !== "PARTIAL_RELEASED") {
    throw new MoneyError("PRECONDITION_FAILED", "Run the instant 50% payout before the milestone release.");
  }
  if (input.phase === "INSTANT_50" && event.escrowVault.state === "FULLY_RELEASED") {
    throw new MoneyError("PRECONDITION_FAILED", "This vault has already been fully released.");
  }

  const winners = event.submissions;
  if (input.phase === "MILESTONE_50") {
    assertMilestonesApproved(
      winners.map((submission) => ({
        title: submission.title,
        approvedAt: submission.milestone?.approvedAt ?? null,
      })),
    );
  }
  const results = [];

  for (const submission of winners) {
    const recipient = payableRecipient(submission);
    const amountKes = phaseAmountKes(Number(submission.prizeAmountKes ?? 0), input.phase);

    const idempotencyKey = `${event.id}:${input.phase}:${submission.id}`;
    const existing = await prisma.payout.findUnique({ where: { idempotencyKey } });
    if (existing?.status === "SUCCESS") {
      results.push(existing);
      continue;
    }

    const transfer = await disburse({
      idempotencyKey,
      amountKes,
      recipient: {
        type: recipient.method === "BANK" ? "bank" : "mpesa",
        accountRef: recipient.accountRef,
        name: recipient.accountName,
        recipientCode: recipient.paystackRecipientCode ?? undefined,
      },
      reason: input.phase,
    });

    if (!transfer.ok) {
      const failed = await prisma.payout.upsert({
        where: { idempotencyKey },
        create: {
          escrowVaultId: event.escrowVault.id,
          submissionId: submission.id,
          phase: input.phase,
          amountKes,
          idempotencyKey,
          status: "FAILED",
          failureReason: transfer.error,
        },
        update: { status: "FAILED", failureReason: transfer.error },
      });
      results.push(failed);
      continue;
    }

    const ledger = await writeLedgerEntry({
      escrowVaultId: event.escrowVault.id,
      eventId: event.id,
      kind: input.phase,
      amountKes,
      metadata: { submissionId: submission.id },
    });

    const saved = await prisma.payout.upsert({
      where: { idempotencyKey },
      create: {
        escrowVaultId: event.escrowVault.id,
        submissionId: submission.id,
        phase: input.phase,
        amountKes,
        idempotencyKey,
        paystackTransferCode: transfer.transferCode,
        ledgerTxHash: ledger.txHash,
        status: "SUCCESS",
      },
      update: {
        paystackTransferCode: transfer.transferCode,
        ledgerTxHash: ledger.txHash,
        failureReason: null,
        status: "SUCCESS",
      },
    });
    results.push(saved);
  }

  const allSucceeded = results.every((row) => row.status === "SUCCESS");
  if (allSucceeded) {
    await releaseVaultIfPhaseComplete(event.escrowVault.id, input.phase);
  }

  return {
    phase: input.phase,
    payouts: results.map((row) => ({
      id: row.id,
      status: row.status,
      amountKes: Number(row.amountKes),
      idempotencyKey: row.idempotencyKey,
      transferCode: row.paystackTransferCode,
    })),
  };
}

export async function retryPayout(input: {
  payoutId: string;
  eventId: string;
  actorId: string;
  actorRole: string;
}) {
  const payout = await prisma.payout.findUnique({
    where: { id: input.payoutId },
    include: {
      escrowVault: { include: { event: true } },
      submission: {
        include: {
          payoutRecipient: true,
          team: { include: { members: { select: { userId: true } } } },
        },
      },
    },
  });
  if (!payout || payout.escrowVault.eventId !== input.eventId) {
    throw new MoneyError("NOT_FOUND", "Payout not found");
  }
  const event = payout.escrowVault.event;
  if (event.organizerId !== input.actorId && input.actorRole !== "ADMIN") {
    throw new MoneyError("FORBIDDEN", "You do not own this event");
  }
  if (payout.status === "SUCCESS") {
    return payout;
  }

  const recipient = payout.submission ? chosenRecipient(payout.submission) : null;
  if (!recipient) {
    return prisma.payout.update({
      where: { id: payout.id },
      data: {
        status: "FAILED",
        failureReason: "Recipient is no longer available for retry.",
      },
    });
  }

  const transfer = await disburse({
    idempotencyKey: payout.idempotencyKey,
    amountKes: Number(payout.amountKes),
    recipient: {
      type: recipient.method === "BANK" ? "bank" : "mpesa",
      accountRef: recipient.accountRef,
      name: recipient.accountName,
      recipientCode: recipient.paystackRecipientCode ?? undefined,
    },
    reason: payout.phase,
  });

  if (!transfer.ok) {
    return prisma.payout.update({
      where: { id: payout.id },
      data: { status: "FAILED", failureReason: transfer.error },
    });
  }

  const ledger = await writeLedgerEntry({
    escrowVaultId: payout.escrowVaultId,
    eventId: event.id,
    kind: payout.phase,
    amountKes: Number(payout.amountKes),
    metadata: { submissionId: payout.submissionId, retry: true },
  });

  const saved = await prisma.payout.update({
    where: { id: payout.id },
    data: {
      status: "SUCCESS",
      failureReason: null,
      paystackTransferCode: transfer.transferCode,
      ledgerTxHash: ledger.txHash,
    },
  });
  await releaseVaultIfPhaseComplete(payout.escrowVaultId, payout.phase);
  return saved;
}

function chosenRecipient(submission: {
  payoutRecipient: {
    userId: string;
    method: string;
    accountRef: string;
    accountName: string;
    paystackRecipientCode: string | null;
    verifiedAt: Date | null;
  } | null;
  team: { members: { userId: string }[] };
}) {
  const recipient = submission.payoutRecipient;
  const memberIds = new Set(submission.team.members.map((member) => member.userId));
  if (
    !recipient?.paystackRecipientCode ||
    !recipient.verifiedAt ||
    !memberIds.has(recipient.userId)
  ) {
    return null;
  }
  return recipient;
}

function payableRecipient(submission: {
  payoutRecipient: {
    userId: string;
    method: string;
    accountRef: string;
    accountName: string;
    paystackRecipientCode: string | null;
    verifiedAt: Date | null;
  } | null;
  team: { members: { userId: string }[] };
}) {
  const recipient = chosenRecipient(submission);
  if (!recipient) {
    throw new MoneyError(
      "PRECONDITION_FAILED",
      "Every winning team needs a verified payout recipient before funds can move.",
    );
  }
  return recipient;
}

async function releaseVaultIfPhaseComplete(
  vaultId: string,
  phase: "INSTANT_50" | "MILESTONE_50",
) {
  const payouts = await prisma.payout.findMany({
    where: { escrowVaultId: vaultId, phase },
  });
  if (payouts.length === 0 || payouts.some((row) => row.status !== "SUCCESS")) {
    return;
  }
  const vault = await prisma.escrowVault.findUnique({ where: { id: vaultId } });
  if (!vault) return;
  if (phase === "INSTANT_50" && vault.state === "PRIZE_VAULT") {
    await prisma.escrowVault.update({
      where: { id: vaultId },
      data: { state: "PARTIAL_RELEASED" },
    });
  }
  if (phase === "MILESTONE_50" && vault.state === "PARTIAL_RELEASED") {
    await prisma.escrowVault.update({
      where: { id: vaultId },
      data: { state: "FULLY_RELEASED" },
    });
  }
}
