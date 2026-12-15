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

const mockSession = { instanceUrl: "https://api.cloud.example.com/agent-manager-service-agent-manager-api", org: "acme" };
const mockSignIn = jest.fn();

jest.mock("@wso2/ballerina-core", () => ({ __esModule: true, isSamePath: (a: string, b: string) => a === b, DIRECTORY_MAP: {} }));
jest.mock("../features/agent-manager/auth", () => ({
    __esModule: true,
    AgentManagerApiError: class extends Error {},
    getSession: async () => mockSession,
    isCloudSession: () => true,
    orgDisplayName: jest.fn(),
    signIn: (...args: unknown[]) => mockSignIn(...args),
    signOut: jest.fn(),
    signOutOfAgentManager: jest.fn(),
}));
jest.mock("../features/agent-manager/copilot", () => ({ __esModule: true, forgetCopilotMcpTokens: jest.fn() }));
jest.mock("../features/agent-manager/configurables", () => ({ __esModule: true, buildConfigFields: jest.fn(), configEnvKey: jest.fn() }));
jest.mock("../features/agent-manager/bindings", () => ({ __esModule: true, injectedEnvNames: jest.fn(), reconcileAgentConfigs: jest.fn() }));
jest.mock("../features/agent-manager/client", () => ({ __esModule: true, api: {}, MANIFEST_FILE: ".wso2/agent-manager.yaml", readManifest: () => ({}) }));
jest.mock("../BalExtensionContext", () => ({ __esModule: true, extension: {} }));
jest.mock("../stateMachine", () => ({ __esModule: true, StateMachine: {} }));
jest.mock("../features/tracing/tracer-machine", () => ({ __esModule: true, TracerMachine: {} }));
jest.mock("../features/tracing/utils", () => ({ __esModule: true, getActiveTracingProvider: jest.fn(), updateOrAddSection: jest.fn() }));
jest.mock("../utils/config", () => ({ __esModule: true, getProjectTomlValues: jest.fn() }));

import { runAction } from "../features/agent-manager/flows";

// A self-hosted sign-in fails while WSO2 Cloud is the session in use.
const failedConnect = (code: string) => Object.assign(new TypeError("fetch failed", { cause: { code } }), { host: "console.amp.localhost:8080" });

describe("Connect to Agent Manager errors", () => {
    it("names the self-hosted console that couldn't be found, not WSO2 Cloud", async () => {
        mockSignIn.mockRejectedValueOnce(failedConnect("ENOTFOUND"));
        expect(await runAction("", "signIn", undefined, undefined, true)).toEqual({
            success: false,
            message: "Can't reach console.amp.localhost:8080. Add console.amp.localhost to this machine's hosts file for 127.0.0.1.",
        });
    });

    it("names a local host with no port in the hosts file advice", async () => {
        mockSignIn.mockRejectedValueOnce(Object.assign(new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } }), { host: "am.localhost" }));
        expect((await runAction("", "signIn", undefined, undefined, true)).message)
            .toBe("Can't reach am.localhost. Add am.localhost to this machine's hosts file for 127.0.0.1.");
    });

    it.each(["ENOTFOUND", "EAI_AGAIN"])("asks to check the URL and the network when a host that isn't local can't be resolved (%s)", async (code) => {
        mockSignIn.mockRejectedValueOnce(Object.assign(new TypeError("fetch failed", { cause: { code } }), { host: "am.example.com" }));
        expect((await runAction("", "signIn", undefined, undefined, true)).message).toBe("Can't reach am.example.com. Check the URL and your network or VPN connection.");
    });

    it("names the host a redirect led to when that one can't be found", async () => {
        mockSignIn.mockRejectedValueOnce(Object.assign(new TypeError("fetch failed", { cause: { code: "ENOTFOUND", hostname: "idp.example.com" } }), { host: "am.example.com" }));
        expect((await runAction("", "signIn", undefined, undefined, true)).message).toBe("Can't reach idp.example.com. Check the URL and your network or VPN connection.");
    });

    it("names the host whose certificate doesn't match", async () => {
        mockSignIn.mockRejectedValueOnce(Object.assign(new TypeError("fetch failed", { cause: { code: "ERR_TLS_CERT_ALTNAME_INVALID" } }), { host: "idp.example.com" }));
        expect((await runAction("", "signIn", undefined, undefined, true)).message).toBe("The certificate of idp.example.com doesn't match its address.");
    });

    it("names the self-hosted console that refused the connection", async () => {
        mockSignIn.mockRejectedValueOnce(failedConnect("ECONNREFUSED"));
        expect((await runAction("", "signIn", undefined, undefined, true)).message)
            .toBe("Can't reach console.amp.localhost:8080. Check that it's running and try again.");
    });

    it("still names the session's instance for a failure that carries no host", async () => {
        mockSignIn.mockRejectedValueOnce(new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }));
        expect((await runAction("", "signIn", undefined, undefined, true)).message)
            .toBe("Can't reach api.cloud.example.com. Check that it's running and try again.");
    });
});
