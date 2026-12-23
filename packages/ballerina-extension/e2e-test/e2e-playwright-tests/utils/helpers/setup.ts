/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { downloadExtensionFromMarketplace, ExtendedPage, Form, startVSCode, switchToIFrame } from "@wso2/playwright-vscode-tester";
import { test } from '@playwright/test';
import fs, { existsSync } from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import * as unzipper from 'unzipper';
import { execFileSync, execSync } from 'child_process';
import { descendants, killPids, killProcessTree, ProcessEntry } from './processTree';
import { logWindowsGuiResources } from './guiResources';
import { getWebview } from './webview';
import { BI_INTEGRATOR_LABEL, BI_WEBVIEW_NOT_FOUND_ERROR, DEFAULT_PROJECT_FOLDER_NAME, DEFAULT_PROJECT_NAME } from './constants';
import { waitForBISidebarTreeView } from './sidebar';
import { runPaletteCommand } from './palette';

/** Runtime test workspace lives under e2e-test/data (sibling of e2e-playwright-tests). */
export const dataFolder = path.join(__dirname, '..', '..', '..', 'data');
/** Template package committed with tests (minimal Ballerina project to copy). */
const emptyProjectPath = path.join(__dirname, '..', '..', 'data', 'empty_project');
export const extensionsFolder = path.join(__dirname, '..', '..', '..', '..', 'vsix');
const repoRootExtensionsFolder = path.join(__dirname, '..', '..', '..', '..', '..', '..', '..');
const vscodeVersion = '1.125.1';
const baseVsCodeProfileName = process.env.BI_E2E_PROFILE_NAME ?? `bi-test-profile-${process.pid}`;
let vscodeLaunchAttempt = 0;
// Overridable: VS Code binds a Unix socket under <resources>/settings/<profile>/Code, and macOS caps
// socket paths at 104 bytes, which a deep checkout alone exceeds. Point this at a short folder there.
export const resourcesFolder = process.env.BI_E2E_RESOURCES ?? path.join(__dirname, '..', '..', '..', 'test-resources');
const extensionsWorkRoot = path.join(resourcesFolder, 'extensions-install');
const marketplaceExtensionsFolder = path.join(extensionsWorkRoot, 'marketplace-cache');
const preExtensionId = 'WSO2.wso2-integrator';
export const newProjectPath = path.join(dataFolder, DEFAULT_PROJECT_FOLDER_NAME);
const snapshotsFolder = path.join(resourcesFolder, 'snapshots');
// Not `screenshots`: the VS Code launcher in @wso2/playwright-vscode-tester deletes
// <resources>/screenshots on every launch, so each new VS Code deleted the earlier failures' screenshots.
const screenshotsFolder = path.join(resourcesFolder, 'failure-screenshots');
export let vscode: any;
export let page: ExtendedPage;

/**
 * Updated by afterEach to indicate whether the most recently finished test in
 * this worker failed/timed out/was interrupted. Currently informational —
 * the global afterAll in test.list.ts always tears down the Electron app so
 * the worker can exit (see comment there for why that is mandatory). Kept
 * exported because other modules may want to branch on last-test status.
 */
export let lastTestFailed = false;

/** Timeouts (ms) for defensive cleanup/recovery paths. Overridable via env. */
const SCREENSHOT_TIMEOUT_MS = Number(process.env.BI_E2E_SCREENSHOT_TIMEOUT_MS ?? 15000);
const RELOAD_TIMEOUT_MS = Number(process.env.BI_E2E_RELOAD_TIMEOUT_MS ?? 60000);
const POST_FAILURE_CLEANUP_TIMEOUT_MS = Number(process.env.BI_E2E_POST_FAILURE_CLEANUP_TIMEOUT_MS ?? 10000);

/**
 * Race `operation` against a timer. If the timer wins, throw with the provided
 * message so the caller can fall back to a recovery path instead of hanging.
 */
async function withTimeout<T>(operation: Promise<T>, timeoutMs: number, timeoutMessage: string): Promise<T> {
    let timeoutHandle: NodeJS.Timeout | undefined;
    try {
        return await Promise.race([
            operation,
            new Promise<never>((_, reject) => {
                timeoutHandle = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
            }),
        ]);
    } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
    }
}

/**
 * Best-effort cleanup after a failed test: dismiss any open context menus /
 * modal dialogs and stop any active debug session so the next test starts
 * from a recoverable state. Bounded by a short timeout so a frozen page can
 * never stall the suite here.
 */
