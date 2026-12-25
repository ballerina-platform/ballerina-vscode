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
import type { Frame, Locator } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { initTest, newProjectPath, page } from '../utils/helpers';
import { DEFAULT_PROJECT_NAME } from '../utils/helpers/constants';
import { logStep } from '../utils/helpers/progress';
import { waitForBISidebarTreeView } from '../utils/helpers/sidebar';
import { ProjectExplorer } from '../utils/pages';
import { openPaletteBelow, paletteItem } from '../workflow/palette';
import { fillExEditor, getWebview } from '../workflow/roleFields';

// A call to a function that can return an error is written with `check`. In a function that returns no error,
// the `check` has nowhere to send it, and the node gets a node-level error (wso2/product-integrator#282).
// Save used to be refused on it, and Fix with AI found only the empty function. The step is now saved and its
// form reopened on the saved source, with the error and Fix with AI.
//
// The fixture declares loadSettings (returns json|error) and processOrder and readConfig, which return nothing.
const PROJECT_TEMPLATE = path.join(__dirname, '..', 'data', 'function_check_error_project');
const SAVED_WITH_ERROR = 'Saved, but this step has an error.';
const NO_ERROR_RETURN = /no matching error return type/;

function functionsSource(): string {
    return fs.readFileSync(path.join(newProjectPath, 'functions.bal'), 'utf-8');
}

// Opens a function's flow diagram from the project tree.
async function openFunction(name: string): Promise<Frame> {
    const projectExplorer = new ProjectExplorer(page.page);
    await projectExplorer.init().catch(() => undefined);
    const row = await projectExplorer.findItemExpanding(name);
    if (!row) {
        throw new Error(`the project tree does not list the function '${name}'`);
    }
    await row.click();
    const webview = await getWebview();
    await webview.getByTestId('bi-diagram-canvas').waitFor({ state: 'visible', timeout: 60000 });
    await webview.getByText(name).first().waitFor({ timeout: 60000 });
    return webview;
}

// Clicks Save and waits for the form to come back on the saved step: the panel stays open, says the step was
// saved with its error, shows the error, and offers Fix with AI.
async function saveAndExpectReopenedWithError(panel: Locator): Promise<void> {
    const saveButton = panel.getByRole('button', { name: 'Save' }).first();
    await saveButton.waitFor({ state: 'visible', timeout: 60000 });
    await expect.poll(() => saveButton.getAttribute('disabled'), { timeout: 30000 }).toBeNull();
    await page.page.keyboard.press('Escape');
    // Clicked through the DOM: a helper popup left open over Save would take a pointer click.
    await saveButton.dispatchEvent('click');
    await panel.getByText(SAVED_WITH_ERROR, { exact: true }).waitFor({ state: 'visible', timeout: 90000 })
        .catch(async (error) => {
            const shown = (await panel.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 800);
            throw new Error(`the form did not reopen on the saved step; the panel shows: ${shown}`, { cause: error });
        });
    await expect(panel.getByText(NO_ERROR_RETURN).first()).toBeVisible();
    await expect(panel.getByRole('button', { name: /Fix with AI/ })).toBeVisible();
}

// Closes the reopened form and checks the saved step stays on the canvas. Closing a panel restores the flow
// from before an unfinished add, so a reopen that left the add unfinished showed an empty flow here. The form
// is left open a while first, as a user reading the error would: the diagram refresh the save triggers lands in
// that time, and one landing after the close would redraw the step and hide the fault.
async function closePanelKeepingStep(webview: Frame, stepLabel: RegExp): Promise<void> {
    await page.page.waitForTimeout(5000);
    await webview.getByTestId('close-panel-btn').filter({ visible: true }).first().click({ force: true });
    await webview.getByTestId('side-panel').waitFor({ state: 'hidden', timeout: 30000 });
    await page.page.waitForTimeout(1500);
    await expect(webview.getByTestId('bi-diagram-canvas').getByText(stepLabel).first()).toBeVisible({ timeout: 5000 });
}

export default function createTests() {
    test.describe.serial('Function Check Error Tests', {
    }, async () => {
        initTest(true, true, undefined, undefined, PROJECT_TEMPLATE);

        test('A call to a custom function that returns an error saves and reopens with the error', async () => {
            logStep('Open processOrder, which returns no error');
            await waitForBISidebarTreeView(page, 60000);
            await page.page.locator(ProjectExplorer.treeItemSelector(DEFAULT_PROJECT_NAME)).first()
                .waitFor({ timeout: 90000 });
            const webview = await openFunction('processOrder');

            logStep('Add a call to loadSettings, which returns json|error');
            const sidePanel = await openPaletteBelow(webview, 'Start');
            await (await paletteItem(sidePanel, 'Statement', 'Call Function')).click({ force: true });
            await (await paletteItem(sidePanel, 'Current Integration', 'loadSettings')).click({ force: true });
            const panel = webview.getByTestId('side-panel');

            logStep('Save: the step is written with check, and its form reopens with the error');
            await saveAndExpectReopenedWithError(panel);
            await expect.poll(functionsSource, { timeout: 90000 })
                .toMatch(/function processOrder\(\) \{\s*json \w+ = check loadSettings\(\);/);
            await expect(webview.getByTestId('bi-diagram-canvas').getByText('loadSettings').first()).toBeVisible();
            await closePanelKeepingStep(webview, /^loadSettings$/);
        });

        test('An io:fileReadJson call saves and reopens with the error', async () => {
            logStep('Open readConfig, which returns no error');
            const webview = await openFunction('readConfig');

            logStep('Add io:fileReadJson from the library functions');
            const sidePanel = await openPaletteBelow(webview, 'Start');
            await (await paletteItem(sidePanel, 'Statement', 'Call Function')).click({ force: true });
            const panel = webview.getByTestId('side-panel');
            // The search box is a web component; its own input takes the text.
            const search = panel.locator('input[placeholder="Search library functions"]').first();
            await search.waitFor({ state: 'visible', timeout: 30000 });
            await search.fill('fileReadJson');
            const fileReadJson = panel.getByText('fileReadJson', { exact: true }).first();
            await fileReadJson.waitFor({ state: 'visible', timeout: 60000 });
            await fileReadJson.click({ force: true });

            logStep('Give it a path and save: the step is written with check, and its form reopens with the error');
            await fillExEditor(webview, 'path', '"settings.json"');
            await saveAndExpectReopenedWithError(panel);
            await expect.poll(functionsSource, { timeout: 90000 })
                .toMatch(/function readConfig\(\) \{\s*json \w+ = check io:fileReadJson\("settings\.json"\);/);
            expect(functionsSource()).toMatch(/import ballerina\/io;/);
            await closePanelKeepingStep(webview, /fileReadJson/);
        });
    });
}
