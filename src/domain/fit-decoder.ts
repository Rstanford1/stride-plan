import FitParser, { type ParsedFit } from "fit-file-parser";
import type { FitSourceSample } from "./types";

type ParsedLap = NonNullable<ParsedFit["laps"]>[number];
type ParsedSession = NonNullable<ParsedFit["sessions"]>[number];
type ParsedRecord = NonNullable<ParsedFit["records"]>[number];

export const FIT_DECODER_ID = "fit-file-parser";
export const FIT_DECODER_VERSION = "6.2.7";

export type FitDecodeErrorCode =
  "invalid-fit" | "integrity-failed" | "no-session" | "decode-failed";

export class FitDecodeError extends Error {
  constructor(
    readonly code: FitDecodeErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "FitDecodeError";
  }
}

export interface DecodedFitLap {
  sourceIndex: number;
  startTime?: string;
  distanceMeters: number;
  durationSeconds: number;
  averageHr?: number;
}

export interface DecodedFitActivity {
  sourceIndex: number;
  occurredAt: string;
  sport: string;
  subSport?: string;
  distanceMeters: number;
  durationSeconds?: number;
  elapsedDurationSeconds?: number;
  timerDurationSeconds?: number;
  pauses?: { startElapsedSeconds: number; endElapsedSeconds: number }[];
  averageHr?: number;
  totalAscentMeters?: number;
  recordCount: number;
  laps: DecodedFitLap[];
  samples: DecodedFitSample[];
}

export type DecodedFitSample = Omit<FitSourceSample, "id">;

export interface FitDecodeResult {
  decoderId: string;
  decoderVersion: string;
  protocolVersions: number[];
  profileVersions: number[];
  activities: DecodedFitActivity[];
}

export interface FitDecoder {
  decode(bytes: Uint8Array): Promise<FitDecodeResult>;
}

function optionalIso(value: Date | undefined): string | undefined {
  if (!value || Number.isNaN(value.getTime())) return undefined;
  return value.toISOString();
}

function normalizeLap(lap: ParsedLap, sourceIndex: number): DecodedFitLap {
  return {
    sourceIndex,
    startTime: optionalIso(lap.start_time),
    distanceMeters: lap.total_distance ?? 0,
    durationSeconds: lap.total_timer_time ?? lap.total_elapsed_time ?? 0,
    averageHr: lap.avg_heart_rate,
  };
}

function normalizeSample(
  record: ParsedRecord,
  sourceIndex: number,
  activityStartMilliseconds: number,
): DecodedFitSample {
  const timestamp = optionalIso(record.timestamp);
  const elapsed =
    timestamp === undefined
      ? undefined
      : (Date.parse(timestamp) - activityStartMilliseconds) / 1000;
  // fit-file-parser converts FIT semicircles to degrees.
  const latitudeDegrees = record.position_lat;
  const longitudeDegrees = record.position_long;
  const position =
    latitudeDegrees !== undefined &&
    longitudeDegrees !== undefined &&
    Math.abs(latitudeDegrees) <= 90 &&
    Math.abs(longitudeDegrees) <= 180
      ? { latitudeDegrees, longitudeDegrees }
      : undefined;
  return {
    sourceIndex,
    timestamp,
    elapsedSeconds: elapsed !== undefined && elapsed >= 0 ? elapsed : undefined,
    position,
    distanceMeters: record.distance,
    speedMetersPerSecond: record.enhanced_speed ?? record.speed,
    heartRate: record.heart_rate,
    altitudeMeters: record.enhanced_altitude ?? record.altitude,
    cadence: record.cadence,
    powerWatts: record.power,
  };
}

function sessionLaps(
  document: ParsedFit,
  session: ParsedSession,
  sessionCount: number,
): ParsedLap[] {
  if (session.laps?.length) return session.laps;
  if (sessionCount === 1) return document.laps ?? [];
  const start = session.start_time?.getTime();
  const duration = session.total_elapsed_time ?? session.total_timer_time;
  if (start === undefined || duration === undefined) return [];
  const end = start + duration * 1000;
  return (document.laps ?? []).filter((lap) => {
    const lapStart = lap.start_time?.getTime();
    return lapStart !== undefined && lapStart >= start && lapStart <= end;
  });
}

