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

import { AiModuleOrgRequest, AiModuleOrgResponse, AIGentToolsResponse, AIModelsRequest, AINodesRequest, AINodesResponse, AIToolsRequest, AIToolsResponse, AIModelsResponse, MemoryManagersResponse, MemoryManagersRequest, McpToolsRequest, McpToolsResponse, AIToolResponse, AIToolRequest, AIGetPackageVersionResponse, AIGetPackageVersionRequest, GenAgentDefinitionRequest } from "../../interfaces/extended-lang-client";
import { A2aCardFetchRequest, A2aCardFetchResponse, A2aToolKitUpdateRequest, DefaultProviderKind, GenerateAgentSkillsRequest, GenerateAgentSkillsResponse, McpToolUpdateRequest, ResolveAgentSkillsRequest, ResolveAgentSkillsResponse, InspectAgentSkillFolderRequest, InspectAgentSkillFolderResponse, ImportAgentSkillRequest, AgentSkillWriteResponse, OpenAgentSkillRequest, PickAgentSkillFolderRequest, PickAgentSkillFolderResponse, AgentSkillRemovedRequest, EditAgentSkillsRequest, EditAgentSkillsResponse } from "./interfaces";

export interface AIAgentAPI {
    getAiModuleOrg: (params: AiModuleOrgRequest) => Promise<AiModuleOrgResponse>;
    getAllAgents: (params: AINodesRequest) => Promise<AINodesResponse>;
    getAllModels: (params: AIModelsRequest) => Promise<AINodesResponse>;
    getAllMemoryManagers: (params: MemoryManagersRequest) => Promise<MemoryManagersResponse>;
    getModels: (params: AIModelsRequest) => Promise<AIModelsResponse>;
    getTools: (params: AIToolsRequest) => Promise<AIToolsResponse>;
    getTool: (params: AIToolRequest) => Promise<AIToolResponse>;
    getMcpTools: (params: McpToolsRequest) => Promise<McpToolsResponse>;
    genAgentDefinition: (params: GenAgentDefinitionRequest) => Promise<AIGentToolsResponse>;
    fixMissingImports: () => Promise<void>;
    generateAgentSkills: (params: GenerateAgentSkillsRequest) => Promise<GenerateAgentSkillsResponse>;
    getPackageVersion: (params: AIGetPackageVersionRequest) => Promise<AIGetPackageVersionResponse>;
    configureDefaultModelProvider: (kind: DefaultProviderKind) => Promise<void>;
    updateMCPToolKit: (params: McpToolUpdateRequest) => Promise<void>;
    fetchA2aAgentCard: (params: A2aCardFetchRequest) => Promise<A2aCardFetchResponse>;
    updateA2aToolKit: (params: A2aToolKitUpdateRequest) => Promise<void>;
    // Agent Skills (SKILL.md folders), not A2A card skills.
    resolveAgentSkills: (params: ResolveAgentSkillsRequest) => Promise<ResolveAgentSkillsResponse>;
    inspectAgentSkillFolder: (params: InspectAgentSkillFolderRequest) => Promise<InspectAgentSkillFolderResponse>;
    importAgentSkill: (params: ImportAgentSkillRequest) => Promise<AgentSkillWriteResponse>;
    pickAgentSkillFolder: (params: PickAgentSkillFolderRequest) => Promise<PickAgentSkillFolderResponse>;
    openAgentSkill: (params: OpenAgentSkillRequest) => Promise<void>;
    editAgentSkills: (params: EditAgentSkillsRequest) => Promise<EditAgentSkillsResponse>;
    deleteRemovedSkillFolder: (params: AgentSkillRemovedRequest) => Promise<void>;
}
