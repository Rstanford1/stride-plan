import { useRef, useState } from "react";
import { useAppData } from "../data/app-context";
import type {
  ActivityEvidence,
  ActivityVersion,
} from "../domain/logical-activity";
import {
  formatDate,
  formatDuration,
  formatRecordedMiles,
} from "../utils/format";
import {
  manualEnvironmentLabels,
  manualRunTypeLabels,
} from "../domain/run-entry";
import { FitFeedbackCorrection } from "../components/FitFeedbackCorrection";
import { FitRecordingSummary } from "../components/FitRecordingSummary";
import { FitRecordedTimeline } from "../components/FitRecordedTimeline";
import { Modal } from "../components/Modal";
import { RunEntryWorkflow } from "../components/RunEntryWorkflow";
import { NeedsReviewScreen } from "./NeedsReviewScreen";

import "./ActivitiesScreen.css";

export type ActivitiesView = "history" | "review";

const sourceLabel: Record<ActivityEvidence["kind"], string> = {
  manual: "Manual",
  fit: "FIT",
  garmin: "Garmin",
};

export function ActivitiesScreen({
  view,
  onViewChange,
  initialReviewId,
  initialActivityId,
  initialAnalysisOpen,
}: {
  view: ActivitiesView;
  onViewChange: (view: ActivitiesView) => void;
  initialReviewId?: string;
  initialActivityId?: string;
  initialAnalysisOpen?: boolean;
}) {
  const [selectedId, setSelectedId] = useState(initialActivityId);
  return (
    <>
      <div className="training-nav screen">
        <h1>Activities</h1>
        <nav aria-label="Activity views">
          <button
            className={view === "history" ? "active" : ""}
            aria-current={view === "history" ? "page" : undefined}
            onClick={() => onViewChange("history")}
          >
            History
          </button>
          <button
            className={view === "review" ? "active" : ""}
            aria-current={view === "review" ? "page" : undefined}
            onClick={() => onViewChange("review")}
          >
            Needs Review
          </button>
        </nav>
      </div>
      {view === "history" ? (
        <ActivityHistory
          selectedId={selectedId}
          select={setSelectedId}
          initiallyOpenAnalysis={initialAnalysisOpen}
        />
      ) : (
        <NeedsReviewScreen initialActivityId={initialReviewId} />
      )}
    </>
  );
}

