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
import { Form } from '@wso2/playwright-vscode-tester';
import { addArtifact, BI_INTEGRATOR_LABEL, clickTreeItemAction, domClick, getWebview, initTest, logStep, newProjectPath, page } from '../utils/helpers';
import { ConfigEditor, ProjectExplorer } from '../utils/pages';

// wso2/product-integrator#1513: typing a multiline value into a string configurable used to pile up
// quotes and scatter the next characters, because the box rewrote the text under the cursor.
const MULTILINE_VALUE = 'first line\nsecond line\nthird line';

export default function createTests() {
    test.describe.serial('Configurable Multiline Value Tests', {
    }, async () => {
        initTest();

        test('Enter a multiline value for a string configurable', async () => {
            logStep('Open the Configurable Variables view');
            await addArtifact('Configuration', 'configurable');
            const configEditor = new ConfigEditor(page.page, BI_INTEGRATOR_LABEL);
            await configEditor.init();
            await configEditor.verifyPageLoaded();
            const configurationWebView = configEditor.getWebView();

            logStep('Add the greeting string configurable');
            const form = new Form(page.page, BI_INTEGRATOR_LABEL, configurationWebView);
            await form.switchToFormView(false, configurationWebView);
            await form.fill({
                values: {
                    'Variable Name*Name of the variable': { type: 'input', value: 'greeting' },
                    'Variable Type': { type: 'textarea', value: 'string', additionalProps: { clickLabel: true } },
                }
            });
            // domClick — coordinate clicks can land on the floating Copilot orb instead of Save.
            const saveButton = configurationWebView.getByRole('button', { name: 'Save' });
            await expect(saveButton).toBeEnabled({ timeout: 10000 });
            await domClick(saveButton);
            await configEditor.verifyConfigurableVariable('greeting', '', '');

            logStep('Type three lines into the value box');
            const valueBox = configurationWebView.getByTestId('config-value-greeting').locator('textarea');
            await valueBox.waitFor({ state: 'visible', timeout: 30000 });
            const startHeight = (await valueBox.boundingBox())!.height;
            await valueBox.click();
            const lines = MULTILINE_VALUE.split('\n');
            for (const [index, line] of lines.entries()) {
                await valueBox.pressSequentially(line, { delay: 30 });
                if (index < lines.length - 1) {
                    await valueBox.press('Enter');
                }
            }

            // Exactly the typed text: no stray quotes, nothing scattered after a cursor jump.
            await expect(valueBox).toHaveValue(MULTILINE_VALUE);
            const grownHeight = (await valueBox.boundingBox())!.height;
            expect(grownHeight, 'the value box should grow with a multiline value').toBeGreaterThan(startHeight);
            await valueBox.press('Tab');
            await configEditor.saveChanges();

            logStep('Verify Config.toml holds a TOML multi-line string');
            const configToml = path.join(newProjectPath, 'Config.toml');
            await expect.poll(
                () => (fs.existsSync(configToml) ? fs.readFileSync(configToml, 'utf-8').replace(/\r\n/g, '\n') : ''),
                { timeout: 30000, message: 'multiline value was not written to Config.toml' }
            ).toContain(`greeting = """${MULTILINE_VALUE}"""`);

            // Leave the page and reopen it, so the box remounts with only what the language server returns.
            logStep('Reopen the Configurable Variables view and verify the value read back');
            const projectExplorer = new ProjectExplorer(page.page);
            await projectExplorer.goToOverview();
            // Navigating while the overview is still loading is dropped, so wait for it to be ready first.
            const overview = await getWebview(BI_INTEGRATOR_LABEL, page);
            await overview.getByRole('button', { name: /Add Artifact/i }).waitFor({ timeout: 30000 });
            await clickTreeItemAction(page.page, /^Configurations/, 'View Configuration');
            const reopenedEditor = new ConfigEditor(page.page, BI_INTEGRATOR_LABEL);
            await reopenedEditor.init();
            await reopenedEditor.verifyPageLoaded();
            const reopenedValueBox = reopenedEditor.getWebView().getByTestId('config-value-greeting').locator('textarea');
            await expect(reopenedValueBox).toHaveValue(MULTILINE_VALUE, { timeout: 30000 });
        });
    });
}
