import { requireApiRole } from "@backend/lib/auth";
import { jsonError } from "@backend/lib/http-error";
import { getRecipient, upsertRecipient } from "@backend/services/money/recipient.service";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const schema = z
  .object({
    type: z.enum(["MPESA", "BANK"]),
    account: z.string().trim().min(6).max(32),
    displayName: z.string().trim().min(1).max(80),
    bankCode: z.string().trim().min(1).max(20).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.type === "BANK" && !value.bankCode) {
      ctx.addIssue({ code: "custom", message: "Enter the bank code.", path: ["bankCode"] });
    }
  });

export async function GET() {
  try {
    const session = await requireApiRole("DEVELOPER");
    const recipient = await getRecipient(session.userId);
    return NextResponse.json({ recipient });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await requireApiRole("DEVELOPER");
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: { code: "VALIDATION_ERROR", message: "Enter the account that should receive a prize." } },
        { status: 400 },
      );
    }
    const recipient = await upsertRecipient(session.userId, parsed.data);
    return NextResponse.json({ recipient });
  } catch (error) {
    return jsonError(error);
  }
}
