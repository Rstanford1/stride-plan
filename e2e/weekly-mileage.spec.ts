import { checkAccessibility } from "./accessibility";
import { expect, test } from "@playwright/test";
import { applyConfirmation } from "../src/domain/logical-activity";
import { createInitialData } from "../src/domain/seed";

function weeklyFixture(missing?: "all" | "partial", efficiency = false) {
  const data = createInitialData();
  data.schemaVersion = 7;
  const runs = data.sessions.filter((s) => s.week === 1 && s.kind !== "rest");
  if (efficiency) runs[0].kind = "easy";
  const date = runs[0].scheduledDate;
  data.journals = missing
    ? []
    : [
        {
          id: "legacy",
          sessionId: runs[1].id,
          date: runs[1].scheduledDate,
          actualDistanceMiles: 4.75,
          updatedAt: runs[1].scheduledDate + "T12:00:00Z",
        },
      ];
  for (const [index, sessionId] of [runs[0].id, null].entries()) {
    const date = runs[index === 0 ? 0 : runs.length - 1].scheduledDate;
    const time = date + "T12:00:00Z";
    const original = {
      id: "entry-" + index,
      rpe: 8,
      ...(efficiency ? { durationSeconds: 1080, averageHr: 140 } : {}),
      date,
      sessionId: sessionId ?? undefined,
      ...(missing === "all" || (missing === "partial" && index === 1)
        ? { durationSeconds: 1200 }
        : { actualDistanceMiles: index + 2.25 }),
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
        plannedSessionId: sessionId,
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
          distanceMiles: original.actualDistanceMiles ?? null,
          durationSeconds: original.durationSeconds ?? null,
          averageHr: efficiency ? 140 : null,
          outcome: sessionId ? "completed" : "unplanned",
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
  return { data, date };
}

test("run days group confirmed dates and open the chosen History entry", async ({
  page,
}) => {
  const { data, date } = weeklyFixture();
  await page.addInitScript(
    (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
    JSON.stringify(data),
  );
  await page.clock.setFixedTime(new Date(date + "T12:00:00"));
  await page.setViewportSize({ width: 640, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  const name = "Week 1 · 2 recorded run days";
  await page.getByRole("button", { name }).press("Enter");
  const details = page.getByRole("region", { name });
  await expect(details.locator("time")).toHaveCount(2);
  await expect(details.locator("time").first()).toHaveAttribute(
    "datetime",
    date,
  );
  await expect(details.getByRole("listitem")).toHaveCount(2);
  await expect(details).not.toContainText("4.75 mi");
  const extra = details
    .getByRole("listitem")
    .filter({ hasText: "Unplanned run" });
  await expect(extra).toContainText("3.25 mi");
  await extra.getByRole("button", { name: "View in History" }).press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await expect(
    page.getByRole("button", { pressed: true }).filter({ hasText: "3.25 mi" }),
  ).toBeVisible();
});

test("weekly mileage opens each confirmed run and leaves legacy mileage unlinked", async ({
  page,
}) => {
  const { data, date } = weeklyFixture();
  await page.addInitScript(
    (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
    JSON.stringify(data),
  );

  await page.clock.setFixedTime(new Date(date + "T12:00:00"));
  await page.setViewportSize({ width: 640, height: 800 });
  for (const miles of ["2.25 mi", "3.25 mi"]) {
    await page.goto("/");
    await page.getByRole("button", { name: /^Analytics,/ }).click();
    await page.getByText("W1 mileage breakdown").press("Enter");
    const table = page.getByRole("table", { name: "W1 mileage details" });
    await expect(table.getByRole("button")).toHaveCount(2);
    await expect(
      table.getByRole("row").filter({ hasText: "4.75 mi" }).getByRole("button"),
    ).toHaveCount(0);
    await expect(table.getByText("4.75 mi")).toBeVisible();
    await expect(
      table.getByRole("row").filter({ hasText: "Unplanned run" }),
    ).toContainText("3.25 mi");
    await table
      .getByRole("button", { name: "View in History", exact: false })
      .filter({ hasText: miles })
      .press("Enter");
    await expect(page.getByRole("main")).toBeFocused();
    await expect(
      page.getByRole("button", { pressed: true }).filter({ hasText: miles }),
    ).toBeVisible();
  }
});

test("weekly targets distinguish exact matches, ranges and missing plans", async ({
  page,
}) => {
  const data = createInitialData();
  const run = data.sessions.find((s) => s.kind === "easy")!;
  data.schemaVersion = 7;
  data.logicalActivities = { activities: [], commands: [] };
  const distances = [5, 3, 5, 7, 2, null];
  data.sessions = distances.map((_, index) => {
    const date = "2026-11-" + String(1 + index * 5).padStart(2, "0");
    return {
      ...run,
      id: "run-" + index,
      week: index + 1,
      flexible: false,
      scheduledDate: date,
      originalDate: date,
      plannedDistanceMiles: index === 0 ? 5 : null,
      plannedDistance:
        index === 0 || index === 4
          ? undefined
          : {
              kind: "range" as const,
              unit: "mi" as const,
              min: 4,
              max: index === 5 ? 10 : 6,
            },
    };
  });
  data.journals = data.sessions.flatMap((s, i) =>
    distances[i] === null
      ? []
      : [
          {
            id: "journal-" + i,
            sessionId: s.id,
            date: s.scheduledDate,
            actualDistanceMiles: distances[i]!,
            updatedAt: s.scheduledDate + "T12:00:00Z",
          },
        ],
  );
  await page.clock.setFixedTime(new Date(2026, 10, 23, 12));
  await page.addInitScript(
    (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
    JSON.stringify(data),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  const chart = page.getByRole("group", { name: "Weekly mileage chart" });
  const output = page.getByLabel("Weekly mileage", { exact: true });
  const picker = page.getByLabel("Inspect week");
  for (const [i, label] of [
    "100% of core · On plan",
    "1 mi below range",
    "Within core range",
    "1 mi above range",
    "Distance not prescribed",
    "Not yet started",
  ].entries()) {
    await picker.selectOption("W" + (i + 1));
    await expect(output).toContainText(label);
    if (i > 0) await expect(output).not.toContainText("%");
  }
  await expect(chart.locator(".target-range")).toHaveCount(4);
  const future = chart.getByRole("button", { name: /W6 Upcoming/ });
  await expect(future).toContainText("4.0–10.0 mi");

  const track = await future.locator(".weekly-track").boundingBox();
  const band = await future.locator(".target-range").boundingBox();
  expect(band!.y).toBeCloseTo(track!.y, 0);
  expect(band!.height / track!.height).toBeCloseTo(0.6, 2);
});

for (const mode of ["all", "partial"] as const) {
  test(
    "weekly mileage labels " +
      mode +
      " missing distances without a false shortfall",
    async ({ page }) => {
      const { data, date } = weeklyFixture(mode);
      await page.addInitScript(
        (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
        JSON.stringify(data),
      );
      await page.clock.setFixedTime(new Date(date + "T12:00:00"));
      await page.goto("/");
      await page.getByRole("button", { name: /^Analytics,/ }).click();
      const label = mode === "all" ? "Distance unknown" : "2.3 mi (partial)";
      const output = page.getByLabel("Weekly mileage", { exact: true });
      await expect(output).toContainText(label);
      await expect(output).not.toContainText("% of core");
      await expect(
        page.getByRole("region", { name: "Plan summary" }),
      ).toContainText(label);
      const week = page.getByRole("button", { name: /W1 In progress/ });
      await expect(week).toHaveAccessibleName(
        new RegExp(mode === "all" ? "Distance unknown" : "partial"),
      );
      await expect(week.locator(".actual")).toHaveCount(mode === "all" ? 0 : 1);
      await page.getByText("View as table").first().click();
      await expect(
        page
          .getByRole("row", { name: /^W1 / })
          .first()
          .getByRole("cell")
          .nth(2),
      ).toHaveText(label);

      await page.clock.setFixedTime(new Date(2026, 10, 10, 12));
      await page.getByRole("button", { name: /^Training,/ }).click();
      await page.getByRole("button", { name: "Weekly Review" }).click();
      await page
        .getByRole("combobox", { name: "Week", exact: true })
        .selectOption("1");
      const summary = page.getByRole("region", { name: "Week summary" });
      await expect(summary).toContainText("Completed week");
      await expect(summary).toContainText(label);
      await expect(summary).not.toContainText("% mileage adherence");
      await expect(summary).toContainText("Missing run distance");
      await expect(summary).toContainText("Core complete");
      const effort = page
        .locator("details")
        .filter({ hasText: "High effort on an easy run" });
      await effort.locator("summary").press("Enter");
      await expect(effort.getByText(/RPE 8\/10/)).toBeVisible();
    },
  );
}

test("Performance inspects comparable runs and opens the confirmed source", async ({
  page,
}) => {
  const { data, date } = weeklyFixture(undefined, true);
  const next = data.sessions.find((s) => s.week === 2 && s.kind === "easy")!;
  data.journals.push({
    id: "second",
    sessionId: next.id,
    date: next.scheduledDate,
    actualDistanceMiles: 5,
    durationSeconds: 2550,
    averageHr: 148,
    updatedAt: next.scheduledDate + "T12:00:00Z",
  });
  await page.addInitScript(
    (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
    JSON.stringify(data),
  );
  await page.setViewportSize({ width: 640, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page
    .getByRole("button", { name: "Performance", exact: true })
    .press("Enter");
  const panel = page.getByRole("region", { name: "Comparable-run efficiency" });
  await expect(panel).toContainText("2 eligible · 1 missing");
  const output = panel.getByLabel("Selected easy run");
  await expect(output).toContainText("8:30/mi · 148 bpm");
  await expect(panel.locator(".recharts-scatter-symbol")).toHaveCount(2);
  const picker = panel.getByRole("combobox", { name: "Inspect easy run" });
  await picker.press("Home");
  await expect(output).toContainText(date);
  await expect(output).toContainText("8:00/mi · 140 bpm");
  await panel.getByText("View as table").press("Enter");
  await expect(panel.getByRole("row")).toHaveCount(3);
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    )
    .toBe(true);
  await panel
    .getByRole("button", { name: "View in History" })
    .first()
    .press("Enter");
  await expect(
    page.getByRole("button", { pressed: true }).filter({ hasText: "2.25 mi" }),
  ).toBeVisible();
});

test("@a11y Performance keeps original work lap numbers and weights pace by distance", async ({
  page,
}) => {
  const { data } = weeklyFixture();
  const workout = {
    id: "workout",
    sourceHash: "a".repeat(64),
    fileName: "interval".repeat(30) + ".fit",
    occurredAt: "2026-11-03T12:00:00Z",
    importedAt: "2026-11-03T14:00:00Z",
    distanceMiles: 2,
    role: "primary-workout" as const,
    isPrimary: true,
    laps: [
      {
        id: "first",
        role: "work" as const,
        distanceMiles: 1,
        durationSeconds: 420,
      },
      {
        id: "rest",
        role: "recovery" as const,
        distanceMiles: 0.5,
        durationSeconds: 300,
      },
      {
        id: "last",
        role: "work" as const,
        distanceMiles: 0.5,
        durationSeconds: 240,
      },
      {
        id: "unknown",
        role: "work" as const,
        distanceMiles: 0,
        durationSeconds: 10,
      },
    ],
  };
  data.activities = [workout];
  await page.addInitScript(
    (snapshot) => localStorage.setItem("stride-plan:data:v1", snapshot),
    JSON.stringify(data),
  );
  await page.setViewportSize({ width: 640, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page
    .getByRole("button", { name: "Performance", exact: true })
    .press("Enter");
  const panel = page.getByRole("region", { name: "Workout repetition trend" });
  await panel.getByText(/7:20\/mi · 2 of 3/).press("Enter");
  await expect(panel.getByText(workout.fileName)).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "View in History" }),
  ).toHaveCount(0);
  await expect(panel.getByRole("row")).toHaveCount(4);
  await expect(panel.getByRole("rowheader")).toHaveText(["1", "3", "4"]);
  await expect(panel.getByText("8:00/mi")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await checkAccessibility(panel);
  }
});

test("@a11y named seasons share inclusive dates across views, edits and restart", async ({
  page,
}) => {
  const { data, date } = weeklyFixture(undefined, true);
  await page.addInitScript((snapshot) => {
    if (!localStorage.getItem("stride-plan:data:v1"))
      localStorage.setItem("stride-plan:data:v1", snapshot);
  }, JSON.stringify(data));
  await page.setViewportSize({ width: 480, height: 800 });
  await page.goto("/");
  const analytics = page.getByRole("button", { name: /^Analytics,/ });
  await analytics.click();
  const records = () =>
    page.evaluate(() => localStorage.getItem("stride-plan:data:v1"));
  const before = await records();
  expect(before).toBeTruthy();
  const picker = page.locator(".season-picker");
  const select = picker.getByRole("combobox", { name: "Season" });
  await expect(select).toHaveValue("");
  const newButton = picker.getByRole("button", { name: "New season" });
  await newButton.press("Enter");
  await expect(picker.getByLabel("Name")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(newButton).toBeFocused();
  await expect(picker.getByRole("form")).toHaveCount(0);
  async function create(name: string) {
    await picker.getByText("New season").press("Enter");
    await picker.getByLabel("Name").fill(name);
    await picker.getByLabel("Start date").fill(date);
    await picker.getByLabel("End date").fill(date);
    await checkAccessibility(picker);
    await picker.getByText("Save season").press("Enter");
    await expect(select).toBeFocused();
    return select.inputValue();
  }
  const first = await create("Build");
  await expect(
    page.getByRole("region", { name: "Season summary" }),
  ).toContainText("2.3 mi");
  await expect(
    page.getByText("Core sessions completed in this period", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Core sessions completed across the plan"),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Weekly mileage", { exact: true }),
  ).toContainText("2.3 mi");
  await expect(
    page
      .getByRole("region", { name: "Recent activity results" })
      .getByRole("row"),
  ).toHaveCount(2);
  const second = await create("Race week");
  expect(first).not.toBe(second);
  await checkAccessibility(picker);
  const nav = page.getByRole("navigation", { name: "Analytics views" });
  await nav.getByRole("button", { name: "Training" }).click();
  await expect(select).toHaveValue(second);
  await expect(
    page.getByLabel("Weekly mileage", { exact: true }),
  ).toContainText("2.3 mi");
  await nav.getByRole("button", { name: "Performance" }).click();
  await expect(page.getByLabel("Selected easy run")).toContainText(date);
  await picker.getByText("Edit season").click();
  await picker.getByLabel("Name").fill("Off season");
  await picker.getByLabel("Start date").fill("2020-01-02");
  await picker.getByLabel("End date").fill("2020-01-01");
  await expect(picker.getByRole("alert")).toBeVisible();
  await expect(picker.getByLabel("End date")).toHaveAccessibleDescription(
    /on or after/,
  );
  await expect(picker.getByLabel("End date")).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await picker.getByLabel("End date").fill("2020-01-03");
  await picker.getByText("Save season").click();
  await expect(page.getByText("No comparable easy runs yet.")).toBeVisible();
  await page.reload();
  await analytics.click();
  await expect(select).toHaveValue(second);
  await expect(select.locator("option:checked")).toContainText("Off season");
  await expect(
    page.getByText("No confirmed activities in this period."),
  ).toBeVisible();
  await picker.getByText("Delete season").click();
  await expect(picker.getByText("Cancel")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(picker.getByText("Delete season")).toBeFocused();
  await expect(select).toHaveValue(second);
  await picker.getByText("Delete season").press("Enter");
  await picker.getByText("Confirm deletion").click();
  await expect(select).toHaveValue("");
  await expect(
    page.getByText("Core sessions completed across the plan"),
  ).toBeVisible();
  await select.selectOption(first);
  await expect(select.locator("option:checked")).toContainText("Build");
  await select.selectOption("year:" + date.slice(0, 4));
  await expect(
    page
      .getByRole("region", { name: "Recent activity results" })
      .getByRole("row"),
  ).toHaveCount(3);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(await records()).toBe(before);
});
