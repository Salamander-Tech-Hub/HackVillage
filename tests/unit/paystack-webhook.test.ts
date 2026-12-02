import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@backend/lib/db", () => ({
  prisma: {
    escrowVault: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("@backend/services/money/escrow.service", () => ({
  applyVerifiedDeposit: vi.fn(),
}));

describe("Paystack deposit webhook", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.PAYSTACK_SECRET_KEY = "sk_live_unit";
  });

  it("rejects a bad signature", async () => {
    const { confirmPaystackDeposit } = await import("@backend/services/money/paystack-webhook");
    await expect(confirmPaystackDeposit("{}", "nope")).rejects.toThrow(/signature/i);
  });

  it("verifies a signed charge and records the deposit", async () => {
    const { prisma } = await import("@backend/lib/db");
    const { applyVerifiedDeposit } = await import("@backend/services/money/escrow.service");
    vi.mocked(prisma.escrowVault.findUnique).mockResolvedValue({
      id: "vault-1",
      eventId: "evt-1",
      state: "PENDING_DEPOSIT",
      amountKes: 100000,
    } as never);
    vi.mocked(applyVerifiedDeposit).mockResolvedValue({} as never);

    const { confirmPaystackDeposit } = await import("@backend/services/money/paystack-webhook");
    const body = JSON.stringify({
      event: "charge.success",
      data: {
        reference: "prize_evt-1",
        amount: 10_000_000,
        metadata: { eventId: "evt-1" },
      },
    });
    const signature = createHmac("sha512", "sk_live_unit").update(body).digest("hex");
    await expect(confirmPaystackDeposit(body, signature)).resolves.toEqual({
      status: "verified",
      eventId: "evt-1",
    });
    expect(applyVerifiedDeposit).toHaveBeenCalledWith({
      eventId: "evt-1",
      reference: "prize_evt-1",
      amountKes: 100000,
    });
  });
});
