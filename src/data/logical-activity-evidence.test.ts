import { projectShoeMileage } from "../domain/logical-activity-accounting";
import { applyConfirmation, applyCorrection } from "../domain/logical-activity";
import { validateSnapshot } from "../domain/snapshot-validation";
import { expect, it } from "vitest";
import { createInitialData } from "../domain/seed";
import type { GarminRetrieval } from "./garmin";
import {
  fitConfirmation,
  fitEvidence,
  garminConfirmation,
  garminEvidence,
  manualEvidence,
} from "./logical-activity-evidence";

it("keeps a manual training date separate from unknown original time", () => {
  expect(
    manualEvidence({
      id: "journal",
      date: "2026-11-23",
      createdAt: "2026-11-24T12:00:00Z",
      updatedAt: "2026-11-24T12:00:00Z",
    }),
  ).toEqual({
    kind: "manual",
    sourceId: "journal",
    original: {
      id: "journal",
      date: "2026-11-23",
      createdAt: "2026-11-24T12:00:00Z",
      updatedAt: "2026-11-24T12:00:00Z",
    },
    occurredAt: null,
    localDate: "2026-11-23",
    timezone: null,
  });
});
it("retains FIT source identity and recorded time, and refuses unverified sources", () => {
  const data = createInitialData();
  data.fitSources.push({
    id: "source",
    sourceHash: "a".repeat(64),
    originalFileName: "synthetic.fit",
    byteLength: 1,
    importedAt: "2026-11-24T12:00:00Z",
    decoderId: "test",
    decoderVersion: "1",
    preservationStatus: "verified",
  });
  data.fitSourceActivities.push({
    id: "recording",
    sourceId: "source",
    sourceIndex: 0,
    occurredAt: "2026-11-23T23:30:00Z",
    localDate: "2026-11-23",
    sport: "running",
    distanceMeters: 1000,
    recordCount: 0,
    laps: [],
    samples: [],
  });
  expect(fitEvidence(data, "recording")).toMatchObject({
    kind: "fit",
    sourceId: "source",
    activityId: "recording",
    occurredAt: "2026-11-23T23:30:00Z",
    localDate: "2026-11-23",
    timezone: null,
  });
  data.fitSources[0].preservationStatus = "failed";
  expect(() => fitEvidence(data, "recording")).toThrow(/preserved/);
});
it("keeps Garmin provider ID distinct from FIT hash", () => {
  const result = {
    provider: "garmin",
    activityId: "123",
    source: { sourceHash: "a".repeat(64) },
  } as GarminRetrieval;
  expect(garminEvidence(result)).toEqual({
    kind: "garmin",
    providerId: "123",
    sourceHash: "a".repeat(64),
    occurredAt: null,
    localDate: null,
    timezone: null,
  });
  expect(
    garminEvidence({
      ...result,
      relatedSourceHashes: ["a".repeat(64), "b".repeat(64)],
    }),
  ).toMatchObject({ relatedSourceHashes: ["a".repeat(64), "b".repeat(64)] });
});
it("requires callers to supply the assigned date and plan association for FIT and Garmin commands", () => {
  const { data, details } = recordingFixture();
  expect(fitConfirmation(data, "recording", details)).toMatchObject({
    assignedDate: "2026-11-24",
    plannedSessionId: "chosen-session",
    sources: [{ occurredAt: "2026-11-23T23:30:00Z" }],
  });
  const garmin = {
    provider: "garmin",
    activityId: "123",
    source: { sourceHash: "a".repeat(64) },
  } as GarminRetrieval;
  expect(
    garminConfirmation(garmin, { ...details, plannedSessionId: null }),
  ).toMatchObject({
    assignedDate: "2026-11-24",
    plannedSessionId: null,
    sources: [{ providerId: "123" }],
  });
});

function recordingFixture() {
  const data = createInitialData();
  data.fitSources.push({
    id: "source",
    sourceHash: "a".repeat(64),
    originalFileName: "synthetic.fit",
    byteLength: 1,
    importedAt: "2026-11-24T12:00:00Z",
    decoderId: "test",
    decoderVersion: "1",
    preservationStatus: "verified",
  });
  data.fitSourceActivities.push({
    id: "recording",
    sourceId: "source",
    sourceIndex: 0,
    occurredAt: "2026-11-23T23:30:00Z",
    sport: "running",
    distanceMeters: 1000,
    recordCount: 0,
    laps: [],
    samples: [],
  });
  const details = {
    commandId: "command",
    logicalActivityId: "logical",
    confirmationEventId: "event",
    assignedDate: "2026-11-24",
    plannedSessionId: "chosen-session",
    recorded: {
      distanceMiles: 1,
      durationSeconds: 600,
      averageHr: null,
      outcome: "completed" as const,
      note: null,
      shoeAllocations: [],
    },
  };
  return { data, details };
}

