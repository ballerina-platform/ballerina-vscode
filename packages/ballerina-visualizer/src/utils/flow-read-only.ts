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

// Pure helpers that decide whether the flow canvas is read-only, extracted from
// `views/BI/FlowDiagram` so they can be unit tested without rendering that component.
// Types are imported as types only, so this module has no runtime dependency on the
// @wso2/ballerina-core barrel.

import type { Flow, ParentMetadata } from "@wso2/ballerina-core";

/** Whether the flow is a function with a `=> expr;` body, as the start node's metadata reports. */
export function isExpressionBodiedFlow(flowModel?: Flow): boolean {
    const startNode = flowModel?.nodes.find((node) => node.codedata.node === "EVENT_START");
    return (startNode?.metadata.data as ParentMetadata | undefined)?.isExpressionBodied === true;
}

export interface FlowLocks {
    showProgressSpinner: boolean;
    showProgressIndicator: boolean;
    hasDraft: boolean;
    hasSelectedNode: boolean;
    showSidePanel: boolean;
    isExpressionBodied: boolean;
}

/** The canvas is read-only while any lock holds. */
export function isFlowReadOnly(locks: FlowLocks): boolean {
    return (
        locks.showProgressSpinner ||
        locks.showProgressIndicator ||
        locks.hasDraft ||
        locks.hasSelectedNode ||
        // Any open side panel dims and locks the canvas, exactly like the node-edit
        // flow — the agent capability panels set no selectedNodeId, so they key off
        // showSidePanel.
        locks.showSidePanel ||
        // A `=> expr;` function body has no statement block to add nodes to or edit
        locks.isExpressionBodied
    );
}
