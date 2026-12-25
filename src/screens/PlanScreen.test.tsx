import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { useAppData } from "../data/app-context";
import { activationCandidate } from "../domain/active-plan";
import { projectActivePlan } from "../domain/active-plan-projection";
import { createInitialData } from "../domain/seed";
import { validateTrainingPlan } from "../domain/training-plan";
import fixture from "../domain/__fixtures__/training-plan/valid-1.2-40.json";
import partialWeek from "../domain/__fixtures__/training-plan/valid-independent.json";
import { TrainingScreen } from "./TrainingScreen";
import { reviseSession } from "../domain/rules";

const state = vi.hoisted(
  () =>
    ({}) as Pick<
      ReturnType<typeof useAppData>,
      "data" | "activePlan" | "activeProjection" | "moveSession"
    >,
);
vi.mock("../data/app-context", () => ({ useAppData: () => state }));
vi.mock("../components/PlanActivationPanel", () => ({
  PlanActivationPanel: () => null,
}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("shows all source days and linked sessions, with scheduled and original prescriptions", () => {
  const input = {
    ...fixture,
    weeks: fixture.weeks.map((week) => ({
      ...week,
      days: week.days.map((day) =>
        day.id === "day-7"
          ? {
              ...day,
              kind: "unspecified",
              coachText: ["Synthetic unspecified day."],
              sessions: [],
            }
          : day,
      ),
    })),
    interpretationEvidence: fixture.interpretationEvidence.filter(
      ({ path }) => !path.startsWith("/weeks/0/days/6/sessions/"),
    ),
  };
  const validation = validateTrainingPlan(input);
  if (!validation.ok) throw new Error(JSON.stringify(validation.diagnostics));
  const source = validation.plan;
  const effectiveDate = "2026-11-16";
  const activationId = "training-test";
  state.activePlan = { source, effectiveDate, activationId };
  state.data = activationCandidate(
    source,
    createInitialData(),
    activationId,
    effectiveDate,
    "2026-11-16T12:00:00Z",
  );
  const main = state.data.sessions.find(
    (session) => session.sourceSessionId === "session-2",
  )!;
  main.plannedDuration = { kind: "exact", value: 25, unit: "min" };
  const easy = state.data.sessions.find(
    (session) => session.sourceSessionId === "session-3",
  )!;
  easy.scheduledDate = "2026-11-20";
  state.data.journals.push({
    id: "synthetic-journal",
    sessionId: main.id,
    date: main.scheduledDate,
    actualDistanceMiles: 0,
    updatedAt: "2026-11-17T12:00:00Z",
  });
  state.activeProjection = projectActivePlan(
    state.data,
    source,
    effectiveDate,
    activationId,
  );
  state.moveSession = vi.fn();
  render(<TrainingScreen view="plan" onViewChange={vi.fn()} />);

  const table = within(screen.getByRole("table", { name: "Week 1 schedule" }));
  const groups = table.getAllByRole("rowgroup").slice(1);
  expect(groups).toHaveLength(7);
  expect(within(groups[1]).getAllByRole("row")).toHaveLength(2);
  expect(within(groups[1]).getByText("Linked double")).toBeInTheDocument();
  expect(
    within(groups[2]).getByText("No scheduled session"),
  ).toBeInTheDocument();
  expect(within(groups[4]).getByText("Source day: Rest")).toBeInTheDocument();
  expect(within(groups[4]).getByText("Originally Nov 18")).toBeInTheDocument();
  expect(within(groups[6]).getByText("Unspecified")).toBeInTheDocument();
  expect(
    within(groups[6]).getByText("Synthetic unspecified day."),
  ).toBeInTheDocument();
  const row = within(
    table.getByRole("row", { name: /Synthetic threshold session/ }),
  );
  expect(row.getByText("25 min")).toBeInTheDocument();
  expect(row.getByText("Original 30 min")).toBeInTheDocument();
  expect(row.getByText("0.00 mi")).toBeInTheDocument();
  expect(
    within(
      table.getByRole("row", { name: /Synthetic optional double/ }),
    ).getByText("—"),
  ).toBeInTheDocument();
});

it("retains a legacy session moved outside its assigned week and handles an empty plan", () => {
  state.data = createInitialData();
  state.activePlan = null;
  const original = state.data.sessions[0];
  state.data.sessions[0] = reviseSession(
    original,
    { scheduledDate: "2026-11-14" },
    "Synthetic move",
  );
  state.activeProjection = projectActivePlan(state.data, null);
  const { rerender } = render(
    <TrainingScreen view="plan" onViewChange={vi.fn()} />,
  );
  const table = within(screen.getByRole("table", { name: "Week 1 schedule" }));
  const moved = within(table.getByRole("row", { name: /Recovery run/ }));
  expect(moved.getByText("Originally Nov 2")).toBeInTheDocument();
  expect(moved.getByText("Outside this week")).toBeInTheDocument();
  expect(moved.getByText("Moved")).toBeInTheDocument();
  expect(state.data.sessions[0]).toMatchObject({
    id: original.id,
    week: original.week,
    originalDate: original.originalDate,
  });
  expect(table.getByText("No scheduled session")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "Week" }), {
    target: { value: "2" },
  });
  expect(
    screen.getByRole("table", { name: "Week 2 schedule" }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("table", { name: "Week 2 schedule" }),
  ).not.toHaveTextContent("Originally Nov 2");
  state.data = { ...state.data, sessions: [] };
  rerender(<TrainingScreen view="plan" onViewChange={vi.fn()} />);
  expect(screen.getByRole("combobox", { name: "Week" })).toBeDisabled();
  expect(
    screen.getByText("No scheduled sessions for this week."),
  ).toBeInTheDocument();
});

it("keeps padding dates distinct from the dates of a partial coach week", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const validation = validateTrainingPlan(partialWeek);
  if (!validation.ok) throw new Error(JSON.stringify(validation.diagnostics));
  const source = validation.plan;
  const effectiveDate = "2026-11-16";
  const activationId = "partial-week-test";
  state.activePlan = { source, effectiveDate, activationId };
  state.data = activationCandidate(
    source,
    createInitialData(),
    activationId,
    effectiveDate,
    "2026-11-16T12:00:00Z",
  );
  state.activeProjection = projectActivePlan(
    state.data,
    source,
    effectiveDate,
    activationId,
  );
  state.moveSession = vi.fn();

  vi.setSystemTime(new Date(2026, 10, 15, 12));
  render(<TrainingScreen view="plan" onViewChange={vi.fn()} />);
  expect(screen.getByText("Upcoming week")).toBeInTheDocument();
  expect(screen.queryByText(/core complete/)).not.toBeInTheDocument();
  const table = within(screen.getByRole("table", { name: "Week 1 schedule" }));
  expect(table.getAllByText("Outside plan dates")).toHaveLength(5);
  expect(
    table.getByRole("row", { name: /Tue, Nov 17.*Rest/ }),
  ).toBeInTheDocument();

  vi.setSystemTime(new Date(2026, 10, 16, 12));
  fireEvent.focus(window);
  expect(screen.getByText("Current week")).toBeInTheDocument();
  expect(
    screen.getByText(/0 of 1 core complete through today/),
  ).toBeInTheDocument();

  vi.setSystemTime(new Date(2026, 10, 18, 12));
  fireEvent.focus(window);
  expect(screen.getByText("Completed week")).toBeInTheDocument();
});

