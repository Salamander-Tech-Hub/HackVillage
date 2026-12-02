import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@backend/lib/db", () => ({
  prisma: {
    payout: {
      findUnique: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
    escrowVault: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@backend/services/payout", () => ({
  disburse: vi.fn(),
}));

vi.mock("@backend/services/money/ledger.service", () => ({
  writeLedgerEntry: vi.fn(),
}));

const failedPayout = {
  id: "pay-1",
  status: "FAILED",
  phase: "INSTANT_50" as const,
  amountKes: 50000,
  idempotencyKey: "evt-1:INSTANT_50:sub-1",
  escrowVaultId: "vault-1",
  submissionId: "sub-1",
  failureReason: "timeout",
  escrowVault: {
    id: "vault-1",
    eventId: "evt-1",
    event: { id: "evt-1", organizerId: "org-1" },
  },
  submission: {
    payoutRecipient: {
      userId: "user-1",
      method: "MPESA",
      accountRef: "254700000111",
      accountName: "Ada",
      paystackRecipientCode: "stub_rcp_user-1",
      verifiedAt: new Date("2026-12-01T00:00:00.000Z"),
    },
    team: { members: [{ userId: "user-1" }] },
  },
};

describe("payout retry", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes the ledger and releases the vault when the retry succeeds", async () => {
    const { prisma } = await import("@backend/lib/db");
    const { disburse } = await import("@backend/services/payout");
    const { writeLedgerEntry } = await import("@backend/services/money/ledger.service");
    const { retryPayout } = await import("@backend/services/money/payout.service");

    vi.mocked(prisma.payout.findUnique).mockResolvedValue(failedPayout as never);
    vi.mocked(disburse).mockResolvedValue({ ok: true, transferCode: "tr_1" });
    vi.mocked(writeLedgerEntry).mockResolvedValue({ txHash: "tx_1" } as never);
    vi.mocked(prisma.payout.update).mockResolvedValue({
      ...failedPayout,
      status: "SUCCESS",
      failureReason: null,
      ledgerTxHash: "tx_1",
    } as never);
    vi.mocked(prisma.payout.findMany).mockResolvedValue([{ status: "SUCCESS" }] as never);
    vi.mocked(prisma.escrowVault.findUnique).mockResolvedValue({
      id: "vault-1",
      state: "PRIZE_VAULT",
    } as never);

    const saved = await retryPayout({
      payoutId: "pay-1",
      eventId: "evt-1",
      actorId: "org-1",
      actorRole: "ORGANIZER",
    });

    expect(saved.status).toBe("SUCCESS");
    expect(writeLedgerEntry).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "INSTANT_50", amountKes: 50000, eventId: "evt-1" }),
    );
    expect(prisma.payout.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: "SUCCESS", ledgerTxHash: "tx_1", failureReason: null }),
      }),
    );
    expect(prisma.escrowVault.update).toHaveBeenCalledWith({
      where: { id: "vault-1" },
      data: { state: "PARTIAL_RELEASED" },
    });
  });

  it("keeps a failed retry failed and records the error", async () => {
    const { prisma } = await import("@backend/lib/db");
    const { disburse } = await import("@backend/services/payout");
    const { writeLedgerEntry } = await import("@backend/services/money/ledger.service");
    const { retryPayout } = await import("@backend/services/money/payout.service");

    vi.mocked(prisma.payout.findUnique).mockResolvedValue(failedPayout as never);
    vi.mocked(disburse).mockResolvedValue({
      ok: false,
      error: "Paystack down",
      fundsRemainLocked: true,
    });
    vi.mocked(prisma.payout.update).mockResolvedValue({
      ...failedPayout,
      status: "FAILED",
      failureReason: "Paystack down",
    } as never);

    const saved = await retryPayout({
      payoutId: "pay-1",
      eventId: "evt-1",
      actorId: "org-1",
      actorRole: "ORGANIZER",
    });

    expect(saved.status).toBe("FAILED");
    expect(saved.failureReason).toBe("Paystack down");
    expect(writeLedgerEntry).not.toHaveBeenCalled();
    expect(prisma.escrowVault.update).not.toHaveBeenCalled();
    expect(prisma.payout.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: "FAILED", failureReason: "Paystack down" },
      }),
    );
  });
});
