import { useEffect, useRef, useState, type PropsWithChildren } from "react";
import {
  cancelPortableRestore,
  commitPortableRestore,
  portableBackupAvailable,
  portableProfileStatus,
  preparePortableRestore,
  startPortableProfile,
  type PortableProfileStatus,
  type RestoreCandidate,
} from "../data/portable-backup";
import { PortableBackupDetails } from "./PortableBackupDetails";

type Action = "start" | "choose" | "cancel" | "restore";
type Stage = PortableProfileStatus | "checking" | "unavailable" | "restored";

function recoveryMessage(error: unknown) {
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }
  return "The journal could not be opened. Verify the backup or check local storage.";
}

export function PortableStartup({ children }: PropsWithChildren) {
  return portableBackupAvailable() ? (
    <NativeStartup>{children}</NativeStartup>
  ) : (
    children
  );
}

function NativeStartup({ children }: PropsWithChildren) {
  const [stage, setStage] = useState<Stage>("checking");
  const [candidate, setCandidate] = useState<RestoreCandidate | null>(null);
  const [pending, setPending] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    portableProfileStatus().then(
      (status) => {
        if (active) setStage(status);
      },
      (failure: unknown) => {
        if (active) {
          setError(recoveryMessage(failure));
          setStage("unavailable");
        }
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  function retryProfile() {
    setError("");
    setStage("checking");
    setAttempt((previous) => previous + 1);
  }

  async function run(action: Action) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(action);
    setError("");
    try {
      if (action === "start") {
        await startPortableProfile();
        setStage("existing");
      } else if (action === "choose") {
        setCandidate(await preparePortableRestore());
      } else if (action === "cancel") {
        await cancelPortableRestore();
        setCandidate(null);
      } else if (candidate) {
        await commitPortableRestore(candidate.ticket);
        setCandidate(null);
        setStage("restored");
      }
    } catch (failure) {
      if (action === "restore" || action === "start") {
        setCandidate(null);
        // Publication may have succeeded before verification or IPC failed.
        // Never reuse first-run controls or claim success on a lost reply.
        const status = await portableProfileStatus().catch(() => null);
        setStage(
          status === "empty" || status === "interruptedRestore"
            ? status
            : "unavailable",
        );
      }
      setError(recoveryMessage(failure));
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  }

  if (stage === "existing") return children;
  if (stage === "checking") {
    return (
      <p className="loading" role="status">
        Checking local journal storage…
      </p>
    );
  }

  return (
    <main className="screen">
      <section className="panel" aria-labelledby="portable-startup-title">
        <h1 id="portable-startup-title">Open your journal</h1>
        {stage === "restored" && (
          <>
            <p role="status">Portable backup restored and verified.</p>
            <button
              className="button primary"
              onClick={() => setStage("existing")}
            >
              Open restored journal
            </button>
          </>
        )}
        {stage === "unavailable" && (
          <button className="button secondary" onClick={retryProfile}>
            Retry checking storage
          </button>
        )}
        {!candidate &&
          (stage === "empty" || stage === "interruptedRestore") && (
            <>
              {stage === "interruptedRestore" && (
                <p>Choose the same backup to resume the interrupted restore.</p>
              )}
              {stage === "empty" && (
                <button
                  className="button primary"
                  onClick={() => void run("start")}
                  disabled={pending !== null}
                >
                  Start a new journal
                </button>
              )}
              <button
                className="button secondary"
                onClick={() => void run("choose")}
                disabled={pending !== null}
              >
                Choose portable backup
              </button>
            </>
          )}
        {candidate && (
          <>
            <PortableBackupDetails preview={candidate.preview} />
            <button
              className="button primary"
              onClick={() => void run("restore")}
              disabled={pending !== null}
            >
              Restore into this profile
            </button>
            <button
              className="button secondary"
              onClick={() => void run("cancel")}
              disabled={pending !== null}
            >
              Cancel restore
            </button>
          </>
        )}
        {pending === "choose" && <p role="status">Checking the backup…</p>}
        {pending === "restore" && (
          <p role="status">Restoring and verifying the journal…</p>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </main>
  );
}
