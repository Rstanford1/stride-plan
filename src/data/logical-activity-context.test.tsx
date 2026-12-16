import { prepareFitReviewConfirmation } from "./fit-review-confirmation";
import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppProvider, useAppData } from "./app-context";
import { BrowserRepository, STORAGE_KEY } from "./repository";
import { createInitialData } from "../domain/seed";
import type { ConfirmationCommand } from "../domain/logical-activity";
import { runFitImportBatch } from "./fit-import-controller";
import { FitFileParserDecoder } from "../domain/fit-decoder";
import { MemoryFitSourceStore } from "./fit-source-store";
import { createFitFixture } from "../test/fit-fixture";
import { garminConfirmation } from "./logical-activity-evidence";
import { confirmedDistance } from "../domain/logical-activity";
import type { GarminRetrieval } from "./garmin";

const command: ConfirmationCommand = {
  commandId: "command",
  activityId: "activity",
  eventId: "event",
  expectedRevision: null,
  assignedDate: "2026-11-24",
  plannedSessionId: null,
  sources: [
    {
      kind: "manual",
      sourceId: "manual",
      original: {
        id: "manual",
        date: "2026-11-24",
        updatedAt: "2026-11-24T12:00:00Z",
      },
      occurredAt: null,
      localDate: null,
      timezone: null,
    },
  ],
  recorded: {
    distanceMiles: 4,
    durationSeconds: 2400,
    averageHr: null,
    outcome: "unplanned",
    note: null,
    shoeAllocations: [],
  },
  duplicateDecisions: [],
};
describe("confirmation and concurrent app changes", () => {
  it("confirms a preserved FIT group with partial shoe credit and associates Garmin once", async () => {
    const initialData = createInitialData();
    initialData.journals.push({
      id: "separate-run",
      date: "2026-11-24",
      updatedAt: "2026-11-24T12:00:00Z",
      actualDistanceMiles: 2,
    });
    const values = new Map([[STORAGE_KEY, JSON.stringify(initialData)]]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    };
    const sources = new MemoryFitSourceStore();
    const repository = new BrowserRepository(storage, sources);
    let app!: ReturnType<typeof useAppData>;
    function Capture() {
      app = useAppData();
      return null;
    }
    render(
      <AppProvider repository={repository}>
        <Capture />
      </AppProvider>,
    );
    await waitFor(() => expect(app.ready).toBe(true));
    const importing = app.beginFitImportBatch();
    const bytes = createFitFixture({ start: new Date("2026-11-24T12:00:00Z") });
    const secondBytes = createFitFixture({
      start: new Date("2026-11-24T13:00:00Z"),
      distanceMeters: 2000,
      durationSeconds: 1200,
    });
    const batch = await runFitImportBatch({
      files: [
        { name: "synthetic.fit", loadBytes: async () => bytes },
        { name: "synthetic-warmup.fit", loadBytes: async () => secondBytes },
      ],
      existingSources: importing.existingSources,
      decoder: new FitFileParserDecoder(),
      sourceStore: sources,
      createdAt: "2026-11-24T12:00:00Z",
    });
    act(() => {
      expect(importing.commitFitImportBatch(batch)).not.toBeNull();
    });
    await waitFor(() => expect(app.data.fitSourceActivities).toHaveLength(2));
    const [recording, warmup] = app.data.fitSourceActivities;
    const source = app.data.fitSources[0];
    const session = app.data.sessions.find(
      (item) => item.scheduledDate === "2026-11-24" && item.kind !== "rest",
    )!;
    const review = {
      assignedDate: session.scheduledDate,
      plannedSessionId: session.id,
      recordings: [
        { recording, role: "work" as const, shoeId: "shoe-daily-trainer" },
        { recording: warmup, role: "warm-up" as const },
      ],
      decisions: { "journal:separate-run": "keep-both" as const },
      rpe: 7,
      notes: "Synthetic confirmation",
      outcome: "modified" as const,
      modification: "Shortened the recording",
    };
    expect(
      prepareFitReviewConfirmation(app.data, {
        ...review,
        recordings: [{ recording, role: "warm-up" }],
      }),
    ).toMatchObject({ issue: expect.stringContaining("Work role") });
    expect(
      prepareFitReviewConfirmation(app.data, {
        ...review,
        recordings: [
          review.recordings[0],
          {
            recording: { ...warmup, occurredAt: recording.occurredAt },
            role: "warm-up",
          },
        ],
      }),
    ).toMatchObject({ issue: expect.stringContaining("times overlap") });
    const originalPlan = structuredClone(app.data.sessions);
    const prepared = prepareFitReviewConfirmation(app.data, review);
    if ("issue" in prepared) throw new Error(prepared.issue);
    const request = prepared.command();
    const details = {
      commandId: request.commandId,
      logicalActivityId: request.activityId,
      confirmationEventId: request.eventId,
      assignedDate: request.assignedDate,
      plannedSessionId: request.plannedSessionId,
      recorded: request.recorded,
    };
    await act(async () => {
      expect((await app.confirmLogicalActivity(request)).status).toBe(
        "confirmed",
      );
    });
    const garmin = {
      provider: "garmin",
      activityId: "123",
      source: { sourceHash: source.sourceHash },
      relatedSourceHashes: [source.sourceHash],
    } as GarminRetrieval;
    const next = garminConfirmation(garmin, {
      ...details,
      commandId: "garmin-command",
      logicalActivityId: "new-logical",
      confirmationEventId: "new-event",
    });
    next.legacyDuplicateDecisions = request.legacyDuplicateDecisions;
    let initial;
    await act(async () => {
      initial = await app.confirmLogicalActivity(next);
    });
    expect(initial).toEqual({
      status: "review-required",
      candidates: [request.activityId],
    });
    next.duplicateDecisions = [
      { activityId: request.activityId, decision: "merge" },
    ];
    next.expectedRevision = 1;
    await act(async () => {
      expect((await app.confirmLogicalActivity(next)).status).toBe("confirmed");
    });
    expect(app.data.logicalActivities?.activities).toHaveLength(1);
    expect(
      app.data.logicalActivities?.activities[0].versions[1].sources,
    ).toHaveLength(3);
    expect(confirmedDistance(app.data.logicalActivities!)).toBe(
      request.recorded.distanceMiles,
    );
    expect(await sources.read(source.sourceHash)).toEqual(bytes);
    expect(await sources.read(app.data.fitSources[1].sourceHash)).toEqual(
      secondBytes,
    );
    expect(request.recorded.distanceMiles).toBeCloseTo(7000 / 1609.344);
    expect(request.recorded.durationSeconds).toBe(3000);
    expect(app.data.journals).toEqual(initialData.journals);
    expect(app.data.sessions).toEqual(originalPlan);
    const reopened = await new BrowserRepository(storage, sources).load();
    expect(
      reopened.logicalActivities?.activities[0].versions[1].sources,
    ).toHaveLength(3);
    expect(
      reopened.logicalActivities?.activities[0].versions[1].recorded,
    ).toMatchObject({
      fitReview: {
        recordings: [
          {
            activityId: recording.id,
            role: "work",
            shoeId: "shoe-daily-trainer",
          },
          { activityId: warmup.id, role: "warm-up" },
        ],
        rpe: 7,
      },
      note: "Synthetic confirmation",
      outcome: "modified",
      replacementDescription: "Shortened the recording",
      shoeAllocations: [
        {
          shoeId: "shoe-daily-trainer",
          distanceMiles: recording.distanceMeters / 1609.344,
        },
      ],
    });
  });
  it("recovers a lost acknowledgement without losing a concurrent import or settings edit", async () => {
    const values = new Map([
      [STORAGE_KEY, JSON.stringify(createInitialData())],
    ]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    };
    const repository = new BrowserRepository(storage);
    const target = repository as unknown as {
      commitLogical: (before: string, after: string) => Promise<null>;
    };
    const actual = target.commitLogical.bind(repository);
    let release!: () => void;
    let started!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const began = new Promise<void>((resolve) => {
      started = resolve;
    });
    vi.spyOn(target, "commitLogical").mockImplementation(
      async (before, after) => {
        started();
        await gate;
        await actual(before, after);
        throw new Error("Synthetic acknowledgement loss");
      },
    );
    let app!: ReturnType<typeof useAppData>;
    function Capture() {
      app = useAppData();
      return null;
    }
    render(
      <AppProvider repository={repository}>
        <Capture />
      </AppProvider>,
    );
    await waitFor(() => expect(app.ready).toBe(true));
    const importing = app.beginFitImportBatch();
    const batch = await runFitImportBatch({
      files: [
        { name: "synthetic.fit", loadBytes: async () => createFitFixture() },
      ],
      existingSources: importing.existingSources,
      decoder: new FitFileParserDecoder(),
      sourceStore: new MemoryFitSourceStore(),
      createdAt: "2026-11-24T12:00:00Z",
    });
    let pending!: ReturnType<typeof app.confirmLogicalActivity>;
    act(() => {
      pending = app.confirmLogicalActivity(command);
    });
    await began;
    expect(app.data.logicalActivities).toBeUndefined();
    act(() => {
      app.updateSettings({ easyHrHigh: 146 });
      expect(importing.commitFitImportBatch(batch)).not.toBeNull();
    });
    await act(async () => {
      release();
      expect((await pending).status).toBe("confirmed");
    });
    await waitFor(() =>
      expect(JSON.parse(values.get(STORAGE_KEY)!).settings.easyHrHigh).toBe(
        146,
      ),
    );
    expect(app.data.settings.easyHrHigh).toBe(146);
    expect(app.data.logicalActivities?.activities).toHaveLength(1);
    const stored = JSON.parse(values.get(STORAGE_KEY)!);
    expect(stored.logicalActivities.commands).toHaveLength(1);
    expect(stored.fitSources).toHaveLength(1);
    expect(stored.fitSourceActivities).toHaveLength(1);
  });
});