async function postFailureCleanup(currentPage?: ExtendedPage): Promise<void> {
    if (!currentPage?.page) return;
    try {
        await withTimeout((async () => {
            // Close any open context menu / palette / hover tooltip.
            for (let i = 0; i < 4; i++) {
                try { await currentPage.page.keyboard.press('Escape'); } catch { /* ignore */ }
            }
            // Stop any active debug session so it doesn't leak into the next test.
            try { await currentPage.page.keyboard.press('Shift+F5'); } catch { /* ignore */ }
        })(), POST_FAILURE_CLEANUP_TIMEOUT_MS, 'Post-failure cleanup timed out');
    } catch (err) {
        console.warn('  ⚠️  Post-failure cleanup did not complete cleanly:', (err as Error).message);
    }
}

/**
 * Zips the current test project directory so the source state can be inspected
 * after a failure. The archive is written to test-resources/snapshots/.
 */
export async function captureFailureScreenshot(testTitle: string): Promise<void> {
    if (!page?.page) {
        console.log('ℹ️  No active page, skipping screenshot capture');
        return;
    }
    try {
        fs.mkdirSync(screenshotsFolder, { recursive: true });
        const safeName = testTitle.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 120);
        const timestamp = new Date().toISOString().replace(/:/g, '-');
        const screenshotPath = path.join(screenshotsFolder, `${safeName}_${timestamp}.png`);
        await withTimeout(
            page.page.screenshot({ path: screenshotPath, fullPage: true, timeout: SCREENSHOT_TIMEOUT_MS }),
            SCREENSHOT_TIMEOUT_MS + 2000,
            `Screenshot capture timed out after ${SCREENSHOT_TIMEOUT_MS}ms`
        );
        console.log(`📸 Failure screenshot saved: ${screenshotPath}`);
    } catch (error) {
        console.warn('⚠️  Failed to capture screenshot:', (error as Error).message);
    }
}

export function zipProjectSnapshot(testTitle: string): void {
    if (!fs.existsSync(newProjectPath)) {
        console.log('ℹ️  Test project directory does not exist, skipping snapshot');
        return;
    }
    try {
        fs.mkdirSync(snapshotsFolder, { recursive: true });
        const safeName = testTitle.replace(/[^a-zA-Z0-9_-]/g, '_').substring(0, 120);
        const timestamp = new Date().toISOString().replace(/:/g, '-');
        const zipFileName = `${safeName}_${timestamp}.zip`;
        const zipFilePath = path.join(snapshotsFolder, zipFileName);
        const zip = new AdmZip();
        zip.addLocalFolder(newProjectPath, DEFAULT_PROJECT_FOLDER_NAME);
        zip.writeZip(zipFilePath);
        console.log(`📦 Project snapshot saved: ${zipFilePath}`);
    } catch (error) {
        console.warn('⚠️  Failed to save project snapshot:', error);
    }
}

function getVsCodeProfileName(): string {
    if (process.env.BI_E2E_PROFILE_NAME) {
        return process.env.BI_E2E_PROFILE_NAME;
    }
    vscodeLaunchAttempt += 1;
    return `${baseVsCodeProfileName}-${vscodeLaunchAttempt}`;
}

function resolveBallerinaVsixPath(): string {
    const candidateFolders = [extensionsFolder, repoRootExtensionsFolder];
    const findVsixFiles = () => candidateFolders.filter((folder) => fs.existsSync(folder)).flatMap((folder) => fs.readdirSync(folder)
        .filter((file) => /^ballerina-.*\.vsix$/i.test(file) && !/^ballerina-integrator-/i.test(file))
        .map((file) => ({
            file,
            fullPath: path.join(folder, file),
            mtime: fs.statSync(path.join(folder, file)).mtimeMs,
        })))
        .sort((a, b) => b.mtime - a.mtime);

    let ballerinaVsixFiles = findVsixFiles();
    if (ballerinaVsixFiles.length === 0) {
        console.log('No local Ballerina VSIX found; running "rush build -t ballerina"');
        execSync('rush build -t ballerina', {
            cwd: repoRootExtensionsFolder,
            stdio: 'inherit',
            timeout: 60 * 60 * 1000,
        });
        ballerinaVsixFiles = findVsixFiles();
    }

    if (ballerinaVsixFiles.length === 0) {
        throw new Error(`No local Ballerina VSIX found in: ${candidateFolders.join(', ')} after running "rush build -t ballerina".`);
    }

    return ballerinaVsixFiles[0].fullPath;
}

