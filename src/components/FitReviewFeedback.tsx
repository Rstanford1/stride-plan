import { clearFitShoe } from "../data/fit-review-confirmation";
import type { FitSourceActivity, Shoe } from "../domain/types";
import { formatDuration, formatRecordedMiles } from "../utils/format";
import { AutoGrowTextarea, FormField } from "./FormControls";
import type { FitGroupRole } from "./FitReviewGroup";

export type FitFeedbackDraft = {
  rpe: number | null;
  notes: string;
  outcome: "" | "completed" | "modified";
  modification: string;
  shoes: Partial<Record<string, string>>;
  excluded: Partial<Record<string, boolean>>;
};

export type FitFeedbackRecording = {
  recording: FitSourceActivity;
  title: string;
  role: FitGroupRole;
};

export type FitManualFeedback = { rpe?: number; notes?: string };

function recordingDistance(recording: FitSourceActivity): number | null {
  return recording.distanceMeters > 0
    ? recording.distanceMeters / 1609.344
    : null;
}

export function FitReviewFeedback({
  recordings,
  shoes,
  planned,
  manualFeedback,
  retainedShoe,
  draft,
  onChange,
  onBack,
  onPreview,
  onClose,
}: {
  recordings: FitFeedbackRecording[];
  shoes: Shoe[];
  planned: boolean;
  manualFeedback?: FitManualFeedback;
  retainedShoe?: string;
  draft: FitFeedbackDraft;
  onChange: (draft: FitFeedbackDraft) => void;
  onBack: () => void;
  onPreview: () => void;
  onClose: () => void;
}) {
  const activeShoes = shoes.filter(({ retired }) => !retired);
  const ready =
    !planned ||
    draft.outcome === "completed" ||
    (draft.outcome === "modified" && draft.modification.trim().length > 0);

  return (
    <>
      {manualFeedback && (
        <div className="full">
          <strong>Manual feedback from the selected merge</strong>
          <p>
            {manualFeedback.rpe == null
              ? "Effort not recorded"
              : `RPE ${manualFeedback.rpe}/10`}
          </p>
          {manualFeedback.notes && (
            <p className="history-note">{manualFeedback.notes}</p>
          )}
        </div>
      )}
      {planned && (
        <>
          <FormField className="full" label="Plan outcome">
            <select
              value={draft.outcome}
              onChange={(event) => {
                const value = event.target.value;
                const outcome =
                  value === "completed" || value === "modified" ? value : "";
                onChange({ ...draft, outcome });
              }}
            >
              <option value="">Choose an outcome</option>
              <option value="completed">Completed as planned</option>
              <option value="modified">Modified</option>
            </select>
          </FormField>
          {draft.outcome === "modified" && (
            <FormField className="full" label="What changed?">
              <input
                value={draft.modification}
                onChange={(event) =>
                  onChange({ ...draft, modification: event.target.value })
                }
              />
            </FormField>
          )}
        </>
      )}
      <FormField className="full" label="Effort (RPE)" optional>
        <select
          value={draft.rpe ?? ""}
          onChange={(event) => {
            onChange({
              ...draft,
              rpe: event.target.value ? Number(event.target.value) : null,
            });
          }}
        >
          <option value="">Not recorded</option>
          {Array.from({ length: 10 }, (_, index) => index + 1).map((rating) => (
            <option key={rating} value={rating}>
              {rating}/10
            </option>
          ))}
        </select>
      </FormField>
      <FormField className="full" label="Notes" optional>
        <AutoGrowTextarea
          rows={2}
          value={draft.notes}
          onChange={(event) =>
            onChange({ ...draft, notes: event.target.value })
          }
        />
      </FormField>
      <fieldset className="full fit-group-recordings">
        <legend>Recording feedback</legend>
        {recordings.map(({ recording, title, role }, index) => {
          const excluded = !!draft.excluded[recording.id];
          return (
            <div className="fit-feedback-recording" key={recording.id}>
              <strong>{title}</strong>
              <p>
                {role} · {formatRecordedMiles(recordingDistance(recording))} ·{" "}
                {formatDuration(recording.durationSeconds)}
              </p>
              {index > 0 && (
                <label className="fit-feedback-inclusion">
                  <input
                    type="checkbox"
                    checked={!excluded}
                    onChange={(event) =>
                      onChange({
                        ...draft,
                        excluded: {
                          ...draft.excluded,
                          [recording.id]: !event.target.checked,
                        },
                      })
                    }
                  />
                  Include {title} in this review
                </label>
              )}
              <FormField label={`Shoes for ${title}`} optional>
                <select
                  value={draft.shoes[recording.id] ?? ""}
                  disabled={excluded}
                  onChange={(event) =>
                    onChange({
                      ...draft,
                      shoes: {
                        ...draft.shoes,
                        [recording.id]: event.target.value,
                      },
                    })
                  }
                >
                  <option value="">
                    {index === 0 && retainedShoe
                      ? `Keep ${retainedShoe}`
                      : "No shoe selected"}
                  </option>
                  {index === 0 && retainedShoe && (
                    <option value={clearFitShoe}>No shoe</option>
                  )}
                  {activeShoes.map((shoe) => (
                    <option key={shoe.id} value={shoe.id}>
                      {shoe.name}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
          );
        })}
      </fieldset>
      <div className="button-row full">
        <button className="button" onClick={onBack}>
          Back to Group
        </button>
        <button className="button" onClick={onClose}>
          Back to queue
        </button>
        <button
          className="button primary"
          onClick={onPreview}
          disabled={!ready}
        >
          Preview confirmation
        </button>
      </div>
      <p className="full">Returning to the queue clears this review draft.</p>
    </>
  );
}

export function FitReviewConfirmationPreview({
  sessionTitle,
  trainingDateLabel,
  planned,
  recordings,
  shoes,
  draft,
  duplicateDecisions,
  manualFeedback,
  onBack,
  onClose,
  onConfirm,
  confirmationIssue,
  saving,
  retry,
  notice,
  groupTotals,
  confirmedShoeIds,
  historicalCredit,
  onMatch,
}: {
  sessionTitle: string;
  trainingDateLabel: string;
  planned: boolean;
  recordings: FitFeedbackRecording[];
  shoes: Shoe[];
  draft: FitFeedbackDraft;
  duplicateDecisions: { id: string; label: string; choice: string }[];
  manualFeedback?: FitManualFeedback;
  onBack: () => void;
  onClose: () => void;
  onConfirm: () => void;
  confirmationIssue?: string;
  saving: boolean;
  retry: boolean;
  notice: string;
  groupTotals?: {
    distanceMiles: number | null;
    durationSeconds: number | null;
  };
  onMatch: () => void;
  historicalCredit?: { shoeId: string; distanceMiles: number };
  confirmedShoeIds?: { activityId: string; shoeId?: string }[];
}) {
  const rpe = draft.rpe ?? manualFeedback?.rpe;
  const notes = draft.notes.trim() || manualFeedback?.notes;
  return (
    <>
      <dl className="history-facts full">
        <div>
          <dt>Training date</dt>
          <dd>{trainingDateLabel}</dd>
        </div>
        <div>
          <dt>Association</dt>
          <dd>{sessionTitle}</dd>
        </div>
        <div>
          <dt>Outcome</dt>
          <dd>
            {!planned
              ? "Unplanned"
              : draft.outcome === "modified"
                ? "Modified"
                : "Completed as planned"}
          </dd>
        </div>
        <div>
          <dt>Effort (RPE)</dt>
          <dd>{rpe == null ? "Not recorded" : `${rpe}/10`}</dd>
        </div>
        {groupTotals && (
          <>
            <div>
              <dt>Group distance</dt>
              <dd>{formatRecordedMiles(groupTotals.distanceMiles)}</dd>
            </div>
            <div>
              <dt>Group duration</dt>
              <dd>
                {formatDuration(groupTotals.durationSeconds ?? undefined)}
              </dd>
            </div>
          </>
        )}
      </dl>
      {planned && draft.outcome === "modified" && (
        <div className="full">
          <strong>Modification</strong>
          <p className="history-note">{draft.modification.trim()}</p>
        </div>
      )}
      {notes && (
        <div className="full">
          <strong>Notes</strong>
          <p className="history-note">{notes}</p>
        </div>
      )}
      {!!duplicateDecisions.length && (
        <fieldset className="full fit-group-recordings">
          <legend>Duplicate decisions</legend>
          {duplicateDecisions.map(({ id, label, choice }) => (
            <p key={id}>
              {label} · {choice}
            </p>
          ))}
        </fieldset>
      )}
      {historicalCredit && (
        <p className="full">
          Remove {formatRecordedMiles(historicalCredit.distanceMiles)} of prior
          credit from{" "}
          {shoes.find(({ id }) => id === historicalCredit.shoeId)?.name ??
            "historical shoe"}
          .
        </p>
      )}
      <fieldset className="full fit-group-recordings">
        <legend>Recording and shoe mileage preview</legend>
        {recordings.map(({ recording, title, role }) => {
          const chosen =
            confirmedShoeIds?.find(
              ({ activityId }) => activityId === recording.id,
            )?.shoeId ?? draft.shoes[recording.id];
          const shoe = shoes.find(({ id }) => id === chosen);
          const distance = recordingDistance(recording);
          return (
            <div className="fit-feedback-recording" key={recording.id}>
              <strong>{title}</strong>
              {draft.excluded[recording.id] ? (
                <p>Review separately</p>
              ) : (
                <p>
                  {role} · {formatRecordedMiles(distance)} ·{" "}
                  {shoe
                    ? `${shoe.name} · ${formatRecordedMiles(distance)}`
                    : "No shoe selected"}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
      {notice && (
        <p className="full" role="alert">
          {notice}
        </p>
      )}
      {!retry && confirmationIssue && (
        <p className="full">{confirmationIssue}</p>
      )}
      {saving && (
        <p className="full" role="status">
          Confirming activity…
        </p>
      )}
      <div className="button-row full">
        {duplicateDecisions.some(
          ({ choice }) => choice === "Decision needed",
        ) && (
          <button
            className="button"
            onClick={onMatch}
            disabled={saving || retry}
          >
            Back to Match
          </button>
        )}
        <button className="button" onClick={onBack} disabled={saving || retry}>
          Back to Feedback
        </button>
        <button className="button" onClick={onClose} disabled={saving}>
          Back to queue
        </button>
        <button
          className="button primary"
          onClick={onConfirm}
          disabled={saving || (!!confirmationIssue && !retry)}
        >
          {retry ? "Retry confirmation" : "Confirm activity"}
        </button>
      </div>
    </>
  );
}
