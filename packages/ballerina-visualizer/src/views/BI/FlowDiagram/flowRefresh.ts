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

import type { FlowNode } from "@wso2/ballerina-core";

/**
 * Whether saving or deleting this node writes a durable agent's capability: a raw text edit on the agent declaration
 * that no artifact event follows, so the canvas has to keep refreshing until the recompile lands. Matches the
 * extension's own check in getSourceCode.
 */
export function isDurableAgentNode(node: FlowNode | undefined): boolean {
    const nodeKind = node?.codedata?.node;
    return typeof nodeKind === "string" && nodeKind.startsWith("DURABLE_AGENT");
}
