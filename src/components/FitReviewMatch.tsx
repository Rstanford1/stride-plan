import { useEffect, useRef, useState } from "react";
import { fitReviewMatches } from "../domain/fit-review-match";
import type { AppData, FitSourceActivity } from "../domain/types";
import { formatDate, formatPrescription } from "../utils/format";
import { FitDuplicateChoices } from "./FitDuplicateChoices";
import { fitReviewDuplicates } from "../data/fit-review-duplicates";
import type { FitDuplicateDecisions } from "../data/fit-review-duplicates";
import { FitReviewGroup, nearbyFitReviewRecordings } from "./FitReviewGroup";
import {
  FitReviewConfirmationPreview,
  FitReviewFeedback,
} from "./FitReviewFeedback";
import type { FitFeedbackDraft } from "./FitReviewFeedback";
import type { FitGroupRoles } from "./FitReviewGroup";

const emptyFeedback: FitFeedbackDraft = {
  rpe: null,
  notes: "",
  outcome: "",
  modification: "",
  shoes: {},
  excluded: {},
};

export function FitReviewMatch({
  data,
  recording,
  availableRecordings,
  onClose,
}: {
  data: AppData;
  recording: FitSourceActivity;
  availableRecordings: FitSourceActivity[];
  onClose: () => void;
}) {
  const [trainingDate, setTrainingDate] = useState(recording.localDate ?? "");
  const [association, setAssociation] = useState("");
  const [decisions, setDecisions] = useState<FitDuplicateDecisions>({});
  const [groupRoles, setGroupRoles] = useState<FitGroupRoles>({});
  const [stage, setStage] = useState<
    "Match" | "Group" | "Feedback" | "Confirm preview"
  >("Match");
  const [feedback, setFeedback] = useState(emptyFeedback);
  const heading = useRef<HTMLHeadingElement>(null);
  const source = data.fitSources.find((item) => item.id === recording.sourceId);
  const { candidates, suggestion } = fitReviewMatches(
    data,
    recording,
    trainingDate,
  );
  const session = candidates.find(
    ({ session, claimed }) => session.id === association && !claimed,
  )?.session;
  const possibleDuplicates = fitReviewDuplicates(
    data,
    recording,
    session?.id ?? null,
  );
  const fileName = source?.originalFileName ?? "FIT recording";
  const reviewLater = possibleDuplicates.some(
    ({ id }) => decisions[id] === "review-later",
  );
  const matched =
    trainingDate &&
    (association === "unplanned" || session) &&
    possibleDuplicates.every(
      ({ id }) => decisions[id] === "merge" || decisions[id] === "keep-both",
    );

  const groupReady = !!groupRoles[recording.id];
  let activeStage = stage;
  if (!matched) activeStage = "Match";
  else if (!groupReady && stage !== "Match") activeStage = "Group";

  const nearby = nearbyFitReviewRecordings(
    availableRecordings,
    recording,
    trainingDate,
  );
  const feedbackRecordings = [recording, ...nearby].flatMap((item) => {
    const role = groupRoles[item.id];
    if (!role) return [];
    const title =
      data.fitSources.find(({ id }) => id === item.sourceId)
        ?.originalFileName ?? "FIT recording";
    return [{ recording: item, role, title }];
  });
  const manualFeedback = possibleDuplicates.find(
    ({ id }) => decisions[id] === "merge",
  )?.manualFeedback;
  const sessionTitle = session?.title ?? "Unplanned activity";
  useEffect(() => heading.current?.focus(), [activeStage]);

  function resetDecisions() {
    setDecisions({});
    setGroupRoles({});
    setFeedback(emptyFeedback);
  }

  return (
    <div className="form-grid fit-review">
      <h3 className="full" ref={heading} tabIndex={-1}>
        {activeStage}
      </h3>
      {activeStage === "Confirm preview" ? (
        <FitReviewConfirmationPreview
          duplicateDecisions={possibleDuplicates.map(({ id, label, date }) => ({
            id,
            label: `${label} · ${formatDate(date)}`,
            choice: decisions[id] === "merge" ? "Merge" : "Keep both",
          }))}
          draft={feedback}
          manualFeedback={manualFeedback}
          onBack={() => setStage("Feedback")}
          onClose={onClose}
          planned={!!session}
          recordings={feedbackRecordings}
          sessionTitle={sessionTitle}
          shoes={data.shoes}
          trainingDateLabel={formatDate(trainingDate, { year: "numeric" })}
        />
      ) : activeStage === "Feedback" ? (
        <FitReviewFeedback
          draft={feedback}
          manualFeedback={manualFeedback}
          onChange={setFeedback}
          onBack={() => setStage("Group")}
          onPreview={() => setStage("Confirm preview")}
          onClose={onClose}
          planned={!!session}
          recordings={feedbackRecordings}
          shoes={data.shoes}
        />
      ) : activeStage === "Group" ? (
        <FitReviewGroup
          data={data}
          recording={recording}
          nearby={nearby}
          trainingDate={trainingDate}
          sessionTitle={sessionTitle}
          groupRoles={groupRoles}
          onRoleChange={(id, role) =>
            setGroupRoles((current) => ({ ...current, [id]: role }))
          }
          onBack={() => setStage("Match")}
          onFeedback={() => setStage("Feedback")}
          onClose={onClose}
        />
      ) : (
        <>
          <dl className="history-facts full">
            <div>
              <dt>Source</dt>
              <dd>{fileName}</dd>
            </div>
            <div>
              <dt>Recording start (UTC)</dt>
              <dd>
                <time dateTime={recording.occurredAt}>
                  {recording.occurredAt}
                </time>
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
                setAssociation("");
                resetDecisions();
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
              value={association}
              onChange={(event) => {
                setAssociation(event.target.value);
                resetDecisions();
              }}
              disabled={!trainingDate}
            >
              <option value="">Choose an association</option>
              <option value="unplanned">Unplanned activity</option>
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
          {source && (
            <FitDuplicateChoices
              candidates={possibleDuplicates}
              recording={recording}
              fileName={fileName}
              decisions={decisions}
              onDecision={(id, decision) =>
                setDecisions((current) => ({ ...current, [id]: decision }))
              }
            />
          )}
          <div className="button-row full">
            <button className="button" onClick={onClose}>
              Back to queue
            </button>
            {reviewLater ? (
              <button className="button primary" onClick={onClose}>
                Leave for later
              </button>
            ) : (
              <button
                className="button primary"
                disabled={!matched}
                onClick={() => setStage("Group")}
              >
                Continue to Group
              </button>
            )}
          </div>
          <p className="full">
            Returning to the queue clears this review draft.
          </p>
        </>
      )}
    </div>
  );
}
