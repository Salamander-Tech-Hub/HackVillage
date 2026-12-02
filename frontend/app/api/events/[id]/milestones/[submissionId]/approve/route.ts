import { requireApiRole } from "@backend/lib/auth";
import { jsonError } from "@backend/lib/http-error";
import { approveMilestone } from "@backend/services/money/milestone.service";
import { NextRequest, NextResponse } from "next/server";

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string; submissionId: string } },
) {
  try {
    const session = await requireApiRole("ORGANIZER");
    const milestone = await approveMilestone({
      eventId: params.id,
      submissionId: params.submissionId,
      actorId: session.userId,
      actorRole: session.role,
    });
    return NextResponse.json(milestone);
  } catch (error) {
    return jsonError(error);
  }
}
