import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createInitialData } from "../domain/seed";
import workoutPlan from "../domain/__fixtures__/training-plan/valid-workout.json";
import { TrendsScreen } from "./TrendsScreen";

afterEach(cleanup);

vi.mock("../data/app-context", () => ({ useAppData: () => app }));
vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: () => null,
}));

const app = {
  data: createInitialData(),
  activePlan: {
    activationId: "synthetic-activation",
    effectiveDate: "2026-11-16",
    source: {
      ...workoutPlan,
      paceReferences: [
        ...workoutPlan.paceReferences,
        {
          id: "synthetic-easy-reference",
          label: "Coach easy range",
          kind: "zone",
          zone: "easy",
          pace: { kind: "pace", min: 420, max: 450, unit: "s/mi" },
          coachText: ["Synthetic coach wording."],
        },
      ],
    },
  },
};

it("shows active-plan pace references with their supplied ranges and wording", () => {
  render(<TrendsScreen />);
  const views = screen.getByRole("navigation", { name: "Analytics views" });
  fireEvent.click(within(views).getByRole("button", { name: "Training" }));
  const paces = within(screen.getByRole("region", { name: "Training paces" }));
  expect(
    paces.getByText("Active plan references · Effective Nov 16, 2026"),
  ).toBeVisible();
  expect(paces.getByText("Coach easy range")).toBeVisible();
  expect(paces.getByText(/420–450 s\/mi/)).toBeVisible();
  expect(paces.getByText("Synthetic coach wording.")).toBeVisible();
  expect(paces.getByText("No pace range supplied")).toBeVisible();
});

it("keeps an empty Performance view separate from mileage", () => {
  render(<TrendsScreen />);
  fireEvent.click(screen.getByRole("button", { name: "Performance" }));
  expect(screen.getByText("No comparable easy runs yet.")).toBeVisible();
  expect(screen.queryByText("Volume over time")).toBeNull();
});
