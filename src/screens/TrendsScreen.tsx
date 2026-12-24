import { dueCoreProgress } from "../domain/schedule-week";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Scatter,
  ScatterChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";
import { useAppData } from "../data/app-context";
import {
  calculateWeeklyReport,
  recordedMilesForSession,
} from "../domain/metrics";
import { WeeklyMileageDetails } from "./WeeklyMileageDetails";
import {
  formatDate,
  formatDuration,
  formatMiles,
  formatPlannedMiles,
  formatRecordedMiles,
} from "../utils/format";
import { logicalActivityCredits } from "../domain/logical-activity-accounting";
import { manualRunTypeLabels } from "../domain/run-entry";
import { currentPlanSessions } from "../domain/active-plan";
import { useLocalDate } from "../utils/use-local-date";
import { isoDate } from "./TodayDashboard";
import "./TrendsScreen.css";

function recordedTotal(miles: number | null, incomplete: boolean) {
  if (miles === null)
    return incomplete ? "Distance unknown" : "Not yet started";
  return formatMiles(miles) + (incomplete ? " (partial)" : "");
}

function weeklyActual(
  metrics: ReturnType<typeof calculateWeeklyReport> & { future: boolean },
) {
  const incomplete = metrics.contributions.some((entry) => entry.incomplete);
  const known = metrics.contributions.some((entry) => entry.miles !== null);
  const actual =
    !known && (metrics.future || incomplete) ? null : metrics.actualMiles;
  return {
    actual,
    incomplete,
    known,
    actualLabel: recordedTotal(actual, incomplete),
  };
}

function mileageComparison(
  actual: number | null,
  range: { min: number; max: number } | null,
  past: boolean,
) {
  if (actual === null || !range || range.max === 0) return "";
  const { min, max } = range;
  const exact = min === max;
  const prefix = exact
    ? " · " + Math.round((100 * actual) / max) + "% of core · "
    : " · ";
  const delta = actual - Math.min(max, Math.max(min, actual));
  if (Math.abs(delta) < 1e-9)
    return prefix + (exact ? "On plan" : "Within core range");
  const difference =
    Math.abs(delta) < 0.05 ? "<0.05 mi" : formatMiles(Math.abs(delta));
  if (delta > 0)
    return prefix + difference + (exact ? " above plan" : " above range");
  return (
    prefix +
    difference +
    (past
      ? exact
        ? " below plan"
        : " below range"
      : exact
        ? " remaining"
        : " to range minimum")
  );
}

