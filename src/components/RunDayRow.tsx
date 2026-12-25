import { LongRunSessions, type LongRunSession } from "./LongRunSessions";
import type { LogicalActivityCredit } from "../domain/logical-activity-accounting";
import { useState } from "react";
import type { calculateWeeklyReport } from "../domain/metrics";
import { formatDate, formatRecordedMiles } from "../utils/format";

export function RunDayRow({
  report,
  confirmed,
  openConfirmedActivity,
}: {
  report: Pick<
    ReturnType<typeof calculateWeeklyReport>,
    "week" | "runDaySources"
  > & {
    longRuns: LongRunSession[];
    recordedLongRun: number | null;
    future: boolean;
  };
  confirmed: LogicalActivityCredit[];
  openConfirmedActivity?: (id: string) => void;
}) {
  const [panel, setPanel] = useState<"days" | "long">();
  const { week, runDaySources, recordedLongRun, future } = report;
  const count = runDaySources.size;
  const name =
    "Week " +
    week +
    " · " +
    count +
    (count === 1 ? " recorded run day" : " recorded run days");
  return (
    <>
      <tr>
        <th scope="row">{week}</th>
        <td>
          {count ? (
            <button
              className="text-button run-day-count"
              type="button"
              aria-label={name}
              aria-expanded={panel === "days"}
              onClick={() => setPanel(panel === "days" ? undefined : "days")}
            >
              {count}
            </button>
          ) : future ? (
            "Not yet started"
          ) : (
            0
          )}
        </td>
        <td>
          {report.longRuns.length ? (
            <button
              type="button"
              className="text-button run-day-count"
              aria-expanded={panel === "long"}
              aria-label={
                formatRecordedMiles(recordedLongRun) +
                " · Inspect long runs for week " +
                week
              }
              onClick={() => setPanel(panel === "long" ? undefined : "long")}
            >
              {formatRecordedMiles(recordedLongRun)}
            </button>
          ) : (
            "No long run scheduled"
          )}
        </td>
      </tr>
      {panel === "long" && report.longRuns.length > 0 && (
        <tr>
          <td colSpan={3}>
            <section
              className="run-day-details"
              aria-label={"Long runs for week " + week}
            >
              <LongRunSessions
                longRuns={report.longRuns}
                recordedLongRun={recordedLongRun}
                confirmed={confirmed}
                openConfirmedActivity={openConfirmedActivity}
              />
            </section>
          </td>
        </tr>
      )}
      {panel === "days" && count > 0 && (
        <tr>
          <td colSpan={3}>
            <section className="run-day-details" aria-label={name}>
              <p>
                Each date counts once. Journal-only entries can add mileage
                without adding a run day.
              </p>
              {[...runDaySources]
                .sort(([left], [right]) => left.localeCompare(right))
                .map(([date, records]) => (
                  <div key={date}>
                    <h3>
                      <time dateTime={date}>
                        {formatDate(date, { year: "numeric" })}
                      </time>
                    </h3>
                    <ul>
                      {records.map((source, index) => (
                        <li
                          key={(source.confirmed ? "run:" : "fit:") + source.id}
                        >
                          {source.title} · {formatRecordedMiles(source.miles)}{" "}
                          {source.confirmed ? (
                            openConfirmedActivity ? (
                              <button
                                type="button"
                                className="text-button"
                                aria-label={[
                                  "View in History",
                                  source.title,
                                  date,
                                  formatRecordedMiles(source.miles),
                                  "Record " + (index + 1),
                                ].join(" · ")}
                                onClick={() => openConfirmedActivity(source.id)}
                              >
                                View in History
                              </button>
                            ) : (
                              "· Confirmed"
                            )
                          ) : (
                            "· FIT recording"
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
            </section>
          </td>
        </tr>
      )}
    </>
  );
}
