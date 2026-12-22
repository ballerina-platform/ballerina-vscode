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

import { test } from '@playwright/test';
import {
    clickButton, deleteTrigger, fillEditor, initAgentProject, openAgent, openTrigger, triggerRow, view, waitForCode,
    waitForCodeRemoved,
} from './agentUtils';

const INSTRUCTIONS = 'Handle it.';

interface TriggerCase {
    category: string;
    module: string;
    row: string;
    fields?: Record<string, string>;
    // Record fields that take a value only in Expression mode.
    expressions?: Record<string, string>;
    event?: string;
    hasInstructions?: boolean;
    // Label of the dialog button that also removes the service or automation.
    confirm: string;
    added: string[];
    removed: string[];
}

const TRIGGERS: TriggerCase[] = [
    {
        category: 'Chat Channels',
        module: 'telegram',
        row: 'telegram:TelegramService',
        fields: { accessToken: 'test-access', botToken: 'test-bot' },
        confirm: 'Delete Trigger',
        added: ['listener telegram:Listener telegramListener', 'greeterAgent.run(text, sessionId = "telegram:" + '],
        removed: ['telegramListener', 'telegram:TelegramService'],
    },
    {
        category: 'API Endpoints',
        module: 'http',
        row: 'HTTP Service',
        hasInstructions: true,
        confirm: 'Delete Endpoint and Service',
        added: ['service /greeter\\-agent on httpDefaultListener',
            `check greeterAgent.run(string \`${INSTRUCTIONS} Request payload: \${payload}\`)`],
        removed: ['service /greeter', 'greeterAgent.run'],
    },
    {
        category: 'A2A',
        module: 'a2a',
        row: 'A2A Service',
        confirm: 'Delete Trigger',
        added: ['listener a2a:RestListener greeterAgentA2aListener', 'isolated class GreeterAgentA2aExecutor',
            'name: "Greeter Agent"'],
        // The executor class stays, and a new A2A trigger reuses it.
        removed: ['greeterAgentA2aListener'],
    },
    {
        category: 'AI Platforms',
        module: 'amp',
        row: 'Amp Service',
        confirm: 'Delete Trigger',
        added: ['listener amp:Listener ampListener', 'service amp:ChatService / on ampListener'],
        removed: ['ampListener', 'amp:ChatService'],
    },
    {
        category: 'Event Sources',
        module: 'kafka',
        row: 'kafka:Service',
        hasInstructions: true,
        confirm: 'Delete Trigger and Service',
        added: ['listener kafka:Listener kafkaListener = new ("localhost:9092", topics = "myTopic")',
            'remote function onConsumerRecord', 'greeterAgent.run('],
        removed: ['kafkaListener', 'onConsumerRecord'],
    },
    {
        category: 'File Sources',
        module: 'ftp',
        row: 'ftp:Service',
        hasInstructions: true,
        confirm: 'Delete Trigger and Service',
        added: ['listener ftp:Listener ftpListener = new (host = "localhost", protocol = ftp:FTP, port = 21)',
            'onFileCsv', 'greeterAgent.run('],
        removed: ['ftpListener', 'onFileCsv'],
    },
    {
        category: 'File Sources',
        module: 'file',
        row: 'file:Service',
        hasInstructions: true,
        confirm: 'Delete Trigger and Service',
        added: ['listener file:Listener fileListener = new (path = "/tmp", recursive = false)', 'onCreate',
            'greeterAgent.run('],
        removed: ['fileListener', 'onCreate'],
    },
    {
        category: 'Startup and Schedule',
        module: 'automation',
        row: 'Automation',
        hasInstructions: true,
        confirm: 'Delete Automation',
        added: ['public function main()', `check greeterAgent.run(string \`${INSTRUCTIONS}\`)`],
        removed: ['public function main'],
    },
    {
        category: 'Chat Channels',
        module: 'ai-wso2-integration',
        row: 'Voice Chat',
        confirm: 'Delete Trigger',
        added: ['listener integration:CloudVoiceListener voiceListener = new (8080)',
            'greeterAgent.run(message.message, sessionId = message.sessionId)'],
        removed: ['voiceListener', 'integration:VoiceService'],
    },
    {
        category: 'Chat Channels',
        module: 'whatsapp-business',
        row: 'business:WhatsAppService',
        fields: { verifyToken: 'test-verify', appSecret: 'test-app', accessToken: 'test-access' },
        confirm: 'Delete Trigger',
        added: ['listener business:Listener businessListener', 'greeterAgent.run(text, sessionId = "whatsapp:" + '],
        removed: ['businessListener', 'business:WhatsAppService'],
    },
    {
        category: 'Chat Channels',
        module: 'googleapis-chat',
        row: 'chat:ChatService',
        fields: { endpointUrl: 'https://example.com/chat' },
        expressions: { auth: '{token: "test-token"}' },
        confirm: 'Delete Trigger',
        added: ['listener chat:Listener chatListener = new (8000, auth = {token: "test-token"})',
            'endpointUrl: "https://example.com/chat"', 'greeterAgent.run(text, sessionId = "googlechat:" + '],
        removed: ['chatListener', 'chat:ChatService'],
    },
    {
        category: 'AI Platforms',
        module: 'ai-azure',
        row: 'azure:FoundryInvocationService',
        confirm: 'Delete Trigger',
        added: ['listener azure:FoundryListener azureListener = new ()',
            'greeterAgent.run(message, sessionId = ctx.sessionId)'],
        removed: ['azureListener', 'azure:FoundryInvocationService'],
    },
    {
        category: 'AI Platforms',
        module: 'ai-aws-bedrock-agentcore',
        row: 'agentcore:InvocationService',
        confirm: 'Delete Trigger',
        added: ['listener agentcore:Listener agentcoreListener = new ()',
            'greeterAgent.run(message, sessionId = sessionId)'],
        removed: ['agentcoreListener', 'agentcore:InvocationService'],
    },
    {
        category: 'Event Sources',
        module: 'rabbitmq',
        row: 'rabbitmq:Service',
        hasInstructions: true,
        confirm: 'Delete Trigger and Service',
        added: ['listener rabbitmq:Listener rabbitmqListener = new ("localhost", 5672)',
            '@rabbitmq:ServiceConfig {queueName: "myQueue"}', 'greeterAgent.run('],
        removed: ['rabbitmqListener', 'rabbitmq:Service'],
    },
    {
        category: 'Event Sources',
        module: 'trigger-github',
        row: 'github:',
        fields: { webhookSecret: 'test-secret' },
        event: 'On Opened',
        hasInstructions: true,
        confirm: 'Delete Trigger and Service',
        added: ['listener github:Listener githubListener', 'greeterAgent.run('],
        removed: ['githubListener'],
    },
];

