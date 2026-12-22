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
});
