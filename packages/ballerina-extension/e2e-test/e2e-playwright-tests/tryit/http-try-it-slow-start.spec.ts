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
import * as path from 'path';
import { initTest, logStep, newProjectPath, page, stopAllRunningIntegrations, toggleNotifications } from '../utils/helpers';
import { getWebView, openServiceDesigner, requestLines, tryItAutoRun, waitForStatus } from './try-it-auto-run';

// The fixture's service is written `service /'order` (`order` is a keyword), and its module
// `init()` sleeps 15 seconds. Listeners start only after module initialization, so the service
// accepts connections about 15 seconds after the run starts, plus compile time, on any machine.
const PROJECT_TEMPLATE = path.join(__dirname, '..', 'data', 'http_try_it_slow_start_project');
const ITEMS_URL = 'http://localhost:9093/order/items';

export default function createTests() {
    test.describe.serial('HTTP Try It Slow Start Tests', {}, async () => {
        initTest(true, true, undefined, undefined, PROJECT_TEMPLATE);

        test.afterAll(async () => {
            await stopAllRunningIntegrations();
            await toggleNotifications(true);
        });

        test('Try It waits for a service that takes longer than 10 seconds to start, and uses its HTTP base path', async () => {
            // initTest turns on Do Not Disturb, which hides the notifications Try It uses.
            await toggleNotifications(false);
            const webview = await getWebView();
            await openServiceDesigner(webview);

            const { hurl, listeningAfter, notebookAfter } = await tryItAutoRun(
                webview, path.join(newProjectPath, 'target', 'TryIt.hurl'), ITEMS_URL);
            logStep(`Service answered after ${listeningAfter}s; notebook after ${notebookAfter}s`);

            // Try It used to give up 10 seconds after starting the run (product-integrator#1519).
            expect(listeningAfter, 'the service never started').toBeDefined();
            expect(listeningAfter!, 'the fixture service started within 10 seconds, so this does not test the wait')
                .toBeGreaterThan(10);

            // The source writes the base path `/'order`; requests must use `/order`
            // (product-integrator#2485). The markdown headings keep the source name.
            logStep('Verify the request line uses the HTTP base path');
            const requests = requestLines(hurl);
            expect(requests).toContain(`GET ${ITEMS_URL}`);
            expect(requests.filter((line) => line.includes("'"))).toEqual([]);

            logStep('Verify the notebook opened and the service answers');
            await expect(page.page.locator('.tabs-container .tab', { hasText: 'TryIt.hurl' }).first())
                .toBeVisible({ timeout: 30000 });
            expect(await waitForStatus(ITEMS_URL, 10000)).toBe(200);
        });
    });
}
