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

import type { DiagnosticMessage, FlowNode } from "@wso2/ballerina-core";

// A node-level error is about where a node sits rather than what was typed in it, such as a `check` whose error the
// enclosing function cannot return. A flow node form can save a node with one and the flow diagram reopens the
// saved node, so the error can be fixed with AI on real source (wso2/product-integrator#282).

/** The node's own error messages: errors with a message, not only the node's hasDiagnostics flag. */
export function nodeLevelErrors(node?: FlowNode | null): DiagnosticMessage[] {
    return (node?.diagnostics?.diagnostics ?? []).filter(
        (diagnostic) => diagnostic?.severity === "ERROR" && Boolean(diagnostic?.message?.trim())
    );
}

export function hasNodeLevelErrors(node?: FlowNode | null): boolean {
    return nodeLevelErrors(node).length > 0;
}

export interface SaveVerdict {
    /** Whether the form may save the node. */
    save: boolean;
    /** The node-level errors the node is saved with, for the host to reopen it on; empty when there are none. */
    nodeErrors: DiagnosticMessage[];
}

/**
 * Whether a form saves a node the language server checked. A field error is fixed in the form, so it blocks Save.
 * A node-level error blocks Save too, unless the host saves such nodes and reopens them (saveWithNodeErrors).
 * A node flagged without any message is saved: the flag alone is not an error the user can act on.
 */
export function saveVerdict(checked: FlowNode | null | undefined, hasFieldErrors: boolean,
    saveWithNodeErrors: boolean): SaveVerdict {
    if (!checked?.diagnostics?.hasDiagnostics) {
        return { save: true, nodeErrors: [] };
    }
    const nodeErrors = nodeLevelErrors(checked);
    if (hasFieldErrors || (nodeErrors.length > 0 && !saveWithNodeErrors)) {
        return { save: false, nodeErrors: [] };
    }
    return { save: true, nodeErrors };
}

function flattenNodes(nodes: FlowNode[]): FlowNode[] {
    return nodes.flatMap((node) => [
        node,
        ...flattenNodes((node.branches ?? []).flatMap((branch) => branch.children ?? [])),
    ]);
}

/**
 * The submitted node as saved, among the flow's nodes of its kind. A node that declares a variable is matched by
 * that name first, since a save that adds an import moves every node below it and the start line alone can then
 * name another node. Among the matches, an edited node is the one at its own start line, and otherwise (a new
 * node, or one the save moved) the nearest at or after the line it was submitted at.
 */
export function findSavedNode(nodes: FlowNode[], submitted: FlowNode): FlowNode | undefined {
    const startLine = submitted.codedata?.lineRange?.startLine;
    const sameKind = flattenNodes(nodes).filter((node) => node.codedata?.node === submitted.codedata?.node);
    const name = submitted.properties?.variable?.value;
    const named = typeof name === "string" && name.trim()
        ? sameKind.filter((node) => node.properties?.variable?.value === name)
        : [];
    const candidates = named.length > 0 ? named : sameKind;
    if (!submitted.codedata?.isNew && startLine) {
        const atStart = candidates.find((node) =>
            node.codedata?.lineRange?.startLine?.line === startLine.line &&
            node.codedata?.lineRange?.startLine?.offset === startLine.offset);
        if (atStart) {
            return atStart;
        }
    }
    return candidates
        .filter((node) => !startLine || (node.codedata?.lineRange?.startLine?.line ?? -1) >= startLine.line)
        .sort((a, b) => a.codedata.lineRange.startLine.line - b.codedata.lineRange.startLine.line)[0];
}

/** Whether a form template fetched for one node also fits another: same kind, from the same function. */
export function isTemplateFor(template: FlowNode | undefined, node: FlowNode): boolean {
    return !!template &&
        template.codedata?.node === node.codedata?.node &&
        template.codedata?.org === node.codedata?.org &&
        template.codedata?.module === node.codedata?.module &&
        template.codedata?.object === node.codedata?.object &&
        template.codedata?.symbol === node.codedata?.symbol;
}