/** Only complete timer stop/resume pairs inside the source session define pauses. */
export function recordedTimerPauses(
  events: ParsedFit["events"],
  sessionStart: number,
  elapsedDuration?: number,
): NonNullable<DecodedFitActivity["pauses"]> {
  if (
    !Number.isFinite(sessionStart) ||
    !elapsedDuration ||
    !Number.isFinite(elapsedDuration)
  )
    return [];
  const pauses: NonNullable<DecodedFitActivity["pauses"]> = [];
  let lastElapsed = -1;
  let stoppedAt: number | undefined;
  for (const event of events ?? []) {
    if (
      event.event !== "timer" ||
      (event.event_type !== "start" && event.event_type !== "stop_all")
    )
      continue;
    const elapsed = ((event.timestamp?.getTime() ?? NaN) - sessionStart) / 1000;
    if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed > elapsedDuration)
      continue;
    if (elapsed < lastElapsed) return [];
    lastElapsed = elapsed;
    if (event.event_type === "stop_all") {
      stoppedAt ??= elapsed;
    } else {
      if (stoppedAt !== undefined && elapsed > stoppedAt) {
        pauses.push({
          startElapsedSeconds: stoppedAt,
          endElapsedSeconds: elapsed,
        });
      }
      stoppedAt = undefined;
    }
  }
  return pauses;
}

function normalizeDocument(
  document: ParsedFit,
  documentIndex: number,
): DecodedFitActivity[] {
  const sessions = document.sessions ?? [];
  return sessions.map((session, sessionIndex) => {
    const occurredAt = optionalIso(session.start_time ?? session.timestamp);
    if (!occurredAt) {
      throw new FitDecodeError(
        "decode-failed",
        "A FIT session is missing a usable start time.",
      );
    }
    const pauses = recordedTimerPauses(
      document.events,
      session.start_time?.getTime() ?? NaN,
      session.total_elapsed_time,
    );
    const laps = sessionLaps(document, session, sessions.length);
    const records =
      session.laps?.flatMap((lap) => lap.records ?? []) ??
      (sessions.length === 1 ? (document.records ?? []) : []);
    return {
      sourceIndex: documentIndex * 1000 + sessionIndex,
      occurredAt,
      sport: String(session.sport ?? "unknown"),
      subSport:
        session.sub_sport === undefined ? undefined : String(session.sub_sport),
      distanceMeters: session.total_distance ?? 0,
      durationSeconds: session.total_timer_time ?? session.total_elapsed_time,
      elapsedDurationSeconds: session.total_elapsed_time,
      timerDurationSeconds: session.total_timer_time,
      ...(pauses.length > 0 ? { pauses } : {}),
      averageHr: session.avg_heart_rate,
      totalAscentMeters: session.total_ascent,
      recordCount: records.length,
      laps: laps.map(normalizeLap),
      samples: records.map((record, recordIndex) =>
        normalizeSample(record, recordIndex, new Date(occurredAt).getTime()),
      ),
    };
  });
}

function classifyDecodeFailure(error: unknown): FitDecodeError {
  if (error instanceof FitDecodeError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.toLowerCase();
  const code: FitDecodeErrorCode = normalized.includes("crc")
    ? "integrity-failed"
    : normalized.includes("fit") || normalized.includes("header")
      ? "invalid-fit"
      : "decode-failed";
  return new FitDecodeError(code, message, {
    cause: error,
  });
}

export class FitFileParserDecoder implements FitDecoder {
  async decode(bytes: Uint8Array): Promise<FitDecodeResult> {
    if (bytes.byteLength === 0)
      throw new FitDecodeError("invalid-fit", "The FIT file is empty.");
    const parser = new FitParser({
      force: false,
      strict: true,
      lengthUnit: "m",
      speedUnit: "m/s",
      elapsedRecordField: true,
      mode: "both",
    });
    try {
      const input = Uint8Array.from(bytes).buffer;
      const documents = await parser.parseFilesAsync(input);
      const activities = documents.flatMap(normalizeDocument);
      if (activities.length === 0)
        throw new FitDecodeError(
          "no-session",
          "The FIT file does not contain an activity session.",
        );
      return {
        decoderId: FIT_DECODER_ID,
        decoderVersion: FIT_DECODER_VERSION,
        protocolVersions: documents.flatMap((item) =>
          item.protocolVersion === undefined ? [] : [item.protocolVersion],
        ),
        profileVersions: documents.flatMap((item) =>
          item.profileVersion === undefined ? [] : [item.profileVersion],
        ),
        activities,
      };
    } catch (error) {
      throw classifyDecodeFailure(error);
    }
  }
}
