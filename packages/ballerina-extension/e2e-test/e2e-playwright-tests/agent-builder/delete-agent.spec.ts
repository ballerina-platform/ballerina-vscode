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

import { expect, Locator, test } from '@playwright/test';
import {
    agentNode, chooseMenuItem, clickButton, initAgentProject, openAgent, openAgentMenu, view, waitForCode,
    waitForCodeRemoved,
} from './agentUtils';

function option(label: string): Locator {
    return view().locator('vscode-checkbox', { hasText: label });
}

async function openDeleteDialog(agent: string): Promise<void> {
    await openAgent(agent);
    await openAgentMenu();
    await chooseMenuItem('delete');
    await view().getByText(`Delete ${agent}?`).waitFor({ timeout: 30000 });
}

export default function createTests() {
    test.describe.serial('Agent Builder Delete Agent Tests', {}, async () => {
        initAgentProject('agent_cleanup_project');

        test('Offer what only the agent uses, and leave out what others can reuse', async () => {
            await openDeleteDialog('orderAgent');
            for (const label of ['/orderAgent Service', 'Memory: orderMemory', 'Tool: findOrder']) {
                await expect(option(label)).toBeChecked();
            }
            for (const label of ['Model Provider: orderModel', 'Memory Store: orderStore']) {
                await expect(option(label)).not.toBeChecked();
            }
        });

        test('Keep the memory store while its memory stays', async () => {
            await option('Memory: orderMemory').click();
            await expect(option('Memory Store: orderStore')).toHaveAttribute('disabled', /.*/);
            await option('Memory: orderMemory').click();
            await expect(option('Memory Store: orderStore')).not.toHaveAttribute('disabled', /.*/);
        });

        test('Warn about a trigger that stays, and cancel', async () => {
            await option('/orderAgent Service').click();
            await expect(view().getByText('Deleting orderAgent leaves errors in:')).toBeVisible();
            await expect(view().getByRole('listitem').filter({ hasText: '/orderAgent Service' })).toBeVisible();
            await clickButton('Cancel');
            await expect(view().getByText('Delete orderAgent?')).toHaveCount(0);
            await expect(agentNode()).toBeVisible();
            await waitForCode('final ai:Agent orderAgent', 'service /orderAgent on chatListener');
        });

        test('Delete the agent with the selected parts only', async () => {
            await openDeleteDialog('orderAgent');
            await option('Tool: findOrder').click();
            await option('Memory Store: orderStore').click();
            await clickButton('Delete Agent');
            await waitForCodeRemoved('orderAgent', 'chatListener', 'orderMemory', 'orderStore');
            await waitForCode('final ai:ModelProvider orderModel', 'isolated function findOrder(string orderId)');
        });

        test('Warn about the agent that uses the deleted one as a tool', async () => {
            await openDeleteDialog('translatorAgent');
            await expect(view().getByRole('listitem').filter({ hasText: 'deskAgent, which uses it as a tool' }))
                .toBeVisible();
            await clickButton('Delete Anyway');
            await waitForCodeRemoved('final ai:Agent translatorAgent');
            await waitForCode('final ai:Agent deskAgent', 'tools = [translate]');
        });
    });
}
