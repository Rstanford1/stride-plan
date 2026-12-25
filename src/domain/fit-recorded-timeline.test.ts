import { expect, it } from "vitest";
import {
  compactFitElapsed,
  recordedFitTimeline,
  recordedLapContains,
  recordedLapWindow,
  trailingPaceAverage,
} from "./fit-recorded-timeline";
import type { FitSourceActivity } from "./types";

const recording: FitSourceActivity = {
  id: "synthetic-activity",
  sourceId: "synthetic-fit",
  sourceIndex: 0,
  sport: "running",
  occurredAt: "2026-11-18T12:00:00Z",
  distanceMeters: 2_000,
  timerDurationSeconds: 600,
  elapsedDurationSeconds: 900,
  recordCount: 5,
  samples: [
    { id: "unknown-start", sourceIndex: 0, speedMetersPerSecond: 2 },
    { id: "start", sourceIndex: 1, elapsedSeconds: 0, speedMetersPerSecond: 2 },
    {
      id: "missing-speed",
      sourceIndex: 2,
      elapsedSeconds: 200,
      position: { latitudeDegrees: 35, longitudeDegrees: -120 },
    },
    {
      id: "out-of-order",
      sourceIndex: 3,
      elapsedSeconds: 100,
      speedMetersPerSecond: 3,
    },
    {
      id: "stopped",
      sourceIndex: 4,
      elapsedSeconds: 400,
      speedMetersPerSecond: 0,
      position: { latitudeDegrees: 95, longitudeDegrees: -120 },
    },
  ],
  laps: [
    {
      id: "lap-1",
      sourceIndex: 0,
      startTime: "2026-11-18T12:00:00Z",
      distanceMeters: 1_000,
      durationSeconds: 240,
    },
    {
      id: "lap-2",
      sourceIndex: 1,
      startTime: "2026-11-18T12:06:00Z",
      distanceMeters: 1_000,
      durationSeconds: 360,
      averageHr: 150,
    },
  ],
};

it("plots recorded speed at usable elapsed timestamps and preserves gaps", () => {
  expect(recordedFitTimeline(recording, "km")).toMatchObject({
    points: [
      { elapsed: 0, pace: 500 },
      { elapsed: 200, pace: null },
      { elapsed: 400, pace: null },
    ],
    unplacedSamples: 2,
  });
  const timeline = recordedFitTimeline(recording, "mi");
  expect(timeline.points[1].position).toEqual({
    latitudeDegrees: 35,
    longitudeDegrees: -120,
  });
  expect(timeline.points[2].position).toBeUndefined();
  expect(timeline.points[0].pace).toBeCloseTo(804.672);
});

it("uses elapsed lap anchors and never substitutes timer duration for the end", () => {
  expect(recordedFitTimeline(recording, "km").laps).toMatchObject([
    { start: 0, end: 360, distance: 1, duration: 240, pace: 240 },
    {
      start: 360,
      end: 900,
      distance: 1,
      duration: 360,
      pace: 360,
      averageHr: 150,
    },
  ]);
  expect(
    recordedFitTimeline(
      { ...recording, elapsedDurationSeconds: undefined },
      "km",
    ).laps[1].end,
  ).toBeUndefined();
});

it("keeps nearby elapsed context and clips the lap window to the source", () => {
  expect(recordedLapWindow({ start: 100, end: 200 }, 0, 250)).toEqual([
    90, 210,
  ]);
  expect(recordedLapWindow({ start: 0, end: 100 }, 0, 105)).toEqual([0, 105]);
  expect(recordedLapWindow({ start: 100 }, 0, 250)).toBeUndefined();
  expect(recordedLapWindow({ start: 300, end: 400 }, 0, 250)).toBeUndefined();
});

it("compresses only recorded pause time, including positions inside a pause", () => {
  const pauses = [
    { startElapsedSeconds: 60, endElapsedSeconds: 90 },
    { startElapsedSeconds: 150, endElapsedSeconds: 180 },
  ];
  expect(
    [0, 60, 75, 90, 120, 150, 165, 180, 220].map((time) =>
      compactFitElapsed(time, pauses),
    ),
  ).toEqual([0, 60, 60, 60, 90, 120, 120, 120, 160]);
  expect(compactFitElapsed(220, [])).toBe(220);
});

it("averages trailing recorded pace within ten seconds and resets at gaps", () => {
  expect(
    trailingPaceAverage([
      { elapsed: 0, pace: 300 },
      { elapsed: 4, pace: 400 },
      { elapsed: 11, pace: 500 },
      { elapsed: 12, pace: null },
      { elapsed: 13, pace: 350 },
      { elapsed: 25, pace: 600 },
    ]),
  ).toEqual([300, 350, 450, null, 350, 600]);
});

it("does not average pace across a source timer pause", () => {
  const { points } = recordedFitTimeline(
    {
      ...recording,
      samples: [1, 6, 8].map((elapsedSeconds, sourceIndex) => ({
        id: String(sourceIndex),
        sourceIndex,
        elapsedSeconds,
        speedMetersPerSecond: 1000 / (300 + 100 * sourceIndex),
      })),
      pauses: [{ startElapsedSeconds: 2, endElapsedSeconds: 5 }],
    },
    "km",
  );
  expect(trailingPaceAverage(points)).toEqual([300, 400, 450]);
});

it("assigns a shared sample once and never fills in missing lap boundaries", () => {
  expect(recordedLapContains({ start: 0, end: 600 }, 600)).toBe(false);
  expect(recordedLapContains({ start: 600, end: 900 }, 600)).toBe(true);
  expect(recordedLapContains({ start: 600 }, 600)).toBe(true);
  expect(recordedLapContains({ start: 600 }, 601)).toBe(false);
  expect(recordedLapContains({ end: 600 }, 599)).toBe(false);
});

it("breaks the chart and GPS route on each paused edge and reconnects at resume", () => {
  const elapsed = [0, 10, 12, 15, 20, 25, 40, 45];
  const { points } = recordedFitTimeline(
    {
      ...recording,
      pauses: [
        { startElapsedSeconds: 10, endElapsedSeconds: 20 },
        { startElapsedSeconds: 30, endElapsedSeconds: 35 },
      ],
      samples: elapsed.map((elapsedSeconds, sourceIndex) => ({
        id: String(sourceIndex),
        sourceIndex,
        elapsedSeconds,
      })),
    },
    "mi",
  );
  expect(points.map((point) => point.pauseBefore)).toEqual([
    undefined,
    undefined,
    10,
    12,
    15,
    undefined,
    30,
    undefined,
  ]);
});
