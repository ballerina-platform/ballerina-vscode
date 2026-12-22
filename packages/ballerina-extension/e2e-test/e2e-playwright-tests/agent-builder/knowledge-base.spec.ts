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
import { clickText } from '../api-integration/AgentToolApprovalUtils';
import {
    chooseToolAction, clickButton, deleteTreeItem, fillEditor, initAgentProject, openAgent, openToolOption, toolNode,
    treeItem, view, waitForCode, waitForCodeRemoved,
} from './agentUtils';

async function saveAs(label: RegExp, name: string): Promise<void> {
    await view().getByRole('textbox', { name: label }).fill(name, { timeout: 60000 });
    await clickButton('Save');
}

export default function createTests() {
    test.describe.serial('Agent Builder Knowledge Base Tests', {}, async () => {
        initAgentProject();

        test('Create a knowledge base with its own store and embeddings', async () => {
            await openAgent();
            await openToolOption('Use Knowledge Base');
            const frame = view();
            await clickText(frame, 'Vector Knowledge Base');
            await clickText(frame, 'Retrieve');
            await clickText(frame, 'Create New Knowledge Base');

            await clickText(frame, 'Create New Vector Store');
            await clickText(frame, 'In Memory Vector Store');
            await saveAs(/^Vector Store Name/, 'handbookStore');
            await expect(frame.getByTestId('ex-editor-vectorStore')).toContainText('handbookStore', { timeout: 60000 });

            await clickText(frame, 'Create New Embedding Provider');
            await clickText(frame, 'Default Embedding Provider (Choreo)');
            await saveAs(/^Embedding Provider Name/, 'handbookEmbeddings');
            await expect(frame.getByTestId('ex-editor-embeddingModel'))
                .toContainText('handbookEmbeddings', { timeout: 60000 });

            await saveAs(/^Knowledge Base Name/, 'handbook');
            await expect(frame.getByTestId('ex-editor-connection')).toContainText('handbook', { timeout: 60000 });
            await waitForCode('final ai:InMemoryVectorStore handbookStore = check new ();',
                'final ai:Wso2EmbeddingProvider handbookEmbeddings = check ai:getDefaultEmbeddingProvider();',
                'final ai:VectorKnowledgeBase handbook = new (handbookStore, handbookEmbeddings, ai:AUTO);');
        });

        test('Add a tool that searches the knowledge base', async () => {
            await view().getByRole('textbox', { name: /^Tool Name/ }).fill('searchHandbook');
            await clickButton('Save Tool');
            await toolNode('searchHandbook').waitFor({ timeout: 60000 });
            await waitForCode('check handbook.retrieve(query)', 'tools = [searchHandbook]');
        });

        test('Edit the knowledge base', async () => {
            await treeItem('handbook').click();
            const frame = view();
            await frame.getByText('Edit Knowledge Base').waitFor({ timeout: 60000 });
            await frame.getByTestId('ex-editor-chunker').getByTestId('expression-mode').click();
            await fillEditor('chunker', 'ai:DISABLE');
            await clickButton('Save');
            await waitForCode('handbook = new (handbookStore, handbookEmbeddings, ai:DISABLE);');
        });

        test('Edit the vector store', async () => {
            await treeItem('handbookStore').click();
            const frame = view();
            await frame.getByText('Edit Vector Store').waitFor({ timeout: 60000 });
            const metric = frame.locator('vscode-dropdown#similarityMetric');
            await metric.click();
            await metric.locator('vscode-option', { hasText: 'EUCLIDEAN' }).click();
            await clickButton('Update Vector Store');
            await waitForCode('handbookStore = check new ("EUCLIDEAN");');
        });

        test('Delete the tool and the knowledge base', async () => {
            await openAgent();
            await chooseToolAction('searchHandbook', 'delete');
            await expect(toolNode('searchHandbook')).toHaveCount(0, { timeout: 60000 });
            for (const item of ['handbook', 'handbookStore', 'handbookEmbeddings']) {
                await deleteTreeItem(item);
            }
            await waitForCodeRemoved('handbook', 'searchHandbook');
            await waitForCode('policyKnowledgeBase = new (policyStore, policyEmbeddings)');
        });
    });
}
