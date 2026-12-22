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
import { BI_INTEGRATOR_LABEL, getWebview, page } from '../utils/helpers';
import { clickText } from '../api-integration/AgentToolApprovalUtils';
import {
    chooseMenuItem, clickButton, fillEditor, initAgentProject, treeItem, view, waitForCode, waitForCodeRemoved,
} from './agentUtils';

async function waitForDesigner(): Promise<void> {
    await view().getByText('Configure your agent definition').waitFor({ timeout: 120000 });
}

async function browseDefinitions(): Promise<void> {
    await view().locator('button', { hasText: 'Add Agent' }).first().click({ timeout: 60000 });
    await clickText(view(), 'Browse Agent Definitions');
}

async function addHttpConnection(kind: string): Promise<void> {
    const frame = view();
    await clickButton('Tool');
    await clickText(frame, 'Use Connector');
    await frame.getByTestId('node-list-action-onAddConnection').click({ timeout: 60000 });
    await clickText(frame, kind);
    await frame.getByText('HTTP', { exact: true }).filter({ visible: true }).first().click({ timeout: 60000 });
}

async function fillType(type: string): Promise<void> {
    await view().locator('vscode-text-area[name="returnType"] textarea').last().click({ timeout: 60000 });
    await page.page.keyboard.press('ControlOrMeta+A');
    await page.page.keyboard.insertText(type);
    // Closes the type suggestions, which cover the Save button.
    await view().getByText('ChatAssistantMessage', { exact: true }).first().waitFor({ timeout: 30000 });
    await page.page.keyboard.press('Escape');
}

export default function createTests() {
    test.describe.serial('Agent Builder Agent Definition Designer Tests', {}, async () => {
        initAgentProject();

        test('Create a definition in the current integration', async () => {
            await getWebview(BI_INTEGRATOR_LABEL, page);
            const frame = view();
            // The first load waits for the language server to start and index the project.
            await frame.getByText('greeterAgent', { exact: true }).first().waitFor({ timeout: 180000 });
            await browseDefinitions();
            await clickText(frame, 'New Agent Definition');
            await frame.getByRole('textbox', { name: /^Name\*A unique name/ }).fill('InvoiceAgent');
            await frame.getByRole('textbox', { name: /^Description/ }).fill('Answers invoice questions.');
            await clickButton('Create Agent Definition');
            await waitForDesigner();
            await waitForCode('public isolated class InvoiceAgent { *ai:FixedTypedAgent;');
            await treeItem('InvoiceAgent').waitFor({ timeout: 60000 });
        });

        test('Set an advanced setting', async () => {
            const frame = view();
            await frame.getByTitle('Edit role, instructions and settings').last().click();
            await fillEditor('role', 'Invoice Agent');
            await fillEditor('instructions', 'Answer invoice questions.');
            await frame.getByText('Expand', { exact: true }).last().click();
            await frame.getByTestId('ex-editor-maxIter').getByTestId('expression-mode').click();
            await fillEditor('maxIter', '8');
            await clickButton('Save');
            await waitForCode('role: string `Invoice Agent`', 'maxIter = 8');
            await expect(frame.getByText('Max Iterations', { exact: true })).toBeVisible({ timeout: 60000 });
        });

        test('Change the response type', async () => {
            await view().getByTitle('Edit response type').click();
            await fillType('int');
            await clickButton('Save');
            await waitForCode('ai:Context context = new) returns int|ai:Error');
        });

        test('Add an initialization parameter', async () => {
            const frame = view();
            await frame.getByTestId('add-variable-button').click();
            await frame.locator('#name input').fill('region', { timeout: 60000 });
            await fillType('string');
            await fillEditor('expression', '"EU"');
            await clickButton('Save');
            await frame.getByTestId('edit-variable-button-region').waitFor({ timeout: 60000 });
            await waitForCode('private final string region;', 'string region = "EU") returns error?',
                'self.region = region;');
        });

        test('Edit the initialization parameter', async () => {
            await view().getByTestId('edit-variable-button-region').click();
            await fillEditor('expression', '"US"');
            await clickButton('Save');
            await waitForCode('string region = "US") returns error?');
        });

        test('Delete the initialization parameter', async () => {
            await view().getByTestId('delete-variable-button-region').click();
            await clickButton('Okay');
            await expect(view().getByTestId('edit-variable-button-region')).toHaveCount(0, { timeout: 60000 });
            await waitForCodeRemoved('region');
        });

        test('Open the constructor flow', async () => {
            const frame = view();
            await clickText(frame, 'Advanced');
            await clickText(frame, 'init');
            await expect(frame.getByTestId('title-bar-container')).toContainText('init', { timeout: 60000 });
            await frame.getByTestId('back-button').click();
            await waitForDesigner();
        });

        test('Add a built-in connection', async () => {
            await addHttpConnection('Add a Built-in Connection');
            await fillEditor('url', 'http://localhost:9099');
            await clickButton('Save Connection');
            await view().getByText('Built in', { exact: true }).waitFor({ timeout: 60000 });
            await waitForCode('private final http:Client httpClient;', 'self.httpClient = check new (');
            await view().getByTestId('close-panel-btn').last().click();
        });

        test('Create an agent and view its definition', async () => {
            const frame = view();
            await frame.getByTestId('home-button').click();
            await browseDefinitions();
            await clickText(frame, 'InvoiceAgent');
            await clickButton('Add Agent');
            const node = frame.getByTestId('typed-agent-node');
            await expect(node).toContainText('Answer invoice questions.', { timeout: 120000 });
            await waitForCode('final InvoiceAgent invoiceAgent = check new (check ai:getDefaultModelProvider());');
            await node.locator('vscode-button').first().click();
            await chooseMenuItem('viewDefinition');
            await waitForDesigner();
        });

        test('Rename the definition', async () => {
            const frame = view();
            await frame.getByTitle('Edit name and description').click();
            await frame.getByTestId('name-rename').click({ timeout: 60000 });
            await frame.getByTestId('name-rename-input').locator('input').fill('BillingAgent');
            await frame.getByTestId('name-rename-save').click();
            await treeItem('BillingAgent').waitFor({ timeout: 60000 });
            await waitForCode('public isolated class BillingAgent {', 'final BillingAgent invoiceAgent = check new (');
            await waitForCodeRemoved('InvoiceAgent');
            await view().getByTestId('close-panel-btn').last().click();
        });

        // Runs last, because the agent above has no value for the new parameter.
        test('Add a connection parameter', async () => {
            await addHttpConnection('Add a Connection Parameter');
            await view().getByRole('textbox', { name: 'Input Name' }).fill('billingClient', { timeout: 60000 });
            await clickButton('Add Parameter');
            await waitForCode('http:Client billingClient, ai:Memory? memory = ()', 'self.billingClient = billingClient;');
            await expect(view().getByTestId('edit-variable-button-billingClient')).toBeAttached({ timeout: 60000 });
        });
    });
}