// unzipper reads the zip's central directory, which a download cut short does not have in full.
// tailSize covers the 22-byte end record plus the longest zip comment (65535 bytes); the default
// 80 bytes rejects a complete zip whose comment is longer than 58 bytes.
async function isCompleteZip(file: string): Promise<boolean> {
    try {
        await unzipper.Open.file(file, { tailSize: 65557 });
        return true;
    } catch {
        return false;
    }
}

// downloadExtensionFromMarketplace skips the download when a VSIX with the extension's name is already
// in the folder, so a file left by an interrupted download would otherwise be reused by every later test.
async function removeIncompleteVsixFiles(folder: string): Promise<void> {
    for (const file of fs.readdirSync(folder).filter((name) => name.endsWith('.vsix'))) {
        const fullPath = path.join(folder, file);
        if (!(await isCompleteZip(fullPath))) {
            console.warn(`Removing incomplete VSIX ${fullPath}`);
            fs.rmSync(fullPath, { force: true });
        }
    }
}

async function prepareExtensionsForLaunch(profileName: string): Promise<string> {
    fs.mkdirSync(extensionsWorkRoot, { recursive: true });
    fs.mkdirSync(marketplaceExtensionsFolder, { recursive: true });

    // Ensure marketplace prerequisite VSIX is available locally.
    await removeIncompleteVsixFiles(marketplaceExtensionsFolder);
    try {
        await downloadExtensionFromMarketplace(preExtensionId, marketplaceExtensionsFolder, true);
    } finally {
        await removeIncompleteVsixFiles(marketplaceExtensionsFolder);
    }

    const launchExtensionsFolder = path.join(extensionsWorkRoot, profileName);
    if (fs.existsSync(launchExtensionsFolder)) {
        fs.rmSync(launchExtensionsFolder, { recursive: true, force: true });
    }
    fs.mkdirSync(launchExtensionsFolder, { recursive: true });

    const ballerinaVsix = resolveBallerinaVsixPath();
    fs.copyFileSync(ballerinaVsix, path.join(launchExtensionsFolder, path.basename(ballerinaVsix)));

    const prereqVsix = fs.readdirSync(marketplaceExtensionsFolder)
        .find((file) => /^wso2-integrator-.*\.vsix$/i.test(file));
    if (!prereqVsix) {
        throw new Error(`Prerequisite VSIX for ${preExtensionId} not found in: ${marketplaceExtensionsFolder}`);
    }
    fs.copyFileSync(
        path.join(marketplaceExtensionsFolder, prereqVsix),
        path.join(launchExtensionsFolder, prereqVsix)
    );

    return launchExtensionsFolder;
}

/**
 * Pre-pulls Ballerina Central packages into the local cache before project creation/tests run.
 * Originally added to work around "Language server has stopped working due to unresolved
 * modules in your project" (temporary until Ballerina 2201.13.0); also used by test suites
 * (e.g. project-explorer) to warm non-bundled connector packages, since a cold Central cache
 * on a fresh CI runner otherwise stalls the language server's semantic model resolution.
 * `bal pull` is idempotent - a package that's already cached prints "Package already exists."
 * and exits 0 - so this is a fast no-op on a warm developer cache.
 */
export function executeBallPullCommand(modules: string[] = ['ballerina/task:2.7.0']): void {
    for (const module of modules) {
        console.log(`Executing bal pull ${module}...`);
        try {
            // Windows installs `bal.bat`, and Node runs .bat/.cmd files only through a shell
            // (CVE-2024-27980), so without one the pull fails and the Central cache stays cold. The
            // command is built as a string there: Node 24 warns (DEP0190) when an args array is
            // passed with `shell: true`. `module` comes from the caller's literals, never from external input.
            const options = { stdio: 'pipe' as const, timeout: 180000 };
            if (process.platform === 'win32') {
                execSync(`bal.bat pull ${module}`, options);
            } else {
                execFileSync('bal', ['pull', module], options);
            }
            console.log(`✓ Successfully executed bal pull ${module}`);
        } catch (err) {
            const details = err as { stdout?: unknown; stderr?: unknown; message?: string };
            const output = `${details.stdout ?? ''}${details.stderr ?? ''}`;
            // A non-zero exit for an already-cached package is expected on some
            // distributions; only surface genuinely unexpected failures.
            if (!/already exists/i.test(output)) {
                console.warn(`  ⚠️  Failed to pre-pull ${module}: ${output || details.message}`);
            }
        }
    }
}

