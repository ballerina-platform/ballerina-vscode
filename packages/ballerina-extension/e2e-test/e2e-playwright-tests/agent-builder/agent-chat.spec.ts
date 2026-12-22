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
import { expect, FrameLocator, test } from '@playwright/test';
import { page } from '../utils/helpers';
import { clickButton, initAgentProject, openAgent, sendMessage, startChat, stopChat, view } from './agentUtils';
import { MOCK_REPLY } from './mockServer';

async function visibleTraceText(): Promise<string> {
    const panels = await page.page.locator('iframe.webview.ready:visible').all();
    const texts = await Promise.all(panels.map((panel) => panel.contentFrame().locator('iframe[title^="Trace"]')
        .contentFrame().locator('body').innerText({ timeout: 2000 }).catch(() => '')));
    return texts.join('');
}

export default function createTests() {
    test.describe.serial('Agent Builder Chat Panel Tests', {}, async () => {
        // Its findOrder tool needs an approval, and the mock model calls it when a message mentions an order.
        initAgentProject('agent_chat_project');
        let chat: FrameLocator;

        test('Approve a tool call', async () => {
            await openAgent('orderAgent');
            await clickButton('Tracing: Off');
            await view().locator('vscode-button', { hasText: 'Tracing: On' }).waitFor({ timeout: 60000 });
            chat = await startChat();
            await sendMessage(chat, 'Where is my order?');
            await chat.getByText('Approval required · 1 pending').waitFor({ timeout: 60000 });
            await expect(chat.getByText('Finds an order.')).toBeVisible();
            await chat.getByText('Show arguments').click();
            await expect(chat.getByText('42', { exact: true })).toBeVisible();
            await chat.locator('button', { hasText: 'Approve' }).click();
            await chat.getByText('findOrder approved').waitFor({ timeout: 60000 });
            await expect(chat.getByText(MOCK_REPLY)).toHaveCount(1, { timeout: 60000 });
        });

        test('Reject a tool call', async () => {
            await sendMessage(chat, 'Cancel my order');
            await chat.locator('button', { hasText: 'Reject' }).click({ timeout: 60000 });
            await chat.locator('button', { hasText: 'Confirm Reject' }).click();
            await chat.getByText('findOrder rejected').waitFor({ timeout: 60000 });
            await expect(chat.getByText(MOCK_REPLY)).toHaveCount(2, { timeout: 60000 });
        });

        test('Show the session info', async () => {
            await chat.getByTitle('Session info').click();
            await expect(chat.getByText(/^http:\/\/localhost:\d+\/orderAgent\/chat$/)).toBeVisible();
            await expect(chat.getByText('Enabled', { exact: true })).toBeVisible();
            await chat.getByTitle('Session info').click();
        });

        test('View the trace of a message', async () => {
            await chat.getByTitle('View trace logs for this message').first().click();
            await expect.poll(visibleTraceText, { timeout: 60000 }).toContain('findOrder');
            await page.page.keyboard.press('ControlOrMeta+W');
        });

        test('Clear the chat', async () => {
            await chat.getByTitle('Clear chat').click();
            await chat.getByText('Are you sure you want to clear the chat?').waitFor({ timeout: 10000 });
            await chat.getByText('Clear Chat', { exact: true }).last().click();
            await expect(chat.getByText(MOCK_REPLY)).toHaveCount(0, { timeout: 30000 });
            await expect(chat.getByText('findOrder approved')).toHaveCount(0);
            await stopChat();
        });
    });
}
