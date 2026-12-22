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
import {
    chatThroughTryIt, chooseMenuItem, clickButton, deleteTrigger, fillEditor, initAgentProject, openAgent, openTrigger,
    openTriggerMenu, triggerRow, view, waitForCode, waitForCodeRemoved,
} from './agentUtils';

export default function createTests() {
    test.describe.serial('Agent Builder Trigger Tests', {}, async () => {
        initAgentProject();

        test('Add a chat trigger', async () => {
            await openAgent();
            await openTrigger('ai');
            const path = view().getByRole('textbox', { name: /^Service Path/ });
            await expect(path).toHaveValue('/greeter-agent', { timeout: 60000 });
            await clickButton('Create');
            await triggerRow('Agent Chat').waitFor({ timeout: 120000 });
            await waitForCode('service /greeter\\-agent on agentChatListener',
                'check greeterAgent.run(request.message, sessionId = request.sessionId)');
        });

        test('Chat with the agent through Try-It', async () => {
            await chatThroughTryIt();
        });

        test('Add a schedule trigger', async () => {
            await openTrigger('task');
            await view().locator('#instructions textarea').fill('Send the daily greeting.', { timeout: 60000 });
            await clickButton('Create');
            await triggerRow('Schedule').waitFor({ timeout: 120000 });
            await waitForCode('listener task:Listener greeterAgentSchedule', 'interval: 86400',
                'check greeterAgent.run(string `Send the daily greeting.`)');
        });

        test('Edit the schedule', async () => {
            await openTriggerMenu(triggerRow('Schedule'));
            await chooseMenuItem('editTrigger');
            const frame = view();
            await frame.getByText('Every Interval', { exact: true }).last().click({ timeout: 60000 });
            await fillEditor('interval', '30');
            await clickButton('Save');
            await waitForCode('interval: 1800');
        });

        test('Delete the schedule trigger', async () => {
            await deleteTrigger('Schedule');
            await waitForCodeRemoved('greeterAgentSchedule');
            await waitForCode('service /greeter\\-agent on agentChatListener');
        });

        test('Delete the chat trigger', async () => {
            await deleteTrigger('Agent Chat');
            await waitForCodeRemoved('service /greeter', 'agentChatListener');
            await waitForCode('final ai:Agent greeterAgent');
        });
    });
}
