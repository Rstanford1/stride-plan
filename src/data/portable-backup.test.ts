import { invoke } from "@tauri-apps/api/core";
import { afterEach, expect, it, vi } from "vitest";
import { createInitialData } from "../domain/seed";
import { preparePortableRestore } from "./portable-backup";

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
