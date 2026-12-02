import { jsonError } from "@backend/lib/http-error";
import { MoneyError } from "@backend/services/money/money";
import { confirmPaystackDeposit } from "@backend/services/money/paystack-webhook";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const result = await confirmPaystackDeposit(rawBody, req.headers.get("x-paystack-signature"));
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof MoneyError && error.message === "Invalid Paystack signature.") {
      return NextResponse.json(
        { error: { code: error.code, message: error.message } },
        { status: 401 },
      );
    }
    return jsonError(error);
  }
}