/**
 * The cached macOS test VS Code build's Contents/MacOS/Electron entry can end up missing —
 * `@wso2/playwright-vscode-tester`'s zip-unpack step doesn't always preserve that symlink,
 * which the library's CLI invocations (--install-extension, version check, etc.) require on
 * darwin. Re-link it from the adjacent `Code` binary rather than re-downloading ~250MB.
 */
function ensureMacElectronSymlink(): void {
    if (process.platform !== 'darwin') return;
    const macOSDir = path.join(resourcesFolder, 'Visual Studio Code.app', 'Contents', 'MacOS');
    const codeBinary = path.join(macOSDir, 'Code');
    const electronBinary = path.join(macOSDir, 'Electron');
    if (fs.existsSync(codeBinary) && !fs.existsSync(electronBinary)) {
        fs.symlinkSync('Code', electronBinary);
    }
}

// A Reload Window restarts the extension host without waiting for the language server it spawned
// to exit, so each reload leaves a JVM behind until the job ends (19 of them after a group 5 job).
// Every process seen under Electron is remembered, and after a reload those no longer under it are
// killed.
const processesSeenUnderVSCode = new Map<number, ProcessEntry>();

function processesUnderVSCode(): ProcessEntry[] {
    // process() throws once the app is gone (Playwright reads a field of a closed connection).
    let pid: number | undefined;
    try {
        pid = vscode?.process?.()?.pid;
    } catch {
        pid = undefined;
    }
    return pid ? descendants(pid) : [];
}

function rememberProcessesUnderVSCode(): void {
    processesUnderVSCode().forEach((entry) => processesSeenUnderVSCode.set(entry.pid, entry));
}

function reapProcessesLeftBehind(): void {
    const stillUnder = new Set(processesUnderVSCode().map((entry) => entry.pid));
    const stale = [...processesSeenUnderVSCode.values()].filter((entry) => !stillUnder.has(entry.pid));
    stale.forEach((entry) => processesSeenUnderVSCode.delete(entry.pid));
    const killed = killPids(stale);
    if (killed > 0) {
        console.log(`  🧹 Killed ${killed} processes the previous extension host left behind: `
            + stale.map((entry) => `${entry.pid} ${entry.command}`).join('; '));
    }
}

// At suite teardown nothing seen under Electron should outlive it, reparented or not.
export function reapAllProcessesSeenUnderVSCode(): number {
    rememberProcessesUnderVSCode();
    const killed = killPids([...processesSeenUnderVSCode.values()]);
    processesSeenUnderVSCode.clear();
    return killed;
}

// Windows cannot delete a folder a running process holds open, so wiping dataFolder while the
// reused window still has the workspace open fails with EBUSY. Closes VS Code, which also finishes
// writing the session video; kills it and everything it spawned only if the close hangs. Then
// clears the handles so initTest takes the fresh-launch branch.
async function closeVSCodeBeforeWipe(): Promise<void> {
    let electronPid: number | undefined;
    try {
        electronPid = vscode?.process?.()?.pid;
    } catch {
        electronPid = undefined;
    }
    rememberProcessesUnderVSCode();
    const closed = await withTimeout(vscode!.close(), 15000, 'VS Code did not close within 15 s')
        .then(() => true, (error) => {
            console.log(`  ⚠️ ${(error as Error).message}; killing it`);
            return false;
        });
    if (!closed && electronPid) {
        killProcessTree(electronPid, descendants(electronPid));
        // killProcessTree takes the root itself only on Windows, and the handles are cleared below,
        // so the global teardown can no longer kill it.
        if (process.platform !== 'win32') {
            try {
                process.kill(electronPid, 'SIGKILL');
            } catch {
                // already gone
            }
        }
    }
    reapAllProcessesSeenUnderVSCode();
    vscode = undefined;
    page = undefined as unknown as ExtendedPage;
}

/**
 * Closes VS Code so the next initTest launches a fresh window. For a spec that leaves the window
 * on a folder of its own under dataFolder: the next initTest wipes dataFolder, and its Reload
 * Window would then reopen a folder that no longer exists.
 */
export async function closeVSCodeForNextSpec(): Promise<void> {
    if (vscode) {
        await closeVSCodeBeforeWipe();
    }
}

