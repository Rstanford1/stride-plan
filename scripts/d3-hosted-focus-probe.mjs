import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { access, mkdir, readFile, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium, expect } from "@playwright/test";

assert.equal(process.platform, "win32");
assert.equal(process.env.CI, "true");
assert.equal(process.env.RUNNER_ENVIRONMENT, "github-hosted");

const identifier = "com.strideplan.d3i09test";
const product = "Stride Plan D3 I09 Acceptance";
const binaryName = "stride-plan-d3-i09-acceptance";
const port = 9228;
const manifest = JSON.parse(
  await readFile(
    join(process.env.RUNNER_TEMP, "d3-package", "build-manifest.json"),
    "utf8",
  ),
);
assert.equal(manifest.sourceCommit, process.env.D3_SOURCE_SHA);
assert.match(manifest.sourceCommit, /^[a-f0-9]{40}$/);
assert.equal(manifest.identifier, identifier);
assert.equal(manifest.productName, product);
assert.equal(manifest.binaryName, binaryName);
assert.equal(manifest.credentialTarget, identifier + "/garmin-personal-api/v1");
assert.equal(manifest.webviewProbe, "loopback-9228");

const roaming = await realpath(process.env.APPDATA);
const local = await realpath(process.env.LOCALAPPDATA);
const config = join(roaming, identifier);
const profile = join(local, identifier);
const database = join(config, "stride-plan.db");
const executable = join(local, product, binaryName + ".exe");
const hash = (bytes) =>
  createHash("sha256").update(bytes).digest("hex").toUpperCase();
assert.equal(hash(await readFile(executable)), manifest.binarySha256);
for (const path of [config, profile]) {
  await assert.rejects(access(path), { code: "ENOENT" });
}

function windows(command) {
  return execFileSync(
    "pwsh",
    ["-NoProfile", "-NonInteractive", "-Command", command],
    { encoding: "utf8", timeout: 10000 },
  ).trim();
}

const listeners = () =>
  windows(
    "Get-NetTCPConnection -State Listen | Where-Object LocalPort -EQ " +
      port +
      " | ForEach-Object LocalAddress",
  )
    .split(/\s+/)
    .filter(Boolean);
const artifacts = join(process.env.RUNNER_TEMP, "d3-native-synthetic");
await mkdir(artifacts);
let child;

