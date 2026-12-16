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

// The core barrel pulls in ESM-only LS transports jest can't load, so stand it up from the module
// defining the names.
jest.mock('@wso2/ballerina-core', () => jest.requireActual('@wso2/ballerina-core/lib/state-machine-types'));

import { ProductMode } from '@wso2/ballerina-core/lib/state-machine-types';
import { extensions, Uri, workspace } from 'vscode';
import { checkIsBI, getProductMode, isICPSupported, isInWI, WI_ENV_VAR } from '../utils/config';

// The mock's `getExtension` answers from this set; its settings report `ballerina.isBI` as unset.
const installed = (extensions as unknown as { installed: Set<string> }).installed;
const projectUri = Uri.file('/tmp/project');

// product-integrator#361: the Cloud editor opens plain Ballerina packages as BI through the environment.
describe('checkIsBI with the IS_WI environment variable', () => {
    const saved: Record<string, string | undefined> = {};

    beforeEach(() => {
        for (const name of [WI_ENV_VAR, 'WSO2_PRODUCT_MODE']) {
            saved[name] = process.env[name];
            delete process.env[name];
        }
        installed.clear();
    });

    afterEach(() => {
        for (const [name, value] of Object.entries(saved)) {
            if (value === undefined) {
                delete process.env[name];
            } else {
                process.env[name] = value;
            }
        }
        jest.restoreAllMocks();
    });

    // Reports `ballerina.isBI: true` at workspace level, as `.vscode/settings.json` would.
    function setIsBIInWorkspaceSettings(): void {
        const real = workspace.getConfiguration();
        jest.spyOn(workspace, 'getConfiguration').mockReturnValue({
            ...real,
            inspect: () => ({ key: 'ballerina.isBI', workspaceValue: true }),
        } as unknown as ReturnType<typeof workspace.getConfiguration>);
    }

    it('is not BI when neither the setting nor the variable is set', () => {
        expect(checkIsBI(projectUri)).toBe(false);
    });

    it.each(['true', 'TRUE', ' true ', '1'])('is BI when the variable is %p', (value) => {
        process.env[WI_ENV_VAR] = value;

        expect(checkIsBI(projectUri)).toBe(true);
    });

    it.each(['false', '0', '', 'yes'])('falls through to the setting when the variable is %p', (value) => {
        process.env[WI_ENV_VAR] = value;

        expect(checkIsBI(projectUri)).toBe(false);
    });

    it.each(['false', '0'])('still honours ballerina.isBI: true when the variable is %p', (value) => {
        process.env[WI_ENV_VAR] = value;
        setIsBIInWorkspaceSettings();

        expect(checkIsBI(projectUri)).toBe(true);
    });

    // The variable only picks the BI view; Integrator branding and ICP stay tied to the extension.
    it('does not switch on the Integrator product mode or ICP', () => {
        process.env[WI_ENV_VAR] = 'true';

        expect(isInWI()).toBe(false);
        expect(getProductMode()).toBe(ProductMode.BALLERINA);
        expect(isICPSupported()).toBe(false);
    });
});
