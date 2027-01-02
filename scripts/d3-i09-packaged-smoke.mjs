import assert from "node:assert/strict";
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  access,
  copyFile,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
} from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { chromium, expect } from "@playwright/test";
import { createFitFixture } from "../src/test/fit-fixture.ts";
import {
  assertIntegratedSnapshot,
  checkpointManualTitle,
  dailyUseFixture,
  importActivateAndRearrange,
  reviewAndCorrectFit,
} from "./d3-i09-daily-use.mjs";

assert.equal(process.platform, "win32");
const vm = process.env.RUNNER_ENVIRONMENT === "stride-virtualbox";
if (vm) {
  execFileSync("powershell.exe", [
    "-NoProfile",
    "-NonInteractive",
    "-File",
    fileURLToPath(new URL("./d3-check-vm.ps1", import.meta.url)),
  ]);
} else {
  assert.equal(process.env.CI, "true");
  assert.equal(process.env.RUNNER_ENVIRONMENT, "github-hosted");
}

const identifier = "com.strideplan.d3i09test";
const product = "Stride Plan D3 I09 Acceptance";
const binaryName = "stride-plan-d3-i09-acceptance";
const port = 9228;
const integrated = process.env.D3_FIRST_CANDIDATE === "true";
if (process.env.GITHUB_HEAD_REF === "codex/first-windows-candidate")
  assert.equal(integrated, true);
const fixture = integrated
  ? dailyUseFixture(
      await readFile(
        new URL(
          "../src/domain/__fixtures__/training-plan/valid-1.2-40.json",
          import.meta.url,
        ),
      ),
      new Date(),
    )
  : null;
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
    vm ? "powershell.exe" : "pwsh",
    ["-NoProfile", "-NonInteractive", "-Command", command],
    {
      encoding: "utf8",
      timeout: vm && command.startsWith("Get-NetTCPConnection") ? 60000 : 10000,
    },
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
const syntheticFit = Buffer.from(
  createFitFixture(fixture ? { start: fixture.fitStart } : undefined),
);
const fitName = "synthetic-native-recovery.fit";
const fitHash = hash(syntheticFit).toLowerCase();
const fitPath = join(
  profile,
  "fit-sources",
  fitHash.slice(0, 2),
  fitHash + ".fit",
);
const artifacts = join(process.env.RUNNER_TEMP, "d3-native-synthetic");
await mkdir(artifacts);
const previewTemp = join(artifacts, "restore-temp");
await mkdir(previewTemp);
let child;
let stage = "launch";

async function launch(mode = "existing") {
  assert.deepEqual(
    listeners(),
    [],
    "The diagnostic port must be free before launch.",
  );
  const { WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: ignored, ...env } =
    process.env;
  if (mode === "restore" && integrated) env.TMP = env.TEMP = previewTemp;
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
      fileURLToPath(new URL("./d3-choose-native-backup.ps1", import.meta.url)),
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

async function checkOwnedFile(file) {
  assert.equal(
    await realpath(file),
    resolve(file),
    "The test file resolves outside its expected path.",
  );
}

async function readSnapshot() {
  await checkOwnedFile(database);
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    // The running app may still hold the write lock when the import status changes.
    db.exec("PRAGMA busy_timeout = 1000");
    assert.equal(
      db.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
    return JSON.parse(
      db.prepare("SELECT payload FROM app_state WHERE id = 1").get().payload,
    );
  } finally {
    db.close();
  }
}

async function snapshot() {
  assert.equal(child, undefined);
  return readSnapshot();
}

async function verifyActivePlanSource() {
  if (!fixture) return;
  assert.equal(child, undefined);
  await checkOwnedFile(database);
  const db = new DatabaseSync(database, { readOnly: true });
  try {
    const rows = db
      .prepare(
        "SELECT source_hash, payload FROM active_plan_records WHERE record_kind = 'activation'",
      )
      .all();
    assert.equal(rows.length, 1);
    const activation = JSON.parse(rows[0].payload);
    assert.equal(activation.effectiveDate, fixture.effectiveDate);
    assert.deepEqual(
      Buffer.from(activation.sourceBase64, "base64"),
      fixture.planBytes,
    );
    assert.equal(rows[0].source_hash.toUpperCase(), hash(fixture.planBytes));
  } finally {
    db.close();
  }
}

async function copyDatabase(source, target) {
  assert.equal(child, undefined);
  await checkOwnedFile(source);
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    await backup(db, target);
  } finally {
    db.close();
  }
}

