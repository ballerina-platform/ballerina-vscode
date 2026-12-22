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

import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";

const stubModule = () => new Proxy({}, {
    get: (_target, key) => key === "__esModule" ? true : (): null => null,
});

let formProps: any;
jest.mock("../Forms/FlowNodeForm", () => ({
    __esModule: true,
    default: (props: any): null => { formProps = props; return null; },
    FlowNodeForm: (props: any): null => { formProps = props; return null; },
}));
jest.mock("../../../components/AgentManagerModels/McpProxies", () => stubModule());
jest.mock("@wso2/ballerina-core", () => ({ __esModule: true, ProductMode: { AGENT_BUILDER: "agent-builder" } }));
jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../../test/rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext };
});
jest.mock("../../../hooks/useProductMode", () => ({ useProductMode: () => "agent-builder" }));
jest.mock("@wso2/ballerina-side-panel", () => stubModule());
jest.mock("./Mcp/McpToolsSelection", () => stubModule());
jest.mock("./Mcp/DiscoverToolsModal", () => stubModule());
jest.mock("./Mcp/RequiresAuthCheckbox", () => stubModule());
jest.mock("./styles", () => {
    const Wrapper = ({ children }: { children?: React.ReactNode }) => children ?? null;
    return new Proxy({}, { get: (_target, key) => key === "__esModule" ? true : Wrapper });
});
jest.mock("./utils", () => ({
    __esModule: true,
    getEndOfFileLineRange: async () => ({ endLine: { line: 0, offset: 0 } }),
    checkAiPackageVersionSupport: async () => true,
    extractAccessToken: (): undefined => undefined,
    parseToolsString: (): string[] => [],
    removeQuotes: (value: string) => value,
    resolveVariableValue: async (value: string) => value,
    resolveAuthConfig: async (value: string) => value,
}));

import { TestRpcContext } from "../../../test/rpcHarness";
import { AddMcpServer } from "./AddMcpServer";

(globalThis as any).React = React;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const HTTP_CONFIG = "{timeout: 20, auth: {token: mcpAuthToken}}";

it("keeps httpConfig's auth when an existing mcp.v2 toolkit's form mounts again", async () => {
    const codedata = { node: "MCP_TOOL_KIT", data: { mcpProtocol: "v2" } };
    const rpcClient = {
        getVisualizerLocation: async () => ({ projectPath: "/project" }),
        getVisualizerRpcClient: () => ({ joinProjectPath: async () => ({ filePath: "/project/agents.bal" }) }),
        getBIDiagramRpcClient: () => ({
            getNodeTemplate: async () => ({ flowNode: { codedata, properties: { auth: { value: "" } } } }),
        }),
    };
    const existingNode = {
        codedata: { ...codedata, isNew: false },
        properties: {
            variable: { value: "mcp" }, serverUrl: { value: "mcpServerUrl" }, httpConfig: { value: HTTP_CONFIG },
        },
    };
    const root = createRoot(document.createElement("div"));
    await act(async () => {
        root.render(
            <TestRpcContext.Provider value={{ rpcClient }}>
                <AddMcpServer agentNode={{ codedata: { lineRange: { fileName: "agents.bal" } } } as any} editMode
                    existingNode={existingNode as any} />
            </TestRpcContext.Provider>
        );
    });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); });

    const [authToHttpConfig] = formProps.derivedFields;
    // The form reports its values, then mounts again and has none until its fields register.
    expect(authToHttpConfig.deriveFn("{token: mcpAuthToken}")).toBe(HTTP_CONFIG);
    expect(authToHttpConfig.deriveFn(undefined)).toBe(HTTP_CONFIG);
    // Clearing the field still removes it.
    expect(authToHttpConfig.deriveFn("")).not.toContain("auth");
    act(() => root.unmount());
});
