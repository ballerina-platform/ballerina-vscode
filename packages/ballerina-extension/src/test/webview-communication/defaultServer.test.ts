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

/**
 * The bridge server the WSO2 Integrator project form and the visualizer's BI views talk to
 * (`DefaultServer`), driven over a real websocket with the bridge's own webview client.
 *
 * The heavy RPC managers and creation helpers are mocked: this suite is about the server's
 * contract (token handshake, one handler per action the clients send, reply envelopes), not
 * what each handler does. bridgeBundle.test.ts runs the same channel on the built bundle.
 */

import * as fs from 'fs';
import * as path from 'path';
import { createWebviewTransportAdapter } from '@wso2/webview-giga-bridge';

jest.mock('../../BalExtensionContext', () => ({
    extension: { ballerinaExtInstance: { onDownloadProgress: () => ({ dispose: jest.fn() }) } },
}));
jest.mock('../../features/ai/migration/orchestrator', () => ({
    isAIAuthenticated: jest.fn(),
    onWizardChatNotify: () => ({ dispose: jest.fn() }),
    signInForAI: jest.fn(),
    signInWithAnthropicKey: jest.fn(),
    signInWithAwsBedrock: jest.fn(),
    signInWithVertexAI: jest.fn(),
}));
jest.mock('../../features/ai/migration/migrationEvents', () => ({
    onMigratedProjectEvent: () => ({ dispose: jest.fn() }),
    onMigrationToolLogEvent: () => ({ dispose: jest.fn() }),
    onMigrationToolStateEvent: () => ({ dispose: jest.fn() }),
}));
// Every RPC manager method is a stub that resolves to undefined.
const stubManager = () => new Proxy({}, { get: (target: any, prop) => (target[prop] ??= jest.fn()) });
jest.mock('../../rpc-managers/common/rpc-manager', () => ({ CommonRpcManager: jest.fn(() => stubManager()) }));
jest.mock('../../rpc-managers/lang-client/rpc-manager', () => ({ LangClientRpcManager: jest.fn(() => stubManager()) }));
jest.mock('../../rpc-managers/migrate-integration/rpc-manager', () => ({
    MigrateIntegrationRpcManager: { getInstance: () => stubManager() },
}));
jest.mock('../../rpc-managers/service-designer/rpc-manager', () => ({ ServiceDesignerRpcManager: jest.fn(() => stubManager()) }));
jest.mock('../../rpc-managers/bi-diagram/rpc-manager', () => ({ BiDiagramRpcManager: jest.fn(() => stubManager()) }));
jest.mock('../../utils/bi', () => ({
    createBIProject: jest.fn(),
    getDefaultCreationPath: jest.fn(() => '/home/user/integrations'),
    getExistingProjectInfo: jest.fn(),
    getProjectComponentNames: jest.fn(),
    validateProjectPath: jest.fn(),
}));
jest.mock('../../utils/modification', () => ({ writeBallerinaFileDidOpenTemp: jest.fn() }));
jest.mock('../../features/bi/integration-wizard', () => ({
    addIntegrationArtifact: jest.fn(),
    cancelIntegrationWizard: jest.fn(),
    cleanupAbandonedScaffolds: jest.fn(),
    createIntegration: jest.fn(),
    getWizardCapabilities: jest.fn(),
    getWorkspaceSupport: jest.fn(),
    scaffoldIntegrationProject: jest.fn(),
}));
// A ready language client, so the model handlers do not wait for activation.
jest.mock('../../stateMachine', () => ({ StateMachine: { context: () => ({ langClient: {} }) } }));
// The barrel pulls in vscode-ws-jsonrpc; the wire contract module has no imports of its own.
jest.mock('@wso2/ballerina-core', () => jest.requireActual('@wso2/ballerina-core/lib/rpc-types/webview-bridge'));

import { DefaultServer } from '../../webview-communication/DefaultServer';
import { getWizardCapabilities, getWorkspaceSupport } from '../../features/bi/integration-wizard';

type BridgeRequest = { action: string; params?: unknown };
/** Node's built-in WebSocket client (Node 22+); the test typings do not declare the global. */
type RawSocket = { onopen: (() => void) | null; onerror: (() => void) | null; close(): void };
const RawWebSocket: new (url: string) => RawSocket = (globalThis as any).WebSocket;
type BridgeResponse = { type: string; action: string; success: boolean; result?: unknown; error?: string } | null;

/**
 * Client actions with no handler on purpose. `goBack` is only the fallback of
 * `BiWsClientProvider`'s `onBack`, and every provider passes its own `onBack`.
 */
const CLIENT_ONLY_ACTIONS = ['goBack'];

const VISUALIZER_SRC = path.resolve(__dirname, '../../../../ballerina-visualizer/src/views/BI');

