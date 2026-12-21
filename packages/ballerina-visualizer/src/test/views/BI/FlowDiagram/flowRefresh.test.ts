/**
 * Copyright (c) 2026, WSO2 LLC. (http://www.wso2.org)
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

import type { FlowNode, NodeKind } from "@wso2/ballerina-core";
import { isDurableAgentNode } from "../../../../views/BI/FlowDiagram/flowRefresh";

describe("isDurableAgentNode", () => {
    const node = (kind: NodeKind) => ({ codedata: { node: kind } }) as FlowNode;

    // A durable-agent capability write gets no artifact event, so only these keep refreshing after the save; every
    // other node refreshes the diagram once, or the Flow|Sequence switch flickers on each extra reload.
    it.each<NodeKind>([
        "DURABLE_AGENT",
        "DURABLE_AGENT_ADD_ACTIVITY",
        "DURABLE_AGENT_HUMAN_TASK",
        "DURABLE_AGENT_PEER",
        "DURABLE_AGENT_REGISTER_EVENT",
        "DURABLE_AGENT_REGISTER_TOOL",
        "DURABLE_AGENT_RUN",
        "DURABLE_AGENT_UPDATE",
        "DURABLE_AGENT_START",
    ])("is true for %s", (kind) => {
        expect(isDurableAgentNode(node(kind))).toBe(true);
    });

    it.each<NodeKind>(["VARIABLE", "RETURN", "IF", "REMOTE_ACTION_CALL", "AGENT_CALL", "ACTIVITY_CALL"])(
        "is false for %s",
        (kind) => {
            expect(isDurableAgentNode(node(kind))).toBe(false);
        }
    );

    it("is false without a node", () => {
        expect(isDurableAgentNode(undefined)).toBe(false);
    });
});
