import { useEffect, useRef, useState } from "react";
import { manualEvidence } from "../data/logical-activity-evidence";
import { prepareFitReviewConfirmation } from "../data/fit-review-confirmation";
import type { DurableConfirmationResult } from "../data/logical-activity-service";
import type {
  ConfirmationCommand,
  FitReviewRole,
} from "../domain/logical-activity";
import { fitReviewMatches } from "../domain/fit-review-match";
import type { AppData, FitSourceActivity } from "../domain/types";
import { formatDate, formatPrescription } from "../utils/format";
import { FitDuplicateChoices } from "./FitDuplicateChoices";
import { FitRecordedTimeline } from "./FitRecordedTimeline";
import {
  confirmedManualFitMerge,
  fitReviewDuplicates,
  legacyManualFitMerge,
} from "../data/fit-review-duplicates";
import type {
  FitDuplicateDecisions,
  LegacyShoeDecisions,
} from "../data/fit-review-duplicates";
import { FitReviewGroup, nearbyFitReviewRecordings } from "./FitReviewGroup";
import {
  FitReviewConfirmationPreview,
  FitReviewFeedback,
} from "./FitReviewFeedback";
import type { FitFeedbackDraft } from "./FitReviewFeedback";
import type { FitGroupRole, FitGroupRoles } from "./FitReviewGroup";

