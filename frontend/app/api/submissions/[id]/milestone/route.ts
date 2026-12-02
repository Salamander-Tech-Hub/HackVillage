import { requireApiRole } from "@backend/lib/auth";
import { jsonError } from "@backend/lib/http-error";
import { submitMilestoneReport } from "@backend/services/money/milestone.service";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const schema = z.object({ reportUrl: z.string().trim().min(1) });

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const session = await requireApiRole("DEVELOPER");
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Enter a handover link." } },
        { status: 400 },
      );
    }
    const milestone = await submitMilestoneReport({
      submissionId: params.id,
      userId: session.userId,
      reportUrl: parsed.data.reportUrl,
    });
    return NextResponse.json(milestone);
  } catch (error) {
    return jsonError(error);
  }
}
