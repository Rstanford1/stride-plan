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
import { comparableRuns } from "../domain/comparable-runs";
import { formatDuration, formatRecordedMiles, paceFrom } from "../utils/format";
type Inputs = Parameters<typeof comparableRuns>;
export function ComparableRuns({
  sessions,
  activities,
  journals,
  credits,
  open,
  range,
}: {
  sessions: Inputs[0];
  activities: Inputs[1];
  journals: Inputs[2];
  credits: Inputs[3];
  range?: Inputs[4];
  open?: (id: string) => void;
}) {
  const { runs, missing } = useMemo(
    () => comparableRuns(sessions, activities, journals, credits, range),
    [sessions, activities, journals, credits, range],
  );
  const [index, setIndex] = useState<number>();
  const selected = runs[index ?? -1] ?? runs.at(-1);
  return (
    <section className="panel chart-panel" aria-labelledby="efficiency-title">
      <h2 id="efficiency-title">Comparable-run efficiency</h2>
      <p>
        Average pace (min/mi) and average heart rate (bpm) for runs linked to
        active easy sessions. Each point represents one run. Terrain and weather
        can affect comparisons.
      </p>
      <p>
        {runs.length} eligible · {missing} missing usable distance, duration or
        heart rate
      </p>
      {new Set(runs.map((r) => r.pace + "/" + r.hr)).size < runs.length && (
        <p>
          Some points overlap. Use Inspect easy run or the table to review each
          run.
        </p>
      )}
      {!selected ? (
        <p>No comparable easy runs yet.</p>
      ) : (
        <>
          <div className="effort-inspection">
            <label>
              Inspect easy run
              <select
                value={runs.indexOf(selected)}
                onChange={(e) => setIndex(Number(e.target.value))}
              >
                {runs.map((r, i) => (
                  <option key={i} value={i}>
                    {i + 1} · {r.date} · {paceFrom(r.miles, r.seconds)} · {r.hr}{" "}
                    bpm
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="button secondary"
              onClick={() => setIndex(undefined)}
            >
              Reset selection
            </button>
          </div>
          <div className="effort-reading">
            <output aria-label="Selected easy run">
              {selected.date} · W{selected.week} · {selected.title} ·{" "}
              {formatRecordedMiles(selected.miles)} ·{" "}
              {formatDuration(Math.round(selected.seconds))} ·{" "}
              {paceFrom(selected.miles, selected.seconds)} · {selected.hr} bpm
            </output>
            {selected.confirmed && open ? (
              <button
                type="button"
                className="text-button"
                onClick={() => open(selected.id)}
              >
                View in History
              </button>
            ) : (
              <span>{selected.source}</span>
            )}
          </div>
          <div className="chart" aria-hidden="true">
            <ResponsiveContainer width="100%" height={300}>
              <ScatterChart
                margin={{ left: 6, right: 32, top: 15, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis
                  type="number"
                  dataKey="pace"
                  domain={["dataMin - 10", "dataMax + 10"]}
                  tickFormatter={(p: number) => formatDuration(Math.round(p))}
                  label={{
                    value: "Pace (min/mi)",
                    position: "insideBottom",
                    offset: -12,
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="hr"
                  domain={["dataMin - 5", "dataMax + 5"]}
                  allowDecimals={false}
                  label={{
                    value: "HR (bpm)",
                    angle: -90,
                    position: "insideLeft",
                  }}
                />
                <Scatter
                  data={runs}
                  fill="var(--accent)"
                  isAnimationActive={false}
                  onClick={(_, i) => setIndex(i)}
                  onMouseEnter={(_, i) => setIndex(i)}
                >
                  {runs.map((r, i) => (
                    <Cell
                      key={i}
                      stroke={r === selected ? "var(--ink)" : "none"}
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
              aria-label="Comparable easy runs"
              tabIndex={0}
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Run</th>
                    <th>Date</th>
                    <th>Distance</th>
                    <th>Duration</th>
                    <th>Pace</th>
                    <th>Average HR</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r, i) => (
                    <tr key={i}>
                      <td>
                        {i + 1} · {r.title}
                      </td>
                      <td>{r.date}</td>
                      <td>{formatRecordedMiles(r.miles)}</td>
                      <td>{formatDuration(Math.round(r.seconds))}</td>
                      <td>{paceFrom(r.miles, r.seconds)}</td>
                      <td>{r.hr} bpm</td>
                      <td>
                        {r.confirmed && open ? (
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => open(r.id)}
                          >
                            View in History
                          </button>
                        ) : (
                          r.source
                        )}
                      </td>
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
