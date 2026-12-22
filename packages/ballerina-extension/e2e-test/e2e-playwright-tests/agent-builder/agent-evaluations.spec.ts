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
import { logStep, page } from '../utils/helpers';
import { clickText } from '../api-integration/AgentToolApprovalUtils';
import {
    chooseMenuItem, clickButton, fillEditor, initAgentProject, openAgent, view, waitForCode, waitForCodeRemoved,
} from './agentUtils';

const LENGTH_EVALUATION = 'evaluateGreeterAgentLengthCompliance';
const CLARITY_EVALUATION = 'evaluateGreeterAgentClarity';

function evaluationName(name: string) {
    return view().getByText(name, { exact: true });
}

export default function createTests() {
    test.describe.serial('Agent Builder Evaluation Tests', {}, async () => {
        initAgentProject();

        test('Create a rule-based evaluation', async () => {
            await openAgent();
            await clickButton('Evaluations');
            await view().getByText('No evaluations for greeterAgent yet').waitFor({ timeout: 60000 });
            await clickButton('Create Evaluation');
            await clickText(view(), 'Length Compliance');
            await fillEditor('evalQueries', 'Greet me');
            await clickButton('Save');
            await evaluationName(LENGTH_EVALUATION).waitFor({ timeout: 60000 });
            await waitForCode('string[] queries = [string `Greet me`];', 'groups: ["evaluations"], minPassRate: 0.9',
                `function ${LENGTH_EVALUATION}(string query) returns error?`,
                'check eval:assertLengthCompliance(targetAgent = greeterAgent, queries = query);');
        });

        test('Run the evaluation', async () => {
            await view().getByTitle('Run', { exact: true }).click();
            // The report's title ends with the time of the run.
            const report = page.page.frameLocator('iframe.webview.ready:visible').last()
                .frameLocator(`iframe[title^="${LENGTH_EVALUATION}"]`);
            // The first run compiles the project and may download its packages.
            await report.getByText('Evaluation Report').waitFor({ timeout: 300000 });
            await report.getByText('Pass rate 100%').waitFor({ timeout: 30000 });
            await report.getByText('Greet me').waitFor({ timeout: 30000 });
            logStep('Closing the report');
            await page.page.keyboard.press('ControlOrMeta+W');
            await evaluationName(LENGTH_EVALUATION).waitFor({ timeout: 30000 });
        });

        test('Edit the evaluation', async () => {
            await view().getByTitle('More actions').click();
            await chooseMenuItem('edit');
            await fillEditor('runs', '2');
            await clickButton('Save');
            await waitForCode('runs: 2', 'check eval:assertLengthCompliance(targetAgent = greeterAgent, queries = query);');
            await view().getByTitle('More actions').waitFor({ timeout: 60000 });
        });

        test('Delete the evaluation', async () => {
            await view().getByTitle('More actions').click();
            await chooseMenuItem('delete');
            await page.page.locator('.monaco-dialog-box').getByRole('button', { name: 'Delete' })
                .click({ timeout: 30000 });
            await view().getByText('No evaluations for greeterAgent yet').waitFor({ timeout: 60000 });
            await waitForCodeRemoved(LENGTH_EVALUATION);
        });

        test('Create an LLM judge evaluation', async () => {
            await clickButton('Create Evaluation');
            await clickText(view(), 'Clarity');
            await fillEditor('evalQueries', 'Greet me');
            await clickButton('Save');
            await evaluationName(CLARITY_EVALUATION).waitFor({ timeout: 60000 });
            await expect(view().getByText('LLM-as-Judge', { exact: true })).toBeVisible();
            await waitForCode('check eval:evaluateClarity(targetAgent = greeterAgent, '
                + 'judgeModel = check ai:getDefaultModelProvider(), queries = query);');
        });

        test('Create a custom evaluation', async () => {
            await clickButton('New Evaluation');
            await clickText(view(), 'Write a Custom Evaluation');
            await view().getByRole('textbox', { name: /^AI Evaluation Name/ }).fill('checkGreeting', { timeout: 60000 });
            await clickButton('Save');
            logStep('Checking that the flow of the evaluation opens');
            await expect(view().getByTestId('title-bar-container')).toContainText('checkGreeting', { timeout: 60000 });
            await waitForCode('function checkGreeting() returns error?', 'check greeterAgent.run(');
        });
    });
}
