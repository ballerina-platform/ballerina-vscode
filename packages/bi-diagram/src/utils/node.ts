/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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

import { CSSProperties } from "react";

import {
    DIFF_ADDED_BG_COLOR,
    DIFF_ADDED_COLOR,
    DIFF_MODIFIED_BG_COLOR,
    DIFF_MODIFIED_COLOR,
    DIFF_REMOVED_BG_COLOR,
    DIFF_REMOVED_COLOR,
} from "../resources/constants";
import { Branch, FlowNode, FlowNodeDiffState } from "./types";

// Workflow statements carry the heavier border so they read as a distinct layer from the plain
// statements around them. Most of the kinds below already get a dedicated widget (activity call,
// send, wait, human task, ...) that draws that border unconditionally, so this set doesn't govern
// them — they're only listed here for documentation. The kinds that actually consult this set via
// isWorkflowNode() are the ones sharing a general-purpose widget with non-workflow nodes: the API
// call box (WORKFLOW_RUN, WORKFLOW_RUN_WITH_ID, CHILD_WORKFLOW_RUN, CHILD_WORKFLOW_CALL) and the base node fallback used
// by any kind with no dedicated widget (UPDATE_DATA, SLEEP). Don't treat this list as the
// authoritative index of which kinds get the workflow border — check the widget itself for that.
const WORKFLOW_NODE_KINDS = new Set([
    "WORKFLOW_RUN",
    "WORKFLOW_RUN_WITH_ID",
    "CHILD_WORKFLOW_RUN",
    "CHILD_WORKFLOW_CALL",
    "CHILD_WORKFLOW_SEND_DATA",
    "CHILD_WORKFLOW_WAIT",
    "ACTIVITY_CALL",
    "CONNECTION_ACTIVITY_CALL",
    "SEND_DATA",
    "WAIT_DATA",
    "UPDATE_DATA",
    "HUMAN_TASK",
    "SLEEP",
]);

// Durable-agentic-workflow register/add statements: rendered without the module prefix and
// with the registered name (metadata.description) as the node's second line.
const DURABLE_AGENT_REGISTER_NODE_KINDS = new Set([
    "DURABLE_AGENT_REGISTER_EVENT",
    "DURABLE_AGENT_REGISTER_TOOL",
    "DURABLE_AGENT_ADD_ACTIVITY",
    "DURABLE_AGENT_HUMAN_TASK",
]);

// SLEEP is the one exception with its own dedicated node kind, matched directly here; it is also
// included in WORKFLOW_MODULE_FUNCTION_TITLES below so that map remains the single source of truth
// if the language server ever starts sending it as a generic statement instead.
const WORKFLOW_UTILITY_NODE_TITLES: Record<string, string> = {
    SLEEP: "Sleep",
};

// Workflow accessor/utility statements — `workflow:currentTime()`, `workflow:sleep()`, etc. — are plain
// function calls on the workflow context, not calls into a module's public API, so they render with the
// same friendly names the side panel's "Workflow Functions" list uses instead of "workflow : <symbol>".
// The language server currently emits these as generic statement kinds (e.g. "EXPRESSION") rather than
// the dedicated WORKFLOW_* node kinds, so matching has to key off the function symbol, not the node kind.
const WORKFLOW_MODULE_FUNCTION_TITLES: Record<string, string> = {
    currentTime: "Current Time",
    isReplaying: "Is Replaying",
    getWorkflowId: "Workflow ID",
    getWorkflowType: "Workflow Type",
    lastHumanTaskCompletion: "Last Completion",
    lastReviewDecision: "Last Decision",
    sleep: "Sleep"
};

// Workflow and durable-agent statements are actions on the context or the agent — `ctx->callActivity`,
// `ctx->runChildWorkflow`, `agent.sendData` — not calls into a module's API. Titling them
// "workflow : <label>" misreads what they are, so they keep their plain action label.
const WORKFLOW_ACTION_NODE_KINDS = new Set([
    "ACTIVITY_CALL",
    "CONNECTION_ACTIVITY_CALL",
    "HUMAN_TASK",
    "SEND_DATA",
    "WAIT_DATA",
    "UPDATE_DATA",
    "WORKFLOW_RUN",
    "WORKFLOW_RUN_WITH_ID",
    "CHILD_WORKFLOW_RUN",
    "CHILD_WORKFLOW_CALL",
    "CHILD_WORKFLOW_WAIT",
    "CHILD_WORKFLOW_SEND_DATA",
    "DURABLE_AGENT_RUN",
    "DURABLE_AGENT_START",
    "DURABLE_AGENT_RUN_WITH_ID",
    "DURABLE_AGENT_UPDATE",
    "DURABLE_AGENT_RESULT",
    "DURABLE_AGENT_DATA_RESULT",
]);

