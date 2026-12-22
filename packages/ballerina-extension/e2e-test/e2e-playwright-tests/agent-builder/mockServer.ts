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

import http from 'http';

// Stands in for every service an agent talks to, so the specs need no sign-in, model or network.
// The port is fixed because agent_builder_project's Config.toml points the default model provider at it.
export const MOCK_PORT = 9099;
export const MOCK_URL = `http://localhost:${MOCK_PORT}`;
export const MOCK_REPLY = 'Hello from the mock model.';

const MCP_TOOLS = ['findOrder', 'cancelOrder'].map((name) => ({
    name,
    description: `Runs ${name} on an order.`,
    inputSchema: { type: 'object', properties: { orderId: { type: 'string' } }, required: ['orderId'] },
}));

const AGENT_CARD = {
    name: 'Billing Agent',
    description: 'Answers billing questions.',
    version: '1.0.0',
    protocolVersion: '1.0',
    url: `${MOCK_URL}/a2a`,
    preferredTransport: 'JSONRPC',
    supportedInterfaces: [{ url: `${MOCK_URL}/a2a`, protocolBinding: 'JSONRPC', protocolVersion: '1.0' }],
    capabilities: { streaming: false },
    defaultInputModes: ['text/plain'],
    defaultOutputModes: ['text/plain'],
    skills: [{ id: 'invoices', name: 'Invoices', description: 'Looks up invoices.', tags: ['billing'] }],
};

const CHAT_COMPLETION = {
    id: 'mock', object: 'chat.completion', created: 0, model: 'mock',
    choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: MOCK_REPLY } }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
};

// A message about an order makes the model ask for the findOrder tool, once.
const ORDER_TOOL_CALL = {
    ...CHAT_COMPLETION,
    choices: [{
        index: 0, finish_reason: 'tool_calls',
        message: {
            role: 'assistant', content: null,
            tool_calls: [{
                id: 'call_1', type: 'function', function: { name: 'findOrder', arguments: '{"orderId":"42"}' },
            }],
        },
    }],
};

function chatCompletion(body: string): object {
    const last = body ? JSON.parse(body).messages.at(-1) : undefined;
    return last?.role === 'user' && JSON.stringify(last.content).includes('order') ? ORDER_TOOL_CALL : CHAT_COMPLETION;
}

function mcpResult(method: string, protocolVersion: string): object {
    switch (method) {
        case 'initialize':
            return { protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'Order Tools', version: '1.0.0' } };
        case 'tools/list':
            return { tools: MCP_TOOLS };
        default:
            return {};
    }
}

function responseFor(url: string, body: string): object | undefined {
    if (url.endsWith('/.well-known/agent-card.json')) {
        return AGENT_CARD;
    }
    if (url.includes('/chat/completions')) {
        return chatCompletion(body);
    }
    if (url.startsWith('/mcp') && body) {
        const { id, method, params } = JSON.parse(body);
        // A notification has no id and gets no response body.
        return id === undefined ? undefined : { jsonrpc: '2.0', id, result: mcpResult(method, params?.protocolVersion) };
    }
    return undefined;
}

export function startMockServer(): Promise<http.Server> {
    const server = http.createServer((request, response) => {
        let body = '';
        request.on('data', (chunk) => { body += chunk; });
        request.on('end', () => {
            const payload = responseFor(request.url ?? '', body);
            if (!payload) {
                response.writeHead(request.method === 'POST' ? 202 : 405).end();
                return;
            }
            response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
        });
    });
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(MOCK_PORT, () => resolve(server));
    });
}
