import { useRef, useState } from "react";
import {
  initialFitCorrection,
  prepareFitFeedbackCorrection,
} from "../data/fit-feedback-correction";
import type { DurableConfirmationResult } from "../data/logical-activity-service";
import type {
  ActivityVersion,
  CorrectionCommand,
} from "../domain/logical-activity";
import type { AppData } from "../domain/types";
import { formatRecordedMiles } from "../utils/format";
import { AutoGrowTextarea, FormField } from "./FormControls";

export function FitFeedbackCorrection({
  data,
  activityId,
  version,
  correct,
  onBusyChange,
  onClose,
  onSaved,
}: {
  data: AppData;
  activityId: string;
  version: ActivityVersion;
  correct: (command: CorrectionCommand) => Promise<DurableConfirmationResult>;
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(() => initialFitCorrection(version));
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(false);
  const [notice, setNotice] = useState("");
  const command = useRef<CorrectionCommand>(undefined);
  const savingRef = useRef(false);
  const prepared = prepareFitFeedbackCorrection(
    data,
    activityId,
    version,
    draft,
  );
  const original = initialFitCorrection(version);
  const reviews = version.recorded.fitReview?.recordings;
  const locked = saving || retry;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || (!command.current && "issue" in prepared)) return;
    savingRef.current = true;
    setSaving(true);
    onBusyChange(true);
    setNotice("");
    let saved = false;
    try {
      if (!command.current && "command" in prepared)
        command.current = prepared.command();
      if (!command.current) return;
      const result = await correct(command.current);
      saved = result.status === "confirmed";
      if (!saved)
        setNotice(
          "The correction was not saved. Reopen this activity before editing again.",
        );
      command.current = undefined;
      setRetry(false);
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "The correction could not be verified.",
      );
      setRetry(command.current !== undefined);
    } finally {
      savingRef.current = false;
      setSaving(false);
      onBusyChange(false);
    }
    if (saved) onSaved();
  }

  return (
    <form
      className="form-grid fit-review"
      onSubmit={(event) => void save(event)}
    >
      <FormField label="Notes" optional className="full">
        <AutoGrowTextarea
          value={draft.notes}
          rows={2}
          disabled={locked}
          onChange={(event) =>
            setDraft({ ...draft, notes: event.target.value })
          }
        />
      </FormField>
      {reviews && (
        <>
          <FormField label="Effort (RPE)" optional className="full">
            <select
              value={draft.rpe ?? ""}
              disabled={locked}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  rpe: event.target.value ? Number(event.target.value) : null,
                })
              }
            >
              <option value="">Not recorded</option>
              {Array.from({ length: 10 }, (_, index) => index + 1).map(
                (rating) => (
                  <option key={rating} value={rating}>
                    {rating}/10
                  </option>
                ),
              )}
            </select>
          </FormField>
          <fieldset className="full fit-group-recordings">
            <legend>Recording shoes</legend>
            {reviews.map(({ activityId }) => {
              const source = data.fitSourceActivities.find(
                ({ id }) => id === activityId,
              );
              const file = data.fitSources.find(
                ({ id }) => id === source?.sourceId,
              );
              const miles =
                reviews.length === 1
                  ? version.recorded.distanceMiles
                  : source && source.distanceMeters > 0
                    ? source.distanceMeters / 1609.344
                    : null;
              return (
                <FormField
                  key={activityId}
                  label={file?.originalFileName ?? "FIT recording"}
                  hint={formatRecordedMiles(miles)}
                  optional
                >
                  <select
                    value={draft.shoes[activityId] ?? ""}
                    disabled={locked || miles === null}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        shoes: {
                          ...draft.shoes,
                          [activityId]: event.target.value,
                        },
                      })
                    }
                  >
                    <option value="">No shoe selected</option>
                    {data.shoes
                      .filter(
                        ({ id, retired }) =>
                          !retired || id === original.shoes[activityId],
                      )
                      .map(({ id, name }) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                  </select>
                </FormField>
              );
            })}
          </fieldset>
        </>
      )}
      <FormField label="Correction reason" className="full">
        <input
          value={draft.reason}
          disabled={locked}
          onChange={(event) =>
            setDraft({ ...draft, reason: event.target.value })
          }
        />
      </FormField>
      {notice && (
        <p className="full" role="alert">
          {notice}
        </p>
      )}
      {saving && (
        <p className="full" role="status">
          Saving correction…
        </p>
      )}
      {!retry && "issue" in prepared && (
        <p className="full">{prepared.issue}</p>
      )}
      <div className="button-row full">
        <button
          className="button"
          type="button"
          onClick={onClose}
          disabled={saving}
        >
          Cancel
        </button>
        <button
          className="button primary"
          type="submit"
          disabled={saving || (!retry && "issue" in prepared)}
        >
          {retry ? "Retry correction" : "Save correction"}
        </button>
      </div>
    </form>
  );
}
