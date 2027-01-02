import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { WorkoutTrend } from "./WorkoutTrend";

it("uses the confirmed training date across a year boundary and retains unassigned file dates", () => {
  const workout = {
    id: "file",
    fileName: "work.fit",
    sourceHash: "a".repeat(64),
    occurredAt: "2027-01-01T00:05:00Z",
    importedAt: "2027-01-01T01:00:00Z",
    isPrimary: true,
    role: "primary-workout" as const,
    distanceMiles: 1,
    laps: [
      {
        id: "1",
        role: "work" as const,
        durationSeconds: 420,
        distanceMiles: 1,
      },
    ],
  };
  const props = {
    activities: [workout, { ...workout, id: "legacy", fileName: "legacy.fit" }],
    credits: [{ fitActivityIds: ["file"], assignedDate: "2026-12-31" }],
  };
  const { rerender, unmount } = render(
    <WorkoutTrend
      {...props}
      range={{ start: "2026-12-31", end: "2026-12-31" }}
    />,
  );
  expect(screen.getByText(/^2026-12-31/)).toBeVisible();
  expect(screen.queryByText("legacy.fit")).toBeNull();
  rerender(
    <WorkoutTrend
      {...props}
      range={{ start: "2027-01-01", end: "2027-01-01" }}
    />,
  );
  expect(screen.getByText(/^2027-01-01/)).toBeVisible();
  expect(screen.queryByText("work.fit")).toBeNull();
  unmount();
});
