import { prisma } from "@backend/lib/db";
import { attentionForEvent, type AttentionItem } from "@backend/services/events/attention";

export async function listOrganizerAttention(organizerId: string): Promise<AttentionItem[]> {
  const events = await prisma.event.findMany({
    where: { organizerId },
    orderBy: { updatedAt: "desc" },
    include: {
      escrowVault: { include: { payouts: { select: { status: true } } } },
      judgeAssignments: { select: { judgeId: true } },
      submissions: {
        select: {
          id: true,
          isWinner: true,
          feedback: { select: { judgeId: true, points: true } },
        },
      },
    },
  });

  return events.flatMap((event) => {
    const item = attentionForEvent({
      id: event.id,
      title: event.title,
      status: event.status,
      escrowState: event.escrowVault?.state ?? null,
      submissionIds: event.submissions.map((submission) => submission.id),
      winnerCount: event.submissions.filter((submission) => submission.isWinner).length,
      judgeIds: event.judgeAssignments.map((assignment) => assignment.judgeId),
      reviews: event.submissions.flatMap((submission) =>
        submission.feedback.map((review) => ({
          submissionId: submission.id,
          judgeId: review.judgeId,
          points: review.points,
        })),
      ),
      payoutStatuses: event.escrowVault?.payouts.map((payout) => payout.status) ?? [],
    });
    return item ? [item] : [];
  });
}
