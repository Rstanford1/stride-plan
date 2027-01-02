import { checkAccessibility } from "./accessibility";
import { expect, test } from "@playwright/test";
import { applyConfirmation } from "../src/domain/logical-activity";
import { createInitialData } from "../src/domain/seed";

test("Analytics separates known mileage from core completion and omits unscheduled weeks", async ({
  page,
}) => {
  const data = createInitialData();
  const rest = data.sessions.find(({ kind }) => kind === "rest")!;
  data.sessions = [{ ...rest, week: 3 }];
  data.activities = [];
  data.journals = [];
  await page.addInitScript((snapshot) => {
    localStorage.setItem("stride-plan:data:v1", snapshot);
  }, JSON.stringify(data));
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();

  await expect(page.getByLabel("Inspect week")).toHaveValue("W3");
  const summary = page.getByRole("region", { name: "Plan summary" });
  await expect(summary.getByText("Known recorded mileage")).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Core sessions", exact: true })
      .getByText("Not applicable"),
  ).toBeVisible();

  const mileage = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Planned and actual mileage" }),
  });
  await mileage.getByText("View as table").press("Enter");
  await expect(mileage.getByRole("row")).toHaveCount(2);
  await expect(mileage.getByRole("row", { name: /^W3/ })).toContainText(
    "Not applicable",
  );
  const views = page.getByRole("navigation", { name: "Analytics views" });
  const training = views.getByRole("button", { name: "Training", exact: true });
  await training.press("Enter");
  await expect(training).toBeFocused();
  await expect(training).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { name: "Volume over time" }),
  ).toBeVisible();
  await expect(page.getByText("No effort ratings recorded.")).toBeVisible();
  await expect(
    page.getByText("No pace references supplied by the active plan."),
  ).toBeVisible();
  await expect(
    page.getByText("No long-run distances recorded in this plan."),
  ).toBeVisible();
  await expect(summary).toHaveCount(0);

  const overview = views.getByRole("button", { name: "Overview", exact: true });
  await overview.press("Enter");
  await expect(overview).toHaveAttribute("aria-current", "page");
  await expect(summary).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recorded RPE" })).toHaveCount(
    0,
  );
});