async function openEntry(page) {
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: /^Training,/ })
    .click();
  await page.getByRole("combobox", { name: "Week" }).selectOption("1");
  const row = page
    .getByRole("table", { name: "Week 1 schedule" })
    .getByRole("row", {
      name: integrated ? new RegExp(checkpointManualTitle) : /Nov 3/,
    });
  await row.getByRole("button", { name: /^Log result/ }).click();
  return page.getByRole("dialog");
}

async function saveEntry(dialog) {
  await dialog.getByRole("button", { name: "Review entry" }).click();
  await dialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(dialog).toBeHidden();
}

function activity(data, revision, note) {
  assert.equal(data.schemaVersion, 7);
  if (!integrated) assert.equal(data.logicalActivities.activities.length, 1);
  const manualRuns = data.logicalActivities.activities.filter((item) =>
    item.versions[0].sources.some((source) => source.kind === "manual"),
  );
  assert.equal(manualRuns.length, 1);
  const run = manualRuns[0];
  assert.equal(run.versions.length, revision);
  assert.equal(run.versions.at(-1).recorded.distanceMiles, 4.5);
  assert.equal(run.versions.at(-1).recorded.note, note);
  const receipt = data.logicalActivities.commands
    .filter((command) => command.receipt.logicalActivityId === run.id)
    .at(-1)?.receipt;
  assert.equal(receipt?.committedRevision, revision);
  return run;
}