export function isWorkflowActionNode(nodeOrKind?: FlowNode | string) {
    if (!nodeOrKind) {
        return false;
    }

    const nodeKind = typeof nodeOrKind === "string" ? nodeOrKind : nodeOrKind.codedata?.node;
    return typeof nodeKind === "string" && WORKFLOW_ACTION_NODE_KINDS.has(nodeKind);
}

export function isDurableAgentRegisterNode(nodeOrKind?: FlowNode | string) {
    if (!nodeOrKind) {
        return false;
    }

    const nodeKind = typeof nodeOrKind === "string" ? nodeOrKind : nodeOrKind.codedata?.node;
    return typeof nodeKind === "string" && DURABLE_AGENT_REGISTER_NODE_KINDS.has(nodeKind);
}

/**
 * Whether a durable agent call suspends the caller until the agent answers.
 *
 * The waiting and non-waiting reads share a node kind — `waitForDataResult`/`getDataResult` and
 * `waitForResult`/`getResult` — so the flag the language server attaches is what decides between
 * the wait shape and a plain node.
 */
/**
 * Whether a node is a workflow receiving one of its declared data events, as opposed to merely
 * waiting on something. Receiving is the same act in a workflow and in an agent, so both show the
 * agent box's receive-event icon.
 */
export function isReceiveEventNode(node?: FlowNode) {
    return node?.codedata?.node === "WAIT_DATA";
}

/**
 * Whether a node is a human task. A human task suspends the workflow on someone outside it acting,
 * so it is drawn as a wait: the person on the left, an arrow into the body.
 */
export function isHumanTaskNode(node?: FlowNode) {
    return node?.codedata?.node === "HUMAN_TASK";
}

/**
 * The roles permitted to complete a human task, when the statement names them literally.
 *
 * The property holds a Ballerina expression (`string|string[]`), so it is only a set of role names
 * we can put on the canvas when every element is a string literal — an identifier or a call is
 * resolved at run time and would read as a role that does not exist.
 */
export function getHumanTaskUserRoles(node?: FlowNode): string[] {
    const value = (node?.properties as any)?.userRoles?.value;
    if (typeof value !== "string") {
        return [];
    }

    const expression = value.trim();
    const isListLiteral = expression.startsWith("[") && expression.endsWith("]");
    const elements = splitListElements(isListLiteral ? expression.slice(1, -1) : expression);

    if (elements.length === 0 || !elements.every((element) => /^(".*"|'.*')$/.test(element))) {
        return [];
    }

    return elements.map((element) => normalizeNodePropertyValue(element)).filter(Boolean);
}

/**
 * The elements of a list literal's body, split on the commas that separate them rather than on every
 * comma: a comma inside a role name (`"finance,approver"`) belongs to the name, and splitting there
 * would leave two halves that are not literals — so the roles would silently not render at all.
 */
function splitListElements(body: string): string[] {
    const elements: string[] = [];
    let current = "";
    let quote: string | undefined;
    let escaped = false;

    for (const char of body) {
        if (escaped) {
            current += char;
            escaped = false;
            continue;
        }
        if (quote && char === "\\") {
            current += char;
            escaped = true;
            continue;
        }
        if (quote) {
            current += char;
            if (char === quote) {
                quote = undefined;
            }
            continue;
        }
        if (char === '"' || char === "'") {
            quote = char;
            current += char;
            continue;
        }
        if (char === ",") {
            elements.push(current);
            current = "";
            continue;
        }
        current += char;
    }
    elements.push(current);

    return elements.map((element) => element.trim()).filter(Boolean);
}

export function isWaitingAgentCall(node?: FlowNode) {
    return (node?.metadata?.data as { waits?: boolean } | undefined)?.waits === true;
}

/**
 * Whether a data-event wait or human task has a configured timeout deadline. The language server
 * can emit an empty `timeout = ()` call, which arrives as the literal string "()" rather than an
 * absent value, so a plain truthiness check on the property would still badge it.
 */
export function hasWaitTimeout(node?: FlowNode): boolean {
    const timeoutValue = (node?.properties as any)?.timeout?.value as string | undefined;
    return !!timeoutValue && timeoutValue.trim() !== "()";
}

