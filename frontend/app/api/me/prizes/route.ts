import { requireApiRole } from "@backend/lib/auth";
import { jsonError } from "@backend/lib/http-error";
import { listMyWinnerDuties } from "@backend/services/money/recipient.service";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const session = await requireApiRole("DEVELOPER");
    const prizes = await listMyWinnerDuties(session.userId);
    return NextResponse.json({ prizes });
  } catch (error) {
    return jsonError(error);
  }
}