export default function createTests() {
    test.describe('Agent Builder Trigger Type Tests', {}, async () => {
        initAgentProject();

        for (const { category, module, row, fields = {}, expressions = {}, event, hasInstructions, confirm, added, removed } of TRIGGERS) {
            test.describe.serial(`${category}: ${module}`, () => {
                test(`Add the ${module} trigger`, async () => {
                    await openAgent();
                    await openTrigger(module);
                    for (const [field, value] of Object.entries(fields)) {
                        await fillEditor(field, value);
                    }
                    for (const [field, value] of Object.entries(expressions)) {
                        await view().getByTestId(`ex-editor-${field}`).getByTestId('expression-mode').click();
                        await fillEditor(field, value);
                    }
                    if (event) {
                        const events = view().getByTestId('ex-editor-agentEventHandler').locator('vscode-dropdown');
                        await events.click();
                        await events.locator('vscode-option', { hasText: event }).click();
                    }
                    if (hasInstructions) {
                        await view().locator('#instructions textarea').fill(INSTRUCTIONS, { timeout: 60000 });
                    }
                    await clickButton('Create');
                    await triggerRow(row).waitFor({ timeout: 120000 });
                    await waitForCode(...added);
                });

                test(`Delete the ${module} trigger`, async () => {
                    await deleteTrigger(row, confirm);
                    await waitForCodeRemoved(...removed);
                    await waitForCode('final ai:Agent greeterAgent');
                });
            });
        }
    });
}
