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
import { addToolParameter, clickText } from '../api-integration/AgentToolApprovalUtils';
import {
    chooseToolAction, clickButton, fillEditor, initAgentProject, openAgent, openToolOption, toolNode, view,
    waitForCode, waitForCodeRemoved, waitForConfig,
} from './agentUtils';
import { MOCK_URL } from './mockServer';

interface ToolCase {
    option: string;
    tool: string;
    add: () => Promise<void>;
    edit: () => Promise<void>;
    // Only a tool generated as a function has a flow to view.
    hasFlow?: boolean;
    added: string[];
    edited: string[];
    removed: string[];
}

const DESCRIPTION = 'Use this tool when the guest asks.';

async function fetchCard(url: string): Promise<void> {
    await fillEditor('agent', `"${url}"`);
    await clickButton('Fetch Card');
    await view().getByText('Answers billing questions.').waitFor({ timeout: 60000 });
}

async function pickAndSave(name: string, ...choices: string[]): Promise<void> {
    const frame = view();
    for (const choice of choices) {
        await clickText(frame, choice);
    }
    await frame.getByRole('textbox', { name: /^Tool Name/ }).fill(name, { timeout: 60000 });
    await clickButton('Save Tool');
}

// Every tool generated as a function opens in the same form.
const editDescription = (tool: string) => async (): Promise<void> => {
    await chooseToolAction(tool, 'edit');
    await view().getByRole('heading', { name: 'Agent Tool' }).waitFor({ timeout: 60000 });
    await view().locator('#functionNameDescription textarea').fill(DESCRIPTION);
    await clickButton('Save');
};

const functionTool = (option: string, tool: string, call: string, add: () => Promise<void>): ToolCase => ({
    option, tool, add, hasFlow: true,
    edit: editDescription(tool),
    added: [`isolated function ${tool}(`, call],
    edited: [DESCRIPTION, call],
    removed: [`function ${tool}(`],
});

const TOOLS: ToolCase[] = [
    functionTool('Use Connector', 'fetchForecast', 'check weatherClient->get(path)',
        () => pickAndSave('fetchForecast', 'weatherClient', 'Get')),
    functionTool('Use Function', 'checkWeather', 'getWeather(city)', () => pickAndSave('checkWeather', 'getWeather')),
    functionTool('Use Agent', 'translate', 'translatorAgent.run(query)',
        () => pickAndSave('translate', 'Agent', 'translatorAgent')),
    functionTool('Use Knowledge Base', 'searchPolicies', 'check policyKnowledgeBase.retrieve(query)',
        () => pickAndSave('searchPolicies', 'policyKnowledgeBase', 'Retrieve')),
    functionTool('Create Custom Tool', 'bookRoom', 'function bookRoom(string guest)', async () => {
        const name = view().getByRole('textbox', { name: /^Name\*Name of the agent tool/ });
        await name.fill('bookRoom', { timeout: 60000 });
        await addToolParameter('string', 'guest');
        await clickButton('Create Tool');
    }),
    {
        option: 'Use MCP Server',
        tool: 'orderTools',
        add: async () => {
            await clickText(view(), 'Connect Manually');
            await fillEditor('serverUrl', `${MOCK_URL}/mcp`);
            // The name comes from the server, so it shows that the server was reached.
            await expect(view().getByRole('textbox', { name: /^Result/ })).toHaveValue('orderTools', { timeout: 60000 });
            await clickButton('Save');
            // The URL typed in is saved as a configurable.
            await waitForConfig(`orderToolsServerUrl = "${MOCK_URL}/mcp"`);
        },
        edit: async () => {
            await chooseToolAction('orderTools', 'edit');
            const frame = view();
            const include = frame.locator('#tools-include-dropdown');
            await include.click({ timeout: 60000 });
            await include.locator('vscode-option', { hasText: 'Selected' }).click();
            await frame.getByText('2 of 2 selected').waitFor({ timeout: 60000 });
            await clickText(frame, 'cancelOrder');
            await frame.getByText('1 of 2 selected').waitFor();
            await clickButton('Save');
            await waitForCode('findOrder');
            await waitForCodeRemoved('cancelOrder');
        },
        added: ['configurable string orderToolsServerUrl = ?;',
            'final OrderToolsToolkit orderTools = check new (orderToolsServerUrl);', 'class OrderToolsToolkit'],
        edited: ['tools = [orderTools]'],
        // Its URL's configurable stays: only the ones Agent Manager generates are removed on delete.
        removed: ['[orderTools]', 'OrderToolsToolkit'],
    },
    {
        option: 'Use Agent',
        tool: 'billingAgent',
        add: async () => {
            await clickText(view(), 'A2A Agent');
            await fetchCard(MOCK_URL);
            await clickButton('Add as Tool');
        },
        edit: async () => {
            await chooseToolAction('billingAgent', 'edit');
            await view().getByText('Answers billing questions.').waitFor({ timeout: 60000 });
            await fetchCard(`${MOCK_URL}/billing`);
            await clickButton('Save');
        },
        added: [`final ai:A2aToolKit billingAgent = check new ("${MOCK_URL}");`],
        edited: [`billingAgent = check new ("${MOCK_URL}/billing");`],
        removed: ['billingAgent'],
    },
];

export default function createTests() {
    test.describe('Agent Builder Tool Tests', {}, async () => {
        initAgentProject();

        for (const { option, tool, add, edit, hasFlow, added, edited, removed } of TOOLS) {
            // Serial per tool type, so one type's failure does not skip the others.
            test.describe.serial(`${option}: ${tool}`, () => {
                test(`Add ${tool}`, async () => {
                    await openAgent();
                    await openToolOption(option);
                    await add();
                    await toolNode(tool).waitFor({ timeout: 120000 });
                    await waitForCode(`tools = [${tool}]`, ...added);
                });

                test(`Edit ${tool}`, async () => {
                    await openAgent();
                    await edit();
                    await waitForCode(...edited);
                    await toolNode(tool).waitFor({ timeout: 60000 });
                });

                if (hasFlow) {
                    test(`View ${tool}`, async () => {
                        await openAgent();
                        await chooseToolAction(tool, 'view');
                        const frame = view();
                        await frame.getByRole('button', { name: /Configure/ }).waitFor({ timeout: 60000 });
                        await frame.getByText(tool, { exact: true }).first().waitFor();
                        await frame.getByTestId('back-button').click();
                        await toolNode(tool).waitFor({ timeout: 60000 });
                    });
                }

                test(`Delete ${tool}`, async () => {
                    await openAgent();
                    await chooseToolAction(tool, 'delete');
                    await expect(toolNode(tool)).toHaveCount(0, { timeout: 60000 });
                    await waitForCodeRemoved(...removed);
                });
            });
        }
    });
}
