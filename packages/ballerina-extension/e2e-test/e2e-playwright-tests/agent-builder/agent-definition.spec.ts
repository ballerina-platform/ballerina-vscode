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
import { BI_INTEGRATOR_LABEL, getWebview, page } from '../utils/helpers';
import { addToolParameter, clickText } from '../api-integration/AgentToolApprovalUtils';
import {
    chatThroughTryIt, clickButton, fillEditor, initAgentProject, openTrigger, toolNode, treeItem, triggerRow, view,
    waitForCode, waitForCodeRemoved,
} from './agentUtils';

async function waitForDesigner(): Promise<void> {
    await view().getByText('Configure your agent definition').waitFor({ timeout: 120000 });
}

async function editPrompt(role: string, instructions: string): Promise<void> {
    await view().getByTitle('Edit role, instructions and settings').last().click();
    await fillEditor('role', role);
    await fillEditor('instructions', instructions);
    await clickButton('Save');
    await waitForCode(`role: string \`${role}\`, instructions: string \`${instructions}\``);
    await expect(view().getByText(instructions, { exact: true })).toBeVisible({ timeout: 60000 });
}

async function addTool(name: string, parameter: string): Promise<void> {
    const frame = view();
    await clickButton('Tool');
    await clickText(frame, 'Create Custom Tool');
    await frame.getByRole('textbox', { name: /^Name\*Name of the agent tool/ }).fill(name, { timeout: 60000 });
    await addToolParameter('string', parameter);
    await clickButton('Create Tool');
    await frame.getByText(name, { exact: true }).waitFor({ timeout: 60000 });
    await waitForCode(`isolated function ${name}(string ${parameter})`, `self.${name}`);
}

// The definition is made in a library package, and the agent created from it in the integration beside it.
export default function createTests() {
    test.describe.serial('Agent Builder Agent Definition Tests', {}, async () => {
        initAgentProject('agent_definition_workspace');

        test('Create an agent definition in a new library', async () => {
            await getWebview(BI_INTEGRATOR_LABEL, page);
            const frame = view();
            // The first load waits for the language server to start and index the project.
            await frame.locator('vscode-button', { hasText: 'Add Agent' }).click({ timeout: 180000 });
            await clickText(frame, 'Browse Agent Definitions');
            await clickText(frame, 'New Agent Definition');
            await frame.getByRole('textbox', { name: /^Name\*A unique name/ }).fill('SupportAgent');
            await frame.getByRole('textbox', { name: /^Description/ }).fill('Answers support questions.');
            await expect(frame.getByRole('radio').first()).toBeChecked();
            await clickButton('Create Agent Definition');
            await waitForDesigner();
            await waitForCode('# Answers support questions. public isolated class SupportAgent { *ai:FixedTypedAgent;',
                'import wso2/strict.library as _;');
            await treeItem('SupportAgent \\(Library\\)').waitFor({ timeout: 60000 });
        });

        test('Set the role and instructions', async () => {
            await editPrompt('Support Agent', 'Answer the customer.');
        });

        test('Edit the role and instructions', async () => {
            await editPrompt('Support Lead', 'Answer the customer politely.');
        });

        test('Add tools', async () => {
            await addTool('findTicket', 'ticketId');
            await addTool('closeTicket', 'ticketId');
            await waitForCode('tools = [self.findTicket, self.closeTicket]');
        });

        // Saving drops the tool's @ai:AgentTool annotation and then reports that the update failed.
        test.fixme('Edit a tool', async () => {
            const frame = view();
            await frame.getByText('findTicket', { exact: true }).click();
            await clickButton('Configure');
            await frame.locator('textarea').first().fill('Finds a ticket.', { timeout: 60000 });
            await clickButton('Save');
            await waitForCode('# Finds a ticket.', '@ai:AgentTool isolated function findTicket(string ticketId)');
            await frame.getByTestId('back-button').click();
            await waitForDesigner();
        });

        test('Delete a tool', async () => {
            // The buttons follow the order of the tools.
            await view().getByTitle('Delete tool').last().click();
            await expect(view().getByText('closeTicket', { exact: true })).toHaveCount(0, { timeout: 60000 });
            await waitForCodeRemoved('closeTicket');
            await waitForCode('tools = [self.findTicket]');
        });

        test('Create an agent from the definition in the integration', async () => {
            const integration = treeItem('Support App');
            await integration.hover();
            await integration.getByRole('button', { name: /^(Show Visualizer|Open View)$/ }).click();
            const frame = view();
            await clickButton('Add Agent');
            await clickText(frame, 'Browse Agent Definitions');
            // Leaves out the definitions published to Ballerina Central.
            await frame.getByRole('button', { name: 'Project', exact: true }).click();
            await clickText(frame, 'SupportAgent');
            await expect(frame.getByRole('textbox', { name: /^Agent Name/ }))
                .toHaveValue('supportAgent', { timeout: 60000 });
            await clickButton('Add Agent');

            const node = frame.getByTestId('typed-agent-node');
            await expect(node).toContainText('Support Lead', { timeout: 120000 });
            await expect(node).toContainText('Answer the customer politely.');
            await toolNode('findTicket').waitFor({ timeout: 60000 });
            await waitForCode('import anjanash/support_agent;',
                'final support_agent:SupportAgent supportAgent = check new (check ai:getDefaultModelProvider());');
        });

        test('Chat with the agent created from the definition', async () => {
            await openTrigger('ai');
            await clickButton('Create');
            await triggerRow('Agent Chat').waitFor({ timeout: 120000 });
            await waitForCode('supportAgent.run(request.message, sessionId = request.sessionId)');
            await chatThroughTryIt();
        });
    });
}
