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

const generateText = jest.fn();
jest.mock('ai', () => ({
    generateText: (...args: unknown[]) => generateText(...args),
    stepCountIs: () => undefined,
    tool: (definition: unknown) => definition,
}));
jest.mock('../features/ai/utils', () => ({ getBackendUrl: () => 'https://copilot.example.com' }));
jest.mock('../features/ai/utils/ai-client', () => ({
    ANTHROPIC_HAIKU: 'haiku',
    getAnthropicClient: jest.fn(async () => ({})),
    getProviderModelOptions: jest.fn(async () => ({})),
    fetchWithAuth: jest.fn(async () => ({
        ok: true,
        json: async () => [{ document: 'A record is a collection of named fields.', metadata: { doc_link: 'https://ballerina.io/learn/records/' } }],
    })),
}));
jest.mock('../features/ai/utils/libs/function-registry', () => ({ selectRequiredFunctions: jest.fn() }));
jest.mock('../features/ai/utils/libs/select-libraries', () => ({ getSelectedLibraries: jest.fn() }));
jest.mock('../features/ai/utils/libs/libraries', () => ({ GenerationType: { CODE_GENERATION: 'CODE_GENERATION' } }));

import { getAskResponse } from '../features/ai/ask';

const QUESTION = 'What is a Ballerina record type?';

function answerWith(finalResult: Record<string, unknown>) {
    generateText
        .mockResolvedValueOnce({ text: '', toolCalls: [] })
        .mockResolvedValueOnce({ finishReason: 'stop', providerMetadata: {}, ...finalResult });
}

describe('getAskResponse', () => {
    beforeEach(() => generateText.mockReset());

    it('fails with the model\'s reason when it declines, even after partial text', async () => {
        answerWith({
            text: 'A record is',
            finishReason: 'content-filter',
            providerMetadata: { anthropic: { stopDetails: { type: 'refusal', category: 'reasoning_extraction', explanation: 'Blocked.' } } },
        });
        await expect(getAskResponse(QUESTION)).rejects.toThrow(
            /declined.*\(category: reasoning_extraction\)\. Blocked\. Rephrase your question and try again\.$/
        );
    });

    it.each([
        '  ',
        '<doc_id>chunk1</doc_id>',
        '<thinking>A record has named fields.</thinking>\n<doc_id>chunk1</doc_id>',
    ])('fails when the answer is empty: %j', async (text) => {
        answerWith({ text });
        await expect(getAskResponse(QUESTION)).rejects.toThrow(/empty answer/);
    });

    it('does not ask the model to write its reasoning into the answer', async () => {
        answerWith({ text: 'A record is a collection of named fields.\n\n<doc_id>chunk1</doc_id>' });
        await getAskResponse(QUESTION);
        const finalCall = generateText.mock.calls[1][0];
        expect(finalCall.system).toContain('relevancy score');
        expect(finalCall.system).not.toMatch(/<thinking>|your reasoning/i);
    });

    it.each([
        '<doc_id>chunk1</doc_id>',
        '<doc_id>\nchunk1\nchunk2\n</doc_id>',
    ])('links the cited chunks and removes the tags: %j', async (tags) => {
        answerWith({ text: `A record is a collection of named fields.\n\n${tags}` });
        expect(await getAskResponse(QUESTION)).toEqual({
            content: 'A record is a collection of named fields.',
            references: ['<https://ballerina.io/learn/records/>'],
        });
    });
});
