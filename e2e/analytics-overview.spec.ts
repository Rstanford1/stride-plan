import { expect, test } from "@playwright/test";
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
  await expect(summary.getByText("Not applicable")).toBeVisible();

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
  await expect(
    runs.getByRole("cell", { name: "1", exact: true }),
  ).toBeVisible();
  const training = page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training", exact: true });
  await training.press("Enter");
  const progression = page.getByRole("region", {
    name: "Long-run progression",
  });
  await progression.getByText("View as table").press("Enter");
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
      id: "second-week",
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
    await picker.press("ArrowUp");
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
