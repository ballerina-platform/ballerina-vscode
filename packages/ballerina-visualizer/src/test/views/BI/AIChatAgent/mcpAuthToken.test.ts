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


// Only the auth helpers are under test; the module's other imports load the whole extension UI.
jest.mock("@wso2/ballerina-core", () => ({ TRIGGER_CHARACTERS: [] as string[] }));
jest.mock("@wso2/ballerina-rpc-client", () => ({}));
jest.mock("@wso2/ballerina-side-panel", () => ({}));
jest.mock("../../../../views/BI/FocusFlowDiagram/agentUsages", () => ({}));
jest.mock("../../../../views/BI/FlowDiagram/durableAgentUsages", () => ({}));
jest.mock("../../../../utils/bi", () => ({}));
jest.mock("../../../../utils/debouncedUndoRedo", () => ({}));
jest.mock("../../../../views/BI/AIChatAgent/toolForm", () => ({}));
import type { BallerinaRpcClient } from "@wso2/ballerina-rpc-client";
import { extractAccessToken, resolveAuthConfig } from "../../../../views/BI/AIChatAgent/utils";

// A literal needs no lookup, so any call on the client fails the test.
const noLookups = new Proxy({}, { get: () => { throw new Error("unexpected lookup"); } }) as BallerinaRpcClient;
const tokenOf = async (auth: string) => extractAccessToken(await resolveAuthConfig(auth, noLookups, "", ""));

describe("the access token an MCP server's auth gives the tool fetch", () => {
    it("reads a token the record editor writes as a string template", async () => {
        expect(await tokenOf("{\n    token: string `tok-123`\n}")).toBe("tok-123");
    });

    it.each(["string`tok-123`", "string  `tok-123`"])("reads a string template with any spacing: %s", async (token) => {
        expect(await tokenOf(`{token: ${token}}`)).toBe("tok-123");
    });

    it("gives no auth for a string template with an interpolation", async () => {
        expect(await resolveAuthConfig("{token: string `Bearer ${apiKey}`}", noLookups, "", "")).toBeNull();
    });

    it("reads a quoted token", async () => {
        expect(await tokenOf("{token: \"tok-123\"}")).toBe("tok-123");
    });
});
