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

import { debug, DebugConfiguration, DebugSession, Uri, workspace } from "vscode";
import { randomUUID } from "crypto";
import { constructDebugConfig } from "../debugger";

// The launch configuration both functions start: a flag set here reaches every run.
// `configurablesChecked`: the caller has already checked the configurables, so starting the
// session does not check (and ask about missing values) a second time.
async function buildLaunchConfig(uri: Uri, testDebug: boolean, suggestTryit: boolean, noDebugMode: boolean, configurablesChecked: boolean): Promise<DebugConfiguration> {
    const debugConfig: DebugConfiguration = await constructDebugConfig(uri, testDebug);
    debugConfig.suggestTryit = suggestTryit;
    debugConfig.noDebug = noDebugMode;
    debugConfig.configurablesChecked = configurablesChecked;
    return debugConfig;
}

export async function startDebugging(uri: Uri, testDebug: boolean = false, suggestTryit: boolean = false, noDebugMode: boolean = false, configurablesChecked: boolean = false): Promise<boolean> {
    const debugConfig = await buildLaunchConfig(uri, testDebug, suggestTryit, noDebugMode, configurablesChecked);
    return debug.startDebugging(workspace.getWorkspaceFolder(uri), debugConfig);
}

/**
 * Starts a run like `startDebugging` and returns the session it started, or undefined if none
 * started. `debug.activeDebugSession` is not enough: a new session only takes focus when no
 * other session has it. A marker in the launch configuration identifies the session instead.
 */
export async function startDebuggingSession(uri: Uri, testDebug: boolean = false, suggestTryit: boolean = false, noDebugMode: boolean = false, configurablesChecked: boolean = false): Promise<DebugSession | undefined> {
    const debugConfig = await buildLaunchConfig(uri, testDebug, suggestTryit, noDebugMode, configurablesChecked);
    const launchId = randomUUID();
    debugConfig.launchId = launchId;

    let session: DebugSession | undefined;
    const listener = debug.onDidStartDebugSession(started => {
        if (started.configuration.launchId === launchId) {
            session = started;
        }
    });
    try {
        return await debug.startDebugging(workspace.getWorkspaceFolder(uri), debugConfig) ? session : undefined;
    } finally {
        listener.dispose();
    }
}
