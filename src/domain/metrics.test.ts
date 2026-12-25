import { describe, expect, it } from "vitest";
import {
  calculateWeeklyMetrics,
  calculateWeeklyReport,
  isCutbackWeek,
  mileageAdherence,
} from "./metrics";
import { createInitialData } from "./seed";

describe("weekly metrics", () => {
  it("withholds adherence for incomplete distances but accepts a measured zero", () => {
    const { sessions } = createInitialData();
    const core = sessions.filter(
      (session) =>
        session.week === 1 && session.kind !== "rest" && !session.flexible,
    );
    const entries = core.slice(0, 2).map((session, i) => ({
      id: "run-" + i,
      sessionId: session.id,
      date: session.scheduledDate,
      durationSeconds: 1800,
      updatedAt: session.scheduledDate + "T12:00:00Z",
    }));
    const missing = calculateWeeklyMetrics(1, sessions, [], entries);
    expect(mileageAdherence(missing)).toBeNull();
    const partial = calculateWeeklyMetrics(
      1,
      sessions,
      [],
      [{ ...entries[0], actualDistanceMiles: 3 }, entries[1]],
    );
    expect(partial.actualMiles).toBe(3);
    expect(mileageAdherence(partial)).toBeNull();
    const zero = calculateWeeklyMetrics(
      1,
      sessions,
      [],
      [{ ...entries[0], actualDistanceMiles: 0 }],
    );
    expect(mileageAdherence(zero)).toBe(0);
  });

  it("distinguishes duration-only journal mileage from a note or a measured zero", () => {
    const session = createInitialData().sessions.find(
      (s) => s.kind === "easy",
    )!;
    const entry = {
      id: "legacy",
      date: session.scheduledDate,
      sessionId: session.id,
      updatedAt: session.scheduledDate + "T12:00:00Z",
      note: "Training note",
    };
    const report = (values: {
      durationSeconds?: number;
      actualDistanceMiles?: number;
    }) =>
      calculateWeeklyReport(
        session.week,
        [session],
        [],
        [{ ...entry, ...values }],
      ).contributions[0];
    expect(report({})).toMatchObject({ incomplete: false, miles: null });
    expect(report({ durationSeconds: 1500 })).toMatchObject({
      incomplete: true,
      miles: null,
    });
    expect(
      report({ durationSeconds: 1500, actualDistanceMiles: 0 }),
    ).toMatchObject({ incomplete: false, miles: 0 });
  });

  it("keeps flexible mileage out of core planned mileage", () => {
    const data = createInitialData();
    const weekOne = calculateWeeklyMetrics(
      1,
      data.sessions,
      data.activities,
      data.journals,
    );
    expect(weekOne.corePlannedMiles).toBe(24);
    expect(weekOne.flexiblePlannedMiles).toBe(3.5);
    expect(weekOne.corePlannedMiles! + weekOne.flexiblePlannedMiles!).toBe(
      27.5,
    );
  });

  it("reconciles the first three workbook weekly totals", () => {
    const data = createInitialData();
    const totals = [1, 2, 3].map((week) =>
      data.sessions
        .filter((session) => session.week === week)
        .reduce((sum, session) => sum + session.plannedDistanceMiles!, 0),
    );
    expect(totals).toEqual([27.5, 30.5, 34]);
  });

  it("reconciles all core, flexible, and total mileage from the replacement workbook", () => {
    const data = createInitialData();
    const reconciled = Array.from({ length: 13 }, (_, index) => {
      const metrics = calculateWeeklyMetrics(
        index + 1,
        data.sessions,
        data.activities,
        data.journals,
      );
      return [
        metrics.corePlannedMiles,
        metrics.flexiblePlannedMiles,
        metrics.corePlannedMiles! + metrics.flexiblePlannedMiles!,
      ];
    });
    expect(reconciled).toEqual([
      [24, 3.5, 27.5],
      [27, 3.5, 30.5],
      [30, 4, 34],
      [24, 3, 27],
      [33, 4, 37],
      [37, 4, 41],
      [39.5, 4.5, 44],
      [31, 3.5, 34.5],
      [41, 5, 46],
      [43, 5, 48],
      [44.5, 5.5, 50],
      [34.5, 4, 38.5],
      [39.5, 5, 44.5],
    ]);
  });

  it("counts actual mileage separately from core completion", () => {
    const data = createInitialData();
    const session = data.sessions.find(
      (item) => item.week === 2 && item.kind === "easy",
    )!;
    session.status = "completed";
    data.journals.push({
      id: "week-2-entry",
      sessionId: session.id,
      date: session.scheduledDate,
      actualDistanceMiles: 4.5,
      updatedAt: "2026-11-10T10:00:00Z",
    });
    const metrics = calculateWeeklyMetrics(
      2,
      data.sessions,
      data.activities,
      data.journals,
    );
    expect(metrics.actualMiles).toBeCloseTo(4.5);
    expect(metrics.coreCompleted).toBe(1);
    expect(metrics.coreTotal).toBe(5);
    expect(mileageAdherence(metrics)).toBeCloseTo(4.5 / 27);
  });

  it("does not let unplanned extra mileage complete a core session", () => {
    const data = createInitialData();
    data.activities.push({
      id: "extra",
      sourceHash: "extra",
      fileName: "extra.fit",
      occurredAt: "2026-11-14T09:00:00-08:00",
      distanceMiles: 20,
      role: "primary-easy",
      isPrimary: true,
      importedAt: "2026-11-14T10:00:00-08:00",
      laps: [],
    });
    const metrics = calculateWeeklyMetrics(
      2,
      data.sessions,
      data.activities,
      data.journals,
    );
    expect(metrics.actualMiles).toBeCloseTo(20);
    expect(metrics.coreCompleted).toBe(0);
  });

  it("keeps unplanned mileage and run days stable when the schedule is reordered", () => {
    const { sessions } = createInitialData();
    const extra = {
      id: "midweek",
      sourceHash: "synthetic",
      fileName: "synthetic.fit",
      occurredAt: "2026-11-05T10:00:00Z",
      distanceMiles: 3.75,
      role: "primary-easy" as const,
      isPrimary: true,
      importedAt: "2026-11-05T11:00:00Z",
      laps: [],
    };
    const report = calculateWeeklyReport(
      1,
      sessions,
      [
        extra,
        { ...extra, id: "second", occurredAt: "2026-11-05T16:00:00Z" },
        { ...extra, id: "unrelated", role: "unrelated" },
      ],
      [],
    );
    expect(report.runDays).toBe(1);
    expect(
      report.runDaySources.get("2026-11-05")?.map((source) => source.id),
    ).toEqual(["midweek", "second"]);
    for (const order of [sessions, [...sessions].reverse()]) {
      expect(calculateWeeklyMetrics(1, order, [extra], [])).toMatchObject({
        actualMiles: 3.75,
        runDays: 1,
        coreCompleted: 0,
      });
    }
  });

  it("uses supplied week boundaries for legacy runs even with no sessions", () => {
    const dates = ["2026-11-01", "2026-11-02", "2026-11-08", "2026-11-09"];
    const activities = dates.map((date, index) => ({
      id: date,
      sourceHash: date,
      fileName: date + ".fit",
      occurredAt: date + "T12:00:00Z",
      distanceMiles: index + 1,
      role: "primary-easy" as const,
      isPrimary: true,
      importedAt: date + "T14:00:00Z",
      laps: [],
    }));
    const metrics = calculateWeeklyMetrics(1, [], activities, [], undefined, {
      startDate: "2026-11-02",
      endDate: "2026-11-08",
    });
    expect(metrics).toMatchObject({
      actualMiles: 5,
      runDays: 2,
      coreCompleted: 0,
    });
    expect(calculateWeeklyMetrics(1, [], activities, [])).toMatchObject({
      actualMiles: 0,
      runDays: 0,
    });
  });

  it("identifies a meaningful planned mileage reduction as a cutback", () => {
    const data = createInitialData();
    expect(
      [4, 8, 12].map((week) => isCutbackWeek(week, data.sessions)),
    ).toEqual([true, true, true]);
  });
});
