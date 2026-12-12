import { expect, test } from "@playwright/test";

test("uses the schedule table at desktop and narrow widths with keyboard access", async ({
  page,
  context,
}) => {
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === "http://127.0.0.1:41739"
      ? route.continue()
      : route.abort(),
  );
  await context.routeWebSocket("**/*", (socket) => {
    if (new URL(socket.url()).host === "127.0.0.1:41739")
      socket.connectToServer();
    else socket.close();
  });
  await page.clock.install({ time: new Date(2026, 10, 8, 23, 58) });
  await page.clock.pauseAt(new Date(2026, 10, 8, 23, 59, 50));
  await page.goto("/");
  await page.getByRole("button", { name: /^Training,/ }).click();
  const region = page.getByRole("region", { name: "Schedule table" });
  await expect(
    region.getByRole("table", { name: "Week 1 schedule" }).getByRole("row"),
  ).toHaveCount(8);
  await expect(page.getByText("Current week")).toBeVisible();
  await expect(page.getByText(/core complete through today/)).toBeVisible();
  await page.getByRole("combobox", { name: "Week" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(
    region.getByRole("table", { name: "Week 2 schedule" }),
  ).toBeVisible();
  await expect(page.getByText("Upcoming week")).toBeVisible();
  await expect(page.getByText(/core complete through today/)).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(region).toBeFocused();
  await expect(region).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  const instructions = region.locator("summary").first();
  await expect(instructions).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(instructions.locator("..")).toHaveAttribute("open", "");

  await page.setViewportSize({ width: 680, height: 850 });
  const sizes = await region.evaluate((element) => ({
    width: element.clientWidth,
    content: element.scrollWidth,
    documentWidth: document.documentElement.scrollWidth,
  }));
  expect(sizes.content).toBeGreaterThan(sizes.width);
  expect(sizes.documentWidth).toBe(680);
  await region.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => region.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);

  await page.clock.fastForward(10_000);
  await expect(page.getByText("Current week")).toBeVisible();
  await expect(page.getByText(/core complete through today/)).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Week" })).toHaveValue("2");

  const week = page.getByRole("combobox", { name: "Week" });
  await page.getByRole("button", { name: "Weekly Review" }).click();
  await expect(
    page.getByRole("heading", { name: "Weekly review" }),
  ).toBeVisible();
  await expect(week).toHaveValue("2");
  await week.selectOption("1");
  await page.getByRole("button", { name: "Plan", exact: true }).click();
  await expect(week).toHaveValue("1");
  await expect(
    region.getByRole("table", { name: "Week 1 schedule" }),
  ).toBeVisible();
});
