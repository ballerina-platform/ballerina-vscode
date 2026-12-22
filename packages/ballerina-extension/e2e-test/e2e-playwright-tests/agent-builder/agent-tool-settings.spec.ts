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
import { addToolParameter, clickText } from '../api-integration/AgentToolApprovalUtils';
import {
    chooseToolAction, clickButton, fillEditor, initAgentProject, openAgent, openToolOption, toolNode, view, waitForCode,
    waitForCodeRemoved,
} from './agentUtils';

const TOOL = 'checkWeather';

async function openEditForm(): Promise<void> {
    await openAgent();
    await chooseToolAction(TOOL, 'edit');
    await view().getByRole('heading', { name: 'Agent Tool' }).waitFor({ timeout: 60000 });
}

async function save(...code: string[]): Promise<void> {
    await clickButton('Save');
    await waitForCode(...code);
    await toolNode(TOOL).waitFor({ timeout: 60000 });
}

export default function createTests() {
    test.describe.serial('Agent Builder Tool Settings Tests', {}, async () => {
        initAgentProject();

        test('Add a tool with an input mapping, the agent context and OAuth', async () => {
            const frame = view();
            await openAgent();
            await openToolOption('Use Function');
            await clickText(frame, 'getWeather');
            await frame.getByRole('textbox', { name: /^Tool Name/ }).fill(TOOL, { timeout: 60000 });
            await clickText(frame, 'Inputs and Mapping');
            await fillEditor('city', 'city.trim()');
            // The first checkbox is Requires Approval, the second Pass Agent Context.
            await frame.locator('vscode-checkbox').filter({ visible: true }).nth(1).click();
            await frame.getByText('OAuth Client Configuration', { exact: true }).click();
            await fillEditor('baseAuthUrl', 'http://localhost:9099');
            await fillEditor('clientId', 'test-client');
            await clickButton('Save Tool');
            await toolNode(TOOL).waitFor({ timeout: 120000 });
            await waitForCode('auth: { baseAuthUrl: string `http://localhost:9099`, clientId: string `test-client` }',
                `isolated function ${TOOL}(ai:Context ctx, string city) returns string`, 'getWeather(city.trim())');
        });

        test('Add a parameter', async () => {
            await openEditForm();
            await addToolParameter('string', 'country');
            await save(`${TOOL}(ai:Context ctx, string city, string country)`, 'clientId: "test-client"');
        });

        test('Delete a parameter', async () => {
            await openEditForm();
            await view().getByTestId('country-item').locator('.codicon-trash').click({ timeout: 30000 });
            await save(`${TOOL}(ai:Context ctx, string city) returns string`, 'getWeather(city.trim())');
            await waitForCodeRemoved('country');
        });

        // Saves `scopes: ` without a value, which does not compile.
        test.fixme('Edit the OAuth settings', async () => {
            await openEditForm();
            await view().getByText('Expand', { exact: true }).last().click();
            await fillEditor('clientId', 'other-client');
            await save('baseAuthUrl: "http://localhost:9099"', 'clientId: "other-client"');
        });

        test('Require an approval', async () => {
            await openEditForm();
            await view().locator('[data-testid="approval-required"] vscode-checkbox').first().click();
            await save('requiresApproval: true', 'clientId: "test-client"');
        });

        test('Rename the tool', async () => {
            await openEditForm();
            const frame = view();
            await frame.getByTestId('functionName-rename').click();
            await frame.getByTestId('functionName-rename-input').locator('input').fill('findWeather');
            await frame.getByTestId('functionName-rename-save').click();
            await waitForCode('tools = [findWeather]', 'isolated function findWeather(ai:Context ctx, string city)');
            await waitForCodeRemoved(TOOL);
            await openAgent();
            await expect(toolNode('findWeather')).toBeVisible({ timeout: 60000 });
        });
    });
}
