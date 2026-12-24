import { useMemo, useState } from "react";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { manualRunTypeLabels } from "../domain/run-entry";
import { formatDate, formatRecordedMiles } from "../utils/format";

type Category = keyof typeof manualRunTypeLabels | "unclassified";
const colors: Record<Category, string> = {
  easy: "var(--accent)",
  recovery: "var(--blue)",
  workout: "var(--purple)",
  long: "var(--amber)",
  race: "var(--ink)",
  other: "var(--muted)",
  unclassified: "var(--line-strong)",
};

export function RunTypeMix({
  confirmed,
  openConfirmedActivity,
}: {
  confirmed: LogicalActivityCredit[];
  openConfirmedActivity?: (id: string) => void;
}) {
  const [selection, setSelection] = useState<Category>();
  const groups = useMemo(() => {
    const buckets = new Map<Category, LogicalActivityCredit[]>();
    for (const credit of confirmed) {
      const type = credit.recorded.manualEntry?.runType ?? "unclassified";
      const bucket = buckets.get(type);
      if (bucket) bucket.push(credit);
      else buckets.set(type, [credit]);
    }
    return [...buckets]
      .map(([type, entries]) => ({
        type,
        label:
          type === "unclassified" ? "Unclassified" : manualRunTypeLabels[type],
        entries: entries.sort((a, b) =>
          b.assignedDate.localeCompare(a.assignedDate),
        ),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [confirmed]);
  const selected = groups.find((group) => group.type === selection);
  const total = confirmed.length;
  const classified =
    total -
    (groups.find((group) => group.type === "unclassified")?.entries.length ??
      0);
  return (
    <section className="panel chart-panel" aria-labelledby="analytics-run-mix">
      <h2 id="analytics-run-mix">Run-type mix</h2>
      {!total ? (
        <p>No confirmed activities yet.</p>
      ) : (
        <>
          <div className="mix-reading">
            <output aria-label="Run-type counts">
              {selected
                ? selected.label +
                  " · " +
                  selected.entries.length +
                  " of " +
                  total +
                  " confirmed"
                : classified + " of " + total + " classified"}
            </output>
            <button
              type="button"
              className="button secondary"
              onClick={() => setSelection(undefined)}
            >
              Reset mix
            </button>
          </div>
          <div className="mix-bar" aria-hidden="true">
            {groups.map(({ type, entries }) => (
              <span
                key={type}
                style={{
                  flexGrow: entries.length,
                  backgroundColor: colors[type],
                }}
                data-selected={selection === type}
                onMouseEnter={() => setSelection(type)}
                onClick={() => setSelection(type)}
              />
            ))}
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Recorded run type</th>
                <th scope="col">Confirmed activities</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(({ type, label, entries }) => (
                <tr key={type}>
                  <th scope="row">
                    <button
                      className="text-button mix-type"
                      type="button"
                      aria-pressed={selection === type}
                      onClick={() => setSelection(type)}
                    >
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: colors[type] }}
                      />
                      {label}
                    </button>
                  </th>
                  <td>{entries.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {selected && (
            <div className="mix-activities">
              <h3>{selected.label} activities</h3>
              <ul>
                {selected.entries.map(
                  ({ logicalActivityId, assignedDate, recorded }) => {
                    const start = recorded.manualEntry?.localStartTime;
                    const description = [
                      formatDate(assignedDate, { year: "numeric" }),
                      start,
                      formatRecordedMiles(recorded.distanceMiles),
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <li key={logicalActivityId}>
                        {openConfirmedActivity ? (
                          <button
                            className="text-button"
                            type="button"
                            onClick={() =>
                              openConfirmedActivity(logicalActivityId)
                            }
                          >
                            {description} · View in History
                          </button>
                        ) : (
                          description
                        )}
                      </li>
                    );
                  },
                )}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