try {
  let page = await launch("new");
  if (fixture) {
    stage = "integrated plan activation, Today, Training and rearrangement";
    await checkOwnedFile(database);
    const db = new DatabaseSync(database, { readOnly: true });
    try {
      const nativeDate = db
        .prepare("SELECT date('now','localtime') AS today")
        .get().today;
      assert.equal(
        fixture.effectiveDate,
        nativeDate,
        "The acceptance scenario must use the native local date.",
      );
      console.log(
        "Synthetic plan effective date matches native date " + nativeDate + ".",
      );
    } finally {
      db.close();
    }
    await importActivateAndRearrange(page, fixture);
  }
  stage = "confirmation";
  let dialog = await openEntry(page);
  await dialog.getByRole("spinbutton", { name: /Actual distance/ }).fill("4.5");
  await dialog.getByRole("textbox", { name: /^Duration/ }).fill("42:21");
  await dialog
    .getByRole("combobox", { name: /^Shoes/ })
    .selectOption("shoe-daily-trainer");
  await saveEntry(dialog);
  await closeApp();
  const original = activity(await snapshot(), 1, null);
  await verifyActivePlanSource();
  console.log("Manual confirmation and receipt persisted.");

  stage = "restart and correction";
  page = await launch();
  dialog = await openEntry(page);
  await expect(
    dialog.getByRole("spinbutton", { name: /Actual distance/ }),
  ).toHaveValue("4.5");
  await dialog
    .getByRole("textbox", { name: /^Note/ })
    .fill("synthetic correction");
  await dialog
    .getByRole("combobox", { name: /^Shoes/ })
    .selectOption("shoe-workout");
  await saveEntry(dialog);
  const navigation = page.getByRole("navigation", { name: "Main navigation" });
  await navigation.getByRole("button", { name: /^Shoes,/ }).click();
  await expect(
    page.getByRole("button", { name: /Daily trainer/ }),
  ).toContainText("0 mi");
  await expect(
    page.getByRole("button", { name: /Workout shoe/ }),
  ).toContainText("4.5 mi");

  stage = "shoe and race entry without duplicate activity credit";
  const prior = await readSnapshot();
  await page.getByRole("button", { name: "Add shoe" }).click();
  const shoeDialog = page.getByRole("dialog", { name: "Add shoe" });
  await shoeDialog.getByLabel("Model").fill("Synthetic road pair");
  await shoeDialog.getByRole("button", { name: "Save shoe" }).click();
  await expect(shoeDialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: /Synthetic road pair/ }),
  ).toContainText("0 mi");
  await navigation.getByRole("button", { name: /^Analytics,/ }).click();
  await page.getByRole("button", { name: "Performance", exact: true }).click();
  await page.getByRole("button", { name: "Add race" }).click();
  const raceDialog = page.getByRole("dialog", { name: "Add race" });
  await raceDialog.getByLabel("Race name").fill("Synthetic road race");
  await raceDialog
    .getByLabel("Race date")
    .fill(original.versions[0].assignedDate);
  await raceDialog.getByLabel("Distance").fill("4.5");
  await raceDialog.getByLabel("Unit").selectOption("mi");
  await raceDialog.getByLabel("Chip time").fill("42:15");
  await raceDialog.getByLabel("Gun time").fill("42:25");
  await raceDialog.getByLabel("Activity (optional)").selectOption(original.id);
  await raceDialog
    .getByRole("checkbox", { name: "Confirm activity link" })
    .check();
  await raceDialog.getByRole("button", { name: "Save race" }).click();
  await expect(raceDialog).toBeHidden();
  const entered = await readSnapshot();
  assert.equal(entered.races.length, 1);
  assert.equal(entered.races[0].activityId, original.id);
  assert.equal(entered.races[0].chipSeconds, 2535);
  assert.equal(entered.races[0].gunSeconds, 2545);
  assert.deepEqual(entered.logicalActivities, prior.logicalActivities);
  assert.deepEqual(entered.shoes.slice(0, -1), prior.shoes);
  assert.equal(entered.shoes.length, prior.shoes.length + 1);
  assert.equal(entered.shoes.at(-1).isDefault, false);
  assert.equal(entered.shoes.at(-1).mileageMiles, 0);

  stage = "synthetic FIT source preservation";
  await navigation.getByRole("button", { name: /^Settings,/ }).click();
  await page.locator('input[type="file"][accept=".fit"]').setInputFiles({
    name: fitName,
    mimeType: "application/octet-stream",
    buffer: syntheticFit,
  });
  await expect(
    page.getByRole("status").filter({ hasText: "1 ready to review" }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      (await readSnapshot()).fitSources.map((source) => source.sourceHash),
    )
    .toEqual([fitHash]);
  if (integrated) {
    stage = "integrated FIT review, confirmation and correction";
    await reviewAndCorrectFit(page, fitName, fixture);
  }
  await closeApp();
  const baseline = await snapshot();
  assert.deepEqual(baseline.races, entered.races);
  assert.deepEqual(baseline.shoes.at(-1), entered.shoes.at(-1));
  if (integrated) assertIntegratedSnapshot(baseline, fitHash, fixture);
  await verifyActivePlanSource();
  const corrected = activity(baseline, 2, "synthetic correction");
  assert.equal(corrected.id, original.id);
  assert.deepEqual(corrected.confirmed, original.confirmed);
  assert.deepEqual(corrected.versions[0], original.versions[0]);
  assert.deepEqual(corrected.versions[1].sources, original.versions[0].sources);
  assert.equal(baseline.fitSources.length, 1);
  assert.equal(baseline.fitSources[0].sourceHash, fitHash);
  await checkOwnedFile(fitPath);

  stage = "complete safety copy and recovery";
  const safety = join(artifacts, "safety.sqlite");
  const savedFit = join(artifacts, basename(fitPath));
  await copyDatabase(database, safety);
  await copyFile(fitPath, savedFit);
  page = await launch();
  dialog = await openEntry(page);
  await dialog
    .getByRole("textbox", { name: /^Note/ })
    .fill("later synthetic correction");
  await saveEntry(dialog);
  await closeApp();
  activity(await snapshot(), 3, "later synthetic correction");
  await copyDatabase(database, join(artifacts, "later.sqlite"));
  await checkOwnedFile(fitPath);
  // A rename must stay on the same volume as the test profile.
  const laterFit = fitPath + ".pre-recovery";
  await assert.rejects(access(laterFit), { code: "ENOENT" });
  await rename(fitPath, laterFit);
  assert.equal(hash(await readFile(laterFit)).toLowerCase(), fitHash);
  await copyDatabase(safety, database);
  await copyFile(savedFit, fitPath);
  assert.equal(hash(await readFile(fitPath)).toLowerCase(), fitHash);
  assert.deepEqual(await snapshot(), baseline);

  page = await launch();
  dialog = await openEntry(page);
  await expect(dialog.getByRole("textbox", { name: /^Note/ })).toHaveValue(
    "synthetic correction",
  );
  await closeApp();
  assert.deepEqual(await snapshot(), baseline);
  console.log(
    "Packaged confirmation, correction, restart, single credit and SQLite/FIT recovery passed.",
  );

  stage = "packaged portable backup export";
  page = await launch();
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: /^Settings,/ })
    .click();
  const portableArchive = join(artifacts, "portable-recovery.zip");
  await page.getByRole("button", { name: "Export portable backup" }).click();
  try {
    await chooseBackup("Save", portableArchive);
  } catch (error) {
    const state = await page.evaluate(() => {
      const root = document.getElementById("root");
      return {
        preparingBackup: root?.textContent.includes(
          "Preparing and verifying the backup",
        ),
        errorPresented: Boolean(root?.querySelector('[role="alert"]')),
      };
    });
    console.error("Isolated portable export view", state);
    throw error;
  }
  await expect(
    page.getByRole("status").filter({ hasText: "Verified backup saved" }),
  ).toBeVisible({ timeout: 15_000 });
  await checkOwnedFile(portableArchive);
  const exportHistory = page.getByRole("region", {
    name: "Last verified export",
  });
  await expect(exportHistory).toContainText(basename(portableArchive));
  await expect(exportHistory.locator("time")).toHaveAttribute("datetime", /Z$/);
  const archiveBytes = await readFile(portableArchive);
  assert.deepEqual(
    archiveBytes.subarray(0, 4),
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    "The isolated export did not create a ZIP file.",
  );
  console.log("Verified portable ZIP created at the isolated path.");
  await closeApp();

  stage = "clean-profile portable restore and restart";
  // Keep both pre-restore trees on their original volumes and guard the test
  // identity before moving them. Only synthetic runner data is eligible.
  for (const path of [config, profile]) {
    await checkOwnedFile(path);
    const retained = path + ".before-portable-restore";
    await assert.rejects(access(retained), { code: "ENOENT" });
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(path, retained);
        break;
      } catch (error) {
        if (attempt === 9 || !["EPERM", "EBUSY"].includes(error.code))
          throw error;
        await delay(300);
      }
    }
  }
  page = await launch("restore");
  let choose = page.getByRole("button", { name: "Choose portable backup" });
  await choose.click();
  await chooseBackup("Open", portableArchive);
  const previewPanel = page.getByRole("region", {
    name: "Portable backup preview",
  });
  await expect(previewPanel).toContainText("Original FIT files: 1", {
    timeout: 15_000,
  });
  await expect(
    previewPanel.getByText("Race records: 1", { exact: true }),
  ).toBeVisible();
  await expect(
    previewPanel.getByText(`Shoes: ${baseline.shoes.length}`, { exact: true }),
  ).toBeVisible();
  await assert.rejects(access(database), { code: "ENOENT" });
  await page.getByRole("button", { name: "Cancel restore" }).click();
  await expect(choose).toBeVisible();
  await assert.rejects(access(database), { code: "ENOENT" });

  if (integrated) {
    const marker = join(config, "stride-plan-restore.identity");
    const expected = windows(
      "Add-Type -AssemblyName System.IO.Compression.FileSystem; " +
        "$zip = [IO.Compression.ZipFile]::OpenRead('" +
        portableArchive.replaceAll("'", "''") +
        "'); try { (Get-FileHash -Algorithm SHA256 -InputStream ($zip.GetEntry('manifest.json').Open())).Hash } finally { $zip.Dispose() }",
    ).toLowerCase();
    assert.match(expected, /^[a-f0-9]{64}$/);
    await assert.rejects(access(marker), { code: "ENOENT" });
    for (const attempt of [1, 2]) {
      stage = "interrupted portable restore " + attempt;
      await choose.click();
      await chooseBackup("Open", portableArchive);
      const commit = page.getByRole("button", {
        name: "Restore into this profile",
      });
      await expect(commit).toBeVisible({ timeout: 15000 });
      // Lose only the disposable staged SQLite copy after validation.
      // The installed app must preserve the reservation and originals.
      const files = (await readdir(previewTemp)).filter((name) =>
        /^stride-plan-preview-[a-f0-9-]+\.sqlite$/.test(name),
      );
      assert.equal(files.length, 1);
      const staged = join(previewTemp, files[0]);
      await checkOwnedFile(staged);
      await rename(staged, staged + ".interrupted");
      await commit.press("Enter");
      await expect(page.getByRole("alert")).toBeVisible({ timeout: 15000 });
      await expect(choose).toBeEnabled();
      await assert.rejects(access(database), { code: "ENOENT" });
      await checkOwnedFile(marker);
      assert.equal(await readFile(marker, "utf8"), expected);
      await checkOwnedFile(fitPath);
      assert.deepEqual(await readFile(fitPath), syntheticFit);
      await closeApp();
      page = await launch("restore");
      await expect(
        page.getByText(/resume the interrupted restore/),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Start a new journal" }),
      ).toHaveCount(0);
      choose = page.getByRole("button", { name: "Choose portable backup" });
      console.log(
        "Interrupted restore",
        attempt,
        "reopened with manifest",
        expected,
        "FIT",
        fitHash,
      );
    }
    stage = "resume interrupted portable restore";
  }

  await choose.click();
  await chooseBackup("Open", portableArchive);
  await page
    .getByRole("button", { name: "Restore into this profile" })
    .press("Enter");
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Portable backup restored and verified" }),
  ).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Open restored journal" }).click();
  dialog = await openEntry(page);
  await expect(dialog.getByRole("textbox", { name: /^Note/ })).toHaveValue(
    "synthetic correction",
  );
  await closeApp();
  assert.deepEqual(await snapshot(), baseline);
  await checkOwnedFile(fitPath);
  assert.deepEqual(await readFile(fitPath), syntheticFit);

  page = await launch();
  await closeApp();
  const restored = await snapshot();
  assert.deepEqual(restored, baseline);
  await verifyActivePlanSource();
  if (integrated) {
    assertIntegratedSnapshot(restored, fitHash, fixture);
    console.log(
      "First usable Windows candidate daily-use and recovery evidence passed.",
    );
  }
  console.log(
    "Packaged ZIP export, preview cancellation, clean-profile restore, and restart passed.",
  );
} catch (error) {
  throw new Error("Packaged verification stopped at: " + stage, {
    cause: error,
  });
} finally {
  if (child && child.exitCode === null) child.kill();
}
