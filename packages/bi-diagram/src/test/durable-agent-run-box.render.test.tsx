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

// A caller's flow draws `agent.run(...)` and `agent.runWithId(...)` with the same agent box. The box
// stands for the agent, so it must look the same for both: only the title names the method. The
// language server gives both calls the agent's details (role, instructions, model, capabilities), so the
// full box shows them for either.

import React from "react";
import { render, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Diagram } from "../components/Diagram";
import { Flow, NodeKind } from "../utils/types";

import startModel from "../stories/1-start.json";

const mockProps = {
    onAddNode: jest.fn(),
    onAddNodePrompt: jest.fn(),
    onDeleteNode: jest.fn(),
    onAddComment: jest.fn(),
    onNodeSelect: jest.fn(),
    onNodeSave: jest.fn(),
    addBreakpoint: jest.fn(),
    removeBreakpoint: jest.fn(),
    onConnectionSelect: jest.fn(),
    goToSource: jest.fn(),
    openView: jest.fn(),
};

// The symbols the language server gives each kind: a run box carries its internal `buildAndRunAgent`,
// which the title must not show.
const RUN_KINDS: { kind: NodeKind; symbol: string; method: string }[] = [
    { kind: "DURABLE_AGENT_RUN", symbol: "buildAndRunAgent", method: "run" },
    { kind: "DURABLE_AGENT_RUN_WITH_ID", symbol: "runWithId", method: "runWithId" },
];

// The agent details the language server attaches to a read-back run or runWithId call.
const AGENT_DETAILS = {
    agentBox: true,
    agentName: "reviewAgent",
    agent: { role: "Reviewer", instructions: "Review the input." },
    model: { name: "reviewModel", type: "Wso2ModelProvider", path: "" },
    activities: [] as unknown[],
    humanTasks: [] as unknown[],
    tools: [] as unknown[],
    events: [] as unknown[],
    peers: [] as unknown[],
};

function flowWithRunCall(kind: NodeKind, symbol: string): Flow {
    const start = startModel.nodes[0];
    const call = {
        id: "agent-call",
        metadata: { label: "Run Durable Agent", data: AGENT_DETAILS },
        codedata: {
            node: kind,
            symbol,
            object: "DurableAgent",
            parentSymbol: "reviewAgent",
            lineRange: {
                fileName: "functions.bal",
                startLine: { line: 2, offset: 4 },
                endLine: { line: 2, offset: 60 },
            },
            sourceCode: `string instanceId = check reviewAgent.${symbol === "runWithId" ? "runWithId" : "run"}("Review this");`,
        },
        properties: {},
        returning: false,
        flags: 0,
    };
    return { ...startModel, nodes: [start, call] } as unknown as Flow;
}

async function renderBox(kind: NodeKind, symbol: string, durableAgentReference = true) {
    const dom = render(
        <Diagram
            model={flowWithRunCall(kind, symbol)}
            {...mockProps}
            agentNode={{ durableAgentReference, onGoToAgent: jest.fn() }}
        />
    );
    const box = await waitFor(() => dom.getByTestId("durable-agent-run-node"), { timeout: 10000 });
    // The icon's colour is set on its wrapper, which carries it as an attribute; take the wrapper with
    // the glyphs inside it.
    const result = { text: box.textContent ?? "", icon: box.querySelector("[color]")?.outerHTML };
    dom.unmount();
    return result;
}

describe("durable agent run box in a caller's flow", () => {
    it("draws run and runWithId with the same icon, titled with the method each calls", async () => {
        const boxes: (string | undefined)[] = [];
        for (const { kind, symbol, method } of RUN_KINDS) {
            const box = await renderBox(kind, symbol);
            expect(box.text).toContain(`durable agent : ${method}`);
            expect(box.text).not.toContain("buildAndRun");
            boxes.push(box.icon);
        }

        expect(boxes[0]).toBeTruthy();
        expect(boxes[1]).toBe(boxes[0]);
    }, 20000);

    it("shows the agent's role and instructions for run and runWithId alike", async () => {
        for (const { kind, symbol } of RUN_KINDS) {
            const box = await renderBox(kind, symbol, false);
            expect(box.text).toContain(AGENT_DETAILS.agent.role);
            expect(box.text).toContain(AGENT_DETAILS.agent.instructions);
        }
    }, 20000);
});
