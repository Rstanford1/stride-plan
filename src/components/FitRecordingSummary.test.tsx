import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { FitSourceActivity } from "../domain/types";
import { FitRecordingSummary } from "./FitRecordingSummary";

afterEach(cleanup);

const recording: FitSourceActivity = {
  id: "activity",
  sourceId: "file",
  sourceIndex: 0,
  occurredAt: "2026-12-02T14:05:00Z",
  sport: "running",
  distanceMeters: 5000,
  recordCount: 0,
  laps: [],
  samples: [],
};

it("uses recorded timer time for kilometre pace and shows source measurements", () => {
  render(
    <FitRecordingSummary
      distanceUnit="km"
      recording={{
        ...recording,
        timerDurationSeconds: 1500.4,
        elapsedDurationSeconds: 1700,
        averageHr: 149,
        totalAscentMeters: 42,
      }}
    />,
  );
  for (const value of [
    "5.00 km",
    "25:00",
    "28:20",
    "5:00/km",
    "149 bpm",
    "42 m",
  ]) {
    expect(screen.getByText(value)).toBeInTheDocument();
  }
});

it("leaves missing metrics unavailable and avoids a pace for unknown distance", () => {
  render(
    <FitRecordingSummary
      distanceUnit="mi"
      recording={{
        ...recording,
        distanceMeters: 0,
        timerDurationSeconds: 0,
        elapsedDurationSeconds: 600,
      }}
    />,
  );
  expect(screen.getByText("10:00")).toBeInTheDocument();
  expect(screen.getAllByText("Not recorded")).toHaveLength(4);
  expect(screen.queryByText("Ascent")).toBeNull();
  expect(screen.getByText("Not specified")).toBeInTheDocument();
});
