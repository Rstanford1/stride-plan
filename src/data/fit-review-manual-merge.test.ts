import { expect, it } from "vitest";
import { sha256Hex } from "../domain/fit-hash";
import {
  logicalActivityCredits,
  projectShoeMileage,
} from "../domain/logical-activity-accounting";
import { createInitialData } from "../domain/seed";
import { createFitFixture } from "../test/fit-fixture";
import { prepareFitReviewConfirmation } from "./fit-review-confirmation";
import { MemoryFitSourceStore } from "./fit-source-store";
import { manualEvidence } from "./logical-activity-evidence";
import { BrowserRepository, STORAGE_KEY } from "./repository";

it("merges into the confirmed manual revision with one plan and shoe credit", async () => {
  const data = createInitialData();
  const date = "2026-11-24";
  const occurredAt = `${date}T12:00:00Z`;
  const session = data.sessions.find(
    ({ scheduledDate, kind }) => scheduledDate === date && kind !== "rest",
  )!;
  const shoeId = "shoe-daily-trainer";
  const bytes = createFitFixture({
    start: new Date(occurredAt),
    distanceMeters: 8046.72,
    durationSeconds: 2450,
  });
  const sourceHash = await sha256Hex(bytes);
  const sources = new MemoryFitSourceStore();
  const preserved = await sources.preserve(sourceHash, bytes);
  data.fitSources = [
    {
      id: "source",
      sourceHash,
      originalFileName: "synthetic.fit",
      byteLength: bytes.length,
      importedAt: occurredAt,
      decoderId: "test",
      decoderVersion: "1",
      preservationStatus: preserved.status,
      storedRelativePath: preserved.storedRelativePath,
    },
  ];
  const recording = {
    id: "fit-run",
    sourceId: "source",
    sourceIndex: 0,
    occurredAt,
    localDate: date,
    sport: "running",
    distanceMeters: 8046.72,
    durationSeconds: 2450,
    averageHr: 165,
    recordCount: 0,
    laps: [],
    samples: [],
  };
  data.fitSourceActivities = [recording];
  const values = new Map([[STORAGE_KEY, JSON.stringify(data)]]);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  const repository = new BrowserRepository(storage, sources);
  await repository.load();
  const manual = {
    id: "original-manual",
    sessionId: session.id,
    date,
    updatedAt: occurredAt,
    actualDistanceMiles: 4,
    durationSeconds: 2400,
    shoeId,
    rpe: 6,
    note: "Felt steady",
  };
  const first = await repository.confirmLogicalActivity({
    commandId: "manual-confirmation",
    activityId: "existing-run",
    eventId: "original-event",
    expectedRevision: null,
    assignedDate: date,
    plannedSessionId: session.id,
    sources: [manualEvidence(manual)],
    duplicateDecisions: [],
    recorded: {
      distanceMiles: 4,
      durationSeconds: 2400,
      averageHr: null,
      outcome: "completed",
      note: manual.note,
      shoeAllocations: [{ shoeId, distanceMiles: 4 }],
      manualEntry: manual,
    },
  });
  expect(first.result.status).toBe("confirmed");
  const draft = {
    recordings: [{ recording, role: "work" as const }],
    assignedDate: date,
    plannedSessionId: session.id,
    decisions: { "confirmed:existing-run": "merge" as const },
    rpe: null,
    notes: "",
    outcome: "completed" as const,
    modification: "",
  };
  expect(
    prepareFitReviewConfirmation(first.data, {
      ...draft,
      plannedSessionId: null,
    }),
  ).toMatchObject({ issue: expect.stringContaining("plan association") });
  const prepared = prepareFitReviewConfirmation(first.data, draft);
  if ("issue" in prepared) throw new Error(prepared.issue);
  const request = prepared.command();
  expect(request).toMatchObject({
    expectedRevision: 1,
    mergeRecordedChoice: "use-incoming",
  });
  const result = await repository.confirmLogicalActivity(request);
  const replay = await repository.confirmLogicalActivity(request);
  expect(result.result).toMatchObject({
    status: "confirmed",
    receipt: {
      logicalActivityId: "existing-run",
      committedRevision: 2,
      confirmationEventId: "original-event",
    },
  });
  expect(replay.result).toEqual(result.result);
  const reopened = await new BrowserRepository(storage, sources).load();
  expect(logicalActivityCredits(reopened.logicalActivities)).toHaveLength(1);
  expect(projectShoeMileage(reopened).totals.get(shoeId)).toBe(5);
  const versions = reopened.logicalActivities!.activities[0].versions;
  expect(versions[0].recorded.manualEntry).toEqual(manual);
  expect(versions[1]).toMatchObject({
    plannedSessionId: session.id,
    sources: [
      { kind: "manual", original: manual },
      { kind: "fit", activityId: recording.id },
    ],
    recorded: {
      distanceMiles: 5,
      durationSeconds: 2450,
      note: "Felt steady",
      fitReview: { rpe: 6 },
      manualEntry: {
        actualDistanceMiles: 5,
        durationSeconds: 2450,
        rpe: 6,
        note: "Felt steady",
      },
      shoeAllocations: [{ shoeId, distanceMiles: 5 }],
    },
  });
  expect(reopened.sessions).toEqual(data.sessions);
  expect(await sources.read(sourceHash)).toEqual(bytes);
});
