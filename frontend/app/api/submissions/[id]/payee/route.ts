import { requireApiRole } from "@backend/lib/auth";
import { jsonError } from "@backend/lib/http-error";
import { chooseSubmissionPayee } from "@backend/services/money/recipient.service";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const schema = z.object({ recipientId: z.string().min(1) });

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const session = await requireApiRole("DEVELOPER");
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Choose a payout account." } },
        { status: 400 },
      );
    }
    const payee = await chooseSubmissionPayee({
      submissionId: params.id,
      userId: session.userId,
      recipientId: parsed.data.recipientId,
    });
    return NextResponse.json(payee);
  } catch (error) {
    return jsonError(error);
  }
}
