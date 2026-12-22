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

import { expect, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { newProjectPath } from '../utils/helpers';
import { clickButton, initAgentProject, openAgent, view, waitForConfig } from './agentUtils';

function readProjectFile(name: string): string {
    return fs.readFileSync(path.join(newProjectPath, name), 'utf8');
}

export default function createTests() {
    test.describe.serial('Agent Builder Tracing Tests', {}, async () => {
        initAgentProject();
        let ballerinaToml: string;
        let configToml: string;

        test('Turn tracing on', async () => {
            await openAgent();
            ballerinaToml = readProjectFile('Ballerina.toml');
            configToml = readProjectFile('Config.toml');
            expect(ballerinaToml).not.toContain('observabilityIncluded');

            await clickButton('Tracing: Off');
            await view().locator('vscode-button', { hasText: 'Tracing: On' }).waitFor({ timeout: 60000 });
            await waitForConfig('[ballerina.observe]');
            await waitForConfig('[ballerina.otel]');
            expect(readProjectFile('Ballerina.toml')).toContain('observabilityIncluded = true');
            const config = readProjectFile('Config.toml');
            expect(config).toContain('tracingEnabled = true');
            expect(config).toContain('tracingProvider = "otel"');
            expect(config).toMatch(/tracesEndpoint = "http:\/\/localhost:\d+\/v1\/traces"/);
        });

        test('Turn tracing off', async () => {
            await clickButton('Tracing: On');
            await view().locator('vscode-button', { hasText: 'Tracing: Off' }).waitFor({ timeout: 60000 });
            await expect.poll(() => readProjectFile('Config.toml'), { timeout: 30000 }).toBe(configToml);
            await expect.poll(() => readProjectFile('Ballerina.toml'), { timeout: 30000 }).toBe(ballerinaToml);
        });
    });
}
