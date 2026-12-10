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

import * as vscode from "vscode";

jest.mock("os", () => ({ ...jest.requireActual("os"), platform: () => "darwin" }));
jest.mock("../utils", () => ({ debug: jest.fn() }));

// The service counts as started once `ps` lists its process and `lsof` shows it listening.
const shell = { listening: false, polls: 0 };

jest.mock("child_process", () => ({
    exec: (_cmd: string, cb: (error: Error | null, stdout: string) => void) => {
        shell.polls++;
        cb(null, shell.listening ? "java 4242 java -XX:HeapDumpPath=/project" : "");
    },
    execSync: () => (shell.listening ? "p4242\nn*:9090" : ""),
}));

import { waitForBallerinaService } from "../features/tryit/utils";

type TerminateListener = (session: vscode.DebugSession) => void;

function sessionFor(id: string): vscode.DebugSession {
    return {
        id,
        type: "ballerina",
        name: id,
        workspaceFolder: undefined,
        configuration: { type: "ballerina", name: id, request: "launch" },
        customRequest: async () => undefined,
        getDebugProtocolBreakpoint: async () => undefined,
    };
}

const run = sessionFor("run-1");
let terminateListeners: TerminateListener[];
let disposed: number;

function endSession(id: string) {
    terminateListeners.forEach(listener => listener(sessionFor(id)));
}

// Settle the wait's promise so a test can check whether it has finished.
function track(wait: Promise<void>) {
    const state = { done: false, error: undefined as Error | undefined };
    wait.then(() => { state.done = true; }, (error: Error) => { state.done = true; state.error = error; });
    return state;
}

beforeEach(() => {
    jest.useFakeTimers();
    shell.listening = false;
    shell.polls = 0;
    terminateListeners = [];
    disposed = 0;
    jest.spyOn(vscode.debug, "onDidTerminateDebugSession").mockImplementation((listener: TerminateListener) => {
        terminateListeners.push(listener);
        return { dispose: () => { disposed++; } };
    });
});

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
});

describe("waitForBallerinaService", () => {
    it("keeps waiting past ten seconds while the run is alive", async () => {
        const wait = track(waitForBallerinaService("/project", run));

        await jest.advanceTimersByTimeAsync(30_000);
        expect(wait.done).toBe(false);

        shell.listening = true;
        await jest.advanceTimersByTimeAsync(600);
        expect(wait).toEqual({ done: true, error: undefined });
        expect(disposed).toBe(1);
    });

    it("stops when the run ends before the service listens", async () => {
        const wait = track(waitForBallerinaService("/project", run));

        await jest.advanceTimersByTimeAsync(5_000);
        endSession(run.id);
        await jest.advanceTimersByTimeAsync(200);

        expect(wait.error?.message).toBe("The run ended before the Ballerina service(s) started");
        expect(disposed).toBe(1);
    });

    it("ignores another session ending", async () => {
        const wait = track(waitForBallerinaService("/project", run));

        endSession("another-run");
        await jest.advanceTimersByTimeAsync(5_000);

        expect(wait.done).toBe(false);
        endSession(run.id);
        await jest.advanceTimersByTimeAsync(200);
    });

    // Each poll spawns `ps` (and `lsof` per match), so the wait must not keep the first ten
    // seconds' rate for two minutes.
    it("polls every 100 ms for ten seconds, then every 500 ms", async () => {
        track(waitForBallerinaService("/project"));

        await jest.advanceTimersByTimeAsync(10_000);
        const firstTenSeconds = shell.polls;
        await jest.advanceTimersByTimeAsync(10_000);

        expect(firstTenSeconds).toBeGreaterThanOrEqual(95);
        expect(shell.polls - firstTenSeconds).toBeLessThanOrEqual(21);
        await jest.advanceTimersByTimeAsync(110_000);
    });

    it("gives up after two minutes", async () => {
        const wait = track(waitForBallerinaService("/project"));

        await jest.advanceTimersByTimeAsync(119_000);
        expect(wait.done).toBe(false);

        await jest.advanceTimersByTimeAsync(1_200);
        expect(wait.error?.message).toBe("Timed out waiting for Ballerina service(s) to start");
    });
});
