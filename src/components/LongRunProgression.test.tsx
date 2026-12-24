import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LongRunProgression } from "./LongRunProgression";

vi.mock("recharts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("recharts")>()),
  ResponsiveContainer: () => null,
}));
afterEach(cleanup);

it("distinguishes measured zero from missing weeks and resets to the latest recorded week", () => {
  const weeks = [
    { longRuns: [], week: "W1", recordedLongRun: 8.25 },
    { longRuns: [], week: "W3", recordedLongRun: 0 },
    { longRuns: [], week: "W4", recordedLongRun: null },
  ];
  const view = render(<LongRunProgression confirmed={[]} weeks={weeks} />);
  const picker = screen.getByRole("combobox");
  const output = screen.getByLabelText("Selected long run");
  expect(picker).toHaveValue("W3");
  expect(output).toHaveTextContent("0.00 mi");
  expect(screen.getAllByRole("option")).toHaveLength(3);
  fireEvent.change(picker, { target: { value: "W4" } });
  expect(output).toHaveTextContent("No distance recorded");
  fireEvent.click(screen.getByRole("button", { name: "Reset long run" }));
  expect(picker).toHaveValue("W3");
  fireEvent.change(picker, { target: { value: "W1" } });
  expect(output).toHaveTextContent("8.25 mi");
  view.rerender(<LongRunProgression confirmed={[]} weeks={weeks.slice(1)} />);
  expect(picker).toHaveValue("W3");
  view.rerender(<LongRunProgression confirmed={[]} weeks={weeks.slice(2)} />);
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(
    screen.getByText("No long-run distances recorded in this plan."),
  ).toBeVisible();
});
