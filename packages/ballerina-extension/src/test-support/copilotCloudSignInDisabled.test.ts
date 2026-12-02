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
// off there unless `WSO2_COPILOT_CLOUD_SIGNIN` turns it back on, and unchanged everywhere else.
// Both are read from the environment the editor is started with — the switch deliberately is not a
// setting, which the person could edit in the editor — so these drive the real variables.

// The core barrel pulls in ESM-only LS transports jest can't load, so stand it up from the module
// defining the names, as the other tests of this module do.
jest.mock('@wso2/ballerina-core', () => jest.requireActual('@wso2/ballerina-core/lib/state-machine-types'));

import { COPILOT_CLOUD_SIGN_IN_ENV, isCopilotCloudSignInEnabled, isInDevant } from '../utils/config';

// The cloud editor is started with `WSO2_CLOUD_TOKEN_FILE` and `CLOUD_STS_TOKEN`
// (ipaas-service/services/codeserver_token.go), and `hasInjectedToken` answers to any of the
// three. `WSO2_CLOUD_TOKEN` is the one every revision of `@wso2/wso2-cloud-client` has read --
// `CLOUD_STS_TOKEN` came later than the revision this repository pins as a submodule, so a test
// written on it would pass here and say nothing about what the pinned client does.
const EDITOR_TOKEN_ENV = 'WSO2_CLOUD_TOKEN';
const VARS = [EDITOR_TOKEN_ENV, 'WSO2_CLOUD_TOKEN_FILE', 'CLOUD_STS_TOKEN', COPILOT_CLOUD_SIGN_IN_ENV];

describe('Copilot sign-in with a Choreo Cloud account', () => {
    let saved: Record<string, string | undefined>;

    beforeEach(() => {
        saved = Object.fromEntries(VARS.map((key) => [key, process.env[key]]));
        for (const key of VARS) {
            delete process.env[key];
        }
    });

    afterEach(() => {
        for (const key of VARS) {
            if (saved[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = saved[key];
            }
        }
    });

    // The name is the whole contract with whoever runs the deployment: it appears in no manifest
    // and in no settings UI, so a deployment that sets it has only this string to go by. Renaming
    // the constant silently turns the sign-in off for every deployment that had turned it on.
    it('is read from the variable deployments set, by that exact name', () => {
        expect(COPILOT_CLOUD_SIGN_IN_ENV).toBe('WSO2_COPILOT_CLOUD_SIGNIN');

        process.env[EDITOR_TOKEN_ENV] = 'a-platform-token';
        process.env.WSO2_COPILOT_CLOUD_SIGNIN = 'on';
        expect(isCopilotCloudSignInEnabled()).toBe(true);
    });

    it('stays on outside the cloud editor, whatever the variable says', () => {
        expect(isInDevant()).toBe(false);
        for (const value of [undefined, 'off', 'on']) {
            if (value === undefined) {
                delete process.env[COPILOT_CLOUD_SIGN_IN_ENV];
            } else {
                process.env[COPILOT_CLOUD_SIGN_IN_ENV] = value;
            }
            expect(isCopilotCloudSignInEnabled()).toBe(true);
        }
    });

    // Read on each call, but every caller asks once: the panel caches its answer and the
    // webview is not rebuilt for a variable change. Turning it on reaches a person when their
    // editor next starts, which is what restarting the workload gives anyway.
    it('is off in the cloud editor by default', () => {
        process.env[EDITOR_TOKEN_ENV] = 'a-platform-token';

        expect(isInDevant()).toBe(true);
        expect(isCopilotCloudSignInEnabled()).toBe(false);
    });

    it('is turned back on in the cloud editor by the variable alone', () => {
        process.env[EDITOR_TOKEN_ENV] = 'a-platform-token';
        for (const value of ['on', 'true', '1', 'enabled', 'ON', ' True ']) {
            process.env[COPILOT_CLOUD_SIGN_IN_ENV] = value;
            expect(isCopilotCloudSignInEnabled()).toBe(true);
        }
    });

    it('stays off in the cloud editor for anything that does not say on', () => {
        process.env[EDITOR_TOKEN_ENV] = 'a-platform-token';
        for (const value of ['', 'off', 'false', '0', 'no', 'yes please']) {
            process.env[COPILOT_CLOUD_SIGN_IN_ENV] = value;
            expect(isCopilotCloudSignInEnabled()).toBe(false);
        }
    });
});