it("keeps target-only instructions attached to a moved session without coach wording", () => {
  const validation = validateTrainingPlan(structuredClone(fixture));
  if (!validation.ok) throw Error("Invalid source fixture");
  const source = validation.plan;
  const session = source.weeks[0].days
    .flatMap((day) => day.sessions)
    .find((item) => item.id === "session-3")!;
  session.coachText = [];
  session.targets = [{ kind: "pace", min: 435, max: 435, unit: "s/mi" }];
  const activationId = "target-only",
    effectiveDate = "2026-11-16";
  state.activePlan = { source, activationId, effectiveDate };
  state.data = activationCandidate(
    source,
    createInitialData(),
    activationId,
    effectiveDate,
    "2026-11-16T12:00:00Z",
  );
  const moved = state.data.sessions.find(
    (item) => item.sourceSessionId === session.id,
  )!;
  moved.scheduledDate = "2026-11-20";
  moved.guidance = "";
  moved.instructions = "";
  state.activeProjection = projectActivePlan(
    state.data,
    source,
    effectiveDate,
    activationId,
  );
  render(<TrainingScreen view="plan" onViewChange={vi.fn()} />);
  const row = within(screen.getByText("Originally Nov 18").closest("tr")!);
  fireEvent.click(row.getByText("Instructions"));
  expect(
    row.getByText("Session target: 7:15/mi (435 s/mi)"),
  ).toBeInTheDocument();
  expect(screen.getAllByText(/Session target: 7:15/)).toHaveLength(1);
});
