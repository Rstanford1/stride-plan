import {
  fitConfirmation,
  fitEvidence,
  manualEvidence,
} from "./logical-activity-evidence";
import {
  confirmedManualFitMerge,
  fitReviewDuplicates,
  legacyManualFitMerge,
} from "./fit-review-duplicates";
import type {
  FitDuplicateDecisions,
  LegacyShoeDecisions,
} from "./fit-review-duplicates";
import { fitReviewMatches } from "../domain/fit-review-match";
import type {
  ConfirmationCommand,
  FitReviewRole,
  RecordedValues,
} from "../domain/logical-activity";
import type { AppData, FitSourceActivity } from "../domain/types";

export const clearFitShoe = "@no-shoe";

type FitReviewRecording = {
  recording: FitSourceActivity;
  role: FitReviewRole;
  shoeId?: string;
};

function nonOverlapping(recordings: FitSourceActivity[]): boolean {
  const ordered = recordings
    .map((item) => ({
      start: Date.parse(item.occurredAt),
      elapsed: item.elapsedDurationSeconds,
    }))
    .sort((a, b) => a.start - b.start);
  return ordered.every(
    ({ start, elapsed }, index) =>
      Number.isFinite(start) &&
      elapsed !== undefined &&
      Number.isFinite(elapsed) &&
      elapsed > 0 &&
      (index === ordered.length - 1 ||
        start + elapsed * 1000 <= ordered[index + 1].start),
  );
}

function completeSum(values: (number | null | undefined)[]): number | null {
  let total = 0;
  for (const value of values) {
    if (value == null) return null;
    total += value;
  }
  return total;
}

