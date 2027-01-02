import { expect, it } from "vitest";
import { createInitialData } from "./seed";
import { seasonPresets, validSeason } from "./seasons";
import { calculateWeeklyReport } from "./metrics";
import { applyConfirmation } from "./logical-activity";

it("keeps activation windows separate and uses original days including rest across calendar years", () => {
  const data = createInitialData();
  data.sessions = [];
  data.days = ["2026-12-31", "2027-01-01", "2027-01-08"].map(
    (originalDate, i) => ({
      originalDate,
      id: "active:" + (i === 2 ? "new" : "old") + ":day:" + i,
      kind: "rest",
      sourcePlanId: "plan",
    }),
  );
  const result = seasonPresets(data, "2027-01-07", {
    activationId: "new",
    source: { manifest: { title: "Track" } },
  });
  expect(result.plans).toEqual([
    { id: "plan:new", name: "Track", start: "2027-01-08", end: "2027-01-08" },
    { id: "plan:old", name: "plan", start: "2026-12-31", end: "2027-01-01" },
  ]);
  expect(result.years.map((y) => y.name)).toEqual(["2027", "2026"]);
});

it("rejects malformed custom dates and accepts a single leap day", () => {
  const s = {
    id: "custom:a",
    name: "Winter",
    start: "2028-02-29",
    end: "2028-02-29",
  };
  expect(validSeason(s)).toBe(true);
  for (const patch of [
    { name: " " },
    { start: "2027-02-29" },
    { end: "2028-02-28" },
    { id: "plan:x" },
  ])
    expect(validSeason({ ...s, ...patch })).toBe(false);
});

it("filters by current assignment without reviving owned journal mileage", () => {
  const session = createInitialData().sessions.find((s) => s.kind === "easy")!;
  const date = session.scheduledDate;
  const time = date + "T12:00:00Z";
  const entry = {
    id: "owned",
    sessionId: session.id,
    date,
    actualDistanceMiles: 3,
    updatedAt: time,
  };
  const result = applyConfirmation(
    { activities: [], commands: [] },
    {
      commandId: "confirm",
      activityId: "logical",
      eventId: "event",
      expectedRevision: null,
      assignedDate: "2027-01-04",
      plannedSessionId: session.id,
      duplicateDecisions: [],
      sources: [
        {
          kind: "manual",
          sourceId: entry.id,
          original: entry,
          occurredAt: time,
          localDate: date,
          timezone: null,
        },
      ],
      recorded: {
        distanceMiles: 3,
        durationSeconds: null,
        averageHr: null,
        outcome: "completed",
        note: null,
        manualEntry: entry,
        shoeAllocations: [],
      },
    },
    time,
  );
  if (result.status !== "confirmed") throw Error(result.status);
  const args: Parameters<typeof calculateWeeklyReport> = [
    session.week,
    [session],
    [],
    [entry],
    result.state,
  ];
  const full = calculateWeeklyReport(...args);
  expect(full.actualMiles).toBe(3);
  const scoped = calculateWeeklyReport(
    session.week,
    [session],
    [],
    [entry],
    result.state,
    undefined,
    { start: date, end: date },
  );
  expect(scoped.actualMiles).toBe(0);
  expect(scoped.runDays).toBe(0);
  expect(scoped.coreTotal).toBe(full.coreTotal);
  expect(calculateWeeklyReport(...args).actualMiles).toBe(3);
});
