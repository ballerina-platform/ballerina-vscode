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
 * 
 * THIS FILE INCLUDES AUTO GENERATED CODE
 */
import { AiModuleOrgRequest, AiModuleOrgResponse, AIGentToolsResponse, AIModelsRequest, AINodesRequest, AINodesResponse, AIToolsRequest, AIToolsResponse, AIModelsResponse, MemoryManagersResponse, MemoryManagersRequest, McpToolsRequest, McpToolsResponse, AIToolResponse, AIToolRequest, AIGetPackageVersionResponse, AIGetPackageVersionRequest, GenAgentDefinitionRequest } from "../../interfaces/extended-lang-client";
import { A2aCardFetchRequest, A2aCardFetchResponse, A2aToolKitUpdateRequest, DefaultProviderKind, GenerateAgentSkillsRequest, GenerateAgentSkillsResponse, McpToolUpdateRequest, ResolveAgentSkillsRequest, ResolveAgentSkillsResponse, InspectAgentSkillFolderRequest, InspectAgentSkillFolderResponse, ImportAgentSkillRequest, AgentSkillWriteResponse, OpenAgentSkillRequest, PickAgentSkillFolderRequest, PickAgentSkillFolderResponse, AgentSkillRemovedRequest, EditAgentSkillsRequest, EditAgentSkillsResponse } from "./interfaces";
import { RequestType, NotificationType } from "vscode-messenger-common";

const _preFix = "ai-agent";
export const getAiModuleOrg: RequestType<AiModuleOrgRequest, AiModuleOrgResponse> = { method: `${_preFix}/getAiModuleOrg` };
export const getAllAgents: RequestType<AINodesRequest, AINodesResponse> = { method: `${_preFix}/getAllAgents` };
export const getAllModels: RequestType<AIModelsRequest, AINodesResponse> = { method: `${_preFix}/getAllModels` };
export const getAllMemoryManagers: RequestType<MemoryManagersRequest, MemoryManagersResponse> = { method: `${_preFix}/getAllMemoryManagers` };
export const getModels: RequestType<AIModelsRequest, AIModelsResponse> = { method: `${_preFix}/getModels` };
export const getTools: RequestType<AIToolsRequest, AIToolsResponse> = { method: `${_preFix}/getTools` };
export const getTool: RequestType<AIToolRequest, AIToolResponse> = { method: `${_preFix}/getTool` };
export const getMcpTools: RequestType<McpToolsRequest, McpToolsResponse> = { method: `${_preFix}/getMcpTools` };
export const genAgentDefinition: RequestType<GenAgentDefinitionRequest, AIGentToolsResponse> = { method: `${_preFix}/genAgentDefinition` };
export const getPackageVersion: RequestType<AIGetPackageVersionRequest, AIGetPackageVersionResponse> = { method: `${_preFix}/getPackageVersion` };
export const generateAgentSkills: RequestType<GenerateAgentSkillsRequest, GenerateAgentSkillsResponse> = { method: `${_preFix}/generateAgentSkills` };
export const fixMissingImports: RequestType<void, void> = { method: `${_preFix}/fixMissingImports` };
export const configureDefaultModelProvider: NotificationType<DefaultProviderKind> = { method: `${_preFix}/configureDefaultModelProvider` };
export const updateMCPToolKit: NotificationType<McpToolUpdateRequest> = { method: `${_preFix}/updateMCPToolKit` };
export const updateA2aToolKit: RequestType<A2aToolKitUpdateRequest, void> = { method: `${_preFix}/updateA2aToolKit` };
export const fetchA2aAgentCard: RequestType<A2aCardFetchRequest, A2aCardFetchResponse> = { method: `${_preFix}/fetchA2aAgentCard` };
export const resolveAgentSkills: RequestType<ResolveAgentSkillsRequest, ResolveAgentSkillsResponse> = { method: `${_preFix}/resolveAgentSkills` };
export const inspectAgentSkillFolder: RequestType<InspectAgentSkillFolderRequest, InspectAgentSkillFolderResponse> = { method: `${_preFix}/inspectAgentSkillFolder` };
export const importAgentSkill: RequestType<ImportAgentSkillRequest, AgentSkillWriteResponse> = { method: `${_preFix}/importAgentSkill` };
export const pickAgentSkillFolder: RequestType<PickAgentSkillFolderRequest, PickAgentSkillFolderResponse> = { method: `${_preFix}/pickAgentSkillFolder` };
export const openAgentSkill: RequestType<OpenAgentSkillRequest, void> = { method: `${_preFix}/openAgentSkill` };
export const editAgentSkills: RequestType<EditAgentSkillsRequest, EditAgentSkillsResponse> = { method: `${_preFix}/editAgentSkills` };
export const deleteRemovedSkillFolder: RequestType<AgentSkillRemovedRequest, void> = { method: `${_preFix}/deleteRemovedSkillFolder` };
