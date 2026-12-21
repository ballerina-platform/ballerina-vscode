/* eslint-disable @typescript-eslint/no-explicit-any */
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

import { AgentSkillData, FlowNode, InputType, Metadata } from "../../interfaces/bi";
import { LineRange } from "../../interfaces/common";

export type DefaultProviderKind = "model" | "embedding";

export interface ToolParameterFormValues {
    variable: string;
    type: string;
    parameterDescription: string;
}

export interface ToolParameterItem {
    id: number;
    icon: string;
    key: string;
    value: string;
    identifierEditable: boolean;
    identifierRange?: {
        fileName: string;
        startLine: {
            line: number;
            offset: number;
        };
        endLine: {
            line: number;
            offset: number;
        };
    };
    formValues: ToolParameterFormValues;
}

export interface McpToolUpdateRequest {
    agentFlowNode: FlowNode;
    selectedTools: string[];
    updatedNode?: FlowNode;
    toolScopes?: Record<string, string[]>;
}

export interface ToolParameters {
    metadata: Metadata;
    types: InputType[];
    value: ToolParametersValue;
    optional: boolean;
    editable: boolean;
    advanced: boolean;
    hidden?: boolean;
}

export interface ToolParametersValue {
    [key: string]: ValueTypeConstraint;
}

export interface ValueTypeConstraint {
    metadata: Metadata;
    valueType: string;
    value: ValueTypeConstraintValue;
    optional: boolean;
    editable: boolean;
    advanced: boolean;
    hidden?: boolean;
}

export interface ValueTypeConstraintValue {
    type: ValueType;
    variable: ValueType;
    parameterDescription: ValueType;
}

export interface ValueType {
    metadata: Metadata;
    valueType: string;
    valueTypeConstraint?: string;
    value: string;
    optional: boolean;
    editable: boolean;
    advanced: boolean;
    hidden?: boolean;
}

/** What the A2A form knows about the agent card while the user is filling it in. */
export interface GenerateAgentSkillsCard {
    name?: string;
    description?: string;
    inputModes?: string;
    outputModes?: string;
}

export interface GenerateAgentSkillsRequest {
    projectPath: string;
    /** The agent variable the card is for. */
    agentName: string;
    card?: GenerateAgentSkillsCard;
    /** The skills already written, each as "Name: description". They are kept and not repeated. */
    existingSkills: string[];
}

export interface GenerateAgentSkillsResponse {
    /** New skills, each as "Name: description", ready to add to the Skills field. */
    skills: string[];
}

export interface A2aSkillInfo {
    id: string;
    name: string;
    description: string;
    examples: string[];
}

export interface A2aSecuritySchemeInfo {
    /** The scheme's name in the card (the key under `securitySchemes`). */
    name: string;
    /** A readable kind, such as "Bearer", "Basic", "API key" or "OAuth2". */
    kind: string;
    /** Where an API key is sent: `header`, `query` or `cookie`. Only set for an API key scheme. */
    location?: string;
    /** The name an API key is sent under, such as `X-API-Key`. Only set for an API key scheme. */
    keyName?: string;
}

/** The parts of an Agent Card the "A2A Agent" form shows. */
export interface A2aAgentCardInfo {
    name: string;
    description: string;
    version: string;
    provider?: string;
    /** The interface `a2a:Client` takes: the first in card order that is JSON-RPC or HTTP+JSON for A2A 1.0. */
    endpointUrl?: string;
    protocolBinding?: string;
    protocolVersion?: string;
    /** Every protocol binding the card lists, such as `HTTP+JSON` or `JSONRPC`. */
    protocolBindings: string[];
    /**
     * Whether the card declares its transports the pre-1.0 way (`preferredTransport`, `additionalInterfaces` or a bare
     * top-level `url`), which `ballerina/a2a` refuses.
     */
    legacyCard: boolean;
    streaming: boolean;
    pushNotifications: boolean;
    extendedAgentCard: boolean;
    securitySchemes: A2aSecuritySchemeInfo[];
    /**
     * The security alternative the form asks for, as the schemes it names. The card's requirements are alternatives and
     * the schemes inside one are needed together, so this is the first alternative that names one scheme; when none
     * does and none is anonymous, the first that names several. Empty when the card asks for no credential.
     */
    requiredSchemes: string[];
    /** Whether one of the card's security alternatives is empty, so the agent can be called without a credential. */
    anonymousAllowed: boolean;
    inputModes: string[];
    outputModes: string[];
    skills: A2aSkillInfo[];
}

export interface A2aCardFetchRequest {
    /** An agent URL, an Agent Card URL, or the card's JSON text. */
    source: string;
}

export interface A2aCardFetchResponse {
    card?: A2aAgentCardInfo;
    /** A suggested name for the toolkit variable, derived from the card name. */
    toolkitName?: string;
    /** Set when the toolkit cannot call the agent, such as a card with no JSON-RPC or HTTP+JSON interface for A2A 1.0. */
    unsupported?: string;
    /**
     * Set when the agent asked for credentials to serve its card (HTTP 401 or 403), as a gateway in front of it may.
     * The toolkit sends `headers` and `clientConfig.auth` when it reads the card, so the agent can still be added.
     */
    credentialsRequired?: boolean;
    error?: string;
}

