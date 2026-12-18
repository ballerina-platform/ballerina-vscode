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
 * @jest-environment node
 *
 * The line the Run code lens and the other terminal commands type into a terminal must suit the
 * terminal's shell: PowerShell needs the call operator before a quoted Ballerina path (#3162),
 * other shells take the line as it is.
 */

import { loadFixtures } from "@wso2/test-config/fixtures";

const sent: string[] = [];
const shell = { path: "" };

jest.mock("vscode", () => ({
    env: { get shell() { return shell.path; } },
    window: {
        createTerminal: () => ({
            sendText: (text: string) => sent.push(text),
            show: () => undefined,
            dispose: () => undefined,
            exitStatus: undefined,
        }),
        onDidCloseTerminal: () => ({ dispose: () => undefined }),
    },
    workspace: { workspaceFolders: undefined, getConfiguration: () => ({ get: () => [] }) },
}));
jest.mock("@wso2/ballerina-core", () => ({}));
jest.mock("../utils", () => ({
    isWindows: () => true,
    isSupportedSLVersion: () => false,
    createVersionNumber: () => 0,
    // Quotes a path with a space, as the extension's quoteShellPath does.
    quoteShellPath: (p: string) => (p.includes(" ") ? `"${p}"` : p),
}));
jest.mock("../BalExtensionContext", () => ({ extension: {} }));
jest.mock("../features/tracing", () => ({ TracerMachine: { startServer: () => undefined } }));
jest.mock("../features/project/integration-runner-state", () => ({ markTerminalRunStarted: () => undefined }));

import { BALLERINA_COMMANDS, runCommandWithConf } from "../features/project/cmds/cmd-runner";

interface TerminalShellFixture {
    commandLines: string[];
    powerShells: string[];
    otherShells: string[];
}

const QUOTED_BAL = "C:\\Program Files\\Ballerina\\bin\\bal.bat";
const PROJECT = "C:\\Users\\me\\order_service";
const fixtures = loadFixtures<TerminalShellFixture>(__dirname, "fixtures", "terminal-shell");

function commandLineSent(shellPath: string, executor: string, cmd: BALLERINA_COMMANDS): string {
    shell.path = shellPath;
    sent.length = 0;
    runCommandWithConf(PROJECT, executor, cmd, "");
    return sent[sent.length - 1];
}

describe("runCommandWithConf types a command line that suits the terminal's shell", () => {
    it("has fixtures to run", () => {
        expect(fixtures.length).toBeGreaterThan(0);
    });

    describe.each(fixtures)("$name", ({ data }) => {
        const commands = [BALLERINA_COMMANDS.RUN_WITH_WATCH, BALLERINA_COMMANDS.BUILD];

        it.each(commands)("puts the call operator before a quoted Ballerina path in PowerShell (%s)", (cmd) => {
            for (const shellPath of data.powerShells) {
                expect(commandLineSent(shellPath, QUOTED_BAL, cmd)).toBe(`& "${QUOTED_BAL}" ${cmd} `);
            }
        });

        it.each(commands)("sends the line unchanged in other shells (%s)", (cmd) => {
            for (const shellPath of data.otherShells) {
                expect(commandLineSent(shellPath, QUOTED_BAL, cmd)).toBe(`"${QUOTED_BAL}" ${cmd} `);
            }
        });

        it.each(commands)("sends an unquoted Ballerina command unchanged in every shell (%s)", (cmd) => {
            for (const shellPath of [...data.powerShells, ...data.otherShells]) {
                expect(commandLineSent(shellPath, "bal.bat", cmd)).toBe(`bal.bat ${cmd} `);
            }
        });
    });
});
