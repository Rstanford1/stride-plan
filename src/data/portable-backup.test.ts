import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { createInitialData } from "../domain/seed";
import {
  preparePortableRestore,
  previewPortableBackup,
} from "./portable-backup";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it("discards the preview ticket if the archived journal fails the saved-data validator", async () => {
  vi.mocked(invoke)
    .mockResolvedValueOnce({
      ticket: "b607d792-3b14-4328-9e5d-292c077e61eb",
      preview: {
        archiveVersion: 1,
        snapshotVersion: 4,
        databaseBytes: 65536,
        fitFiles: 0,
        planFiles: 0,
        garminReceipts: 0,
      },
      snapshot: JSON.stringify({ ...createInitialData(), sessions: [{}] }),
    })
    .mockResolvedValueOnce(undefined);

  await expect(preparePortableRestore()).rejects.toMatchObject({
    kind: "corrupted",
  });
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke).toHaveBeenLastCalledWith("cancel_portable_restore", {
    request: { contractVersion: 1 },
  });
});

it("counts archived records for inspection and restore without exposing the journal", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  try {
    const preview = {
      archiveVersion: 1,
      snapshotVersion: 4,
      databaseBytes: 65536,
      fitFiles: 0,
      planFiles: 0,
      garminReceipts: 0,
    };
    const data = createInitialData();
    const ticket = "b607d792-3b14-4328-9e5d-292c077e61eb";
    const race = {
      id: "race",
      date: "2026-11-01",
      name: "Park",
      distance: 5,
      unit: "km",
    };
    const snapshot = JSON.stringify({ ...data, races: [race] });
    vi.mocked(invoke)
      .mockResolvedValueOnce({ preview, snapshot })
      .mockResolvedValueOnce({ ticket, preview, snapshot })
      .mockResolvedValueOnce({ preview, snapshot: JSON.stringify(data) });
    const expected = { ...preview, raceCount: 1, shoeCount: 2 };
    expect(await previewPortableBackup()).toEqual(expected);
    expect(await preparePortableRestore()).toEqual({
      ticket,
      preview: expected,
    });
    expect(await previewPortableBackup()).toEqual({
      ...expected,
      raceCount: 0,
    });
    vi.mocked(invoke)
      .mockResolvedValueOnce({
        ticket,
        preview: { ...preview, snapshotVersion: 7 },
        snapshot,
      })
      .mockResolvedValueOnce(undefined);
    await expect(preparePortableRestore()).rejects.toThrow();
    expect(invoke).toHaveBeenLastCalledWith("cancel_portable_restore", {
      request: { contractVersion: 1 },
    });
  } finally {
    vi.unstubAllGlobals();
  }
});
