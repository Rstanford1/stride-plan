import { RaceRecords } from "../components/RaceRecords";
import { RaceResults } from "../components/RaceResults";
import { useSeasons } from "../components/useSeasons";
import { includesDate } from "../domain/seasons";
import { WorkoutTrend } from "../components/WorkoutTrend";
import { ComparableRuns } from "../components/ComparableRuns";
import { TrainingPaces } from "../components/TrainingPaces";
import { RunDayRow } from "../components/RunDayRow";
import { OverviewLayout } from "../components/OverviewLayout";
import { CoreCompletion, PlanSummary } from "../components/PlanSummary";
import { dueCoreProgress } from "../domain/schedule-week";
import { useMemo, useState } from "react";
import { LongRunProgression } from "../components/LongRunProgression";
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
import { RunTypeMix } from "../components/RunTypeMix";
import { currentPlanSessions } from "../domain/active-plan";
import { useLocalDate } from "../utils/use-local-date";
import { isoDate } from "./TodayDashboard";
import { RecordedEffort } from "../components/RecordedEffort";
import { WorkoutExecution } from "../components/WorkoutExecution";
import "./TrendsScreen.css";

function recordedTotal(miles: number | null, incomplete: boolean) {
  if (miles === null)
    return incomplete ? "Distance unknown" : "Not yet started";
  return formatMiles(miles) + (incomplete ? " (partial)" : "");
}

