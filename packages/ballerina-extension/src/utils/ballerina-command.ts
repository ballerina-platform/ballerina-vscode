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

import * as path from "path";

/**
 * The Ballerina command saved once the version check has run `checkedCommand`. In WSL, when the
 * check ran the `bal` launcher, that launcher is kept: a distribution's bin/bal finds its bundled
 * JDK only through the BALLERINA_HOME the launcher sets. Otherwise, and whenever a Ballerina home
 * is configured (so the configured distribution, such as a locally built pack, is the one used),
 * it is the distribution's own executable.
 */
export function ballerinaCommandAfterVersionCheck(
    checkedCommand: string,
    distPath: string,
    executor: string,
    exeExtension: string,
    inWsl: boolean,
    homeConfigured: boolean
): string {
    return (inWsl && !homeConfigured && checkedCommand === 'bal' ? checkedCommand : distPath + executor + exeExtension).trim();
}

/**
 * A command line as typed into a terminal running `shellPath`. PowerShell reads a line that starts
 * with a quoted path, such as `"C:\Program Files\Ballerina\bin\bal.bat" run`, as a string and fails
 * at the next word, so the call operator is put in front of it there. Other shells take the line as is.
 */
export function commandLineForShell(commandLine: string, shellPath: string): string {
    const shell = shellPath.split(/[\\/]/).pop() ?? '';
    return /^(powershell|pwsh)(\.exe)?$/i.test(shell) && commandLine.startsWith('"') ? `& ${commandLine}` : commandLine;
}

/**
 * The program and arguments of the task that runs an integration. A task given one command line
 * passes it to its shell unchanged, so a quoted program path fails in PowerShell. Given the program
 * and arguments separately, VS Code quotes the program for the task's shell and adds PowerShell's
 * call operator itself. VS Code quotes a path with a space in single quotes, which survive
 * `powershell.exe -Command` where double quotes are stripped. Its quoting skips a path with an
 * apostrophe, such as `/tmp/O'Brien/Ballerina Home/bin/bal`, so `quoteCommand` asks for double
 * quotes for a path with both a space and an apostrophe, and only then.
 * An unanswered parameter prompt leaves `undefined` in `programArgs` and launch.json can hold numbers,
 * so arguments are dropped when missing and passed as strings otherwise, as the old joined command did.
 */
export function ballerinaRunTaskCommand(
    ballerinaCmd: string,
    programArgs: readonly unknown[] | undefined,
    experimental: boolean
): { command: string; quoteCommand: boolean; args: string[] } {
    const args = ['run'];
    const programValues = (programArgs ?? []).filter(arg => arg !== undefined && arg !== null).map(String);
    if (programValues.length > 0) {
        args.push('--', ...programValues);
    }
    if (experimental) {
        args.push('--experimental');
    }
    const command = ballerinaCmd.replace(/^"(.*)"$/, '$1');
    return { command, quoteCommand: /\s/.test(command) && command.includes("'"), args };
}

/**
 * The bin folder named by a Windows PATH entry, with one trailing separator. An entry such as
 * `C:\Program Files\Ballerina\\bin` or one that already ends in a separator would otherwise put a
 * doubled backslash into the saved Ballerina command.
 */
export function windowsBinDirectory(pathEntry: string): string {
    return path.win32.join(pathEntry, path.win32.sep);
}
