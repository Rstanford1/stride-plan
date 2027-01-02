import { shoeCategories } from "./types";
import { z } from "zod";
import type { AppData } from "./types";
import { journalSchema as journal } from "./journal-schema";
import {
  logicalActivityStateSchema,
  validateLogicalActivityState,
} from "./logical-activity-validation";

export type DataErrorKind = "unsupported" | "corrupted" | "inaccessible";
export class DataIntegrityError extends Error {
  constructor(
    public readonly kind: DataErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "DataIntegrityError";
  }
}
export function storageError(error: unknown): DataIntegrityError {
  return error instanceof DataIntegrityError
    ? error
    : new DataIntegrityError(
        "inaccessible",
        "Storage could not be read or written. Check available disk space and file permissions, then retry.",
      );
}
const text = z.string();
const id = text.min(1);
const number = z.number().finite();
const positive = number.nonnegative();
const integer = positive.int();
const date = text.regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T12:00:00Z`);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
});
const time = text.refine(
  (value) =>
    /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)),
);
const hr = positive.max(300).optional();
const scalar = z.union([text, number, z.boolean(), z.null()]);
const lapRole = z.enum(["work", "recovery", "warm-up", "cooldown", "other"]);
const revision = z
  .object({
    id,
    changedAt: time,
    field: id,
    from: scalar,
    to: scalar,
    reason: text,
  })
  .strict();
const quantity = (units: readonly [string, ...string[]]) =>
  z.union([
    z
      .object({
        kind: z.literal("exact"),
        value: positive,
        unit: z.enum(units),
      })
      .strict(),
    z
      .object({
        kind: z.literal("range"),
        min: positive,
        max: positive,
        unit: z.enum(units),
      })
      .strict()
      .refine((value) => value.min <= value.max),
  ]);
const distanceQuantity = quantity(["m", "km", "mi"]);
const durationQuantity = quantity(["s", "min"]);
const session = z
  .object({
    id,
    sourceKey: id,
    week: integer.min(1),
    originalDate: date,
    scheduledDate: date,
    originalDistanceMiles: positive,
    plannedDistanceMiles: positive,
    title: text,
    kind: z.enum(["rest", "easy", "recovery", "workout", "long"]),
    instructions: text,
    guidance: text,
    flexible: z.boolean(),
    phase: text,
    status: z.enum(["planned", "completed", "modified", "skipped", "moved"]),
    outcomeNote: text.optional(),
    replacementDescription: text.optional(),
    revisions: z.array(revision),
  })
  .strict();
const sessionV5 = session.extend({
  kind: z.enum([
    "rest",
    "easy",
    "recovery",
    "workout",
    "long",
    "race",
    "other",
  ]),
  originalDistanceMiles: positive.nullable(),
  plannedDistanceMiles: positive.nullable(),
  originalDistance: distanceQuantity.optional(),
  plannedDistance: distanceQuantity.optional(),
  originalDuration: durationQuantity.optional(),
  plannedDuration: durationQuantity.optional(),
  sourceSessionId: id.optional(),
  sourceDayId: id.optional(),
  sourcePlanId: id.optional(),
  sourceVersionId: id.optional(),
  retiredAt: time.optional(),
});
const dayV5 = z
  .object({
    id,
    sourceDayId: id.optional(),
    sourcePlanId: id.optional(),
    sourceVersionId: id.optional(),
    originalDate: date,
    kind: z.enum(["training", "rest", "unspecified"]),
    retiredAt: time.optional(),
  })
  .strict();
const activity = z
  .object({
    id,
    sourceHash: id,
    fileName: text,
    occurredAt: time,
    distanceMiles: positive,
    durationSeconds: positive.optional(),
    averageHr: hr,
    role: z.enum([
      "primary-easy",
      "primary-long",
      "primary-workout",
      "warm-up",
      "cooldown",
      "strides",
      "unrelated",
    ]),
    plannedSessionId: id.optional(),
    bundleId: id.optional(),
    isPrimary: z.boolean(),
    importedAt: time,
    laps: z.array(
      z
        .object({
          id,
          distanceMiles: positive,
          durationSeconds: positive,
          averageHr: hr,
          role: lapRole,
        })
        .strict(),
    ),
  })
  .strict();
const shoe = z
  .object({
    id,
    name: text,
    mileageMiles: positive,
    brand: text.optional(),
    model: text.optional(),
    category: z.enum(shoeCategories).optional(),
    goalMiles: number.positive().optional(),
    isDefault: z.boolean(),
    retired: z.boolean().optional(),
  })
  .strict();
const source = z
  .object({
    id,
    sourceHash: text.regex(/^[a-f0-9]{64}$/),
    originalFileName: text,
    byteLength: integer,
    importedAt: time,
    decoderId: id,
    decoderVersion: id,
    preservationStatus: z.enum([
      "pending",
      "verified",
      "unavailable",
      "failed",
    ]),
    storedRelativePath: text.optional(),
    preservationError: text.optional(),
  })
  .strict();
const sourceActivity = z
  .object({
    id,
    sourceId: id,
    sourceIndex: integer,
    occurredAt: time,
    localDate: date.optional(),
    sport: text,
    subSport: text.optional(),
    distanceMeters: positive,
    durationSeconds: positive.optional(),
    elapsedDurationSeconds: positive.optional(),
    timerDurationSeconds: positive.optional(),
    pauses: z
      .array(
        z
          .object({
            startElapsedSeconds: positive,
            endElapsedSeconds: positive,
          })
          .strict(),
      )
      .optional(),
    averageHr: hr,
    totalAscentMeters: positive.optional(),
    recordCount: integer,
    laps: z.array(
      z
        .object({
          id,
          sourceIndex: integer,
          startTime: time.optional(),
          distanceMeters: positive,
          durationSeconds: positive,
          averageHr: hr,
        })
        .strict(),
    ),
    samples: z.array(
      z
        .object({
          id,
          sourceIndex: integer,
          timestamp: time.optional(),
          elapsedSeconds: positive.optional(),
          position: z
            .object({
              latitudeDegrees: number.min(-90).max(90),
              longitudeDegrees: number.min(-180).max(180),
            })
            .strict()
            .optional(),
          distanceMeters: positive.optional(),
          speedMetersPerSecond: positive.optional(),
          heartRate: hr,
          altitudeMeters: number.optional(),
          cadence: positive.optional(),
          powerWatts: positive.optional(),
        })
        .strict(),
    ),
  })
  .strict()
  .refine(
    ({ pauses, elapsedDurationSeconds }) =>
      !pauses?.length ||
      (elapsedDurationSeconds !== undefined &&
        pauses.every(
          (pause, index) =>
            pause.endElapsedSeconds > pause.startElapsedSeconds &&
            pause.endElapsedSeconds <= elapsedDurationSeconds &&
            (index === 0 ||
              pause.startElapsedSeconds >= pauses[index - 1].endElapsedSeconds),
        )),
    {
      message:
        "FIT timer pauses must be ordered and inside the elapsed recording.",
      path: ["pauses"],
    },
  );
const batch = z
  .object({
    id,
    createdAt: time,
    completedAt: time.optional(),
    sourceResults: z.array(
      z
        .object({
          sourceId: id,
          status: z.enum([
            "decoded",
            "failed",
            "cancelled",
            "exact-duplicate",
            "possible-duplicate",
            "excluded",
            "unresolved",
          ]),
          activityIds: z.array(id),
          errorCode: text.optional(),
          errorMessage: text.optional(),
        })
        .strict(),
    ),
  })
  .strict();
const common = {
  sessions: z.array(session),
  activities: z.array(activity),
  journals: z.array(journal),
  settings: z
    .object({
      distanceUnit: z.enum(["mi", "km"]),
      easyHrLow: hr,
      easyHrHigh: hr,
      recoveryHrHigh: hr,
    })
    .strict(),
  importFingerprints: z.array(id),
};
const resultTime = number.int().positive().optional();
const races = z
  .array(
    z
      .object({
        id,
        name: text.refine((value) => !!value.trim()),
        date,
        distance: number.positive(),
        unit: z.enum(["mi", "km"]),
        location: text.optional(),
        notes: text.optional(),
        manualSeconds: resultTime,
        officialSeconds: resultTime,
        chipSeconds: resultTime,
        gunSeconds: resultTime,
        garminSeconds: resultTime,
        activityId: id.optional(),
      })
      .strict(),
  )
  .optional();
const empty = z.array(z.never()).optional();
const versions = {
  2: z
    .object({
      ...common,
      schemaVersion: z.literal(2),
      journals: z.array(
        journal.extend({
          // v2 had no mode field; reject it rather than overwrite newer data.
          sleepEntryMode: z.undefined().optional(),
          sleep: z.enum(["a-lot", "normal", "a-little", "barely"]).optional(),
        }),
      ),
      shoes: empty,
      fitSources: empty,
      fitSourceActivities: empty,
      fitImportBatches: empty,
    })
    .strict(),
  3: z
    .object({
      ...common,
      schemaVersion: z.literal(3),
      shoes: z.array(shoe),
      fitSources: empty,
      fitSourceActivities: empty,
      fitImportBatches: empty,
    })
    .strict(),
  4: z
    .object({
      ...common,
      schemaVersion: z.literal(4),
      races,
      shoes: z.array(shoe),
      fitSources: z.array(source),
      fitSourceActivities: z.array(sourceActivity),
      fitImportBatches: z.array(batch),
    })
    .strict(),
  5: z
    .object({
      ...common,
      schemaVersion: z.literal(5),
      races,
      days: z.array(dayV5),
      sessions: z.array(sessionV5),
      shoes: z.array(shoe),
      fitSources: z.array(source),
      fitSourceActivities: z.array(sourceActivity),
      fitImportBatches: z.array(batch),
    })
    .strict(),
  7: z
    .object({
      ...common,
      schemaVersion: z.literal(7),
      races,
      days: z.array(dayV5).optional(),
      sessions: z.array(sessionV5),
      shoes: z.array(shoe),
      fitSources: z.array(source),
      fitSourceActivities: z.array(sourceActivity),
      fitImportBatches: z.array(batch),
      logicalActivities: logicalActivityStateSchema,
    })
    .strict(),
};
export function parseSnapshotJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new DataIntegrityError(
      "corrupted",
      "Saved data is not valid JSON. The original data has been retained.",
    );
  }
}
export function validateSnapshot(value: unknown): void {
  const version =
    value && typeof value === "object" && "schemaVersion" in value
      ? value.schemaVersion
      : undefined;
  if (typeof version !== "number" || !Number.isInteger(version))
    throw new DataIntegrityError(
      "corrupted",
      "Saved data has no valid schema version.",
    );
  if (
    version !== 2 &&
    version !== 3 &&
    version !== 4 &&
    version !== 5 &&
    version !== 7
  )
    throw new DataIntegrityError(
      "unsupported",
      `Snapshot version ${version} is unsupported. Use a compatible application; this build supports versions 2–5 and 7 and cannot downgrade newer data.`,
    );
  const result = versions[version].safeParse(value);
  if (!result.success)
    throw new DataIntegrityError(
      "corrupted",
      `Invalid saved record at ${result.error.issues[0].path.join(".") || "snapshot"}. No data was replaced.`,
    );
  // Validate without sanitizing/stripping the caller's original values.
  const data = result.data;
  function unique(values: string[], label: string) {
    if (new Set(values).size !== values.length)
      throw new DataIntegrityError(
        "corrupted",
        `Duplicate ${label} IDs in saved data.`,
      );
  }
  function reference(
    target: string | undefined,
    values: Set<string>,
    label: string,
  ) {
    if (target !== undefined && !values.has(target))
      throw new DataIntegrityError(
        "corrupted",
        `Missing ${label} reference in saved data.`,
      );
  }
  if ("races" in data && data.races) {
    const confirmed = new Set(
      "logicalActivities" in data
        ? data.logicalActivities.activities.map((a) => a.id)
        : [],
    );
    for (const race of data.races)
      reference(race.activityId, confirmed, "race activity");
  }
  const sessions = new Set(data.sessions.map((x) => x.id));
  const shoes = new Set(data.shoes?.map((x) => x.id));
  for (const [name, records] of Object.entries(data)) {
    if (Array.isArray(records) && name !== "importFingerprints")
      unique(
        records.map((x) => (x as { id: string }).id),
        name,
      );
  }
  unique(data.importFingerprints, "import fingerprint");
  unique(
    data.sessions.flatMap((x) => x.revisions.map((r) => r.id)),
    "revision",
  );
  for (const item of data.journals) {
    reference(item.sessionId, sessions, "journal session");
    reference(item.shoeId, shoes, "journal shoe");
  }
  for (const item of data.activities) {
    reference(item.plannedSessionId, sessions, "activity session");
    unique(
      item.laps.map((x) => x.id),
      "lap",
    );
  }
  if (data.schemaVersion === 5 || data.schemaVersion === 7) {
    if (data.schemaVersion === 7) {
      try {
        validateLogicalActivityState(data.logicalActivities);
      } catch {
        throw new DataIntegrityError(
          "corrupted",
          "Logical activity history is invalid. No data was replaced.",
        );
      }
      for (const item of data.logicalActivities.activities) {
        for (const version of item.versions) {
          reference(
            version.plannedSessionId ?? undefined,
            sessions,
            "logical activity session",
          );
          for (const allocation of version.recorded.shoeAllocations)
            reference(allocation.shoeId, shoes, "logical activity shoe");
          for (const recording of version.recorded.fitReview?.recordings ?? [])
            reference(recording.shoeId, shoes, "FIT recording shoe");
          if (version.recorded.manualEntry) {
            reference(
              version.recorded.manualEntry.sessionId,
              sessions,
              "manual entry session",
            );
            reference(
              version.recorded.manualEntry.shoeId,
              shoes,
              "manual entry shoe",
            );
          }
          for (const source of version.sources)
            if (source.kind === "manual") {
              reference(
                source.original.sessionId,
                sessions,
                "manual source session",
              );
              reference(source.original.shoeId, shoes, "manual source shoe");
              reference(
                source.legacyShoeCredit?.shoeId,
                shoes,
                "historical shoe attribution",
              );
            }
        }
      }
      for (const pending of data.logicalActivities.pending ?? []) {
        reference(
          pending.command.plannedSessionId ?? undefined,
          sessions,
          "pending activity session",
        );
        for (const allocation of pending.command.recorded.shoeAllocations)
          reference(allocation.shoeId, shoes, "pending activity shoe");
        for (const recording of pending.command.recorded.fitReview
          ?.recordings ?? [])
          reference(recording.shoeId, shoes, "pending FIT recording shoe");
        for (const source of pending.command.sources)
          if (source.kind === "manual") {
            reference(
              source.original.sessionId,
              sessions,
              "pending manual source session",
            );
            reference(
              source.original.shoeId,
              shoes,
              "pending manual source shoe",
            );
          }
      }
    }
    for (const item of data.sessions) {
      const linked = [
        item.sourceSessionId,
        item.sourceDayId,
        item.sourcePlanId,
        item.sourceVersionId,
      ];
      if (linked.some((value) => value !== undefined)) {
        if (linked.some((value) => value === undefined))
          throw new DataIntegrityError(
            "corrupted",
            "Incomplete plan source identity.",
          );
        if (
          !(data.days ?? []).some(
            (day) =>
              day.sourceDayId === item.sourceDayId &&
              day.sourcePlanId === item.sourcePlanId &&
              day.sourceVersionId === item.sourceVersionId &&
              day.originalDate === item.originalDate,
          )
        )
          throw new DataIntegrityError(
            "corrupted",
            "Session source day is missing or mismatched.",
          );
      }
      for (const [quantity, miles] of [
        [item.originalDistance, item.originalDistanceMiles],
        [item.plannedDistance, item.plannedDistanceMiles],
      ] as const) {
        if (!quantity) continue;
        const expected =
          quantity.kind === "exact"
            ? quantity.value /
              (quantity.unit === "mi"
                ? 1
                : quantity.unit === "km"
                  ? 1.609344
                  : 1609.344)
            : null;
        if (
          expected === null
            ? miles !== null
            : miles === null || Math.abs(miles - expected) > 1e-9
        )
          throw new DataIntegrityError(
            "corrupted",
            "Distance quantity and numeric projection disagree.",
          );
      }
    }
  }
  if (
    data.schemaVersion === 4 ||
    data.schemaVersion === 5 ||
    data.schemaVersion === 7
  ) {
    const sources = new Set(data.fitSources.map((x) => x.id));
    const activities = new Map(data.fitSourceActivities.map((x) => [x.id, x]));
    if (data.schemaVersion === 7) {
      const files = new Map(data.fitSources.map((x) => [x.id, x]));
      const history = data.logicalActivities.activities.flatMap(
        (x) => x.versions,
      );
      const pending = (data.logicalActivities.pending ?? []).map(
        (x) => x.command,
      );
      for (const entry of [...history, ...pending]) {
        for (const evidence of entry.sources) {
          if (evidence.kind !== "fit") continue;
          const file = files.get(evidence.sourceId);
          const recording = activities.get(evidence.activityId);
          if (
            !file ||
            file.sourceHash !== evidence.sourceHash ||
            !recording ||
            recording.sourceId !== file.id ||
            recording.occurredAt !== evidence.occurredAt ||
            (evidence.localDate !== null &&
              recording.localDate !== evidence.localDate)
          )
            throw new DataIntegrityError(
              "corrupted",
              "Missing or mismatched FIT evidence in activity history.",
            );
        }
      }
    }
    unique(
      data.fitSources.map((x) => x.sourceHash),
      "FIT hash",
    );
    for (const item of data.fitSourceActivities) {
      reference(item.sourceId, sources, "FIT source");
      unique(
        item.laps.map((x) => x.id),
        "source lap",
      );
      unique(
        item.samples.map((x) => x.id),
        "sample",
      );
    }
    for (const item of data.fitImportBatches)
      for (const result of item.sourceResults) {
        // Failed/cancelled input has a diagnostic ID but deliberately no source record.
        if (!["failed", "cancelled"].includes(result.status))
          reference(result.sourceId, sources, "batch source");
        unique(result.activityIds, "batch activity");
        for (const activityId of result.activityIds) {
          if (activities.get(activityId)?.sourceId !== result.sourceId)
            throw new DataIntegrityError(
              "corrupted",
              "Missing or mismatched batch activity reference.",
            );
        }
      }
  }
}
export function validateCurrentSnapshot(value: AppData): void {
  validateSnapshot(value);
  if (
    value.schemaVersion !== 4 &&
    value.schemaVersion !== 5 &&
    value.schemaVersion !== 7
  )
    throw new DataIntegrityError(
      "unsupported",
      "Writes require a validated current snapshot.",
    );
}
