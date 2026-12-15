import { useEffect, useRef, useState } from "react";
import { Modal } from "../components/Modal";
import { useAppData } from "../data/app-context";
import { currentPlanSessions } from "../domain/active-plan";
import {
  previewWeekSwap,
  restPlaceholder,
  type WeekSwap,
} from "../domain/schedule-move";
import { dateKey } from "../domain/schedule-week";
import { formatDate } from "../utils/format";
import { useLocalDate } from "../utils/use-local-date";

const dragType = "application/x-stride-plan-day";
const dayLabel = (date: string) => formatDate(date, { weekday: "long" });

export function RearrangeWeek({
  week,
  dates,
  onClose,
}: {
  week: number;
  dates: string[];
  onClose: () => void;
}) {
  const { data, activePlan, commitWeekSwap } = useAppData();
  const today = dateKey(useLocalDate());
  const [origin, setOrigin] = useState<string>();
  const [preview, setPreview] = useState<WeekSwap>();
  const [undo, setUndo] = useState<WeekSwap>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const dragged = useRef<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const sessions = currentPlanSessions(
    data,
    activePlan?.activationId ?? null,
    activePlan?.effectiveDate ?? null,
  );
  const days = dates.map((date) => {
    const scheduled = sessions.filter(
      (session) => session.scheduledDate === date,
    );
    const rest =
      scheduled.length === 0
        ? restPlaceholder(data, activePlan, week, date)
        : undefined;
    return {
      date,
      titles: rest ? [rest.title] : scheduled.map((session) => session.title),
    };
  });
  const check = (from: string, to: string) =>
    previewWeekSwap(data, activePlan, week, from, to, today);
  const movable = new Set(
    days
      .filter(({ date }) =>
        dates.some((other) => !("error" in check(date, other))),
      )
      .map(({ date }) => date),
  );

  function chooseSwap(from: string, to: string) {
    const result = check(from, to);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setError("");
    setPreview(result);
  }

  async function save(swap: WeekSwap, reversing: boolean) {
    setSaving(true);
    setError("");
    setStatus("");
    try {
      const result = await commitWeekSwap(swap);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setUndo(reversing ? undefined : result.undo);
      setOrigin(undefined);
      setPreview(undefined);
      setStatus(reversing ? "Swap undone." : "Schedule swap saved.");
    } catch {
      setError(
        "The schedule change could not be confirmed. Reopen the plan before retrying.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="panel rearrange-week"
      aria-labelledby="rearrange-heading"
    >
      <div className="section-heading">
        <h2 id="rearrange-heading" tabIndex={-1} ref={heading}>
          Rearrange week
        </h2>
        <button
          type="button"
          className="button secondary"
          onClick={onClose}
          disabled={saving}
        >
          Done
        </button>
      </div>
      <p>
        {origin
          ? `Moving ${dayLabel(origin)}. Choose a day to swap with.`
          : "Drag a day onto another day, or use Move and choose a destination."}
      </p>
      <ul className="rearrange-days">
        {days.map(({ date, titles }) => {
          const canMove = movable.has(date);
          const destination =
            origin && origin !== date ? check(origin, date) : undefined;
          const blocked =
            destination && "error" in destination
              ? destination.error
              : undefined;
          return (
            <li
              key={date}
              onDragOver={(event) => {
                if (
                  !saving &&
                  dragged.current &&
                  dragged.current !== date &&
                  event.dataTransfer.types.includes(dragType)
                ) {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                }
              }}
              onDrop={(event) => {
                if (
                  !dragged.current ||
                  !event.dataTransfer.types.includes(dragType)
                )
                  return;
                event.preventDefault();
                if (!saving) chooseSwap(dragged.current, date);
                dragged.current = null;
              }}
            >
              <div>
                <strong>{dayLabel(date)}</strong>
                <div>{titles.join(" · ") || "No scheduled group"}</div>
                {blocked && <small>{blocked}</small>}
              </div>
              <button
                type="button"
                className="button secondary"
                draggable={canMove && !saving}
                disabled={saving || (origin ? Boolean(blocked) : !canMove)}
                aria-label={
                  origin === date
                    ? "Cancel selection"
                    : origin
                      ? `Swap with ${dayLabel(date)}`
                      : `Move ${dayLabel(date)}`
                }
                onDragStart={(event) => {
                  dragged.current = date;
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData(dragType, "");
                }}
                onDragEnd={() => {
                  dragged.current = null;
                }}
                onClick={() => {
                  setError("");
                  if (origin === date) setOrigin(undefined);
                  else if (origin) chooseSwap(origin, date);
                  else setOrigin(date);
                }}
              >
                {origin === date
                  ? "Cancel selection"
                  : origin
                    ? "Swap here"
                    : canMove
                      ? "Move"
                      : "Locked"}
              </button>
            </li>
          );
        })}
      </ul>
      {status && <p role="status">{status}</p>}
      {error && !preview && <p role="alert">{error}</p>}
      {undo && (
        <button
          type="button"
          className="button secondary"
          disabled={saving}
          onClick={() => void save(undo, true)}
        >
          Undo last swap
        </button>
      )}
      {preview && (
        <Modal
          title="Preview week swap"
          onClose={() => {
            if (!saving) setPreview(undefined);
          }}
        >
          <div className="swap-preview">
            <ul>
              {preview.moves.map((move) => (
                <li key={move.id}>
                  {move.title} · {dayLabel(move.from)} to {dayLabel(move.to)}
                </li>
              ))}
            </ul>
            {error && <p role="alert">{error}</p>}
            <div className="button-row">
              <button
                type="button"
                className="button secondary"
                disabled={saving}
                onClick={() => setPreview(undefined)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="button primary"
                disabled={saving}
                onClick={() => void save(preview, false)}
              >
                {saving ? "Saving…" : "Confirm swap"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
