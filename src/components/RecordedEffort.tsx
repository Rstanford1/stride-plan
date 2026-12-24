import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
} from "recharts";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import type { JournalEntry } from "../domain/types";
import { formatDate, formatRecordedMiles } from "../utils/format";

export function RecordedEffort({
  confirmed,
  journals,
  openConfirmedActivity,
}: {
  confirmed: LogicalActivityCredit[];
  journals: JournalEntry[];
  openConfirmedActivity?: (id: string) => void;
}) {
  const [selectedId, setSelectedId] = useState("");
  const rpeData = useMemo(() => {
    const ownedJournalIds = new Set(
      confirmed.flatMap(({ manualSourceIds }) => manualSourceIds),
    );
    return [
      ...confirmed.flatMap(({ logicalActivityId, assignedDate, recorded }) => {
        const rpe = recorded.fitReview?.rpe ?? recorded.manualEntry?.rpe;
        return rpe == null
          ? []
          : [
              {
                id: "activity:" + logicalActivityId,
                activityId: logicalActivityId,
                miles: recorded.distanceMiles,
                date: assignedDate,
                rpe,
                hr: recorded.averageHr,
              },
            ];
      }),
      ...journals.flatMap((entry) =>
        entry.rpe == null || ownedJournalIds.has(entry.id)
          ? []
          : [
              {
                id: "journal:" + entry.id,
                activityId: null,
                miles: entry.actualDistanceMiles,
                date: entry.date,
                rpe: entry.rpe,
                hr: entry.averageHr,
              },
            ],
      ),
    ]
      .sort((left, right) => left.date.localeCompare(right.date))
      .map((point, index) => ({
        ...point,
        number: index + 1,
        day: Date.parse(point.date),
      }));
  }, [confirmed, journals]);

  const ratingDays = useMemo(
    () => [...new Set(rpeData.map((row) => row.day))],
    [rpeData],
  );
  const hasOverlap = useMemo(
    () =>
      new Set(rpeData.map((row) => row.date + "/" + row.rpe)).size <
      rpeData.length,
    [rpeData],
  );
  const selected =
    rpeData.find((row) => row.id === selectedId) ?? rpeData.at(-1);
  function source(row: (typeof rpeData)[number]) {
    const { activityId } = row;
    if (activityId === null) return "Journal only";
    if (!openConfirmedActivity) return "Confirmed activity";
    return (
      <button
        type="button"
        className="text-button"
        aria-label={`View in History · Effort ${row.number} · ${row.date} · RPE ${row.rpe}/10 · ${formatRecordedMiles(row.miles)}`}
        onClick={() => openConfirmedActivity(activityId)}
      >
        View in History
      </button>
    );
  }
  return (
    <section
      className="panel chart-panel"
      aria-labelledby="analytics-rpe-title"
    >
      <h2 id="analytics-rpe-title">Recorded RPE</h2>
      {!selected ? (
        <p>No effort ratings recorded.</p>
      ) : (
        <>
          {hasOverlap && (
            <p>
              Some ratings share a date and score. Use Inspect effort or the
              table to review each entry.
            </p>
          )}
          <div className="effort-inspection">
            <label>
              Inspect effort
              <select
                value={selected.id}
                onChange={(event) => setSelectedId(event.currentTarget.value)}
              >
                {rpeData.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.number} · {formatDate(row.date, { year: "numeric" })} ·{" "}
                    {row.rpe}/10
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="button secondary"
              onClick={() => setSelectedId("")}
            >
              Reset effort
            </button>
          </div>
          <div
            className="effort-reading"
            role="group"
            aria-label="Effort details"
          >
            <output aria-label="Selected effort">
              {formatDate(selected.date, { year: "numeric" })} · RPE{" "}
              {selected.rpe}/10 · {formatRecordedMiles(selected.miles)} ·{" "}
              {selected.hr == null
                ? "Average HR unavailable"
                : "Average HR " + selected.hr + " bpm"}
            </output>
            <div>{source(selected)}</div>
          </div>
          <div className="chart" aria-hidden="true">
            <ResponsiveContainer width="100%" height={280}>
              <ScatterChart
                margin={{ top: 15, right: 10, left: -20, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--line)"
                />
                <XAxis
                  type="number"
                  dataKey="day"
                  ticks={ratingDays}
                  minTickGap={20}
                  domain={["dataMin - 86400000", "dataMax + 86400000"]}
                  tickFormatter={(day: number) =>
                    formatDate(new Date(day).toISOString().slice(0, 10))
                  }
                />
                <YAxis
                  type="number"
                  dataKey="rpe"
                  domain={[1, 10]}
                  allowDecimals={false}
                />
                <Scatter
                  name="RPE"
                  data={rpeData}
                  fill="var(--accent)"
                  isAnimationActive={false}
                  onMouseEnter={(_, index) => setSelectedId(rpeData[index].id)}
                  onClick={(_, index) => setSelectedId(rpeData[index].id)}
                >
                  {rpeData.map((row) => (
                    <Cell
                      key={row.id}
                      stroke={row.id === selected.id ? "var(--ink)" : "none"}
                      strokeWidth={2}
                    />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>

          <details className="table-alternative">
            <summary>View as table</summary>
            <div
              className="analytics-scroll-table"
              role="region"
              aria-label="Effort records"
              tabIndex={0}
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Effort</th>
                    <th>Date</th>
                    <th>RPE</th>
                    <th>Distance</th>
                    <th>Average HR</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {rpeData.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">{row.number}</th>
                      <td>{formatDate(row.date, { year: "numeric" })}</td>
                      <td>{row.rpe}/10</td>
                      <td>{formatRecordedMiles(row.miles)}</td>
                      <td>{row.hr == null ? "Missing" : row.hr + " bpm"}</td>
                      <td>{source(row)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