test("Upcoming context uses scheduled dates and excludes past sessions and rest days", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12));
  const data = createInitialData();
  const run = data.sessions.find(({ kind }) => kind === "easy")!;
  const rest = data.sessions.find(({ kind }) => kind === "rest")!;
  data.sessions = [
    {
      ...run,
      id: "later",
      week: 2,
      title: "Later run",
      originalDate: "2026-11-07",
      scheduledDate: "2026-11-07",
    },
    {
      ...run,
      id: "past",
      title: "Past run",
      originalDate: "2026-11-03",
      scheduledDate: "2026-11-03",
    },
    {
      ...rest,
      id: "rest",
      title: "Future rest",
      originalDate: "2026-11-06",
      scheduledDate: "2026-11-06",
    },
    {
      ...run,
      id: "moved",
      title: "Moved run",
      originalDate: "2026-11-03",
      scheduledDate: "2026-11-05",
    },
  ];
  const longRun = data.sessions[1];
  longRun.kind = "long";
  data.activities = [
    {
      id: "recorded-long-run",
      sourceHash: "a".repeat(64),
      fileName: "synthetic.fit",
      occurredAt: "2026-11-03T12:00:00Z",
      importedAt: "2026-11-03T12:00:00Z",
      distanceMiles: 7.25,
      role: "primary-long",
      plannedSessionId: longRun.id,
      isPrimary: true,
      laps: [],
    },
  ];
  await page.addInitScript((snapshot) => {
    localStorage.setItem("stride-plan:data:v1", snapshot);
  }, JSON.stringify(data));
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();

  const upcoming = page.getByRole("region", { name: "Upcoming context" });
  const sessions = upcoming.getByRole("listitem");
  await expect(sessions).toHaveCount(2);
  await expect(sessions.nth(0)).toContainText("Moved run");
  await expect(sessions.nth(0).locator("time")).toHaveAttribute(
    "datetime",
    "2026-11-05",
  );
  await expect(sessions.nth(1)).toContainText("Later run");
  const runs = page.getByRole("region", { name: "Weekly run details" });
  await expect(runs.getByRole("cell", { name: "7.25 mi" })).toBeVisible();
  const count = runs.getByRole("button", {
    name: "Week 1 · 1 recorded run day",
  });
  await expect(count).toHaveText("1");
  await count.press("Enter");
  const details = runs.getByRole("region", {
    name: "Week 1 · 1 recorded run day",
  });
  await expect(details.locator("time")).toHaveAttribute(
    "datetime",
    "2026-11-03",
  );
  await expect(details.getByRole("listitem")).toContainText(
    "Past run · 7.25 mi · FIT recording",
  );
  await expect(details.getByRole("button")).toHaveCount(0);
  await count.press("Tab");
  const distance = runs.getByRole("button", {
    name: "7.25 mi · Inspect long runs for week 1",
  });
  await expect(distance).toBeFocused();
  await distance.press("Enter");
  await expect(count).toHaveAttribute("aria-expanded", "false");
  await expect(details).toHaveCount(0);
  await expect(
    runs.getByRole("region", { name: "Long runs for week 1" }),
  ).toContainText("Past run");
  await distance.press("Shift+Tab");
  await expect(count).toBeFocused();
  await count.press("Enter");
  await expect(distance).toHaveAttribute("aria-expanded", "false");
  await count.press("Space");
  await expect(count).toHaveAttribute("aria-expanded", "false");
  await expect(count).toBeFocused();
  const training = page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training", exact: true });
  await training.press("Enter");
  const progression = page.getByRole("region", {
    name: "Long-run progression",
  });
  const selector = progression.getByRole("combobox", {
    name: "Inspect long-run week",
  });
  const readout = progression.getByLabel("Selected long run");
  const volume = page.getByRole("combobox", {
    name: "Inspect week",
    exact: true,
  });
  const originalWeek = await volume.inputValue();
  await expect(selector).toHaveValue("W1");
  await expect(readout).toHaveText("W1 · Longest recorded long run · 7.25 mi");
  await selector.press("End");
  await expect(selector).toBeFocused();
  await expect(readout).toHaveText(
    "W2 · Longest recorded long run · No distance recorded",
  );
  await expect(volume).toHaveValue(originalWeek);
  await progression
    .getByRole("button", { name: "Reset long run" })
    .press("Enter");
  await expect(selector).toHaveValue("W1");
  const axis = progression.locator(
    ".recharts-xAxis .recharts-cartesian-axis-line",
  );
  await axis.scrollIntoViewIfNeeded();
  const bounds = await axis.boundingBox();
  if (!bounds) throw new Error("Expected a visible week axis");
  await page.mouse.move(bounds.x + bounds.width * 0.75, bounds.y - 30);
  await expect(selector).toHaveValue("W2");
  await expect(readout).toContainText("No distance recorded");
  await page.mouse.click(bounds.x + bounds.width * 0.25, bounds.y - 30);
  await expect(selector).toHaveValue("W1");
  await progression.getByText("View as table").press("Enter");
  const missingWeek = progression.getByRole("button", {
    name: "W2",
    exact: true,
  });
  await missingWeek.press("Enter");
  await expect(missingWeek).toHaveAttribute("aria-pressed", "true");
  await progression.getByText("Long runs in W2").press("Enter");
  await expect(
    progression.getByText("No long runs scheduled this week."),
  ).toBeVisible();
  await expect(selector).toHaveValue("W2");
  await expect(readout).toContainText("No distance recorded");
  await expect(progression.getByRole("row", { name: /^W1/ })).toContainText(
    "7.25 mi",
  );
  await expect(progression.getByRole("row", { name: /^W2/ })).toContainText(
    "No distance recorded",
  );
});

