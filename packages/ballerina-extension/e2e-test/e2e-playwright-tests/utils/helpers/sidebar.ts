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

import { Page } from "@playwright/test";
import { ExtendedPage } from "@wso2/playwright-vscode-tester";
import { BI_INTEGRATOR_LABEL, BI_SIDEBAR_VIEW_ID } from "./constants";
import { logStep } from "./progress";
import { ProjectExplorer } from "../pages/ProjectExplorer";

/**
 * Wait until BI extension sidebar tree container is available.
 *
 * After a window reload the BI view container is not guaranteed to be the
 * active viewlet — newer VS Code versions don't reliably restore the last
 * open view, so its DOM is absent and a passive wait would time out. We first
 * actively open the WSO2 Integrator activity-bar view (mirroring how
 * ProjectExplorer.init() opens it), then wait for its pane to attach.
 */
export async function waitForBISidebarTreeView(page: ExtendedPage, timeout: number = 30000): Promise<void> {
    try {
        const activityTab = page.page.locator(`[role="tab"][aria-label="${BI_INTEGRATOR_LABEL}"]`).first();
        await activityTab.waitFor({ state: 'visible', timeout: Math.min(timeout, 15000) });
        const isActive = await activityTab.evaluate((el) => el.classList.contains('checked')).catch(() => false);
        if (!isActive) {
            await activityTab.click();
        }
    } catch {
        // Activity tab not ready yet; fall through to selector polling below,
        // which throws with a detailed error if the view never appears.
    }

    const selectors = [
        `div.composite.viewlet#${BI_SIDEBAR_VIEW_ID} div.monaco-pane-view`,
        `div.composite.viewlet[id^="${BI_SIDEBAR_VIEW_ID}"] div.monaco-pane-view`,
        `div.composite.viewlet#${BI_SIDEBAR_VIEW_ID}`,
        `div.composite.viewlet[id^="${BI_SIDEBAR_VIEW_ID}"]`,
    ];

    const eachSelectorTimeout = Math.max(1000, Math.floor(timeout / selectors.length));
    for (const selector of selectors) {
        try {
            await page.page.waitForSelector(selector, { timeout: eachSelectorTimeout, state: 'attached' });
            return;
        } catch {
            // Try next selector variant.
        }
    }

    throw new Error(`BI sidebar tree view not found for id '${BI_SIDEBAR_VIEW_ID}'`);
}


/**
 * Waits for the BI sidebar and the workspace tree on a cold start, when no prior suite has warmed
 * up the extension and the language server is still indexing the workspace packages. Dismisses a
 * stuck quick input and the parent git repository prompt first.
 */
export async function waitForWorkspaceTree(page: ExtendedPage, firstItem: string): Promise<void> {
    logStep('Waiting for the BI sidebar and workspace tree (cold start)');
    await page.page.keyboard.press('Escape').catch(() => undefined);
    const gitPrompt = page.page.locator('.notification-toast-container', { hasText: 'git repository was found' });
    if (await gitPrompt.isVisible({ timeout: 1000 }).catch(() => false)) {
        await gitPrompt.getByRole('button', { name: 'Never' }).click().catch(() => undefined);
    }
    await waitForBISidebarTreeView(page, 60000);
    const projectExplorer = new ProjectExplorer(page.page);
    await projectExplorer.init().catch(() => undefined);
    await page.page.locator(ProjectExplorer.treeItemSelector(firstItem)).first().waitFor({ timeout: 90000 });
}
/**
 * Hovers a project explorer row and clicks one of its inline actions, found by the start of the action's
 * title (its aria-label), so adding or reordering the row's actions cannot make it click another one.
 */
export async function clickTreeItemAction(page: Page, itemName: RegExp, actionTitle: string): Promise<void> {
    const row = page.getByRole('treeitem', { name: itemName }).first();
    await row.waitFor({ state: 'visible', timeout: 15000 });
    await row.hover();
    const action = row.locator(`a.action-label[aria-label^="${actionTitle}"]`).first();
    await action.waitFor({ state: 'visible', timeout: 10000 });
    await action.click();
}
