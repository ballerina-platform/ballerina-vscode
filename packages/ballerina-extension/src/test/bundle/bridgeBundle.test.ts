/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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

/**
 * Smoke test of the built extension bundle's websocket bridge, the channel the WSO2 Integrator
 * project form uses to reach the extension.
 *
 * Runs on `dist/extension.js`, not the TypeScript source: the defect that broke project creation
 * in Ballerina extension 6.0.2 (wso2/product-integrator#3135) existed only in the bundle. Two
 * bundled copies of `ws` shared webpack's cache entry for the optional `bufferutil` package, so
 * the bridge server crashed on the first frame it read and the form reported that the extension
 * was too old. Jest runs on source and Node's `require` does not keep a module that threw, so no
 * source-level test can see that class of defect.
 *
 * The bundle runs in a child process (bundleHost.js) and the test talks to it with the bridge's
 * own webview client, as the form does. Run with `pnpm run test:bundle` after `pnpm run compile`,
 * or set EXTENSION_BUNDLE to test another build's dist/extension.js.
 * Skipped when the bundle is missing, unless REQUIRE_EXTENSION_BUNDLE is set (CI sets it).
 */

import { ChildProcess, spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createWebviewTransportAdapter } from '@wso2/webview-giga-bridge';
import { WebSocket } from 'ws';

// EXTENSION_BUNDLE points the suite at another build, such as dist/extension.js from a downloaded VSIX.
const BUNDLE = path.resolve(process.env.EXTENSION_BUNDLE ?? path.join(__dirname, '../../../dist/extension.js'));
const HOST_SCRIPT = path.join(__dirname, 'bundleHost.js');
const BRIDGE_TIMEOUT_MS = 60_000;
// The form's own capability probe gives up after 5 s and shows "Update required".
const REPLY_TIMEOUT_MS = 5_000;

type BridgeInfo = { host: string; port: number; token: string };
type BridgeRequest = { action: string; params?: unknown };
type BridgeResponse = { type: string; action: string; success: boolean; result?: any; error?: string };

const hasBundle = fs.existsSync(BUNDLE);
if (!hasBundle && process.env.REQUIRE_EXTENSION_BUNDLE) {
    throw new Error(`No extension bundle at ${BUNDLE}; run the extension's compile script first.`);
}
const describeBundle = hasBundle ? describe : describe.skip;

describeBundle('extension bundle: websocket bridge', () => {
    let host: ChildProcess;
    let home: string;
    let output = '';
    let hostClosed = false;
    let bridge: BridgeInfo;

    beforeAll(async () => {
        // Keep anything activation writes away from the real home directory.
        home = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-bridge-'));
        host = spawn(process.execPath, [HOST_SCRIPT, BUNDLE], {
            env: { ...process.env, HOME: home, USERPROFILE: home },
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        host.stderr!.on('data', (chunk) => { output += chunk; });
        host.once('close', () => { hostClosed = true; });
        bridge = await new Promise<BridgeInfo>((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`bridge did not start:\n${tail(output)}`)), BRIDGE_TIMEOUT_MS);
            host.stdout!.on('data', (chunk) => {
                output += chunk;
                // Only lines whose newline has arrived: stdout can split the record mid-JSON.
                const line = output.split('\n').slice(0, -1).find((l) => l.startsWith('BRIDGE '));
                if (line) { clearTimeout(timer); resolve(JSON.parse(line.slice('BRIDGE '.length))); }
            });
            host.once('exit', (code) => { clearTimeout(timer); reject(new Error(`bundle host exited (${code}):\n${tail(output)}`)); });
        });
    }, BRIDGE_TIMEOUT_MS + 5_000);

    afterAll(() => {
        host?.kill('SIGKILL');
        if (home) { fs.rmSync(home, { recursive: true, force: true }); }
    });

    it('runs where the optional ws add-ons are absent, as in an installed VSIX', () => {
        // With bufferutil installed next to the bundle, ws never takes the fallback that 6.0.2
        // broke, and the rest of this suite would pass on a broken bundle.
        const resolvable = ['bufferutil', 'utf-8-validate'].filter((addon) => {
            try { require.resolve(addon, { paths: [path.dirname(BUNDLE)] }); return true; } catch { return false; }
        });
        if (resolvable.length > 0) {
            throw new Error(`${resolvable.join(' and ')} resolvable next to ${BUNDLE}. This checks the machine, not the bundle: `
                + 'ws uses the add-on instead of the fallback, so the other tests in this suite cannot be trusted here.');
        }
    });

    it('answers the project form capability probe', async () => {
        const reply = await request({ action: 'getWizardCapabilities' });
        expect(reply).toMatchObject({ action: 'getWizardCapabilities', success: true });
        expect(reply.result.threeStepWizard).toBe(true);
    });

    it('reads a large request frame and keeps serving after it', async () => {
        // 256 KiB of params: a 64-bit-length frame, unmasked on the add-on path rather than the
        // small-frame loop. The handler ignores params.
        const reply = await request({ action: 'getDefaultCreationPath', params: { padding: 'x'.repeat(256 * 1024) } });
        expect(reply).toMatchObject({ action: 'getDefaultCreationPath', success: true });
        expect(typeof reply.result.path).toBe('string');
        expect((await request({ action: 'getWizardCapabilities' })).success).toBe(true);
    });

    /** Sends one request over a fresh connection, the way the form's client does. */
    async function request(message: BridgeRequest): Promise<BridgeResponse> {
        const transport = createWebviewTransportAdapter<BridgeRequest, BridgeResponse>({
            mode: 'websocket',
            server: bridge.host,
            port: bridge.port,
            token: bridge.token,
            acquireVsCodeApi: () => undefined,
            // The `ws` client, not Node's global WebSocket, which Node 20 only has behind a flag.
            WebSocketImpl: WebSocket as unknown as typeof globalThis.WebSocket,
        });
        let timer: NodeJS.Timeout | undefined;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error(`no reply to "${message.action}" within ${REPLY_TIMEOUT_MS} ms`)), REPLY_TIMEOUT_MS);
        });
        try {
            return await Promise.race([transport.request(message), timeout]);
        } catch (error) {
            throw new Error(`${(error as Error).message}\n${await hostReport()}`);
        } finally {
            clearTimeout(timer);
            transport.close();
        }
    }

    /** What the bundle host printed since the bridge started, after giving a crashing host time to exit. */
    async function hostReport(): Promise<string> {
        // 'close' rather than 'exit': the exception's text can still be in the pipe at exit.
        if (!hostClosed) {
            await new Promise((resolve) => { host.once('close', resolve); setTimeout(resolve, 1_000); });
        }
        const since = output.slice(output.indexOf('BRIDGE '));
        const state = host.exitCode !== null ? `bundle host exited with code ${host.exitCode}` : 'bundle host still running';
        return `${state}; its output since the bridge started:\n${tail(since.slice(since.indexOf('\n') + 1))}`;
    }
});

/**
 * The bundle host's output, shortened for a failure message: from the last error it printed
 * (an uncaught exception ends there) or else its last lines, skipping the minified source lines
 * Node prints with a stack. Each line is prefixed so Jest does not read the frames as the test's
 * own stack.
 */
function tail(text: string): string {
    const lines = text.split('\n').filter((line) => line.length < 400 && line.trim() !== '');
    const lastError = lines.map((line) => /^\w*Error\b/.test(line)).lastIndexOf(true);
    const shown = lastError === -1 ? lines.slice(-15) : lines.slice(lastError, lastError + 6);
    return shown.map((line) => `  | ${line}`).join('\n');
}