function weeklyActual(
  metrics: ReturnType<typeof calculateWeeklyReport> & { future: boolean },
) {
  const { hasMissingDistance: incomplete, hasRecordedDistance: known } =
    metrics;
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
  const [view, setView] = useState<"overview" | "training" | "performance">(
    "overview",
  );
  const today = isoDate(useLocalDate());
  const { season, controls } = useSeasons(data, today, activePlan);
  const allSessions = useMemo(
    () =>
      currentPlanSessions(
        data,
        activePlan?.activationId ?? null,
        activePlan?.effectiveDate ?? null,
      ),
    [data, activePlan],
  );
  const planSessions = useMemo(
    () => allSessions.filter((s) => includesDate(season, s.scheduledDate)),
    [allSessions, season],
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
  const weeklyMetrics = useMemo(() => {
    const sourceWeeks = (activePlan?.source.weeks ?? []).filter(
      (w) =>
        !season || (w.startDate <= season.end && w.endDate >= season.start),
    );
    const weeks = new Set([
      ...sourceWeeks.map(({ number }) => number),
      ...planSessions
        .filter(({ retiredAt }) => !retiredAt)
        .map(({ week }) => week),
    ]);
    return [...weeks]
      .sort((left, right) => left - right)
      .map((week) => {
        const original = sourceWeeks.find(({ number }) => number === week);
        const calendar =
          original && season
            ? {
                startDate:
                  original.startDate < season.start
                    ? season.start
                    : original.startDate,
                endDate:
                  original.endDate > season.end ? season.end : original.endDate,
              }
            : original;
        const weekSessions = planSessions.filter(
          (session) => session.week === week,
        );
        const longRuns = weekSessions
          .filter(({ kind }) => kind === "long")
          .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
          .map(({ id, title, scheduledDate }) => ({
            id,
            title,
            scheduledDate,
            miles: recordedMilesForSession(
              id,
              data.activities,
              data.journals,
              data.logicalActivities,
              season,
            ),
          }));
        const recordedLongRuns = longRuns.flatMap(({ miles }) =>
          miles === null ? [] : [miles],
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
            season,
          ),
          longRuns,
          recordedLongRun: recordedLongRuns.length
            ? Math.max(...recordedLongRuns)
            : null,
        };
      });
  }, [data, activePlan, planSessions, today, season]);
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
    longRuns: metrics.longRuns,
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
  const allCredits = useMemo(
    () => logicalActivityCredits(data.logicalActivities),
    [data.logicalActivities],
  );
  const confirmed = useMemo(
    () => allCredits.filter((c) => includesDate(season, c.assignedDate)),
    [allCredits, season],
  );
  // A confirmed run may fall outside the active plan or link to a session
  // scheduled beyond the selected range. Include its assigned date once.
  const weeklyIds = new Set(
    weeklyMetrics.flatMap((w) =>
      w.contributions.flatMap((row) => row.sources.map((c) => c.id)),
    ),
  );
  const additional = confirmed.filter(
    (c) => !weeklyIds.has(c.logicalActivityId),
  );
  const partialSummary =
    chartData.some((row) => row.incomplete) ||
    additional.some((c) => c.recorded.distanceMiles == null);
  const knownSummary =
    chartData.some((row) => row.known) ||
    additional.some((c) => c.recorded.distanceMiles != null);
  const totalMiles =
    weeklyMetrics.reduce((sum, w) => sum + w.actualMiles, 0) +
    additional.reduce((sum, c) => sum + (c.recorded.distanceMiles ?? 0), 0);
  const effortJournals = useMemo(() => {
    const owned = new Set(allCredits.flatMap((c) => c.manualSourceIds));
    return data.journals.filter(
      (j) => !owned.has(j.id) && includesDate(season, j.date),
    );
  }, [allCredits, season, data.journals]);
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
  const summaryLabel = season ? "Season summary" : "Plan summary";
  const header = (
    <>
      <header className="training-nav page-header">
        <div>
          <p className="eyebrow">Only useful signals</p>
          <h1>Analytics</h1>
        </div>
        <nav className="view-switcher" aria-label="Analytics views">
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
          <button
            className={view === "performance" ? "active" : ""}
            aria-current={view === "performance" ? "page" : undefined}
            onClick={() => setView("performance")}
          >
            Performance
          </button>
        </nav>
      </header>
      {controls}
    </>
  );
  if (view === "performance")
    return (
      <div className="screen">
        {header}
        <ComparableRuns
          sessions={allSessions}
          range={season}
          activities={data.activities}
          journals={data.journals}
          credits={allCredits}
          open={openConfirmedActivity}
        />
        <section className="panel" aria-labelledby="race-results-heading">
          <h2 id="race-results-heading">Race results</h2>
          <RaceRecords
            today={today}
            range={season}
            credits={allCredits}
            open={openConfirmedActivity}
          />
          <RaceResults credits={confirmed} open={openConfirmedActivity} />
        </section>
        <WorkoutTrend
          open={openConfirmedActivity}
          activities={data.activities}
          credits={allCredits}
          range={season}
        />
      </div>
    );
  const mileagePanel = (
    <section className="panel chart-panel">
      <h2>
        {view === "overview"
          ? "Planned and actual mileage"
          : "Volume over time"}
      </h2>
      {!inspected && <p>No plan weeks are available for this period.</p>}
      {inspected && (
        <div className="mileage-inspection">
          <label>
            Inspect week{" "}
            <select
              value={inspected.week}
              onChange={(event) => setInspectedWeek(event.currentTarget.value)}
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
            {formatPlannedMiles(inspected.planned, inspected.plannedRange)} ·
            Actual {inspected.actualLabel} · {inspected.state} · Flexible{" "}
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
  );
  return (
    <div className="screen">
      {header}
      {view === "overview" ? (
        <OverviewLayout
          summaryLabel={summaryLabel}
          modules={{
            summary: (
              <section
                className="analytics-summary"
                aria-labelledby="analytics-summary-title"
              >
                <h2 id="analytics-summary-title">{summaryLabel}</h2>
                {weeklyMetrics.length === 0 && !additional.length ? (
                  <p>No plan weeks are available for this period.</p>
                ) : (
                  <PlanSummary
                    mileage={recordedTotal(
                      partialSummary && !knownSummary ? null : totalMiles,
                      partialSummary,
                    )}
                    weeks={weeklyMetrics.length}
                  />
                )}
                {additional.length > 0 && (
                  <details className="table-alternative">
                    <summary>
                      Confirmed runs outside displayed weeks (
                      {additional.length})
                    </summary>
                    <ul className="analytics-sessions">
                      {additional.map((c) => (
                        <li key={c.logicalActivityId}>
                          {c.assignedDate} &middot;{" "}
                          {formatRecordedMiles(c.recorded.distanceMiles)}{" "}
                          {openConfirmedActivity && (
                            <button
                              className="text-button"
                              type="button"
                              onClick={() =>
                                openConfirmedActivity(c.logicalActivityId)
                              }
                            >
                              View in History
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </section>
            ),
            core: (
              <section aria-labelledby="core-title">
                <h2 id="core-title">Core sessions</h2>
                <CoreCompletion
                  filtered={!!season}
                  sessions={planSessions}
                  today={today}
                  confirmed={confirmed}
                  openConfirmedActivity={openConfirmedActivity}
                />
              </section>
            ),
            days: (
              <section aria-labelledby="analytics-run-days-title">
                <h2 id="analytics-run-days-title">Run days and long runs</h2>
                {weeklyMetrics.length === 0 ? (
                  <p>No plan weeks are available for this period.</p>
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
                        {weeklyMetrics.map((report) => (
                          <RunDayRow
                            key={report.week}
                            report={report}
                            confirmed={confirmed}
                            openConfirmedActivity={openConfirmedActivity}
                          />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ),
            recent: (
              <section aria-labelledby="analytics-recent-title">
                <h2 id="analytics-recent-title">Recent activity</h2>
                {recentActivities.length === 0 ? (
                  <p>No confirmed activities in this period.</p>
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
                                  {formatDate(assignedDate, {
                                    year: "numeric",
                                  })}
                                </time>
                              </td>
                              <td>
                                {formatRecordedMiles(recorded.distanceMiles)}
                              </td>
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
            ),
            upcoming: (
              <section aria-labelledby="analytics-upcoming-title">
                <h2 id="analytics-upcoming-title">Upcoming context</h2>
                {upcomingSessions.length === 0 ? (
                  <p>No upcoming workouts in this period.</p>
                ) : (
                  <ul>
                    {upcomingSessions.map((session) => (
                      <li key={session.id}>
                        <time dateTime={session.scheduledDate}>
                          {formatDate(session.scheduledDate, {
                            year: "numeric",
                          })}
                        </time>{" "}
                        · {session.title}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ),
            mileage: mileagePanel,
          }}
        />
      ) : (
        <div className="trend-grid">
          {mileagePanel}

          <RecordedEffort
            confirmed={confirmed}
            journals={effortJournals}
            openConfirmedActivity={openConfirmedActivity}
          />

          <RunTypeMix
            confirmed={confirmed}
            openConfirmedActivity={openConfirmedActivity}
          />

          <LongRunProgression
            weeks={chartData}
            confirmed={confirmed}
            openConfirmedActivity={openConfirmedActivity}
          />

          <WorkoutExecution
            sessions={planSessions}
            today={today}
            confirmed={confirmed}
            openConfirmedActivity={openConfirmedActivity}
          />

          <TrainingPaces
            plan={activePlan?.source}
            effectiveDate={activePlan?.effectiveDate}
            sessions={planSessions}
          />
        </div>
      )}
    </div>
  );
}
