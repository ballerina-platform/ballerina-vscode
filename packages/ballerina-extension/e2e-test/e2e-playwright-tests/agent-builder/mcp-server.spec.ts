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
import path from 'path';
import { BI_INTEGRATOR_LABEL, getWebview, newProjectPath, page } from '../utils/helpers';
import { diagramClick } from '../api-integration/AgentToolApprovalUtils';
import { chooseMenuItem, clickButton, initAgentProject, view, waitForCode, waitForCodeRemoved } from './agentUtils';

function toolRow() {
    return view().getByTestId('service-agent-view-resource');
}

async function openMcpForm(): Promise<void> {
    await view().getByTitle('Add an MCP server to this project').click({ timeout: 180000 });
}

async function deleteServer(basePath: string): Promise<void> {
    await view().getByTestId('home-button').click();
    const card = view().locator('.node', { has: page.page.locator(`[title="Open ${basePath}"]`) });
    await card.locator('vscode-button').click({ timeout: 60000 });
    await chooseMenuItem('delete');
    await page.page.locator('.monaco-dialog-box').getByRole('button', { name: 'Delete Service' })
        .click({ timeout: 30000 });
    await expect(card).toHaveCount(0, { timeout: 60000 });
}

export default function createTests() {
    test.describe.serial('Agent Builder MCP Server Tests', {}, async () => {
        initAgentProject();

        test('Create an MCP server from scratch', async () => {
            await getWebview(BI_INTEGRATOR_LABEL, page);
            await openMcpForm();
            await clickButton('Create');
            await view().getByText('No tools found. Add a new tool.').waitFor({ timeout: 120000 });
            await waitForCode('listener mcpv2:StreamableHttpListener mcpListener = new (8080);',
                'info: {name: "MCP Service", version: "1.0.0"}',
                'service mcpv2:StreamableHttpService /mcp on mcpListener');
        });

        test('Add a tool', async () => {
            const frame = view();
            await clickButton('Add Tool');
            await frame.getByRole('textbox', { name: /^Tool Name/ }).fill('getOrderStatus', { timeout: 60000 });
            await frame.locator('textarea[name="documentation"]').first().fill('Returns the status of an order');
            await frame.getByText('Add Parameter', { exact: true }).click();
            // The parameter's type is string unless it is changed.
            await frame.getByRole('textbox', { name: /^Name\*The parameter's identifier/ }).fill('orderId');
            await clickButton('Add');
            await frame.locator('textarea[name="returnType"]').click();
            await page.page.keyboard.insertText('string');
            await page.page.keyboard.press('Escape');
            await clickButton('Save');
            await waitForCode('# Returns the status of an order',
                'remote function getOrderStatus(string orderId) returns string {');
            await expect(frame.getByTestId('title-bar-container')).toContainText('getOrderStatus', { timeout: 60000 });
            await frame.getByTestId('back-button').click();
            await expect(toolRow()).toContainText('getOrderStatus', { timeout: 60000 });
        });

        test('Edit the tool', async () => {
            await toolRow().locator('#bi-edit vscode-button').click();
            const description = view().locator('textarea[name="documentation"]').first();
            await description.fill('Looks up an order', { timeout: 60000 });
            await clickButton('Save');
            await waitForCode('# Looks up an order', 'remote function getOrderStatus(string orderId) returns string {');
        });

        test('Configure the server', async () => {
            await clickButton('Configure');
            await view().getByRole('textbox', { name: /^Base Path/ }).fill('/orders', { timeout: 60000 });
            await clickButton('Save Changes');
            await waitForCode('service mcpv2:StreamableHttpService /orders on mcpListener');
            await view().getByTestId('back-button').click();
            await expect(toolRow()).toContainText('getOrderStatus', { timeout: 60000 });
        });

        test('Delete the tool', async () => {
            await toolRow().locator('#bi-delete vscode-button').click();
            await clickButton('Delete');
            await view().getByText('No tools found. Add a new tool.').waitFor({ timeout: 60000 });
            await waitForCodeRemoved('getOrderStatus');
        });

        test('Delete the server', async () => {
            await deleteServer('/orders');
            await waitForCodeRemoved('StreamableHttpService', 'mcpListener');
        });

        test('Create an MCP server from an OpenAPI specification', async () => {
            const frame = view();
            await openMcpForm();
            await frame.getByText('Import From OpenAPI Specification').click({ timeout: 60000 });
            await frame.locator('#file-selector-btn').click();
            const file = page.page.locator('.quick-input-widget input[type="text"]').first();
            await file.fill(path.join(newProjectPath, 'orders.yaml'), { timeout: 30000 });
            await page.page.keyboard.press('Enter');
            await clickButton('Next');
            await frame.getByText('Configure MCP Service from OpenAPI Spec').waitFor({ timeout: 60000 });
            await clickButton('Next');
            await frame.getByText('Selected 1 out of 1 tools').waitFor({ timeout: 60000 });
            await clickButton('Create with 1 tool');
            await expect(toolRow()).toContainText('getOrder', { timeout: 120000 });
            await waitForCode('service mcpv2:StreamableHttpService /orders on mcpListener',
                'isolated remote function getOrder(string orderId) returns string|error {',
                'check apiClient->get(string `/orders/${orderId}`)');
        });
    });
}
