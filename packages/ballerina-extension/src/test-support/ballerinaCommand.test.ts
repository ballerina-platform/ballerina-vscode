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
 * The saved Ballerina command must be the one the version check ran: in WSL, saving a
 * distribution's bin/bal after checking the `bal` launcher fails with a JAVA_HOME error.
 */

import { loadFixtures } from "@wso2/test-config/fixtures";
import { ballerinaCommandAfterVersionCheck, ballerinaRunTaskCommand, commandLineForShell, windowsBinDirectory } from "../utils/ballerina-command";

const DIST = "/home/user/.ballerina/ballerina-home/distributions/ballerina-2201.12.9/bin/";

interface WslLauncherFixture {
    distributions: { distPath: string; exeExtension: string }[];
}

const wslLauncherFixtures = loadFixtures<WslLauncherFixture>(__dirname, "fixtures", "wsl-launcher");

describe("ballerinaCommandAfterVersionCheck", () => {
    it("has WSL launcher fixtures to run", () => {
        expect(wslLauncherFixtures.length).toBeGreaterThan(0);
    });

    describe.each(wslLauncherFixtures)("$name", ({ data }) => {
        it("keeps the bal launcher in WSL when the version check ran it, whatever distribution was found", () => {
            for (const { distPath, exeExtension } of data.distributions) {
                expect(ballerinaCommandAfterVersionCheck("bal", distPath, "bal", exeExtension, true, false)).toBe("bal");
            }
        });
    });

    it("uses the distribution's executable in WSL when the check ran a converted Windows path", () => {
        const checked = "/mnt/c/program files/ballerina/bin/bal.bat";
        expect(ballerinaCommandAfterVersionCheck(checked, "C:\\Program Files\\Ballerina\\bin\\", "bal", ".bat", true, false))
            .toBe("C:\\Program Files\\Ballerina\\bin\\bal.bat");
    });

    it("uses the configured distribution in WSL, even when the check ran bal", () => {
        const configured = "/home/user/ballerina-lang/distribution/zip/jballerina-tools/build/extracted-distributions/ballerina-2201.13.0/bin/";
        expect(ballerinaCommandAfterVersionCheck("bal", configured, "bal", "", true, true)).toBe(`${configured}bal`);
    });

    it("uses the distribution's executable outside WSL, even when the check ran bal", () => {
        expect(ballerinaCommandAfterVersionCheck("bal", DIST, "bal", "", false, false)).toBe(`${DIST}bal`);
        expect(ballerinaCommandAfterVersionCheck("bal", "", "bal", ".bat", false, false)).toBe("bal.bat");
    });
});

interface TerminalShellFixture {
    commandLines: string[];
    powerShells: string[];
    otherShells: string[];
}

const shellFixtures = loadFixtures<TerminalShellFixture>(__dirname, "fixtures", "terminal-shell");

describe("commandLineForShell", () => {
    it("has fixtures to run", () => {
        expect(shellFixtures.length).toBeGreaterThan(0);
    });

    describe.each(shellFixtures)("$name", ({ data }) => {
        it("runs a line that starts with a quoted path through the call operator in PowerShell", () => {
            for (const shell of data.powerShells) {
                for (const line of data.commandLines) {
                    expect(commandLineForShell(line, shell)).toBe(line.startsWith('"') ? `& ${line}` : line);
                }
            }
        });

        it("leaves the line unchanged in any other shell", () => {
            for (const shell of data.otherShells) {
                for (const line of data.commandLines) {
                    expect(commandLineForShell(line, shell)).toBe(line);
                }
            }
        });
    });
});

describe("ballerinaRunTaskCommand", () => {
    const programs = ["C:\\Program Files\\Ballerina\\bin\\bal.bat", "bal.bat", "/usr/bin/bal", "bal"];

    it("gives the task the Ballerina command unquoted, apart from its arguments", () => {
        for (const program of programs) {
            for (const saved of [program, `"${program}"`]) {
                const { command, args } = ballerinaRunTaskCommand(saved, undefined, false);
                expect(command).toBe(program);
                expect(args).toEqual(["run"]);
            }
        }
    });

    it("passes program arguments after -- and keeps --experimental last", () => {
        expect(ballerinaRunTaskCommand("bal", ["a", "b c"], true).args).toEqual(["run", "--", "a", "b c", "--experimental"]);
        expect(ballerinaRunTaskCommand("bal", [], true).args).toEqual(["run", "--experimental"]);
    });

    it("drops missing program arguments and passes the rest as strings", () => {
        expect(ballerinaRunTaskCommand("bal", [undefined], false).args).toEqual(["run"]);
        expect(ballerinaRunTaskCommand("bal", ["a", undefined, null, 8080, true], false).args)
            .toEqual(["run", "--", "a", "8080", "true"]);
    });

    it("asks for the command to be quoted exactly when its path has a space", () => {
        for (const program of ["C:\\Program Files\\Ballerina\\bin\\bal.bat", "/tmp/O'Brien/Ballerina Home/bin/bal"]) {
            expect(ballerinaRunTaskCommand(`"${program}"`, undefined, false).quoteCommand).toBe(true);
        }
        for (const program of ["bal.bat", "/usr/bin/bal", "bal"]) {
            expect(ballerinaRunTaskCommand(program, undefined, false).quoteCommand).toBe(false);
        }
    });
});

interface WindowsPathEntryFixture {
    binDirectory: string;
    pathEntries: string[];
}

const pathEntryFixtures = loadFixtures<WindowsPathEntryFixture>(__dirname, "fixtures", "windows-path-entry");

describe("windowsBinDirectory", () => {
    it("has fixtures to run", () => {
        expect(pathEntryFixtures.length).toBeGreaterThan(0);
    });

    describe.each(pathEntryFixtures)("$name", ({ data }) => {
        it("names every spelling of a PATH entry's bin folder with one trailing separator and no doubled one", () => {
            for (const entry of data.pathEntries) {
                const binDirectory = windowsBinDirectory(entry);
                expect(binDirectory).toBe(data.binDirectory);
                expect(binDirectory).not.toMatch(/\\\\/);
            }
        });
    });
});
