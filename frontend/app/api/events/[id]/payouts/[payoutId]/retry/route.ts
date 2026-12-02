import { requireApiRole } from "@backend/lib/auth";
import { jsonError } from "@backend/lib/http-error";
import { retryPayout } from "@backend/services/money/payout.service";
import { NextRequest, NextResponse } from "next/server";

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string; payoutId: string } },
) {
  try {
    const session = await requireApiRole("ORGANIZER");
    const payout = await retryPayout({
      payoutId: params.payoutId,
      eventId: params.id,
      actorId: session.userId,
      actorRole: session.role,
    });
    return NextResponse.json({
      id: payout.id,
      status: payout.status,
      failureReason: payout.failureReason,
      amountKes: Number(payout.amountKes),
    });
  } catch (error) {
    return jsonError(error);
  }
}
