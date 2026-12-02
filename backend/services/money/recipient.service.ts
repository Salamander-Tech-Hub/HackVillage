import { prisma } from "@backend/lib/db";
import { maskAccount, MoneyError } from "@backend/services/money/money";

export type RecipientInput = {
  type: "MPESA" | "BANK";
  account: string;
  displayName: string;
};

export type PublicRecipient = {
  id: string;
  type: "MPESA" | "BANK";
  displayName: string;
  maskedAccount: string;
  verified: boolean;
};

export async function upsertRecipient(
  userId: string,
  input: RecipientInput,
): Promise<PublicRecipient> {
  const account = input.account.trim();
  if (account.length < 6) {
    throw new MoneyError("PRECONDITION_FAILED", "Enter a valid payout account.");
  }

  const data = {
    method: input.type,
    accountRef: account,
    accountName: input.displayName.trim(),
    paystackRecipientCode: `stub_rcp_${userId}`,
    verifiedAt: new Date(),
  };
  const existing = await prisma.payoutRecipient.findFirst({ where: { userId } });
  const record = existing
    ? await prisma.payoutRecipient.update({ where: { id: existing.id }, data })
    : await prisma.payoutRecipient.create({ data: { userId, ...data } });

  return toPublicRecipient(record);
}

export async function getRecipient(userId: string): Promise<PublicRecipient | null> {
  const record = await prisma.payoutRecipient.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  return record ? toPublicRecipient(record) : null;
}

export async function chooseSubmissionPayee(input: {
  submissionId: string;
  userId: string;
  recipientId: string;
}) {
  const submission = await prisma.submission.findUnique({
    where: { id: input.submissionId },
    include: { team: { include: { members: true } } },
  });
  if (!submission || !submission.isWinner) {
    throw new MoneyError("NOT_FOUND", "Winning submission not found");
  }
  if (!submission.team.members.some((member) => member.userId === input.userId)) {
    throw new MoneyError("FORBIDDEN", "Only a member of the winning team can choose the payee.");
  }

  const recipient = await prisma.payoutRecipient.findUnique({ where: { id: input.recipientId } });
  const memberIds = new Set(submission.team.members.map((member) => member.userId));
  if (!recipient || !recipient.verifiedAt || !recipient.paystackRecipientCode || !memberIds.has(recipient.userId)) {
    throw new MoneyError(
      "PRECONDITION_FAILED",
      "Choose a verified payout account that belongs to someone on the team.",
    );
  }

  await prisma.submission.update({
    where: { id: submission.id },
    data: { payoutRecipientId: recipient.id },
  });
  return toPublicRecipient(recipient);
}

export async function listMyWinnerDuties(userId: string) {
  const submissions = await prisma.submission.findMany({
    where: { isWinner: true, team: { members: { some: { userId } } } },
    orderBy: { updatedAt: "desc" },
    include: {
      event: { select: { id: true, title: true } },
      milestone: true,
      payoutRecipient: true,
      team: {
        include: {
          members: {
            include: {
              user: { include: { payoutRecipients: { orderBy: { createdAt: "desc" } } } },
            },
          },
        },
      },
    },
  });

  return submissions.map((submission) => ({
    submissionId: submission.id,
    title: submission.title,
    eventId: submission.event.id,
    eventTitle: submission.event.title,
    payoutRecipientId: submission.payoutRecipientId,
    payee: submission.payoutRecipient ? toPublicRecipient(submission.payoutRecipient) : null,
    milestone: submission.milestone
      ? {
          reportUrl: submission.milestone.reportUrl,
          submittedAt: submission.milestone.submittedAt?.toISOString() ?? null,
          approvedAt: submission.milestone.approvedAt?.toISOString() ?? null,
        }
      : null,
    recipients: submission.team.members.flatMap((member) =>
      member.user.payoutRecipients
        .filter((recipient) => recipient.verifiedAt && recipient.paystackRecipientCode)
        .map((recipient) => ({
          ...toPublicRecipient(recipient),
          ownerName: member.user.name ?? member.user.email,
        })),
    ),
  }));
}

function toPublicRecipient(record: {
  id: string;
  method: string;
  accountName: string;
  accountRef: string;
  verifiedAt: Date | null;
}): PublicRecipient {
  return {
    id: record.id,
    type: record.method === "BANK" ? "BANK" : "MPESA",
    displayName: record.accountName,
    maskedAccount: maskAccount(record.accountRef),
    verified: Boolean(record.verifiedAt),
  };
}
