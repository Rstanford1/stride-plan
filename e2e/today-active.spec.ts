import { checkAccessibility } from "./accessibility";
import { test, expect, type Page } from "@playwright/test";

test.beforeEach(async ({ page, context }) => {
  await context.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== "http://127.0.0.1:41739")
      return route.abort();
    await route.continue();
  });
  await context.routeWebSocket("**/*", (socket) => {
    const url = new URL(socket.url());
    if (url.protocol === "ws:" && url.host === "127.0.0.1:41739")
      socket.connectToServer();
    else socket.close({ code: 1008, reason: "External network blocked" });
  });
  await page.addInitScript(() => {
    if (
      location.origin !== "http://127.0.0.1:41739" ||
      "__TAURI_INTERNALS__" in window ||
      localStorage.length
    )
      throw new Error("Isolated browser environment unavailable");
  });
});

test("renders the active structured plan with keyboard and narrow-window support", async ({
  page,
}, testInfo) => {
  await page.clock.setFixedTime(new Date(2026, 10, 16, 12));
  await page.goto("/e2e/today-fixture.html");
  await expect(
    page.getByRole("heading", { name: "Synthetic workout" }),
  ).toBeVisible();
  await expect(page.getByLabel("Prescribed workout summary")).toContainText(
    "400 m",
  );
  await page.screenshot({
    path: testInfo.outputPath("today-active-collapsed.png"),
    fullPage: true,
  });
  const expand = page.getByRole("button", { name: "Expand Synthetic workout" });
  await expand.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("button", { name: "Collapse Synthetic workout" }),
  ).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByText(/Recovery after set: 30 s walk then 200 m jog/).first(),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("today-active-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 680, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("today-active-narrow-dark.png"),
    fullPage: true,
  });
});

const desktopViewports = [
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];

async function expectNoPageScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.scrollingElement!.scrollHeight - window.innerHeight,
    ),
  ).toBeLessThanOrEqual(0);
}

test("fits the normal planned and rest presentations in both themes", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 16, 12));
  for (const viewport of desktopViewports) {
    await page.setViewportSize(viewport);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto("/e2e/today-fixture.html?plan-only&easy");
      await expect(
        page.getByRole("heading", { name: "Prescribed easy mileage" }),
      ).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Week progress" }),
      ).toBeVisible();
      await expectNoPageScroll(page);

      await page.goto("/e2e/today-fixture.html?plan-only");
      await expect(
        page.getByRole("button", { name: "Expand Synthetic workout" }),
      ).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Week progress" }),
      ).toBeVisible();
      await expectNoPageScroll(page);
      await page
        .getByRole("button", { name: /Tuesday, November 17, 2026/ })
        .click();
      await expect(
        page.getByRole("heading", { name: "Rest day" }),
      ).toBeVisible();
      await expectNoPageScroll(page);
    }
  }
});

test("fits a completed main workout and its linked double in both themes", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 16, 12));
  for (const viewport of desktopViewports) {
    await page.setViewportSize(viewport);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto("/e2e/today-fixture.html?confirmed");
      await expect(
        page.getByRole("button", { name: "Collapse Synthetic workout" }),
      ).toHaveAttribute("aria-expanded", "true");
      await expect(
        page.getByRole("button", {
          name: "Expand Synthetic optional second run",
        }),
      ).toHaveAttribute("aria-expanded", "false");
      await expect(page.getByText("Synthetic recorded effort.")).toBeVisible();
      await expect(
        page.getByRole("region", { name: "Week progress" }),
      ).toBeVisible();
      await expectNoPageScroll(page);
      const original = page.getByText("Original workout details", {
        exact: true,
      });
      await original.press("Enter");
      await expect(
        page.getByText(/Recovery after set: 30 s walk then 200 m jog/).first(),
      ).toBeVisible();
    }
  }
});

