import { useState } from "react";
import { possiblyRelatedEvidence } from "../domain/logical-activity";
import { fitReviewMatches } from "../domain/fit-review-match";
import type { AppData, FitSourceActivity } from "../domain/types";
import { legacyCandidates } from "../data/legacy-activity-review";
import { formatDate, formatPrescription } from "../utils/format";

export function FitReviewMatch({
  data,
  recording,
  onClose,
}: {
  data: AppData;
  recording: FitSourceActivity;
  onClose: () => void;
}) {
  const [trainingDate, setTrainingDate] = useState(recording.localDate ?? "");
  const [sessionId, setSessionId] = useState("");
  const source = data.fitSources.find((item) => item.id === recording.sourceId);
  const { candidates, suggestion } = fitReviewMatches(
    data,
    recording,
    trainingDate,
  );
  const evidence = source
    ? ({
        kind: "fit",
        activityId: recording.id,
        sourceId: source.id,
        sourceHash: source.sourceHash,
        occurredAt: recording.occurredAt,
        localDate: recording.localDate ?? null,
        timezone: null,
      } as const)
    : undefined;
  const possibleDuplicates = evidence
    ? [
        ...(data.logicalActivities?.activities ?? []).flatMap((activity) => {
          const version = activity.versions.at(-1);
          if (
            !version?.sources.some((item) =>
              possiblyRelatedEvidence(item, evidence),
            )
          )
            return [];
          return [
            {
              id: activity.id,
              date: version.assignedDate,
              label: "Confirmed activity",
            },
          ];
        }),
        ...(data.logicalActivities?.pending ?? []).flatMap(({ id, command }) =>
          command.sources.some((item) =>
            possiblyRelatedEvidence(item, evidence),
          )
            ? [
                {
                  id: `pending:${id}`,
                  date: command.assignedDate,
                  label: "Deferred activity",
                },
              ]
            : [],
        ),
        ...legacyCandidates(data, {
          sources: [evidence],
          plannedSessionId: sessionId || null,
        }),
      ]
    : [];

  return (
    <div className="form-grid">
      <dl className="history-facts full">
        <div>
          <dt>Source</dt>
          <dd>{source?.originalFileName ?? "FIT recording"}</dd>
        </div>
        <div>
          <dt>Recording start (UTC)</dt>
          <dd>
            <time dateTime={recording.occurredAt}>{recording.occurredAt}</time>
          </dd>
        </div>
      </dl>
      <label className="form-field full">
        Training date
        <input
          type="date"
          value={trainingDate}
          onChange={(event) => {
            setTrainingDate(event.target.value);
            setSessionId("");
          }}
        />
      </label>
      {!trainingDate && (
        <p className="full">
          Choose the training date to see nearby planned sessions.
        </p>
      )}
      {trainingDate && suggestion && (
        <p className="full">
          Suggested session: {suggestion.session.title} · Scheduled on the
          training date
          {suggestion.distanceDifference !== null &&
            (suggestion.distanceDifference === 0
              ? " · Within planned distance"
              : ` · ${suggestion.distanceDifference.toFixed(2)} mi outside the planned distance`)}
        </p>
      )}
      <label className="form-field full">
        Planned session
        <select
          value={sessionId}
          onChange={(event) => setSessionId(event.target.value)}
          disabled={!trainingDate || candidates.length === 0}
        >
          <option value="">No session selected</option>
          {candidates.map(({ session, claimed }) => (
            <option key={session.id} value={session.id} disabled={claimed}>
              {formatDate(session.scheduledDate)} · {session.title} ·{" "}
              {formatPrescription(
                session.plannedDistanceMiles,
                session.plannedDistance,
              )}
              {claimed ? " · Already recorded" : ""}
            </option>
          ))}
        </select>
      </label>
      {trainingDate && candidates.length === 0 && (
        <p className="full">No nearby planned sessions.</p>
      )}
      {evidence && (
        <>
          <h3 className="full">Possible duplicates</h3>
          {possibleDuplicates.length ? (
            <ul className="full">
              {possibleDuplicates.map(({ id, date, label }) => (
                <li key={id}>
                  {label} · {formatDate(date, { year: "numeric" })}
                </li>
              ))}
            </ul>
          ) : (
            <p className="full">No possible duplicates found.</p>
          )}
        </>
      )}
      <div className="button-row full">
        <button className="button" onClick={onClose}>
          Back to queue
        </button>
      </div>
      <p className="full">
        Match selections are for preview. Returning to the queue clears them.
      </p>
    </div>
  );
}
