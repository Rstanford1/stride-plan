import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { TrainingPaces } from "./TrainingPaces";
import { validateTrainingPlan } from "../domain/training-plan";
import { activationCandidate } from "../domain/active-plan";
import { createInitialData } from "../domain/seed";
import fixture from "../domain/__fixtures__/training-plan/valid-workout.json";

it("uses supplied units and current session dates without assigning race or coach targets to zones", () => {
  const result = validateTrainingPlan(fixture);
  if (!result.ok) throw Error("Invalid fixture");
  const plan = result.plan;
  plan.paceReferences.push(
    {
      id: "second",
      label: "Track",
      kind: "zone",
      zone: "interval",
      coachText: [],
      pace: { kind: "pace", min: 299.75, max: 325, unit: "s/km" },
    },
    {
      id: "race",
      label: "Race target",
      kind: "race",
      raceDistance: { value: 5, unit: "km" },
      pace: { kind: "pace", min: 420, max: 420, unit: "s/mi" },
      coachText: [],
    },
    {
      id: "effort",
      label: "Coach note",
      kind: "coach",
      coachText: ["Stay comfortable."],
    },
  );
  const sources = plan.weeks.flatMap((w) => w.days.flatMap((d) => d.sessions));
  const main = sources.find((s) => s.id === "session-1")!;
  main.targets = [{ kind: "pace-reference", referenceId: "second" }];
  const extra = sources.find((s) => s.id === "session-double")!;
  extra.targets = [{ kind: "pace-reference", referenceId: "race" }];
  const data = activationCandidate(
    plan,
    createInitialData(),
    "fixture",
    "2026-11-16",
    "2026-11-16T12:00:00Z",
  );
  const run = data.sessions.find((s) => s.sourceSessionId === "session-1")!;
  run.scheduledDate = "2026-11-18";
  render(<TrainingPaces plan={plan} sessions={data.sessions} />);
  const list = screen.getAllByRole("term");
  expect(list.map((term) => term.textContent)).toEqual([
    "Easy",
    "Steady",
    "Threshold",
    "Interval",
    "Repetition",
  ]);
  const interval = within(list[3].parentElement!);
  expect(
    interval.getByRole("meter", { name: "interval Core scheduled runs" }),
  ).toHaveAttribute("value", "1");
  expect(
    interval.getByRole("meter", { name: "interval Flexible scheduled runs" }),
  ).toHaveAttribute("value", "0");
  expect(interval.getByText("Track")).toBeVisible();
  expect(interval.getByText("≈ 5:00–5:25/km")).toBeVisible();
  expect(interval.getByText(/299.75–325 s\/km/)).toBeVisible();
  expect(interval.getAllByText("Nov 18, 2026")).toHaveLength(2);
  expect(screen.getByText("7:00/mi")).toBeVisible();
  expect(screen.getByText(/5 km/)).toBeVisible();
  expect(screen.getByText("Stay comfortable.")).toBeVisible();
  expect(interval.queryByText("Race target")).toBeNull();
});