export function TrendsScreen({
  openConfirmedActivity,
}: {
  openConfirmedActivity?: (id: string) => void;
}) {
  const { data, activePlan } = useAppData();
  const [view, setView] = useState<"overview" | "training">("overview");
  const today = isoDate(useLocalDate());
  const planSessions = useMemo(
    () =>
      currentPlanSessions(
        data,
        activePlan?.activationId ?? null,
        activePlan?.effectiveDate ?? null,
      ),
    [data, activePlan],
  );
  const upcomingSessions = planSessions
    .filter(
      ({ kind, scheduledDate, retiredAt }) =>
        kind !== "rest" && !retiredAt && scheduledDate > today,
    )
    .sort((left, right) =>
      left.scheduledDate.localeCompare(right.scheduledDate),
    )
    .slice(0, 3);
  const workoutExecution = planSessions
    .filter(
      ({ kind, scheduledDate }) => kind === "workout" && scheduledDate <= today,
    )
    .reduce(
      (counts, { status }) => {
        counts.scheduled += 1;
        if (
          status === "completed" ||
          status === "modified" ||
          status === "skipped"
        ) {
          counts[status] += 1;
        }
        return counts;
      },
      { scheduled: 0, completed: 0, modified: 0, skipped: 0 },
    );
  const weeklyMetrics = useMemo(() => {
    const sourceWeeks = activePlan?.source.weeks ?? [];
    const weeks = new Set([
      ...sourceWeeks.map(({ number }) => number),
      ...planSessions
        .filter(({ retiredAt }) => !retiredAt)
        .map(({ week }) => week),
    ]);
    return [...weeks]
      .sort((left, right) => left - right)
      .map((week) => {
        const recordedLongRuns = planSessions.flatMap((session) => {
          if (session.week !== week || session.kind !== "long") return [];
          const miles = recordedMilesForSession(
            session.id,
            data.activities,
            data.journals,
            data.logicalActivities,
          );
          return miles === null ? [] : [miles];
        });
        const calendar = sourceWeeks.find(({ number }) => number === week);
        const weekSessions = planSessions.filter(
          (session) => session.week === week,
        );
        const dates = weekSessions
          .map((session) => session.scheduledDate)
          .sort();
        return {
          due: dueCoreProgress(weekSessions, today),
          future: (calendar?.startDate ?? dates[0]) > today,
          end: calendar?.endDate ?? dates.at(-1),
          ...calculateWeeklyReport(
            week,
            planSessions,
            data.activities,
            data.journals,
            data.logicalActivities,
            calendar,
          ),
          recordedLongRun: recordedLongRuns.length
            ? Math.max(...recordedLongRuns)
            : null,
        };
      });
  }, [data, activePlan, planSessions, today]);
  const chartData = weeklyMetrics.map((metrics) => ({
    week: `W${metrics.week}`,
    contributions: metrics.contributions,
    state: metrics.future
      ? "Upcoming"
      : metrics.end && metrics.end < today
        ? "Past"
        : "In progress",
    flexible: formatPlannedMiles(
      metrics.flexiblePlannedMiles,
      metrics.flexiblePlannedRange,
    ),
    planned: metrics.corePlannedMiles,
    plannedRange: metrics.corePlannedRange,
    ...weeklyActual(metrics),
    recordedLongRun: metrics.recordedLongRun,
    due: metrics.due.coreTotal
      ? metrics.due.coreCompleted + " of " + metrics.due.coreTotal
      : "None due",
    completion:
      metrics.coreCompletionRate === null
        ? "Not applicable"
        : `${metrics.coreCompleted} of ${metrics.coreTotal}`,
  }));
  const peak = chartData.reduce(
    (max, row) => Math.max(max, row.plannedRange?.max ?? 0, row.actual ?? 0),
    1,
  );
  const height = (miles: number) => String((100 * miles) / peak) + "%";
  const [inspectedWeek, setInspectedWeek] = useState("");
  const defaultWeek =
    chartData.filter((_, index) => !weeklyMetrics[index].future).at(-1) ??
    chartData[0];
  const inspected =
    chartData.find((row) => row.week === inspectedWeek) ?? defaultWeek;
  const partialSummary = chartData.some((row) => row.incomplete);
  const summary = weeklyMetrics.reduce(
    (total, week) => ({
      miles: total.miles + week.actualMiles,
      dueTotal: total.dueTotal + week.due.coreTotal,
      dueCompleted: total.dueCompleted + week.due.coreCompleted,
      coreCompleted: total.coreCompleted + week.coreCompleted,
      coreTotal: total.coreTotal + week.coreTotal,
    }),
    { dueTotal: 0, dueCompleted: 0, miles: 0, coreCompleted: 0, coreTotal: 0 },
  );
  const confirmed = useMemo(
    () => logicalActivityCredits(data.logicalActivities),
    [data.logicalActivities],
  );
  const runTypeMix = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { recorded } of confirmed) {
      const type = recorded.manualEntry?.runType;
      const label = type ? manualRunTypeLabels[type] : "Unclassified";
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts].sort(([left], [right]) => left.localeCompare(right));
  }, [confirmed]);
  const recentActivities = useMemo(() => {
    const titles = new Map(data.sessions.map(({ id, title }) => [id, title]));
    return confirmed
      .slice()
      .sort((left, right) =>
        right.assignedDate.localeCompare(left.assignedDate),
      )
      .slice(0, 5)
      .map((activity) => ({
        ...activity,
        title: titles.get(activity.plannedSessionId ?? "") ?? "Recorded run",
      }));
  }, [confirmed, data.sessions]);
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
                id: logicalActivityId,
                date: assignedDate,
                rpe,
                hr: recorded.averageHr,
              },
            ];
      }),
      ...data.journals.flatMap((entry) =>
        entry.rpe == null || ownedJournalIds.has(entry.id)
          ? []
          : [
              {
                id: entry.id,
                date: entry.date,
                rpe: entry.rpe,
                hr: entry.averageHr,
              },
            ],
      ),
    ]
      .sort((left, right) => left.date.localeCompare(right.date))
      .map((point) => ({ ...point, day: Date.parse(point.date) }));
  }, [confirmed, data.journals]);
  return (
    <div className="screen">
      <header className="training-nav page-header">
        <div>
          <p className="eyebrow">Only useful signals</p>
          <h1>Analytics</h1>
        </div>
        <nav aria-label="Analytics views">
          <button
            className={view === "overview" ? "active" : ""}
            aria-current={view === "overview" ? "page" : undefined}
            onClick={() => setView("overview")}
          >
            Overview
          </button>
          <button
            className={view === "training" ? "active" : ""}
            aria-current={view === "training" ? "page" : undefined}
            onClick={() => setView("training")}
          >
            Training
          </button>
        </nav>
      </header>
      {view === "overview" && (
        <>
          <section
            className="analytics-summary"
            aria-labelledby="analytics-summary-title"
          >
            <h2 id="analytics-summary-title">Plan summary</h2>
            {weeklyMetrics.length === 0 ? (
              <p>No plan weeks are available.</p>
            ) : (
              <dl className="analytics-summary-metrics">
                <div>
                  <dt>Known recorded mileage</dt>
                  <dd>
                    {recordedTotal(
                      partialSummary && !chartData.some((row) => row.known)
                        ? null
                        : summary.miles,
                      partialSummary,
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Due core sessions completed through today</dt>
                  <dd>
                    {summary.dueTotal
                      ? summary.dueCompleted + " of " + summary.dueTotal
                      : "None due"}
                  </dd>
                </div>
                <div>
                  <dt>Core sessions completed across the plan</dt>
                  <dd>
                    {summary.coreTotal
                      ? `${summary.coreCompleted} of ${summary.coreTotal}`
                      : "Not applicable"}
                  </dd>
                </div>
                <div>
                  <dt>Plan weeks</dt>
                  <dd>{weeklyMetrics.length}</dd>
                </div>
              </dl>
            )}
          </section>
          <section aria-labelledby="analytics-run-days-title">
            <h2 id="analytics-run-days-title">Run days and long runs</h2>
            {weeklyMetrics.length === 0 ? (
              <p>No plan weeks are available.</p>
            ) : (
              <div
                className="analytics-scroll-table"
                role="region"
                aria-label="Weekly run details"
                tabIndex={0}
              >
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Week</th>
                      <th scope="col">Recorded run days</th>
                      <th scope="col">Longest recorded long run</th>
                    </tr>
                  </thead>
                  <tbody>
                    {weeklyMetrics.map(
                      ({ week, runDays, recordedLongRun, future }) => (
                        <tr key={week}>
                          <th scope="row">{week}</th>
                          <td>
                            {future && !runDays ? "Not yet started" : runDays}
                          </td>
                          <td>{formatRecordedMiles(recordedLongRun)}</td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section aria-labelledby="analytics-recent-title">
            <h2 id="analytics-recent-title">Recent activity</h2>
            {recentActivities.length === 0 ? (
              <p>No confirmed activities yet.</p>
            ) : (
              <div
                className="analytics-scroll-table"
                role="region"
                aria-label="Recent activity results"
                tabIndex={0}
              >
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Activity</th>
                      <th scope="col">Training date</th>
                      <th scope="col">Distance</th>
                      <th scope="col">Duration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentActivities.map(
                      ({
                        logicalActivityId,
                        title,
                        assignedDate,
                        recorded,
                      }) => (
                        <tr key={logicalActivityId}>
                          <th scope="row">
                            {openConfirmedActivity ? (
                              <button
                                type="button"
                                className="button secondary"
                                aria-label={
                                  title +
                                  " · " +
                                  assignedDate +
                                  " · View in History"
                                }
                                onClick={() =>
                                  openConfirmedActivity(logicalActivityId)
                                }
                              >
                                {title}
                              </button>
                            ) : (
                              title
                            )}
                          </th>
                          <td>
                            <time dateTime={assignedDate}>
                              {formatDate(assignedDate, { year: "numeric" })}
                            </time>
                          </td>
                          <td>{formatRecordedMiles(recorded.distanceMiles)}</td>
                          <td>
                            {recorded.durationSeconds == null
                              ? "Not recorded"
                              : formatDuration(recorded.durationSeconds)}
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section aria-labelledby="analytics-upcoming-title">
            <h2 id="analytics-upcoming-title">Upcoming context</h2>
            {upcomingSessions.length === 0 ? (
              <p>No future workouts are scheduled.</p>
            ) : (
              <ul>
                {upcomingSessions.map((session) => (
                  <li key={session.id}>
                    <time dateTime={session.scheduledDate}>
                      {formatDate(session.scheduledDate, { year: "numeric" })}
                    </time>{" "}
                    · {session.title}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <div className={view === "training" ? "trend-grid" : undefined}>
        <section className="panel chart-panel">
          <h2>
            {view === "overview"
              ? "Planned and actual mileage"
              : "Volume over time"}
          </h2>
          {inspected && (
            <div className="mileage-inspection">
              <label>
                Inspect week{" "}
                <select
                  value={inspected.week}
                  onChange={(event) =>
                    setInspectedWeek(event.currentTarget.value)
                  }
                >
                  {chartData.map((row) => (
                    <option key={row.week}>{row.week}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="button secondary"
                onClick={() => setInspectedWeek("")}
              >
                Reset week
              </button>
              <output aria-label="Weekly mileage">
                Core planned{" "}
                {formatPlannedMiles(inspected.planned, inspected.plannedRange)}{" "}
                · Actual {inspected.actualLabel} · {inspected.state} · Flexible{" "}
                {inspected.flexible}
                {!inspected.incomplete &&
                  mileageComparison(
                    inspected.actual,
                    inspected.plannedRange,
                    inspected.state === "Past",
                  )}
              </output>
            </div>
          )}
          {chartData.length > 0 && (
            <>
              <p className="mileage-key">
                <strong>Blue · Actual</strong> / Line · Core planned / Gray ·
                Upcoming plan (mi)
                {chartData.some(
                  (row) => row.planned === null && row.plannedRange,
                ) && " / Dashed limits · Core range"}
              </p>
              <div
                className="weekly-columns"
                role="group"
                aria-label="Weekly mileage chart"
              >
                {chartData.map((row) => {
                  const label = row.state === "Past" ? row.actual : row.planned;
                  return (
                    <button
                      type="button"
                      key={row.week}
                      aria-pressed={row === inspected}
                      aria-label={
                        row.week +
                        " " +
                        row.state +
                        ", core planned " +
                        formatPlannedMiles(row.planned, row.plannedRange) +
                        ", actual " +
                        row.actualLabel
                      }
                      onClick={() => setInspectedWeek(row.week)}
                    >
                      <span className="weekly-track">
                        {row.plannedRange && row.state !== "Past" && (
                          <span
                            className={
                              row.state === "Upcoming" ? "upcoming" : "current"
                            }
                            style={{ height: height(row.plannedRange.max) }}
                          />
                        )}
                        {row.actual !== null && (
                          <span
                            className="actual"
                            style={{ height: height(row.actual) }}
                          />
                        )}
                        {row.planned === null && row.plannedRange && (
                          <span
                            className="target-range"
                            style={{
                              bottom: height(row.plannedRange.min),
                              height: height(
                                row.plannedRange.max - row.plannedRange.min,
                              ),
                            }}
                          />
                        )}
                        {row.planned !== null && row.planned > 0 && (
                          <span
                            className="target"
                            style={{ bottom: height(row.planned) }}
                          />
                        )}
                      </span>
                      {row.week}
                      <span
                        className={row.state === "Past" ? "recorded-value" : ""}
                      >
                        {row.state === "Past" && row.incomplete
                          ? row.actualLabel
                          : label !== null
                            ? formatMiles(label)
                            : row.plannedRange
                              ? formatPlannedMiles(null, row.plannedRange)
                              : "—"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {inspected && (
            <WeeklyMileageDetails
              week={inspected.week}
              contributions={inspected.contributions}
              openConfirmedActivity={openConfirmedActivity}
            />
          )}
          <details className="table-alternative">
            <summary>View as table</summary>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Week</th>
                  <th>Core planned</th>
                  <th>Actual</th>
                  <th>Core completion</th>
                  <th>Due core completed through today</th>
                </tr>
              </thead>
              <tbody>
                {chartData.map((row) => (
                  <tr key={row.week}>
                    <td>{row.week}</td>
                    <td>{formatPlannedMiles(row.planned, row.plannedRange)}</td>
                    <td>{row.actualLabel}</td>
                    <td>{row.completion}</td>
                    <td>{row.due}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
        {view === "training" && (
          <section className="panel chart-panel">
            <h2>Recorded RPE</h2>
            {rpeData.length === 0 ? (
              <p>No effort ratings recorded.</p>
            ) : (
              <>
                <div className="chart" aria-hidden="true">
                  <ResponsiveContainer width="100%" height={280}>
                    <ScatterChart
                      margin={{ top: 15, right: 10, left: -20, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="#dfe2dc"
                      />
                      <XAxis
                        type="number"
                        dataKey="day"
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
                      />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
                <details className="table-alternative">
                  <summary>View as table</summary>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>RPE</th>
                        <th>Average HR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rpeData.map((row) => (
                        <tr key={row.id}>
                          <td>{formatDate(row.date, { year: "numeric" })}</td>
                          <td>{row.rpe}/10</td>
                          <td>{row.hr ?? "Missing"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </>
            )}
          </section>
        )}
        {view === "training" && (
          <section
            className="panel chart-panel"
            aria-labelledby="analytics-run-mix"
          >
            <h2 id="analytics-run-mix">Run-type mix</h2>
            {runTypeMix.length === 0 ? (
              <p>No confirmed activities yet.</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Recorded run type</th>
                    <th scope="col">Confirmed activities</th>
                  </tr>
                </thead>
                <tbody>
                  {runTypeMix.map(([label, count]) => (
                    <tr key={label}>
                      <th scope="row">{label}</th>
                      <td>{count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
        {view === "training" && (
          <section
            className="panel chart-panel"
            aria-labelledby="analytics-long-run"
          >
            <h2 id="analytics-long-run">Long-run progression</h2>
            {chartData.some(
              ({ recordedLongRun }) => recordedLongRun !== null,
            ) ? (
              <>
                <div className="chart" aria-hidden="true">
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={chartData}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="var(--line)"
                      />
                      <XAxis dataKey="week" />
                      <YAxis unit=" mi" />
                      <Bar
                        dataKey="recordedLongRun"
                        name="Longest recorded long run"
                        fill="var(--accent)"
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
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
                      {chartData.map(({ week, recordedLongRun }) => (
                        <tr key={week}>
                          <th scope="row">{week}</th>
                          <td>{formatRecordedMiles(recordedLongRun)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </>
            ) : (
              <p>No long-run distances recorded in this plan.</p>
            )}
          </section>
        )}
        {view === "training" && (
          <section
            className="panel chart-panel"
            aria-labelledby="analytics-workout-execution"
          >
            <h2 id="analytics-workout-execution">Workout execution</h2>
            {workoutExecution.scheduled === 0 ? (
              <p>No workouts scheduled through today.</p>
            ) : (
              <dl className="analytics-summary-metrics">
                <div>
                  <dt>Workouts scheduled through today</dt>
                  <dd>{workoutExecution.scheduled}</dd>
                </div>
                <div>
                  <dt>Completed</dt>
                  <dd>{workoutExecution.completed}</dd>
                </div>
                <div>
                  <dt>Modified</dt>
                  <dd>{workoutExecution.modified}</dd>
                </div>
                <div>
                  <dt>Skipped</dt>
                  <dd>{workoutExecution.skipped}</dd>
                </div>
                <div>
                  <dt>No recorded outcome</dt>
                  <dd>
                    {workoutExecution.scheduled -
                      workoutExecution.completed -
                      workoutExecution.modified -
                      workoutExecution.skipped}
                  </dd>
                </div>
              </dl>
            )}
          </section>
        )}
        {view === "training" && (
          <section
            className="panel chart-panel"
            aria-labelledby="analytics-training-paces"
          >
            <h2 id="analytics-training-paces">Training paces</h2>
            {activePlan && activePlan.source.paceReferences.length > 0 ? (
              <>
                <p>
                  Active plan references · Effective{" "}
                  {formatDate(activePlan.effectiveDate, { year: "numeric" })}
                </p>
                <dl>
                  {activePlan.source.paceReferences.map(
                    ({ id, label, pace, coachText }) => (
                      <div key={id}>
                        <dt>{label}</dt>
                        <dd>
                          {pace
                            ? (pace.min === pace.max
                                ? pace.min
                                : pace.min + "–" + pace.max) +
                              " " +
                              pace.unit
                            : "No pace range supplied"}
                          {coachText.map((text, index) => (
                            <p key={index}>{text}</p>
                          ))}
                        </dd>
                      </div>
                    ),
                  )}
                </dl>
              </>
            ) : (
              <p>No pace references supplied by the active plan.</p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
