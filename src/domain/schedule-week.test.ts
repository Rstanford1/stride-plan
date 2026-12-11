import { expect, it } from "vitest";
import { scheduleCalendarDates, summarizeScheduleWeek } from "./schedule-week";
import { createInitialData } from "./seed";

it("uses the declared start weekday for partial weeks and crosses a year boundary", () => {
  expect(scheduleCalendarDates("2026-11-16", 7)).toEqual([
    "2026-11-15",
    "2026-11-16",
    "2026-11-17",
    "2026-11-18",
    "2026-11-19",
    "2026-11-20",
    "2026-11-21",
  ]);
  expect(scheduleCalendarDates("2026-12-31", 1).at(-1)).toBe("2027-01-03");
});

it("only counts due core sessions for progress and keeps flexible and future work separate", () => {
  const { sessions } = createInitialData();
  const week = sessions.filter((session) => session.week === 1);
  const completedCore = week.find(
    (session) => session.scheduledDate === "2026-11-03",
  )!;
  completedCore.status = "completed";
  const futureCore = week.find(
    (session) => session.scheduledDate === "2026-11-04",
  )!;
  futureCore.status = "modified";
  const afterCutoff = week.find(
    (session) => session.scheduledDate === "2026-11-05",
  )!;
  afterCutoff.status = "completed";
  week[0].status = "completed"; // Flexible recovery cannot earn core credit.
  const bounds = { start: "2026-11-02", end: "2026-11-08" };
  expect(
    summarizeScheduleWeek(bounds, week, new Date(2026, 10, 1, 23)),
  ).toEqual({
    state: "upcoming",
    planned: { core: { min: 24, max: 24 }, flexible: { min: 3.5, max: 3.5 } },
  });
  expect(
    summarizeScheduleWeek(bounds, week, new Date(2026, 10, 3, 23)),
  ).toMatchObject({
    state: "current",
    throughToday: {
      core: { min: 4, max: 4 },
      flexible: { min: 3.5, max: 3.5 },
      coreCompleted: 1,
      coreTotal: 1,
    },
    remaining: 4,
  });
  expect(
    summarizeScheduleWeek(bounds, week, new Date(2026, 10, 8, 23)).state,
  ).toBe("current");
  expect(
    summarizeScheduleWeek(bounds, week, new Date(2026, 10, 9, 0)),
  ).toMatchObject({
    state: "completed",
    throughToday: { coreCompleted: 2, coreTotal: 5 },
    remaining: 0,
  });
});
