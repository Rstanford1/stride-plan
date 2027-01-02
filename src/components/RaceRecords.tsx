import { useRef, useState } from "react";
import { useAppData } from "../data/app-context";
import type { RaceRecord } from "../domain/types";
import { includesDate, type Range } from "../domain/seasons";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { parseDurationInput } from "../domain/run-entry";
import {
  formatDate,
  formatDuration,
  formatRecordedMiles,
} from "../utils/format";
import { Modal } from "./Modal";

const clocks = [
  ["manualSeconds", "Manual"],
  ["officialSeconds", "Official"],
  ["chipSeconds", "Chip"],
  ["gunSeconds", "Gun"],
  ["garminSeconds", "Garmin"],
] as const;

export function RaceRecords({
  today,
  range,
  credits,
  open,
}: {
  today: string;
  range?: Range;
  credits: LogicalActivityCredit[];
  open?: (id: string) => void;
}) {
  const { data, saveRace } = useAppData();
  const [editing, setEditing] = useState<RaceRecord | null>();
  const [linked, setLinked] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const add = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const races = (data.races ?? [])
    .filter((r) => includesDate(range, r.date))
    .sort((a, b) => b.date.localeCompare(a.date));
  function edit(button: HTMLButtonElement, race: RaceRecord | null) {
    opener.current = button;
    setNotice("");
    setError("");
    setLinked(race?.activityId ?? "");
    setEditing(race);
  }
  function close() {
    setEditing(undefined);
    requestAnimationFrame(() =>
      opener.current?.isConnected
        ? opener.current.focus()
        : add.current?.focus(),
    );
  }
  async function submit(form: HTMLFormElement) {
    if (busy) return;
    const fields = new FormData(form);
    const read = (key: string) => String(fields.get(key) ?? "").trim();
    const race: RaceRecord = {
      id: editing?.id ?? crypto.randomUUID(),
      name: read("name"),
      date: read("date"),
      distance: Number(read("distance")),
      unit: read("unit") === "km" ? "km" : "mi",
      location: read("location") || undefined,
      notes: read("notes") || undefined,
      activityId: linked || undefined,
    };
    if (!race.name || !Number.isFinite(race.distance) || race.distance <= 0) {
      setError("Enter a race name and a distance greater than zero.");
      return;
    }
    for (const [key, label] of clocks) {
      const value = read(key);
      if (!value) continue;
      const seconds = parseDurationInput(value).at(-1)?.seconds;
      if (
        !/^\d+:[0-5]\d(?::[0-5]\d)?$/.test(value) ||
        !seconds ||
        !Number.isSafeInteger(seconds)
      ) {
        setError(label + " time must be positive and use M:SS or H:MM:SS.");
        return;
      }
      race[key] = seconds;
    }
    setBusy(true);
    try {
      await saveRace(race);
      setNotice(
        includesDate(range, race.date)
          ? "Race saved."
          : "Race saved outside this season. Select All Time to see it.",
      );
      close();
    } catch {
      setError("Could not save the race. Check local storage before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel race-records" aria-labelledby="race-log-title">
      <h2 id="race-log-title">My races</h2>
      <p>Race records keep result times separate from training mileage.</p>
      <button
        ref={add}
        className="button secondary"
        type="button"
        onClick={(e) => edit(e.currentTarget, null)}
      >
        Add race
      </button>
      {notice && <p role="status">{notice}</p>}
      {races.length === 0 && <p>No race records in this period.</p>}
      {races.map((r) => (
        <article key={r.id}>
          <h3>{r.name}</h3>
          <p>
            <time dateTime={r.date}>
              {formatDate(r.date, { year: "numeric" })}
            </time>{" "}
            · {r.distance} {r.unit}
            {r.location && " · " + r.location}
          </p>
          <dl>
            {clocks.map(
              ([key, label]) =>
                r[key] != null && (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{formatDuration(r[key])}</dd>
                  </div>
                ),
            )}
          </dl>
          {r.notes && <p>{r.notes}</p>}
          <div className="season-actions">
            <button
              className="button secondary"
              type="button"
              onClick={(e) => edit(e.currentTarget, r)}
            >
              Edit race
            </button>
            {r.activityId && open && (
              <button
                className="text-button"
                type="button"
                onClick={() => r.activityId && open(r.activityId)}
              >
                View in History
              </button>
            )}
          </div>
        </article>
      ))}
      {editing !== undefined && (
        <Modal
          title={editing ? "Edit race" : "Add race"}
          onClose={close}
          closeDisabled={busy}
        >
          <form
            className="form-grid race-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(e.currentTarget);
            }}
          >
            <label>
              Race name
              <input name="name" required defaultValue={editing?.name} />
            </label>
            <label>
              Race date
              <input
                type="date"
                name="date"
                required
                min="0001-01-01"
                max="9999-12-31"
                defaultValue={editing?.date ?? today}
              />
            </label>
            <label>
              Distance
              <input
                name="distance"
                type="number"
                step="any"
                min="0"
                required
                defaultValue={editing?.distance}
              />
            </label>
            <label>
              Unit
              <select
                name="unit"
                defaultValue={editing?.unit ?? data.settings.distanceUnit}
              >
                <option value="mi">Miles</option>
                <option value="km">Kilometers</option>
              </select>
            </label>
            <label className="full">
              Location (optional)
              <input name="location" defaultValue={editing?.location} />
            </label>
            <p className="full" id="race-time-help">
              Optional times · M:SS or H:MM:SS. Enter each source separately.
              Garmin times are entered by hand.
            </p>
            {clocks.map(([key, label]) => (
              <label key={key}>
                {label} time
                <input
                  name={key}
                  aria-describedby="race-time-help"
                  defaultValue={
                    editing?.[key] ? formatDuration(editing[key]) : ""
                  }
                />
              </label>
            ))}
            <label className="full">
              Notes (optional)
              <textarea name="notes" defaultValue={editing?.notes} />
            </label>
            {credits.length > 0 && (
              <label className="full">
                Activity (optional)
                <select
                  value={linked}
                  onChange={(e) => setLinked(e.currentTarget.value)}
                >
                  <option value="">No linked activity</option>
                  {[...credits]
                    .sort((a, b) =>
                      b.assignedDate.localeCompare(a.assignedDate),
                    )
                    .map((c) => (
                      <option
                        key={c.logicalActivityId}
                        value={c.logicalActivityId}
                      >
                        {c.assignedDate} ·{" "}
                        {formatRecordedMiles(c.recorded.distanceMiles)} ·{" "}
                        {formatDuration(
                          c.recorded.durationSeconds ?? undefined,
                        )}{" "}
                        {c.recorded.manualEntry?.localStartTime &&
                          " · " + c.recorded.manualEntry.localStartTime}{" "}
                        · {c.logicalActivityId.slice(-8)}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {linked && linked !== editing?.activityId && (
              <label className="full" key={linked}>
                <input type="checkbox" required /> Confirm activity link
              </label>
            )}
            {linked && open && (
              <p className="full">
                The link opens this run in History. It does not change the race
                times or the run.
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions full">
              <button className="button primary" disabled={busy}>
                {busy ? "Saving…" : "Save race"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
