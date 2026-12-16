import { fitEvidence } from "./logical-activity-evidence";
import type {
  ActivityVersion,
  CorrectionCommand,
} from "../domain/logical-activity";
import { shoeAllocationMatchesDistance } from "../domain/logical-activity";
import type { AppData } from "../domain/types";

export type FitCorrectionDraft = {
  notes: string;
  rpe: number | null;
  shoes: Partial<Record<string, string>>;
  reason: string;
};

export function initialFitCorrection(
  version: ActivityVersion,
): FitCorrectionDraft {
  const recorded = version.recorded;
  const reviews = recorded.fitReview?.recordings ?? [];
  return {
    notes: recorded.note ?? "",
    rpe: recorded.fitReview?.rpe ?? null,
    reason: "",
    shoes: Object.fromEntries(
      reviews.flatMap(({ activityId, shoeId }) => {
        const saved =
          shoeId ??
          (reviews.length === 1 && recorded.shoeAllocations.length === 1
            ? recorded.shoeAllocations[0].shoeId
            : undefined);
        return saved ? [[activityId, saved]] : [];
      }),
    ),
  };
}

export function prepareFitFeedbackCorrection(
  data: AppData,
  activityId: string,
  version: ActivityVersion,
  draft: FitCorrectionDraft,
): { command: () => CorrectionCommand } | { issue: string } {
  const original = initialFitCorrection(version);
  const previous = version.recorded;
  const notes = draft.notes.trim();
  const reason = draft.reason.trim();
  const reviews = previous.fitReview?.recordings;
  const changed =
    notes !== original.notes.trim() ||
    (reviews &&
      (draft.rpe !== original.rpe ||
        reviews.some(
          ({ activityId }) =>
            (draft.shoes[activityId] || undefined) !==
            original.shoes[activityId],
        )));
  if (!changed) return { issue: "Edit feedback to save a correction." };
  if (!reason) return { issue: "Enter a reason for this correction." };
  const sources = version.sources.filter((source) => source.kind === "fit");
  if (!sources.length) return { issue: "This activity has no FIT source." };
  try {
    for (const source of sources) {
      const current = fitEvidence(data, source.activityId);
      if (current.kind !== "fit" || current.sourceHash !== source.sourceHash)
        throw new Error("FIT source identity changed.");
    }
  } catch {
    return {
      issue:
        "The original FIT files must be verified before correcting this activity.",
    };
  }
  const recorded = structuredClone(previous);
  recorded.note = notes || null;
  if (recorded.fitReview && reviews) {
    const totals = new Map<string, number>();
    recorded.fitReview.rpe = draft.rpe;
    for (const recording of recorded.fitReview.recordings) {
      const id = recording.activityId;
      const shoeId = draft.shoes[id] || undefined;
      if (!shoeId) {
        delete recording.shoeId;
        continue;
      }
      const shoe = data.shoes.find((item) => item.id === shoeId);
      if (!shoe || (shoe.retired && shoeId !== original.shoes[id]))
        return { issue: "Choose an active shoe for a new assignment." };
      const fit = data.fitSourceActivities.find((item) => item.id === id);
      const miles =
        reviews.length === 1
          ? recorded.distanceMiles
          : fit && fit.distanceMeters > 0
            ? fit.distanceMeters / 1609.344
            : null;
      if (miles == null)
        return { issue: "Shoe credit requires a recorded distance." };
      recording.shoeId = shoeId;
      totals.set(shoeId, (totals.get(shoeId) ?? 0) + miles);
    }
    recorded.shoeAllocations = Array.from(
      totals,
      ([shoeId, distanceMiles]) => ({ shoeId, distanceMiles }),
    );
    if (!shoeAllocationMatchesDistance(recorded))
      return {
        issue: "Shoe distances exceed the activity’s recorded distance.",
      };
  }
  if (recorded.manualEntry) {
    recorded.manualEntry.note = notes || undefined;
    if (recorded.fitReview) {
      recorded.manualEntry.rpe = draft.rpe ?? undefined;
      if (recorded.fitReview.recordings.length === 1)
        recorded.manualEntry.shoeId = recorded.fitReview.recordings[0].shoeId;
    }
  }
  return {
    command: () => ({
      commandId: crypto.randomUUID(),
      activityId,
      expectedRevision: version.revision,
      assignedDate: version.assignedDate,
      plannedSessionId: version.plannedSessionId,
      recorded,
      reason,
    }),
  };
}
