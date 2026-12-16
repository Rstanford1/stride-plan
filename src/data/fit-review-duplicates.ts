import { possiblyRelatedEvidence } from "../domain/logical-activity";
import type { ActivityEvidence } from "../domain/logical-activity";
import { legacyCandidates } from "./legacy-activity-review";
import type { AppData, FitSourceActivity } from "../domain/types";
export type FitDuplicateDecision = "merge" | "keep-both" | "review-later";
export type FitDuplicateDecisions = Partial<
  Record<string, FitDuplicateDecision>
>;

export type LegacyShoeDecision = "included" | "excluded";
export type LegacyShoeDecisions = Partial<Record<string, LegacyShoeDecision>>;

export function legacyManualFitMerge(data: AppData, candidateId: string) {
  return candidateId.startsWith("journal:")
    ? data.journals.find(
        ({ id }) => id === candidateId.slice("journal:".length),
      )
    : undefined;
}

export function confirmedManualFitMerge(data: AppData, candidateId: string) {
  if (!candidateId.startsWith("confirmed:")) return undefined;
  const activityId = candidateId.slice("confirmed:".length);
  const activity = data.logicalActivities?.activities.find(
    ({ id }) => id === activityId,
  );
  const version = activity?.versions.at(-1);
  if (!version || !version.sources.every((source) => source.kind === "manual"))
    return undefined;
  const manual = version.sources.find((source) => source.kind === "manual");
  if (!manual) return undefined;
  return {
    activityId,
    version,
    manualEntry: version.recorded.manualEntry ?? manual.original,
    shoeId:
      version.recorded.shoeAllocations.length === 1
        ? version.recorded.shoeAllocations[0].shoeId
        : undefined,
  };
}

export function fitReviewDuplicates(
  data: AppData,
  recordings: FitSourceActivity[],
  sessionId: string | null,
  manualSources: ActivityEvidence[] = [],
) {
  const evidence = recordings.flatMap((recording): ActivityEvidence[] => {
    const source = data.fitSources.find(({ id }) => id === recording.sourceId);
    if (!source) return [];
    return [
      {
        kind: "fit",
        activityId: recording.id,
        sourceId: source.id,
        sourceHash: source.sourceHash,
        occurredAt: recording.occurredAt,
        localDate: recording.localDate ?? null,
        timezone: null,
      },
    ];
  });
  if (!evidence.length) return [];
  evidence.push(...manualSources);
  const related = (sources: ActivityEvidence[]) =>
    sources.some((item) =>
      evidence.some((incoming) => possiblyRelatedEvidence(item, incoming)),
    );

  return [
    ...(data.logicalActivities?.activities ?? []).flatMap((activity) => {
      const version = activity.versions.at(-1);
      if (!version || !related(version.sources)) return [];
      const manual = version.sources.find((source) => source.kind === "manual");
      const manualDetails = version.recorded.manualEntry ?? manual?.original;
      return [
        {
          id: `confirmed:${activity.id}`,
          date: version.assignedDate,
          label: version.sources.some(({ kind }) => kind === "manual")
            ? "Confirmed manual activity"
            : "Confirmed activity",
          distance: version.recorded.distanceMiles,
          duration: version.recorded.durationSeconds,
          pending: false,
          legacyShoeId: undefined,
          manualFeedback: manualDetails
            ? {
                rpe: manualDetails.rpe,
                notes: version.recorded.note ?? manualDetails.note,
              }
            : undefined,
          canMerge: version.sources.every(({ kind }) => kind === "manual"),
        },
      ];
    }),
    ...(data.logicalActivities?.pending ?? []).flatMap(({ id, command }) =>
      related(command.sources)
        ? [
            {
              id: `pending:${id}`,
              date: command.assignedDate,
              label: "Deferred activity",
              distance: command.recorded.distanceMiles,
              duration: command.recorded.durationSeconds,
              pending: true,
              legacyShoeId: undefined,
              manualFeedback: undefined,
              canMerge: false,
            },
          ]
        : [],
    ),
    ...legacyCandidates(data, {
      sources: evidence,
      plannedSessionId: sessionId,
    }).map((item) => {
      const journal = data.journals.find(
        ({ id }) => `journal:${id}` === item.id,
      );
      const activity = data.activities.find(
        ({ id }) => `activity:${id}` === item.id,
      );
      return {
        ...item,
        distance:
          journal?.actualDistanceMiles ?? activity?.distanceMiles ?? null,
        duration: journal?.durationSeconds ?? activity?.durationSeconds ?? null,
        pending: false,
        legacyShoeId: journal?.shoeId,
        manualFeedback: journal
          ? { rpe: journal.rpe, notes: journal.note }
          : undefined,
        canMerge: journal !== undefined,
      };
    }),
  ];
}
