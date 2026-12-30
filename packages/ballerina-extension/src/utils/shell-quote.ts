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

// Helpers for placing a value into a command line sent to an integrated terminal. A terminal
// runs the user's own shell, and the quoting a shell needs differs: single quotes are literal
// in POSIX shells and PowerShell but not in cmd.exe, which uses double quotes. These keep a path
// or argument a single literal word so metacharacters in it are not interpreted.

/** Shell families whose quoting rules differ enough to matter here. */
export type ShellFamily = "posix" | "fish" | "powershell" | "cmd";

// Characters safe to leave unquoted, by family. An argument made only of these (an ordinary path
// or flag) is passed through unchanged, so existing command lines stay byte-for-byte the same;
// anything else (spaces and metacharacters) is quoted. The set differs because a character that is
// literal in one shell is active in another.
const SAFE_UNQUOTED: Record<ShellFamily, RegExp> = {
    // POSIX and fish: an unquoted backslash escapes the next character, so it is not safe bare.
    posix: /^[A-Za-z0-9._\-/:=+,@]+$/,
    fish: /^[A-Za-z0-9._\-/:=+,@]+$/,
    // PowerShell: backslash is literal, but a leading @ splats a variable.
    powershell: /^[A-Za-z0-9._\-/\\:=+,]+$/,
    // cmd: backslash is a path separator and @ is literal.
    cmd: /^[A-Za-z0-9._\-/\\:=+,@]+$/,
};

/**
 * Classify the terminal shell from its executable path (as `vscode.env.shell` gives it). bash,
 * zsh, sh, fish and WSL are POSIX on any platform; the fallback is cmd on Windows and POSIX
 * elsewhere, so an unknown shell is never under-quoted for the platform it most likely is.
 */
export function shellFamily(shellPath?: string, platform: NodeJS.Platform = process.platform): ShellFamily {
    const name = (shellPath ?? "").split(/[\\/]/).pop()?.toLowerCase().replace(/\.exe$/, "") ?? "";
    if (name === "powershell" || name === "pwsh") {
        return "powershell";
    }
    if (name === "cmd") {
        return "cmd";
    }
    if (name === "fish") {
        return "fish";
    }
    if (/^(bash|sh|zsh|dash|ksh|ash|wsl|git-bash)$/.test(name)) {
        return "posix";
    }
    return platform === "win32" ? "cmd" : "posix";
}

/**
 * Quote one argument so the terminal shell treats it as a single literal value. An argument that
 * already consists only of safe characters is returned unchanged; otherwise it is quoted for the
 * shell so spaces and metacharacters such as `$(...)`, backticks, `&`, `|` and `;` cannot alter
 * the command. An empty string is returned as-is, matching the previous behaviour.
 */
export function quoteForShell(arg: string, shellPath?: string, platform: NodeJS.Platform = process.platform): string {
    if (arg === "") {
        return arg;
    }
    const family = shellFamily(shellPath, platform);
    if (SAFE_UNQUOTED[family].test(arg)) {
        return arg;
    }
    switch (family) {
        case "powershell":
            // Single-quoted PowerShell strings are literal. PowerShell also accepts the typographic
            // single quotes as delimiters, so every one of them is doubled, not only ASCII '.
            return `'${arg.replace(/['\u2018\u2019\u201A\u201B]/g, "$&$&")}'`;
        case "cmd":
            // cmd has no command substitution; double quotes stop &, |, <, > acting as operators.
            // An embedded " is doubled.
            return `"${arg.replace(/"/g, '""')}"`;
        case "fish":
            // fish treats \ and ' as escapes inside single quotes, so both are backslash-escaped.
            return `'${arg.replace(/(['\\])/g, "\\$1")}'`;
        default:
            // POSIX single quotes are fully literal; an embedded ' is closed, escaped and reopened.
            return `'${arg.replace(/'/g, "'\\''")}'`;
    }
}
