import { useState } from "react";
import { useAppData } from "../data/app-context";
import { currentPlanSessions } from "../domain/active-plan";
import { PlanScreen } from "./PlanScreen";
import { WeeklyReviewScreen } from "./WeeklyReviewScreen";

export type TrainingView = "plan" | "review";

export function TrainingScreen({
  view,
  onViewChange,
}: {
  view: TrainingView;
  onViewChange: (view: TrainingView) => void;
}) {
  const { data, activePlan } = useAppData();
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
        <nav aria-label="Training views">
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
          maxWeek={weeks.at(-1) ?? 1}
          planSessions={planSessions}
          weekSelector={weekSelector}
        />
      ) : (
        <WeeklyReviewScreen
          week={week}
          planSessions={planSessions}
          weekSelector={weekSelector}
        />
      )}
    </div>
  );
}
