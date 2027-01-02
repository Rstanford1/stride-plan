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

it("keeps a season draft available after a failed save and retries without changing the plan", () => {
  const write = vi
    .spyOn(window.localStorage, "setItem")
    .mockImplementationOnce(() => {
      throw Error("quota");
    });
  try {
    render(<TrendsScreen />);
    const picker = screen.getByRole("combobox", { name: "Season" });
    fireEvent.click(screen.getByRole("button", { name: "New season" }));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Base" },
    });
    const save = screen.getByRole("button", { name: "Save season" });
    fireEvent.click(save);
    expect(screen.getByRole("alert")).toHaveTextContent("could not be saved");
    expect(picker).toHaveValue("");
    expect(screen.getByLabelText("Name")).toHaveValue("Base");
    fireEvent.click(save);
    expect(picker).toHaveFocus();
    expect(picker).not.toHaveValue("");
    expect(
      write.mock.calls.every(([key]) => key === "stride-plan:seasons:v1"),
    ).toBe(true);
  } finally {
    write.mockRestore();
    window.localStorage.removeItem("stride-plan:seasons:v1");
  }
});

it("protects saved seasons when storage cannot be read and retries in place", () => {
  const key = "stride-plan:seasons:v1";
  const season = {
    id: "custom:a",
    name: "Base",
    start: "2026-01-01",
    end: "2026-02-01",
  };
  const saved = JSON.stringify({ selected: season.id, custom: [season] });
  localStorage.setItem(key, saved);
  const read = vi.spyOn(localStorage, "getItem").mockImplementation((name) => {
    if (name === key) throw Error("unavailable");
    return null;
  });
  try {
    render(<TrendsScreen />);
    expect(screen.getByRole("combobox", { name: "Season" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "New season" })).toBeNull();
    read.mockRestore();
    fireEvent.click(
      screen.getByRole("button", { name: "Retry loading seasons" }),
    );
    const picker = screen.getByRole("combobox", { name: "Season" });
    expect(picker).toHaveValue(season.id);
    expect(picker).toHaveFocus();
    expect(localStorage.getItem(key)).toBe(saved);
  } finally {
    read.mockRestore();
    localStorage.removeItem(key);
  }
});
