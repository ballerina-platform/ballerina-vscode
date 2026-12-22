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

import { expect, Locator, test } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { BI_INTEGRATOR_LABEL, getWebview, newProjectPath, page } from '../utils/helpers';
import { clickText } from '../api-integration/AgentToolApprovalUtils';
import { clickButton, initAgentProject, view, waitForCode, waitForCodeRemoved } from './agentUtils';

const PROJECT = 'Agentic Integrations & Libraries';

function card(name: string): Locator {
    return view().getByTitle(name, { exact: true });
}

function packages(): string {
    return fs.readFileSync(path.join(newProjectPath, 'Ballerina.toml'), 'utf8');
}

async function openProjectOverview(): Promise<void> {
    await view().getByTestId('home-button').click({ timeout: 60000 });
    await view().getByText(PROJECT).waitFor({ timeout: 60000 });
}

async function addPackage(kind: 'integration' | 'library', name: string): Promise<void> {
    await clickButton('Add');
    const frame = view();
    await frame.getByText('What do you want to add?').waitFor({ timeout: 60000 });
    await frame.locator(`input[value="${kind}"]`).check({ force: true });
    await frame.getByRole('textbox', { name: /Name\*/ }).fill(name);
    await clickButton('Add');
}

async function deletePackage(name: string, title: string): Promise<void> {
    await card(name).hover();
    // The cards are sorted by name, so the button is looked up inside its own card.
    await view().locator('div', { has: card(name) }).filter({ has: view().getByTitle(title) }).last()
        .getByTitle(title).click();
    await page.page.locator('.monaco-dialog-box').getByRole('button', { name: 'Delete' }).click({ timeout: 30000 });
    await expect(card(name)).toHaveCount(0, { timeout: 60000 });
}

export default function createTests() {
    test.describe.serial('Agent Builder Project Overview Tests', {}, async () => {
        initAgentProject('agent_definition_workspace');

        test('Rename the project', async () => {
            await getWebview(BI_INTEGRATOR_LABEL, page);
            // The first load waits for the language server to start and index the project.
            await view().locator('vscode-button', { hasText: 'Add Agent' }).waitFor({ timeout: 180000 });
            await openProjectOverview();
            await view().getByRole('button', { name: 'Edit name' }).click();
            await view().getByRole('textbox', { name: 'Edit name' }).fill('Support Suite');
            await page.page.keyboard.press('Enter');
            await expect.poll(packages, { timeout: 30000 }).toContain('title = "Support Suite"');
        });

        test('Add an integration', async () => {
            await addPackage('integration', 'Billing App');
            await view().getByText('What should your agent do?').waitFor({ timeout: 60000 });
            expect(packages()).toContain('"billing_app"');
            await openProjectOverview();
            await expect(card('Billing App')).toBeVisible();
            await expect(card('Support App')).toBeVisible();
        });

        test('Add a library', async () => {
            await addPackage('library', 'Shared Tools');
            await view().getByText('What should this library provide?').waitFor({ timeout: 60000 });
            expect(packages()).toContain('"shared_tools"');
            await waitForCode('import wso2/strict.library as _;');
        });

        test('Add an agent tool to the library', async () => {
            const frame = view();
            await clickButton('Add Artifact');
            await clickText(frame, 'Agent Tool');
            await frame.getByRole('textbox', { name: /^Name\*Name of the agent tool/ })
                .fill('lookupOrder', { timeout: 60000 });
            await clickButton('Create Tool');
            await waitForCode('@ai:AgentTool public isolated function lookupOrder()');
            await frame.locator('#section-AGENT_TOOL').click({ timeout: 60000 });
            await frame.getByRole('button', { name: 'Open lookupOrder' }).waitFor({ timeout: 60000 });
        });

        test('Delete the agent tool from the library', async () => {
            const frame = view();
            await frame.getByRole('button', { name: 'Open lookupOrder' }).hover();
            await frame.getByRole('button', { name: 'Delete artifact' }).click();
            await waitForCodeRemoved('lookupOrder');
            await frame.getByText('What should this library provide?').waitFor({ timeout: 60000 });
        });

        test('Delete the library and an integration', async () => {
            await openProjectOverview();
            await deletePackage('Shared Tools', 'Delete library');
            await deletePackage('Billing App', 'Delete integration');
            await expect(card('Support App')).toBeVisible();
            expect(packages()).not.toMatch(/shared_tools|billing_app/);
            for (const name of ['shared_tools', 'billing_app']) {
                expect(fs.existsSync(path.join(newProjectPath, name))).toBe(false);
            }
        });

        test('Open an integration from its card', async () => {
            await card('Support App').click();
            await view().getByText('What should your agent do?').waitFor({ timeout: 60000 });
        });
    });
}
