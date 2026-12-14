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
import * as http from 'http';
import * as path from 'path';
import { initTest, logStep, page, stopAllRunningIntegrations, toggleNotifications } from '../../utils/helpers';
import { waitForBISidebarTreeView } from '../../utils/helpers/sidebar';
import { ProjectExplorer } from '../../utils/pages';

const RUN_BUTTON_SELECTOR = 'ul.actions-container[role="toolbar"] li.action-item a[role="button"][aria-label="Run Integration"]';

// Two-package workspace. users_service serves GET /users on port 9097 by
// reading resources/data/users.json, a path relative to the integration's own
// folder: the request succeeds only if the run starts there and not at the
// workspace root (product-integrator#2491).
const WORKSPACE_TEMPLATE = path.join(__dirname, '..', '..', 'data', 'run_from_integration_root_workspace');
const USERS_SERVICE = 'users_service';
// 127.0.0.1, not localhost: localhost can resolve to ::1 while the listener binds IPv4.
const USERS_URL = 'http://127.0.0.1:9097/users';

interface Response { status: number; body: string }

function get(url: string): Promise<Response | undefined> {
    return new Promise((resolve) => {
        const req = http.get(url, (res) => {
            let body = '';
            res.on('data', (chunk) => body += chunk);
            res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
            // A response cut off by the timeout below emits error or aborted, not end.
            res.on('error', () => resolve(undefined));
            res.on('aborted', () => resolve(undefined));
        });
        req.on('error', () => resolve(undefined));
        req.setTimeout(3000, () => {
            req.destroy();
            resolve(undefined);
        });
    });
}

// Polls until the service answers; undefined if it never does.
async function waitForResponse(url: string, timeoutMs: number): Promise<Response | undefined> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const res = await get(url);
        if (res) {
            return res;
        }
        await new Promise((r) => setTimeout(r, 1000));
    }
    return undefined;
}

// Throws if the service still answers at the deadline: a later 200 could come from the old run.
async function waitForStopped(url: string, timeoutMs: number) {
    const deadline = Date.now() + timeoutMs;
    while (await get(url)) {
        if (Date.now() >= deadline) {
            throw new Error(`${url} still answers ${timeoutMs}ms after stopping the run`);
        }
        await new Promise((r) => setTimeout(r, 1000));
    }
}

async function waitForWorkspaceTree() {
    logStep('Waiting for the BI sidebar and workspace tree');
    await page.page.keyboard.press('Escape').catch(() => undefined);
    const gitPrompt = page.page.locator('.notification-toast-container', { hasText: 'git repository was found' });
    if (await gitPrompt.isVisible({ timeout: 1000 }).catch(() => false)) {
        await gitPrompt.getByRole('button', { name: 'Never' }).click().catch(() => undefined);
    }
    await waitForBISidebarTreeView(page, 60000);
    const projectExplorer = new ProjectExplorer(page.page);
    await projectExplorer.init().catch(() => undefined);
    await page.page.locator(ProjectExplorer.treeItemSelector(USERS_SERVICE)).first().waitFor({ timeout: 90000 });
}

// Opens the integration's own overview through its row's "Show Visualizer"
// action, so Run targets that integration.
async function openIntegrationOverview(name: string) {
    logStep(`Opening overview of integration '${name}'`);
    const row = page.page.locator(ProjectExplorer.treeItemSelector(name)).first();
    for (let attempt = 0; attempt < 3; attempt++) {
        await row.hover();
        const showVisualizer = row.getByRole('button', { name: 'Show Visualizer' }).first();
        if (await showVisualizer.waitFor({ timeout: 7000 }).then(() => true, () => false)) {
            await showVisualizer.click();
            await page.page.waitForTimeout(2500);
            return;
        }
    }
    throw new Error(`'Show Visualizer' did not appear for integration '${name}'`);
}

async function openWorkspaceOverview() {
    logStep('Opening the workspace overview');
    // Integration rows have their own "Open Overview" inline action, present in the DOM even
    // when hidden, so skip anything inside a tree row to get the view title bar's action.
    await page.page.locator('xpath=//a[contains(@class, "action-label") and @aria-label="Open Overview"'
        + ' and not(ancestor::*[contains(@class, "monaco-list-row")])]').first().click({ force: true });
    await page.page.waitForTimeout(2500);
}

// Clicks Run Integration. Run asks which integration to start only from the workspace overview,
// so whether the picker appears also confirms which overview is open.
async function runUsersService(fromWorkspaceOverview: boolean) {
    logStep('Clicking Run Integration');
    const runButton = page.page.locator(RUN_BUTTON_SELECTOR).first();
    await runButton.waitFor({ timeout: 10000 });
    await runButton.click();
    const picker = page.page.locator('.quick-input-widget').first();
    const pickerShown = await picker.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
    expect(pickerShown, 'Run asked which integration to start only from the workspace overview').toBe(fromWorkspaceOverview);
    if (pickerShown) {
        logStep(`Picking '${USERS_SERVICE}' in the integration picker`);
        await page.page.keyboard.type(USERS_SERVICE);
        await picker.locator('.monaco-list-row', { hasText: USERS_SERVICE }).first().waitFor({ timeout: 5000 });
        await page.page.keyboard.press('Enter');
        await picker.waitFor({ state: 'hidden', timeout: 5000 });
    }
}

async function expectFileReadFromIntegrationRoot() {
    logStep('Waiting for users_service and reading /users');
    const res = await waitForResponse(USERS_URL, 120000);
    expect(res, 'users_service did not start').toBeDefined();
    // 500 means resources/data/users.json was resolved against another folder.
    expect(res!.status).toBe(200);
    expect(JSON.parse(res!.body)).toEqual([{ id: 1, name: 'Alice' }, { id: 2, name: 'Bob' }]);
}

export default function createTests() {
    test.describe.serial('Run From Integration Root Tests', {
    }, async () => {
        initTest(true, true, undefined, undefined, WORKSPACE_TEMPLATE);

        test.afterAll(async () => {
            await page.page.keyboard.press('Escape').catch(() => undefined);
            await stopAllRunningIntegrations();
            await toggleNotifications(true);
        });

        test('Run from the integration overview starts in the integration folder', async () => {
            await toggleNotifications(false);
            await waitForWorkspaceTree();
            await openIntegrationOverview(USERS_SERVICE);
            // A users_service left running by an earlier attempt would answer /users by itself.
            await waitForStopped(USERS_URL, 30000);
            await runUsersService(false);
            await expectFileReadFromIntegrationRoot();
        });

        test('Run from the workspace overview starts in the integration folder', async () => {
            logStep('Stopping the previous run');
            await stopAllRunningIntegrations();
            await waitForStopped(USERS_URL, 30000);
            await openWorkspaceOverview();
            await runUsersService(true);
            await expectFileReadFromIntegrationRoot();
        });
    });
}