function ActivityHistory({
  selectedId,
  select,
  initiallyOpenAnalysis = false,
}: {
  selectedId?: string;
  select: (id: string) => void;
  initiallyOpenAnalysis?: boolean;
}) {
  const { data, correctLogicalActivity } = useAppData();
  const [correction, setCorrection] = useState<{
    id: string;
    version: ActivityVersion;
    kind: "fit" | "manual";
  }>();
  const [saving, setSaving] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(initiallyOpenAnalysis);
  const [analysisRecordingId, setAnalysisRecordingId] = useState<string>();
  const analysisTrigger = useRef<HTMLButtonElement>(null);
  const analysisHeading = useRef<HTMLHeadingElement>(null);
  const [notice, setNotice] = useState("");
  const busy = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  function closeCorrection(saved = false) {
    if (busy.current && !saved) return;
    setCorrection(undefined);
    if (saved) {
      onBusyChange(false);
      setNotice("Correction saved.");
    }
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  }

  const sessions = new Map(
    data.sessions.map((session) => [session.id, session]),
  );
  const records = (data.logicalActivities?.activities ?? [])
    .flatMap((activity) => {
      const version = activity.versions.at(-1);
      if (!version) return [];
      const sourceTimes = [
        ...new Set(
          version.sources.flatMap((source) =>
            source.occurredAt ? [source.occurredAt] : [],
          ),
        ),
      ];
      const recordedStart =
        sourceTimes.length === 1 ? new Date(sourceTimes[0]) : undefined;
      const manualStart = version.recorded.manualEntry?.localStartTime;
      return [
        {
          id: activity.id,
          confirmedAt: activity.confirmed.confirmedAt,
          startTime:
            recordedStart?.toLocaleTimeString(undefined, {
              hour: "numeric",
              minute: "2-digit",
            }) ?? manualStart,
          startSortKey:
            recordedStart?.toTimeString().slice(0, 8) ??
            (manualStart ? manualStart + ":00" : ""),
          title: sessions.get(version.plannedSessionId ?? "")?.title ?? "Run",
          match: sessions.get(version.plannedSessionId ?? "")?.title,
          version,
          sources: [
            ...new Set(
              version.sources.map((source) => sourceLabel[source.kind]),
            ),
          ].join(", "),
          versions: activity.versions,
        },
      ];
    })
    .sort(
      (a, b) =>
        b.version.assignedDate.localeCompare(a.version.assignedDate) ||
        b.startSortKey.localeCompare(a.startSortKey) ||
        b.confirmedAt.localeCompare(a.confirmedAt),
    );
  const selected =
    records.find((record) => record.id === selectedId) ?? records[0];
  if (!selected) {
    return (
      <div className="screen activity-history">
        <h2>Activity history</h2>
        <p>No confirmed activities yet.</p>
      </div>
    );
  }
  const { recorded } = selected.version;
  const recordings = selected.version.sources.flatMap((source) => {
    if (source.kind !== "fit") return [];
    const recording = data.fitSourceActivities.find(
      (item) => item.id === source.activityId,
    );
    return recording ? [recording] : [];
  });
  const manual = recorded.manualEntry;
  const canCorrectFit = selected.version.sources.some(
    ({ kind }) => kind === "fit",
  );
  const canCorrectManual =
    selected.version.plannedSessionId === null &&
    selected.version.sources.length === 1 &&
    selected.version.sources[0].kind === "manual" &&
    recorded.manualEntry?.id === selected.version.sources[0].sourceId;
  const correctionKind = canCorrectFit
    ? "fit"
    : canCorrectManual
      ? "manual"
      : undefined;

  if (analysisOpen && recordings.length > 0) {
    const currentRecording =
      recordings.find(({ id }) => id === analysisRecordingId) ?? recordings[0];
    const reviews = new Map(
      recorded.fitReview?.recordings.map((entry) => [entry.activityId, entry]),
    );
    const review = reviews.get(currentRecording.id);
    const file = data.fitSources.find(
      ({ id }) => id === currentRecording.sourceId,
    );
    const shoe = data.shoes.find(({ id }) => id === review?.shoeId);
    return (
      <section
        className="screen activity-history"
        aria-labelledby="activity-analysis-heading"
      >
        <button
          className="button"
          onClick={() => {
            setAnalysisOpen(false);
            requestAnimationFrame(() => analysisTrigger.current?.focus());
          }}
        >
          Back to History
        </button>
        <h2 id="activity-analysis-heading" ref={analysisHeading} tabIndex={-1}>
          Activity Analysis
        </h2>
        <p>
          {selected.title} ·{" "}
          {formatDate(selected.version.assignedDate, { year: "numeric" })}
        </p>
        {recordings.length > 1 && (
          <label className="header-select">
            Confirmed recording
            <select
              value={currentRecording.id}
              onChange={(event) =>
                setAnalysisRecordingId(event.currentTarget.value)
              }
            >
              {recordings.map(({ id }, index) => {
                const role = reviews.get(id)?.role;
                return (
                  <option key={id} value={id}>
                    Recording {index + 1}
                    {role ? " · " + role : ""}
                  </option>
                );
              })}
            </select>
          </label>
        )}
        <FitRecordingSummary
          recording={currentRecording}
          distanceUnit={data.settings.distanceUnit}
          fileName={file?.originalFileName}
          role={review?.role}
          shoeName={
            review?.shoeId ? (shoe?.name ?? "Shoe unavailable") : undefined
          }
        />
        <FitRecordedTimeline
          key={currentRecording.id}
          recording={currentRecording}
          distanceUnit={data.settings.distanceUnit}
          summary="Recorded activity details"
          initiallyOpen
          zoomOnLap
        />
      </section>
    );
  }

  function onBusyChange(value: boolean) {
    busy.current = value;
    setSaving(value);
  }
  return (
    <div className="screen activity-history">
      <div className="review-layout">
        <div
          className="activity-list"
          role="group"
          aria-label="Confirmed activities"
        >
          {records.map((record) => (
            <button
              key={record.id}
              className={
                record.id === selected.id
                  ? "activity-item selected"
                  : "activity-item"
              }
              aria-pressed={record.id === selected.id}
              onClick={() => select(record.id)}
            >
              <strong>{record.title}</strong>
              <small>
                {formatDate(record.version.assignedDate, { year: "numeric" })}
                {record.startTime && ` · ${record.startTime}`}
              </small>
              <small>
                {formatRecordedMiles(record.version.recorded.distanceMiles)} ·{" "}
                {formatDuration(
                  record.version.recorded.durationSeconds ?? undefined,
                )}
              </small>
              <small>
                {record.sources} ·{" "}
                {record.version.revision > 1 ? "Corrected" : "Confirmed"}
              </small>
            </button>
          ))}
        </div>
        <section className="activity-detail" aria-labelledby="history-preview">
          <h2 id="history-preview">{selected.title}</h2>
          <dl className="history-facts">
            <div>
              <dt>Training date</dt>
              <dd>
                {formatDate(selected.version.assignedDate, { year: "numeric" })}
              </dd>
            </div>
            {manual?.localStartTime && (
              <div>
                <dt>Local start time</dt>
                <dd>{manual.localStartTime}</dd>
              </div>
            )}
            {manual?.runType && (
              <div>
                <dt>Run type</dt>
                <dd>{manualRunTypeLabels[manual.runType]}</dd>
              </div>
            )}
            {manual?.environment && (
              <div>
                <dt>Environment</dt>
                <dd>{manualEnvironmentLabels[manual.environment]}</dd>
              </div>
            )}
            <div>
              <dt>Distance</dt>
              <dd>{formatRecordedMiles(recorded.distanceMiles)}</dd>
            </div>
            <div>
              <dt>Duration</dt>
              <dd>{formatDuration(recorded.durationSeconds ?? undefined)}</dd>
            </div>
            <div>
              <dt>Average heart rate</dt>
              <dd>
                {recorded.averageHr === null
                  ? "—"
                  : `${recorded.averageHr} bpm`}
              </dd>
            </div>
            <div>
              <dt>Plan match</dt>
              <dd>
                {selected.match ??
                  (selected.version.plannedSessionId
                    ? "Historical session"
                    : "Unplanned")}
              </dd>
            </div>
            <div>
              <dt>Outcome</dt>
              <dd>
                {recorded.outcome === "completed"
                  ? "Completed"
                  : recorded.outcome === "modified"
                    ? "Modified"
                    : "Unplanned"}
              </dd>
            </div>
            <div>
              <dt>Source</dt>
              <dd>{selected.sources || "Unavailable"}</dd>
            </div>
            {recorded.fitReview && (
              <div>
                <dt>Effort (RPE)</dt>
                <dd>
                  {recorded.fitReview.rpe == null
                    ? "Not recorded"
                    : `${recorded.fitReview.rpe}/10`}
                </dd>
              </div>
            )}
            {recorded.shoeAllocations.length > 0 && (
              <div>
                <dt>Shoes</dt>
                <dd>
                  {recorded.shoeAllocations.map((part) => (
                    <span key={part.shoeId}>
                      {data.shoes.find((shoe) => shoe.id === part.shoeId)
                        ?.name ?? "Historical shoe"}{" "}
                      · {formatRecordedMiles(part.distanceMiles)}
                    </span>
                  ))}
                </dd>
              </div>
            )}
          </dl>
          {notice && <p role="status">{notice}</p>}
          {correctionKind && (
            <button
              ref={trigger}
              className="button"
              onClick={() => {
                select(selected.id);
                setNotice("");
                setCorrection({
                  id: selected.id,
                  version: selected.version,
                  kind: correctionKind,
                });
              }}
            >
              {correctionKind === "fit"
                ? "Correct FIT feedback"
                : "Correct manual run"}
            </button>
          )}
          {recordings.length > 0 && (
            <button
              ref={analysisTrigger}
              className="button"
              onClick={() => {
                select(selected.id);
                setAnalysisOpen(true);
                requestAnimationFrame(() => analysisHeading.current?.focus());
              }}
            >
              Full Analysis
            </button>
          )}
          {recordings.length > 0 && (
            <section aria-label="Recorded activity analysis">
              {recordings.map((recording, index) => (
                <FitRecordedTimeline
                  key={recording.id}
                  recording={recording}
                  distanceUnit={data.settings.distanceUnit}
                  summary={
                    recordings.length === 1
                      ? "Recorded activity details"
                      : `Recorded activity details ${index + 1}`
                  }
                />
              ))}
            </section>
          )}
          {recorded.note && <p className="history-note">{recorded.note}</p>}
          {selected.versions.length > 1 && (
            <details>
              <summary>Correction history</summary>
              <ol>
                {selected.versions.slice(1).map((version) => (
                  <li key={version.revision}>
                    {formatDate(version.changedAt.slice(0, 10), {
                      year: "numeric",
                    })}{" "}
                    · {version.reason}
                  </li>
                ))}
              </ol>
            </details>
          )}
        </section>
      </div>
      {correction?.kind === "fit" && (
        <Modal
          title="Correct FIT feedback"
          closeDisabled={saving}
          onClose={() => closeCorrection()}
        >
          <FitFeedbackCorrection
            data={data}
            activityId={correction.id}
            version={correction.version}
            correct={correctLogicalActivity}
            onClose={() => closeCorrection()}
            onSaved={() => closeCorrection(true)}
            onBusyChange={onBusyChange}
          />
        </Modal>
      )}
      {correction?.kind === "manual" &&
        correction.version.recorded.manualEntry && (
          <Modal
            title="Correct manual run"
            closeDisabled={saving}
            onClose={() => closeCorrection()}
          >
            <RunEntryWorkflow
              unplannedDate={correction.version.assignedDate}
              unplannedCorrection={{
                activityId: correction.id,
                expectedRevision: correction.version.revision,
                entry: correction.version.recorded.manualEntry,
              }}
              onCancel={() => closeCorrection()}
              onSaved={() => closeCorrection(true)}
              onBusyChange={onBusyChange}
            />
          </Modal>
        )}
    </div>
  );
}
