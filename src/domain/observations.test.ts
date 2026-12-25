import { comparableRuns } from "./comparable-runs";
import { applyConfirmation } from "./logical-activity";
import { describe, expect, it } from "vitest";
import { buildObservations } from "./observations";
import { createInitialData } from "./seed";

describe("explainable observations", () => {
  it("counts only current core decisions and cites only those sessions", () => {
    const base = createInitialData().sessions.find(
      (s) => s.week === 2 && s.kind === "easy",
    )!;
    const skipped = { ...base, flexible: false, status: "skipped" as const };
    const excluded = [
      { ...skipped, id: "optional", flexible: true },
      { ...skipped, id: "rest", kind: "rest" as const },
      { ...skipped, id: "old", retiredAt: "2026-11-10T00:00:00Z" },
    ];
    const sessions = [skipped, ...excluded];
    const divergence = () =>
      buildObservations(2, sessions, [], []).find(
        (o) => o.id === "plan-divergence-2",
      );
    expect(divergence()).toBeUndefined();
    sessions.push({ ...skipped, id: "second" });
    expect(divergence()?.evidence[0].recordIds).toEqual([base.id, "second"]);
    const complete = buildObservations(
      2,
      [{ ...skipped, status: "completed" }, ...excluded],
      [],
      [],
    );
    expect(
      complete.find((o) => o.id === "completed-core-2")?.evidence[0].recordIds,
    ).toEqual([base.id]);
  });

  it("uses the current feedback once and keeps independent journals", () => {
    const data = createInitialData();
    const [easy, other] = data.sessions.filter(
      (s) => s.week === 2 && s.kind === "easy",
    );
    const date = easy.scheduledDate;
    const time = date + "T12:00:00Z";
    const original = {
      id: "old",
      sessionId: easy.id,
      date,
      rpe: 9,
      soreness: "moderate" as const,
      updatedAt: time,
    };
    const independent = {
      ...original,
      id: "other",
      sessionId: other.id,
      date: other.scheduledDate,
      sorenessLocation: "calf",
    };
    const current = { ...original, rpe: 3, sorenessLocation: "foot" };
    const result = applyConfirmation(
      { activities: [], commands: [] },
      {
        commandId: "cmd",
        activityId: "run",
        eventId: "event",
        expectedRevision: null,
        assignedDate: date,
        plannedSessionId: easy.id,
        duplicateDecisions: [],
        sources: [
          {
            kind: "manual",
            sourceId: original.id,
            original,
            occurredAt: time,
            localDate: date,
            timezone: null,
          },
        ],
        recorded: {
          distanceMiles: 4,
          durationSeconds: 2000,
          averageHr: null,
          outcome: "completed",
          note: null,
          manualEntry: current,
          shoeAllocations: [],
        },
      },
      time,
    );
    if (result.status !== "confirmed") throw new Error(result.status);
    const read = () =>
      buildObservations(
        2,
        data.sessions,
        [],
        [original, independent],
        result.state,
      );
    const evidence = (id: string) =>
      read().find((o) => o.id === id)?.evidence[0];
    expect(evidence("high-easy-rpe-2")?.recordIds).toEqual(["other"]);
    expect(evidence("recurring-soreness-2")?.detail).toContain("foot");
    expect(evidence("subjective-strain-2")).toBeUndefined();
    const recorded = result.state.activities[0].versions[0].recorded;
    recorded.fitReview = {
      recordings: [{ activityId: "file", role: "work" }],
      rpe: 8,
    };
    expect(evidence("high-easy-rpe-2")?.detail).toContain("RPE 8/10");
    recorded.manualEntry = original;
    recorded.fitReview.rpe = null;
    expect(evidence("high-easy-rpe-2")?.recordIds).toEqual(["other"]);
  });
  it("compares the selected week's latest easy run only to earlier usable runs", () => {
    const data = createInitialData();
    const easy = (week: number) =>
      data.sessions.filter((s) => s.week === week && s.kind === "easy");
    const runs = [...easy(1).slice(0, 2), easy(2)[0], easy(3)[0]].map(
      (s, i) => ({
        id: "run" + i,
        plannedSessionId: s.id,
        occurredAt: s.scheduledDate + "T08:00:00Z",
        distanceMiles: 4,
        durationSeconds: i === 2 ? 2100 : 2000,
        averageHr: i === 2 ? 145 : 140,
        role: "primary-easy" as const,
        isPrimary: true,
        sourceHash: "hash" + i,
        fileName: i + ".fit",
        importedAt: s.scheduledDate + "T09:00:00Z",
        laps: [],
      }),
    );
    const observations = (week: number, activities = runs) =>
      buildObservations(week, data.sessions, activities, []).find((o) =>
        o.id.startsWith("hr-pace-mismatch"),
      );
    expect(observations(1, runs.slice(0, 3))).toBeUndefined();
    expect(observations(2)?.evidence[0].recordIds).toEqual([
      "run0",
      "run1",
      "run2",
    ]);
    expect(observations(3, runs.slice(0, 3))).toBeUndefined();
    expect(
      observations(2, [...runs, { ...runs[2], id: "tie" }]),
    ).toBeUndefined();
    runs[2].distanceMiles = 0;
    expect(observations(2, runs.slice(0, 3))).toBeUndefined();
  });
  it("counts a linked recording once and retains separately confirmed journals", () => {
    const session = createInitialData().sessions.find(
      (s) => s.kind === "easy",
    )!;
    const date = session.scheduledDate;
    const entry = {
      sessionId: session.id,
      id: "separate",
      date,
      actualDistanceMiles: 5,
      durationSeconds: 2200,
      averageHr: 140,
      updatedAt: date + "T12:00:00Z",
    };
    const result = comparableRuns(
      [session],
      [
        {
          id: "file",
          fileName: "run.fit",
          sourceHash: "hash",
          occurredAt: entry.updatedAt,
          importedAt: entry.updatedAt,
          distanceMiles: 5,
          durationSeconds: 2200,
          averageHr: 140,
          role: "primary-easy",
          isPrimary: true,
          plannedSessionId: session.id,
          laps: [],
        },
      ],
      [entry, { ...entry, id: "owned" }],
      [
        {
          logicalActivityId: "confirmed",
          plannedSessionId: session.id,
          assignedDate: date,
          recorded: {
            distanceMiles: 5,
            durationSeconds: 2300,
            averageHr: 141,
            note: null,
            outcome: "completed",
            shoeAllocations: [],
          },
          fitActivityIds: ["file"],
          manualSourceIds: ["owned"],
          legacyDuplicateDecisions: [
            { candidateId: "journal:separate", decision: "keep-both" },
          ],
        },
      ],
    );
    expect(result.runs.map((r) => [r.id, r.pace])).toEqual([
      ["confirmed", 460],
      ["separate", 440],
    ]);
  });
  it("shows triggering records and missing-data explanations", () => {
    const data = createInitialData();
    const weekTwoSessions = data.sessions.filter(
      (session) => session.week === 2 && session.kind !== "rest",
    );
    data.journals.push(
      {
        id: "j2",
        sessionId: weekTwoSessions[1].id,
        date: weekTwoSessions[1].scheduledDate,
        rpe: 4,
        soreness: "mild",
        sorenessLocation: "calves",
        updatedAt: "2026-11-11T10:00:00Z",
      },
      {
        id: "j3",
        sessionId: weekTwoSessions[2].id,
        date: weekTwoSessions[2].scheduledDate,
        rpe: 8,
        soreness: "mild",
        updatedAt: "2026-11-12T10:00:00Z",
      },
    );
    const observations = buildObservations(
      2,
      data.sessions,
      data.activities,
      data.journals,
    );
    const soreness = observations.find((item) =>
      item.id.startsWith("recurring-soreness"),
    );
    expect(soreness?.evidence[0].recordIds).toContain("j3");
    expect(soreness?.missingData.length).toBeGreaterThan(0);
    expect(
      observations.some((item) => item.id.startsWith("high-easy-rpe")),
    ).toBe(true);
  });

  it("explains consistent work laps from their lap records", () => {
    const data = createInitialData();
    const session = data.sessions.find(
      (item) => item.week === 2 && item.kind === "easy",
    )!;
    data.activities.push({
      id: "workout-activity",
      sourceHash: "workout-activity",
      fileName: "workout.fit",
      occurredAt: `${session.scheduledDate}T07:00:00-08:00`,
      distanceMiles: 6,
      durationSeconds: 2600,
      role: "primary-workout",
      plannedSessionId: session.id,
      isPrimary: true,
      importedAt: `${session.scheduledDate}T08:00:00-08:00`,
      laps: [
        {
          id: "w1",
          distanceMiles: 1,
          durationSeconds: 420,
          role: "work",
        },
        {
          id: "w2",
          distanceMiles: 1,
          durationSeconds: 425,
          role: "work",
        },
        {
          id: "w3",
          distanceMiles: 1,
          durationSeconds: 422,
          role: "work",
        },
      ],
    });
    const observations = buildObservations(
      2,
      data.sessions,
      data.activities,
      data.journals,
    );
    const consistent = observations.find((item) =>
      item.id.startsWith("consistent-work-laps"),
    );
    expect(consistent?.evidence[0].recordIds).toEqual(["w1", "w2", "w3"]);
    const activity = data.activities.find((a) => a.id === "workout-activity")!;
    for (const field of ["distanceMiles", "durationSeconds"] as const) {
      const laps = activity.laps.map((lap, index) =>
        index ? { ...lap, [field]: 0 } : lap,
      );
      expect(
        buildObservations(2, data.sessions, [{ ...activity, laps }], []).filter(
          (o) => o.id.includes("work-laps"),
        ),
      ).toEqual([]);
    }
  });
});