async function launch(mode = "existing") {
  assert.deepEqual(
    listeners(),
    [],
    "The diagnostic port must be free before launch.",
  );
  const { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: ignored, ...env } =
    process.env;
  child = spawn(executable, [], { env, stdio: "ignore", windowsHide: true });
  const started = once(child, "spawn");
  await started;
  let browser;
  let lastError;
  for (let attempt = 0; attempt < 25; attempt++) {
    if (child.exitCode !== null)
      throw new Error("Isolated app exited: " + child.exitCode);
    try {
      browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, {
        timeout: 1500,
      });
      break;
    } catch (error) {
      lastError = error;
      await delay(400);
    }
  }
  if (!browser) {
    throw new Error(
      "Isolated WebView attachment failed. Listening addresses: " +
        JSON.stringify(listeners()),
      { cause: lastError },
    );
  }
  const addresses = listeners();
  assert(
    addresses.length &&
      addresses.every((address) => ["127.0.0.1", "::1"].includes(address)),
    "A non-loopback listener is unsafe.",
  );
  const contexts = browser.contexts();
  assert.equal(contexts.length, 1);
  await contexts[0].route(/^https?:/, (route) => {
    const host = new URL(route.request().url()).hostname;
    return ["tauri.localhost", "ipc.localhost"].includes(host)
      ? route.continue()
      : route.abort();
  });
  await expect.poll(() => contexts[0].pages().length).toBe(1);
  const pages = contexts[0].pages();
  assert.equal(pages.length, 1);
  const [page] = pages;
  await page.waitForURL(
    /^(https?:\/\/tauri\.localhost|tauri:\/\/localhost)(?:\/|$)/,
    { waitUntil: "domcontentloaded", timeout: 15_000 },
  );
  assert.equal(
    await page.evaluate(() => "__TAURI_INTERNALS__" in window),
    true,
  );
  try {
    if (mode === "restore") {
      await expect(
        page.getByRole("button", { name: "Choose portable backup" }),
      ).toBeVisible();
    } else {
      if (mode === "new") {
        const start = page.getByRole("button", { name: "Start a new journal" });
        await start.focus();
        await expect(start).toBeFocused();
        await start.press("Enter");
      }
      await expect(
        page.getByRole("navigation", { name: "Main navigation" }),
      ).toBeVisible();
    }
  } catch (error) {
    // These fixed labels and file-presence flags contain no journal data.
    const state = await page.evaluate(() => {
      const text = document.getElementById("root")?.textContent ?? "";
      return {
        hasContent: text.trim().length > 0,
        checking: text.includes("Checking local journal storage"),
        unavailable: text.includes("Retry checking storage"),
        openJournal: text.includes("Open your journal"),
        interrupted: text.includes("resume the interrupted restore"),
        storageError: text.includes(
          "Local plan and journal storage is unavailable",
        ),
        navigation: Boolean(
          document.querySelector('nav[aria-label="Main navigation"]'),
        ),
      };
    });
    const databasePresent = await access(database).then(
      () => true,
      () => false,
    );
    const statusResult = await page.evaluate(async () => {
      const expected = new Set(["empty", "existing", "interruptedRestore"]);
      try {
        const result = await window.__TAURI_INTERNALS__.invoke(
          "portable_profile_status",
          { request: { contractVersion: 1 } },
        );
        if (expected.has(result)) return result;
        return typeof result === "string" &&
          expected.has(result.replace(/^"|"$/g, ""))
          ? "quoted-status"
          : "unexpected-" + typeof result;
      } catch (failure) {
        const codes = new Set([
          "storage",
          "unsupported",
          "portable_restore_profile",
          "portable_restore_not_empty",
        ]);
        if (failure && codes.has(failure.code)) return failure.code;
        const message =
          typeof failure === "string" ? failure.toLowerCase() : "";
        if (message.includes("not found")) return "command-not-found";
        if (message.includes("not allowed") || message.includes("denied"))
          return "command-denied";
        if (message.includes("invalid args")) return "invalid-args";
        return "failed-" + typeof failure;
      }
    });
    console.error("Isolated startup state", {
      mode,
      databasePresent,
      statusResult,
      ...state,
    });
    throw error;
  }
  console.log("Isolated packaged Tauri renderer attached over loopback.");
  return page;
}

const runDialogAutomation = promisify(execFile);

async function chooseBackup(mode, archivePath) {
  // Playwright routes the WebView's loopback IPC on this event loop.
  // Keep it available while the native dialog opens and waits for input.
  const { stdout } = await runDialogAutomation(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-STA",
      "-File",
      fileURLToPath(new URL("./d3-hosted-focus-editor.ps1", import.meta.url)),
      "-AppProcessId",
      String(child.pid),
      "-Mode",
      mode,
      "-ArchivePath",
      archivePath,
    ],
    { encoding: "utf8", timeout: 35000, windowsHide: true },
  );
  console.log(stdout.trim());
}

async function closeApp() {
  const exiting = once(child, "exit", { signal: AbortSignal.timeout(15000) });
  windows(
    "$p = Get-Process -Id " +
      child.pid +
      " -ErrorAction Stop; if (-not $p.CloseMainWindow()) { throw 'Test window did not close' }",
  );
  assert.deepEqual(await exiting, [0, null]);
  child = undefined;
}

try {
  await launch("new");
  await closeApp();
  const page = await launch();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: /^Settings,/ })
    .click();
  const archive = join(artifacts, "portable-recovery.zip");
  await assert.rejects(access(archive), { code: "ENOENT" });
  await page.getByRole("button", { name: "Export portable backup" }).click();
  try {
    await chooseBackup("Save", archive);
  } catch (error) {
    console.error(error.stdout ?? "");
    console.error(error.stderr ?? "");
    throw error;
  }
  await expect(
    page.getByRole("status").filter({ hasText: "Verified backup saved" }),
  ).toBeVisible({ timeout: 15000 });
  assert.equal(await realpath(archive), resolve(archive));
  assert.deepEqual(
    (await readFile(archive)).subarray(0, 4),
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  );
  console.log(
    "D3 hosted disposable fixture created the verified ZIP at the exact synthetic path.",
  );
  await closeApp();
} finally {
  if (child?.exitCode === null) child.kill();
}
