import type { AppData, FitSourceActivity } from "../domain/types";
import {
  formatDate,
  formatDuration,
  formatRecordedMiles,
} from "../utils/format";

const roles = ["Warm-up", "Work", "Cooldown", "Strides"] as const;
export type FitGroupRole = (typeof roles)[number];
export type FitGroupRoles = Partial<Record<string, FitGroupRole>>;

export function nearbyFitReviewRecordings(
  availableRecordings: FitSourceActivity[],
  recording: FitSourceActivity,
  trainingDate: string,
) {
  return availableRecordings.filter(
    (item) =>
      item.id !== recording.id &&
      item.sport === "running" &&
      (item.localDate ?? item.occurredAt.slice(0, 10)) === trainingDate,
  );
}

export function FitReviewGroup({
  data,
  recording,
  nearby,
  trainingDate,
  sessionTitle,
  groupRoles,
  onRoleChange,
  onBack,
  onFeedback,
  onClose,
}: {
  data: AppData;
  recording: FitSourceActivity;
  nearby: FitSourceActivity[];
  trainingDate: string;
  sessionTitle: string;
  groupRoles: FitGroupRoles;
  onRoleChange: (id: string, role: FitGroupRole | undefined) => void;
  onBack: () => void;
  onFeedback: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <p className="full">
        {formatDate(trainingDate, { year: "numeric" })} · {sessionTitle}
      </p>
      <fieldset className="full fit-group-recordings">
        <legend>Recording roles</legend>
        {[recording, ...nearby].map((item) => {
          const source = data.fitSources.find(({ id }) => id === item.sourceId);
          const original = item.id === recording.id;
          const date = item.localDate ?? item.occurredAt.slice(0, 10);
          return (
            <label className="form-field" key={item.id}>
              {source?.originalFileName ?? "FIT recording"}
              <small>
                {formatDate(date)} ·{" "}
                {item.localDate ? "Device date" : item.occurredAt}
                {" · "}
                {formatRecordedMiles(
                  item.distanceMeters > 0
                    ? item.distanceMeters / 1609.344
                    : null,
                )}
                {" · "}
                {formatDuration(item.durationSeconds)}
              </small>
              <select
                value={groupRoles[item.id] ?? ""}
                onChange={(event) => {
                  const role = roles.find(
                    (value) => value === event.target.value,
                  );
                  onRoleChange(item.id, role);
                }}
              >
                <option value="">
                  {original ? "Choose a role" : "Review separately"}
                </option>
                {roles.map((role) => (
                  <option key={role}>{role}</option>
                ))}
              </select>
            </label>
          );
        })}
      </fieldset>
      {!nearby.length && (
        <p className="full">
          No other queued running recordings for this date.
        </p>
      )}
      <div className="button-row full">
        <button className="button" onClick={onBack}>
          Back to Match
        </button>
        <button className="button" onClick={onClose}>
          Back to queue
        </button>
        <button
          className="button primary"
          disabled={!groupRoles[recording.id]}
          onClick={onFeedback}
        >
          Continue to Feedback
        </button>
      </div>
      <p className="full">Returning to the queue clears this review draft.</p>
    </>
  );
}
