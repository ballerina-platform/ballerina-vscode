/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License.
 * You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { createContext, useContext, useEffect, useState } from "react";
import { FlowNode, NodeMetadata } from "@wso2/ballerina-core";
import { BallerinaRpcClient, useRpcContext } from "@wso2/ballerina-rpc-client";
import { HandedOffContext } from "@wso2/ballerina-side-panel";
import { capabilityValueText } from "../FlowDiagram/capabilityFieldValues";
import type { AgentEditorView } from "./useAgentEditorController";
import { findDurableAgent, findFlowNodeByModuleVarName } from "./utils";

/** Which part of the agent the open form sets; NESTED is a form opened from one of them. */
export type AgentPart = Exclude<AgentEditorView, "NONE"> | "AGENT" | "MODEL_PROVIDER" | "NEW_MODEL_PROVIDER" | "TOOL" | "NESTED" | "EVALUATION" | "TRIGGER"
    | "ACTIVITY" | "HUMAN_TASK" | "EVENT" | "PEER";

/** The agent an agent screen's forms belong to, so their Copilot fills them for that agent. */
interface AgentScope {
    agent: FlowNode;
    part: AgentPart;
    // Closes the agent panel when the main Copilot takes a request over.
    close?: () => void;
}

const TOOL = "a new tool for";
const PARTS: Record<AgentPart, string> = {
    AGENT: "",
    MODEL_PROVIDER: "the model provider of",
    NEW_MODEL_PROVIDER: "a new model provider for",
    MEMORY: "the memory of",
    MEMORY_STORE: "the memory store of",
    ADD_TOOL: TOOL,
    NEW_TOOL_CUSTOM: TOOL,
    NEW_TOOL_CONNECTION: TOOL,
    NEW_TOOL_FUNCTION: TOOL,
    NEW_TOOL_KNOWLEDGE_BASE: TOOL,
    NEW_TOOL_AGENT: "an agent tool for",
    NEW_TOOL_AGENT_FORM: "an agent tool for",
    TOOL: "a tool of",
    ADD_MCP: "a new MCP server for",
    EDIT_MCP: "an MCP server of",
    USE_AGENT: "an agent tool for",
    ADD_A2A: "a new A2A agent for",
    EDIT_A2A: "an A2A agent of",
    ADD_SKILL: "a new skill for",
    NESTED: "for",
    EVALUATION: "an evaluation of",
    TRIGGER: "a trigger for",
    ACTIVITY: "an activity of",
    HUMAN_TASK: "a human task of",
    EVENT: "a data event of",
    PEER: "a peer agent of",
};

const AgentScopeContext = createContext<AgentScope | undefined>(undefined);

export const useAgentScope = () => useContext(AgentScopeContext);

export const AgentScopeProvider = AgentScopeContext.Provider;

/** The scope for a form opened from an agent form, e.g. Create New Memory Store: same agent, no panel to close. */
export const nestedScope = (scope?: AgentScope): AgentScope | undefined => scope && { agent: scope.agent, part: "NESTED" };

export const scopeOf = (agent: FlowNode | undefined, part: AgentPart | "NONE", close?: () => void): AgentScope | undefined =>
    agent && part !== "NONE" ? { agent, part, close } : undefined;

