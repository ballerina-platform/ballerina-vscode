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

// A link's + button inserts the new node at the link's target position, under its top node.
// NodeLinkWidget.handleAddNode does nothing when either is missing, so a + drawn on such a
// link is dead. The rule is checked over every flow model the package's stories and fixtures
// hold, run through the same visitor chain Diagram.tsx drives. The line leaving a fork had
// no target, so nothing could be added after a fork (wso2/product-integrator#568).

import { traverseFlow } from "@wso2/ballerina-core";
import { InitVisitor } from "../visitors/InitVisitor";
import { SizingVisitor } from "../visitors/SizingVisitor";
import { PositionVisitor } from "../visitors/PositionVisitor";
import { NodeFactoryVisitor } from "../visitors/NodeFactoryVisitor";
import { LinkTargetVisitor } from "../visitors/LinkTargetVisitor";
import { NodeLinkModel } from "../components/NodeLink";
import { Flow } from "../utils/types";
import { getCustomNodeId } from "../utils/node";
import { END_CONTAINER } from "../resources/constants";
import model1 from "../stories/1-start.json";
import model2 from "../stories/2-error-handle.json";
import model3 from "../stories/3-suggestions.json";
import model4 from "../stories/4-with-diagnostics.json";
import model5 from "../stories/5-complex-1.json";
import model6 from "../stories/6-ai-agent.json";
import model7 from "../stories/7-all-nodes.json";
import realData from "./fixtures/realdata/flowModel.json";
import forkThenWait from "./fixtures/link-targets/fork-then-wait.json";
import issue568 from "./fixtures/link-targets/issue-568.json";

const MODELS: Record<string, unknown> = {
    "1-start": model1,
    "2-error-handle": model2,
    "3-suggestions": model3,
    "4-with-diagnostics": model4,
    "5-complex-1": model5,
    "6-ai-agent": model6,
    "7-all-nodes": model7,
    realdata: realData,
    "fork-then-wait": forkThenWait.flowModel,
    "issue-568": issue568.flowModel,
};

/** The links Diagram.tsx would draw for the model, after LinkTargetVisitor has run. */
function diagramLinks(model: unknown): NodeLinkModel[] {
    const original = JSON.parse(JSON.stringify(model)) as Flow;
    const flow = JSON.parse(JSON.stringify(model)) as Flow;
    traverseFlow(flow, new InitVisitor(flow));
    traverseFlow(flow, new SizingVisitor());
    traverseFlow(flow, new PositionVisitor());
    const factory = new NodeFactoryVisitor();
    traverseFlow(flow, factory);
    traverseFlow(flow, new LinkTargetVisitor(original, factory.getNodes()));
    return factory.getLinks();
}

/** A + is drawn on the link, as NodeLinkWidget decides it. */
const hasAddButton = (link: NodeLinkModel) => link.showAddButton && !link.disabled;

describe("link add-button targets", () => {
    it.each(Object.keys(MODELS))("INVARIANT: every link with a + knows where to insert (%s)", (name) => {
        const dead = diagramLinks(MODELS[name])
            .filter(hasAddButton)
            .filter((link) => !link.getTopNode() || !link.getTarget())
            .map((link) => `${link.getSourcePort()?.getNode()?.getID()} -> ${link.getTargetPort()?.getNode()?.getID()}`);
        expect(dead).toEqual([]);
    });

    it("draws a + on the line leaving a fork, also when the fork is the last statement", () => {
        for (const model of [forkThenWait.flowModel, issue568.flowModel]) {
            const forkId = (model as unknown as Flow).nodes.find((node) => node.codedata.node === "FORK")!.id;
            const leaving = diagramLinks(model).filter(
                (link) => link.getSourcePort()?.getNode()?.getID() === getCustomNodeId(forkId, END_CONTAINER)
            );
            expect(leaving).toHaveLength(1);
            expect(hasAddButton(leaving[0])).toBe(true);
        }
    });
});
