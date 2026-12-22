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

import { expect, FrameLocator, Locator, test } from '@playwright/test';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {
    BI_INTEGRATOR_LABEL, getWebview, initTest, IS_AGENT_BUILDER, logStep, newProjectPath, page, stopAllRunningIntegrations,
    toggleNotifications, webviewFrame,
} from '../utils/helpers';
import { clickText, collapseWhitespace, diagramClick, waitForSources } from '../api-integration/AgentToolApprovalUtils';
import { MOCK_REPLY, startMockServer } from './mockServer';

export const AGENT = 'greeterAgent';

export function skipUnlessAgentBuilder(): void {
    test.skip(!IS_AGENT_BUILDER, 'Needs WSO2_PRODUCT_MODE=agent-builder: run "pnpm run e2e-test:agent-builder"');
}

// Opens a fresh copy of a seeded project, with the services its agents call mocked.
export function initAgentProject(seed = 'agent_builder_project'): void {
    skipUnlessAgentBuilder();
    let server: http.Server;
    test.beforeAll(async () => {
        server = await startMockServer();
    });
    test.afterAll(() => {
        server?.closeAllConnections();
        server?.close();
    });
    initTest(true, true, undefined, undefined, path.join(__dirname, '..', 'data', seed));
}

export function view(): FrameLocator {
    return webviewFrame(page.page, BI_INTEGRATOR_LABEL);
}

export function agentNode(): Locator {
    return view().getByTestId('agent-node');
}

// Opens the agent from the overview, unless its view is already open.
export async function openAgent(name = AGENT): Promise<void> {
    const node = agentNode().filter({ hasText: name });
    if (await node.isVisible()) {
        return;
    }
    // Also marks the form Copilot hint as seen, so it cannot cover form controls.
    await getWebview(BI_INTEGRATOR_LABEL, page);
    // The first load waits for the language server to start and index the project.
    await view().getByTitle(name, { exact: true }).click({ timeout: 180000 });
    await node.waitFor({ timeout: 60000 });
}

export async function clickButton(label: string): Promise<void> {
    // Anchored, so "Save" does not match "Save Tool" on another form still sliding out.
    const button = view().locator('vscode-button', { hasText: new RegExp(`^\\s*${label}\\s*$`) }).last();
    // The front form's button is disabled or relabelled while the form validates. Looks it up again on each try,
    // or the same button on the form behind would be clicked instead.
    await expect(async () => {
        await expect(button).not.toHaveAttribute('disabled', /.*/, { timeout: 1000 });
        await button.click({ timeout: 3000 });
    }).toPass({ timeout: 90000 });
}

export async function chooseMenuItem(id: string): Promise<void> {
    await view().locator(`#menu-item-${id}`).click({ timeout: 10000 });
}

export async function openAgentMenu(): Promise<void> {
    const node = agentNode();
    await node.locator('vscode-button:not([data-testid="agent-usage-menu"] *)').first().click();
}

export async function openMemoryMenu(): Promise<void> {
    await view().getByTitle('Configure Memory').locator('vscode-button').last().click();
}

// A trigger's menu button appears only while its row is hovered.
export async function openTriggerMenu(row: Locator): Promise<void> {
    await row.locator('text').first().hover();
    await row.getByTestId('agent-usage-menu').locator('vscode-button').click();
}

export function triggerRow(text: string): Locator {
    return view().getByTestId('agent-usage-row').filter({ hasText: text });
}

export async function deleteTrigger(text: string, confirm = 'Delete Trigger'): Promise<void> {
    const row = triggerRow(text);
    await openTriggerMenu(row);
    await chooseMenuItem('deleteTrigger');
    const dialog = page.page.locator('.monaco-dialog-box');
    await dialog.getByRole('button', { name: confirm, exact: true }).click({ timeout: 30000 });
    await expect(row).toHaveCount(0, { timeout: 60000 });
}

export async function openTrigger(moduleName: string): Promise<void> {
    const frame = view();
    await diagramClick(frame.getByTestId('agent-add-trigger'));
    await frame.locator(`#agent-trigger-${moduleName}`).click({ timeout: 60000 });
}

