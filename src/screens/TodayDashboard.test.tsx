import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TodayDashboard, addDays, weekDates } from "./TodayDashboard";
import { createInitialData, createSeedSessions } from "../domain/seed";
import {
  applyConfirmation,
  type ConfirmationCommand,
  type LogicalActivityState,
} from "../domain/logical-activity";
const state = vi.hoisted(() => ({
  data: {
    sessions: [] as unknown[],
    journals: [],
    activities: [],
    fitSourceActivities: [] as ReturnType<
      typeof createInitialData
    >["fitSourceActivities"],
    shoes: [] as ReturnType<typeof createInitialData>["shoes"],
    logicalActivities: undefined as LogicalActivityState | undefined,
    settings: {},
  },
}));
vi.mock("../data/app-context", () => ({ useAppData: () => state }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 4, 12));
  state.data.logicalActivities = undefined;
  state.data.shoes = createInitialData().shoes;
  state.data.fitSourceActivities = [];
  state.data.sessions = createSeedSessions().filter(
    (s) => s.scheduledDate === "2026-11-04",
  );
});
describe("Today navigation", () => {
  it("browses weeks independently and resets both states", () => {
    render(<TodayDashboard openPlan={vi.fn()} openActivityReview={vi.fn()} />);
    const initial = screen.getByRole("heading", { level: 1 }).textContent;
    fireEvent.click(screen.getByRole("button", { name: "Next week" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      initial!,
    );
    expect(
      screen.getByRole("navigation", { name: "Week dates" }),
    ).toHaveTextContent("11");
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Today",
    );
    expect(
      screen.getByRole("button", { name: /November 4, 2026, today/ }),
    ).toHaveAttribute("aria-current", "date");
  });
  it("selects an empty day and preserves literal date", () => {
    state.data.sessions = [];
    render(<TodayDashboard openPlan={vi.fn()} openActivityReview={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /November 5, 2026/ }));
    expect(
      screen.getByRole("heading", { name: "No planned session" }),
    ).toBeInTheDocument();
  });
  it("expands multiple sessions independently in source order", () => {
    const first = createSeedSessions().find((s) => s.kind === "easy")!;
    state.data.sessions = [
      { ...first, id: "a", title: "First", scheduledDate: "2026-11-04" },
      { ...first, id: "b", title: "Second", scheduledDate: "2026-11-04" },
    ];
    render(<TodayDashboard openPlan={vi.fn()} openActivityReview={vi.fn()} />);
    expect(
      within(screen.getByRole("region", { name: "Daily plan" }))
        .getAllByRole("heading", { level: 2 })
        .map((x) => x.textContent),
    ).toEqual(["First", "Second"]);
    fireEvent.click(screen.getByRole("button", { name: "Expand First" }));
    expect(
      screen.getByRole("button", { name: "Collapse First" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(
      screen.getByRole("button", { name: "Expand Second" }),
    ).toHaveAttribute("aria-expanded", "false");
    expect(
      within(
        screen
          .getByRole("button", { name: "Collapse First" })
          .closest("section")!,
      ).getByText(/Original prescription/),
    ).toBeInTheDocument();
  });
  it("handles calendar boundaries", () => {
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-08", 1)).toBe("2026-03-09");
    expect(weekDates("2027-01-01")[0]).toBe("2026-12-28");
  });
});

describe("Today after confirmation", () => {
  const hour = 60 * 60 * 1000;

  function fixture() {
    const date = "2026-11-04";
    const time = new Date().toISOString();
    const easy = createSeedSessions().find(
      (session) => session.kind === "easy",
    )!;
    const main = {
      ...easy,
      id: "main",
      title: "Morning run",
      scheduledDate: date,
    };
    const remaining = {
      ...easy,
      id: "remaining",
      title: "Evening run",
      scheduledDate: date,
      status: "moved",
    };
    state.data.sessions = [
      main,
      { ...easy, id: "rest", kind: "rest", scheduledDate: date },
      remaining,
    ];
    const command: ConfirmationCommand = {
      commandId: "workout-save",
      activityId: "workout-result",
      eventId: "workout-confirmation",
      expectedRevision: null,
      assignedDate: date,
      plannedSessionId: main.id,
      sources: [
        {
          kind: "fit",
          sourceId: "fit-source:synthetic",
          activityId: "synthetic-run",
          sourceHash: "a".repeat(64),
          occurredAt: time,
          localDate: date,
          timezone: null,
        },
      ],
      recorded: {
        distanceMiles: 4.25,
        durationSeconds: 2400,
        averageHr: null,
        outcome: "completed",
        note: null,
        shoeAllocations: [],
      },
      duplicateDecisions: [],
    };
    const confirmed = applyConfirmation(
      { activities: [], commands: [] },
      command,
      time,
    );
    if (confirmed.status !== "confirmed")
      throw new Error("Synthetic workout was not confirmed.");
    return { command, time, confirmed: confirmed.state };
  }

  function showToday() {
    return render(
      <TodayDashboard openPlan={vi.fn()} openActivityReview={vi.fn()} />,
    );
  }

  it("opens the confirmed workout and changes emphasis after an hour, including after reopen", () => {
    state.data.logicalActivities = fixture().confirmed;
    const view = showToday();
    const day = screen.getByRole("heading", { level: 1 }).textContent;
    const titles = () =>
      screen
        .getAllByRole("heading", { level: 2 })
        .map((heading) => heading.textContent);
    const order = titles();
    const collapsedMorning = () =>
      screen.getByRole("button", { name: "Expand Morning run" });
    expect(
      screen.getByRole("button", { name: "Collapse Morning run" }),
    ).toHaveAttribute("aria-expanded", "true");
    act(() => vi.advanceTimersByTime(hour - 1));
    expect(
      screen.getByRole("button", { name: "Expand Evening run" }),
    ).toHaveAttribute("aria-expanded", "false");
    act(() => vi.advanceTimersByTime(1));
    expect(collapsedMorning()).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.getByRole("button", { name: "Collapse Evening run" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(titles()).toEqual(order);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(day!);
    view.unmount();
    showToday();
    expect(collapsedMorning()).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Collapse Evening run" }),
    ).toBeVisible();
  });

  it("preserves an explicit expansion choice through the deadline", () => {
    state.data.logicalActivities = fixture().confirmed;
    showToday();
    fireEvent.click(
      screen.getByRole("button", { name: "Collapse Morning run" }),
    );
    act(() => vi.advanceTimersByTime(hour));
    expect(
      screen.getByRole("button", { name: "Expand Morning run" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Expand Evening run" }),
    ).toBeVisible();
  });

  it("does not start the timer for a pending review", () => {
    const { command, time } = fixture();
    state.data.logicalActivities = {
      activities: [],
      commands: [],
      pending: [{ id: "pending-fit", command, createdAt: time }],
    };
    showToday();
    act(() => vi.advanceTimersByTime(hour));
    expect(
      screen.getByRole("button", { name: "Expand Morning run" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Expand Evening run" }),
    ).toBeVisible();
  });
});

describe("Today states", () => {
  it("shows confirmed FIT results on the original workout and opens the saved activity", () => {
    const date = "2026-11-03";
    const time = date + "T12:00:00Z";
    const session = {
      ...createSeedSessions().find((item) => item.kind === "easy")!,
      id: "fit-workout",
      title: "FIT workout",
      scheduledDate: date,
      plannedDistanceMiles: 5,
    };
    state.data.sessions = [session];
    const confirmation = applyConfirmation(
      { activities: [], commands: [] },
      {
        commandId: "save-fit",
        activityId: "confirmed-fit",
        eventId: "fit-confirmation",
        expectedRevision: null,
        assignedDate: date,
        plannedSessionId: session.id,
        sources: [
          {
            kind: "fit",
            sourceId: "fit-source:synthetic",
            activityId: "synthetic-recording",
            sourceHash: "a".repeat(64),
            occurredAt: time,
            localDate: date,
            timezone: null,
          },
        ],
        recorded: {
          distanceMiles: 4.25,
          durationSeconds: null,
          averageHr: null,
          outcome: "completed",
          note: null,
          shoeAllocations: [],
          fitReview: {
            rpe: 6,
            recordings: [{ activityId: "synthetic-recording", role: "work" }],
          },
        },
        duplicateDecisions: [],
      },
      time,
    );
    if (confirmation.status !== "confirmed")
      throw new Error("Synthetic FIT confirmation failed.");
    state.data.logicalActivities = confirmation.state;
    const openConfirmedActivity = vi.fn();
    const dashboard = () => (
      <TodayDashboard
        openPlan={vi.fn()}
        openActivityReview={vi.fn()}
        openConfirmedActivity={openConfirmedActivity}
      />
    );
    const { rerender } = render(dashboard());
    fireEvent.click(screen.getByRole("button", { name: /November 3, 2026/ }));

    const card = screen
      .getByRole("heading", { name: "FIT workout" })
      .closest("section")!;
    expect(within(card).getByText("5 mi planned")).toBeVisible();
    expect(
      within(card).getByText("Recorded: 4.25 mi · Duration unavailable"),
    ).toBeVisible();
    expect(
      within(card).queryByRole("button", { name: "Log this run" }),
    ).not.toBeInTheDocument();
    const link = within(card).getByRole("button", {
      name: "View activity for FIT workout",
    });
    link.focus();
    expect(link).toHaveFocus();
    fireEvent.click(link);
    expect(openConfirmedActivity).toHaveBeenCalledWith("confirmed-fit");
    expect(
      within(card).queryByRole("button", {
        name: "Full Analysis for FIT workout",
      }),
    ).not.toBeInTheDocument();
    state.data.fitSourceActivities = [
      {
        id: "synthetic-recording",
        sourceId: "fit-source:synthetic",
        sourceIndex: 0,
        occurredAt: time,
        sport: "running",
        distanceMeters: 6839.712,
        recordCount: 0,
        laps: [],
        samples: [],
      },
    ];
    rerender(dashboard());
    fireEvent.click(
      within(card).getByRole("button", {
        name: "Full Analysis for FIT workout",
      }),
    );
    expect(openConfirmedActivity).toHaveBeenCalledWith("confirmed-fit", true);
    expect(within(card).getByText("6/10")).toBeVisible();
    expect(
      within(card).getByText("Average heart rate").nextElementSibling,
    ).toHaveTextContent("Not recorded");
    fireEvent.click(
      within(card).getByRole("button", { name: "Collapse FIT workout" }),
    );
    expect(within(card).queryByText("6/10")).not.toBeInTheDocument();
    expect(within(card).getByText(/Recorded: 4.25 mi/)).toBeVisible();
    fireEvent.click(
      within(card).getByRole("button", { name: "Expand FIT workout" }),
    );

    const fit = confirmation.state.activities[0];
    const original = {
      id: "manual-journal",
      sessionId: session.id,
      date,
      actualDistanceMiles: 1.5,
      updatedAt: time,
    };
    state.data.logicalActivities = {
      ...confirmation.state,
      activities: [
        {
          ...fit,
          id: "confirmed-manual",
          versions: [
            {
              ...fit.versions[0],
              sources: [
                {
                  kind: "manual",
                  sourceId: original.id,
                  original,
                  occurredAt: null,
                  localDate: date,
                  timezone: null,
                },
              ],
              recorded: {
                ...fit.versions[0].recorded,
                distanceMiles: original.actualDistanceMiles,
                averageHr: 153,
                note: "Steady split.",
                manualEntry: { ...original, rpe: 4 },
                fitReview: undefined,
                shoeAllocations: [
                  { shoeId: "shoe-daily-trainer", distanceMiles: 1.5 },
                ],
              },
            },
          ],
        },
        fit,
      ],
    };
    rerender(dashboard());
    expect(within(card).getByText(/Recorded: 1.50 mi/)).toBeVisible();
    expect(within(card).getByText("153 bpm")).toBeVisible();
    expect(within(card).getByText("4/10")).toBeVisible();
    expect(within(card).getByText("Daily trainer · 1.50 mi")).toBeVisible();
    expect(within(card).getByText(/Steady split/)).toBeVisible();

    expect(within(card).getByText(/Recorded: 4.25 mi/)).toBeVisible();
    expect(
      within(card).getByRole("button", { name: "Update entry" }),
    ).toBeVisible();
    fireEvent.click(
      within(card).getByRole("button", {
        name: "View activity 1 for FIT workout",
      }),
    );
    expect(openConfirmedActivity).toHaveBeenLastCalledWith("confirmed-manual");
    fireEvent.click(
      within(card).getByRole("button", {
        name: "View activity 2 for FIT workout",
      }),
    );
    expect(openConfirmedActivity).toHaveBeenLastCalledWith("confirmed-fit");
  });

  it("shows only confirmed unassociated activities on their assigned date and preserves Rest", () => {
    const date = "2026-11-04";
    const time = `${date}T12:00:00Z`;
    const rest = createSeedSessions().find((item) => item.kind === "rest")!;
    state.data.sessions = [{ ...rest, scheduledDate: date }];
    const command: ConfirmationCommand = {
      commandId: "confirm-other-run",
      activityId: "other-run",
      eventId: "other-run-saved",
      expectedRevision: null,
      assignedDate: date,
      plannedSessionId: null,
      sources: [
        {
          kind: "fit",
          sourceId: "fit-source:synthetic",
          activityId: "recorded-extra-run",
          sourceHash: "a".repeat(64),
          occurredAt: time,
          localDate: date,
          timezone: null,
        },
      ],
      recorded: {
        distanceMiles: 2.5,
        durationSeconds: 1320,
        averageHr: null,
        outcome: "unplanned",
        note: null,
        shoeAllocations: [],
      },
      duplicateDecisions: [],
    };
    const result = applyConfirmation(
      { activities: [], commands: [] },
      command,
      time,
    );
    if (result.status !== "confirmed")
      throw new Error("Synthetic workout was not confirmed.");
    state.data.logicalActivities = {
      ...result.state,
      pending: [
        {
          id: "pending-extra-run",
          createdAt: time,
          command: {
            ...command,
            commandId: "pending",
            activityId: "pending-run",
            eventId: "pending-saved",
            recorded: { ...command.recorded, distanceMiles: 7 },
          },
        },
      ],
    };
    const openConfirmedActivity = vi.fn();
    render(
      <TodayDashboard
        openPlan={vi.fn()}
        openActivityReview={vi.fn()}
        openConfirmedActivity={openConfirmedActivity}
      />,
    );
    expect(screen.getByRole("heading", { name: "Rest day" })).toBeVisible();
    const other = screen.getByRole("region", { name: "Other activities" });
    expect(within(other).getAllByRole("listitem")).toHaveLength(1);
    expect(within(other).getByText("Recorded: 2.50 mi · 22:00")).toBeVisible();
    const week = screen.getByRole("region", { name: "Week progress" });
    expect(within(week).getByText("2.5 mi")).toBeVisible();

    fireEvent.click(
      within(other).getByRole("button", { name: "View other activity" }),
    );
    expect(openConfirmedActivity).toHaveBeenCalledWith("other-run");
    fireEvent.click(screen.getByRole("button", { name: /November 5, 2026/ }));
    expect(
      screen.queryByRole("region", { name: "Other activities" }),
    ).not.toBeInTheDocument();
  });

  it("shows rest without failure and distinguishes missing dates", () => {
    const rest = createSeedSessions().find((s) => s.kind === "rest")!;
    state.data.sessions = [{ ...rest, scheduledDate: "2026-11-04" }];
    render(<TodayDashboard openPlan={vi.fn()} openActivityReview={vi.fn()} />);
    expect(
      screen.getByRole("heading", { name: "Rest day" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/skipped|failed/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /November 5, 2026/ }));
    expect(
      screen.getByRole("heading", { name: "No planned session" }),
    ).toBeInTheDocument();
  });
  it("shows a past missing result without marking a future session missed", () => {
    const easy = createSeedSessions().find((s) => s.kind === "easy")!;
    state.data.sessions = [
      { ...easy, id: "past", scheduledDate: "2026-11-03" },
      { ...easy, id: "future", scheduledDate: "2026-11-05" },
    ];
    render(<TodayDashboard openPlan={vi.fn()} openActivityReview={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /November 3, 2026/ }));
    expect(
      screen.getByText("No result recorded for this day."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /November 5, 2026/ }));
    expect(
      screen.queryByText("No result recorded for this day."),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/skipped/i)).not.toBeInTheDocument();
  });
});

it("browses the previous week without changing the selected session", () => {
  render(<TodayDashboard openPlan={vi.fn()} openActivityReview={vi.fn()} />);
  const title = within(
    screen.getByRole("region", { name: "Daily plan" }),
  ).getByRole("heading", { level: 2 }).textContent;
  fireEvent.click(screen.getByRole("button", { name: "Previous week" }));
  expect(
    within(screen.getByRole("region", { name: "Daily plan" })).getByRole(
      "heading",
      { level: 2 },
    ),
  ).toHaveTextContent(title!);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Today");
  expect(
    screen.getByRole("button", { name: /October 28, 2026/ }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Today" }));
  expect(
    screen.getByRole("button", { name: /November 4, 2026, today/ }),
  ).toHaveAttribute("aria-current", "date");
});

it("preserves original instructions when a session was revised", () => {
  const easy = createSeedSessions().find((session) => session.kind === "easy")!;
  state.data.sessions = [
    {
      ...easy,
      scheduledDate: "2026-11-04",
      instructions: "Revised instructions",
      revisions: [
        {
          id: "revision-1",
          changedAt: "2026-11-04T12:00:00Z",
          field: "instructions",
          from: "Original coach instructions",
          to: "Revised instructions",
          reason: "Edit",
        },
      ],
    },
  ];
  render(<TodayDashboard openPlan={vi.fn()} openActivityReview={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /^Expand / }));
  expect(
    screen.getByText("Original instructions: Original coach instructions"),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Revised instructions: Revised instructions"),
  ).toBeInTheDocument();
});

it("uses local calendar dates across daylight-saving and year boundaries", () => {
  expect(addDays("2026-03-07", 1)).toBe("2026-03-08");
  expect(addDays("2026-03-08", -1)).toBe("2026-03-07");
  expect(addDays("2026-11-01", 1)).toBe("2026-11-02");
  expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
  expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
});
