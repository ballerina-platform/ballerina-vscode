/**
 * Copyright (c) 2026, WSO2 LLC. (http://www.wso2.org)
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
import type { Frame, Locator } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { switchToIFrame } from '@wso2/playwright-vscode-tester';
import {
    BI_INTEGRATOR_LABEL, BI_WEBVIEW_NOT_FOUND_ERROR, createArtifactAndGetWebview, domClick, initTest, newProjectPath,
    page, submitArtifactCreation,
} from '../utils/helpers';
import { DEFAULT_PROJECT_NAME } from '../utils/helpers/constants';
import { logStep } from '../utils/helpers/progress';
import { ProjectExplorer } from '../utils/pages';
import { fillUnderLabel, openPaletteBelow, workflowPaletteItem } from './palette';

// Workflow forms built from an empty project, then reopened: what the designer wrote must come back
// from source (wso2/product-integrator#2624, #2493, #2422).
const EMPTY_PROJECT_TEMPLATE = path.join(__dirname, '..', 'data', 'empty_project');

// Every .bal file of the project, joined: the designer decides which file a declaration lands in.
function projectSource(): string {
    return fs.readdirSync(newProjectPath)
        .filter((name) => name.endsWith('.bal'))
        .map((name) => fs.readFileSync(path.join(newProjectPath, name), 'utf-8'))
        .join('\n');
}

// Opens the automation and waits until its diagram shows the node the previous test added. Right after a save the
// canvas can still draw the model from before it, and a + taken from that model inserts at stale positions.
async function openAutomationShowing(nodeText: string | RegExp): Promise<Frame> {
    const projectExplorer = new ProjectExplorer(page.page);
    await projectExplorer.init().catch(() => undefined);
    const automation = await projectExplorer.findItem([DEFAULT_PROJECT_NAME, 'Entry Points', 'main'], 30000);
    await automation?.click();
    const webview = await getWebview();
    const canvas = webview.getByTestId('bi-diagram-canvas');
    const exact = typeof nodeText === 'string';
    await canvas.getByText(nodeText, { exact }).filter({ visible: true }).first().waitFor({ timeout: 60000 });
    return webview;
}

const AUTOMATION_HEADER = /public function main\(\) returns error\? \{/;

async function getWebview(): Promise<Frame> {
    const webview = await switchToIFrame(BI_INTEGRATOR_LABEL, page.page, 60000);
    if (!webview) {
        throw new Error(BI_WEBVIEW_NOT_FOUND_ERROR);
    }
    return webview;
}

// Writes an expression field through its CodeMirror view; see diagram/flow-nodes.spec.ts.
async function fillExEditor(webview: Frame, key: string, value: string): Promise<void> {
    const container = webview.locator(`[data-testid="ex-editor-${key}"]`);
    await container.waitFor({ state: 'visible', timeout: 30000 });
    await container.locator('.cm-content').first().waitFor({ state: 'attached', timeout: 30000 });
    await container.evaluate((element, text) => {
        const cmContent = element.querySelector('.cm-content') as HTMLElement & { cmView?: { view?: any } };
        const view = cmContent?.cmView?.view;
        if (!view) {
            throw new Error('CodeMirror view not found in ex-editor container');
        }
        view.focus();
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    }, value);
}

// The identifier fields validate after each edit, and Save stays disabled until the last result is in.
async function waitForEnabled(button: Locator): Promise<void> {
    await button.waitFor({ state: 'visible', timeout: 60000 });
    await expect.poll(() => button.getAttribute('disabled'), { timeout: 30000 }).toBeNull();
    await page.page.waitForTimeout(500);
}

// Fills the Workflow Activity form's name and saves it; returns once the activity is in the source.
async function createActivity(webview: Frame, name: string): Promise<void> {
    const nameInput = webview.getByRole('textbox', { name: /Activity Name/ }).first();
    await nameInput.waitFor({ timeout: 60000 });
    await nameInput.fill(name);
    await nameInput.press('Tab');
    const saveButton = webview.getByRole('button', { name: 'Save' }).first();
    await waitForEnabled(saveButton);
    await saveButton.click({ force: true });
    await expect.poll(projectSource, { timeout: 90000 }).toMatch(new RegExp(`@workflow:Activity\\s+function ${name}\\(`));
}

export default function createTests() {
    test.describe.serial('Workflow Form Tests', {
    }, async () => {
        initTest(true, true, undefined, undefined, EMPTY_PROJECT_TEMPLATE);
        // The failure summary is only printed once the whole group ends; log each failure as it happens so a
        // group that runs out of time still says what went wrong.
        test.afterEach(async ({ }, testInfo) => {
            for (const error of testInfo.errors) {
                console.log(`  ✖ ${testInfo.title}: ${(error.message ?? '').split('\n').slice(0, 6).join(' | ')}`);
            }
        });

        test('Create a workflow without an input and wait for a data event', async () => {
            logStep('Create the Durable Workflow artifact with a name only');
            const artifactWebView = await createArtifactAndGetWebview('Durable Workflow', 'workflow');
            const nameInput = artifactWebView.getByRole('textbox', { name: /^Name/ }).first();
            await nameInput.waitFor({ timeout: 60000 });
            await nameInput.fill('orderWorkflow');
            await nameInput.press('Tab');
            await submitArtifactCreation(artifactWebView);
            const webview = await getWebview();
            await webview.getByTestId('start-node').waitFor({ timeout: 120000 });
            // No input type was given, so the workflow takes the context only.
            expect(projectSource()).toMatch(/function orderWorkflow\(workflow:Context \w+\)/);

            logStep('Add an Await Data step for a boolean data event named payment');
            const sidePanel = await openPaletteBelow(webview, 'Start');
            await sidePanel.clickNode('Await Data');
            const panel = sidePanel.getLocator();
            const variable = panel.getByRole('textbox', { name: /Data Receive Variable Name/ }).first();
            await variable.waitFor({ timeout: 60000 });
            await variable.fill('payment');
            await fillUnderLabel(panel, 'Data Type', 'boolean');
            const dataName = panel.getByRole('textbox', { name: /^Data Name/ }).first();
            await dataName.fill('payment');
            await dataName.press('Escape');
            // Add reads the entry sub-form's state, which commits a beat after typing; a press before that is
            // ignored and leaves the sub-form open, so retry until Cancel is gone.
            const cancel = panel.getByRole('button', { name: 'Cancel' });
            for (let attempt = 0; attempt < 4; attempt++) {
                await page.page.waitForTimeout(800);
                await domClick(panel.getByRole('button', { name: 'Add' }).first());
                if (await cancel.waitFor({ state: 'hidden', timeout: 5000 }).then(() => true, () => false)) {
                    break;
                }
            }
            await expect(cancel).toBeHidden();
            const saveButton = panel.getByRole('button', { name: 'Save' }).first();
            await waitForEnabled(saveButton);
            await saveButton.click({ force: true });

            logStep('The data record is the workflow\'s second parameter');
            await expect.poll(projectSource, { timeout: 90000 }).toMatch(/future<boolean> payment;/);
            // The record follows the context directly: the data lookup must not assume a third parameter.
            expect(projectSource()).toMatch(/function orderWorkflow\(workflow:Context \w+, \w+ \w+\)/);
            await saveButton.waitFor({ state: 'hidden', timeout: 60000 });
        });

        test('Open the activity list from the palette search and keep a typed activity name', async () => {
            const webview = await getWebview();
            logStep('Search the palette for Call Activity and pick the result');
            const sidePanel = await openPaletteBelow(webview, 'Start');
            const panel = sidePanel.getLocator();
            const search = panel.locator('input[placeholder*="Search"], input[type="text"]').first();
            await search.waitFor({ timeout: 60000 });
            await search.fill('Call Activity');
            // The cross-kind search is debounced and then asks the language server; its results replace the list.
            const result = panel.getByText('Call Activity', { exact: true }).last();
            await result.waitFor({ state: 'visible', timeout: 90000 });
            await domClick(result);
            // #2624: the pick opens the activity list rather than collapsing the panel. An empty project has no
            // Current Integration section yet; the prebuilt activities and the empty-state link are what shows.
            const prebuilt = panel.getByText('Prebuilt Activities', { exact: true }).first();
            if (!await prebuilt.waitFor({ timeout: 60000 }).then(() => true, () => false)) {
                const shown = (await panel.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
                throw new Error(`picking Call Activity from the search results did not open the activity list; the panel shows: ${shown}`);
            }

            logStep('Create the first activity from the empty-state link');
            await domClick(panel.getByText(/^\+?\s*Create Activity$/).first());
            await createActivity(webview, 'chargeCard');

            logStep('Create a second activity while the list is still refreshing');
            // After the save the list is restored at once and refreshed for up to six seconds; the form
            // opened in that window must keep what is typed (#2422). The list now has a Current Integration
            // section, whose header carries the + for another activity.
            await panel.getByText('Current Integration', { exact: true }).first().waitFor({ timeout: 60000 });
            await domClick(panel.getByTestId('node-list-action-onAddFunction').first());
            const nameInput = webview.getByRole('textbox', { name: /Activity Name/ }).first();
            await nameInput.waitFor({ timeout: 60000 });
            await nameInput.fill('notifyCustomer');
            await page.page.waitForTimeout(8000);
            await expect(nameInput).toBeVisible();
            await expect(nameInput).toHaveValue('notifyCustomer');
            await nameInput.press('Tab');
            const saveButton = webview.getByRole('button', { name: 'Save' }).first();
            await waitForEnabled(saveButton);
            await saveButton.click({ force: true });
            await expect.poll(projectSource, { timeout: 90000 }).toMatch(/@workflow:Activity\s+function notifyCustomer\(/);

            logStep('The refreshed list offers both activities');
            await panel.getByText('chargeCard', { exact: true }).first().waitFor({ timeout: 120000 });
            await panel.getByText('notifyCustomer', { exact: true }).first().waitFor({ timeout: 120000 });

            logStep('Call the first activity from the workflow');
            // The activity's own diagram is reached from its call node; the overview on this build does not list activities.
            await domClick(panel.getByText('chargeCard', { exact: true }).first());
            const callPanel = panel.getByRole('combobox', { name: /Retry Policy/ });
            await callPanel.waitFor({ timeout: 60000 });
            const callSave = panel.getByRole('button', { name: 'Save' }).first();
            await waitForEnabled(callSave);
            await callSave.click({ force: true });
            await expect.poll(projectSource, { timeout: 90000 }).toMatch(/callActivity\(chargeCard/);
            await callSave.waitFor({ state: 'hidden', timeout: 60000 });

            logStep('Reopen the call node: its form reads the activity from source');
            // On this build neither the overview nor the project tree lists activities, so the call node is the
            // form that reopens from source here; the activity's own edit form is covered by the unit tests.
            const canvas = webview.getByTestId('bi-diagram-canvas');
            const callNode = canvas.getByText('chargeCard', { exact: true }).filter({ visible: true }).last();
            await callNode.waitFor({ timeout: 60000 });
            await callNode.click({ force: true, timeout: 10000 }).catch(() => callNode.dispatchEvent('click'));
            const callForm = panel.getByRole('combobox', { name: /Retry Policy/ });
            if (!await callForm.waitFor({ timeout: 15000 }).then(() => true, () => false)) {
                await callNode.dispatchEvent('click');
                await callForm.waitFor({ timeout: 60000 });
            }
            // The node on the canvas and the form it opens are both read from the source written above; the
            // form names the activity in its header only on some builds, so that is not required.
            expect(projectSource()).toMatch(/callActivity\(chargeCard/);
            await domClick(webview.getByTestId('close-panel-btn').first());
        });

        test('Send data to the workflow from the automation and reopen the node', async () => {
            logStep('Open the automation and add a Send Data step');
            const projectExplorer = new ProjectExplorer(page.page);
            await projectExplorer.init().catch(() => undefined);
            const automation = await projectExplorer.findItem([DEFAULT_PROJECT_NAME, 'Entry Points', 'main'], 30000);
            await automation?.click();
            const webview = await getWebview();
            await webview.getByTestId('start-node').waitFor({ timeout: 60000 });
            const sidePanel = await openPaletteBelow(webview, 'Start');
            const panel = sidePanel.getLocator();
            await domClick(await workflowPaletteItem(sidePanel, 'Send Data Event'));

            logStep('The only workflow is selected and its data event offered');
            const workflowName = panel.getByRole('combobox', { name: /Workflow Name/ });
            await workflowName.waitFor({ timeout: 60000 });
            await expect(workflowName).toHaveText(/orderWorkflow/, { timeout: 60000 });
            // #2493: Data Name follows the selected workflow's data record.
            const dataName = panel.getByRole('combobox', { name: /Data Name/ });
            await expect(dataName).toHaveText(/payment/, { timeout: 60000 });
            await fillExEditor(webview, 'workflowId', '"wf-1"');
            await fillExEditor(webview, 'data', 'true');
            const saveButton = panel.getByRole('button', { name: 'Save' }).first();
            await waitForEnabled(saveButton);
            // Both fields' helper popups stay open; in the 1024x720 Windows window the lower one covers Save, so a
            // coordinate click lands on the popup. A DOM click reaches the button itself.
            await domClick(saveButton);
            await expect.poll(projectSource, { timeout: 90000 }).toMatch(/sendData\(orderWorkflow, "wf-1", "payment", true\)/);
            await saveButton.waitFor({ state: 'hidden', timeout: 60000 });
            // The saved form stays mounted for a moment after Save hides; a reopen before it goes reads that form.
            await webview.getByTestId('side-panel').waitFor({ state: 'detached', timeout: 60000 });

            logStep('Reopen the node: the form shows what the source holds');
            await domClick(webview.getByTestId('bi-diagram-canvas').getByText(/payment/).filter({ visible: true }).first());
            await expect(panel.getByRole('combobox', { name: /Workflow Name/ })).toHaveText(/orderWorkflow/, { timeout: 60000 });
            await expect(panel.getByRole('combobox', { name: /Data Name/ })).toHaveText(/payment/, { timeout: 60000 });
            // The string can reopen in Expression mode ("wf-1") or Text mode (wf-1, no quotes); both hold "wf-1".
            await expect.poll(() => webview.locator('[data-testid="ex-editor-workflowId"] .cm-content').textContent(), { timeout: 30000 }).toMatch(/^"?wf-1"?$/);
            await domClick(webview.getByTestId('close-panel-btn').first());
        });

        test('Run the workflow from the automation: the form opens at once with the only workflow selected', async () => {
            logStep('Pick Run Workflow from the palette');
            const webview = await openAutomationShowing(/payment/);
            const sidePanel = await openPaletteBelow(webview, 'Start');
            const panel = sidePanel.getLocator();
            await domClick(await workflowPaletteItem(sidePanel, 'Run Workflow'));

            logStep('No workflow list in between: the form holds the project\'s only workflow');
            const workflow = panel.getByRole('combobox', { name: /^Workflow/ });
            await workflow.waitFor({ timeout: 60000 });
            await expect(workflow).toHaveText(/orderWorkflow/, { timeout: 60000 });
            await expect(panel.getByText('Current Integration', { exact: true })).toBeHidden();
            // The workflow takes no input, so the form offers none; the id variable keeps its default.
            await expect(panel.getByRole('textbox', { name: /Workflow ID Variable Name/ })).toHaveValue('workflowId');
            await expect(panel.getByText(/^Input\*?$/)).toBeHidden();
            const saveButton = panel.getByRole('button', { name: 'Save' }).first();
            await waitForEnabled(saveButton);
            await saveButton.click({ force: true });
            await expect.poll(projectSource, { timeout: 90000 }).toMatch(/string workflowId = check workflow:run\(orderWorkflow\);/);
            expect(projectSource()).toMatch(AUTOMATION_HEADER);
            await saveButton.waitFor({ state: 'hidden', timeout: 60000 });
        });

        test('Run the workflow under a chosen id and reopen the node', async () => {
            logStep('Pick Run with ID from the palette');
            const webview = await openAutomationShowing('Run Workflow');
            const sidePanel = await openPaletteBelow(webview, 'Start');
            const panel = sidePanel.getLocator();
            await domClick(await workflowPaletteItem(sidePanel, 'Run with ID'));

            logStep('The form holds the only workflow and asks for the instance id');
            const workflow = panel.getByRole('combobox', { name: /^Workflow/ });
            await workflow.waitFor({ timeout: 60000 });
            await expect(workflow).toHaveText(/orderWorkflow/, { timeout: 60000 });
            await fillExEditor(webview, 'instanceId', 'order-1');
            const variable = panel.getByRole('textbox', { name: /Workflow ID Variable Name/ }).first();
            await variable.fill('orderRunId');
            await variable.press('Tab');
            const saveButton = panel.getByRole('button', { name: 'Save' }).first();
            await waitForEnabled(saveButton);
            await saveButton.click({ force: true });
            // The id field opens in text mode, so the plain id typed there is written as a string template.
            await expect.poll(projectSource, { timeout: 90000 })
                .toMatch(/string orderRunId = check workflow:runWithId\(orderWorkflow, string `order-1`\);/);
            expect(projectSource()).toMatch(AUTOMATION_HEADER);
            await saveButton.waitFor({ state: 'hidden', timeout: 60000 });

            logStep('Reopen the node: the form reads the workflow and the id from source');
            // By its own label: the Run Workflow node above it shows the same workflow name.
            const canvas = webview.getByTestId('bi-diagram-canvas');
            const node = canvas.getByText('Run with ID', { exact: true }).filter({ visible: true }).last();
            await node.waitFor({ timeout: 60000 });
            await node.click({ force: true, timeout: 10000 }).catch(() => node.dispatchEvent('click'));
            const reopened = panel.getByRole('combobox', { name: /^Workflow/ });
            if (!await reopened.waitFor({ timeout: 15000 }).then(() => true, () => false)) {
                await node.dispatchEvent('click');
                await reopened.waitFor({ timeout: 60000 });
            }
            await expect(reopened).toHaveText(/orderWorkflow/, { timeout: 60000 });
            await expect.poll(() => webview.locator('[data-testid="ex-editor-instanceId"] .cm-content').textContent(), { timeout: 30000 }).toMatch(/order-1/);
            await expect(panel.getByRole('textbox', { name: /Workflow ID Variable Name/ })).toHaveValue('orderRunId');
            await domClick(webview.getByTestId('close-panel-btn').first());
        });
    });
}
