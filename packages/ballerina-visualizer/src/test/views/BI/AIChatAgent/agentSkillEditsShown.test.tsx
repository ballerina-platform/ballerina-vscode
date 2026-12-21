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
import type { AgentSkillData, FlowNode } from "@wso2/ballerina-core";

jest.mock("@wso2/ballerina-core", () =>
    new Proxy(
        { EVENT_TYPE: {}, MACHINE_VIEW: {}, TRIGGER_CHARACTERS: [], __esModule: true },
        { get: (target, key) => (key in target ? target[key as keyof typeof target] : {}) }
    )
);
jest.mock("../../../../constants", () => ({ BALLERINA: "ballerina" }));
jest.mock("@wso2/ballerina-side-panel", () => ({}));
jest.mock("@wso2/bi-diagram", () => ({}));
jest.mock("../../../../utils/bi", () => ({ convertNodePropertyToFormField: jest.fn() }));
jest.mock("../../../../views/BI/FlowDiagram/utils", () => ({ findClassByName: jest.fn(), findFunctionByName: jest.fn() }));
jest.mock("../../../../views/BI/Connection/ConnectorBrowser/connectorActions", () => ({ REST_RESOURCE_PATH: "" }));

const mockRemoveSkillFromAgent = jest.fn();
jest.mock("../../../../views/BI/AIChatAgent/agentSkillsActions", () => ({
    openAgentSkill: jest.fn(),
    removeSkillFromAgent: (...args: unknown[]) => mockRemoveSkillFromAgent(...args),
}));

const showErrorMessage = jest.fn();
const rpcClient = {
    getBIDiagramRpcClient: () => ({ getProjectStructure: async (): Promise<undefined> => undefined }),
    onProjectContentUpdated: () => (): undefined => undefined,
    getCommonRpcClient: () => ({ showErrorMessage }),
    getVisualizerRpcClient: () => ({}),
};
jest.mock("@wso2/ballerina-rpc-client", () => ({ useRpcContext: () => ({ rpcClient }) }));

import { AgentEditorController, useAgentEditorController } from "../../../../views/BI/AIChatAgent/useAgentEditorController";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LEAVE: AgentSkillData = { kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/leave" };
const hrAgent = { id: "hrAgent", codedata: { node: "AGENT" }, properties: { variable: { value: "hrAgent" } } } as unknown as FlowNode;

// A promise the test settles, standing in for the flow model fetch, which takes seconds against the real LS.
const deferred = () => {
    let resolve: () => void = () => undefined;
    let reject: (error: Error) => void = () => undefined;
    const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
};

function mountController(onRefresh: () => Promise<void>): { current: AgentEditorController } {
    const host = { projectPath: "/p", onModelSelect: jest.fn(), onRefresh };
    const controller = {} as { current: AgentEditorController };
    function Probe(): null {
        controller.current = useAgentEditorController(host);
        return null;
    }
    act(() => createRoot(document.createElement("div")).render(<Probe />));
    return controller;
}

const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

beforeEach(() => {
    mockRemoveSkillFromAgent.mockReset();
    showErrorMessage.mockReset();
});

describe("skill edits while the flow model is fetched again", () => {
    it("draws added skills on their agent at once, until the refresh ends", async () => {
        const refresh = deferred();
        const controller = mountController(() => refresh.promise);
        act(() => controller.current.diagramCallbacks.onAddSkill(hrAgent));

        act(() => controller.current.closeAddingSkills(undefined, [LEAVE]));
        expect(controller.current.addingSkills).toEqual([{ agentName: "hrAgent", skill: LEAVE }]);
        expect(controller.current.view).toBe("NONE");

        await act(async () => refresh.resolve());
        await flush();
        expect(controller.current.addingSkills).toEqual([]);
    });

    it("draws skills saved while others failed, and keeps the Import panel open on the error", async () => {
        const refresh = deferred();
        const controller = mountController(() => refresh.promise);
        act(() => controller.current.diagramCallbacks.onAddSkill(hrAgent));

        act(() => controller.current.closeAddingSkills(undefined, [LEAVE], true));
        expect(controller.current.addingSkills).toEqual([{ agentName: "hrAgent", skill: LEAVE }]);
        expect(controller.current.view).toBe("ADD_SKILL");

        await act(async () => refresh.resolve());
        await flush();
        expect(controller.current.addingSkills).toEqual([]);
        expect(controller.current.view).toBe("ADD_SKILL");
    });

    it("hides a removed skill at once, until the refresh ends", async () => {
        const refresh = deferred();
        const removal = deferred();
        mockRemoveSkillFromAgent.mockReturnValue(removal.promise);
        const controller = mountController(() => refresh.promise);

        act(() => controller.current.diagramCallbacks.onRemoveSkill(LEAVE, hrAgent));
        expect(controller.current.removingSkills).toEqual([{ agentName: "hrAgent", skill: LEAVE }]);

        await act(async () => removal.resolve());
        await flush();
        expect(controller.current.removingSkills).toHaveLength(1);
        await act(async () => refresh.resolve());
        await flush();
        expect(controller.current.removingSkills).toEqual([]);
    });

    it("shows a skill again when its removal fails", async () => {
        mockRemoveSkillFromAgent.mockRejectedValue(new Error("This agent has no skills to remove"));
        const controller = mountController(async () => undefined);

        act(() => controller.current.diagramCallbacks.onRemoveSkill(LEAVE, hrAgent));
        await flush();
        expect(controller.current.removingSkills).toEqual([]);
        expect(showErrorMessage).toHaveBeenCalledWith({ message: expect.stringContaining("no skills to remove") });
    });
});
