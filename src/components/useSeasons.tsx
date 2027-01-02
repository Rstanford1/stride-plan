import { useEffect, useMemo, useRef, useState } from "react";
import { seasonPresets, validSeason, type Season } from "../domain/seasons";
import type { AppData } from "../domain/types";

const key = "stride-plan:seasons:v1";
type Settings = { selected: string; custom: Season[] };
const empty: Settings = { selected: "", custom: [] };
function read(): Settings | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return empty;
    const value = JSON.parse(raw);
    if (
      typeof value?.selected === "string" &&
      Array.isArray(value.custom) &&
      value.custom.every(validSeason) &&
      new Set(value.custom.map((s: Season) => s.id)).size ===
        value.custom.length
    )
      return value;
  } catch {
    /* Preferences cannot block access to Analytics. */
  }
  return null;
}

export function useSeasons(
  data: AppData,
  today: string,
  active: Parameters<typeof seasonPresets>[2],
) {
  const presets = useMemo(
    () => seasonPresets(data, today, active),
    [data, today, active],
  );
  const [loaded, setSettings] = useState(read);
  const settings = loaded ?? empty;
  const [failure, setFailure] = useState("");
  const [draft, setDraft] = useState<Season>();
  const [deleting, setDeleting] = useState(false);
  const select = useRef<HTMLSelectElement>(null);
  const retrying = useRef(false);
  useEffect(() => {
    if (loaded && retrying.current) {
      retrying.current = false;
      select.current?.focus();
    }
  }, [loaded]);
  const current = [...settings.custom, ...presets.years, ...presets.plans].find(
    (s) => s.id === settings.selected,
  );
  const custom = current?.id.startsWith("custom:");
  const opener = useRef<HTMLButtonElement>(null);
  const invalidEnd = Boolean(draft?.end && draft.start > draft.end);
  function cancel() {
    close();
    if (opener.current?.isConnected) opener.current.focus();
  }
  function close() {
    setDraft(undefined);
    setFailure("");
    setDeleting(false);
    select.current?.focus();
  }
  function save(next: Settings) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setFailure(
        "Season preferences could not be saved. Retry before leaving Analytics.",
      );
      return;
    }
    setSettings(next);
    close();
  }
  function options(group: string, items: Season[]) {
    return (
      items.length > 0 && (
        <optgroup label={group}>
          {items.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {group === "Calendar years"
                ? ""
                : " · " + s.start + " – " + s.end}
            </option>
          ))}
        </optgroup>
      )
    );
  }
  const controls = (
    <div
      className="season-picker"
      onKeyDown={(event) => {
        if (event.key === "Escape" && (draft || deleting)) {
          event.preventDefault();
          event.stopPropagation();
          cancel();
        }
      }}
    >
      <div className="season-actions">
        <label>
          Season{" "}
          <select
            title={
              current
                ? current.name +
                  " (" +
                  current.start +
                  " to " +
                  current.end +
                  ")"
                : "All Time"
            }
            disabled={!loaded}
            ref={select}
            value={current?.id ?? ""}
            onChange={(e) =>
              save({ ...settings, selected: e.currentTarget.value })
            }
          >
            <option value="">All Time</option>
            {options("Custom seasons", settings.custom)}
            {options("Calendar years", presets.years)}
            {options("Training plans", presets.plans)}
          </select>
        </label>
        {!loaded ? (
          <>
            <span role="alert">Could not load seasons. Showing All Time.</span>
            <button
              type="button"
              className="button secondary"
              onClick={() => {
                retrying.current = true;
                setSettings(read());
              }}
            >
              Retry loading seasons
            </button>
          </>
        ) : (
          <button
            className="button secondary"
            type="button"
            onClick={(event) => {
              opener.current = event.currentTarget;
              setDeleting(false);
              setDraft({
                id: "custom:" + crypto.randomUUID(),
                name: "",
                start: current?.start ?? today,
                end: current?.end ?? today,
              });
            }}
          >
            New season
          </button>
        )}
        {custom && (
          <>
            <button
              type="button"
              className="text-button"
              onClick={(event) => {
                opener.current = event.currentTarget;
                setDeleting(false);
                setDraft(current);
              }}
            >
              Edit season
            </button>
            <button
              className="text-button"
              type="button"
              onClick={(event) => {
                opener.current = event.currentTarget;
                setDraft(undefined);
                setDeleting(true);
              }}
            >
              Delete season
            </button>
          </>
        )}
      </div>
      {current && !current.id.startsWith("year:") && (
        <small>
          {current.start} to {current.end} inclusive
        </small>
      )}
      {draft && (
        <form
          key={draft.id}
          className="season-actions"
          aria-label="Season dates"
          onSubmit={(e) => {
            e.preventDefault();
            const item = { ...draft, name: draft.name.trim() };
            if (validSeason(item))
              save({
                selected: item.id,
                custom: [
                  ...settings.custom.filter((s) => s.id !== item.id),
                  item,
                ],
              });
          }}
        >
          <label>
            Name
            <input
              autoFocus
              required
              maxLength={80}
              pattern=".*\S.*"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            Start date
            <input
              type="date"
              required
              min="0001-01-01"
              max="9999-12-31"
              value={draft.start}
              onChange={(e) => setDraft({ ...draft, start: e.target.value })}
            />
          </label>
          <label>
            End date
            <input
              type="date"
              required
              aria-invalid={invalidEnd || undefined}
              aria-describedby={invalidEnd ? "season-end-error" : undefined}
              min={draft.start}
              max="9999-12-31"
              value={draft.end}
              onChange={(e) => setDraft({ ...draft, end: e.target.value })}
            />
          </label>
          <button type="submit" className="button secondary">
            Save season
          </button>
          <button type="button" className="text-button" onClick={cancel}>
            Cancel
          </button>
          {invalidEnd && (
            <span id="season-end-error" role="alert">
              End date must be on or after start date.
            </span>
          )}
        </form>
      )}
      {deleting && current && custom && (
        <div className="season-actions">
          <span id="season-delete-question">
            Delete {current.name}? Runs and plans stay unchanged.
          </span>
          <button
            type="button"
            className="button secondary"
            onClick={() =>
              save({
                selected: "",
                custom: settings.custom.filter((s) => s.id !== current.id),
              })
            }
          >
            Confirm deletion
          </button>
          <button
            autoFocus
            aria-describedby="season-delete-question"
            type="button"
            className="text-button"
            onClick={cancel}
          >
            Cancel
          </button>
        </div>
      )}
      {failure && <p role="alert">{failure}</p>}
    </div>
  );
  return { season: current, controls };
}
