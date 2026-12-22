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

// Creating a project from the WSO2 Integrator welcome, through the Create flow the Ballerina
// extension serves to it. This flow broke in Ballerina extension 6.0.2
// (wso2/product-integrator#3135): the Create screen showed "Update required" because the
// extension's websocket bridge crashed on the form's first request. Every other spec opens a
// template project copied from disk, so this is the only one that creates a project through the UI.
// Scenario: e2e-test/e2e-authoring/scenarios/project-creation.

import { expect, Frame, test } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { BI_INTEGRATOR_LABEL, wiActivitySelector, closeVSCodeForNextSpec, domClick, getWebview, initTest, logStep, page, runPaletteCommand } from '../utils/helpers';
import { dataFolder } from '../utils/helpers/setup';

/**
 * Opens the Create screen and waits for its handshake to settle. From an empty window the
 * WSO2 Integrator side bar offers Get Started; once a project is open it shows the project
 * instead, so the welcome page is opened from the command palette.
 */
async function openCreateScreen(from: 'sidebar' | 'palette'): Promise<Frame> {
    const workbench = page.page;
    if (from === 'sidebar') {
        logStep('Open the WSO2 Integrator side bar and click Get Started');
        const activity = workbench.locator(wiActivitySelector('#workbench\\.parts\\.activitybar a.action-label')).first();
        await activity.waitFor({ state: 'visible', timeout: 120000 });
        await activity.click();
        await workbench.locator('#workbench\\.parts\\.sidebar').getByRole('button', { name: 'Get Started' }).first().click({ timeout: 60000 });
    } else {
        // The reopened window restores the earlier Welcome tab without its content; close it so
        // the command opens a live one.
        logStep('Close all editors');
        await runPaletteCommand(workbench, 'View: Close All Editors');
        logStep('Run "WSO2 Integrator: Open Welcome Page" from the command palette');
        await runPaletteCommand(workbench, 'WSO2 Integrator: Open Welcome Page');
        // The project's overview can open after it and take the front, hiding the welcome.
        logStep('Bring the Welcome tab to the front');
        const tab = workbench.locator('.tabs-container .tab', { hasText: 'Welcome' }).last();
        await tab.waitFor({ state: 'visible', timeout: 30000 });
        await page.page.waitForTimeout(3000);
        await tab.click();
    }

    let welcome = await getWebview('Welcome', page);
    const projectName = welcome.getByRole('textbox', { name: /^Project name/ });
    if (!await projectName.isVisible({ timeout: 5000 }).catch(() => false)) {
        logStep('Click Create on the "Create a Project" card');
        await welcome.getByRole('heading', { name: 'Create a Project' }).first().waitFor({ timeout: 60000 });
        await welcome.getByRole('button', { name: 'Create', exact: true }).first().click();
        welcome = await getWebview('Welcome', page);
    }

    // The form asks the extension for its capabilities over the bridge (up to 5 s) before it
    // shows the fields, or "Update required" when it gets no answer.
    logStep('Wait for the Create screen to connect to the extension');
    await welcome.getByRole('textbox', { name: /^Project name/ }).or(welcome.getByText('Update required')).first()
        .waitFor({ timeout: 30000 });
    await expect(welcome.getByText('Update required')).toHaveCount(0);
    return welcome;
}

/** Fills the project part of the Create screen and picks the starting point. */
async function fillProject(welcome: Frame, name: string, projectDir: string, startingPoint: 'Integration' | 'Library') {
    logStep(`Enter project "${name}" at ${projectDir}, starting with ${startingPoint}`);
    await welcome.getByRole('textbox', { name: /^Project name/ }).fill(name);
    await welcome.getByRole('textbox', { name: 'Location', exact: true }).fill(projectDir);
    // The radio input sits under its card, which takes the pointer events.
    await domClick(welcome.getByRole('radio', { name: new RegExp(startingPoint) }));
}

