import { requireApiRole } from "@backend/lib/auth";
import { jsonError } from "@backend/lib/http-error";
import { removeJudge } from "@backend/services/judging/judging.service";
import { NextRequest, NextResponse } from "next/server";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string; judgeId: string } },
) {
  try {
    const session = await requireApiRole("ORGANIZER");
    await removeJudge(params.id, params.judgeId, session.userId, session.role);
    return NextResponse.json({ removed: true });
  } catch (error) {
    return jsonError(error);
  }
}
