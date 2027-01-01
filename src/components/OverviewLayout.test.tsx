import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OverviewLayout } from "./OverviewLayout";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("recovers malformed preferences, keeps the view usable on storage failure and retries reset", () => {
  const read = vi
    .spyOn(window.localStorage, "getItem")
    .mockReturnValue("invalid");
  const write = vi
    .spyOn(window.localStorage, "setItem")
    .mockImplementationOnce(() => {
      throw new Error("unavailable");
    })
    .mockImplementation(() => {});
  render(
    <OverviewLayout
      modules={{
        summary: "Summary content",
        core: "Core content",
        days: "Days",
        upcoming: "Upcoming",
        recent: "Recent",
        mileage: "Mileage",
      }}
    />,
  );
  expect(read).toHaveBeenCalledWith("stride-plan:overview-layout:v1");
  expect(screen.getByText("Summary content")).toBeVisible();
  fireEvent.click(screen.getByText("Customize overview"));
  fireEvent.click(screen.getByRole("checkbox", { name: "Show Plan summary" }));
  expect(screen.queryByText("Summary content")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("Could not save");
  fireEvent.click(screen.getByRole("button", { name: "Reset overview" }));
  expect(screen.getByText("Summary content")).toBeVisible();
  expect(write).toHaveBeenLastCalledWith(
    "stride-plan:overview-layout:v1",
    expect.any(String),
  );
  expect(screen.getByRole("status")).toHaveTextContent("restored");
});
