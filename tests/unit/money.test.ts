import { describe, expect, it } from "vitest";
import {
  assertMilestonesApproved,
  assertRankedPrizeAmounts,
  maskAccount,
  MoneyError,
  phaseAmountKes,
  splitPrizePool,
} from "@backend/services/money/money";

describe("money helpers", () => {
  it("masks account numbers", () => {
    expect(maskAccount("254700000123")).toBe("254****123");
  });

  it("splits a prize pool into instant and milestone halves per winner", () => {
    expect(splitPrizePool(500000, 1)).toEqual({ instantKes: 250000, milestoneKes: 250000 });
    expect(splitPrizePool(500000, 2)).toEqual({ instantKes: 125000, milestoneKes: 125000 });
  });

  it("requires ranked prize amounts to add up to the pool", () => {
    expect(() =>
      assertRankedPrizeAmounts(100000, [
        { submissionId: "a", rank: 1, amountKes: 70000 },
        { submissionId: "b", rank: 2, amountKes: 30000 },
      ]),
    ).not.toThrow();
    expect(() =>
      assertRankedPrizeAmounts(100000, [{ submissionId: "a", rank: 1, amountKes: 90000 }]),
    ).toThrow(MoneyError);
    expect(() =>
      assertRankedPrizeAmounts(100000, [
        { submissionId: "a", rank: 1, amountKes: 50000 },
        { submissionId: "b", rank: 1, amountKes: 50000 },
      ]),
    ).toThrow(/rank/i);
  });

  it("pays each winner their stored amount, split into the two phases", () => {
    expect(phaseAmountKes(70000, "INSTANT_50")).toBe(35000);
    expect(phaseAmountKes(70000, "MILESTONE_50")).toBe(35000);
    expect(phaseAmountKes(70001, "MILESTONE_50")).toBe(35001);
  });

  it("refuses the milestone payout until every handover is approved", () => {
    expect(() =>
      assertMilestonesApproved([
        { title: "One", approvedAt: null },
        { title: "Two", approvedAt: "2026-12-02T00:00:00.000Z" },
      ]),
    ).toThrow(/approve the handover/i);
    expect(() =>
      assertMilestonesApproved([{ title: "One", approvedAt: "2026-12-02T00:00:00.000Z" }]),
    ).not.toThrow();
  });
});
