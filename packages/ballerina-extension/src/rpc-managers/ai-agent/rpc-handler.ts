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
import {
    resolveAgentSkills,
    inspectAgentSkillFolder,
    importAgentSkill,
    pickAgentSkillFolder,
    openAgentSkill,
    deleteRemovedSkillFolder,
    editAgentSkills,
    EditAgentSkillsRequest,
    AgentSkillRemovedRequest,
    ImportAgentSkillRequest,
    InspectAgentSkillFolderRequest,
    OpenAgentSkillRequest,
    PickAgentSkillFolderRequest,
    ResolveAgentSkillsRequest,
    A2aCardFetchRequest,
    A2aToolKitUpdateRequest,
    AiModuleOrgRequest,
    AIModelsRequest,
    AINodesRequest,
    AIToolRequest,
    AIToolsRequest,
    configureDefaultModelProvider,
    DefaultProviderKind,
    fetchA2aAgentCard,
    updateA2aToolKit,
    genAgentDefinition,
    GenAgentDefinitionRequest,
    getAiModuleOrg,
    getAllAgents,
    getAllMemoryManagers,
    getAllModels,
    getMcpTools,
    getModels,
    getTool,
    getTools,
    McpToolsRequest,
    McpToolUpdateRequest,
    MemoryManagersRequest,
    updateMCPToolKit,
    AIGetPackageVersionRequest,
    getPackageVersion,
    fixMissingImports,
    generateAgentSkills,
    GenerateAgentSkillsRequest
} from "@wso2/ballerina-core";
import { Messenger } from "vscode-messenger";
import { AiAgentRpcManager } from "./rpc-manager";

export function registerAiAgentRpcHandlers(messenger: Messenger) {
    const rpcManger = new AiAgentRpcManager();
    messenger.onRequest(getAiModuleOrg, (args: AiModuleOrgRequest) => rpcManger.getAiModuleOrg(args));
    messenger.onRequest(getAllAgents, (args: AINodesRequest) => rpcManger.getAllAgents(args));
    messenger.onRequest(getAllModels, (args: AIModelsRequest) => rpcManger.getAllModels(args));
    messenger.onRequest(getAllMemoryManagers, (args: MemoryManagersRequest) => rpcManger.getAllMemoryManagers(args));
    messenger.onRequest(getModels, (args: AIModelsRequest) => rpcManger.getModels(args));
    messenger.onRequest(getTools, (args: AIToolsRequest) => rpcManger.getTools(args));
    messenger.onRequest(getTool, (args: AIToolRequest) => rpcManger.getTool(args));
    messenger.onRequest(getMcpTools, (args: McpToolsRequest) => rpcManger.getMcpTools(args));
    messenger.onRequest(genAgentDefinition, (args: GenAgentDefinitionRequest) => rpcManger.genAgentDefinition(args));
    messenger.onRequest(fixMissingImports, () => rpcManger.fixMissingImports());
    messenger.onRequest(generateAgentSkills, (args: GenerateAgentSkillsRequest) => rpcManger.generateAgentSkills(args));
    messenger.onRequest(getPackageVersion, (args: AIGetPackageVersionRequest) => rpcManger.getPackageVersion(args));
    messenger.onRequest(resolveAgentSkills, (args: ResolveAgentSkillsRequest) => rpcManger.resolveAgentSkills(args));
    messenger.onRequest(inspectAgentSkillFolder, (args: InspectAgentSkillFolderRequest) => rpcManger.inspectAgentSkillFolder(args));
    messenger.onRequest(importAgentSkill, (args: ImportAgentSkillRequest) => rpcManger.importAgentSkill(args));
    messenger.onRequest(pickAgentSkillFolder, (args: PickAgentSkillFolderRequest) => rpcManger.pickAgentSkillFolder(args));
    messenger.onRequest(openAgentSkill, (args: OpenAgentSkillRequest) => rpcManger.openAgentSkill(args));
    messenger.onRequest(editAgentSkills, (args: EditAgentSkillsRequest) => rpcManger.editAgentSkills(args));
    messenger.onRequest(deleteRemovedSkillFolder, (args: AgentSkillRemovedRequest) => rpcManger.deleteRemovedSkillFolder(args));
    messenger.onNotification(configureDefaultModelProvider, (kind: DefaultProviderKind) => rpcManger.configureDefaultModelProvider(kind));
    messenger.onNotification(updateMCPToolKit, (args: McpToolUpdateRequest) => rpcManger.updateMCPToolKit(args));
    messenger.onRequest(updateA2aToolKit, (args: A2aToolKitUpdateRequest) => rpcManger.updateA2aToolKit(args));
    messenger.onRequest(fetchA2aAgentCard, (args: A2aCardFetchRequest) => rpcManger.fetchA2aAgentCard(args));
}
