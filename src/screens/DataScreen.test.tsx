import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DataScreen } from "./DataScreen";
import { AppProvider } from "../data/app-context";
import { BrowserRepository, STORAGE_KEY } from "../data/repository";
import { createInitialData } from "../domain/seed";
import { parseBackup, serializeBackup } from "../domain/backup";
import { syntheticDraft } from "../test/plan-draft-fixture";
import * as portableBackup from "../data/portable-backup";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("offers JSON-only plan intake without changing legacy imported sessions or training history", async () => {
  const legacy = createInitialData();
  // Synthetic record in the shape produced by the retired workbook importer.
  Object.assign(legacy.sessions[0], {
    id: "import-a251d2fcc8-1",
    sourceKey: "plan:2026-11-02:legacy recovery",
    originalDistanceMiles: 3,
    plannedDistanceMiles: 2,
    status: "modified",
    revisions: [
      {
        id: "legacy-revision",
        changedAt: "2026-11-02T18:00:00Z",
        field: "plannedDistanceMiles",
        from: 3,
        to: 2,
        reason: "Synthetic revision",
      },
    ],
  });
  legacy.journals.push({
    id: "legacy-journal",
    sessionId: legacy.sessions[0].id,
    date: "2026-11-02",
    actualDistanceMiles: 2,
    note: "Synthetic history",
    updatedAt: "2026-11-02T19:00:00Z",
  });
  const raw = serializeBackup(legacy);
  const values = new Map([[STORAGE_KEY, raw]]);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      values.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      values.delete(key);
    }),
  };
  const repository = new BrowserRepository(storage);
  await expect(repository.load()).resolves.toEqual(legacy);
  render(
    <AppProvider repository={repository}>
      <DataScreen />
    </AppProvider>,
  );
  fireEvent.click(screen.getByRole("tab", { name: "Import" }));
  expect(
    screen.getByRole("button", { name: "Select JSON plan file" }),
  ).toBeEnabled();
  expect(screen.getByLabelText("JSON training-plan file")).toHaveAttribute(
    "accept",
    ".json,application/json",
  );
  expect(screen.queryByText("CSV or Excel.", { exact: false })).toBeNull();
  expect(document.querySelector('input[accept*=".xlsx"]')).toBeNull();
  expect(
    screen.getByRole("heading", { name: "Import FIT activities" }),
  ).toBeVisible();
  expect(screen.getByRole("heading", { name: "Garmin Connect" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Export portable backup" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "Inspect portable backup" }),
  ).toBeDisabled();
  expect(
    screen.getByText("Portable export uses the Windows app."),
  ).toBeVisible();
  fireEvent.change(screen.getByLabelText("JSON training-plan file"), {
    target: { files: [{ name: "coach.pdf", size: 4, arrayBuffer: vi.fn() }] },
  });
  await screen.findByRole("alert");
  const { preview } = await syntheticDraft();
  fireEvent.change(screen.getByLabelText("JSON training-plan file"), {
    target: {
      files: [
        {
          name: "synthetic.json",
          size: preview.bytes.length,
          arrayBuffer: async () => Uint8Array.from(preview.bytes).buffer,
        },
      ],
    },
  });
  await screen.findByText("Validation preview");
  await waitFor(() => expect(screen.getByText(/Plan validated/)).toBeVisible());
  expect(screen.getByRole("button", { name: "Save as draft" })).toBeDisabled();
  expect(values.get(STORAGE_KEY)).toBe(raw);
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(storage.removeItem).not.toHaveBeenCalled();
  expect(await new BrowserRepository(storage).load()).toEqual(legacy);
  expect(parseBackup(serializeBackup(legacy))).toEqual(legacy);
});

it("previews a verified portable backup without changing the current journal", async () => {
  vi.spyOn(portableBackup, "portableBackupAvailable").mockReturnValue(true);
  const inspect = vi
    .spyOn(portableBackup, "previewPortableBackup")
    .mockResolvedValueOnce({
      archiveVersion: 1,
      snapshotVersion: 7,
      databaseBytes: 65536,
      fitFiles: 2,
      planFiles: 1,
      garminReceipts: 1,
      raceCount: 0,
      shoeCount: 4,
    })
    .mockResolvedValueOnce(null);
  const raw = serializeBackup(createInitialData());
  const storage = {
    getItem: (key: string) => (key === STORAGE_KEY ? raw : null),
    setItem: vi.fn(),
    removeItem: vi.fn(),
  };
  render(
    <AppProvider repository={new BrowserRepository(storage)}>
      <DataScreen />
    </AppProvider>,
  );

  const button = screen.getByRole("button", {
    name: "Inspect portable backup",
  });
  button.focus();
  expect(button).toHaveFocus();
  fireEvent.click(button);
  const preview = await screen.findByRole("region", {
    name: "Portable backup preview",
  });
  expect(preview).toHaveTextContent("Original FIT files: 2");
  expect(preview).toHaveTextContent("Race records: 0");
  expect(preview).toHaveTextContent("Shoes: 4");
  expect(preview).toHaveTextContent("Original plan files: 1");
  expect(preview).toHaveTextContent("Garmin provenance receipts: 1");
  expect(screen.getByText("Portable backup verified.")).toBeVisible();

  fireEvent.click(button);
  await waitFor(() => expect(button).toBeEnabled());
  expect(inspect).toHaveBeenCalledTimes(2);
  expect(
    screen.queryByRole("region", { name: "Portable backup preview" }),
  ).not.toBeInTheDocument();
  expect(storage.setItem).not.toHaveBeenCalled();
  expect(storage.removeItem).not.toHaveBeenCalled();
});
