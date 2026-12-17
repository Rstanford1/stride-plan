import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AdvancedPlanReview } from "./AdvancedPlanReview";
import workout from "../domain/__fixtures__/training-plan/valid-workout.json";
import type { Plan11, PlanDiagnostic } from "../domain/training-plan-contract";

afterEach(cleanup);

describe("Advanced Plan Review", () => {
  it("opens a warning at the exact second workout without changing the draft", () => {
    const plan = structuredClone(workout) as Plan11;
    const original = JSON.stringify(plan);
    const warnings: PlanDiagnostic[] = [
      {
        severity: "warning",
        code: "synthetic-session",
        message: "Check the second run.",
        path: "/weeks/0/days/0/sessions/1/distance",
      },
      {
        severity: "warning",
        code: "synthetic-plan",
        message: "Check plan context.",
        path: "/manifest",
      },
    ];
    render(<AdvancedPlanReview plan={plan} diagnostics={warnings} />);
    expect(screen.getByText("Workout structure: complete")).toBeVisible();
    const jump = screen.getByRole("button", {
      name: "Inspect affected schedule entry",
    });
    fireEvent.click(jump);
    const heading = screen.getByRole("heading", {
      name: "Synthetic optional second run",
    });
    expect(heading).toHaveFocus();
    expect(screen.getByText("Optional 2 mile second run.")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Synthetic optional second run" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByText(/Check plan context/, { selector: "li" }),
    ).toBeVisible();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(JSON.stringify(plan)).toBe(original);
  });

  it("switches weeks and preserves a rest day's original wording", () => {
    const plan = structuredClone(workout) as Plan11;
    const rest = plan.weeks[0].days[1];
    plan.weeks.push({
      ...plan.weeks[0],
      id: "synthetic-later-week",
      number: 2,
      startDate: "2026-11-23",
      endDate: "2026-11-29",
      days: [
        {
          ...rest,
          id: "synthetic-later-rest",
          date: "2026-11-23",
          coachText: [
            "  Leave this day free.\nResume according to the schedule.  ",
          ],
        },
      ],
    });
    render(<AdvancedPlanReview plan={plan} diagnostics={[]} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Week" }), {
      target: { value: "1" },
    });
    const schedule = screen.getByRole("region", { name: "Draft schedule" });
    expect(
      within(schedule).getByRole("button", { name: "Rest for Nov 23" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(schedule).queryByRole("button", { name: "Synthetic workout" }),
    ).not.toBeInTheDocument();
    const wording = screen.getByText(/Leave this day free/);
    expect(wording.textContent).toBe(
      "  Leave this day free.\nResume according to the schedule.  ",
    );
  });
});
