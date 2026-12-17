import { useRef, useState } from "react";
import { FitReviewMatch } from "../components/FitReviewMatch";
import { Modal } from "../components/Modal";
import {
  RunEntryWorkflow,
  type RunEntryAssignment,
} from "../components/RunEntryWorkflow";
import { useAppData } from "../data/app-context";
import { logicalActivityCredits } from "../domain/logical-activity-accounting";
import type { AppData, FitSourceActivity } from "../domain/types";
import {
  formatDate,
  formatDuration,
  formatRecordedMiles,
} from "../utils/format";
import { ActivityReviewScreen } from "./ActivityReviewScreen";

type ReviewItem = {
  id: string;
  date: string;
  title: string;
  reason: string;
  distanceMiles: number | null;
  durationSeconds?: number;
  recording?: FitSourceActivity;
  manual?: { pendingId: string } & RunEntryAssignment;
};

function reviewItems(data: AppData): ReviewItem[] {
  const pending = data.logicalActivities?.pending ?? [];
  const representedFit = new Set(
    logicalActivityCredits(data.logicalActivities).flatMap(
      (credit) => credit.fitActivityIds,
    ),
  );
  const sessions = new Map(
    data.sessions.map((session) => [session.id, session]),
  );
  const files = new Map(
    data.fitSources.map((source) => [source.id, source.originalFileName]),
  );
  const items: ReviewItem[] = pending.map(({ id, command }) => {
    const session = command.plannedSessionId
      ? sessions.get(command.plannedSessionId)
      : undefined;
    for (const source of command.sources) {
      if (source.kind === "fit") representedFit.add(source.activityId);
    }
    const manual = command.sources.some((source) => source.kind === "manual")
      ? session
        ? { pendingId: id, session }
        : command.plannedSessionId === null
          ? { pendingId: id, unplannedDate: command.assignedDate }
          : undefined
      : undefined;
    return {
      id: `pending:${id}`,
      date: command.assignedDate,
      title: session?.title ?? "Deferred activity",
      reason: "Review deferred",
      distanceMiles: command.recorded.distanceMiles,
      durationSeconds: command.recorded.durationSeconds ?? undefined,
      manual,
    };
  });
  for (const activity of data.fitSourceActivities) {
    if (representedFit.has(activity.id)) continue;
    items.push({
      id: activity.id,
      recording: activity,
      date: activity.localDate ?? activity.occurredAt.slice(0, 10),
      title: files.get(activity.sourceId) ?? "FIT recording",
      reason: "Awaiting association and confirmation",
      distanceMiles: activity.distanceMeters / 1609.344,
      durationSeconds: activity.durationSeconds,
    });
  }
  return items.sort((a, b) => b.date.localeCompare(a.date));
}

export function NeedsReviewScreen({
  initialActivityId,
}: {
  initialActivityId?: string;
}) {
  const { data, confirmLogicalActivity } = useAppData();
  const [selectedId, setSelectedId] = useState(initialActivityId);
  const [open, setOpen] = useState<ReviewItem["manual"]>();
  const [openFitId, setOpenFitId] = useState<string>();
  const fitReviewTrigger = useRef<HTMLButtonElement>(null);
  const queueRow = useRef<HTMLButtonElement>(null);
  const queueHeading = useRef<HTMLHeadingElement>(null);
  const fitBusy = useRef(false);
  const [fitSaving, setFitSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const items = reviewItems(data);
  const openFit = data.fitSourceActivities.find(
    (item) => item.id === openFitId,
  );
  const selected = items.find((item) => item.id === selectedId) ?? items[0];

  function closeFitMatch() {
    if (fitBusy.current) return;
    setOpenFitId(undefined);
    requestAnimationFrame(() =>
      fitReviewTrigger.current?.focus({ preventScroll: true }),
    );
  }

  function finishFitMatch(activityIds: string[]) {
    const index = items.findIndex((item) => item.id === openFitId);
    const next =
      items[index + 1] ?? items.find((item) => item.id !== openFitId);
    setSelectedId(next?.id);
    setOpenFitId(undefined);
    setNotice("Activity confirmed.");
    requestAnimationFrame(() =>
      (queueRow.current ?? queueHeading.current)?.focus({
        preventScroll: true,
      }),
    );
  }

  return (
    <div className="screen activity-history">
      <h2 ref={queueHeading} tabIndex={-1}>
        Activity review
      </h2>
      {notice && <p role="status">{notice}</p>}
      {selected ? (
        <div className="review-layout">
          <div
            className="activity-list"
            role="group"
            aria-label="Activities needing review"
          >
            {items.map((item) => (
              <button
                key={item.id}
                ref={item.id === selected.id ? queueRow : undefined}
                className={
                  item.id === selected.id
                    ? "activity-item selected"
                    : "activity-item"
                }
                aria-pressed={item.id === selected.id}
                onClick={() => setSelectedId(item.id)}
              >
                <strong>{item.title}</strong>
                <small>
                  {formatDate(item.date, { year: "numeric" })} · {item.reason}
                </small>
              </button>
            ))}
          </div>
          <section className="activity-detail" aria-labelledby="review-preview">
            <h3 id="review-preview">{selected.title}</h3>
            <p>{selected.reason}</p>
            <dl className="history-facts">
              <div>
                <dt>Distance</dt>
                <dd>{formatRecordedMiles(selected.distanceMiles)}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{formatDuration(selected.durationSeconds)}</dd>
              </div>
            </dl>
            {selected.recording && (
              <button
                className="button primary"
                ref={fitReviewTrigger}
                onClick={() => {
                  setNotice("");
                  setOpenFitId(selected.id);
                }}
              >
                Review
              </button>
            )}
            {selected.manual && (
              <button
                className="button primary"
                onClick={() => setOpen(selected.manual)}
              >
                Review
              </button>
            )}
          </section>
        </div>
      ) : (
        <p>No activities are waiting for review.</p>
      )}
      {data.activities.length > 0 && (
        <details>
          <summary>Legacy imported records</summary>
          <ActivityReviewScreen />
        </details>
      )}
      {openFit && (
        <Modal
          title="Review FIT recording"
          onClose={closeFitMatch}
          closeDisabled={fitSaving}
        >
          <FitReviewMatch
            data={data}
            recording={openFit}
            availableRecordings={items.flatMap(({ recording }) =>
              recording ? [recording] : [],
            )}
            onClose={closeFitMatch}
            confirm={confirmLogicalActivity}
            onBusyChange={(busy) => {
              fitBusy.current = busy;
              setFitSaving(busy);
            }}
            onConfirmed={finishFitMatch}
          />
        </Modal>
      )}
      {open && (
        <Modal title="Review deferred run" onClose={() => setOpen(undefined)}>
          <RunEntryWorkflow
            {...open}
            initialMethod="manual"
            onCancel={() => setOpen(undefined)}
            onSaved={() => setOpen(undefined)}
          />
        </Modal>
      )}
    </div>
  );
}
