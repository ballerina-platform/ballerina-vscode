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

// The compiler's wording for a `check` or `fail` whose error the enclosing function, worker or anonymous function
// cannot return. The node's diagnostics carry no compiler code, only the message, so this is matched on the wording;
// should it change, such a node falls back to blocking Save, as before.
const NO_ERROR_RETURN = /no matching error return type\(s\) in the enclosing invokable/;

/**
 * Whether a node-level error is one the form cannot fix: it is about the function the node sits in, not about the
 * node. Other node-level errors, such as one spanning a whole list or record argument, are fixed in the form.
 */
export function isSavableNodeError(diagnostic: DiagnosticMessage): boolean {
    return NO_ERROR_RETURN.test(diagnostic?.message ?? "");
}

export interface SaveVerdict {
    /** Whether the form may save the node. */
    save: boolean;
    /** The node-level errors the node is saved with, for the host to reopen it on; empty when there are none. */
    nodeErrors: DiagnosticMessage[];
}

/**
 * Whether a form saves a node the language server checked. A field error is fixed in the form, so it blocks Save,
 * and so does a node-level error the form can fix. A node-level error the form cannot fix (see isSavableNodeError)
 * blocks Save too, unless the host saves such nodes and reopens them (saveWithNodeErrors). A node flagged without
 * any message is saved: the flag alone is not an error the user can act on.
 */
export function saveVerdict(checked: FlowNode | null | undefined, hasFieldErrors: boolean,
    saveWithNodeErrors: boolean): SaveVerdict {
    if (!checked?.diagnostics?.hasDiagnostics) {
        return { save: true, nodeErrors: [] };
    }
    const nodeErrors = nodeLevelErrors(checked);
    const blockingNodeError = nodeErrors.some((diagnostic) => !saveWithNodeErrors || !isSavableNodeError(diagnostic));
    if (hasFieldErrors || blockingNodeError) {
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

const startOf = (node?: FlowNode) => node?.codedata?.lineRange?.startLine;

// How far the save moved the function: the lines it added above it, such as an import. The Start node's range is
// the function body's, which no edit inside the body moves.
function functionShift(before: FlowNode[] | undefined, after: FlowNode[]): number {
    const start = (nodes: FlowNode[]) => startOf(nodes.find((node) => node.codedata?.node === "EVENT_START"));
    const was = before ? start(before) : undefined;
    const is = start(after);
    return was && is ? is.line - was.line : 0;
}

// Narrows the candidates to those that match, unless none does.
function preferring(candidates: FlowNode[], matches: (node: FlowNode) => boolean): FlowNode[] {
    const matched = candidates.filter(matches);
    return matched.length > 0 ? matched : candidates;
}

/**
 * The submitted node as saved, among the flow's nodes of its kind, preferring those that make the same call and
 * declare the same variable. A save that adds an import moves the whole function down, so positions are compared
 * after that shift, measured against the flow before the save (before). An edited node is the one at its own
 * start line; a new node is the nearest at or after the line it was inserted at that was not already there, above
 * the insertion point, before the save. Without the flow before the save, positions are compared unshifted.
 */
export function findSavedNode(nodes: FlowNode[], submitted: FlowNode, before?: FlowNode[]): FlowNode | undefined {
    const kind = submitted.codedata?.node;
    const shift = functionShift(before, nodes);
    const submittedStart = startOf(submitted);
    const start = submittedStart && { line: submittedStart.line + shift, offset: submittedStart.offset };
    const at = (node: FlowNode, line: number, offset: number) =>
        startOf(node)?.line === line && startOf(node)?.offset === offset;

    let candidates = flattenNodes(nodes).filter((node) => node.codedata?.node === kind);
    const { org, module, symbol } = submitted.codedata ?? {};
    if (symbol) {
        candidates = preferring(candidates, (node) =>
            node.codedata?.symbol === symbol && node.codedata?.module === module && node.codedata?.org === org);
    }
    const name = submitted.properties?.variable?.value;
    if (typeof name === "string" && name.trim()) {
        candidates = preferring(candidates, (node) => node.properties?.variable?.value === name);
    }

    if (!submitted.codedata?.isNew && start) {
        const atStart = candidates.find((node) => at(node, start.line, start.offset));
        if (atStart) {
            return atStart;
        }
    }
    if (submitted.codedata?.isNew && submittedStart && before) {
        // Nodes of the kind at or above the insertion point were there before the save; the new node is below it.
        const earlier = flattenNodes(before).filter((node) =>
            node.codedata?.node === kind && (startOf(node)?.line ?? Infinity) <= submittedStart.line);
        candidates = preferring(candidates, (node) =>
            !earlier.some((old) => at(node, startOf(old).line + shift, startOf(old).offset)));
    }
    return candidates
        .filter((node) => !start || (startOf(node)?.line ?? -1) >= start.line)
        .sort((a, b) => startOf(a).line - startOf(b).line)[0];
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
