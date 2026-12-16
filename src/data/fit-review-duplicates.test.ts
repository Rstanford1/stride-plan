import { expect, it } from "vitest";
import { createInitialData } from "../domain/seed";
import type { FitSourceActivity } from "../domain/types";
import { fitReviewDuplicates } from "./fit-review-duplicates";
import { manualEvidence } from "./logical-activity-evidence";

it("keeps deferred matches separate and exposes legacy manual evidence for an explicit merge decision", () => {
  const assignedDate = "2026-11-04";
  const occurredAt = `${assignedDate}T07:30:00Z`;
  const data = createInitialData();
  const recording: FitSourceActivity = {
    id: "recording",
    sourceId: "file",
    sourceIndex: 0,
    occurredAt,
    localDate: assignedDate,
    sport: "running",
    distanceMeters: 8_000,
    recordCount: 0,
    laps: [],
    samples: [],
  };
  data.fitSources = [
    {
      id: "file",
      sourceHash: "a".repeat(64),
      originalFileName: "synthetic.fit",
      byteLength: 99,
      importedAt: occurredAt,
      decoderId: "test",
      decoderVersion: "1",
      preservationStatus: "unavailable",
    },
  ];
  data.journals = [
    {
      id: "legacy",
      date: assignedDate,
      updatedAt: occurredAt,
      durationSeconds: 1800,
      actualDistanceMiles: 4,
      rpe: 6,
      note: "Original feedback",
    },
  ];
  data.logicalActivities = {
    activities: [],
    commands: [],
    pending: [
      {
        id: "deferred",
        createdAt: occurredAt,
        command: {
          commandId: "deferred",
          activityId: "pending-activity",
          eventId: "pending-event",
          expectedRevision: null,
          assignedDate,
          plannedSessionId: null,
          sources: [
            manualEvidence({
              id: "new-manual",
              date: assignedDate,
              updatedAt: occurredAt,
            }),
          ],
          recorded: {
            distanceMiles: 6,
            durationSeconds: null,
            averageHr: null,
            outcome: "unplanned",
            note: null,
            shoeAllocations: [],
          },
          duplicateDecisions: [],
        },
      },
    ],
  };
  const original = structuredClone(data);
  const candidates = fitReviewDuplicates(data, [recording], null);
  expect(candidates).toMatchObject([
    { id: "pending:deferred", pending: true, canMerge: false, distance: 6 },
    {
      id: "journal:legacy",
      pending: false,
      canMerge: true,
      distance: 4,
      duration: 1800,
      manualFeedback: { rpe: 6, notes: "Original feedback" },
    },
  ]);
  expect(data).toEqual(original);
});