it("checks FIT ownership and pause bounds on reopening confirmed history", () => {
  const { data, details } = recordingFixture();
  const recording = data.fitSourceActivities[0];
  recording.elapsedDurationSeconds = 800;
  recording.pauses = [{ startElapsedSeconds: 600, endElapsedSeconds: 720 }];
  const command = fitConfirmation(data, "recording", {
    ...details,
    plannedSessionId: null,
  });
  const result = applyConfirmation(
    { activities: [], commands: [] },
    command,
    "2026-11-24T12:00:00Z",
  );
  if (result.status !== "confirmed") throw new Error(result.status);
  const saved = { ...data, schemaVersion: 7, logicalActivities: result.state };
  const reopen = () => validateSnapshot(JSON.parse(JSON.stringify(saved)));
  reopen();
  recording.pauses[0].endElapsedSeconds = 801;
  expect(reopen).toThrow();
  recording.pauses[0].endElapsedSeconds = 720;
  data.fitSources.push({
    ...data.fitSources[0],
    id: "second",
    sourceHash: "b".repeat(64),
  });
  recording.sourceId = "second";
  expect(reopen).toThrow(/FIT evidence/);
});

it("preserves one corrected credit after retry, shoe retirement and restart", () => {
  const { data, details } = recordingFixture();
  data.shoes = ["old", "new"].map((id) => ({
    id,
    name: id,
    mileageMiles: 10,
    isDefault: false,
    retired: false,
  }));
  const command = fitConfirmation(data, "recording", {
    ...details,
    plannedSessionId: null,
    recorded: {
      ...details.recorded,
      shoeAllocations: [{ shoeId: "old", distanceMiles: 1 }],
    },
  });
  const time = "2026-11-24T12:00:00Z";
  const first = applyConfirmation(
    { activities: [], commands: [] },
    command,
    time,
  );
  if (first.status !== "confirmed") throw new Error(first.status);
  const correction = {
    commandId: "edit",
    activityId: command.activityId,
    expectedRevision: 1,
    assignedDate: command.assignedDate,
    plannedSessionId: null,
    reason: "wrong pair",
    recorded: {
      ...details.recorded,
      shoeAllocations: [{ shoeId: "new", distanceMiles: 1 }],
    },
  };
  const edited = applyCorrection(first.state, correction, time);
  Object.assign(data.shoes[1], {
    name: "Renamed",
    brand: "Example",
    model: "Hill",
    category: "Trail Shoe",
    goalMiles: 400,
    retired: true,
  });
  const saved = JSON.parse(
    JSON.stringify({
      ...data,
      schemaVersion: 7,
      logicalActivities: edited.state,
    }),
  );
  validateSnapshot(saved);
  const retry = applyCorrection(saved.logicalActivities, correction, time);
  expect(retry.state.activities[0].versions).toHaveLength(2);
  expect(saved.shoes).toEqual(data.shoes);
  const projection = projectShoeMileage({
    ...saved,
    logicalActivities: retry.state,
  });
  expect(projection.contributions).toHaveLength(1);
  expect(projection.totals.get("old")).toBe(10);
  expect(projection.totals.get("new")).toBe(11);
});

it("rejects a pending command whose original FIT hash changed", () => {
  const { data, details } = recordingFixture();
  const command = fitConfirmation(data, "recording", {
    ...details,
    plannedSessionId: null,
  });
  const saved = {
    ...data,
    schemaVersion: 7,
    logicalActivities: {
      activities: [],
      commands: [],
      pending: [
        { id: command.commandId, command, createdAt: "2026-11-24T12:00:00Z" },
      ],
    },
  };
  validateSnapshot(saved);
  data.fitSources[0].sourceHash = "b".repeat(64);
  expect(() => validateSnapshot(saved)).toThrow(/FIT evidence/);
});