export function prepareFitReviewConfirmation(
  data: AppData,
  review: {
    recordings: FitReviewRecording[];
    assignedDate: string;
    plannedSessionId: string | null;
    decisions: FitDuplicateDecisions;
    legacyShoeDecisions?: LegacyShoeDecisions;
    rpe: number | null;
    notes: string;
    outcome: "" | "completed" | "modified";
    modification: string;
  },
):
  | { issue: string }
  | {
      preview: RecordedValues;
      historicalCredit?: { shoeId: string; distanceMiles: number };
      command: () => ConfirmationCommand;
    } {
  const recordings = review.recordings.map(({ recording }) => recording);
  const [first, ...supporting] = recordings;
  if (!first) return { issue: "Choose at least one recording." };
  if (
    recordings.some(
      (item) =>
        data.fitSources.find(({ id }) => id === item.sourceId)
          ?.preservationStatus !== "verified",
    )
  )
    return {
      issue:
        "Every original FIT file must be verified in the Windows app before confirmation.",
    };
  if (supporting.length && !nonOverlapping(recordings))
    return {
      issue:
        "The recording times overlap or are incomplete. Leave recordings in the queue for separate review to confirm the rest.",
    };

  const initialDuplicates = fitReviewDuplicates(
    data,
    recordings,
    review.plannedSessionId,
  );
  const mergeChoices = initialDuplicates.filter(
    ({ id }) => review.decisions[id] === "merge",
  );
  const mergeId = mergeChoices.length === 1 ? mergeChoices[0].id : undefined;
  const merge = mergeId ? confirmedManualFitMerge(data, mergeId) : undefined;
  const legacy = mergeId ? legacyManualFitMerge(data, mergeId) : undefined;
  if (mergeChoices.length && ((!merge && !legacy) || supporting.length))
    return { issue: "This duplicate decision is available for preview only." };

  const existingDate = merge?.version.assignedDate ?? legacy?.date;
  const existingSession = merge
    ? merge.version.plannedSessionId
    : (legacy?.sessionId ?? null);
  if (
    (merge || legacy) &&
    (existingDate !== review.assignedDate ||
      existingSession !== review.plannedSessionId)
  )
    return {
      issue:
        "Use the manual activity’s training date and plan association before merging.",
    };
  if (merge && merge.version.recorded.shoeAllocations.length > 1)
    return {
      issue:
        "The manual activity has split shoe credit. Review that credit before merging.",
    };

  let historicalCredit:
    { shoeId: string; distanceMiles: number } | null | undefined;
  if (legacy?.shoeId && mergeId) {
    const choice = review.legacyShoeDecisions?.[mergeId];
    if (!choice)
      return {
        issue:
          "Choose whether the older run’s mileage is already in the shoe total.",
      };
    if (choice === "included") {
      const shoeId = legacy.shoeId;
      const balance =
        data.shoes.find(({ id }) => id === shoeId)?.mileageMiles ?? 0;
      const claimed = (data.logicalActivities?.activities ?? [])
        .flatMap((activity) => activity.versions.at(-1)?.sources ?? [])
        .reduce(
          (miles, source) =>
            source.kind === "manual" &&
            source.legacyShoeCredit?.shoeId === shoeId
              ? miles + source.legacyShoeCredit.distanceMiles
              : miles,
          0,
        );
      if (
        legacy.actualDistanceMiles === undefined ||
        legacy.actualDistanceMiles > balance - claimed
      )
        return {
          issue:
            "The older mileage cannot be verified against the available shoe balance.",
        };
      historicalCredit = { shoeId, distanceMiles: legacy.actualDistanceMiles };
    } else historicalCredit = null;
  }
  const manualSources =
    merge?.version.sources ??
    (legacy ? [manualEvidence(legacy, historicalCredit)] : []);
  const duplicates = manualSources.length
    ? fitReviewDuplicates(
        data,
        recordings,
        review.plannedSessionId,
        manualSources,
      )
    : initialDuplicates;
  if (duplicates.some(({ id }) => !review.decisions[id]))
    return {
      issue:
        "Return to Match to decide the possible duplicates for these recordings.",
    };
  if (
    duplicates.some(
      ({ id, pending }) => pending || review.decisions[id] === "review-later",
    )
  )
    return { issue: "This duplicate decision is available for preview only." };
  if (
    duplicates.some(
      ({ id }) => id !== mergeId && review.decisions[id] === "merge",
    )
  )
    return { issue: "Confirm one duplicate merge at a time." };

  const planned = review.plannedSessionId !== null;
  const modification = review.modification.trim();
  if (planned) {
    const { candidates } = fitReviewMatches(data, first, review.assignedDate);
    const available = candidates.some(
      ({ session, claimed }) =>
        session.id === review.plannedSessionId &&
        (!claimed || !!merge || !!legacy) &&
        session.scheduledDate === review.assignedDate,
    );
    if (!available)
      return {
        issue:
          "Choose an available session scheduled on the assigned training date.",
      };
    if (!review.recordings.some(({ role }) => role === "work"))
      return {
        issue: "A linked review needs a Work role to credit a planned session.",
      };
    if (
      review.outcome !== "completed" &&
      !(review.outcome === "modified" && modification)
    )
      return {
        issue: "Choose the plan outcome and describe any modification.",
      };
  }

  const distances = recordings.map((item) =>
    item.distanceMeters > 0 ? item.distanceMeters / 1609.344 : null,
  );
  const distance = completeSum(distances);
  const retainedShoe = merge?.shoeId ?? legacy?.shoeId;
  const attributedRecordings = review.recordings.map((item) => ({
    ...item,
    shoeId:
      item.shoeId === clearFitShoe ? undefined : item.shoeId || retainedShoe,
  }));
  const shoeMiles = new Map<string, number>();
  for (const [index, { shoeId }] of attributedRecordings.entries()) {
    if (!shoeId) continue;
    const miles = distances[index];
    if (
      distance === null ||
      miles === null ||
      !data.shoes.some(
        ({ id, retired }) =>
          id === shoeId && (!retired || shoeId === retainedShoe),
      )
    )
      return {
        issue:
          "Choose an active shoe when the review has recorded distance to credit.",
      };
    shoeMiles.set(shoeId, (shoeMiles.get(shoeId) ?? 0) + miles);
  }

  const duration = completeSum(
    recordings.map(({ durationSeconds }) => durationSeconds),
  );
  const averageHr = supporting.length ? null : (first.averageHr ?? null);
  const manualEntry = merge?.manualEntry ?? legacy;
  const note =
    review.notes.trim() ||
    merge?.version.recorded.note ||
    manualEntry?.note ||
    null;
  const rpe = review.rpe ?? manualEntry?.rpe ?? null;
  const recorded: RecordedValues = {
    distanceMiles: distance,
    durationSeconds: duration,
    averageHr,
    outcome:
      planned && review.outcome === "modified"
        ? "modified"
        : planned
          ? "completed"
          : "unplanned",
    note,
    ...(manualEntry && {
      manualEntry: {
        ...manualEntry,
        actualDistanceMiles: distance ?? undefined,
        durationSeconds: duration ?? undefined,
        averageHr: averageHr ?? undefined,
        timeEntryMode: duration === null ? undefined : ("duration" as const),
        paceSecondsPerUnit: undefined,
        paceUnit: undefined,
        shoeId: attributedRecordings[0].shoeId,
        rpe: rpe ?? undefined,
        note: note ?? undefined,
      },
    }),
    ...(planned && review.outcome === "modified"
      ? { replacementDescription: modification }
      : {}),
    shoeAllocations: Array.from(shoeMiles, ([shoeId, distanceMiles]) => ({
      shoeId,
      distanceMiles,
    })),
    fitReview: {
      recordings: attributedRecordings.map(({ recording, role, shoeId }) => ({
        activityId: recording.id,
        role,
        ...(shoeId ? { shoeId } : {}),
      })),
      rpe,
    },
  };
  return {
    preview: recorded,
    ...(historicalCredit && { historicalCredit }),
    command() {
      const command = fitConfirmation(data, first.id, {
        commandId: crypto.randomUUID(),
        logicalActivityId: crypto.randomUUID(),
        confirmationEventId: crypto.randomUUID(),
        assignedDate: review.assignedDate,
        plannedSessionId: review.plannedSessionId,
        recorded,
      });
      command.sources.push(
        ...supporting.map(({ id }) => fitEvidence(data, id)),
      );
      if (merge) {
        command.expectedRevision = merge.version.revision;
        command.mergeRecordedChoice = "use-incoming";
      }
      command.sources.push(...structuredClone(manualSources));
      command.duplicateDecisions = duplicates.flatMap(({ id }) =>
        id.startsWith("confirmed:")
          ? [
              {
                activityId: id.slice("confirmed:".length),
                decision:
                  id === mergeChoices[0]?.id
                    ? ("merge" as const)
                    : ("keep-both" as const),
              },
            ]
          : [],
      );
      command.legacyDuplicateDecisions = duplicates.flatMap(({ id }) =>
        id.startsWith("confirmed:")
          ? []
          : [
              {
                candidateId: id,
                decision:
                  id === mergeId ? ("merge" as const) : ("keep-both" as const),
              },
            ],
      );
      return command;
    },
  };
}