/**
 * The data-event channel a durable agent send/wait concerns, used as the node's title so it reads
 * "Send to &lt;event&gt;" / "Wait for &lt;event&gt;". Absent when the channel is not statically known.
 */
export function getAgentDataEventName(node?: FlowNode) {
    return (node?.metadata?.data as { dataName?: string } | undefined)?.dataName;
}

/**
 * A property value as it should be read: a string value arrives quoted when the statement carried a
 * string literal, and the quotes are not part of what the node names.
 */
export function normalizeNodePropertyValue(value?: string): string {
    if (typeof value !== "string") {
        return "";
    }

    const trimmed = value.trim();
    // Only a matched pair is quoting. An unbalanced quote is part of the value, and stripping one end
    // of it would quietly change what the node names.
    const quote = trimmed.charAt(0);
    if (trimmed.length >= 2 && (quote === '"' || quote === "'") && trimmed.endsWith(quote)) {
        return trimmed.slice(1, -1);
    }
    return trimmed;
}

/**
 * The bare function name of a workflow a node targets. The value reaches the widget in whatever
 * shape the statement wrote it — quoted, module-qualified (`orders:orderWorkflow`), or as a call
 * (`orderWorkflow(...)`) — and only the name resolves to a location.
 */
export function getWorkflowFunctionName(value?: string): string {
    const normalizedValue = normalizeNodePropertyValue(value);
    if (!normalizedValue) {
        return "";
    }

    return normalizedValue.split(":").pop()?.split("(")[0]?.trim() ?? normalizedValue;
}

export interface DiffStatePresentation {
    symbol: "+" | "−" | "~";
    label: "Added" | "Removed" | "Modified";
    borderStyle: "solid" | "dashed" | "dotted";
    strokeDasharray?: string;
}

const DIFF_STATE_PRESENTATIONS: Record<FlowNodeDiffState, DiffStatePresentation> = {
    added: { symbol: "+", label: "Added", borderStyle: "solid" },
    removed: { symbol: "−", label: "Removed", borderStyle: "dashed", strokeDasharray: "6 4" },
    modified: { symbol: "~", label: "Modified", borderStyle: "dotted", strokeDasharray: "2 2" },
};

export function getDiffStatePresentation(state?: FlowNodeDiffState): DiffStatePresentation | undefined {
    return state ? DIFF_STATE_PRESENTATIONS[state] : undefined;
}

// Colors for a node in the unified review-diff diagram, keyed by its diff state.
// Raw strings so both `style`-prop consumers and SVG fill/stroke attributes can use them.
export function getDiffColors(node: FlowNode): { background: string; border: string } | undefined {
    switch (node?.diffState) {
        case "removed":
            return { background: DIFF_REMOVED_BG_COLOR, border: DIFF_REMOVED_COLOR };
        case "added":
            return { background: DIFF_ADDED_BG_COLOR, border: DIFF_ADDED_COLOR };
        case "modified":
            return { background: DIFF_MODIFIED_BG_COLOR, border: DIFF_MODIFIED_COLOR };
        default:
            return undefined;
    }
}

// Inline style overrides for nodes rendered inside the unified review-diff diagram.
// Applied on top of the widget's styled-component so every node kind gets the same treatment.
export function getDiffContainerStyles(node: FlowNode): CSSProperties | undefined {
    const colors = getDiffColors(node);
    const presentation = getDiffStatePresentation(node?.diffState);
    if (!colors || !presentation) {
        return undefined;
    }
    return {
        backgroundColor: colors.background,
        borderColor: colors.border,
        borderStyle: presentation.borderStyle,
        outline: "1px solid var(--vscode-contrastBorder, transparent)",
        outlineOffset: "2px",
    };
}

export function getDiffStrokeDasharray(node: FlowNode): string | undefined {
    return getDiffStatePresentation(node?.diffState)?.strokeDasharray;
}

export function getDiffTitleStyles(node: FlowNode): CSSProperties | undefined {
    if (!node?.diffState) {
        return undefined;
    }
    return node.diffState === "removed" ? { textDecoration: "line-through" } : undefined;
}

export function getNodeIdFromModel(node: FlowNode, prefix?: string) {
    if (!node) {
        return null;
    }
    if (prefix) {
        return `${prefix}-${node.id}`;
    }
    return node.id;
}

