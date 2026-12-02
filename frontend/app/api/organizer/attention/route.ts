import { requireApiRole } from "@backend/lib/auth";
import { jsonError } from "@backend/lib/http-error";
import { listOrganizerAttention } from "@backend/services/events/attention.service";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const session = await requireApiRole("ORGANIZER");
    const items = await listOrganizerAttention(session.userId);
    return NextResponse.json({ items });
  } catch (error) {
    return jsonError(error);
  }
}
