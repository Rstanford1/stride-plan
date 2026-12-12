import type { TrainingPlan } from "./training-plan-contract";
import type { PlannedSession } from "./types";

type ActiveSchedule = {
  source: TrainingPlan;
  activationId: string;
  effectiveDate: string;
};

export function resolveScheduleMove(
  sessions: PlannedSession[],
  active: ActiveSchedule | null,
  selected: PlannedSession,
  destination: string,
): { sessionIds: Set<string> } | { error: string } {
  if (!selected.sourceSessionId) {
    return { sessionIds: new Set([selected.id]) };
  }
  const prefix = active && `active:${active.activationId}:session:`;
  if (
    !active ||
    !prefix ||
    !selected.id.startsWith(prefix) ||
    selected.sourcePlanId !== active.source.manifest.planId ||
    selected.sourceVersionId !== active.source.manifest.versionId
  ) {
    return {
      error:
        "This session belongs to an earlier source plan and cannot be moved from the current plan.",
    };
  }
  const week = active.source.weeks.find((item) =>
    item.days.some((day) => day.id === selected.sourceDayId),
  );
  const day = week?.days.find((item) => item.id === selected.sourceDayId);
  const source = day?.sessions.find(
    (item) => item.id === selected.sourceSessionId,
  );
  if (!week || !day || !source) {
    return {
      error: "The plan source mapping is incomplete. No session was moved.",
    };
  }
  const primaryId =
    source.role === "double"
      ? source.primarySessionId
      : source.role === "main"
        ? source.id
        : undefined;
  const members = primaryId
    ? day.sessions.filter(
        (item) =>
          item.id === primaryId ||
          (item.role === "double" && item.primarySessionId === primaryId),
      )
    : [source];
  if (active.source.schemaVersion === "1.2") {
    for (const member of members) {
      if (
        member.schedulingPolicy === "fixed-date" &&
        destination !== day.date
      ) {
        return { error: `The source fixes ${member.title} to ${day.date}.` };
      }
      if (
        member.schedulingPolicy !== "fixed-date" &&
        (destination < week.startDate || destination > week.endDate)
      ) {
        return {
          error: `The source permits ${member.title} only within ${week.startDate}–${week.endDate}.`,
        };
      }
    }
  }
  if (destination < active.effectiveDate) {
    return {
      error: "Active-plan sessions cannot move before the activation date.",
    };
  }
  const sourceIds = new Set(members.map((member) => member.id));
  const sessionIds = new Set(
    sessions
      .filter(
        (session) =>
          session.id.startsWith(prefix) &&
          session.sourceDayId === day.id &&
          session.sourcePlanId === selected.sourcePlanId &&
          session.sourceVersionId === selected.sourceVersionId &&
          session.sourceSessionId &&
          sourceIds.has(session.sourceSessionId) &&
          !session.retiredAt,
      )
      .map((session) => session.id),
  );
  return { sessionIds };
}
