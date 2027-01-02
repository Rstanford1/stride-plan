import { invoke } from "@tauri-apps/api/core";
import { z } from "zod";
import {
  parseSnapshotJson,
  validateSnapshot,
} from "../domain/snapshot-validation";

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

// Display history only. Never use this path to authorize reading or writing a file.
const exportKey = "stride-plan:last-portable-export:v1";
const receipt = z
  .object({ path: z.string().min(1), savedAt: z.iso.datetime() })
  .strict();

export function lastPortableExport() {
  try {
    return receipt.safeParse(
      JSON.parse(localStorage.getItem(exportKey) ?? "null"),
    ).data;
  } catch {
    return undefined;
  }
}

export function rememberPortableExport(path: string) {
  const record = { path, savedAt: new Date().toISOString() };
  try {
    localStorage.setItem(exportKey, JSON.stringify(record));
    return { record, remembered: true };
  } catch {
    return { record, remembered: false };
  }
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

function verifiedPreview(checked: z.infer<typeof checkedPreview>) {
  const data = parseSnapshotJson(checked.snapshot);
  validateSnapshot(data);
  const records = z
    .object({
      schemaVersion: z.literal(checked.preview.snapshotVersion),
      shoes: z.array(z.unknown()),
      races: z.array(z.unknown()).optional(),
    })
    .parse(data);
  return {
    ...checked.preview,
    shoeCount: records.shoes.length,
    raceCount: records.races?.length ?? 0,
  };
}

export type PortableBackupPreview = ReturnType<typeof verifiedPreview>;

export async function previewPortableBackup() {
  if (!portableBackupAvailable())
    throw new Error("Portable backup verification uses the Windows app.");
  const response = await invoke("preview_portable_backup", {
    request: { contractVersion: 1 },
  });
  const checked = checkedPreview.nullable().parse(response);
  if (!checked) return null;
  return verifiedPreview(checked);
}

const profile = z.enum(["existing", "empty", "interruptedRestore"]);
const checkedPreview = z.object({ preview, snapshot: z.string() }).strict();
const candidate = checkedPreview.extend({ ticket: z.string().uuid() });

export type PortableProfileStatus = z.infer<typeof profile>;
export type RestoreCandidate = {
  ticket: string;
  preview: PortableBackupPreview;
};

export async function portableProfileStatus() {
  return profile.parse(
    await invoke("portable_profile_status", {
      request: { contractVersion: 1 },
    }),
  );
}

export async function startPortableProfile() {
  await invoke("start_portable_profile", { request: { contractVersion: 1 } });
}

export async function preparePortableRestore() {
  const response = await invoke("prepare_portable_restore", {
    request: { contractVersion: 1 },
  });
  if (response === null) return null;
  try {
    const checked = candidate.parse(response);
    return { ticket: checked.ticket, preview: verifiedPreview(checked) };
  } catch (failure) {
    await cancelPortableRestore().catch(() => undefined);
    throw failure;
  }
}

export async function cancelPortableRestore() {
  await invoke("cancel_portable_restore", { request: { contractVersion: 1 } });
}

export async function commitPortableRestore(ticket: string) {
  await invoke("commit_portable_restore", {
    request: { contractVersion: 1, ticket },
  });
}
