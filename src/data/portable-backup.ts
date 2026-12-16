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