// Runs the integration from Try-It and returns the chat panel.
export async function startChat(): Promise<FrameLocator> {
    // The prompt to run the integration is a notification, and initTest turns those off.
    await toggleNotifications(false);
    await view().getByTestId('agent-usage-try-it').first().click();
    logStep('Running the integration from the prompt');
    await page.page.locator('.notification-list-item').getByRole('button', { name: 'Run Integration' })
        .click({ timeout: 60000 });
    const chat = webviewFrame(page.page, 'Agent Chat');
    // The first run compiles the project and may download its packages.
    await chat.locator('[contenteditable="true"]').waitFor({ timeout: 300000 });
    return chat;
}

export async function sendMessage(chat: FrameLocator, message: string): Promise<void> {
    await chat.locator('[contenteditable="true"]').click();
    await page.page.keyboard.insertText(message);
    await page.page.keyboard.press('Enter');
}

export async function stopChat(): Promise<void> {
    logStep('Stopping the integration');
    await page.page.keyboard.press('ControlOrMeta+W');
    await stopAllRunningIntegrations();
    await toggleNotifications(true);
}

export async function chatThroughTryIt(): Promise<void> {
    const chat = await startChat();
    await sendMessage(chat, 'Hello');
    await chat.getByText(MOCK_REPLY).waitFor({ timeout: 60000 });
    await stopChat();
}

export function treeItem(name: string): Locator {
    return page.page.getByRole('treeitem').filter({ hasText: new RegExp(`^${name}$`) }).last();
}

// The tree deletes an item without asking.
export async function deleteTreeItem(name: string): Promise<void> {
    const item = treeItem(name);
    // A click is lost when the tree is still refreshing after the previous change.
    await expect(async () => {
        await item.hover({ timeout: 5000 });
        await item.getByRole('button', { name: 'Delete' }).click({ timeout: 5000 });
        await expect(item).toHaveCount(0, { timeout: 15000 });
    }).toPass({ timeout: 90000 });
}

export async function openToolOption(option: string): Promise<void> {
    await diagramClick(view().getByTestId('agent-add-tool'));
    await clickText(view(), option);
}

export function toolNode(name: string): Locator {
    return view().getByTestId(`agent-tool-${name}`).first();
}

export async function chooseToolAction(name: string, action: 'edit' | 'view' | 'delete'): Promise<void> {
    const tool = toolNode(name);
    const item = view().locator(`#menu-item-${action}`);
    // A tool ignores its menu while a change to it is still being written.
    await expect(async () => {
        await tool.dispatchEvent('contextmenu', {}, { timeout: 5000 });
        await item.waitFor({ timeout: 1000 });
    }).toPass({ timeout: 60000 });
    await item.click();
}

// Replaces the text of a form's CodeMirror field.
export async function fillEditor(field: string, value: string): Promise<void> {
    const content = view().locator(`[data-testid="ex-editor-${field}"] .cm-content`).last();
    await content.click({ timeout: 60000 });
    await page.page.keyboard.press('ControlOrMeta+A');
    await page.page.keyboard.insertText(value);
    // Closes the suggestions, which can cover the Save button.
    await page.page.keyboard.press('Escape');
    await expect(content).toHaveText(value);
}

export async function waitForCode(...snippets: string[]): Promise<void> {
    await waitForSources((source) => {
        const flat = collapseWhitespace(source);
        return snippets.every((snippet) => flat.includes(snippet));
    }, snippets.join(' and '));
}

export async function waitForCodeRemoved(...snippets: string[]): Promise<void> {
    await waitForSources((source) => snippets.every((snippet) => !source.includes(snippet)), `no ${snippets.join(' or ')}`);
}

export async function waitForConfig(entry: string): Promise<void> {
    await expect.poll(() => fs.readFileSync(path.join(newProjectPath, 'Config.toml'), 'utf8'), { timeout: 60000 })
        .toContain(entry);
}
