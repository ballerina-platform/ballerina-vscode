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
import { DEBUG_WITHOUT_SAVING_FIELD } from "../debugger/debug-hit-unsaved-edits";

export interface StartDebuggingOptions {
    // Debug the package's tests instead of running the package.
    testDebug?: boolean;
    // Offer Try It once the run's services are up.
    suggestTryit?: boolean;
    // Run without the debugger.
    noDebug?: boolean;
    // The caller has already checked the configurables, so starting the session does not
    // check (and ask about missing values) a second time.
    configurablesChecked?: boolean;
    // The user chose "Debug Without Saving" for this launch.
    withoutSaving?: boolean;
}

// The launch configuration both functions start: a flag set here reaches every run.
async function buildLaunchConfig(uri: Uri, options: StartDebuggingOptions): Promise<DebugConfiguration> {
    const debugConfig: DebugConfiguration = await constructDebugConfig(uri, options.testDebug ?? false);
    debugConfig.suggestTryit = options.suggestTryit ?? false;
    debugConfig.noDebug = options.noDebug ?? false;
    debugConfig.configurablesChecked = options.configurablesChecked ?? false;
    if (options.withoutSaving) {
        debugConfig[DEBUG_WITHOUT_SAVING_FIELD] = true;
    }
    return debugConfig;
}

export async function startDebugging(uri: Uri, options: StartDebuggingOptions = {}): Promise<boolean> {
    const debugConfig = await buildLaunchConfig(uri, options);
    return debug.startDebugging(workspace.getWorkspaceFolder(uri), debugConfig);
}

/**
 * Starts a run like `startDebugging` and returns the session it started, or undefined if none
 * started. `debug.activeDebugSession` is not enough: a new session only takes focus when no
 * other session has it. A marker in the launch configuration identifies the session instead.
 */
export async function startDebuggingSession(uri: Uri, options: StartDebuggingOptions = {}): Promise<DebugSession | undefined> {
    const debugConfig = await buildLaunchConfig(uri, options);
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
