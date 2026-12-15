import type { TrainingPlan } from "./training-plan-contract";
import type { AppData, PlannedSession } from "./types";
import { currentPlanSessions } from "./active-plan";
import { logicalActivityCredits } from "./logical-activity-accounting";
import { scheduleWeekCalendar } from "./schedule-week";
import { reviseSession } from "./rules";

export type ActiveSchedule = {
  source: TrainingPlan;
  activationId: string;
  effectiveDate: string;
};

export type WeekSwap = {
  week: number;
  from: string;
  to: string;
  moves: {
    id: string;
    title: string;
    from: string;
    to: string;
    revisionCount: number;
  }[];
};

export function isRearrangedRest(session: PlannedSession): boolean {
  return session.kind === "rest" && session.id.startsWith("rest:");
}

export function restPlaceholder(
  data: AppData,
  active: ActiveSchedule | null,
  week: number,
  date: string,
): PlannedSession | undefined {
  const day = active?.source.weeks
    .find((item) => item.number === week)
    ?.days.find((item) => item.date === date && item.kind === "rest");
  if (!active || !day || date < active.effectiveDate) return;
  const id = `rest:${active.activationId}:${day.id}`;
  if (data.sessions.some((session) => session.id === id)) return;
  return {
    id,
    sourceKey: id,
    week,
    originalDate: date,
    scheduledDate: date,
    originalDistanceMiles: null,
    plannedDistanceMiles: null,
    title: "Rest",
    kind: "rest",
    instructions: day.coachText.join("\n"),
    guidance: "",
    flexible: false,
    phase: "",
    status: "planned",
    revisions: [],
  };
}

export function previewWeekSwap(
  data: AppData,
  active: ActiveSchedule | null,
  week: number,
  from: string,
  to: string,
  today: string,
): WeekSwap | { error: string } {
  if (from === to) return { error: "Choose two different days." };
  if (from < today || to < today) return { error: "Past days are locked." };
  const sessions = currentPlanSessions(
    data,
    active?.activationId ?? null,
    active?.effectiveDate ?? null,
  );
  const source = active?.source.weeks.find((item) => item.number === week);
  const { bounds } = scheduleWeekCalendar(
    sessions.filter((item) => item.week === week),
    source,
    active?.source.calendar.weekStartsOn,
  );
  if (
    !bounds ||
    [from, to].some(
      (date) =>
        date < bounds.start ||
        date > bounds.end ||
        (active && date < active.effectiveDate),
    )
  ) {
    return { error: "Choose two dates in the active part of this week." };
  }
  const performed = new Set([
    ...data.activities
      .filter((item) => item.role !== "unrelated")
      .map((item) => item.plannedSessionId),
    ...data.journals.map((item) => item.sessionId),
    ...logicalActivityCredits(data.logicalActivities).map(
      (item) => item.plannedSessionId,
    ),
  ]);
  const moves: WeekSwap["moves"] = [];
  for (const [origin, destination] of [
    [from, to],
    [to, from],
  ]) {
    const group = sessions.filter(
      (session) => session.scheduledDate === origin,
    );
    const rest =
      group.length === 0
        ? restPlaceholder(data, active, week, origin)
        : undefined;
    if (rest) group.push(rest);
    if (!group.length)
      return {
        error: "A day needs a scheduled group or explicit Rest to swap.",
      };
    const members = new Set(group.map((session) => session.id));
    for (const session of group) {
      if (session.week !== week)
        return { error: "A session assigned to another week is locked here." };
      if (
        performed.has(session.id) ||
        (session.status !== "planned" && session.status !== "moved")
      ) {
        return { error: "Days with recorded outcomes or activity are locked." };
      }
      const move = resolveScheduleMove(sessions, active, session, destination);
      if ("error" in move) return move;
      if ([...move.sessionIds].some((id) => !members.has(id))) {
        return { error: "A linked workout group must stay together." };
      }
      moves.push({
        id: session.id,
        title: session.title,
        from: origin,
        to: destination,
        revisionCount: session.revisions.length,
      });
    }
  }
  return { week, from, to, moves };
}

export function applyWeekSwap(
  data: AppData,
  active: ActiveSchedule | null,
  expected: WeekSwap,
  today: string,
  changedAt: string,
): AppData | { error: string } {
  const current = previewWeekSwap(
    data,
    active,
    expected.week,
    expected.from,
    expected.to,
    today,
  );
  if ("error" in current) return current;
  if (JSON.stringify(current) !== JSON.stringify(expected)) {
    return { error: "The schedule changed. Preview the swap again." };
  }
  const byId = new Map(current.moves.map((move) => [move.id, move]));
  const ids = new Set(data.sessions.map((session) => session.id));
  const addedRest = current.moves.flatMap((move) => {
    const rest = ids.has(move.id)
      ? undefined
      : restPlaceholder(data, active, current.week, move.from);
    return rest ? [rest] : [];
  });
  return {
    ...data,
    sessions: [...data.sessions, ...addedRest].map((session) => {
      const move = byId.get(session.id);
      return move
        ? reviseSession(
            session,
            {
              scheduledDate: move.to,
              status: move.to === session.originalDate ? "planned" : "moved",
            },
            "Rearrange week",
            changedAt,
          )
        : session;
    }),
  };
}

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
