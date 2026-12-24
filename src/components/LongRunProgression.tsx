import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { formatDate, formatRecordedMiles } from "../utils/format";

interface LongRunWeek {
  week: string;
  recordedLongRun: number | null;
  longRuns: {
    id: string;
    title: string;
    scheduledDate: string;
    miles: number | null;
  }[];
}

export function LongRunProgression({
  weeks,
  confirmed,
  openConfirmedActivity,
}: {
  weeks: LongRunWeek[];
  confirmed: LogicalActivityCredit[];
  openConfirmedActivity?: (id: string) => void;
}) {
  const [selection, setSelection] = useState("");
  const latest = weeks.filter((row) => row.recordedLongRun !== null).at(-1);
  const inspected = weeks.find((row) => row.week === selection) ?? latest;

  function inspectWeek({ activeLabel }: { activeLabel?: string | number }) {
    if (typeof activeLabel === "string") setSelection(activeLabel);
  }

  return (
    <section className="panel chart-panel" aria-labelledby="analytics-long-run">
      <h2 id="analytics-long-run">Long-run progression</h2>
      {!latest || !inspected ? (
        <p>No long-run distances recorded in this plan.</p>
      ) : (
        <>
          <div className="mileage-inspection">
            <label>
              Inspect long-run week{" "}
              <select
                value={inspected.week}
                onChange={(event) => setSelection(event.currentTarget.value)}
              >
                {weeks.map(({ week }) => (
                  <option key={week}>{week}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="button secondary"
              onClick={() => setSelection("")}
            >
              Reset long run
            </button>
            <output aria-label="Selected long run">
              {inspected.week} · Longest recorded long run ·{" "}
              {formatRecordedMiles(inspected.recordedLongRun)}
            </output>
          </div>
          <div className="chart" aria-hidden="true">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart
                data={weeks}
                onMouseMove={inspectWeek}
                onClick={inspectWeek}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--line)"
                />
                <XAxis dataKey="week" />
                <YAxis unit=" mi" />
                <Tooltip content={() => null} cursor={false} />
                <Bar
                  dataKey="recordedLongRun"
                  name="Longest recorded long run"
                  fill="var(--accent)"
                  isAnimationActive={false}
                />
                <ReferenceLine
                  x={inspected.week}
                  stroke="var(--ink)"
                  strokeDasharray="4 3"
                  isFront
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="table-alternative">
            <summary>Long runs in {inspected.week}</summary>
            {!inspected.longRuns.length ? (
              <p>No long runs scheduled this week.</p>
            ) : (
              <ul className="long-run-sessions">
                {inspected.longRuns.map((run) => (
                  <li key={run.id}>
                    <strong>{run.title}</strong> · Scheduled{" "}
                    <time dateTime={run.scheduledDate}>
                      {formatDate(run.scheduledDate, { year: "numeric" })}
                    </time>{" "}
                    · {formatRecordedMiles(run.miles)}
                    {openConfirmedActivity &&
                      confirmed
                        .filter((credit) => credit.plannedSessionId === run.id)
                        .map((credit) => (
                          <button
                            key={credit.logicalActivityId}
                            type="button"
                            className="text-button"
                            onClick={() =>
                              openConfirmedActivity(credit.logicalActivityId)
                            }
                          >
                            View in History ·{" "}
                            {formatDate(credit.assignedDate, {
                              year: "numeric",
                            })}{" "}
                            ·{" "}
                            {formatRecordedMiles(credit.recorded.distanceMiles)}
                          </button>
                        ))}
                  </li>
                ))}
              </ul>
            )}
          </details>
          <details className="table-alternative">
            <summary>View as table</summary>
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Week</th>
                  <th scope="col">Longest recorded long run</th>
                </tr>
              </thead>
              <tbody>
                {weeks.map(({ week, recordedLongRun }) => (
                  <tr key={week}>
                    <th scope="row">
                      <button
                        type="button"
                        className="text-button"
                        aria-pressed={week === inspected.week}
                        onClick={() => setSelection(week)}
                      >
                        {week}
                      </button>
                    </th>
                    <td>{formatRecordedMiles(recordedLongRun)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
