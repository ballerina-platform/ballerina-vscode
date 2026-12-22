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
import { logStep, page } from '../utils/helpers';
import { clickText } from '../api-integration/AgentToolApprovalUtils';
import {
    AGENT, agentNode, chooseMenuItem, clickButton, deleteTreeItem, fillEditor, initAgentProject, openAgent, openAgentMenu,
    openMemoryMenu, view, waitForCode, waitForCodeRemoved, waitForConfig,
} from './agentUtils';

export default function createTests() {
    test.describe.serial('Agent Builder Agent Node Tests', {}, async () => {
        initAgentProject();

        test('Edit the role and instructions', async () => {
            await openAgent();
            await openAgentMenu();
            await chooseMenuItem('edit');
            await fillEditor('role', 'Concierge');
            await fillEditor('instructions', 'Help guests with bookings.');
            await clickButton('Save');

            const node = agentNode();
            await expect(node).toContainText('Concierge', { timeout: 60000 });
            await expect(node).toContainText('Help guests with bookings.');
            await waitForCode('role: string `Concierge`, instructions: string `Help guests with bookings.`');
        });

        test('Add memory', async () => {
            const frame = view();
            await frame.getByTitle('Add Memory').click();
            await frame.getByRole('textbox', { name: /^Memory Name/ }).fill('chatMemory');
            await clickButton('Save');
            await frame.getByTitle('Configure Memory').waitFor({ timeout: 60000 });
            await waitForCode('memory = chatMemory', 'final ai:ShortTermMemory chatMemory = check new ();');
        });

        test('Edit memory', async () => {
            await openMemoryMenu();
            await chooseMenuItem('edit');
            const overflow = view().getByTestId('ex-editor-overflowConfiguration');
            await overflow.getByTestId('expression-mode').click({ timeout: 60000 });
            await fillEditor('overflowConfiguration', '{trimCount: 3}');
            await clickButton('Save');
            await waitForCode('chatMemory = check new (overflowConfiguration = {trimCount: 3});');
        });

        test('Delete memory', async () => {
            await openMemoryMenu();
            await chooseMenuItem('delete');
            await view().getByTitle('Add Memory').waitFor({ timeout: 60000 });
            await waitForCodeRemoved('chatMemory');
        });

        test('Create a model provider for the agent', async () => {
            const frame = view();
            const node = agentNode();
            await node.locator('.model-provider-circle').click();
            await clickText(frame, 'Create New Model Provider');
            await clickText(frame, 'Ollama Model Provider');
            await fillEditor('modelType', 'llama3.2');
            await frame.getByRole('textbox', { name: /^Model Provider Name/ }).fill('localModel');
            await clickButton('Save');
            await expect(node).toContainText('localModel', { timeout: 120000 });
            // A required value typed in for a new provider is saved as a configurable.
            await waitForCode('model = localModel', 'configurable string localModelModelType = ?;',
                'final ollama:ModelProvider localModel = check new (localModelModelType);');
            await waitForConfig('localModelModelType = "llama3.2"');
        });

        test('Edit the model provider', async () => {
            await agentNode().locator('.model-provider-circle').click();
            await fillEditor('serviceUrl', 'http://localhost:11434');
            await clickButton('Save');
            await waitForCode('localModel = check new (localModelModelType, "http://localhost:11434");');
        });

        test('Switch back to the default model provider', async () => {
            const node = agentNode();
            await node.locator('.model-provider-circle').click();
            const connection = view().getByTestId('ex-editor-connection');
            await connection.getByText('localModel', { exact: true }).click({ timeout: 60000 });
            await clickText(view(), 'Default Choreo Model Provider');
            await clickButton('Save');
            await expect(node).toContainText('Default Choreo Model', { timeout: 60000 });
            await waitForCodeRemoved('model = localModel');
        });

        test('Delete the unused model provider', async () => {
            await deleteTreeItem('localModel');
            await waitForCodeRemoved('ollama:ModelProvider localModel');
            await openAgent();
        });

        test('Open the source', async () => {
            await openAgentMenu();
            await chooseMenuItem('goToSource');
            const tab = page.page.getByRole('tab', { name: /^agents\.bal/ });
            await tab.waitFor({ timeout: 30000 });
            logStep('Closing the source editor');
            await tab.click();
            await page.page.keyboard.press('ControlOrMeta+W');
            await tab.waitFor({ state: 'detached', timeout: 15000 });
        });

        test('Delete the agent', async () => {
            await openAgentMenu();
            await chooseMenuItem('delete');
            const frame = view();
            await frame.getByText(`Delete ${AGENT}?`).waitFor({ timeout: 30000 });
            await clickButton('Delete Agent');
            await waitForCodeRemoved(AGENT);
            await waitForCode('final ai:Agent translatorAgent');

            logStep('Checking that the overview keeps the other agent');
            const overview = view();
            await overview.getByTitle('translatorAgent', { exact: true }).waitFor({ timeout: 60000 });
            await expect(overview.getByTitle(AGENT, { exact: true })).toHaveCount(0);
        });
    });
}