async function reloadWindow(): Promise<void> {
    rememberProcessesUnderVSCode();
    await runPaletteCommand(page.page, 'Reload Window');
    await page.page.waitForTimeout(3000).catch(() => undefined);
    page = new ExtendedPage(await vscode!.firstWindow({ timeout: 60000 }));
    reapProcessesLeftBehind();
}

async function initVSCode(workspacePath: string = newProjectPath) {
    if (vscode && page) {
        await reloadWindow();
        return;
    }
    ensureMacElectronSymlink();
    const profileName = getVsCodeProfileName();
    const launchExtensionsFolder = await prepareExtensionsForLaunch(profileName);
    logWindowsGuiResources(`before starting VS Code (${profileName})`);
    vscode = await startVSCode(
        resourcesFolder,
        vscodeVersion,
        undefined,
        false,
        launchExtensionsFolder,
        workspacePath,
        profileName
    );
    page = new ExtendedPage(await vscode!.firstWindow({ timeout: 60000 }));
}

/**
 * Re-acquire the current VS Code window into the shared `page` binding.
 *
 * The BI extension can trigger a `workbench.action.reloadWindow` while it
 * finishes activation (e.g. its distribution setup flow). That closes the
 * Electron page a test is currently driving, surfacing as
 * "Target page, context or browser has been closed". This helper grabs the
 * fresh window the reload produced so the caller can retry against it, mirroring
 * how the initTest reload path re-acquires `page`. Returns true if a live window
 * was obtained.
 */
export async function reacquireWindow(timeout: number = 60000): Promise<boolean> {
    if (!vscode) {
        return false;
    }
    page = new ExtendedPage(await vscode.firstWindow({ timeout }));
    await page.page.waitForLoadState();
    return true;
}

async function resumeVSCode() {
    if (vscode && page) {
        await reloadWindow();
        return;
    }
    console.log('Starting VSCode');
    ensureMacElectronSymlink();
    const profileName = getVsCodeProfileName();
    const launchExtensionsFolder = await prepareExtensionsForLaunch(profileName);
    logWindowsGuiResources(`before starting VS Code (${profileName})`);
    vscode = await startVSCode(
        resourcesFolder,
        vscodeVersion,
        undefined,
        false,
        launchExtensionsFolder,
        newProjectPath,
        profileName
    );
    await new Promise(resolve => setTimeout(resolve, 5000));
    page = new ExtendedPage(await vscode!.firstWindow({ timeout: 60000 }));
}

function resetTestProjectFromTemplate(templatePath: string = emptyProjectPath): void {
    if (!existsSync(templatePath)) {
        throw new Error(`Project template not found: ${templatePath}`);
    }

    if (fs.existsSync(newProjectPath)) {
        fs.rmSync(newProjectPath, { recursive: true, force: true });
    }

    fs.cpSync(templatePath, newProjectPath, { recursive: true, force: true });
}

/**
 * Aggressively dismiss any blocking modal dialog that VS Code might have raised
 * (save-conflict, file-changed-on-disk, dirty-editor confirmation, etc.).
 *
 * Context: after resetting the project folder from the template, any editor tabs
 * from the previous test reference files whose on-disk content has just been
 * replaced. The first save/close attempt hits VS Code's modal:
 *   "The content of the file is newer. Do you want to overwrite... or revert?"
 * ...which silently blocks automation. We defensively click the discard-side
 * button so the test can proceed instead of hanging.
 */
async function dismissBlockingModalDialog(currentPage: ExtendedPage): Promise<void> {
    const discardButtonLabels = [
        "Don't Save",
        'Discard Changes',
        'Revert',
        'Revert File',
        'Use Disk Version',
        'Overwrite',
        'Reload',
        'OK',
    ];
    for (const label of discardButtonLabels) {
        try {
            const btn = currentPage.page.getByRole('button', { name: label, exact: true }).first();
            if (await btn.isVisible({ timeout: 250 })) {
                console.log(`  ⚠️  Dismissing VS Code modal via "${label}"`);
                await btn.click({ timeout: 1500 });
                await currentPage.page.waitForTimeout(300);
                return;
            }
        } catch { /* no-op — try next label */ }
    }
}