export function getBranchLabel(branch: Branch): string {
    return branch.properties?.condition?.value?.toString().trim() || branch.label;
}

export function getCustomNodeId(nodeId: string, label: string, branchIndex?: number, suffix?: string) {
    return `${nodeId}-${label}${branchIndex ? `-${branchIndex}` : ""}${suffix ? `-${suffix}` : ""}`;
}

export function reverseCustomNodeId(customNodeId: string) {
    const parts = customNodeId.split("-");
    const nodeId = parts[0];
    const label = parts[1];
    const branchIndex = parts.length > 3 ? parseInt(parts[3]) : undefined;
    const suffix = parts.length > 4 ? parts.slice(4).join("-") : undefined;
    return { nodeId, label, branchIndex, suffix };
}

export function getBranchInLinkId(nodeId: string, branchLabel: string, branchIndex: number) {
    return `${nodeId}-${branchLabel}-branch-${branchIndex}-in-link`;
}

const nodeContainsNonEmptyDiagnostics = (node: FlowNode) => {
    if (!node?.properties) {
        return false;
    }
    return Object.keys(node.properties).some((key) => {
        const property = node.properties[key];
        if (property?.types?.length === 1 && property.types[0].fieldType === "REPEATABLE_LIST") {
            const diagnostics = property.value?.map((item: any) => item?.diagnostics?.diagnostics).flat().filter(dg => dg?.severity === "ERROR");
            return diagnostics?.length > 0;
        }
        return (property?.diagnostics?.diagnostics?.length > 0);
    });
}

export function nodeHasError(node: FlowNode) {
    if (!node) {
        return false;
    }

    // Check node
    if (node.diagnostics && node.diagnostics.hasDiagnostics) {
        if (node.diagnostics.diagnostics) {
            return node.diagnostics.diagnostics?.some((diagnostic) => diagnostic.severity === "ERROR");
        }
        else if (nodeContainsNonEmptyDiagnostics(node)) {
            return true;
        }
    }

    // Check branch properties
    if (node.branches) {
        return node.branches.some((branch) => {
            if (!branch.properties) {
                return false;
            }
            return Object.values(branch.properties).some((property) =>
                property?.diagnostics?.diagnostics?.some((diagnostic) => diagnostic.severity === "ERROR")
            );
        });
    }

    // Check properties
    if (node.properties) {
        const hasPropertyError = Object.values(node.properties).some((property) =>
            property?.diagnostics?.diagnostics?.some((diagnostic) => diagnostic.severity === "ERROR")
        );
        if (hasPropertyError) {
            return true;
        }
    }

    return false;
}

export function isWorkflowNode(nodeOrKind?: FlowNode | string) {
    if (!nodeOrKind) {
        return false;
    }

    const nodeKind = typeof nodeOrKind === "string" ? nodeOrKind : nodeOrKind.codedata?.node;
    return typeof nodeKind === "string" && WORKFLOW_NODE_KINDS.has(nodeKind);
}

function a2aHandlerOperation(method: string): string {
    return method
        .replace(/^handle/, "")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .toLowerCase();
}

