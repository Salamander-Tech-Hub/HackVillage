export class MoneyError extends Error {
  code: "NOT_FOUND" | "FORBIDDEN" | "PRECONDITION_FAILED" | "CONFLICT";

  constructor(code: MoneyError["code"], message: string) {
    super(message);
    this.name = "MoneyError";
    this.code = code;
  }
}

export function maskAccount(value: string): string {
  const compact = value.replace(/\s+/g, "");
  if (compact.length <= 4) {
    return "****";
  }
  return `${compact.slice(0, 3)}****${compact.slice(-3)}`;
}

export function phaseAmountKes(
  prizeAmountKes: number,
  phase: "INSTANT_50" | "MILESTONE_50",
): number {
  if (!(prizeAmountKes > 0)) {
    throw new MoneyError(
      "PRECONDITION_FAILED",
      "Each winner needs a prize amount before payout.",
    );
  }
  const instantKes = Math.floor(prizeAmountKes / 2);
  return phase === "INSTANT_50" ? instantKes : prizeAmountKes - instantKes;
}

export function assertRankedPrizeAmounts(
  prizePoolKes: number,
  winners: { submissionId: string; rank: number; amountKes: number }[],
): void {
  if (winners.length === 0) {
    throw new MoneyError("PRECONDITION_FAILED", "Select at least one winning submission.");
  }
  const ranks = new Set<number>();
  let sum = 0;
  for (const winner of winners) {
    if (!Number.isInteger(winner.rank) || winner.rank < 1 || winner.rank > winners.length) {
      throw new MoneyError(
        "PRECONDITION_FAILED",
        "Ranks must be 1 through the number of winners, with no duplicates.",
      );
    }
    if (ranks.has(winner.rank)) {
      throw new MoneyError(
        "PRECONDITION_FAILED",
        "Ranks must be 1 through the number of winners, with no duplicates.",
      );
    }
    ranks.add(winner.rank);
    if (!Number.isInteger(winner.amountKes) || winner.amountKes <= 0) {
      throw new MoneyError(
        "PRECONDITION_FAILED",
        "Each prize amount must be a positive whole number of shillings.",
      );
    }
    sum += winner.amountKes;
  }
  if (ranks.size !== winners.length || sum !== prizePoolKes) {
    throw new MoneyError(
      "PRECONDITION_FAILED",
      ranks.size !== winners.length
        ? "Ranks must be 1 through the number of winners, with no duplicates."
        : `Prize amounts must add up to the prize pool (${prizePoolKes} KES).`,
    );
  }
}

export function assertMilestonesApproved(
  winners: { title: string; approvedAt: Date | string | null }[],
): void {
  const waiting = winners.filter((winner) => !winner.approvedAt);
  if (waiting.length > 0) {
    throw new MoneyError(
      "PRECONDITION_FAILED",
      "Approve the handover for every winner before the milestone payout.",
    );
  }
}

export function splitPrizePool(amountKes: number, winnerCount: number): {
  instantKes: number;
  milestoneKes: number;
} {
  if (winnerCount < 1) {
    throw new MoneyError("PRECONDITION_FAILED", "Declare at least one winner before paying out.");
  }
  const share = Math.floor(amountKes / winnerCount);
  const instantKes = Math.floor(share / 2);
  return {
    instantKes,
    milestoneKes: share - instantKes,
  };
}