/**
 * Close every open editor tab WITHOUT triggering a save-conflict prompt.
 *
 * Strategy:
 *   1. Kill all terminals (they can hold project files on Windows and also tend
 *      to surface their own confirmation prompts).
 *   2. Loop `workbench.action.revertAndCloseActiveEditor` until no editor tabs
 *      remain. This command discards the in-memory buffer and closes the tab
 *      in a single atomic step, so VS Code never compares it against disk.
 *   3. If an editor refuses to revert (e.g. webview panels), fall back to
 *      `workbench.action.closeActiveEditor` plus a modal-button dismiss.
 *   4. Final safety net: `workbench.action.closeAllEditors` + modal dismiss.
 */
async function discardAndCloseAllEditors(currentPage: ExtendedPage): Promise<void> {
    await currentPage.page.keyboard.press('Escape');
    await currentPage.page.keyboard.press('Escape');

    try {
        await currentPage.executePaletteCommand('Terminal: Kill All Terminals');
        await currentPage.page.waitForTimeout(400);
    } catch { /* no terminals open */ }
    await currentPage.page.keyboard.press('Escape');
    await currentPage.page.keyboard.press('Escape');

    // Editor tabs live under the editor part's tabs container. This selector
    // avoids matching panel/terminal tabs.
    const editorTabSelector = '.part.editor .tabs-container .tab';
    const MAX_CLOSE_ITERATIONS = 100;

    for (let i = 0; i < MAX_CLOSE_ITERATIONS; i++) {
        const tabCount = await currentPage.page.locator(editorTabSelector).count();
        if (tabCount === 0) {
            break;
        }

        try {
            await currentPage.executePaletteCommand('workbench.action.revertAndCloseActiveEditor');
        } catch { /* command not available for current editor type */ }
        await currentPage.page.waitForTimeout(150);

        // Some editor types (webview, custom editors) can't revert — close them forcibly.
        if (await currentPage.page.locator(editorTabSelector).count() === tabCount) {
            try {
                await currentPage.executePaletteCommand('workbench.action.closeActiveEditor');
                await currentPage.page.waitForTimeout(150);
            } catch { /* ignore */ }
            await dismissBlockingModalDialog(currentPage);
        }

        // If a conflict dialog surfaced despite revert, clear it and try again.
        await dismissBlockingModalDialog(currentPage);
    }

    try {
        await currentPage.executePaletteCommand('workbench.action.closeAllEditors');
        await currentPage.page.waitForTimeout(500);
        await dismissBlockingModalDialog(currentPage);
    } catch { /* nothing left to close */ }
}

export async function toggleNotifications(disable: boolean) {
    const notificationStatus = page.page.locator('#status\\.notifications');
    await notificationStatus.waitFor();
    const ariaLabel = await notificationStatus.getAttribute('aria-label');
    if ((ariaLabel !== "Do Not Disturb" && disable) || (ariaLabel === "Do Not Disturb" && !disable)) {
        console.log("Toggling notifications");
        await page.executePaletteCommand("Notifications: Toggle Do Not Disturb Mode");
        console.log("Toggled notifications");
    }
    console.log("Finished");
}

export async function setupBallerinaIntegrator() {
    await waitForBISidebarTreeView(page);
    console.log('BI sidebar tree view is available');
    let webview;
    try {
        webview = await switchToIFrame(BI_INTEGRATOR_LABEL, page.page, 20000);
    } catch (error) {
        console.log('Failed to get webview on first attempt, retrying...');
        await waitForBISidebarTreeView(page);
        webview = await getWebview(BI_INTEGRATOR_LABEL, page);
    }
    if (!webview) {
        throw new Error(BI_WEBVIEW_NOT_FOUND_ERROR);
    }
    const txt = webview.locator(`text=${BI_INTEGRATOR_LABEL} for VS`);
    await txt.waitFor({ timeout: 30000 });
    const createNewIntegrationBtn = webview.getByRole('button', { name: 'Create New Integration' });
    try {
        // Check if 'Create New Integration' button exists
        await createNewIntegrationBtn.waitFor({ timeout: 1000 });
        console.log('Found Create New Integration button, clicking it');
        await createNewIntegrationBtn.click({ force: true });
    } catch (error) {
        console.log('Create New Integration button not found, will use Set up Ballerina distribution button');
        const setupButton = webview.getByRole('button', { name: 'Set up Ballerina distribution' });
        await setupButton.waitFor();
        await setupButton.click({ force: true });
        const restartButton = webview.getByRole('button', { name: 'Restart VS Code' });
        await restartButton.waitFor({ timeout: 600000 });
        await resumeVSCode();
        await setupBallerinaIntegrator();
    }
}

