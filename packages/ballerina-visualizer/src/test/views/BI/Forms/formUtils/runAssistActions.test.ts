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

// L1: configurables a Copilot value declares are created and deleted one edit of config.bal at a time.

jest.mock("@wso2/ballerina-core", () => ({ __esModule: true }));
jest.mock("@wso2/ballerina-side-panel", () => ({ __esModule: true, configLiteral: () => false, SECRET_VALUE: "SECRET" }));
jest.mock("@wso2/ballerina-rpc-client", () => ({ __esModule: true }));
jest.mock("@wso2/bi-diagram", () => ({ __esModule: true }));
jest.mock("../../../../../utils/bi", () => ({ updateNodeProperties: jest.fn() }));
jest.mock("../../../../../components/AgentStatusOrb/promptHandoff", () => ({ createMiniChatPrompt: jest.fn() }));
jest.mock("../../../../../components/AgentStatusOrb/shared", () => ({ requestMiniChatOpen: jest.fn() }));

import type { BallerinaRpcClient } from "@wso2/ballerina-rpc-client";
import { runAssistActions } from "../../../../../views/BI/Forms/form-utils";

const node = (name?: string) => ({
    codedata: {},
    properties: { variable: { value: name }, type: {}, documentation: {}, configValue: {}, defaultValue: {} },
});

function client() {
    const declared = new Set<string>();
    let editing = 0;
    let overlapped = false;
    // Each edit takes a moment, so two at once would overlap.
    const edit = async (change: () => void) => {
        overlapped ||= editing > 0;
        editing++;
        await new Promise((resolve) => setTimeout(resolve, 5));
        change();
        editing--;
    };
    const rpc = {
        getVisualizerLocation: async () => ({ projectPath: "/project" }),
        getCommonRpcClient: () => ({ getCurrentProjectTomlValues: async () => ({ package: { org: "acme", name: "demo" } }) }),
        getBIDiagramRpcClient: () => ({
            getConfigVariableNodeTemplate: async () => ({ flowNode: node() }),
            updateConfigVariablesV2: ({ configVariable }: { configVariable: ReturnType<typeof node> }) =>
                edit(() => declared.add(configVariable.properties.variable.value)),
            getConfigVariablesV2: async () => ({ configVariables: { "acme/demo": { "": [...declared].map(node) } } }),
            deleteConfigVariableV2: ({ configVariable }: { configVariable: ReturnType<typeof node> }) =>
                edit(() => declared.delete(configVariable.properties.variable.value)),
        }),
    } as unknown as BallerinaRpcClient;
    return { rpc, declared, overlapped: () => overlapped };
}

const action = (name: string) => ({ name, type: "string" }) as never;

describe("runAssistActions", () => {
    it("deletes configurables one at a time when two undos start together, so none is left", async () => {
        const { rpc, declared, overlapped } = client();
        const removeFirst = await runAssistActions(rpc, "/project/main.bal", [action("ordersUrl")], "");
        const removeSecond = await runAssistActions(rpc, "/project/main.bal", [action("orderServiceUrl")], "");
        await Promise.all([removeFirst(), removeSecond()]);
        expect(declared.size).toBe(0);
        expect(overlapped()).toBe(false);
    });

    it("creates after a delete already asked for has finished", async () => {
        const { rpc, declared, overlapped } = client();
        const remove = await runAssistActions(rpc, "/project/main.bal", [action("apiKey")], "");
        await Promise.all([remove(), runAssistActions(rpc, "/project/main.bal", [action("apiKey2")], "")]);
        expect([...declared]).toEqual(["apiKey2"]);
        expect(overlapped()).toBe(false);
    });
});
