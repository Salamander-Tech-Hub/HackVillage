import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@backend/lib/db", () => ({
  prisma: {
    payoutRecipient: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    submission: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@backend/lib/paystack", () => ({
  isPaystackConfigured: vi.fn(),
  createPaystackClient: vi.fn(),
}));

const savedRow = {
  id: "rcp-1",
  userId: "user-1",
  method: "MPESA",
  accountRef: "254700000111",
  accountName: "Ada Smoke",
  bankCode: null,
  paystackRecipientCode: "stub_rcp_user-1",
  verifiedAt: new Date("2026-12-03T00:00:00.000Z"),
};

describe("upsertRecipient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("saves one account and returns the masked number", async () => {
    const { prisma } = await import("@backend/lib/db");
    const { isPaystackConfigured } = await import("@backend/lib/paystack");
    const { upsertRecipient } = await import("@backend/services/money/recipient.service");
    vi.mocked(isPaystackConfigured).mockReturnValue(false);
    vi.mocked(prisma.payoutRecipient.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.payoutRecipient.create).mockResolvedValue(savedRow as never);

    const saved = await upsertRecipient("user-1", {
      type: "MPESA",
      account: "254700000111",
      displayName: "Ada Smoke",
    });

    expect(saved.maskedAccount).toBe("254****111");
    expect(saved.verified).toBe(true);
    expect(prisma.payoutRecipient.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "user-1",
        accountRef: "254700000111",
        paystackRecipientCode: "stub_rcp_user-1",
      }),
    });
  });

  it("updates the existing account instead of creating another", async () => {
    const { prisma } = await import("@backend/lib/db");
    const { isPaystackConfigured } = await import("@backend/lib/paystack");
    const { upsertRecipient } = await import("@backend/services/money/recipient.service");
    vi.mocked(isPaystackConfigured).mockReturnValue(false);
    vi.mocked(prisma.payoutRecipient.findFirst).mockResolvedValue({ id: "rcp-1" } as never);
    vi.mocked(prisma.payoutRecipient.update).mockResolvedValue(savedRow as never);

    await upsertRecipient("user-1", {
      type: "MPESA",
      account: "254700000111",
      displayName: "Ada Smoke",
    });

    expect(prisma.payoutRecipient.update).toHaveBeenCalledOnce();
    expect(prisma.payoutRecipient.create).not.toHaveBeenCalled();
  });

  it("stores the Paystack recipient code when Paystack is configured", async () => {
    const { prisma } = await import("@backend/lib/db");
    const { createPaystackClient, isPaystackConfigured } = await import("@backend/lib/paystack");
    const { upsertRecipient } = await import("@backend/services/money/recipient.service");
    vi.mocked(isPaystackConfigured).mockReturnValue(true);
    vi.mocked(createPaystackClient).mockReturnValue({
      createTransferRecipient: vi.fn().mockResolvedValue({ recipientCode: "RCP_real" }),
    } as never);
    vi.mocked(prisma.payoutRecipient.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.payoutRecipient.create).mockResolvedValue({
      ...savedRow,
      paystackRecipientCode: "RCP_real",
    } as never);

    await upsertRecipient("user-1", {
      type: "MPESA",
      account: "254700000111",
      displayName: "Ada Smoke",
    });

    expect(prisma.payoutRecipient.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ paystackRecipientCode: "RCP_real" }),
    });
  });

  it("does not save the account when Paystack refuses it", async () => {
    const { prisma } = await import("@backend/lib/db");
    const { createPaystackClient, isPaystackConfigured } = await import("@backend/lib/paystack");
    const { upsertRecipient } = await import("@backend/services/money/recipient.service");
    vi.mocked(isPaystackConfigured).mockReturnValue(true);
    vi.mocked(createPaystackClient).mockReturnValue({
      createTransferRecipient: vi.fn().mockRejectedValue(new Error("Account could not be verified.")),
    } as never);

    await expect(
      upsertRecipient("user-1", {
        type: "MPESA",
        account: "254700000111",
        displayName: "Ada Smoke",
      }),
    ).rejects.toThrow(/could not be verified/i);
    expect(prisma.payoutRecipient.create).not.toHaveBeenCalled();
  });
});

describe("chooseSubmissionPayee", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lets a teammate choose the saved account", async () => {
    const { prisma } = await import("@backend/lib/db");
    const { chooseSubmissionPayee } = await import("@backend/services/money/recipient.service");
    vi.mocked(prisma.submission.findUnique).mockResolvedValue({
      id: "sub-1",
      isWinner: true,
      team: { members: [{ userId: "user-1" }] },
    } as never);
    vi.mocked(prisma.payoutRecipient.findUnique).mockResolvedValue({
      ...savedRow,
      userId: "user-1",
    } as never);
    vi.mocked(prisma.submission.update).mockResolvedValue({} as never);

    const payee = await chooseSubmissionPayee({
      submissionId: "sub-1",
      userId: "user-1",
      recipientId: "rcp-1",
    });

    expect(payee.maskedAccount).toBe("254****111");
    expect(prisma.submission.update).toHaveBeenCalledWith({
      where: { id: "sub-1" },
      data: { payoutRecipientId: "rcp-1" },
    });
  });

  it("refuses an account that is not on the team", async () => {
    const { prisma } = await import("@backend/lib/db");
    const { chooseSubmissionPayee } = await import("@backend/services/money/recipient.service");
    vi.mocked(prisma.submission.findUnique).mockResolvedValue({
      id: "sub-1",
      isWinner: true,
      team: { members: [{ userId: "user-1" }] },
    } as never);
    vi.mocked(prisma.payoutRecipient.findUnique).mockResolvedValue({
      ...savedRow,
      userId: "someone-else",
    } as never);

    await expect(
      chooseSubmissionPayee({
        submissionId: "sub-1",
        userId: "user-1",
        recipientId: "rcp-1",
      }),
    ).rejects.toThrow(/on the team/i);
    expect(prisma.submission.update).not.toHaveBeenCalled();
  });
});
