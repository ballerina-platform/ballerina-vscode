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

import * as fs from "fs";
import * as os from "os";
import * as path from "path";

const context = { projectStructure: undefined as unknown };
const manifest: { entryPoint?: string } = {};

jest.mock("@wso2/ballerina-core", () => ({ __esModule: true, isSamePath: (a: string, b: string) => a === b, DIRECTORY_MAP: { SERVICE: "SERVICE" } }));
jest.mock("../features/agent-manager/auth", () => ({
    __esModule: true,
    AgentManagerApiError: class extends Error {},
    getSession: jest.fn(),
    isCloudSession: jest.fn(),
    orgDisplayName: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
    signOutOfAgentManager: jest.fn(),
}));
jest.mock("../features/agent-manager/copilot", () => ({ __esModule: true, forgetCopilotMcpTokens: jest.fn() }));
jest.mock("../features/agent-manager/configurables", () => ({ __esModule: true, buildConfigFields: jest.fn(), configEnvKey: jest.fn() }));
jest.mock("../features/agent-manager/bindings", () => ({ __esModule: true, injectedEnvNames: jest.fn(), reconcileAgentConfigs: jest.fn() }));
jest.mock("../features/agent-manager/client", () => ({ __esModule: true, api: {}, MANIFEST_FILE: ".wso2/agent-manager.yaml", readManifest: () => manifest }));
jest.mock("../BalExtensionContext", () => ({ __esModule: true, extension: {} }));
jest.mock("../stateMachine", () => ({ __esModule: true, StateMachine: { context: () => context } }));
jest.mock("../features/tracing/tracer-machine", () => ({ __esModule: true, TracerMachine: {} }));
jest.mock("../features/tracing/utils", () => ({ __esModule: true, getActiveTracingProvider: jest.fn(), updateOrAddSection: jest.fn() }));
jest.mock("../utils/config", () => ({ __esModule: true, getProjectTomlValues: jest.fn() }));

import { isChatAgent, requireHttpEntryPoint } from "../features/agent-manager/flows";

const HTTP_SERVICE = `import ballerina/http;\n\nservice /orders on new http:Listener(9090) {\n}\n`;
const CHAT_SERVICE = `import ballerinax/amp;\n\nlistener amp:Listener chatListener = new (8000);\n\nservice amp:ChatService / on chatListener {\n}\n`;

let project: string;

function withServices(...services: { name: string; moduleName: string; file: string; source: string }[]) {
    for (const service of services) {
        fs.writeFileSync(path.join(project, service.file), service.source);
    }
    context.projectStructure = {
        projects: [{
            projectPath: project,
            directoryMap: { SERVICE: services.map(({ name, moduleName, file }) => ({ name, moduleName, path: path.join(project, file) })) },
        }],
    };
}

beforeEach(() => {
    delete manifest.entryPoint;
    project = fs.mkdtempSync(path.join(os.tmpdir(), "agent-entry-point-"));
});

afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

describe("Agent Manager entry point", () => {
    it("picks the amp chat service over an HTTP service declared before it", () => {
        withServices(
            { name: "Orders", moduleName: "http", file: "orders.bal", source: HTTP_SERVICE },
            { name: "Chat", moduleName: "amp", file: "chat.bal", source: CHAT_SERVICE },
        );
        expect(requireHttpEntryPoint(project).name).toBe("Chat");
        expect(isChatAgent(project)).toBe(true);
    });

    it("keeps the first HTTP service when there is no amp chat service", () => {
        withServices(
            { name: "Orders", moduleName: "http", file: "orders.bal", source: HTTP_SERVICE },
            { name: "Refunds", moduleName: "http", file: "refunds.bal", source: HTTP_SERVICE.replace("orders", "refunds") },
        );
        expect(requireHttpEntryPoint(project).name).toBe("Orders");
        expect(isChatAgent(project)).toBe(false);
    });

    it("uses the service picked in Prepare over the chat service", () => {
        withServices(
            { name: "Orders", moduleName: "http", file: "orders.bal", source: HTTP_SERVICE },
            { name: "Chat", moduleName: "amp", file: "chat.bal", source: CHAT_SERVICE },
        );
        manifest.entryPoint = "Orders";
        expect(requireHttpEntryPoint(project).name).toBe("Orders");
        expect(isChatAgent(project)).toBe(false);
    });

    it("ignores a picked service that no longer exists", () => {
        withServices({ name: "Chat", moduleName: "amp", file: "chat.bal", source: CHAT_SERVICE });
        manifest.entryPoint = "Orders";
        expect(requireHttpEntryPoint(project).name).toBe("Chat");
    });

    it("treats an amp service off the chat port as a custom API", () => {
        withServices({ name: "Chat", moduleName: "amp", file: "chat.bal", source: CHAT_SERVICE.replace("8000", "8085") });
        expect(isChatAgent(project)).toBe(false);
    });
});
