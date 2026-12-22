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
import fs from 'fs';
import path from 'path';
import { logStep, newProjectPath, page } from '../utils/helpers';
import { clickText } from '../api-integration/AgentToolApprovalUtils';
import {
    clickButton, initAgentProject, openAgent, treeItem, view, waitForCode,
} from './agentUtils';
import { MOCK_REPLY } from './mockServer';

const EVALSET_PATH = 'tests/resources/evalsets/greetings.evalset.json';
const LENGTH_EVALUATION = 'evaluateGreeterAgentLengthCompliance';
const LATENCY_EVALUATION = 'evaluateGreeterAgentLatencyPerformance';

function evalsetFile(): string {
    return path.join(newProjectPath, EVALSET_PATH);
}

function dialog() {
    return page.page.locator('.monaco-dialog-box');
}

// The prompt closes when the window loses focus, so opens it again if it is gone.
async function answerPrompt(button: string, value: string): Promise<void> {
    const input = page.page.locator('.quick-input-widget input').first();
    await expect(async () => {
        await clickButton(button);
        await input.fill(value, { timeout: 5000 });
        await input.press('Enter');
    }).toPass({ timeout: 60000 });
}

async function editMessage(index: number, next: string): Promise<void> {
    const frame = view();
    await frame.getByTitle('Edit message').nth(index).click({ timeout: 10000 });
    await frame.locator('[contenteditable="true"]').filter({ visible: true }).fill(next);
    await frame.getByRole('button', { name: 'Save', exact: true }).click();
    await frame.getByText(next, { exact: true }).waitFor({ timeout: 10000 });
}

async function openEvaluations(): Promise<void> {
    await treeItem('greeterAgent').click();
    await clickButton('Evaluations');
}

async function createEvaluation(button: string, template: string): Promise<void> {
    await clickButton(button);
    await clickText(view(), template);
    await expect(view().getByRole('radio', { name: 'From an evalset' })).toBeChecked({ timeout: 60000 });
    await clickButton('Save');
}

// A webview panel other than the visualizer.
function panel(title: string) {
    return page.page.frameLocator('iframe.webview.ready:visible').last().frameLocator(`iframe[title^="${title}"]`);
}

export default function createTests() {
    test.describe.serial('Agent Builder Evalset Tests', {}, async () => {
        initAgentProject();

        test('Create an evalset', async () => {
            await openAgent();
            await clickButton('Evaluations');
            await clickButton('View Evalsets');
            await answerPrompt('New Evalset', 'greetings');
            await view().getByText('Not used by any evaluation').waitFor({ timeout: 60000 });
            expect(JSON.parse(fs.readFileSync(evalsetFile(), 'utf8'))).toMatchObject({ name: 'greetings', threads: [] });
        });

        test('Add a thread and edit its messages', async () => {
            const frame = view();
            await clickText(frame, 'greetings');
            await answerPrompt('Add Thread', 'Say hello');
            await clickText(frame, 'Say hello');
            await clickButton('Edit');
            await editMessage(0, 'Greet me');
            await editMessage(1, MOCK_REPLY);
            await clickButton('Save Thread');
            await expect.poll(() => {
                const { threads } = JSON.parse(fs.readFileSync(evalsetFile(), 'utf8'));
                return threads.map(({ id, traces: [{ userMessage, output }] }) => [id, userMessage.content, output.content]);
            }, { timeout: 30000 }).toEqual([['Say hello', 'Greet me', MOCK_REPLY]]);
        });

        test('Create evaluations that use the evalset', async () => {
            await openEvaluations();
            await createEvaluation('Create Evaluation', 'Length Compliance');
            await view().getByText(LENGTH_EVALUATION).waitFor({ timeout: 60000 });
            await createEvaluation('New Evaluation', 'Latency Performance');
            await view().getByText(LATENCY_EVALUATION).waitFor({ timeout: 60000 });
            await expect(view().getByText('greetings · 1 thread')).toHaveCount(2, { timeout: 60000 });
            await waitForCode(`ai:loadConversationThreads("${EVALSET_PATH}")`,
                `function ${LENGTH_EVALUATION}(ai:ConversationThread thread) returns error?`,
                `function ${LATENCY_EVALUATION}(ai:ConversationThread thread) returns error?`);
        });

        test('Queue and stop evaluations', async () => {
            const frame = view();
            await frame.getByTitle('Run', { exact: true }).first().click();
            await frame.getByText('Running', { exact: true }).waitFor({ timeout: 30000 });
            await frame.getByTitle('Add to queue').click();
            await frame.getByText('Queued', { exact: true }).waitFor({ timeout: 30000 });
            await frame.getByTitle('Remove from queue').click();
            await expect(frame.getByText('Queued', { exact: true })).toHaveCount(0);
            await frame.getByTitle('Stop', { exact: true }).click();
            await expect(frame.getByTitle('Run', { exact: true })).toHaveCount(2, { timeout: 60000 });
        });

        test('View and delete the history of a run', async () => {
            const frame = view();
            await frame.getByTitle('Run', { exact: true }).first().click();
            // The first run compiles the project and may download its packages.
            await panel(LENGTH_EVALUATION).getByText('Pass rate 100%').waitFor({ timeout: 300000 });
            logStep('Closing the report');
            await page.page.keyboard.press('ControlOrMeta+W');
            await clickButton('View History');
            const history = panel('Evaluation History');
            await history.getByText('Latest pass rate 100%').waitFor({ timeout: 60000 });
            await expect(history.getByText('1 run · 1 passed')).toBeVisible();
            await history.getByTitle('Delete this run').click();
            await dialog().getByRole('button', { name: 'Delete' }).click({ timeout: 30000 });
            await history.getByText('No evaluation results found').waitFor({ timeout: 60000 });
            await page.page.keyboard.press('ControlOrMeta+W');
        });

        test('Delete the evalset', async () => {
            await clickButton('View Evalsets');
            await view().getByText('Used by 2 evaluations').waitFor({ timeout: 60000 });
            await view().getByText('greetings', { exact: true }).last().hover();
            await view().getByTitle('Delete evalset').click();
            await expect(dialog()).toContainText(`It is used by ${LENGTH_EVALUATION}, ${LATENCY_EVALUATION}`);
            await dialog().getByRole('button', { name: 'Delete' }).click();
            await expect.poll(() => fs.existsSync(evalsetFile()), { timeout: 30000 }).toBe(false);
        });
    });
}
