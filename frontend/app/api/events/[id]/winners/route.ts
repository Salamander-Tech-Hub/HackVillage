import { requireApiRole } from "@backend/lib/auth";
import { jsonError } from "@backend/lib/http-error";
import { declareWinners } from "@backend/services/money/payout.service";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const schema = z.object({
  winners: z
    .array(
      z.object({
        submissionId: z.string().min(1),
        rank: z.number().int().positive(),
        amountKes: z.number().int().positive(),
      }),
    )
    .min(1),
});

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } },
) {
  try {
    const session = await requireApiRole("ORGANIZER");
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Set a rank and a prize amount for each winner." } },
        { status: 400 },
      );
    }
    const winners = await declareWinners({
      eventId: params.id,
      actorId: session.userId,
      actorRole: session.role,
      winners: parsed.data.winners,
    });
    return NextResponse.json({ winners });
  } catch (error) {
    return jsonError(error);
  }
}