/**
 * Every action the two webview clients send over this bridge, read from their source: the
 * visualizer's `BiWsClient` (request/notify calls) and the embedded form's `EmbeddedWsRpc`
 * (its PROJECT_ACTIONS list). Read as text because neither package can be imported here.
 */
function clientActions(): string[] {
    const wsClient = fs.readFileSync(path.join(VISUALIZER_SRC, 'wsManager/WsClient.ts'), 'utf8');
    const wsRpc = fs.readFileSync(path.join(VISUALIZER_SRC, 'ProjectForm/embedded/wsRpc.ts'), 'utf8');
    const fromClient = [...wsClient.matchAll(/\b(?:request|notify)(?:<[^>]*>)?\(\s*"([A-Za-z]+)"/g)].map((m) => m[1]);
    const projectActions = /PROJECT_ACTIONS = new Set\(\[([^\]]*)\]/.exec(wsRpc)?.[1] ?? '';
    const fromEmbedded = [...projectActions.matchAll(/"([A-Za-z]+)"/g)].map((m) => m[1]);
    return [...new Set([...fromClient, ...fromEmbedded])].sort();
}

describe('DefaultServer websocket bridge', () => {
    let server: DefaultServer;
    let bridge: { host: string; port: number; token: string };

    beforeAll(async () => {
        server = DefaultServer.getInstance();
        bridge = await server.getWsBootstrap();
    });

    afterAll(() => server.dispose());

    it('finds the client actions it checks', () => {
        // Guards the source parsing above: an empty or tiny list would make the next test vacuous.
        const actions = clientActions();
        expect(actions.length).toBeGreaterThan(30);
        expect(actions).toEqual(expect.arrayContaining(['getWizardCapabilities', 'createIntegration', 'validateProjectPath']));
    });

    it('has a handler for every action the webview clients send', async () => {
        // An action without a handler gets a bare null reply, which the clients turn into a
        // generic failure; a registered one always replies with an envelope, even if it throws.
        const unhandled: string[] = [];
        for (const action of clientActions().filter((a) => !CLIENT_ONLY_ACTIONS.includes(a))) {
            const reply = await request({ action });
            if (reply === null) { unhandled.push(action); }
        }
        expect(unhandled).toEqual([]);
    });

    it('wraps a handler result in a success envelope', async () => {
        (getWizardCapabilities as jest.Mock).mockResolvedValueOnce({ threeStepWizard: true, version: 2 });
        expect(await request({ action: 'getWizardCapabilities' })).toEqual({
            type: 'bi.ws.response', action: 'getWizardCapabilities', success: true, result: { threeStepWizard: true, version: 2 },
        });
    });

    it('turns an undefined result into null, so the client can tell it from a missing reply', async () => {
        (getWizardCapabilities as jest.Mock).mockResolvedValueOnce(undefined);
        expect(await request({ action: 'getWizardCapabilities' })).toMatchObject({ success: true, result: null });
    });

    it('turns a throwing handler into an error envelope with its message', async () => {
        (getWorkspaceSupport as jest.Mock).mockRejectedValueOnce(new Error('distribution not found'));
        expect(await request({ action: 'getWorkspaceSupport' })).toEqual({
            type: 'bi.ws.response', action: 'getWorkspaceSupport', success: false, error: 'distribution not found',
        });
    });

    it.each([
        ['a wrong token', '?token=not-the-token'],
        ['no token', ''],
    ])('refuses a connection with %s', async (_case, query) => {
        const opened = await new Promise<boolean>((resolve) => {
            const socket = new RawWebSocket(`ws://${bridge.host}:${bridge.port}/${query}`);
            socket.onopen = () => { socket.close(); resolve(true); };
            socket.onerror = () => resolve(false);
        });
        expect(opened).toBe(false);
    });

    it('accepts the session token', async () => {
        const opened = await new Promise<boolean>((resolve) => {
            const socket = new RawWebSocket(`ws://${bridge.host}:${bridge.port}/?token=${encodeURIComponent(bridge.token)}`);
            socket.onopen = () => { socket.close(); resolve(true); };
            socket.onerror = () => resolve(false);
        });
        expect(opened).toBe(true);
    });

    it('returns the same coordinates to every caller', async () => {
        expect(await server.getWsBootstrap()).toEqual(bridge);
    });

    async function request(message: BridgeRequest): Promise<BridgeResponse> {
        const transport = createWebviewTransportAdapter<BridgeRequest, BridgeResponse>({
            mode: 'websocket', server: bridge.host, port: bridge.port, token: bridge.token, acquireVsCodeApi: () => undefined,
        });
        let timer: NodeJS.Timeout | undefined;
        try {
            return await Promise.race([
                transport.request(message),
                new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`no reply to "${message.action}"`)), 3_000); }),
            ]);
        } finally {
            clearTimeout(timer);
            transport.close();
        }
    }
});
