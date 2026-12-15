import { fitConfirmation } from "./logical-activity-evidence";
import { fitReviewDuplicates } from "./fit-review-duplicates";
import type { FitDuplicateDecisions } from "./fit-review-duplicates";
import { fitReviewMatches } from "../domain/fit-review-match";
import type {
  ConfirmationCommand,
  FitReviewRole,
  RecordedValues,
} from "../domain/logical-activity";
import type { AppData, FitSourceActivity } from "../domain/types";

export function prepareFitReviewConfirmation(
  data: AppData,
  recording: FitSourceActivity,
  review: {
    assignedDate: string;
    plannedSessionId: string | null;
    role: FitReviewRole;
    includedCount: number;
    decisions: FitDuplicateDecisions;
    rpe: number | null;
    notes: string;
    outcome: "" | "completed" | "modified";
    modification: string;
    shoeId?: string;
  },
): { issue: string } | { command: () => ConfirmationCommand } {
  if (review.includedCount !== 1)
    return {
      issue:
        "Confirm currently supports one included recording. Grouped recordings can still be previewed.",
    };
  const preservation = data.fitSources.find(
    ({ id }) => id === recording.sourceId,
  )?.preservationStatus;
  if (preservation !== "verified")
    return {
      issue:
        "The original FIT file must be verified in the Windows app before confirmation.",
    };

  const duplicates = fitReviewDuplicates(
    data,
    recording,
    review.plannedSessionId,
  );
  if (
    duplicates.some(
      ({ id, pending }) => pending || review.decisions[id] !== "keep-both",
    )
  )
    return {
      issue:
        "This review requires a duplicate decision that is available for preview only.",
    };

  const planned = review.plannedSessionId !== null;
  const modification = review.modification.trim();
  if (planned) {
    const { candidates } = fitReviewMatches(
      data,
      recording,
      review.assignedDate,
    );
    const available = candidates.some(
      ({ session, claimed }) =>
        session.id === review.plannedSessionId &&
        !claimed &&
        session.scheduledDate === review.assignedDate,
    );
    if (!available)
      return {
        issue:
          "Choose an available session scheduled on the assigned training date.",
      };
    if (review.role !== "work")
      return {
        issue:
          "A single linked recording needs the Work role to credit a planned session.",
      };
    if (
      review.outcome !== "completed" &&
      !(review.outcome === "modified" && modification)
    )
      return {
        issue: "Choose the plan outcome and describe any modification.",
      };
  }

  const distance =
    recording.distanceMeters > 0 ? recording.distanceMeters / 1609.344 : null;
  const shoeId = review.shoeId;
  if (
    shoeId &&
    (distance === null ||
      !data.shoes.some(({ id, retired }) => id === shoeId && !retired))
  )
    return {
      issue:
        "Choose an active shoe only when there is recorded distance to credit.",
    };
  const recorded: RecordedValues = {
    distanceMiles: distance,
    durationSeconds: recording.durationSeconds ?? null,
    averageHr: recording.averageHr ?? null,
    outcome:
      planned && review.outcome === "modified"
        ? "modified"
        : planned
          ? "completed"
          : "unplanned",
    note: review.notes.trim() || null,
    ...(planned && review.outcome === "modified"
      ? { replacementDescription: modification }
      : {}),
    shoeAllocations:
      shoeId && distance !== null ? [{ shoeId, distanceMiles: distance }] : [],
    fitReview: {
      recordings: [{ activityId: recording.id, role: review.role }],
      rpe: review.rpe,
    },
  };
  return {
    command() {
      const command = fitConfirmation(data, recording.id, {
        commandId: crypto.randomUUID(),
        logicalActivityId: crypto.randomUUID(),
        confirmationEventId: crypto.randomUUID(),
        assignedDate: review.assignedDate,
        plannedSessionId: review.plannedSessionId,
        recorded,
      });
      command.duplicateDecisions = duplicates.flatMap(({ id }) =>
        id.startsWith("confirmed:")
          ? [
              {
                activityId: id.slice("confirmed:".length),
                decision: "keep-both" as const,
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
