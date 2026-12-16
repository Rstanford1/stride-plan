import {
  initialFitCorrection,
  prepareFitFeedbackCorrection,
} from "./fit-feedback-correction";
import { expect, it } from "vitest";
import { sha256Hex } from "../domain/fit-hash";
import {
  logicalActivityCredits,
  projectShoeMileage,
} from "../domain/logical-activity-accounting";
import { createInitialData } from "../domain/seed";
import { createFitFixture } from "../test/fit-fixture";
import {
  clearFitShoe,
  prepareFitReviewConfirmation,
} from "./fit-review-confirmation";
import { MemoryFitSourceStore } from "./fit-source-store";
import { manualEvidence } from "./logical-activity-evidence";
import { BrowserRepository, STORAGE_KEY } from "./repository";

async function mergeFixture(legacy = false) {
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
  if (legacy) {
    data.journals = [manual];
    data.shoes.find(({ id }) => id === shoeId)!.mileageMiles = 8;
  }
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
  return {
    data,
    date,
    session,
    shoeId,
    bytes,
    sourceHash,
    sources,
    recording,
    storage,
    repository,
    manual,
  };
}

it("merges into the confirmed manual revision with one plan and shoe credit", async () => {
  const {
    data,
    date,
    session,
    shoeId,
    bytes,
    sourceHash,
    sources,
    recording,
    storage,
    repository,
    manual,
  } = await mergeFixture();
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

it.each([
  ["included", 9],
  ["excluded", 13],
] as const)(
  "merges a legacy journal with previous shoe mileage %s",
  async (choice, expectedMileage) => {
    const {
      data,
      date,
      session,
      shoeId,
      bytes,
      sourceHash,
      sources,
      recording,
      storage,
      repository,
      manual,
    } = await mergeFixture(true);
    const candidateId = `journal:${manual.id}`;
    const draft = {
      recordings: [{ recording, role: "work" as const }],
      assignedDate: date,
      plannedSessionId: session.id,
      decisions: { [candidateId]: "merge" as const },
      rpe: null,
      notes: "",
      outcome: "completed" as const,
      modification: "",
    };
    expect(prepareFitReviewConfirmation(data, draft)).toMatchObject({
      issue: expect.stringContaining("already in the shoe total"),
    });
    const reviewed = {
      ...draft,
      legacyShoeDecisions: { [candidateId]: choice },
    };
    if (choice === "included") {
      const insufficient = structuredClone(data);
      insufficient.shoes.find(({ id }) => id === shoeId)!.mileageMiles = 3;
      expect(
        prepareFitReviewConfirmation(insufficient, reviewed),
      ).toMatchObject({
        issue: expect.stringContaining("available shoe balance"),
      });
      expect(
        prepareFitReviewConfirmation(data, {
          ...reviewed,
          recordings: [{ ...draft.recordings[0], shoeId: clearFitShoe }],
        }),
      ).toMatchObject({
        historicalCredit: { shoeId, distanceMiles: 4 },
        preview: { shoeAllocations: [] },
      });
    }
    const prepared = prepareFitReviewConfirmation(data, reviewed);
    if ("issue" in prepared) throw new Error(prepared.issue);
    expect(prepared.historicalCredit).toEqual(
      choice === "included" ? { shoeId, distanceMiles: 4 } : undefined,
    );
    const request = prepared.command();
    expect(request.legacyDuplicateDecisions).toEqual([
      { candidateId, decision: "merge" },
    ]);
    const saved = await repository.confirmLogicalActivity(request);
    expect(saved.result.status).toBe("confirmed");
    expect((await repository.confirmLogicalActivity(request)).result).toEqual(
      saved.result,
    );
    const reopened = await new BrowserRepository(storage, sources).load();
    expect(logicalActivityCredits(reopened.logicalActivities)).toHaveLength(1);
    expect(projectShoeMileage(reopened)).toMatchObject({ unresolved: [] });
    expect(projectShoeMileage(reopened).totals.get(shoeId)).toBe(
      expectedMileage,
    );
    if (choice === "included") {
      const activity = reopened.logicalActivities!.activities[0];
      const version = activity.versions[0];
      const revised = prepareFitFeedbackCorrection(
        reopened,
        activity.id,
        version,
        {
          ...initialFitCorrection(version),
          reason: "Correct shoe and effort",
          notes: "Revised feedback",
          rpe: 8,
          shoes: { [recording.id]: "shoe-workout" },
        },
      );
      if ("issue" in revised) throw new Error(revised.issue);
      const correction = revised.command();
      const current = new BrowserRepository(storage, sources);
      await current.load();
      const corrected = await current.correctLogicalActivity(correction);
      expect((await current.correctLogicalActivity(correction)).result).toEqual(
        corrected.result,
      );
      const afterCorrection = await new BrowserRepository(
        storage,
        sources,
      ).load();
      const versions =
        afterCorrection.logicalActivities!.activities[0].versions;
      expect(versions[0]).toEqual(version);
      expect(versions[1].sources).toEqual(version.sources);
      expect(versions[1].recorded).toMatchObject({
        distanceMiles: 5,
        note: "Revised feedback",
        fitReview: { rpe: 8 },
        shoeAllocations: [{ shoeId: "shoe-workout", distanceMiles: 5 }],
      });
      expect(projectShoeMileage(afterCorrection).totals.get(shoeId)).toBe(4);
      expect(
        projectShoeMileage(afterCorrection).totals.get("shoe-workout"),
      ).toBe(5);
      expect(afterCorrection.journals).toEqual([manual]);
    }
    expect(reopened.journals).toEqual([manual]);
    expect(reopened.sessions).toEqual(data.sessions);
    expect(await sources.read(sourceHash)).toEqual(bytes);
  },
);