/** The module-level agent of that name, for a form opened outside the agent's diagram, e.g. its evaluations. */
export function useModuleAgent(name: string, durable = false): FlowNode | undefined {
    const { rpcClient } = useRpcContext();
    const [agent, setAgent] = useState<FlowNode>();
    useEffect(() => {
        let active = true;
        const find = durable ? findDurableAgent : findFlowNodeByModuleVarName;
        find(name, rpcClient).then((node) => active && setAgent(node ?? undefined));
        return () => {
            active = false;
        };
    }, [rpcClient, name, durable]);
    return agent;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const clip = (value = "", max: number) => (value.length > max ? `${value.slice(0, max)}…` : value);
const infoOf = (agent: FlowNode) => (agent.metadata?.data as NodeMetadata | undefined)?.agentInfo;

/** The agent box of a durable agent's declaration canvas. */
const isDurable = (agent: FlowNode) => agent.codedata?.node === "DURABLE_AGENT_RUN";

type Capability = { name: string; values?: Record<string, string> };
const DURABLE_LISTS = [["Tools", "tools"], ["Activities", "activities"], ["Human tasks", "humanTasks"], ["Data events", "events"], ["Peer agents", "peers"]] as const;
type DurableData = { agentName?: string; agent?: { role?: string; instructions?: string }; model?: { name?: string } }
    & Partial<Record<(typeof DURABLE_LISTS)[number][1], Capability[]>>;
const durableData = (agent: FlowNode) => (agent.metadata?.data ?? {}) as DurableData;

// An agent call node names its agent in `connection`; the declaration in `variable`.
const agentName = (agent: FlowNode) => isDurable(agent)
    ? text(durableData(agent).agentName)
    : text(agent.properties?.connection?.value) || text(agent.properties?.variable?.value);

const agentLabel = (agent: FlowNode) => (isDurable(agent) ? "Durable Agent" : agent.metadata?.label ?? "AI Agent");

const agentTitle = (agent: FlowNode) => [agentLabel(agent), agentName(agent)].filter(Boolean).join(" ");

type Item = { name: string; description?: string };
interface AgentFacts {
    role?: string;
    instructions?: string;
    model?: string;
    memory?: string;
    lists: (readonly [string, Item[]])[];
}

function aiAgentFacts(agent: FlowNode): AgentFacts {
    const info = infoOf(agent);
    const memory = info?.memory?.presentation;
    const provider = info?.modelProvider?.presentation;
    return {
        role: info?.systemPrompt?.role,
        instructions: info?.systemPrompt?.instructions,
        model: provider && (provider.label ?? provider.name),
        memory: memory && [memory.type, memory.size].filter(Boolean).join(", "),
        lists: [["Tools", (info?.tools ?? []).map((tool) => ({ name: tool.label ?? tool.name, description: tool.description }))]],
    };
}

function durableFacts(agent: FlowNode): AgentFacts {
    const data = durableData(agent);
    const items = (key: (typeof DURABLE_LISTS)[number][1]): Item[] =>
        (data[key] ?? []).map((item) => ({ name: item.name, description: capabilityValueText(item.values?.description) }));
    return {
        role: data.agent?.role,
        instructions: data.agent?.instructions,
        model: data.model?.name,
        lists: DURABLE_LISTS.map(([title, key]) => [title, items(key)] as const),
    };
}

const listLines = ([title, items]: readonly [string, Item[]]) => items.length > 0
    && `${title}:\n${items.map((item) => `- ${item.name}${item.description ? `: ${clip(item.description, 150)}` : ""}`).join("\n")}`;

// The saved agent, clipped; the agent's own form leaves out the Role and Instructions it holds newer values for.
export function agentSummary(agent: FlowNode, part: AgentPart): string {
    const facts = isDurable(agent) ? durableFacts(agent) : aiAgentFacts(agent);
    const own = part === "AGENT";
    return [
        own && "This form is the agent's own: its Role and Instructions are in this form, and the user's requests define them. How the agent answers and works (its output format, tone, language, steps) is set in its Instructions: change it there. Never steer them back to what the agent did before.",
        `Name: ${agentTitle(agent)}`,
        !own && facts.role && `Role: ${clip(facts.role, 300)}`,
        !own && facts.instructions && `Instructions: ${clip(facts.instructions, 800)}`,
        facts.model && `Model provider: ${facts.model}`,
        facts.memory && `Memory: ${facts.memory}`,
        ...facts.lists.map(listLines),
    ].filter(Boolean).join("\n");
}

// The flow page holds an agent call, so its declaration is read from the module; a durable agent box spans its declaration.
async function declarationLine(agent: FlowNode, rpcClient: BallerinaRpcClient): Promise<string | undefined> {
    const declaration = agent.codedata?.node === "AGENT" || isDurable(agent) ? agent : await findFlowNodeByModuleVarName(agentName(agent), rpcClient);
    const range = declaration?.codedata?.lineRange;
    return range?.fileName ? `${agentTitle(agent)} is declared in ${range.fileName} at line ${range.startLine.line + 1}.` : undefined;
}

/** What a form's Copilot says about where its change goes, and what the main Copilot gets when it takes a request over. */
interface AssistTarget {
    subject?: string;
    agent?: string;
    handoffContext(): Promise<string[]>;
    close?: () => void;
}

export function useAssistTarget(rpcClient: BallerinaRpcClient): AssistTarget {
    const scope = useAgentScope();
    const handedOff = useContext(HandedOffContext);
    if (!scope) {
        return { handoffContext: async () => [], close: handedOff };
    }
    const sets = PARTS[scope.part];
    const subject = [sets, agentTitle(scope.agent)].filter(Boolean).join(" ");
    return {
        subject,
        agent: agentSummary(scope.agent, scope.part),
        handoffContext: async () => [`The form in the side panel ${sets ? "sets" : "edits"} ${subject}.`, await declarationLine(scope.agent, rpcClient)].filter(Boolean),
        close: scope.close ?? handedOff,
    };
}
