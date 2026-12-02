import { prisma } from "@backend/lib/db";
import { verifyPaystackSignature } from "@backend/lib/paystack";
import { applyVerifiedDeposit } from "@backend/services/money/escrow.service";
import { MoneyError } from "@backend/services/money/money";

export type ChargeSuccess = {
  eventId: string | null;
  reference: string;
  amountKes: number;
};

export function readChargeSuccess(payload: unknown): ChargeSuccess | null {
  if (!payload || typeof payload !== "object") return null;
  const body = payload as {
    event?: unknown;
    data?: {
      reference?: unknown;
      amount?: unknown;
      metadata?: { eventId?: unknown } | null;
    };
  };
  if (body.event !== "charge.success") return null;
  const data = body.data;
  if (!data || typeof data.reference !== "string" || typeof data.amount !== "number") {
    return null;
  }
  const eventId =
    data.metadata && typeof data.metadata.eventId === "string" ? data.metadata.eventId : null;
  return {
    eventId,
    reference: data.reference,
    amountKes: data.amount / 100,
  };
}

export async function confirmPaystackDeposit(rawBody: string, signature: string | null) {
  if (!verifyPaystackSignature(rawBody, signature)) {
    throw new MoneyError("FORBIDDEN", "Invalid Paystack signature.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    throw new MoneyError("PRECONDITION_FAILED", "Invalid Paystack payload.");
  }

  const charge = readChargeSuccess(payload);
  if (!charge) {
    return { status: "ignored" as const };
  }

  const vault = charge.eventId
    ? await prisma.escrowVault.findUnique({ where: { eventId: charge.eventId } })
    : await prisma.escrowVault.findFirst({ where: { paystackReference: charge.reference } });
  if (!vault) {
    throw new MoneyError("NOT_FOUND", "No prize deposit matches this payment.");
  }
  if (
    vault.state === "PRIZE_VAULT" ||
    vault.state === "PARTIAL_RELEASED" ||
    vault.state === "FULLY_RELEASED"
  ) {
    return { status: "already_verified" as const, eventId: vault.eventId };
  }
  if (Number(vault.amountKes) !== charge.amountKes) {
    throw new MoneyError("PRECONDITION_FAILED", "The payment amount does not match the prize pool.");
  }

  await applyVerifiedDeposit({
    eventId: vault.eventId,
    reference: charge.reference,
    amountKes: charge.amountKes,
  });
  return { status: "verified" as const, eventId: vault.eventId };
}
