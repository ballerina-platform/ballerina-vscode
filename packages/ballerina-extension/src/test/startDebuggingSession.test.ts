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

// The real constructDebugConfig reads launch.json; a fresh object per call is enough here.
jest.mock("../features/debugger", () => ({
    constructDebugConfig: jest.fn(async () => ({ type: "ballerina", name: "Ballerina Debug", request: "launch" })),
}));

import { startDebugging, startDebuggingSession } from "../features/editor-support/start-debugging";

type StartListener = (session: vscode.DebugSession) => void;

function sessionFor(id: string, configuration: vscode.DebugConfiguration): vscode.DebugSession {
    return {
        id,
        type: "ballerina",
        name: id,
        workspaceFolder: undefined,
        configuration,
        customRequest: async () => undefined,
        getDebugProtocolBreakpoint: async () => undefined,
    };
}

const uri = vscode.Uri.file("/project");
let startListeners: StartListener[];
let disposed: number;
let launched: vscode.DebugConfiguration[];

// Makes debug.startDebugging start `others` first, then the launched session, as VS Code
// does when other runs start at the same time; `started` is what it resolves with.
function mockStart(started: boolean, others: vscode.DebugSession[] = []) {
    jest.spyOn(vscode.debug, "startDebugging").mockImplementation(async (_folder, launchConfig) => {
        if (typeof launchConfig === "string") {
            throw new Error("expected a launch configuration, not a configuration name");
        }
        launched.push(launchConfig);
        if (started) {
            const sessions = [...others, sessionFor("ours", launchConfig)];
            sessions.forEach(session => startListeners.forEach(listener => listener(session)));
        }
        return started;
    });
}

beforeEach(() => {
    startListeners = [];
    disposed = 0;
    launched = [];
    jest.spyOn(vscode.debug, "onDidStartDebugSession").mockImplementation((listener: StartListener) => {
        startListeners.push(listener);
        return { dispose: () => { disposed++; } };
    });
});

afterEach(() => {
    jest.restoreAllMocks();
});

describe("startDebuggingSession", () => {
    it("returns the session it launched, not one that started alongside it", async () => {
        const other = sessionFor("other", { type: "ballerina", name: "Other", request: "launch" });
        mockStart(true, [other]);

        const session = await startDebuggingSession(uri, { noDebug: true });

        expect(session?.id).toBe("ours");
        expect(disposed).toBe(1);
    });

    it("returns undefined when no session starts", async () => {
        mockStart(false);

        expect(await startDebuggingSession(uri, { noDebug: true })).toBeUndefined();
        expect(disposed).toBe(1);
    });

    it("launches the same configuration as startDebugging, plus its marker", async () => {
        mockStart(true);

        await startDebugging(uri, { suggestTryit: true, noDebug: true, configurablesChecked: true });
        await startDebuggingSession(uri, { suggestTryit: true, noDebug: true, configurablesChecked: true });

        const [plain, marked] = launched;
        const { launchId, ...rest } = marked;
        expect(typeof launchId).toBe("string");
        expect(rest).toEqual(plain);
        expect(plain.configurablesChecked).toBe(true);
    });
});
