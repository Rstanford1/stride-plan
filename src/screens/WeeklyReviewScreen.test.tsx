import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { useAppData } from "../data/app-context";
import { summarizeScheduleWeek } from "../domain/schedule-week";
import { createInitialData } from "../domain/seed";
import { WeeklyReviewScreen } from "./WeeklyReviewScreen";

const state = vi.hoisted(
  () => ({}) as Pick<ReturnType<typeof useAppData>, "data">,
);
vi.mock("../data/app-context", () => ({ useAppData: () => state }));
afterEach(cleanup);

it("compares each completed-week long run with its own recorded distance", () => {
  const data = createInitialData();
  const base = data.sessions.find(
    (session) => session.week === 1 && session.kind === "long",
  )!;
  const sessions = [
    {
      ...base,
      id: "range",
      title: "Distance range",
      plannedDistanceMiles: null,
      plannedDistance: { kind: "range", unit: "mi", min: 8, max: 10 } as const,
    },
    { ...base, id: "zero", title: "Recorded zero" },
    { ...base, id: "missing", title: "Missing distance" },
    {
      ...base,
      id: "timed",
      title: "Timed run",
      plannedDistanceMiles: null,
      plannedDuration: { kind: "exact", value: 40, unit: "min" } as const,
    },
    {
      ...base,
      id: "both",
      title: "Combined prescription",
      plannedDistanceMiles: 5,
      plannedDuration: {
        kind: "range",
        min: 40,
        max: 45,
        unit: "min",
      } as const,
    },
  ];
  data.sessions = sessions;
  data.journals = [
    {
      id: "range-entry",
      sessionId: "range",
      date: base.scheduledDate,
      actualDistanceMiles: 9,
      updatedAt: "2026-11-08T12:00:00Z",
    },
    {
      id: "zero-entry",
      sessionId: "zero",
      date: base.scheduledDate,
      actualDistanceMiles: 0,
      updatedAt: "2026-11-08T12:00:00Z",
    },
  ];
  data.journals.push({
    id: "timed-entry",
    sessionId: "timed",
    date: base.scheduledDate,
    durationSeconds: 2400,
    updatedAt: "2026-11-08T12:00:00Z",
  });
  state.data = data;
  const weekSummary = summarizeScheduleWeek(
    { start: "2026-11-02", end: "2026-11-08" },
    sessions,
    new Date(2026, 10, 9, 12),
  );
  render(
    <WeeklyReviewScreen
      week={1}
      planSessions={sessions}
      sessions={sessions}
      weekSummary={weekSummary}
      weekSelector={null}
    />,
  );

  const summary = within(screen.getByRole("region", { name: "Week summary" }));
  expect(summary.getByText("9 mi (partial)")).toBeVisible();
  expect(summary.getByText("Missing long-run distance")).toBeVisible();
  expect(summary.getByText("9.00 mi")).toBeVisible();
  expect(summary.queryByText(/% mileage adherence/)).toBeNull();
  const results = within(screen.getByRole("table"));
  expect(
    results.getByRole("columnheader", { name: "Recorded distance" }),
  ).toBeVisible();
  expect(
    within(results.getByRole("row", { name: /Timed run/ })).getByRole("cell", {
      name: "40 min",
    }),
  ).toBeVisible();
  expect(
    within(
      results.getByRole("row", { name: /Combined prescription/ }),
    ).getByRole("cell", { name: "5 mi · 40–45 min" }),
  ).toBeVisible();
  const ranged = within(results.getByRole("row", { name: /Distance range/ }));
  expect(ranged.getByRole("cell", { name: "8–10 mi" })).toBeVisible();
  expect(ranged.getByRole("cell", { name: "9.00 mi" })).toBeVisible();
  expect(
    within(results.getByRole("row", { name: /Recorded zero/ })).getByRole(
      "cell",
      { name: "0.00 mi" },
    ),
  ).toBeVisible();
  expect(
    within(results.getByRole("row", { name: /Missing distance/ })).getByRole(
      "cell",
      { name: "No distance recorded" },
    ),
  ).toBeVisible();
});
