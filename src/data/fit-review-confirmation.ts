import { fitConfirmation, fitEvidence } from "./logical-activity-evidence";
import {
  confirmedManualFitMerge,
  fitReviewDuplicates,
} from "./fit-review-duplicates";
import type { FitDuplicateDecisions } from "./fit-review-duplicates";
import { fitReviewMatches } from "../domain/fit-review-match";
import type {
  ConfirmationCommand,
  FitReviewRole,
  RecordedValues,
} from "../domain/logical-activity";
import type { AppData, FitSourceActivity } from "../domain/types";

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
    rpe: number | null;
    notes: string;
    outcome: "" | "completed" | "modified";
    modification: string;
  },
):
  | { issue: string }
  | { preview: RecordedValues; command: () => ConfirmationCommand } {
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

  const duplicates = fitReviewDuplicates(
    data,
    recordings,
    review.plannedSessionId,
  );
  if (duplicates.some(({ id }) => !review.decisions[id]))
    return {
      issue:
        "Return to Match to decide the possible duplicates for these recordings.",
    };
  const mergeChoices = duplicates.filter(
    ({ id }) => review.decisions[id] === "merge",
  );
  const merge =
    mergeChoices.length === 1
      ? confirmedManualFitMerge(data, mergeChoices[0].id)
      : undefined;
  if (
    duplicates.some(({ pending }) => pending) ||
    duplicates.some(({ id }) => review.decisions[id] === "review-later") ||
    (mergeChoices.length && (!merge || supporting.length))
  )
    return {
      issue: "This duplicate decision is available for preview only.",
    };
  if (
    merge &&
    (merge.version.assignedDate !== review.assignedDate ||
      merge.version.plannedSessionId !== review.plannedSessionId)
  )
    return {
      issue:
        "Use the confirmed manual activity’s training date and plan association before merging.",
    };
  if (merge && merge.version.recorded.shoeAllocations.length > 1)
    return {
      issue:
        "The manual activity has split shoe credit. Review that credit before merging.",
    };

  const planned = review.plannedSessionId !== null;
  const modification = review.modification.trim();
  if (planned) {
    const { candidates } = fitReviewMatches(data, first, review.assignedDate);
    const available = candidates.some(
      ({ session, claimed }) =>
        session.id === review.plannedSessionId &&
        (!claimed || !!merge) &&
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
  const attributedRecordings = review.recordings.map((item) => ({
    ...item,
    shoeId: item.shoeId || merge?.shoeId,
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
          id === shoeId && (!retired || shoeId === merge?.shoeId),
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
  const note =
    review.notes.trim() ||
    merge?.version.recorded.note ||
    merge?.manualEntry.note ||
    null;
  const rpe = review.rpe ?? merge?.manualEntry.rpe ?? null;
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
    ...(merge && {
      manualEntry: {
        ...merge.manualEntry,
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
        command.sources.push(...structuredClone(merge.version.sources));
        command.expectedRevision = merge.version.revision;
        command.mergeRecordedChoice = "use-incoming";
      }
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
          : [{ candidateId: id, decision: "keep-both" as const }],
      );
      return command;
    },
  };
}
