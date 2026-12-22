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

import { FlowNode, InputType, Metadata, UpdatedArtifactsResponse } from "../../interfaces/bi";
import type { EditAgentListParams } from "../../interfaces/extended-lang-client";
import type { ArtifactData } from "../../interfaces/shared-types";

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

export interface EditAgentListRequest extends Omit<EditAgentListParams, "nodes"> {
    /** Names the edit in the undo history. */
    description?: string;
    artifactData?: ArtifactData;
}

export interface A2aToolKitUpdateRequest {
    agentFlowNode: FlowNode;
    /** The `A2A_TOOL_KIT` node: a new one from the template, or an existing one being edited. */
    updatedNode: FlowNode;
}