/**
 * The form's Create button, once the form has settled on a new project and the button is
 * enabled. Path validation runs as the fields change and holds the button meanwhile, and a
 * click on a disabled button is dropped without an error. Until validation reaches the typed
 * location, the form can still describe the window's open project as the target, with Create
 * enabled, and a click then adds to that project instead of creating one.
 *
 * The label depends on the product: the Integrator reads "Create Integration" whichever
 * starting point is picked, and Agent Builder reads "Create".
 */
async function enabledCreateButton(welcome: Frame) {
    await expect(welcome.getByText('You are creating a new project')).toBeVisible({ timeout: 30000 });
    const create = welcome.getByRole('button', { name: /^Create( Integration)?$/ });
    await expect(create).toBeEnabled({ timeout: 30000 });
    return create;
}

const readToml = (dir: string) => fs.readFileSync(path.join(dir, 'Ballerina.toml'), 'utf8');

async function waitForFile(file: string, timeout: number) {
    await expect.poll(() => fs.existsSync(file), { timeout, message: `waiting for ${file}` }).toBe(true);
}

export default function createTests() {
    // One window for both tests: each create reopens the window on its new project, and a second
    // initTest would reload that window onto a folder its wipe had just deleted. Serial because the
    // library test runs on the window the integration test left on Shop.
    test.describe.serial('Project Creation', () => {
        initTest(false);
        // The window is left on Toolkit, under dataFolder. The next spec's initTest wipes dataFolder
        // and would reload the window onto the deleted folder, so it gets a fresh launch instead.
        test.afterAll(closeVSCodeForNextSpec);

        test('Create a project with an integration from the WSO2 Integrator welcome', async () => {
            const welcome = await openCreateScreen('sidebar');
            const projectDir = path.join(dataFolder, 'shop');
            await fillProject(welcome, 'Shop', projectDir, 'Integration');
            await welcome.getByRole('textbox', { name: /^Integration name/ }).fill('Orders');

            logStep('Click Create');
            await domClick(await enabledCreateButton(welcome));

            logStep('Wait for the window to land on the new integration');
            const integrationDir = path.join(projectDir, 'orders');
            await waitForFile(path.join(integrationDir, 'main.bal'), 120000);
            const overview = await getWebview(BI_INTEGRATOR_LABEL, page);
            await overview.getByText('Add Integration').or(overview.getByText('Add Artifact')).first().waitFor({ timeout: 180000 });

            logStep('Check the project and integration on disk');
            await expect.poll(() => readToml(projectDir), { timeout: 30000 }).toMatch(/packages = \["orders"\]/);
            const workspaceToml = readToml(projectDir);
            expect(workspaceToml).toContain('[workspace]');
            expect(workspaceToml).toMatch(/title = "Shop"/);
            const packageToml = readToml(integrationDir);
            expect(packageToml).toMatch(/name = "orders"/);
            expect(packageToml).toMatch(/title = "Orders"/);
            expect(fs.existsSync(path.join(integrationDir, 'automation.bal'))).toBe(true);
        });

        test('Create a project with a library from the WSO2 Integrator welcome', async () => {
            const welcome = await openCreateScreen('palette');
            const projectDir = path.join(dataFolder, 'toolkit');
            await fillProject(welcome, 'Toolkit', projectDir, 'Library');
            await welcome.getByRole('textbox', { name: /^Library Name/ }).fill('Strings');

            logStep('Click Create');
            await domClick(await enabledCreateButton(welcome));

            logStep('Check the project and library on disk');
            const libraryDir = path.join(projectDir, 'strings');
            await waitForFile(path.join(libraryDir, 'lib.bal'), 180000);
            // The workspace Ballerina.toml is written first and lists the library a moment later.
            await expect.poll(() => readToml(projectDir), { timeout: 30000 }).toMatch(/packages = \["strings"\]/);
            expect(readToml(projectDir)).toMatch(/title = "Toolkit"/);
            expect(readToml(libraryDir)).toMatch(/title = "Strings"/);
            expect(fs.existsSync(path.join(libraryDir, 'main.bal'))).toBe(false);
        });
    });
}