test("Workout execution counts due scheduled workouts and keeps missing outcomes separate", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 4, 12));
  const data = createInitialData();
  const workout = data.sessions.find(({ kind }) => kind === "workout")!;
  const records = [
    ["completed", "2026-11-02"],
    ["skipped", "2026-11-03"],
    ["planned", "2026-11-04"],
    ["planned", "2026-11-05"],
  ] as const;
  data.sessions = records.map(([status, scheduledDate], index) => ({
    ...workout,
    id: "synthetic-workout-" + index,
    title: "Scheduled workout " + index,
    originalDate: scheduledDate,
    scheduledDate,
    status,
  }));
  data.sessions.push({
    ...data.sessions[0],
    id: "optional",
    kind: "easy",
    flexible: true,
    status: "completed",
  });
  await page.addInitScript((snapshot) => {
    localStorage.setItem("stride-plan:data:v1", snapshot);
  }, JSON.stringify(data));
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await expect(
    page.getByText("Due core sessions completed through today").locator("+ dd"),
  ).toHaveText("1 of 3");
  await expect(
    page.getByText("Core sessions completed across the plan").locator("+ dd"),
  ).toHaveText("1 of 4");
  const due = page.getByRole("button", {
    name: /Due core sessions completed through today · 1 of 3/,
  });
  await due.press("Enter");
  const details = page.getByRole("region", { name: "Core completion" });
  await expect(details.getByRole("listitem")).toHaveCount(3);
  await expect(details.getByText("Scheduled workout 3")).toHaveCount(0);
  await expect(details.getByText("Scheduled workout 0")).toHaveCount(1);
  const outcome = details.getByLabel("Outcome");
  await outcome.selectOption("Modified");
  await expect(
    details.getByText("No core sessions match this outcome."),
  ).toBeVisible();
  await outcome.selectOption("No recorded outcome");
  await expect(details.getByRole("listitem")).toContainText(
    "Scheduled workout 2",
  );
  await outcome.press("Tab");
  await expect(details.getByRole("list")).toBeFocused();
  await outcome.selectOption("Skipped");
  await expect(details.getByRole("listitem")).toHaveCount(1);
  await expect(details.getByRole("listitem")).toContainText(
    "Scheduled workout 1",
  );
  const plan = page.getByRole("button", {
    name: /Core sessions completed across the plan · 1 of 4/,
  });
  await plan.press("Enter");
  await expect(details.getByRole("listitem")).toHaveCount(4);
  await details.getByLabel("Outcome").selectOption("Upcoming");
  await expect(details.getByRole("listitem")).toContainText(
    "Scheduled workout 3",
  );
  await plan.press("Enter");
  await expect(details).toHaveCount(0);
  await expect(plan).toBeFocused();
  await page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training", exact: true })
    .press("Enter");

  const execution = page.getByRole("region", { name: "Workout execution" });
  for (const [label, count] of [
    ["Workouts scheduled through today", "3"],
    ["Completed", "1"],
    ["Modified", "0"],
    ["Skipped", "1"],
    ["No recorded outcome", "1"],
  ]) {
    await expect(
      execution.getByText(label, { exact: true }).locator("+ dd"),
    ).toHaveText(count);
  }
  const countButton = (label: string) =>
    execution.getByRole("button", { name: new RegExp("^" + label) });
  await countButton("Workouts scheduled").press("Enter");
  const rows = execution.getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("Scheduled workout 2");
  await expect(execution.getByText("Scheduled workout 3")).toHaveCount(0);
  await countButton("No recorded outcome").press("Enter");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Scheduled workout 2");
  await expect(rows).not.toContainText("Skipped");
  await countButton("Skipped").click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Scheduled workout 1");
  await expect(countButton("Modified")).toHaveCount(0);
  await countButton("Completed").press("Enter");
  await expect(rows).toContainText("Scheduled workout 0");
  await expect(rows.getByRole("button")).toHaveCount(0);
  await countButton("Completed").press("Space");
  await expect(countButton("Completed")).toBeFocused();
  await expect(execution.getByRole("list")).toHaveCount(0);
});

