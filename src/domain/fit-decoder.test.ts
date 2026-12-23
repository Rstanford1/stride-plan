import { describe, expect, it } from "vitest";
import { createFitFixture } from "../test/fit-fixture";
import {
  FitDecodeError,
  FitFileParserDecoder,
  recordedTimerPauses,
} from "./fit-decoder";

describe("FIT decoder", () => {
  it("decodes a generated running activity without relying on personal data", async () => {
    const result = await new FitFileParserDecoder().decode(createFitFixture());
    expect(result.decoderId).toBe("fit-file-parser");
    expect(result.activities).toHaveLength(1);
    expect(result.activities[0]).toMatchObject({
      occurredAt: "2026-11-07T14:56:00.000Z",
      sport: "running",
      distanceMeters: 5_000,
      durationSeconds: 1_800,
      averageHr: 168,
      recordCount: 2,
    });
    expect(result.activities[0].laps[0]).toMatchObject({
      distanceMeters: 5_000,
      durationSeconds: 1_800,
      averageHr: 168,
    });
    expect(result.activities[0].samples).toHaveLength(2);
    expect(result.activities[0].samples[1]).toMatchObject({
      distanceMeters: 5_000,
      heartRate: 178,
    });
  });

  it("rejects empty input with a typed error", async () => {
    await expect(
      new FitFileParserDecoder().decode(new Uint8Array()),
    ).rejects.toMatchObject({
      code: "invalid-fit",
    } satisfies Partial<FitDecodeError>);
  });

  it("rejects a file whose checksum has been changed", async () => {
    const bytes = createFitFixture();
    bytes[bytes.length - 1] ^= 0xff;
    await expect(
      new FitFileParserDecoder().decode(bytes),
    ).rejects.toMatchObject({
      code: "integrity-failed",
    } satisfies Partial<FitDecodeError>);
  });
});

it("uses complete source timer pairs within the elapsed session", () => {
  const start = Date.parse("2026-11-07T12:00:00Z");
  const timer = (eventType: "start" | "stop_all", seconds: number) => ({
    event: "timer" as const,
    event_type: eventType,
    timestamp: new Date(start + seconds * 1000),
  });
  const events = [
    timer("stop_all", -10),
    timer("start", 0),
    timer("stop_all", 60),
    timer("start", 90),
    timer("stop_all", 300),
    timer("start", 340),
  ];
  expect(recordedTimerPauses(events, start, 300)).toEqual([
    { startElapsedSeconds: 60, endElapsedSeconds: 90 },
  ]);
  expect(recordedTimerPauses(events, start, undefined)).toEqual([]);
  expect(recordedTimerPauses([events[3], events[2]], start, 300)).toEqual([]);
});
