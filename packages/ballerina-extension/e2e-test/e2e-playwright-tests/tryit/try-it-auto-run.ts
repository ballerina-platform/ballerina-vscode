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
import * as fs from 'fs';
import * as http from 'http';
import { switchToIFrame } from '@wso2/playwright-vscode-tester';
import { BI_INTEGRATOR_LABEL, BI_WEBVIEW_NOT_FOUND_ERROR, domClick, logStep, page } from '../utils/helpers';

export type WebView = NonNullable<Awaited<ReturnType<typeof switchToIFrame>>>;

export interface TryItAutoRunResult {
    // The generated TryIt.hurl.
    hurl: string;
    // Seconds from "Run Integration" until `probeUrl` answered, or undefined if it never did.
    listeningAfter?: number;
    // Seconds from "Run Integration" until TryIt.hurl existed.
    notebookAfter: number;
}

export async function getWebView(): Promise<WebView> {
    const webview = await switchToIFrame(BI_INTEGRATOR_LABEL, page.page);
    if (!webview) {
        throw new Error(BI_WEBVIEW_NOT_FOUND_ERROR);
    }
    return webview;
}

// Resolves with the response status, or undefined if nothing answered.
function getStatus(url: string): Promise<number | undefined> {
    return new Promise((resolve) => {
        const req = http.get(url, { timeout: 5000 }, (res) => {
            res.resume();
            resolve(res.statusCode);
        });
        req.on('error', () => resolve(undefined));
        req.on('timeout', () => { req.destroy(); resolve(undefined); });
    });
}

export async function waitForStatus(url: string, timeoutMs: number): Promise<number | undefined> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const status = await getStatus(url);
        if (status !== undefined) {
            return status;
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
    }
    return undefined;
}

async function clickNotificationButton(name: string, timeoutMs: number) {
    const deadline = Date.now() + timeoutMs;
    const btn = page.page.locator('.notifications-toasts').getByRole('button', { name, exact: true }).first();
    while (Date.now() < deadline) {
        if (await btn.isVisible().catch(() => false)) {
            if (await btn.click({ timeout: 4000 }).then(() => true, () => false)) {
                return;
            }
        }
        await page.page.waitForTimeout(400);
    }
    throw new Error(`Notification action "${name}" not found within ${timeoutMs}ms`);
}

/**
 * Opens the Service Designer for the open integration's HTTP service from its overview's
 * architecture diagram.
 */
export async function openServiceDesigner(webview: WebView) {
    logStep('Open the Service Designer for the HTTP service');
    const serviceNode = webview.getByText('http:Service', { exact: false }).first();
    await serviceNode.waitFor({ timeout: 60000 });
    await serviceNode.click({ force: true });
    // Attached, not visible: a narrow webview hides the button's "Try It" label and shows only its icon.
    await webview.getByText('Try It', { exact: true }).first().waitFor({ state: 'attached', timeout: 30000 });
}

/**
 * Clicks Try It for a service that is not running and lets Try It start it:
 *   Try It -> Hurl client pick (first use only) -> "Run Integration" -> "Test" -> notebook.
 * Times how long the service takes to answer `probeUrl` and how long until TryIt.hurl exists.
 */
export async function tryItAutoRun(webview: WebView, hurlPath: string, probeUrl: string): Promise<TryItAutoRunResult> {
    logStep('Click the Service Designer Try It button');
    // A DOM click on the label reaches the button whether or not the narrow layout hides the label.
    await domClick(webview.getByText('Try It', { exact: true }).first());
    await page.page.waitForTimeout(1500);

    const hurlOption = page.page.getByRole('option', { name: /Try It.*Hurl Client/ }).first();
    if (await hurlOption.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false)) {
        logStep('Select the Hurl client from the Try It quick pick');
        await hurlOption.click({ force: true });
    }

    logStep('Let Try It start the integration via "Run Integration"');
    await clickNotificationButton('Run Integration', 30000);
    const started = Date.now();

    let listeningAfter: number | undefined;
    const probe = waitForStatus(probeUrl, 180000).then((status) => {
        if (status !== undefined) {
            listeningAfter = (Date.now() - started) / 1000;
        }
    });

    logStep('Confirm "Test with Try It Client?" and wait for the notebook');
    const deadline = Date.now() + 180000;
    let openedCenterAt = 0;
    while (Date.now() < deadline && !fs.existsSync(hurlPath)) {
        for (const container of ['.notifications-toasts', '.notifications-center']) {
            const testBtn = page.page.locator(container).getByRole('button', { name: 'Test', exact: true }).first();
            if (await testBtn.isVisible().catch(() => false)) {
                await testBtn.click({ timeout: 3000 }).catch(() => {});
                break;
            }
        }
        if (await hurlOption.isVisible().catch(() => false)) {
            await hurlOption.click({ force: true }).catch(() => {});
        }
        if (Date.now() - openedCenterAt > 8000) {
            await page.executePaletteCommand('Notifications: Show Notifications').catch(() => {});
            openedCenterAt = Date.now();
        }
        await page.page.waitForTimeout(500);
    }
    const notebookAfter = (Date.now() - started) / 1000;
    await probe;
    if (!fs.existsSync(hurlPath)) {
        throw new Error(`${hurlPath} was not generated after Run Integration / Test (service answered after ${listeningAfter}s)`);
    }
    return { hurl: fs.readFileSync(hurlPath, 'utf8'), listeningAfter, notebookAfter };
}

// The request lines of a TryIt.hurl, such as "GET http://localhost:9090/greeting".
export function requestLines(hurl: string): string[] {
    return hurl.split('\n').map((line) => line.trim()).filter((line) => /^(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS) /.test(line));
}
