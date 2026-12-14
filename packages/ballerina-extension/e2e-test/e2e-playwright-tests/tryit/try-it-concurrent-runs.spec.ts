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
import * as fs from 'fs';
import * as path from 'path';
import { initTest, logStep, newProjectPath, page, stopAllRunningIntegrations, toggleNotifications } from '../utils/helpers';
import { waitForBISidebarTreeView } from '../utils/helpers/sidebar';
import { getWebView, openServiceDesigner, requestLines, tryItAutoRun, waitForStatus } from './try-it-auto-run';

// Two-package workspace: alpha_service (`/alpha` on 9094) and beta_service (`/beta` on 9096).
// beta_service's module `init()` sleeps 12 seconds, so it listens about 12 seconds after its
// run starts while alpha_service is already listening.
const WORKSPACE_TEMPLATE = path.join(__dirname, '..', 'data', 'tryit_concurrent_workspace');
const ALPHA_URL = 'http://localhost:9094/alpha/ping';
const BETA_URL = 'http://localhost:9096/beta/ping';
const RUN_BUTTON_SELECTOR = 'ul.actions-container[role="toolbar"] li.action-item a[role="button"][aria-label="Run Integration"]';

function treeItem(name: string) {
    return page.page.locator(`div[role="treeitem"][aria-label="${name}"], div[role="treeitem"][aria-label^="${name}, "]`).first();
}

// Opens the integration's own overview, so Run and Try It target that integration. Each package
// row has its own "Show Visualizer" action; it shows on hover, and on the selected row.
async function openIntegration(name: string) {
    logStep(`Open the overview of '${name}'`);
    const item = treeItem(name);
    await item.waitFor({ timeout: 90000 });
    for (let attempt = 0; attempt < 3; attempt++) {
        await item.hover();
        const showVisualizer = item.getByRole('button', { name: 'Show Visualizer' }).first();
        if (await showVisualizer.waitFor({ timeout: 7000 }).then(() => true, () => false)) {
            await showVisualizer.click();
            await page.page.waitForTimeout(2500);
            return;
        }
    }
    throw new Error(`'Show Visualizer' did not appear for '${name}'`);
}

export default function createTests() {
    test.describe.serial('Try It With Concurrent Runs Tests', {}, async () => {
        initTest(true, true, undefined, undefined, WORKSPACE_TEMPLATE);

        test.afterAll(async () => {
            await page.page.keyboard.press('Escape').catch(() => undefined);
            await stopAllRunningIntegrations();
            await toggleNotifications(true);
        });

        test('Run alpha_service', async () => {
            await toggleNotifications(false);
            logStep('Wait for the BI sidebar and workspace tree');
            await waitForBISidebarTreeView(page, 60000);
            await openIntegration('alpha_service');

            logStep('Click Run Integration');
            const runButton = page.page.locator(RUN_BUTTON_SELECTOR).first();
            await runButton.waitFor({ timeout: 10000 });
            await runButton.click();
            const picker = page.page.locator('.quick-input-widget').first();
            if (await picker.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false)) {
                logStep('Answer the integration picker with alpha_service');
                await page.page.keyboard.type('alpha_service');
                await page.page.waitForTimeout(500);
                await page.page.keyboard.press('Enter');
            }
            logStep('Wait for alpha_service to answer');
            expect(await waitForStatus(ALPHA_URL, 120000)).toBe(200);
            // A run started from Run Integration offers "Test with Try It Client?" once its service
            // is up. Wait for that prompt and clear it, so it does not cover the toasts the next
            // test clicks.
            logStep('Wait for alpha_service\'s Try It prompt and cancel it');
            const alphaPrompt = page.page.locator('.notification-toast', { hasText: 'Test with Try It Client?' }).first();
            await alphaPrompt.waitFor({ timeout: 30000 });
            await alphaPrompt.getByRole('button', { name: 'Cancel', exact: true }).click();
            await alphaPrompt.waitFor({ state: 'hidden', timeout: 10000 });
        });

        test('Try It on beta_service waits for beta_service while alpha_service is running', async () => {
            await openIntegration('beta_service');
            const webview = await getWebView();
            await openServiceDesigner(webview);

            const { hurl, listeningAfter, notebookAfter } = await tryItAutoRun(
                webview, path.join(newProjectPath, 'beta_service', 'target', 'TryIt.hurl'), BETA_URL);
            logStep(`beta_service answered after ${listeningAfter}s; notebook after ${notebookAfter}s`);

            // With alpha_service already listening, Try It must wait for beta_service's own process
            // and not open the notebook while only alpha_service answers. Which session the wait
            // follows (product-integrator#1519) is covered by the startDebuggingSession and
            // waitForBallerinaService unit tests. The probe checks every 500 ms, hence the 1 second margin.
            expect(listeningAfter, 'beta_service never started').toBeDefined();
            expect(notebookAfter, 'the notebook opened before beta_service was listening')
                .toBeGreaterThanOrEqual(listeningAfter! - 1);

            logStep('Verify the notebook is for beta_service');
            expect(requestLines(hurl)).toContain(`GET ${BETA_URL}`);
            expect(fs.existsSync(path.join(newProjectPath, 'alpha_service', 'target', 'TryIt.hurl'))).toBe(false);

            logStep('Verify alpha_service is still running');
            expect(await waitForStatus(ALPHA_URL, 10000)).toBe(200);
        });
    });
}
