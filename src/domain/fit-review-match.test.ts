import { describe, expect, it } from "vitest";
import { fitReviewMatches } from "./fit-review-match";
import { createInitialData } from "./seed";
import type { FitSourceActivity, PlannedSession } from "./types";

const date = "2026-11-04";
const data = createInitialData();
const recording: FitSourceActivity = {
  id: "fit-test",
  sourceId: "synthetic-fit",
  sourceIndex: 0,
  occurredAt: `${date}T12:00:00Z`,
  sport: "running",
  distanceMeters: 10_000,
  recordCount: 0,
  laps: [],
  samples: [],
};

function session(id: string, changes: Partial<PlannedSession> = {}) {
  return {
    ...data.sessions[0],
    id,
    kind: "easy" as const,
    scheduledDate: date,
    plannedDistanceMiles: 6,
    plannedDistance: undefined,
    ...changes,
  };
}

describe("FIT review matches", () => {
  it("ranks available same-date distance ranges and shows cross-date and already recorded candidates", () => {
    const best = session("range", {
      plannedDistance: { kind: "range", min: 9, max: 11, unit: "km" },
    });
    const sessions = [
      session("nearby", { scheduledDate: "2026-11-03" }),
      session("rest", { kind: "rest" }),
      session("recorded", { status: "completed" }),
      session("retired", { retiredAt: "2026-11-02T12:00:00Z" }),
      session("exact"),
      session("outside", { scheduledDate: "2026-11-06" }),
      best,
    ];
    const result = fitReviewMatches({ ...data, sessions }, recording, date);
    expect(result.candidates.map((candidate) => candidate.session.id)).toEqual([
      "nearby",
      "recorded",
      "exact",
      "range",
    ]);
    expect(
      result.candidates.find(({ session }) => session.id === "recorded")
        ?.claimed,
    ).toBe(true);
    expect(result.suggestion?.session).toBe(best);
    expect(result.suggestion?.distanceDifference).toBe(0);
  });

  it("leaves equal or unknown-distance alternatives unresolved", () => {
    const first = session("first");
    const second = session("second");
    for (const other of [second, { ...second, plannedDistanceMiles: null }]) {
      expect(
        fitReviewMatches({ ...data, sessions: [first, other] }, recording, date)
          .suggestion,
      ).toBeUndefined();
    }
  });

  it("does not suggest a remote date or associate a non-running recording", () => {
    const available = { ...data, sessions: [session("same")] };
    expect(
      fitReviewMatches(available, recording, "2026-11-03").suggestion,
    ).toBeUndefined();
    expect(
      fitReviewMatches(available, { ...recording, sport: "cycling" }, date)
        .suggestion,
    ).toBeUndefined();
  });
});