test("@a11y Training paces count a repeated workout reference once and expose its scheduled date", async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 768 });
  await page.goto("/e2e/today-fixture.html?plan-only");
  await page.getByRole("button", { name: /^Analytics,/ }).click();
  await page
    .getByRole("navigation", { name: "Analytics views" })
    .getByRole("button", { name: "Training" })
    .press("Enter");
  const scope = page.getByRole("combobox", { name: "Season" });
  const preset = scope.locator('optgroup[label="Training plans"] option');
  await expect(preset).toHaveCount(1);
  await scope.selectOption((await preset.getAttribute("value")) ?? "missing");
  await expect(
    page.getByText("2026-11-16 to 2026-11-17 inclusive"),
  ).toBeVisible();
  const paces = page.getByRole("region", { name: "Training paces" });
  await expect(paces.getByText("Not supplied", { exact: true })).toHaveCount(4);
  await expect(paces.getByText("No pace range supplied")).toBeVisible();
  const toggle = paces.getByText("1 scheduled session using Interval");
  await toggle.press("Enter");
  await expect(paces.getByRole("listitem")).toHaveCount(1);
  await expect(paces.getByRole("listitem")).toContainText("Synthetic workout");
  await expect(paces.locator("time")).toHaveAttribute("datetime", "2026-11-16");
  expect(await paces.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await expect(
    paces.getByRole("meter", { name: "interval Core scheduled runs" }),
  ).toHaveAttribute("value", "1");
  await checkAccessibility(paces);
  await toggle.press("Space");
  await expect(toggle).toBeFocused();
  await expect(paces.getByRole("listitem")).toHaveCount(0);
});

test("Today keeps the supplied pace beside each target and preserves overrides", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 16, 12));
  await page.setViewportSize({ width: 680, height: 768 });
  await page.goto("/e2e/today-fixture.html?plan-only&paces");
  const summary = page.getByLabel("Prescribed workout summary");
  await expect(summary).toContainText("400 m · Interval · 7:00–7:30/mi");
  await expect(summary).not.toContainText("420–450 s/mi");
  await expect(
    summary.getByText(/Synthetic controlled effort/),
  ).not.toContainText("Interval");
  await page
    .getByRole("button", { name: "Expand Synthetic workout" })
    .press("Enter");
  await expect(
    page.getByText("Session target: 5:00/km (300 s/km)"),
  ).toBeVisible();
  await expect(
    page.getByText(/Interval · 7:00–7:30\/mi \(420–450 s\/mi\)/).first(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("Training schedule expands prescribed targets for the selected session only", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date(2026, 10, 16, 12));
  await page.goto("/e2e/today-fixture.html?plan-only&paces");
  await page.getByRole("button", { name: /^Training,/ }).click();
  const schedule = page.getByRole("region", { name: "Schedule table" });
  const row = schedule.getByRole("row", { name: /Synthetic workout/ }).first();
  const toggle = row.getByText("Instructions", { exact: true });
  for (const width of [1366, 680]) {
    await page.setViewportSize({ width, height: 768 });
    await toggle.press("Enter");
    await expect(
      row.getByText("Session target: 5:00/km (300 s/km)"),
    ).toBeVisible();
    await expect(
      row.getByText(/Interval · 7:00–7:30\/mi \(420–450 s\/mi\)/).first(),
    ).toBeVisible();
    await expect(
      row.getByText(/Synthetic controlled effort/).first(),
    ).not.toContainText("Interval");
    await expect(
      row.getByText(/Recovery after set: 30 s walk then 200 m jog/).first(),
    ).toBeVisible();
    await expect(
      schedule
        .getByRole("row", { name: /Synthetic optional second run/ })
        .first(),
    ).not.toContainText("7:00–7:30/mi");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await toggle.press("Space");
    await expect(toggle).toBeFocused();
    await expect(row.getByText(/Session target:/)).toBeHidden();
  }
});

test("Weekly Review keeps prescribed paces separate from recorded outcomes across week boundaries", async ({
  page,
}) => {
  await page.setViewportSize({ width: 680, height: 768 });
  for (const day of [15, 16, 23]) {
    await page.clock.setFixedTime(new Date(2026, 10, day, 12));
    await page.goto("/e2e/today-fixture.html?plan-only&paces");
    await page.getByRole("button", { name: /^Training,/ }).click();
    await page.getByRole("button", { name: "Weekly Review" }).click();
    const table = page
      .getByRole("table")
      .filter({ has: page.getByRole("columnheader", { name: "Outcome" }) });
    const row = table.getByRole("row", { name: /Synthetic workout/ }).first();
    const toggle = row.getByText("Instructions", { exact: true });
    await toggle.press("Enter");
    await expect(
      row.getByText("Session target: 5:00/km (300 s/km)"),
    ).toBeVisible();
    await expect(
      row.getByText(/Interval · 7:00–7:30\/mi \(420–450 s\/mi\)/).first(),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Recorded distance" }),
    ).toHaveCount(day === 23 ? 1 : 0);
    if (day === 23)
      await expect(row.getByText("No distance recorded")).toBeVisible();
    await expect(
      table.getByRole("row", { name: /Synthetic optional second run/ }).first(),
    ).not.toContainText("7:00–7:30/mi");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await toggle.press("Space");
    await expect(toggle).toBeFocused();
  }
});