const savedRoles: Record<FitGroupRole, FitReviewRole> = {
  "Warm-up": "warm-up",
  Work: "work",
  Cooldown: "cooldown",
  Strides: "strides",
};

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
  confirm,
  onBusyChange,
  onConfirmed,
}: {
  data: AppData;
  recording: FitSourceActivity;
  availableRecordings: FitSourceActivity[];
  onClose: () => void;
  confirm: (command: ConfirmationCommand) => Promise<DurableConfirmationResult>;
  onBusyChange: (busy: boolean) => void;
  onConfirmed: (activityIds: string[]) => void;
}) {
  const [trainingDate, setTrainingDate] = useState(recording.localDate ?? "");
  const [association, setAssociation] = useState("");
  const [decisions, setDecisions] = useState<FitDuplicateDecisions>({});
  const [legacyShoeDecisions, setLegacyShoeDecisions] =
    useState<LegacyShoeDecisions>({});
  const [groupRoles, setGroupRoles] = useState<FitGroupRoles>({});
  const [stage, setStage] = useState<
    "Match" | "Group" | "Feedback" | "Confirm preview"
  >("Match");
  const [feedback, setFeedback] = useState(emptyFeedback);
  const pendingConfirmation = useRef<ConfirmationCommand | null>(null);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const source = data.fitSources.find((item) => item.id === recording.sourceId);
  const { candidates, suggestion } = fitReviewMatches(
    data,
    recording,
    trainingDate,
  );
  const associationCandidate = candidates.find(
    ({ session }) => session.id === association,
  );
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
  const fileName = source?.originalFileName ?? "FIT recording";
  const included = feedbackRecordings.filter(
    ({ recording }) => !feedback.excluded[recording.id],
  );
  const duplicateSources = included.some(
    (item) => item.recording.id === recording.id,
  )
    ? included
    : [{ recording, title: fileName }, ...included];
  const initialDuplicates = fitReviewDuplicates(
    data,
    duplicateSources.map(({ recording }) => recording),
    associationCandidate?.session.id ?? null,
  );
  const mergeId = initialDuplicates.find(
    ({ id }) => decisions[id] === "merge",
  )?.id;
  const confirmedMerge = mergeId
    ? confirmedManualFitMerge(data, mergeId)
    : undefined;
  const legacyMerge = mergeId ? legacyManualFitMerge(data, mergeId) : undefined;
  const manualSources =
    confirmedMerge?.version.sources ??
    (legacyMerge ? [manualEvidence(legacyMerge)] : []);
  const possibleDuplicates = manualSources.length
    ? fitReviewDuplicates(
        data,
        duplicateSources.map(({ recording }) => recording),
        associationCandidate?.session.id ?? null,
        manualSources,
      )
    : initialDuplicates;
  const retainedShoe = confirmedMerge?.shoeId ?? legacyMerge?.shoeId;
  const canRetainSession = (id: string) =>
    (confirmedMerge?.version.plannedSessionId === id &&
      confirmedMerge.version.assignedDate === trainingDate) ||
    (legacyMerge?.sessionId === id && legacyMerge.date === trainingDate);
  const session =
    associationCandidate &&
    (!associationCandidate.claimed ||
      canRetainSession(associationCandidate.session.id))
      ? associationCandidate.session
      : undefined;
  const reviewLater = possibleDuplicates.some(
    ({ id }) => decisions[id] === "review-later",
  );
  const associated = trainingDate && (association === "unplanned" || session);
  const matched =
    associated &&
    (!legacyMerge?.shoeId || (mergeId && legacyShoeDecisions[mergeId])) &&
    possibleDuplicates.every(
      ({ id }) => decisions[id] === "merge" || decisions[id] === "keep-both",
    );
  const groupReady = !!groupRoles[recording.id];
  let activeStage = stage;
  if (!associated) activeStage = "Match";
  else if (!groupReady && stage !== "Match") activeStage = "Group";

  const manualFeedback = possibleDuplicates.find(
    ({ id }) => decisions[id] === "merge",
  )?.manualFeedback;
  const sessionTitle = session?.title ?? "Unplanned activity";
  if (saving || retry) activeStage = "Confirm preview";
  const prepared =
    activeStage === "Confirm preview"
      ? prepareFitReviewConfirmation(data, {
          ...feedback,
          recordings: included.map(({ recording, role }) => ({
            recording,
            role: savedRoles[role],
            shoeId: feedback.shoes[recording.id],
          })),
          assignedDate: trainingDate,
          plannedSessionId: session?.id ?? null,
          decisions,
          legacyShoeDecisions,
        })
      : undefined;

  async function saveReview() {
    if (savingRef.current) return;
    const existing = pendingConfirmation.current;
    if (!existing && (!prepared || "issue" in prepared)) return;
    savingRef.current = true;
    onBusyChange(true);
    setSaving(true);
    setNotice("");
    let saved: string[] | undefined;
    try {
      const command =
        existing ??
        (prepared && "command" in prepared ? prepared.command() : undefined);
      if (!command) return;
      pendingConfirmation.current = command;
      const result = await confirm(command);
      pendingConfirmation.current = null;
      setRetry(false);
      if (result.status === "confirmed")
        saved = command.sources.flatMap((source) =>
          source.kind === "fit" ? [source.activityId] : [],
        );
      if (!saved)
        setNotice(
          result.status === "exact-duplicate"
            ? "This recording already belongs to a confirmed activity."
            : "The review needs updated duplicate decisions. Return to Match to check the available evidence.",
        );
    } catch (error) {
      setRetry(pendingConfirmation.current !== null);
      setNotice(
        error instanceof Error
          ? error.message
          : "The activity could not be confirmed. Retry to verify the save.",
      );
    } finally {
      savingRef.current = false;
      onBusyChange(false);
      setSaving(false);
    }
    if (saved) onConfirmed(saved);
  }

  useEffect(() => heading.current?.focus(), [activeStage]);

  function resetDecisions() {
    setDecisions({});
    setLegacyShoeDecisions({});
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
            choice:
              decisions[id] === "merge"
                ? "Merge"
                : decisions[id] === "keep-both"
                  ? "Keep both"
                  : "Decision needed",
          }))}
          draft={feedback}
          manualFeedback={manualFeedback}
          onBack={() => {
            setNotice("");
            setStage("Feedback");
          }}
          onClose={onClose}
          planned={!!session}
          recordings={feedbackRecordings}
          sessionTitle={sessionTitle}
          shoes={data.shoes}
          trainingDateLabel={formatDate(trainingDate, { year: "numeric" })}
          onConfirm={() => void saveReview()}
          confirmationIssue={
            prepared && "issue" in prepared ? prepared.issue : undefined
          }
          groupTotals={
            prepared && "preview" in prepared && included.length > 1
              ? prepared.preview
              : undefined
          }
          onMatch={() => {
            setNotice("");
            setStage("Match");
          }}
          historicalCredit={
            prepared && "preview" in prepared
              ? prepared.historicalCredit
              : undefined
          }
          saving={saving}
          retry={retry}
          notice={notice}
          confirmedShoeIds={
            prepared && "preview" in prepared
              ? prepared.preview.fitReview?.recordings
              : undefined
          }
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
          retainedShoe={data.shoes.find(({ id }) => id === retainedShoe)?.name}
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
          <FitRecordedTimeline
            key={recording.id}
            recording={recording}
            distanceUnit={data.settings.distanceUnit}
          />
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
                const selected = event.target.value;
                setAssociation(selected);
                resetDecisions();
                if (mergeId && canRetainSession(selected)) {
                  setDecisions({ [mergeId]: "merge" });
                  setLegacyShoeDecisions({
                    [mergeId]: legacyShoeDecisions[mergeId],
                  });
                }
              }}
              disabled={!trainingDate}
            >
              <option value="">Choose an association</option>
              <option value="unplanned">Unplanned activity</option>
              {candidates.map(({ session, claimed }) => (
                <option
                  key={session.id}
                  value={session.id}
                  disabled={claimed && !canRetainSession(session.id)}
                >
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
              legacyShoeDecisions={legacyShoeDecisions}
              shoes={data.shoes}
              onLegacyShoeDecision={(id, choice) =>
                setLegacyShoeDecisions((current) => ({
                  ...current,
                  [id]: choice,
                }))
              }
              candidates={possibleDuplicates}
              recordings={duplicateSources}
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
