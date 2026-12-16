import type { FitSourceActivity, Shoe } from "../domain/types";
import type {
  FitDuplicateDecision,
  FitDuplicateDecisions,
  LegacyShoeDecision,
  LegacyShoeDecisions,
  fitReviewDuplicates,
} from "../data/fit-review-duplicates";
import {
  formatDate,
  formatDuration,
  formatRecordedMiles,
} from "../utils/format";

export function FitDuplicateChoices({
  candidates,
  recordings,
  decisions,
  onDecision,
  legacyShoeDecisions,
  onLegacyShoeDecision,
  shoes,
}: {
  candidates: ReturnType<typeof fitReviewDuplicates>;
  recordings: { recording: FitSourceActivity; title: string }[];
  decisions: FitDuplicateDecisions;
  onDecision: (id: string, decision: FitDuplicateDecision) => void;
  legacyShoeDecisions: LegacyShoeDecisions;
  onLegacyShoeDecision: (id: string, decision: LegacyShoeDecision) => void;
  shoes: Shoe[];
}) {
  return (
    <>
      <h3 className="full">Possible duplicates</h3>
      {!candidates.length && (
        <p className="full">No possible duplicates found.</p>
      )}
      {candidates.map(
        ({
          id,
          date,
          label,
          distance,
          duration,
          pending,
          canMerge,
          legacyShoeId,
        }) => {
          const mergeChosen = candidates.some(
            (candidate) =>
              candidate.id !== id && decisions[candidate.id] === "merge",
          );
          return (
            <fieldset className="full fit-duplicate-decision" key={id}>
              <legend>
                {label} · {formatDate(date, { year: "numeric" })}
              </legend>
              <div className="fit-duplicate-cards">
                <div>
                  <strong>{label}</strong>
                  <div>
                    {formatRecordedMiles(distance)} ·{" "}
                    {formatDuration(duration ?? undefined)}
                  </div>
                </div>
                <div>
                  {recordings.map(({ recording, title }) => (
                    <div key={recording.id}>
                      <strong>{title}</strong>
                      <div>
                        {formatRecordedMiles(
                          recording.distanceMeters > 0
                            ? recording.distanceMeters / 1609.344
                            : null,
                        )}
                        {" · "}
                        {formatDuration(recording.durationSeconds)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              {pending && (
                <p>
                  Review this deferred activity separately before continuing.
                </p>
              )}
              {canMerge && (
                <label>
                  <input
                    type="radio"
                    name={id}
                    checked={decisions[id] === "merge"}
                    disabled={mergeChosen}
                    onChange={() => onDecision(id, "merge")}
                  />
                  Merge · Keep FIT metrics and manual feedback
                </label>
              )}
              {!pending && (
                <label>
                  <input
                    type="radio"
                    name={id}
                    checked={decisions[id] === "keep-both"}
                    onChange={() => onDecision(id, "keep-both")}
                  />
                  Keep Both · Count them separately if confirmed
                </label>
              )}
              <label>
                <input
                  type="radio"
                  name={id}
                  checked={decisions[id] === "review-later"}
                  onChange={() => onDecision(id, "review-later")}
                />
                Review Later · Leave unresolved
              </label>
              {legacyShoeId && decisions[id] === "merge" && (
                <fieldset className="fit-duplicate-decision">
                  <legend>Previous shoe mileage</legend>
                  <p>
                    {shoes.find(({ id }) => id === legacyShoeId)?.name ??
                      "Historical shoe"}{" "}
                    · {formatRecordedMiles(distance)}
                  </p>
                  <label>
                    <input
                      type="radio"
                      name={`attribution-${id}`}
                      checked={legacyShoeDecisions[id] === "included"}
                      onChange={() => onLegacyShoeDecision(id, "included")}
                    />
                    Already included in the saved shoe total
                  </label>
                  <label>
                    <input
                      type="radio"
                      name={`attribution-${id}`}
                      checked={legacyShoeDecisions[id] === "excluded"}
                      onChange={() => onLegacyShoeDecision(id, "excluded")}
                    />
                    Never added to the saved shoe total
                  </label>
                </fieldset>
              )}
            </fieldset>
          );
        },
      )}
    </>
  );
}
