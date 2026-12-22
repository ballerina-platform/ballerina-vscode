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
import path from 'path';
import { BI_INTEGRATOR_LABEL, initTest, logStep, page, webviewFrame } from '../utils/helpers';
import { collapseWhitespace, waitForSources } from '../api-integration/AgentToolApprovalUtils';
import { skipUnlessAgentBuilder } from './agentUtils';

// Has no automation, unlike empty_project, so the overview opens on its empty state.
const EMPTY_PROJECT = path.join(__dirname, '..', 'data', 'automation_creation_project');

export default function createTests() {
    test.describe.serial('Agent Builder Create Agent Tests', {}, async () => {
        skipUnlessAgentBuilder();
        initTest(true, true, undefined, undefined, EMPTY_PROJECT);

        test('Create an agent from the empty overview', async () => {
            const frame = webviewFrame(page.page, BI_INTEGRATOR_LABEL);

            logStep('Opening Add Agent from the empty overview');
            const addAgent = frame.getByRole('button', { name: /Add Agent$/ });
            // The first load waits for the language server to start and index the project.
            await addAgent.waitFor({ timeout: 180000 });
            await addAgent.click();
            await frame.getByTitle('Uses an LLM to understand a request').click();

            logStep('Filling the agent form');
            const submit = frame.locator('vscode-button', { hasText: 'Create Agent' });
            await submit.waitFor({ timeout: 120000 });
            await frame.getByRole('textbox', { name: /^Agent Name/ }).fill('greeterAgent');
            for (const [field, value] of [['role', 'Greeter'], ['instructions', 'Greet the user warmly.']]) {
                await frame.locator(`[data-testid="ex-editor-${field}"] .cm-content`).click();
                await page.page.keyboard.insertText(value);
            }
            await page.page.keyboard.press('Escape');

            logStep('Creating the agent');
            await frame.locator('vscode-button:not([disabled])', { hasText: 'Create Agent' }).click({ timeout: 30000 });
            const node = frame.getByTestId('agent-node');
            await node.waitFor({ timeout: 120000 });
            for (const text of ['greeterAgent', 'Greeter', 'Greet the user warmly.']) {
                await node.getByText(text, { exact: true }).first().waitFor();
            }

            logStep('Verifying the generated source');
            await waitForSources((src) => collapseWhitespace(src).includes(
                'final ai:Agent greeterAgent = check new ( systemPrompt = {role: string `Greeter`, '
                + 'instructions: string `Greet the user warmly.`}, model = check ai:getDefaultModelProvider() );'),
            'greeterAgent with the entered role, instructions and default model');
        });

        test('Reopen the agent from the overview', async () => {
            const frame = webviewFrame(page.page, BI_INTEGRATOR_LABEL);
            await frame.getByTestId('home-button').click();
            await frame.getByText('Overview', { exact: true }).waitFor({ timeout: 60000 });
            await frame.getByTitle('greeterAgent', { exact: true }).click({ timeout: 60000 });
            await frame.getByTestId('agent-node').waitFor({ timeout: 60000 });
        });
    });
}
