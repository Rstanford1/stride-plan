import { countsAsFullyCompleted, plannedMileageRange } from "./metrics";
import type { PlannedSession } from "./types";

export function dateKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function scheduleCalendarDates(startDate: string, weekStartsOn: number) {
  const start = new Date(`${startDate}T12:00:00Z`);
  const offset = (start.getUTCDay() - (weekStartsOn % 7) + 7) % 7;
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() - offset + index);
    return day.toISOString().slice(0, 10);
  });
}

export function scheduleWeekCalendar(
  sessions: PlannedSession[],
  sourceWeek?: { startDate: string; endDate: string },
  weekStartsOn = 1,
) {
  const firstOriginalDate = sessions
    .map((session) => session.originalDate)
    .sort()[0];
  const anchor = sourceWeek?.startDate ?? firstOriginalDate;
  const dates = anchor
    ? scheduleCalendarDates(anchor, sourceWeek ? weekStartsOn : 1)
    : [];
  const bounds = sourceWeek
    ? { start: sourceWeek.startDate, end: sourceWeek.endDate }
    : dates.length
      ? { start: dates[0], end: dates[dates.length - 1] }
      : null;
  return { dates, bounds };
}

export type ScheduleWeekSummary = ReturnType<typeof summarizeScheduleWeek>;

export function dueCoreProgress(sessions: PlannedSession[], today: string) {
  const due = sessions.filter(
    (session) =>
      !session.retiredAt &&
      session.kind !== "rest" &&
      !session.flexible &&
      session.scheduledDate <= today,
  );
  return {
    coreThroughToday: due,
    coreTotal: due.length,
    coreCompleted: due.filter((session) =>
      countsAsFullyCompleted(session.status),
    ).length,
  };
}

export function summarizeScheduleWeek(
  { start, end }: { start: string; end: string },
  sessions: PlannedSession[],
  date: Date,
) {
  const today = dateKey(date);
  const state =
    today < start ? "upcoming" : today > end ? "completed" : "current";
  const training = sessions.filter(
    (session) => session.kind !== "rest" && !session.retiredAt,
  );
  const core = training.filter((session) => !session.flexible);
  const flexible = training.filter((session) => session.flexible);
  const planned = {
    core: plannedMileageRange(core),
    flexible: plannedMileageRange(flexible),
  };
  if (state === "upcoming") return { state, planned };

  const { coreThroughToday, coreTotal, coreCompleted } = dueCoreProgress(
    sessions,
    today,
  );
  const flexibleThroughToday = flexible.filter(
    (session) => session.scheduledDate <= today,
  );
  return {
    state,
    planned,
    throughToday: {
      sessions: [...coreThroughToday, ...flexibleThroughToday],
      core: plannedMileageRange(coreThroughToday),
      flexible: plannedMileageRange(flexibleThroughToday),
      coreTotal,
      coreCompleted,
    },
    remaining:
      training.length - coreThroughToday.length - flexibleThroughToday.length,
  };
}
