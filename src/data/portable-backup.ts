import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";

const outcome = z.discriminatedUnion("status", [
  z
    .object({ contractVersion: z.literal(1), status: z.literal("cancelled") })
    .strict(),
  z
    .object({
      contractVersion: z.literal(1),
      status: z.literal("saved"),
      path: z.string().min(1),
    })
    .strict(),
]);

export function portableBackupAvailable(): boolean {
  return "__TAURI_INTERNALS__" in globalThis;
}

export async function exportPortableBackup() {
  if (!portableBackupAvailable())
    throw new Error("Portable export uses the Windows app.");
  const response = await invoke("save_portable_backup", {
    request: { contractVersion: 1 },
  });
  return outcome.parse(response);
}

const preview = z
  .object({
    archiveVersion: z.literal(1),
    snapshotVersion: z.union([z.literal(4), z.literal(5), z.literal(7)]),
    databaseBytes: z.number().int().positive(),
    fitFiles: z.number().int().nonnegative(),
    planFiles: z.number().int().nonnegative(),
    garminReceipts: z.number().int().nonnegative(),
  })
  .strict();

export type PortableBackupPreview = z.infer<typeof preview>;

export async function previewPortableBackup() {
  if (!portableBackupAvailable())
    throw new Error("Portable backup verification uses the Windows app.");
  const response = await invoke("preview_portable_backup", {
    request: { contractVersion: 1 },
  });
  return preview.nullable().parse(response);
}