export function getNodeTitle(node: FlowNode) {
    const getPropertyString = (key: string): string | undefined => {
        const value = (node.properties as any)?.[key]?.value;
        return typeof value === "string" ? value.trim() : undefined;
    };
    const getFunctionName = (value?: string): string | undefined => {
        if (!value) {
            return undefined;
        }

        return value
            .trim()
            .replace(/^["']|["']$/g, "")
            .split(":")
            .pop()
            ?.split("(")[0]
            ?.trim();
    };

    if (node.codedata?.node === "A2A_TASK_UPDATE") {
        // The object the call is made on comes first, as in the agent box: "updater : working".
        const method = node.metadata?.label ?? "update";
        const receiver = getPropertyString("connection");
        return receiver ? `${receiver} : ${method}` : method;
    }

    if (node.codedata?.node === "A2A_HANDLER_CALL") {
        const method = node.metadata?.label ?? "";
        return method ? `Handler: ${a2aHandlerOperation(method)}` : "Handler";
    }

    if (node.codedata?.node === "A2A_TASK_STORE") {
        const method = node.metadata?.label ?? "task store";
        // A label that already has its object in front of it, as the default handler's read-only steps do, is kept.
        if (method.includes(":")) {
            return method;
        }
        // The store the call is made on, as written in the source (tripPlannerA2aTaskStore : get).
        return `${getPropertyString("connection") || "taskStore"} : ${method}`;
    }

    if (node.codedata?.node === "WAIT") {
        const directExpression = getPropertyString("expression");
        if (directExpression) {
            return `wait : ${directExpression}`;
        }

        const futuresValue = (node.properties as any)?.["futures"]?.value;
        if (futuresValue && typeof futuresValue === "object") {
            for (const future of Object.values(futuresValue as Record<string, any>)) {
                const expression = future?.value?.expression?.value;
                if (typeof expression === "string" && expression.trim()) {
                    return `wait : ${expression.trim()}`;
                }
            }
        }
        return "wait";
    }

    if (node.codedata?.node === "ACTIVITY_CALL" || node.codedata?.node === "CONNECTION_ACTIVITY_CALL") {
        // Builtin activities (ballerina/workflow.activity) carry a friendly label ("Call REST API");
        // older language servers set the generic "callActivity" method name — fall through for those.
        const label = node.metadata?.label;
        if (
            node.codedata?.org === "ballerina" &&
            node.codedata?.module === "workflow.activity" &&
            label &&
            label !== "callActivity"
        ) {
            return label;
        }
        const activityFunction =
            getFunctionName(getPropertyString("activityFunction")) ||
            getFunctionName(typeof node.codedata?.symbol === "string" ? node.codedata.symbol : undefined);
        if (activityFunction) {
            return activityFunction;
        }
    }

    if (node.codedata?.node === "WORKFLOW_RUN") {
        const processFunction = getFunctionName(getPropertyString("processFunction"));
        if (processFunction) {
            return `Run ${processFunction}`;
        }
    }

    // Durable-agentic-workflow register statements keep their plain label ("Register Event", ...)
    // without the module prefix; the registered name renders as the node's second line instead.
    if (isDurableAgentRegisterNode(node)) {
        return node.metadata?.label ?? node.codedata.node;
    }

    if (node.codedata?.node && WORKFLOW_UTILITY_NODE_TITLES[node.codedata.node]) {
        return WORKFLOW_UTILITY_NODE_TITLES[node.codedata.node];
    }

    if (node.codedata?.org === "ballerina" && node.codedata?.module === "workflow") {
        const symbol = typeof node.codedata?.symbol === "string" ? node.codedata.symbol : node.metadata?.label;
        const friendlyTitle = symbol && WORKFLOW_MODULE_FUNCTION_TITLES[symbol];
        if (friendlyTitle) {
            return friendlyTitle;
        }
    }

    const label = node.metadata.label.includes(".") ? node.metadata.label.split(".").pop() : node.metadata.label;

    // An action keeps its own name: the module prefix would describe where the API lives, which is
    // not what these statements are.
    if (isWorkflowActionNode(node)) {
        return label;
    }

    // AI component calls name the component kind rather than the provider package (`azure : retrieve`).
    const componentKind = node.codedata?.node === "KNOWLEDGE_BASE_CALL" ? "Knowledge Base"
        : (node.metadata?.data as { connectorType?: string } | undefined)?.connectorType === "dataLoader"
            && node.codedata?.node === "METHOD_CALL" ? "Data Loader"
        : undefined;
    if (componentKind) {
        return `${componentKind} : ${label}`;
    }

    if (node.codedata?.org === "ballerina" || node.codedata?.org === "ballerinax") {
        const module = node.codedata.module?.includes(".")
            ? node.codedata.module.split(".").pop()
            : node.codedata.module;
        return `${module} : ${label}`;
    }
    return label;
}

// getFlowModel always requests forceAssign, so properties.variable can carry a suggested name that
// doesn't match the source — for an uncaptured call, a discard (`_ = ...`), or a plain reassignment
// to an existing variable (`draft = ...`, no type). The statement's own source is the ground truth
// for what it assigns to, so an uncaptured call renders no name rather than a suggested one.
export function getResultVariableName(node: FlowNode): string | undefined {
    const source = node.codedata?.sourceCode?.trim();
    const lhs = source?.match(/^([^=]*)=[^=]/)?.[1]?.trim();
    if (!lhs || lhs === "_" || lhs.includes("(")) {
        return undefined;
    }
    return lhs.split(/\s+/).pop();
}

export function getRawTemplate(text: string) {
    const rawTemplateRegex = /^`.+$`/
    const isRawTemplate = text.match(rawTemplateRegex)?.[0];
    if (!isRawTemplate) {
        return `\`${text}\``;
    }

    return text;
}
