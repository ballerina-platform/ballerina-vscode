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
import { page } from '../utils/helpers';
import {
    agentNode, chooseMenuItem, clickButton, initAgentProject, openAgent, openAgentMenu, view, waitForCode,
} from './agentUtils';

async function openTab(name: 'Preview' | 'Source'): Promise<void> {
    await view().getByText(name, { exact: true }).last().click();
}

export default function createTests() {
    test.describe.serial('Agent Builder Prompt Editor Tests', {}, async () => {
        initAgentProject();

        test('Format the instructions in the preview', async () => {
            await openAgent();
            await openAgentMenu();
            await chooseMenuItem('edit');
            const frame = view();
            // The role field has the first link, the instructions field the second.
            await frame.getByText('Open in Prompt Editor').nth(1).click({ timeout: 60000 });
            const preview = frame.locator('.ProseMirror').last();
            await expect(preview).toHaveText('Greet the user warmly.', { timeout: 60000 });
            await preview.click();
            await page.page.keyboard.press('ControlOrMeta+A');
            await page.page.keyboard.insertText('Answer politely.');
            await page.page.keyboard.press('ControlOrMeta+A');
            await frame.getByTitle('Bold').last().click();
            await expect(preview.locator('strong')).toHaveText('Answer politely.');

            await openTab('Source');
            await expect(frame.locator('.cm-content').last()).toHaveText('**Answer politely.**');
        });

        test('Edit the Markdown source', async () => {
            const frame = view();
            const source = frame.locator('.cm-content').last();
            await source.click();
            await page.page.keyboard.press('ControlOrMeta+A');
            await page.page.keyboard.insertText('**Answer politely.**\n\n* Be brief\n* Say goodbye');
            await openTab('Preview');
            await expect(frame.locator('.ProseMirror').last().locator('li')).toHaveText(['Be brief', 'Say goodbye']);
        });

        test('Save the formatted instructions', async () => {
            const frame = view();
            await frame.getByTitle('Minimize', { exact: true }).click();
            await clickButton('Save');
            await waitForCode('**Answer politely.**', '* Be brief', '* Say goodbye');
            await expect(agentNode()).toContainText('Be brief', { timeout: 60000 });
        });
    });
}
