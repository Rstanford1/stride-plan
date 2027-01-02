import type { PortableBackupPreview } from "../data/portable-backup";

export function PortableBackupDetails({
  preview,
}: {
  preview: PortableBackupPreview;
}) {
  return (
    <section aria-label="Portable backup preview">
      <p>
        Backup format {preview.archiveVersion} · Database format{" "}
        {preview.snapshotVersion} ·{" "}
        {new Intl.NumberFormat().format(preview.databaseBytes)} bytes
      </p>
      <ul>
        <li>Race records: {preview.raceCount}</li>
        <li>Shoes: {preview.shoeCount}</li>
        <li>Original FIT files: {preview.fitFiles}</li>
        <li>Original plan files: {preview.planFiles}</li>
        <li>Garmin provenance receipts: {preview.garminReceipts}</li>
      </ul>
    </section>
  );
}
