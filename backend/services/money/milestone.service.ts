import { prisma } from "@backend/lib/db";
import { MoneyError } from "@backend/services/money/money";

export async function submitMilestoneReport(input: {
  submissionId: string;
  userId: string;
  reportUrl: string;
}) {
  const submission = await loadWinningSubmission(input.submissionId);
  assertTeamMember(submission, input.userId);
  if (submission.milestone?.approvedAt) {
    throw new MoneyError("PRECONDITION_FAILED", "This handover is already approved.");
  }

  const reportUrl = assertReportUrl(input.reportUrl);
  const milestone = submission.milestone
    ? await prisma.milestone.update({
        where: { id: submission.milestone.id },
        data: { reportUrl, submittedAt: new Date(), approvedAt: null, approvedById: null },
      })
    : await prisma.milestone.create({
        data: {
          submissionId: submission.id,
          reportUrl,
          submittedAt: new Date(),
        },
      });

  return toMilestone(milestone);
}

export async function approveMilestone(input: {
  eventId: string;
  submissionId: string;
  actorId: string;
  actorRole: string;
}) {
  const submission = await loadWinningSubmission(input.submissionId);
  if (submission.eventId !== input.eventId) {
    throw new MoneyError("NOT_FOUND", "Submission not found");
  }
  if (submission.event.organizerId !== input.actorId && input.actorRole !== "ADMIN") {
    throw new MoneyError("FORBIDDEN", "You do not own this event");
  }
  if (!submission.milestone?.reportUrl) {
    throw new MoneyError("PRECONDITION_FAILED", "The team has not submitted a handover yet.");
  }

  const milestone = await prisma.milestone.update({
    where: { id: submission.milestone.id },
    data: { approvedById: input.actorId, approvedAt: new Date() },
  });
  return toMilestone(milestone);
}

function assertReportUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new MoneyError("PRECONDITION_FAILED", "Enter a valid handover link.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new MoneyError("PRECONDITION_FAILED", "Enter a valid handover link.");
  }
  return url.toString();
}

async function loadWinningSubmission(submissionId: string) {
  const submission = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: { event: true, milestone: true, team: { include: { members: true } } },
  });
  if (!submission || !submission.isWinner) {
    throw new MoneyError("NOT_FOUND", "Winning submission not found");
  }
  return submission;
}

function assertTeamMember(
  submission: { team: { members: { userId: string }[] } },
  userId: string,
) {
  if (!submission.team.members.some((member) => member.userId === userId)) {
    throw new MoneyError("FORBIDDEN", "Only a member of the winning team can submit the handover.");
  }
}

function toMilestone(milestone: {
  id: string;
  submissionId: string;
  reportUrl: string | null;
  submittedAt: Date | null;
  approvedAt: Date | null;
}) {
  return {
    id: milestone.id,
    submissionId: milestone.submissionId,
    reportUrl: milestone.reportUrl,
    submittedAt: milestone.submittedAt?.toISOString() ?? null,
    approvedAt: milestone.approvedAt?.toISOString() ?? null,
  };
}
