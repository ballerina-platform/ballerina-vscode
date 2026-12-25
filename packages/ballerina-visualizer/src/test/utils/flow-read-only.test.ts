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

// L1: when the flow canvas is read-only. Rules asserted over every combination of locks
// and over flow models the language server returns: an expression-bodied function
// (`=> expr;`) is always read-only, and a block-bodied one is editable unless another
// lock holds.

import type { Flow } from "@wso2/ballerina-core";
import { FlowLocks, isExpressionBodiedFlow, isFlowReadOnly } from "../../utils/flow-read-only";
import expressionBodied from "./fixtures/flow-read-only/issue-1970.json";
import blockBodied from "./fixtures/flow-read-only/block-bodied-return.json";

const EXPRESSION_BODIED_FLOWS: Flow[] = [expressionBodied.flowModel as unknown as Flow];
const BLOCK_BODIED_FLOWS: Flow[] = [blockBodied.flowModel as unknown as Flow];

const OTHER_LOCKS: (keyof Omit<FlowLocks, "isExpressionBodied">)[] = [
    "showProgressSpinner",
    "showProgressIndicator",
    "hasDraft",
    "hasSelectedNode",
    "showSidePanel",
];

/** Every on/off combination of the locks other than the expression body. */
function otherLockCombinations(): Omit<FlowLocks, "isExpressionBodied">[] {
    return Array.from({ length: 2 ** OTHER_LOCKS.length }, (_, mask) =>
        Object.fromEntries(OTHER_LOCKS.map((lock, bit) => [lock, (mask & (1 << bit)) !== 0])) as Omit<
            FlowLocks,
            "isExpressionBodied"
        >
    );
}

describe("isExpressionBodiedFlow", () => {
    it("INVARIANT: is true for every expression-bodied flow the language server returns", () => {
        for (const flow of EXPRESSION_BODIED_FLOWS) {
            expect(isExpressionBodiedFlow(flow)).toBe(true);
        }
    });

    it("INVARIANT: is false for every block-bodied flow, and when there is no flow or start node", () => {
        for (const flow of BLOCK_BODIED_FLOWS) {
            expect(isExpressionBodiedFlow(flow)).toBe(false);
        }
        expect(isExpressionBodiedFlow(undefined)).toBe(false);
        const withoutStart = { ...EXPRESSION_BODIED_FLOWS[0], nodes: EXPRESSION_BODIED_FLOWS[0].nodes.slice(1) };
        expect(isExpressionBodiedFlow(withoutStart)).toBe(false);
    });
});

describe("isFlowReadOnly", () => {
    it("INVARIANT: an expression-bodied flow is read-only whatever the other locks are", () => {
        for (const flow of EXPRESSION_BODIED_FLOWS) {
            for (const locks of otherLockCombinations()) {
                expect(isFlowReadOnly({ ...locks, isExpressionBodied: isExpressionBodiedFlow(flow) })).toBe(true);
            }
        }
    });

    it("INVARIANT: a block-bodied flow is read-only exactly when another lock holds", () => {
        for (const flow of BLOCK_BODIED_FLOWS) {
            for (const locks of otherLockCombinations()) {
                const anyLock = OTHER_LOCKS.some((lock) => locks[lock]);
                expect(isFlowReadOnly({ ...locks, isExpressionBodied: isExpressionBodiedFlow(flow) })).toBe(anyLock);
            }
        }
    });
});
