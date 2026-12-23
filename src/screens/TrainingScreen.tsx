import { useState } from "react";
import { useAppData } from "../data/app-context";
import { currentPlanSessions } from "../domain/active-plan";
import {
  scheduleWeekCalendar,
  summarizeScheduleWeek,
} from "../domain/schedule-week";
import { useLocalDate } from "../utils/use-local-date";
import { PlanScreen } from "./PlanScreen";
import { WeeklyReviewScreen } from "./WeeklyReviewScreen";

export type TrainingView = "plan" | "review";

export function TrainingScreen({
  view,
  onViewChange,
  onReviewImported,
}: {
  view: TrainingView;
  onViewChange: (view: TrainingView) => void;
  onReviewImported?: (activityId: string) => void;
}) {
  const { data, activePlan } = useAppData();
  const today = useLocalDate();
  const [selectedWeek, setSelectedWeek] = useState(1);
  const planSessions = currentPlanSessions(
    data,
    activePlan?.activationId ?? null,
    activePlan?.effectiveDate ?? null,
  );
  const weeks = [
    ...new Set([
      ...planSessions.map((session) => session.week),
      ...(activePlan?.source.weeks.map((week) => week.number) ?? []),
    ]),
  ].sort((a, b) => a - b);
  const week = weeks.includes(selectedWeek) ? selectedWeek : (weeks[0] ?? 1);
  const sessions = planSessions.filter((session) => session.week === week);
  const sourceWeek = activePlan?.source.weeks.find(
    (item) => item.number === week,
  );
  const calendar = scheduleWeekCalendar(
    sessions,
    sourceWeek,
    activePlan?.source.calendar.weekStartsOn,
  );
  const weekSummary = calendar.bounds
    ? summarizeScheduleWeek(calendar.bounds, sessions, today)
    : null;
  const weekSelector = (
    <label className="header-select">
      Week
      <select
        value={week}
        disabled={weeks.length === 0}
        onChange={(event) => setSelectedWeek(Number(event.target.value))}
      >
        {(weeks.length ? weeks : [week]).map((number) => (
          <option key={number} value={number}>
            Week {number}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="training-content">
      <div className="training-nav screen">
        <div>
          <p className="eyebrow">Plan and progress</p>
          <h1>Training</h1>
        </div>
        <nav className="training-view-switcher" aria-label="Training views">
          <button
            className={view === "plan" ? "active" : ""}
            aria-current={view === "plan" ? "page" : undefined}
            onClick={() => onViewChange("plan")}
          >
            Plan
          </button>
          <button
            className={view === "review" ? "active" : ""}
            aria-current={view === "review" ? "page" : undefined}
            onClick={() => onViewChange("review")}
          >
            Weekly Review
          </button>
        </nav>
      </div>
      {view === "plan" ? (
        <PlanScreen
          week={week}
          onReviewImported={onReviewImported}
          maxWeek={weeks.at(-1) ?? 1}
          sessions={sessions}
          calendar={calendar}
          weekSummary={weekSummary}
          weekSelector={weekSelector}
        />
      ) : (
        <WeeklyReviewScreen
          week={week}
          planSessions={planSessions}
          sessions={sessions}
          sourceWeek={sourceWeek}
          weekSummary={weekSummary}
          weekSelector={weekSelector}
        />
      )}
    </div>
  );
}
