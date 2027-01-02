import { includesDate, type Range } from "./seasons";
import type {
  Activity,
  JournalEntry,
  PlannedSession,
  SessionStatus,
  WeeklyMetrics,
} from "./types";
import type { LogicalActivityState } from "./logical-activity";
import {
  keptJournalIds,
  logicalActivityCredits,
  logicalSessionStatus,
} from "./logical-activity-accounting";

const outcomeTemplate = () => ({
  planned: 0,
  completed: 0,
  modified: 0,
  skipped: 0,
  moved: 0,
});

export function plannedMileageRange(
  sessions: PlannedSession[],
): { min: number; max: number } | null {
  let min = 0;
  let max = 0;
  for (const session of sessions) {
    const quantity = session.plannedDistance;
    if (!quantity && session.plannedDistanceMiles === null) return null;
    const divisor =
      quantity?.unit === "km"
        ? 1.609344
        : quantity?.unit === "m"
          ? 1609.344
          : 1;
    min += quantity
      ? (quantity.kind === "exact" ? quantity.value : quantity.min) / divisor
      : session.plannedDistanceMiles!;
    max += quantity
      ? (quantity.kind === "exact" ? quantity.value : quantity.max) / divisor
      : session.plannedDistanceMiles!;
  }
  return { min, max };
}

function knownPlannedMiles(sessions: PlannedSession[]): number | null {
  const range = plannedMileageRange(sessions);
  return range && range.min === range.max ? range.min : null;
}

export function recordedMilesForSession(
  sessionId: string,
  activities: Activity[],
  journals: JournalEntry[],
  logical?: LogicalActivityState,
  range?: Range,
): number | null {
  return sessionMileage(
    sessionId,
    activities,
    journals,
    logicalActivityCredits(logical),
    range,
  ).miles;
}

function sessionMileage(
  sessionId: string,
  activities: Activity[],
  journals: JournalEntry[],
  credits: ReturnType<typeof logicalActivityCredits>,
  range?: Range,
) {
  const ownedActivities = new Set(
    credits.flatMap((credit) => credit.fitActivityIds),
  );
  const ownedJournals = new Set(
    credits.flatMap((credit) => credit.manualSourceIds),
  );
  const keptJournals = keptJournalIds(credits);
  const attached = activities.filter(
    (activity) =>
      activity.plannedSessionId === sessionId && activity.role !== "unrelated",
  );
  const candidate =
    attached.length === 0
      ? journals.find(
          (entry) =>
            entry.sessionId === sessionId && !ownedJournals.has(entry.id),
        )
      : undefined;
  const fallback =
    candidate && includesDate(range, candidate.date) ? candidate : undefined;
  const distances = attached
    .filter(
      (activity) =>
        !ownedActivities.has(activity.id) &&
        includesDate(range, activity.occurredAt.slice(0, 10)),
    )
    .map((activity) => activity.distanceMiles);
  let incomplete =
    fallback?.durationSeconds != null && fallback.actualDistanceMiles == null;
  if (fallback?.actualDistanceMiles != null)
    distances.push(fallback.actualDistanceMiles);
  for (const entry of journals) {
    if (
      entry.sessionId === sessionId &&
      includesDate(range, entry.date) &&
      keptJournals.has(entry.id) &&
      !ownedJournals.has(entry.id) &&
      entry.id !== fallback?.id
    ) {
      if (entry.actualDistanceMiles != null)
        distances.push(entry.actualDistanceMiles);
      else if (entry.durationSeconds != null) incomplete = true;
    }
  }
  for (const credit of credits) {
    if (
      credit.plannedSessionId !== sessionId ||
      !includesDate(range, credit.assignedDate)
    )
      continue;
    if (credit.recorded.distanceMiles == null) incomplete = true;
    else distances.push(credit.recorded.distanceMiles);
  }
  return {
    incomplete,
    miles: distances.length
      ? distances.reduce((sum, miles) => sum + miles, 0)
      : null,
  };
}

export function actualMilesForSession(
  sessionId: string,
  activities: Activity[],
  journals: JournalEntry[],
  logical?: LogicalActivityState,
): number {
  return recordedMilesForSession(sessionId, activities, journals, logical) ?? 0;
}

export function countsAsFullyCompleted(status: SessionStatus): boolean {
  return status === "completed";
}

export function calculateWeeklyMetrics(
  ...args: Parameters<typeof calculateWeeklyReport>
): WeeklyMetrics {
  const {
    contributions: _contributions,
    runDaySources: _runDaySources,
    ...metrics
  } = calculateWeeklyReport(...args);
  return metrics;
}

