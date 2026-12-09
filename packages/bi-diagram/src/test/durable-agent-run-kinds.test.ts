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

// `agent.run(...)` and `agent.runWithId(...)` start a durable agent the same way, so a caller's flow
// draws both as the same agent box: same node model, same links, same size.

import { DurableAgentRunNodeModel } from "../components/nodes/DurableAgentRunNode/DurableAgentRunNodeModel";
import { NodeFactoryVisitor } from "../visitors/NodeFactoryVisitor";
import { PositionVisitor } from "../visitors/PositionVisitor";
import { SizingVisitor } from "../visitors/SizingVisitor";
import { FlowNode, NodeKind } from "../utils/types";

const RUN_KINDS: { kind: NodeKind; symbol: string }[] = [
    { kind: "DURABLE_AGENT_RUN", symbol: "run" },
    { kind: "DURABLE_AGENT_RUN_WITH_ID", symbol: "runWithId" },
];

function makeNode(id: string, kind: NodeKind, data?: Record<string, unknown>, symbol?: string): FlowNode {
    return {
        id,
        metadata: { label: kind, description: id, ...(data ? { data } : {}) },
        codedata: { node: kind, sourceCode: id, ...(symbol ? { symbol } : {}) },
        branches: [],
        returning: false,
        viewState: { x: 0, y: 0, lw: 0, rw: 0, h: 0, clw: 0, crw: 0, ch: 0 },
    } as FlowNode;
}

// What the analysis emits for a run call written in a caller's flow.
const callBox = (id: string, kind: NodeKind, symbol: string) =>
    makeNode(id, kind, { agentBox: true, agentName: "reviewAgent" }, symbol);

const visit = (visitor: any, phase: "beginVisit" | "endVisit", kind: NodeKind, node: FlowNode) => {
    const name = kind
        .toLowerCase()
        .split("_")
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join("");
    visitor[`${phase}${name}`](node);
};

describe("durable agent run kinds in a caller's flow", () => {
    it.each(RUN_KINDS)("draws $symbol as the agent box and links what follows it", ({ kind, symbol }) => {
        const visitor = new NodeFactoryVisitor();
        visitor.beginVisitEventStart(makeNode("start", "EVENT_START"));
        visit(visitor, "beginVisit", kind, callBox("call", kind, symbol));
        visitor.beginVisitNode(makeNode("after", "EXPRESSION"));

        const box = visitor.getNodes().find((node) => node.getID() === "call");
        expect(box).toBeInstanceOf(DurableAgentRunNodeModel);
        const links = (visitor as any).links as Array<{ getSourcePort: () => { getNode: () => { getID: () => string } } }>;
        expect(links.map((link) => link.getSourcePort().getNode().getID())).toContain("call");
    });

    it("sizes and places run and runWithId boxes alike", () => {
        const layouts = RUN_KINDS.map(({ kind, symbol }) => {
            const node = callBox("call", kind, symbol);
            visit(new SizingVisitor(undefined, true), "endVisit", kind, node);
            visit(new PositionVisitor(), "beginVisit", kind, node);
            return node.viewState;
        });

        expect(layouts[0].h).toBeGreaterThan(0);
        expect(layouts[1]).toEqual(layouts[0]);
    });
});