export async function createProject(page: ExtendedPage, projectName?: string) {
    console.log('Creating new project');

    await setupBallerinaIntegrator();
    const webview = await getWebview(BI_INTEGRATOR_LABEL, page);
    if (!webview) {
        throw new Error(BI_WEBVIEW_NOT_FOUND_ERROR);
    }

    // Name step: integration name + path, then advance to the Type step.
    const nameInput = webview.getByRole('textbox', { name: /Integration Name/i });
    await nameInput.waitFor();
    await nameInput.fill(projectName ?? DEFAULT_PROJECT_NAME);

    const form = new Form(page.page, BI_INTEGRATOR_LABEL, webview);
    await form.switchToFormView(false, webview);
    await form.fill({
        values: {
            'Select Path': {
                type: 'directory',
                value: newProjectPath
            }
        }
    });
    // `force` — the Copilot chat input in this panel has been observed to
    // overlap the footer and intercept pointer events on the button beneath it.
    await webview.getByRole('button', { name: 'Next' }).click({ force: true, timeout: 60000 });

    // Type step: skip straight to an empty integration, matching this helper's
    // old single-step "fill name+path, submit" semantics.
    await webview.getByRole('button', { name: 'Create Empty Integration' }).click({ force: true, timeout: 60000 });

    const artifactWebView = await getWebview(BI_INTEGRATOR_LABEL, page);
    if (!artifactWebView) {
        throw new Error(BI_WEBVIEW_NOT_FOUND_ERROR);
    }
    const integrationName = artifactWebView.locator(`text=${projectName ?? DEFAULT_PROJECT_NAME}`);
    await integrationName.waitFor({ timeout: 200000 });
}

