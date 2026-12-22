/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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
import { Form } from '@wso2/playwright-vscode-tester';
import * as fs from 'fs';
import * as path from 'path';
import { clickTreeItemAction, domClick, initTest, logStep, newProjectPath, page } from '../../utils/helpers';
import { ConfigEditor, ProjectExplorer } from '../../utils/pages';
import { BI_INTEGRATOR_LABEL, DEFAULT_PROJECT_NAME } from '../../utils/helpers/constants';
import { FileUtils } from '../../utils/helpers/fileSystem';
import { waitForBISidebarTreeView } from '../../utils/helpers/sidebar';

// Fixture with an Automation already created (per the e2e-writer rule that
// scenarios must not re-create through the UI what another spec already
// covers as its own scenario — automation.spec.ts owns "Create Automation").
const AUTOMATION_PROJECT_TEMPLATE = path.join(__dirname, '..', '..', 'data', 'automation_project');

export default function createTests() {
    // Run Integration Tests
    test.describe.serial('Run Integration Tests', {
    }, async () => {
        initTest(true, true, undefined, undefined, AUTOMATION_PROJECT_TEMPLATE);

        test('Click Run button from toolbar', async () => {
            // 1. Navigate to the BI integration view
            // Cold start on a fresh fixture: the sidebar tree isn't guaranteed
            // to be the active viewlet yet and the LS needs time to index the
            // project (mirrors run-conflict.spec.ts's cold-start warm-up).
            await waitForBISidebarTreeView(page, 60000);
            const projectExplorer = new ProjectExplorer(page.page);
            await projectExplorer.init().catch(() => undefined);
            await page.page
                .locator(ProjectExplorer.treeItemSelector(DEFAULT_PROJECT_NAME))
                .first()
                .waitFor({ timeout: 90000 });
            const mainEntryPoint = await projectExplorer.findItem([DEFAULT_PROJECT_NAME, 'Entry Points', 'main']);

            // Open main.bal in the text editor so that VS Code's ${file} launch
            // variable can be resolved when the debug/run session starts. Without
            // an active text editor, `debug.startDebugging` fails with
            // "Variable ${file} can not be resolved. Please open an editor."
            await FileUtils.openProjectFileInEditor('automation.bal');
            await mainEntryPoint.click();

            // 2. Verify the "Run Integration" button is visible in the editor toolbar
            // Find the "Run Integration" button by aria-label in the editor toolbar actions
            const runButton = page.page.locator('ul.actions-container[role="toolbar"] li.action-item a[role="button"][aria-label="Run Integration"]').first();
            await runButton.waitFor({ timeout: 10000 });

            // 3. Click on the "Run Integration" button
            await runButton.click();

            // Wait until "Running executable" text appears in the terminal panel
            const runningExecutableLocator = page.page.locator('.xterm-screen', { hasText: 'Running executable' }).first();
            await runningExecutableLocator.waitFor({ timeout: 30000 });
        });

        test('Verify terminal opens', async () => {
            // 2. Verify the VS Code terminal panel is visible
            const terminal = page.page.locator('.xterm-screen').first();
            await terminal.waitFor({ timeout: 10000 });
        });

        test('Run with missing config', async () => {
            // Add a required configurable through the Configurable Variables page, as a user would. Run's check
            // for unset configurables asks the language server, and on the Windows runner it did not pick up a
            // config.bal written straight to disk (the page still listed no configurable 90 s later).
            // Clicking the Configurations tree row only selects it; its View Configuration action opens the page.
            // The WSO2 Integrator extension titles it "View Configuration", this extension "View Configurations".
            await clickTreeItemAction(page.page, /^Configurations/, 'View Configuration');
            const configEditor = new ConfigEditor(page.page, BI_INTEGRATOR_LABEL);
            await configEditor.init();
            await configEditor.verifyPageLoaded();
            await configEditor.addNewConfigurableVariable();
            const configWebView = configEditor.getWebView();
            const addForm = new Form(page.page, BI_INTEGRATOR_LABEL, configWebView);
            await addForm.switchToFormView(false, configWebView);
            await addForm.fill({
                values: {
                    'Variable Name*Name of the variable': { type: 'input', value: 'url' },
                    'Variable Type': { type: 'textarea', value: 'string' }
                }
            });
            // Close the type picker the way a user would, with Escape in the type field. Clicking the field's
            // label instead misses on the Windows runner's smaller window, where the open picker covers it.
            const typePicker = configWebView.getByRole('listbox', { name: 'Types' });
            await expect(async () => {
                if (await typePicker.isVisible()) {
                    await page.page.keyboard.press('Escape');
                }
                await expect(typePicker).toBeHidden({ timeout: 1000 });
            }).toPass({ timeout: 15000 });
            const saveButton = configWebView.getByRole('button', { name: 'Save' });
            await expect(saveButton).toBeEnabled({ timeout: 10000 });
            await domClick(saveButton);
            await configEditor.verifyConfigurableVariable('url', '', '');

            // 1. Ensure the project has missing required configurations
            // 2. Click on the "Run Integration" button
            const runButton = page.page.locator('ul.actions-container[role="toolbar"] li.action-item a[role="button"][aria-label="Run Integration"]').first();
            await runButton.waitFor({ timeout: 10000 });
            await runButton.click();

            // 3. Verify a missing configuration popup/dialog is displayed
            // Wait for the native VSCode dialog to appear
            const dialogBox = page.page.locator('.monaco-dialog-box').first();
            await dialogBox.waitFor({ timeout: 15000 });

            // Verify the dialog title "Missing Config.toml file"
            const dialogTitle = page.page.getByText('Missing Config.toml file', { exact: true });
            await dialogTitle.waitFor({ timeout: 5000 });

            // Verify the dialog buttons are present
            // Check if the "Create Config.toml" button is visible
            await page.page.getByText('Create Config.toml', { exact: true }).isVisible();
            // 4. Click "Run Anyway": the run starts without asking again. The run's launch used to
            // check the configurables a second time and show the same dialog within a second or two
            // (product-integrator#399), so the run waited on a second Run Anyway and a Cancel there
            // dropped it silently.
            logStep('Clicking Run Anyway on the "Missing Config.toml file" dialog');
            await page.page.getByText('Run Anyway', { exact: true }).click();
            await expect(dialogTitle).toBeHidden();
            logStep('Missing config dialog closed; checking it does not appear again');
            const askedAgain = await dialogTitle.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
            expect(askedAgain, 'Run Anyway showed the "Missing Config.toml file" dialog again').toBe(false);
            // "Running executable" can't show the run started: an earlier test's terminal already reads
            // it. The `url` configurable is added in this test, so only this run prints its error.
            logStep('Dialog did not reappear; waiting for this run to report the unset url configurable');
            await page.page.locator('.xterm-screen', { hasText: "value not provided for required configurable variable 'url'" }).first().waitFor({ timeout: 30000 });
            logStep('The run started and reported the unset url configurable');
        });

        test('Run after config added', async () => {

            // 1. Ensure the project has missing required configurations
            // 2. Click on the "Run Integration" button
            const runButton = page.page.locator('ul.actions-container[role="toolbar"] li.action-item a[role="button"][aria-label="Run Integration"]').first();
            await runButton.waitFor({ timeout: 10000 });
            await runButton.click();

            // 3. Verify a missing configuration popup/dialog is displayed
            // Wait for the native VSCode dialog to appear
            const dialogBox = page.page.locator('.monaco-dialog-box').first();
            await dialogBox.waitFor({ timeout: 15000 });

            // Verify the dialog title "Missing Config.toml file"
            const dialogTitle = page.page.getByText('Missing Config.toml file', { exact: true });
            await dialogTitle.waitFor({ timeout: 5000 });

            // 4. Create Config.toml only writes the file and opens the Configurables view; it does
            // not start a run. Give `url` a value there.
            logStep('Clicking Create Config.toml on the "Missing Config.toml file" dialog');
            await page.page.getByText('Create Config.toml', { exact: true }).click();
            await expect(dialogTitle).toBeHidden();
            const configEditor = new ConfigEditor(page.page, BI_INTEGRATOR_LABEL);
            await configEditor.init();
            logStep('Setting the url value in Config.toml');
            await configEditor.addConfigTomlValue('url', 'http://localhost:9090');
            await configEditor.verifyNoWarning('url');
            // The view updates before the value is written, and Run reads Config.toml from disk.
            const configToml = path.join(newProjectPath, 'Config.toml');
            await expect.poll(() => fs.existsSync(configToml) ? fs.readFileSync(configToml, 'utf-8') : '', {
                message: 'url was not written to Config.toml',
                timeout: 15000
            }).toContain('http://localhost:9090');

            // 5. Run again: with every configurable set, the run starts without the dialog. Earlier
            // runs' terminals also read "Running executable", so close them first.
            logStep('Closing earlier terminals and running again');
            await page.executePaletteCommand('Terminal: Kill All Terminals');
            await runButton.click();
            const askedAgain = await dialogTitle.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
            expect(askedAgain, 'Run showed the "Missing Config.toml file" dialog after url was set').toBe(false);
            logStep('No dialog; waiting for the run to start');
            const runningExecutableLocator = page.page.locator('.xterm-screen', { hasText: 'Running executable' }).first();
            await runningExecutableLocator.waitFor({ timeout: 30000 });
            logStep('The run started with url set in Config.toml');
        });

        test('Verify process starts', async () => {
            // 1. Click on the "Run Integration" button
            // Wait until "Running executable" text appears in the terminal panel
            const runningExecutableLocator = page.page.locator('.xterm-screen', { hasText: 'Running executable' }).first();
            await runningExecutableLocator.waitFor({ timeout: 30000 });
        });

        test('View run output', async () => {
            // Wait until "Running executable" text appears in the terminal panel
            const runningExecutableLocator = page.page.locator('.xterm-screen', { hasText: "Running executable" }).first();
            await runningExecutableLocator.waitFor({ timeout: 30000 });
        });

        test('Run from command palette', async () => {
            // Earlier runs' terminals also read "Running executable", so close them first: the
            // check below then only passes if this run starts.
            logStep('Closing earlier terminals');
            await page.executePaletteCommand('Terminal: Kill All Terminals');

            // 1. Open the Command Palette (Ctrl+Shift+P / Cmd+Shift+P)
            logStep('Opening the Command Palette');
            await page.page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+P' : 'Control+Shift+P');
            await page.page.waitForTimeout(500);

            // 2. Type "Run Integration"
            await page.page.keyboard.insertText('Run Integration');

            // 3. Verify the command is listed, and 4. select the "BI.project.run" command. Clicking
            // the row, not pressing Enter, so a different top match can't run instead.
            // The palette lists the command under the extension's category, which follows the product name.
            const runCommandTitle = `${BI_INTEGRATOR_LABEL}: Run Integration`;
            const runCommand = page.page.locator('.quick-input-list .monaco-list-row', { hasText: runCommandTitle }).first();
            await runCommand.waitFor({ state: 'visible', timeout: 10000 });
            logStep(`Selecting "${runCommandTitle}"`);
            await runCommand.click();

            // Wait until "Running executable" text appears in the terminal panel
            logStep('Waiting for the run to start');
            const runningExecutableLocator = page.page.locator('.xterm-screen', { hasText: 'Running executable' }).first();
            await runningExecutableLocator.waitFor({ timeout: 30000 });
            logStep('The run started from the Command Palette');
        });

    });


}