// ---- Agent Skills (SKILL.md folders) ----
// Not the A2A agent card skills above: these are the folders an `ai:Agent` loads through its `skills` field.

/** A problem with a skill. An error means the agent skips the skill; a warning means it still loads. */
export interface AgentSkillIssue {
    severity: "error" | "warning";
    message: string;
}

/** A skill folder (one with a SKILL.md) as read from disk. */
export interface AgentSkillFolder {
    /** The absolute path of the skill folder. */
    dir: string;
    skillMdPath: string;
    /** The name from the frontmatter, or the folder name when the frontmatter has none. */
    name: string;
    description: string;
    /** Files in references/ and assets/, relative to the skill folder, as the agent lists them. */
    resources: string[];
    issues: AgentSkillIssue[];
    /** The path relative to the package's resources/ directory, when the folder is inside it. */
    resourcePath?: string;
}

/** Identifies the Ballerina package an agent belongs to, by a file of that package. */
export interface AgentSkillPackageRef {
    /** A file of the agent's package, such as the agent's .bal file; the package is the nearest Ballerina.toml. */
    filePath: string;
}

export interface AgentSkillPackageInfo {
    packagePath: string;
    packageName: string;
}

export interface ResolveAgentSkillsRequest extends AgentSkillPackageRef {
    /** The agent's skill entries, as `agentInfo.skills` gives them. */
    skills: AgentSkillData[];
    /** The agent's variable or class name, which names its folder under resources/<package>/. */
    agentName: string;
}

export interface ResolvedAgentSkill {
    entry: AgentSkillData;
    /** The skill folders the entry loads: one for a skill folder, several for a folder of skills, none for inline. */
    folders: AgentSkillFolder[];
    /** Set when the entry itself can't load, such as a missing folder. */
    issue?: AgentSkillIssue;
    /** Whether bal build packages the skill with the agent. */
    packaged: boolean;
    /** A packaged path outside resources/<package>/, which a dependency's skill may replace. */
    layoutWarning?: string;
}

export interface ResolveAgentSkillsResponse {
    package?: AgentSkillPackageInfo;
    skills: ResolvedAgentSkill[];
    error?: string;
}

export interface InspectAgentSkillFolderRequest extends AgentSkillPackageRef {
    /** An absolute path, or one relative to the package. */
    path: string;
    agentName: string;
}

export interface InspectAgentSkillFolderResponse {
    /** The folder, made absolute. */
    path?: string;
    /** True when the folder is one skill (it has a SKILL.md), false when it is a folder of skills. */
    isSkill?: boolean;
    folders: AgentSkillFolder[];
    /** Inside the package's resources/, so packaged by bal build. */
    packaged?: boolean;
    /** Inside the package at all. Folders outside it are read from disk where the program runs. */
    insidePackage?: boolean;
    error?: string;
}

export interface ImportAgentSkillRequest extends AgentSkillPackageRef {
    agentName: string;
    /** The absolute path of a skill folder (one with a SKILL.md). */
    sourceDir: string;
}

export interface AgentSkillWriteResponse {
    /** The new entry, ready to add to the agent's skills list. */
    entry?: AgentSkillData;
    folder?: AgentSkillFolder;
    error?: string;
}


export interface PickAgentSkillFolderRequest extends AgentSkillPackageRef {
    /** The dialog's title. */
    title: string;
    /** The folder the dialog starts in, relative to the package or absolute; by default see agentName. */
    startPath?: string;
    /**
     * The agent the folder is picked for. Without startPath the dialog starts in this agent's skills folder under
     * resources/, or the nearest of its parents that exists; without either, in the package.
     */
    agentName?: string;
}

export interface PickAgentSkillFolderResponse {
    /** The chosen folder, or none when the dialog was closed. */
    path?: string;
}

export interface AgentSkillRemovedRequest extends AgentSkillPackageRef {
    /** The entry just taken out of the agent. */
    skill: AgentSkillData;
    /** The agent's name, as the notification names it. */
    agentName: string;
}

/** A skill folder to add to an agent's skills: packaged, under resources/, or local. */
export interface AgentSkillFolderEntry {
    kind: "PACKAGED_SKILL_SOURCE" | "LOCAL_SKILL_SOURCE";
    /** The folder, relative to resources/ for a packaged one. */
    path: string;
}

/** Adds skill folders to an agent's skills list or removes one entry; the LS edits only that list. */
export interface EditAgentSkillsRequest extends AgentSkillPackageRef {
    /** The agent's variable, such as supportAgent or self.agent. */
    agentName: string;
    /** The line where the agent was last seen, to tell agents with the same name apart; may be out of date. */
    line?: number;
    add?: AgentSkillFolderEntry[];
    remove?: AgentSkillData;
    /** The undo step's name. */
    description: string;
}

export interface EditAgentSkillsResponse {
    /** The agent's declaration once the edit is in its file. */
    agentRange?: LineRange;
    error?: string;
}

export interface OpenAgentSkillRequest {
    /** The SKILL.md, or the skill folder, to open. */
    path: string;
    /** Reveal the folder in the Explorer instead of opening SKILL.md. */
    reveal?: boolean;
}

export interface A2aToolKitUpdateRequest {
    agentFlowNode: FlowNode;
    /** The `A2A_TOOL_KIT` node: a new one from the template, or an existing one being edited. */
    updatedNode: FlowNode;
}
