import { describe, expect, it } from "vitest";
import { attentionForEvent, type AttentionEvent } from "@backend/services/events/attention";

function event(overrides: Partial<AttentionEvent> = {}): AttentionEvent {
  return {
    id: "evt-1",
    title: "Nairobi Sprint",
    status: "LIVE",
    escrowState: "PRIZE_VAULT",
    submissionIds: [],
    winnerCount: 0,
    judgeIds: [],
    reviews: [],
    payoutStatuses: [],
    ...overrides,
  };
}

describe("organizer attention", () => {
  it("flags a deposit that is still pending", () => {
    expect(
      attentionForEvent(event({ status: "PENDING_ESCROW", escrowState: "PENDING_DEPOSIT" })),
    ).toMatchObject({ kind: "deposit", eventId: "evt-1" });
  });

  it("flags judging that is not finished", () => {
    const item = attentionForEvent(
      event({
        status: "JUDGING",
        submissionIds: ["sub-1"],
        judgeIds: ["judge-1"],
        reviews: [],
      }),
    );
    expect(item?.kind).toBe("judging");
    expect(item?.reason).toMatch(/three feedback points/i);
  });

  it("flags a closed event with a failed or unfinished payout", () => {
    expect(
      attentionForEvent(
        event({
          status: "CLOSED",
          escrowState: "PARTIAL_RELEASED",
          winnerCount: 1,
          payoutStatuses: ["FAILED"],
        }),
      )?.reason,
    ).toMatch(/failed/i);
    expect(
      attentionForEvent(
        event({ status: "CLOSED", escrowState: "PARTIAL_RELEASED", winnerCount: 1 }),
      )?.reason,
    ).toMatch(/not finished/i);
  });

  it("stays quiet once the vault is fully released", () => {
    expect(
      attentionForEvent(
        event({ status: "CLOSED", escrowState: "FULLY_RELEASED", winnerCount: 1, payoutStatuses: ["SUCCESS"] }),
      ),
    ).toBeNull();
  });
});
