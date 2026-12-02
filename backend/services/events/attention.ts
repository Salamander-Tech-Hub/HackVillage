import { judgingReadiness } from "@backend/services/judging/judging";

export type AttentionKind = "deposit" | "judging" | "payout";

export type AttentionItem = {
  eventId: string;
  title: string;
  kind: AttentionKind;
  reason: string;
};

export type AttentionEvent = {
  id: string;
  title: string;
  status: string;
  escrowState: string | null;
  submissionIds: string[];
  winnerCount: number;
  judgeIds: string[];
  reviews: { submissionId: string; judgeId: string; points: string[] }[];
  payoutStatuses: string[];
};

export function attentionForEvent(event: AttentionEvent): AttentionItem | null {
  if (event.status === "PENDING_ESCROW" || event.escrowState === "PENDING_DEPOSIT") {
    return {
      eventId: event.id,
      title: event.title,
      kind: "deposit",
      reason: "Waiting on the prize deposit.",
    };
  }

  if (event.status === "JUDGING") {
    const readiness = judgingReadiness({
      submissionIds: event.submissionIds,
      assignedJudgeIds: event.judgeIds,
      reviews: event.reviews,
    });
    if (!readiness.complete) {
      return {
        eventId: event.id,
        title: event.title,
        kind: "judging",
        reason: readiness.reason,
      };
    }
  }

  if (event.status === "CLOSED" || event.status === "ARCHIVED") {
    if (event.payoutStatuses.some((status) => status === "FAILED")) {
      return {
        eventId: event.id,
        title: event.title,
        kind: "payout",
        reason: "A payout failed.",
      };
    }
    if (event.escrowState !== "FULLY_RELEASED" && (event.winnerCount > 0 || event.escrowState)) {
      return {
        eventId: event.id,
        title: event.title,
        kind: "payout",
        reason: "Prize payouts are not finished.",
      };
    }
  }

  return null;
}
