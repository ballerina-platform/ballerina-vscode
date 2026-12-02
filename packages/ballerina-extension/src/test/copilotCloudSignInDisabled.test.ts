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

// The cloud editor offers the person's own AI providers alone: Copilot's Choreo Cloud sign-in is
// off there unless `ballerina.copilot.cloudSignIn.enabled` turns it back on, and unchanged
// everywhere else. The editor is recognised the way the rest of the extension recognises it —
// by the platform token its host puts in the environment — so these drive the real variable.

// The core barrel pulls in ESM-only LS transports jest can't load, so stand it up from the module
// defining the names, as the other tests of this module do.
jest.mock('@wso2/ballerina-core', () => jest.requireActual('@wso2/ballerina-core/lib/state-machine-types'));

import { workspace } from 'vscode';
import { COPILOT_CLOUD_SIGN_IN_SETTING, isCopilotCloudSignInEnabled, isInDevant } from '../utils/config';

/** What the cloud editor starts the extensions with; `hasInjectedToken` reads it. */
const EDITOR_TOKEN_ENV = 'CLOUD_STS_TOKEN';
const TOKEN_ENVS = [EDITOR_TOKEN_ENV, 'WSO2_CLOUD_TOKEN', 'WSO2_CLOUD_TOKEN_FILE'];

/** Answers `ballerina.copilot.cloudSignIn.enabled` with `value`, and every other setting as the mock does. */
function settingReads(value: boolean | undefined): void {
    jest.spyOn(workspace, 'getConfiguration').mockReturnValue({
        get: (section: string, defaultValue?: unknown) => (section === COPILOT_CLOUD_SIGN_IN_SETTING ? value : defaultValue),
        update: () => Promise.resolve(),
        inspect: () => undefined,
    } as never);
}

describe('Copilot sign-in with a Choreo Cloud account', () => {
    let saved: Record<string, string | undefined>;

    beforeEach(() => {
        saved = Object.fromEntries(TOKEN_ENVS.map((key) => [key, process.env[key]]));
        for (const key of TOKEN_ENVS) {
            delete process.env[key];
        }
    });

    afterEach(() => {
        for (const key of TOKEN_ENVS) {
            if (saved[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = saved[key];
            }
        }
        jest.restoreAllMocks();
    });

    it('is the setting the package contributes', () => {
        expect(COPILOT_CLOUD_SIGN_IN_SETTING).toBe('copilot.cloudSignIn.enabled');
    });

    it('stays on outside the cloud editor, whatever the setting says', () => {
        expect(isInDevant()).toBe(false);
        for (const value of [undefined, false, true]) {
            settingReads(value);
            expect(isCopilotCloudSignInEnabled()).toBe(true);
        }
    });

    it('is off in the cloud editor by default', () => {
        process.env[EDITOR_TOKEN_ENV] = 'a-platform-token';

        expect(isInDevant()).toBe(true);
        expect(isCopilotCloudSignInEnabled()).toBe(false);
    });

    it('is turned back on in the cloud editor by the setting alone', () => {
        process.env[EDITOR_TOKEN_ENV] = 'a-platform-token';
        settingReads(true);

        expect(isCopilotCloudSignInEnabled()).toBe(true);
    });

    it('stays off in the cloud editor for anything short of a true setting', () => {
        process.env[EDITOR_TOKEN_ENV] = 'a-platform-token';
        for (const value of [false, undefined]) {
            settingReads(value);
            expect(isCopilotCloudSignInEnabled()).toBe(false);
        }
    });
});
