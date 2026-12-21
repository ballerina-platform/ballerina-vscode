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
import { act } from "react-dom/test-utils";
import { createRoot } from "react-dom/client";
import type { FlowNode } from "@wso2/ballerina-core";

// The tools-list reader is real, since the controller checks the list before an add.
jest.mock("@wso2/ballerina-core", () =>
    new Proxy(
        {
            EVENT_TYPE: {}, MACHINE_VIEW: {}, TRIGGER_CHARACTERS: [], __esModule: true,
            ...jest.requireActual("@wso2/ballerina-core/lib/utils/tool-list"),
        },
        { get: (target, key) => (key in target ? target[key as keyof typeof target] : {}) }
    )
);
jest.mock("../../../constants", () => ({ BALLERINA: "ballerina" }));
jest.mock("@wso2/ballerina-side-panel", () => ({}));
jest.mock("@wso2/bi-diagram", () => ({}));
jest.mock("../../../utils/bi", () => ({ convertNodePropertyToFormField: jest.fn() }));
jest.mock("../FlowDiagram/utils", () => ({ findClassByName: jest.fn(), findFunctionByName: jest.fn() }));
jest.mock("../Connection/ConnectorBrowser/connectorActions", () => ({ REST_RESOURCE_PATH: "" }));

let current: FlowNode;
const showErrorMessage = jest.fn();
const openView = jest.fn();
const rpcClient = {
    getBIDiagramRpcClient: () => ({
        getModuleNodes: async () => ({ flowModel: { connections: [] as FlowNode[], variables: [current] } }),
        getProjectStructure: async (): Promise<undefined> => undefined,
        getFunctionNode: async () => ({ functionDefinition: { codedata: { lineRange: { fileName: "agents.bal", startLine: { line: 9, offset: 0 }, endLine: { line: 12, offset: 1 } } } } }),
    }),
    onProjectContentUpdated: () => (): undefined => undefined,
    getCommonRpcClient: () => ({ showErrorMessage }),
    getVisualizerRpcClient: () => ({
        beginUndoGroup: async (): Promise<void> => undefined,
        endUndoGroup: async (): Promise<void> => undefined,
        joinProjectPath: async () => ({ filePath: "/p/agents.bal" }),
        openView,
    }),
};
jest.mock("@wso2/ballerina-rpc-client", () => ({ useRpcContext: () => ({ rpcClient }) }));

import { AgentEditorController, useAgentEditorController } from "./useAgentEditorController";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const agent = (tools: string): FlowNode => ({
    id: "agent",
    codedata: { node: "AGENT", lineRange: { fileName: "agents.bal", startLine: { line: 3, offset: 0 }, endLine: { line: 5, offset: 2 } } },
    properties: { variable: { value: "aiAgent" }, tools: { value: tools } },
} as unknown as FlowNode);

function mountController(): { current: AgentEditorController } {
    const host = { projectPath: "/p", onModelSelect: jest.fn(), onRefresh: jest.fn() };
    const controller = {} as { current: AgentEditorController };
    function Probe(): null {
        controller.current = useAgentEditorController(host);
        return null;
    }
    act(() => createRoot(document.createElement("div")).render(<Probe />));
    return controller;
}

it("opens a tool's page and its flow with the agent they were opened from", async () => {
    current = agent("[getTool]");
    const controller = mountController();
    const opened = agent("[getTool]");

    await act(async () => controller.current.diagramCallbacks.onSelectTool({ name: "getTool" }, opened));
    await act(async () => controller.current.diagramCallbacks.goToTool({ name: "getTool" }, opened));

    expect(openView.mock.calls.map(([event]) => event.location.agentMetadata?.agent)).toEqual([opened, opened]);
});

it("drops a queued add whose tool name an earlier queued add put on the agent", async () => {
    current = agent("[getTool]");
    const controller = mountController();

    const saved: string[] = [];
    const addTool = (label: string) => {
        act(() => controller.current.diagramCallbacks.onAddTool(agent("[getTool]")));
        act(() => controller.current.addToolInBackground({ name: "xTool" }, async () => {
            await new Promise((r) => setTimeout(r, 20));
            current = agent("[getTool, xTool]");
            saved.push(label);
            return undefined;
        }));
    };
    addTool("first");
    addTool("second");
    await act(() => new Promise((r) => setTimeout(r, 100)));

    expect(saved).toEqual(["first"]);
    expect(showErrorMessage).toHaveBeenCalledWith({ message: expect.stringContaining("already on the agent") });
    expect(controller.current.addingTools.map((tool) => tool.name)).toEqual(["xTool"]);
});

it("goes back from either Use Agent choice to the Use Agent choices", () => {
    current = agent("[]");
    const host = { projectPath: "/p", onModelSelect: jest.fn(), onRefresh: jest.fn() };
    const controller = {} as { current: AgentEditorController };
    function Probe(): null {
        controller.current = useAgentEditorController(host);
        return null;
    }
    act(() => createRoot(document.createElement("div")).render(<Probe />));

    act(() => controller.current.diagramCallbacks.onAddTool(agent("[]")));
    act(() => controller.current.openView("USE_AGENT"));
    act(() => controller.current.openView("ADD_A2A"));
    act(() => controller.current.back());
    expect(controller.current.view).toBe("USE_AGENT");

    act(() => controller.current.openView("NEW_TOOL_AGENT"));
    act(() => controller.current.back());
    expect(controller.current.view).toBe("USE_AGENT");
    act(() => controller.current.back());
    expect(controller.current.view).toBe("ADD_TOOL");
});