test("future mileage stays missing until the scheduled date", async ({
  page,
}) => {
  const data = createInitialData();
  const session = {
    ...data.sessions[0],
    kind: "easy" as const,
    flexible: false,
    plannedDistanceMiles: 5,
    originalDistanceMiles: 5,
  };
  data.sessions = [
    {
      ...session,
      week: 1,
      scheduledDate: "2026-11-16",
      originalDate: "2026-11-16",
    },
    {
      ...session,
      id: "second-core",
      title: "Core run",
      week: 2,
      scheduledDate: "2026-11-24",
      originalDate: "2026-11-24",
    },
    {
      ...session,
      id: "second-week",
      title: "Revised easy run",
      flexible: true,
      plannedDistanceMiles: 3,
      week: 2,
      scheduledDate: "2026-11-23",
      originalDate: "2026-11-23",
    },
  ];
  data.activities = [];
  data.journals = [];
  await page.addInitScript(
    (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
    JSON.stringify(data),
  );
  for (const day of [15, 16]) {
    await page.clock.setFixedTime(new Date(2026, 10, day, 12));
    await page.goto("/");
    await page.getByRole("button", { name: /^Analytics,/ }).click();
    await page.getByText("View as table").first().click();
    const picker = page.getByLabel("Inspect week");
    await expect(picker).toHaveValue("W1");
    const chart = page.getByRole("group", { name: "Weekly mileage chart" });
    await expect(chart.locator(".target")).toHaveCount(2);
    await expect(chart.locator(".actual")).toHaveCount(day === 15 ? 0 : 1);
    await chart.getByRole("button", { name: /W2 Upcoming/ }).click();
    await expect(picker).toHaveValue("W2");
    const breakdown = page.getByText("W2 mileage breakdown");
    await breakdown.press("Enter");
    const details = page.getByRole("table", { name: "W2 mileage details" });
    await expect(
      details.getByRole("row", { name: /Revised easy run/ }).getByRole("cell"),
    ).toHaveText([
      "Revised easy run",
      "Flexible",
      "5.0 mi",
      "3.0 mi",
      "No distance recorded",
    ]);
    await picker.press("ArrowUp");
    await expect(
      page.getByRole("table", { name: "W1 mileage details" }),
    ).toBeVisible();
    await picker.press("ArrowDown");
    await expect(picker).toHaveValue("W2");
    await expect(
      page.getByLabel("Weekly mileage", { exact: true }),
    ).toContainText("Actual Not yet started");
    await page.getByRole("button", { name: "Reset week" }).press("Enter");
    await expect(picker).toHaveValue("W1");
    const row = page.getByRole("row", { name: /^W1/ }).last();
    await expect(row.getByRole("cell").nth(2)).toHaveText(
      day === 15 ? "Not yet started" : "0 mi",
    );
  }
});

test("inspects journal effort by pointer and keyboard without inventing History links", async ({
  page,
}) => {
  const data = createInitialData();
  data.journals = [
    {
      id: "rating-old",
      date: "2026-11-16",
      rpe: 3,
      actualDistanceMiles: 4.25,
      averageHr: 127,
      updatedAt: "2026-11-16T10:00:00Z",
    },
    {
      id: "rating-new",
      date: "2026-11-20",
      rpe: 8,
      updatedAt: "2026-11-20T10:00:00Z",
    },
  ];
  await page.addInitScript((snapshot) => {
    localStorage.setItem("stride-plan:data:v1", snapshot);
  }, JSON.stringify(data));
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training" })
    .press("Enter");
  const effort = page.getByRole("region", { name: "Recorded RPE" });
  const readout = effort.getByLabel("Selected effort");
  const picker = effort.getByRole("combobox", { name: "Inspect effort" });
  await expect(readout).toContainText(
    "RPE 8/10 · No distance recorded · Average HR unavailable",
  );
  await picker.press("Home");
  await expect(readout).toContainText(
    "RPE 3/10 · 4.25 mi · Average HR 127 bpm",
  );
  await effort.getByRole("button", { name: "Reset effort" }).press("Enter");
  await expect(readout).toContainText("RPE 8/10");
  const points = effort.locator(".recharts-scatter-symbol");
  await expect(points).toHaveCount(2);
  await points.first().hover();
  await expect(readout).toContainText("RPE 3/10");
  await expect(picker).toHaveValue("journal:rating-old");
  await points.last().click();
  await expect(readout).toContainText("RPE 8/10");
  await effort.getByText("View as table").press("Enter");
  await expect(effort.getByRole("cell", { name: "Journal only" })).toHaveCount(
    2,
  );
  await expect(
    effort.getByRole("button", { name: /View in History/ }),
  ).toHaveCount(0);
});

test("long-run inspection separates scheduled sessions and follows only confirmed History links", async ({
  page,
}) => {
  const data = createInitialData();
  const run = data.sessions.find((session) => session.kind === "long")!;
  const earlier = data.sessions.find(
    (session) => session.week === run.week && session.kind === "easy",
  )!;
  earlier.kind = "long";
  earlier.title = "Earlier long run";
  data.journals.push({
    id: "legacy-long",
    date: earlier.scheduledDate,
    sessionId: earlier.id,
    actualDistanceMiles: 6.75,
    updatedAt: earlier.scheduledDate + "T12:00:00Z",
  });
  await page.clock.setFixedTime(new Date(run.scheduledDate + "T12:00:00"));
  await page.setViewportSize({ width: 680, height: 768 });
  await page.addInitScript((snapshot) => {
    if (!localStorage.getItem("stride-plan:data:v1"))
      localStorage.setItem("stride-plan:data:v1", snapshot);
  }, JSON.stringify(data));
  await page.goto("/");
  await page
    .getByRole("button", { name: /^Expand / })
    .first()
    .click();
  await page.getByRole("button", { name: "Log this run" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("spinbutton", { name: /Actual distance/ })
    .fill("8.25");
  await dialog.getByRole("textbox", { name: /^Duration/ }).fill("1:12:30");
  await dialog.getByRole("button", { name: "Review entry" }).click();
  await dialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  const overview = page.getByRole("region", { name: "Weekly run details" });
  const longest = overview.getByRole("button", {
    name: "8.25 mi · Inspect long runs for week " + run.week,
    exact: true,
  });
  await longest.press("Enter");
  const details = overview.getByRole("region", {
    name: "Long runs for week " + run.week,
    exact: true,
  });
  await expect(details.getByRole("listitem")).toHaveCount(2);
  await expect(details.getByRole("listitem").first()).not.toContainText(
    "Longest",
  );
  await expect(details.getByRole("listitem").last()).toContainText(
    "8.25 mi · Longest",
  );
  await expect(details.getByRole("button")).toHaveCount(1);
  await details.getByRole("button", { name: /View in History/ }).press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(
    page.getByRole("button", { name: /8.25 mi/, pressed: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training" })
    .press("Enter");
  const panel = page.getByRole("region", { name: "Long-run progression" });
  await expect(panel.getByLabel("Selected long run")).toContainText("8.25 mi");
  await panel
    .getByText("Long runs in W" + run.week, { exact: true })
    .press("Enter");
  const sessions = panel.getByRole("listitem");
  await expect(sessions).toHaveCount(2);
  await expect(sessions.first()).toContainText("6.75 mi");
  await expect(sessions.first().getByRole("button")).toHaveCount(0);
  await expect(sessions.last().locator("time")).toHaveAttribute(
    "datetime",
    run.scheduledDate,
  );
  await expect(sessions.last()).toContainText("8.25 mi");
  expect(
    await panel.evaluate(
      (node) => node.getBoundingClientRect().right <= window.innerWidth,
    ),
  ).toBe(true);
  await panel.getByRole("button", { name: /View in History/ }).press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(
    page.getByRole("button", { name: /8.25 mi/, pressed: true }),
  ).toBeVisible();
});

test("run-type bar reflects activity counts and keeps missing classifications visible", async ({
  page,
}) => {
  const data = createInitialData();
  data.schemaVersion = 7;
  const types = ["easy", "easy", "recovery", undefined] as const;
  for (const [index, runType] of types.entries()) {
    const date = "2026-11-" + (12 + 3 * index);
    const time = date + "T12:00:00Z";
    const original = {
      id: "entry-" + index,
      date,
      runType,
      actualDistanceMiles: index + 2,
      updatedAt: time,
    };
    const result = applyConfirmation(
      data.logicalActivities ?? { activities: [], commands: [] },
      {
        commandId: "command-" + index,
        activityId: "activity-" + index,
        eventId: "event-" + index,
        expectedRevision: null,
        assignedDate: date,
        plannedSessionId: null,
        duplicateDecisions: [],
        sources: [
          {
            kind: "manual",
            sourceId: original.id,
            original,
            occurredAt: time,
            localDate: date,
            timezone: null,
          },
        ],
        recorded: {
          distanceMiles: original.actualDistanceMiles,
          durationSeconds: null,
          averageHr: null,
          outcome: "unplanned",
          note: null,
          manualEntry: original,
          shoeAllocations: [],
        },
      },
      time,
    );
    if (result.status !== "confirmed")
      throw new Error("Synthetic run confirmation failed: " + result.status);
    data.logicalActivities = result.state;
  }
  await page.addInitScript(
    (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
    JSON.stringify(data),
  );
  await page.setViewportSize({ width: 680, height: 768 });
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training" })
    .press("Enter");
  const mix = page.getByRole("region", { name: "Run-type mix" });
  const output = mix.getByLabel("Run-type counts");
  await expect(output).toHaveText("3 of 4 classified");
  const segments = mix.locator(".mix-bar span");
  await expect(segments).toHaveCount(3);
  const widths = await segments.evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().width),
  );
  expect(widths[1]).toBeGreaterThan(0);
  expect(Math.abs(widths[0] - 2 * widths[1])).toBeLessThan(1);
  expect(Math.abs(widths[2] - widths[1])).toBeLessThan(1);
  await segments.first().hover();
  await expect(output).toHaveText("Easy · 2 of 4 confirmed");
  await expect(mix.getByRole("listitem")).toHaveCount(2);
  await page.emulateMedia({ colorScheme: "dark" });
  await segments.last().click();
  await expect(output).toHaveText("Unclassified · 1 of 4 confirmed");
  await expect(mix.getByRole("listitem")).toContainText("5.00 mi");
  await mix
    .getByRole("button", { name: "Recovery", exact: true })
    .press("Enter");
  await expect(mix.getByRole("listitem")).toContainText("4.00 mi");
  await expect(segments.nth(1)).toHaveAttribute("data-selected", "true");
});

test("workout details use current dates and the confirmed outcome for a moved session", async ({
  page,
}) => {
  const data = createInitialData();
  const workout = data.sessions.find(({ kind }) => kind === "workout")!;
  const date = "2026-11-18";
  const time = date + "T12:00:00Z";
  data.sessions = [
    {
      ...workout,
      id: "moved-past",
      title: "Moved intervals",
      status: "moved",
      originalDate: "2026-11-21",
      scheduledDate: date,
    },
    {
      ...workout,
      id: "moved-later",
      title: "Future intervals",
      status: "moved",
      originalDate: "2026-11-15",
      scheduledDate: "2026-11-22",
    },
    {
      ...workout,
      id: "pending",
      title: "Pending workout",
      status: "moved",
      originalDate: "2026-11-16",
      scheduledDate: "2026-11-17",
    },
  ];
  const original = {
    id: "modified-entry",
    sessionId: "moved-past",
    date,
    actualDistanceMiles: 5.75,
    updatedAt: time,
  };
  const result = applyConfirmation(
    { activities: [], commands: [] },
    {
      commandId: "modified-workout",
      activityId: "workout-run",
      eventId: "workout-event",
      expectedRevision: null,
      assignedDate: date,
      plannedSessionId: original.sessionId,
      duplicateDecisions: [],
      sources: [
        {
          kind: "manual",
          sourceId: original.id,
          original,
          occurredAt: time,
          localDate: date,
          timezone: null,
        },
      ],
      recorded: {
        distanceMiles: 5.75,
        durationSeconds: null,
        averageHr: null,
        outcome: "modified",
        note: "Synthetic workout note",
        manualEntry: original,
        shoeAllocations: [],
      },
    },
    time,
  );
  if (result.status !== "confirmed")
    throw new Error("Expected confirmed modified workout");
  data.logicalActivities = result.state;
  data.schemaVersion = 7;
  await page.clock.setFixedTime(new Date(date + "T12:00:00"));
  await page.setViewportSize({ width: 680, height: 768 });
  await page.addInitScript(
    (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
    JSON.stringify(data),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page.setViewportSize({ width: 640, height: 768 });
  await page
    .getByRole("button", {
      name: /Due core sessions completed through today · 0 of 2/,
    })
    .press("Enter");
  const details = page.getByRole("region", { name: "Core completion" });
  await details.getByLabel("Outcome").selectOption("Modified");
  await expect(details.getByRole("listitem")).toContainText("Moved intervals");
  await expect(details.getByRole("listitem")).toContainText(
    "originally Nov 21, 2026",
  );
  await details
    .getByRole("button", { name: /View in History.*5.75 mi/ })
    .press("Enter");
  await expect(
    page.getByRole("button", { name: /5.75 mi/, pressed: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Analytics,/ }).click();

  await page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training" })
    .press("Enter");
  const panel = page.getByRole("region", { name: "Workout execution" });
  await panel
    .getByRole("button", { name: "Workouts scheduled through today · 2" })
    .press("Enter");
  await expect(panel.getByRole("listitem")).toHaveCount(2);
  await expect(panel.getByText("Future intervals")).toHaveCount(0);
  await panel
    .getByRole("button", { name: "No recorded outcome · 1" })
    .press("Enter");
  await expect(panel.getByRole("listitem")).toContainText("Pending workout");
  await panel.getByRole("button", { name: "Modified · 1" }).press("Enter");
  const row = panel.getByRole("listitem");
  await expect(row).toContainText("Moved intervals");
  await expect(row.locator("time")).toHaveAttribute("datetime", date);
  await expect(row).toContainText("originally Nov 21, 2026");
  await row
    .getByRole("button", { name: /View in History.*5.75 mi/ })
    .press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(
    page.getByRole("button", { name: /5.75 mi/, pressed: true }),
  ).toBeVisible();
});

test("Overview distinguishes tied long runs, missing distances and unscheduled weeks", async ({
  page,
}) => {
  const data = createInitialData();
  const run = data.sessions.find((s) => s.kind === "long")!;
  data.sessions = [1, 1, 1, 2, 3].map((week, i) => {
    const date = [
      "2026-11-02",
      "2026-11-04",
      "2026-11-07",
      "2026-11-09",
      "2026-11-16",
    ][i];
    return {
      ...run,
      id: "session-" + i,
      title: "Session " + i,
      scheduledDate: date,
      originalDate: date,
      week,
      kind: i === 4 ? ("easy" as const) : ("long" as const),
    };
  });
  data.journals = data.sessions.slice(0, 2).map((s) => ({
    id: "entry-" + s.id,
    date: s.scheduledDate,
    sessionId: s.id,
    actualDistanceMiles: 9.5,
    updatedAt: s.scheduledDate + "T12:00:00Z",
  }));
  await page.addInitScript(
    (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
    JSON.stringify(data),
  );
  await page.setViewportSize({ width: 640, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  const runs = page.getByRole("region", { name: "Weekly run details" });
  const tied = runs.getByRole("button", {
    name: "9.50 mi · Inspect long runs for week 1",
  });
  await tied.press("Enter");
  const first = runs.getByRole("region", { name: "Long runs for week 1" });
  await expect(first.getByText(/Tied for longest/)).toHaveCount(2);
  await expect(first.getByRole("listitem").last()).toContainText(
    "No distance recorded",
  );
  await expect(first.getByRole("button")).toHaveCount(0);
  await tied.press("Space");
  await expect(first).toHaveCount(0);
  await expect(tied).toBeFocused();
  await runs
    .getByRole("button", {
      name: "No distance recorded · Inspect long runs for week 2",
    })
    .press("Enter");
  const second = runs.getByRole("region", { name: "Long runs for week 2" });
  await expect(second).toContainText("Session 3");
  await expect(second).not.toContainText("Longest");
  await expect(runs.getByText("No long run scheduled")).toHaveCount(1);
});

test("@a11y Overview preferences preserve records across keyboard changes and restart", async ({
  page,
}) => {
  await page.setViewportSize({ width: 480, height: 800 });
  await page.addInitScript((snapshot) => {
    if (!localStorage.getItem("stride-plan:data:v1"))
      localStorage.setItem("stride-plan:data:v1", snapshot);
  }, JSON.stringify(createInitialData()));
  await page.goto("/");
  const open = async () => {
    await page.getByRole("button", { name: /^Analytics,/ }).click();
    await page.getByText("Customize overview", { exact: true }).press("Enter");
  };
  await open();
  const records = () =>
    page.evaluate(() => localStorage.getItem("stride-plan:data:v1"));
  const before = await records();
  expect(before).toBeTruthy();
  const layout = page.locator(".overview-controls");
  const modules = page.locator(".overview-modules");
  const first = modules.getByRole("heading", { level: 2 }).first();
  const pin = layout.getByRole("button", {
    name: /^Pin(ned)? Recent activity$/,
  });
  await pin.press("Enter");
  await expect(pin).toBeFocused();
  await expect(first).toHaveText("Recent activity");
  await layout.getByRole("checkbox", { name: "Weekly mileage" }).uncheck();
  const move = layout.getByRole("button", { name: "Move Plan summary down" });
  await move.press("Enter");
  await expect(move).toBeFocused();
  await expect(modules.getByRole("heading", { level: 2 }).nth(1)).toHaveText(
    "Core sessions",
  );
  await expect(page.getByLabel("Inspect week")).toHaveCount(0);
  await checkAccessibility(layout);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.reload();
  await open();
  await expect(first).toHaveText("Recent activity");
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Inspect week")).toHaveCount(0);
  await page.emulateMedia({ colorScheme: "dark" });
  await layout.getByRole("button", { name: "Reset overview" }).press("Enter");
  await expect(first).toHaveText("Plan summary");
  await expect(modules.getByRole("heading", { level: 2 })).toHaveCount(6);
  await checkAccessibility(layout);
  expect(await records()).toBe(before);
});
