import { Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppData } from "../data/app-context";
import { runFitImportBatch } from "../data/fit-import-controller";
import { createFitSourceStore } from "../data/fit-source-store";
import { FitFileParserDecoder } from "../domain/fit-decoder";
import type { FitImportBatch } from "../domain/types";

function summarize(batch: FitImportBatch): string {
  const count = (status: FitImportBatch["sourceResults"][number]["status"]) =>
    batch.sourceResults.filter((item) => item.status === status).length;
  const decoded = count("decoded");
  const duplicates = count("exact-duplicate");
  const failed = count("failed");
  const cancelled = count("cancelled");
  return [
    decoded && `${decoded} ready to review`,
    duplicates && `${duplicates} exact duplicate(s) skipped`,
    failed && `${failed} failed`,
    cancelled && `${cancelled} cancelled`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function FitImportPicker({
  onReview,
  onBusyChange,
}: {
  onReview?: (activityId: string) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { beginFitImportBatch } = useAppData();
  const input = useRef<HTMLInputElement>(null);
  const inFlight = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<{
    completed: number;
    total: number;
  }>();
  const [stopping, setStopping] = useState(false);
  const [outcome, setOutcome] = useState<{
    message: string;
    activityId?: string;
    failures?: string[];
  }>();

  useEffect(
    () => () => {
      inFlight.current?.abort();
      inFlight.current = null;
    },
    [],
  );

  async function importFiles(files: File[]) {
    if (!files.length || inFlight.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setProgress({ completed: 0, total: files.length });
    setOutcome(undefined);
    onBusyChange?.(true);
    try {
      const pending = beginFitImportBatch();
      const result = await runFitImportBatch({
        files: files.map((file) => ({
          name: file.name,
          loadBytes: async () => new Uint8Array(await file.arrayBuffer()),
        })),
        existingSources: pending.existingSources,
        decoder: new FitFileParserDecoder(),
        sourceStore: createFitSourceStore(),
        createdAt: new Date().toISOString(),
        signal: controller.signal,
        onProgress: (completed, total) => {
          if (inFlight.current === controller)
            setProgress({ completed, total });
        },
      });
      const committed = pending.commitFitImportBatch(result);
      if (inFlight.current !== controller) return;
      if (!committed) {
        setOutcome({
          message:
            "FIT import was not added because local data was replaced or is unavailable. Choose the files again to import into the current data.",
        });
        return;
      }
      setOutcome({
        message: summarize(committed),
        activityId: committed.sourceResults.find(
          (item) => item.status === "decoded",
        )?.activityIds[0],
        failures: committed.sourceResults.flatMap((item, index) =>
          item.status === "failed"
            ? [
                `${files[index].name}: ${item.errorMessage ?? "The FIT file could not be read."}`,
              ]
            : [],
        ),
      });
    } catch {
      if (inFlight.current === controller)
        setOutcome({
          message:
            "The import could not finish. Choose the files to try again.",
        });
    } finally {
      if (inFlight.current === controller) {
        inFlight.current = null;
        setProgress(undefined);
        setStopping(false);
        onBusyChange?.(false);
      }
    }
  }

  const activityId = outcome?.activityId;
  return (
    <>
      <button
        type="button"
        className="button secondary"
        disabled={progress !== undefined}
        onClick={() => input.current?.click()}
      >
        <Upload size={17} aria-hidden="true" /> Choose FIT files
      </button>
      <input
        ref={input}
        hidden
        type="file"
        aria-label="Choose FIT files"
        accept=".fit"
        multiple
        disabled={progress !== undefined}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          void importFiles(files);
        }}
      />
      {(progress || outcome) && (
        <div className="fit-import-progress">
          <p role="status">
            {progress
              ? `${stopping ? "Stopping. " : ""}Processed ${progress.completed} of ${progress.total} files.`
              : outcome?.message}
          </p>
          {progress && (
            <button
              type="button"
              className="text-button"
              disabled={stopping}
              onClick={() => {
                inFlight.current?.abort();
                setStopping(true);
              }}
            >
              Stop after current file
            </button>
          )}
          {!!outcome?.failures?.length && (
            <ul>
              {outcome.failures.map((failure, index) => (
                <li key={index}>{failure}</li>
              ))}
            </ul>
          )}
          {onReview && activityId && (
            <button
              type="button"
              className="button secondary"
              onClick={() => onReview(activityId)}
            >
              Review imported activities
            </button>
          )}
        </div>
      )}
    </>
  );
}