export function calculateWeeklyReport(
  week: number,
  sessions: PlannedSession[],
  activities: Activity[],
  journals: JournalEntry[],
  logical?: LogicalActivityState,
  weekCalendar?: { startDate: string; endDate: string },
  range?: Range,
) {
  const credits = logicalActivityCredits(logical);
  const ownedActivities = new Set(
    credits.flatMap((credit) => credit.fitActivityIds),
  );
  const weeklySessions = sessions.filter(
    (session) =>
      session.week === week &&
      !session.retiredAt &&
      includesDate(range, session.scheduledDate),
  );
  const runnable = weeklySessions.filter((session) => session.kind !== "rest");
  const core = runnable.filter((session) => !session.flexible);
  const flexible = runnable.filter((session) => session.flexible);
  const historySource = (credit: (typeof credits)[number]) => ({
    id: credit.logicalActivityId,
    date: credit.assignedDate,
    miles: credit.recorded.distanceMiles ?? null,
  });
  const entries = weeklySessions.map((session) => ({
    session,
    date: session.scheduledDate,
    sources: credits
      .filter(
        (credit) =>
          credit.plannedSessionId === session.id &&
          includesDate(range, credit.assignedDate),
      )
      .map(historySource),
    ...sessionMileage(session.id, activities, journals, credits, range),
  }));
  const attachedIds = new Set(weeklySessions.map((session) => session.id));
  const dates = weeklySessions.map((session) => session.scheduledDate).sort();
  const weekStart = weekCalendar?.startDate ?? dates[0];
  const weekEnd = weekCalendar?.endDate ?? dates.at(-1);
  const unplanned =
    !weekStart || !weekEnd
      ? []
      : activities.filter(
          (activity) =>
            includesDate(range, activity.occurredAt.slice(0, 10)) &&
            !activity.plannedSessionId &&
            !ownedActivities.has(activity.id) &&
            activity.role !== "unrelated" &&
            activity.occurredAt.slice(0, 10) >= weekStart &&
            activity.occurredAt.slice(0, 10) <= weekEnd,
        );
  const outcomes = outcomeTemplate();
  const outcome = (session: PlannedSession) =>
    logicalSessionStatus(session.id, session.status, logical);
  for (const session of runnable) outcomes[outcome(session)] += 1;
  const coreCompleted = core.filter((session) =>
    countsAsFullyCompleted(outcome(session)),
  ).length;
  const unplannedCredits =
    !weekStart || !weekEnd
      ? []
      : credits.filter(
          (credit) =>
            includesDate(range, credit.assignedDate) &&
            !credit.plannedSessionId &&
            credit.assignedDate >= weekStart &&
            credit.assignedDate <= weekEnd,
        );
  const contributions = [
    ...entries,
    ...unplanned.map((activity) => ({
      session: null,
      sources: [],
      incomplete: false,
      date: activity.occurredAt.slice(0, 10),
      miles: activity.distanceMiles,
    })),
    ...unplannedCredits.map((credit) => ({
      session: null,
      sources: [historySource(credit)],
      incomplete: credit.recorded.distanceMiles == null,
      date: credit.assignedDate,
      miles: credit.recorded.distanceMiles ?? null,
    })),
  ];

  const titles = new Map(
    weeklySessions.map((session) => [session.id, session.title]),
  );
  const runDaySources = new Map<
    string,
    { id: string; confirmed: boolean; title: string; miles: number | null }[]
  >();
  function record(
    date: string,
    id: string,
    confirmed: boolean,
    sessionId: string | null | undefined,
    miles: number | null,
  ) {
    const records = runDaySources.get(date) ?? [];
    records.push({
      id,
      confirmed,
      title: titles.get(sessionId ?? "") ?? "Unplanned run",
      miles,
    });
    runDaySources.set(date, records);
  }
  for (const activity of activities) {
    if (
      !includesDate(range, activity.occurredAt.slice(0, 10)) ||
      activity.role === "unrelated" ||
      ownedActivities.has(activity.id)
    )
      continue;
    if (
      !attachedIds.has(activity.plannedSessionId ?? "") &&
      !unplanned.includes(activity)
    )
      continue;
    record(
      activity.occurredAt.slice(0, 10),
      activity.id,
      false,
      activity.plannedSessionId,
      activity.distanceMiles,
    );
  }
  for (const { session, sources } of contributions) {
    for (const source of sources)
      record(source.date, source.id, true, session?.id, source.miles);
  }
  const metrics: WeeklyMetrics = {
    hasRecordedDistance: contributions.some((entry) => entry.miles !== null),
    hasMissingDistance: contributions.some((entry) => entry.incomplete),
    week,
    corePlannedMiles: knownPlannedMiles(core),
    flexiblePlannedMiles: knownPlannedMiles(flexible),
    corePlannedRange: plannedMileageRange(core),
    flexiblePlannedRange: plannedMileageRange(flexible),
    actualMiles: contributions.reduce((sum, row) => sum + (row.miles ?? 0), 0),
    coreCompleted,
    coreTotal: core.length,
    coreCompletionRate: core.length ? coreCompleted / core.length : null,
    longRunMiles: entries.reduce(
      (max, entry) =>
        entry.session.kind === "long" ? Math.max(max, entry.miles ?? 0) : max,
      0,
    ),
    runDays: runDaySources.size,
    outcomes,
  };
  return { ...metrics, contributions, runDaySources };
}

export function mileageAdherence(metrics: WeeklyMetrics): number | null {
  return metrics.hasMissingDistance ||
    metrics.corePlannedMiles === null ||
    metrics.corePlannedMiles === 0
    ? null
    : metrics.actualMiles / metrics.corePlannedMiles;
}

export function isCutbackWeek(
  week: number,
  sessions: PlannedSession[],
): boolean {
  const current = sessions.filter(
    (session) => session.week === week && !session.retiredAt,
  );
  if (
    current.some((session) => session.phase.toLowerCase().includes("cutback"))
  )
    return true;
  const planned = (targetWeek: number) =>
    knownPlannedMiles(
      sessions.filter(
        (session) =>
          session.week === targetWeek &&
          session.kind !== "rest" &&
          !session.retiredAt,
      ),
    );
  const previous = planned(week - 1);
  const currentPlanned = planned(week);
  return (
    week > 1 &&
    previous !== null &&
    currentPlanned !== null &&
    previous > 0 &&
    currentPlanned <= previous * 0.9
  );
}
