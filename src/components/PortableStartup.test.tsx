import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PortableStartup } from "./PortableStartup";
import * as backup from "../data/portable-backup";

const candidate = {
  ticket: "b607d792-3b14-4328-9e5d-292c077e61eb",
  preview: {
    archiveVersion: 1,
    snapshotVersion: 7,
    databaseBytes: 65536,
    fitFiles: 2,
    planFiles: 1,
    garminReceipts: 1,
  },
} as const;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("loads an existing journal without showing first-run controls", async () => {
  vi.spyOn(backup, "portableBackupAvailable").mockReturnValue(true);
  vi.spyOn(backup, "portableProfileStatus").mockResolvedValue("existing");

  render(
    <PortableStartup>
      <p>Journal loaded</p>
    </PortableStartup>,
  );
  expect(await screen.findByText("Journal loaded")).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "Choose portable backup" }),
  ).not.toBeInTheDocument();
});

it("waits for preview, confirmation, and verified acknowledgement before loading restored data", async () => {
  vi.spyOn(backup, "portableBackupAvailable").mockReturnValue(true);
  vi.spyOn(backup, "portableProfileStatus").mockResolvedValue("empty");
  vi.spyOn(backup, "preparePortableRestore").mockResolvedValue(candidate);
  let finishRestore!: () => void;
  const commit = vi.spyOn(backup, "commitPortableRestore").mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finishRestore = resolve;
      }),
  );
  render(
    <PortableStartup>
      <p>Journal loaded</p>
    </PortableStartup>,
  );

  fireEvent.click(
    await screen.findByRole("button", { name: "Choose portable backup" }),
  );
  expect(
    await screen.findByRole("region", { name: "Portable backup preview" }),
  ).toHaveTextContent("Original FIT files: 2");
  expect(commit).not.toHaveBeenCalled();
  expect(screen.queryByText("Journal loaded")).not.toBeInTheDocument();

  const restore = screen.getByRole("button", {
    name: "Restore into this profile",
  });
  restore.focus();
  expect(restore).toHaveFocus();
  fireEvent.click(restore);
  expect(commit).toHaveBeenCalledWith(candidate.ticket);
  expect(restore).toBeDisabled();
  expect(screen.getByRole("button", { name: "Cancel restore" })).toBeDisabled();
  expect(screen.queryByText("Journal loaded")).not.toBeInTheDocument();

  finishRestore();
  fireEvent.click(
    await screen.findByRole("button", { name: "Open restored journal" }),
  );
  expect(screen.getByText("Journal loaded")).toBeVisible();
});

it("keeps an interrupted restore reserved and allows canceling a new preview", async () => {
  vi.spyOn(backup, "portableBackupAvailable").mockReturnValue(true);
  vi.spyOn(backup, "portableProfileStatus").mockResolvedValue(
    "interruptedRestore",
  );
  vi.spyOn(backup, "preparePortableRestore").mockResolvedValue(candidate);
  const cancel = vi.spyOn(backup, "cancelPortableRestore").mockResolvedValue();
  const commit = vi.spyOn(backup, "commitPortableRestore");

  render(
    <PortableStartup>
      <p>Journal loaded</p>
    </PortableStartup>,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Choose portable backup" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Cancel restore" }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("region", { name: "Portable backup preview" }),
    ).not.toBeInTheDocument(),
  );
  expect(cancel).toHaveBeenCalledOnce();
  expect(commit).not.toHaveBeenCalled();
  expect(
    screen.queryByRole("button", { name: "Start a new journal" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Journal loaded")).not.toBeInTheDocument();
});