export function initTest(newProject: boolean = true, skipProjectCreation: boolean = true, cleanupAfter?: boolean, projectName?: string, templatePath?: string) {
    test.beforeAll(async ({ }, testInfo) => {
        console.log(`\n▶️  STARTING TEST: ${testInfo.title} (Attempt ${testInfo.retry + 1})`);

        const wipeAndRecreateDataFolder = (): void => {
            if (fs.existsSync(dataFolder)) {
                // On Windows a handle can outlive its killed process briefly; Node retries
                // EBUSY/EPERM for maxRetries. Linux and macOS do not raise either here.
                fs.rmSync(dataFolder, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
            }
            // Read/write/execute for all files and folders in the data folder
            fs.mkdirSync(dataFolder, { recursive: true, mode: 0o777 });
        };

        if (process.platform === 'win32' && vscode) {
            console.log('  🪟 Closing VS Code before wiping the data folder (Windows cannot delete open files)');
            await closeVSCodeBeforeWipe();
        }

        if (!vscode || !page) {
            wipeAndRecreateDataFolder();
            if (newProject) {
                console.log('  🧹 Resetting test project from template');
                resetTestProjectFromTemplate(templatePath);
            }
            console.log('  📦 Starting VSCode...');
            await initVSCode(newProject ? newProjectPath : dataFolder);
        } else {
            // IMPORTANT: when reusing an existing VS Code window, we MUST close
            // editors BEFORE wiping the project folder from disk. Otherwise
            // VS Code sees the open buffers as out-of-sync with the freshly
            // written template files and throws a modal save-conflict dialog
            // ("The content of the file is newer. Overwrite / Revert / Compare")
            // which silently hangs the test. The previous ordering wiped disk
            // first and then tried to `saveFiles`, which is exactly the path
            // that triggers the dialog.
            console.log('  🔄 Reloading VS Code after project reset...');
            try {
                await discardAndCloseAllEditors(page);
            } catch (err) {
                console.warn('  ⚠️  Failed to fully close editors before reset:', err);
                await dismissBlockingModalDialog(page);
            }

            wipeAndRecreateDataFolder();

            if (newProject) {
                console.log('  🧹 Resetting test project from template');
                resetTestProjectFromTemplate(templatePath);
            }

            // Wrap the soft-reload path in a timeout. If anything in the chain
            // (palette command, window re-acquisition, sidebar wait) stalls,
            // throw — Playwright will discard this worker and start a fresh
            // one, which will re-launch VS Code cleanly via the `!vscode`
            // branch above. The global afterAll in test.list.ts will close
            // Electron during worker teardown so the worker can exit.
            await withTimeout((async () => {
                await reloadWindow();
                await page.page.waitForLoadState();
                await page.page.waitForTimeout(5000);
                console.log('  ⏳ Waiting for BI extension to initialize after reload...');
                await waitForBISidebarTreeView(page);
            })(), RELOAD_TIMEOUT_MS, `Reload Window did not complete within ${RELOAD_TIMEOUT_MS}ms`);
            console.log('  ✅ BI extension ready after reload');
        }
        await toggleNotifications(true);
        // Skip the github popup if there is any
        try {
            const welcomePopup = page.page.locator('text=Welcome to VS Code');
            await welcomePopup.waitFor({ timeout: 3000 });
            const skipButton = page.page.getByRole('button', { name: 'Skip' });
            await skipButton.click();
            console.log('Skipped github popup');
        } catch {
            console.log('No github popup found');
        }

        if (!skipProjectCreation) {
            await createProject(page, projectName);
        }
        console.log('  ✅ Test environment ready');
    });

    test.afterEach(async ({ }, testInfo) => {
        // Remembered now, while Electron is still there to be asked: when the app is gone by the
        // teardown, the language server it had spawned is still running and would be missed.
        rememberProcessesUnderVSCode();
        const status = testInfo.status ?? 'skipped';
        lastTestFailed = status === 'failed' || status === 'timedOut' || status === 'interrupted';
        const statusEmoji = status === 'passed' ? '✅' : status === 'failed' ? '❌' : '⏭️';
        console.log(`${statusEmoji} FINISHED TEST: ${testInfo.title} (${status.toUpperCase()}, Attempt ${testInfo.retry + 1})\n`);
        if (lastTestFailed) {
            // Do NOT close the Electron app here (per-test afterEach). The
            // global afterAll in test.list.ts handles Electron teardown once
            // the worker is being discarded; closing it per-test would kill
            // VS Code between tests that are supposed to share state.
            const pageAlive = !!page?.page && !page.page.isClosed?.();
            if (pageAlive) {
                await captureFailureScreenshot(testInfo.title);
                // Best-effort: dismiss menus / stop debug session. Bounded by
                // a short timeout so a frozen page can't stall teardown.
                await postFailureCleanup(page);
            } else {
                console.log('  ℹ️  Page already closed, skipping screenshot/cleanup');
            }
            zipProjectSnapshot(testInfo.title);
        }
    });
}

export function initMigrationTest() {
    test.beforeAll(async ({ }, testInfo) => {
        console.log(`>>> Starting migration tests. Title: ${testInfo.title}, Attempt: ${testInfo.retry + 1}`);
        console.log('Setting up BI extension for migration testing');
        fs.mkdirSync(dataFolder, { recursive: true });
        if (!existsSync(newProjectPath)) {
            resetTestProjectFromTemplate();
            console.log('Starting VSCode');
        } else {
            console.log('Resuming VSCode');
            await resumeVSCode();
            await page.page.waitForLoadState();
            await toggleNotifications(true);
        }
        await initVSCode();
        await page.page.waitForLoadState();
        await toggleNotifications(true);

        // Reload VS Code to apply the language server setting
        await reloadWindow();
        await page.page.waitForLoadState();
        await page.page.waitForTimeout(5000); // Give VS Code time to fully reload

        // Ensure BI sidebar tree view is available before navigating to Import External Integration
        await waitForBISidebarTreeView(page);
        const webview = await getWebview(BI_INTEGRATOR_LABEL, page);
        if (!webview) {
            throw new Error(BI_WEBVIEW_NOT_FOUND_ERROR);
        }
        console.log('Migration test runner started');
    });

    test.afterEach(async ({ }, testInfo) => {
        // Remembered now, while Electron is still there to be asked: when the app is gone by the
        // teardown, the language server it had spawned is still running and would be missed.
        rememberProcessesUnderVSCode();
        const status = testInfo.status ?? 'skipped';
        lastTestFailed = status === 'failed' || status === 'timedOut' || status === 'interrupted';
        const statusEmoji = status === 'passed' ? '✅' : status === 'failed' ? '❌' : '⏭️';
        console.log(`${statusEmoji} FINISHED MIGRATION TEST: ${testInfo.title} (${status.toUpperCase()}, Attempt ${testInfo.retry + 1})\n`);
        if (lastTestFailed) {
            const pageAlive = !!page?.page && !page.page.isClosed?.();
            if (pageAlive) {
                await captureFailureScreenshot(testInfo.title);
                await postFailureCleanup(page);
            }
            zipProjectSnapshot(testInfo.title);
        }
    });
}
