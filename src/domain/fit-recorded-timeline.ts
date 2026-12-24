import type { FitSourceActivity, FitTimerPause } from "./types";

function recordedMetric(value: number | undefined) {
  return value !== undefined && Number.isFinite(value) ? value : null;
}

export function recordedFitTimeline(
  recording: FitSourceActivity,
  distanceUnit: "mi" | "km",
) {
  const metersPerUnit = distanceUnit === "mi" ? 1609.344 : 1000;
  let lastElapsed = -1;
  let unplacedSamples = 0;
  const points = recording.samples.flatMap((sample) => {
    const elapsed = sample.elapsedSeconds;
    if (
      elapsed === undefined ||
      !Number.isFinite(elapsed) ||
      elapsed < 0 ||
      elapsed <= lastElapsed
    ) {
      unplacedSamples += 1;
      return [];
    }
    lastElapsed = elapsed;
    const speed = sample.speedMetersPerSecond;
    const position = sample.position;
    return [
      {
        elapsed,
        heartRate: recordedMetric(sample.heartRate),
        altitude: recordedMetric(sample.altitudeMeters),
        cadence: recordedMetric(sample.cadence),
        power: recordedMetric(sample.powerWatts),
        position:
          position &&
          Math.abs(position.latitudeDegrees) <= 90 &&
          Math.abs(position.longitudeDegrees) <= 180
            ? position
            : undefined,
        pace:
          speed !== undefined && Number.isFinite(speed) && speed > 0
            ? metersPerUnit / speed
            : null,
      },
    ];
  });
  const startedAt = Date.parse(recording.occurredAt);
  const starts = recording.laps.map((lap) => {
    if (!lap.startTime) return undefined;
    const elapsed = (Date.parse(lap.startTime) - startedAt) / 1000;
    return Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : undefined;
  });
  const laps = recording.laps.map((lap, index) => {
    const start = starts[index];
    const end =
      index === starts.length - 1
        ? recording.elapsedDurationSeconds
        : starts[index + 1];
    const distance =
      lap.distanceMeters > 0 ? lap.distanceMeters / metersPerUnit : undefined;
    const duration = lap.durationSeconds > 0 ? lap.durationSeconds : undefined;
    return {
      id: lap.id,
      number: index + 1,
      start,
      end:
        start !== undefined &&
        end !== undefined &&
        Number.isFinite(end) &&
        end > start
          ? end
          : undefined,
      distance,
      duration,
      pace:
        distance !== undefined && duration !== undefined
          ? duration / distance
          : undefined,
      averageHr: lap.averageHr,
    };
  });
  return { points, unplacedSamples, laps };
}

/** A shared boundary belongs to the following lap. Never infer a missing end. */
export function recordedLapContains(
  lap: { start?: number; end?: number },
  elapsed: number,
): boolean {
  const { start, end } = lap;
  if (start === undefined) return false;
  return end === undefined
    ? elapsed === start
    : elapsed >= start && elapsed < end;
}

/** Keep a small amount of neighboring elapsed time around a recorded lap. */
export function recordedLapWindow(
  lap: { start?: number; end?: number },
  elapsedStart: number,
  elapsedEnd: number,
): [number, number] | undefined {
  const { start, end } = lap;
  if (start === undefined || end === undefined) return undefined;
  const context = (end - start) * 0.1;
  const lower = Math.max(elapsedStart, start - context);
  const upper = Math.min(elapsedEnd, end + context);
  return lower < upper ? [lower, upper] : undefined;
}

/** Compress only verified timer pauses; the input remains source elapsed time. */
export function compactFitElapsed(
  elapsed: number,
  pauses: readonly FitTimerPause[],
): number {
  let removed = 0;
  for (const { startElapsedSeconds, endElapsedSeconds } of pauses) {
    if (elapsed <= startElapsedSeconds) break;
    removed += Math.min(elapsed, endElapsedSeconds) - startElapsedSeconds;
  }
  return elapsed - removed;
}

export const paceAverageWindowSeconds = 10;

/** Average trailing recorded samples, resetting at each explicit series break. */
export function trailingPaceAverage(
  points: readonly { elapsed: number; pace: number | null }[],
  pauses: readonly FitTimerPause[] = [],
): (number | null)[] {
  let first = 0;
  let sum = 0;
  let pauseIndex = 0;
  return points.map(({ elapsed, pace }, index) => {
    const previous = points[index - 1]?.elapsed;
    if (previous !== undefined) {
      while (
        pauses[pauseIndex] &&
        pauses[pauseIndex].endElapsedSeconds <= previous
      ) {
        pauseIndex += 1;
      }
      const pause = pauses[pauseIndex];
      if (pause && pause.startElapsedSeconds < elapsed) {
        first = index;
        sum = 0;
      }
    }
    if (pace === null) {
      first = index + 1;
      sum = 0;
      return null;
    }
    while (
      first < index &&
      elapsed - points[first].elapsed > paceAverageWindowSeconds
    ) {
      sum -= points[first].pace ?? 0;
      first += 1;
    }
    sum += pace;
    return sum / (index - first + 1);
  });
}
