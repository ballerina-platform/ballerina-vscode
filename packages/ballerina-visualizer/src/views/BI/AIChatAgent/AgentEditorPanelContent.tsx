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

import { FlowNode } from "@wso2/ballerina-core";
import { AddRemoteAgent } from "./A2a/AddRemoteAgent";
import { AddMcpServer } from "./AddMcpServer";
import { ADD_TOOL_TITLE, AddTool, addToolTitle } from "./AddTool";
import { ADD_SKILL_TITLE, ImportSkillForm } from "./AddSkill";
import { agentNameOf } from "./agentSkillsEdit";
import { MemoryManagerConfig } from "./MemoryManagerConfig";
import { MemoryStoreConfig } from "./MemoryStoreConfig";
import { NewTool, NewToolSelectionMode } from "./NewTool";
import { UseAgentTool } from "./UseAgentTool";
import { UseAgentOptions } from "./UseAgentOptions";
import { UseAgentToolForm } from "./UseAgentToolForm";
import { AgentEditorController } from "./useAgentEditorController";

export function getAgentEditorPanelTitle(controller: AgentEditorController): string {
    switch (controller.view) {
        case "MEMORY": return "Configure Memory";
        case "MEMORY_STORE": return "Configure Memory Store";
        case "NEW_TOOL_CONNECTION": return addToolTitle("CONNECTION");
        case "NEW_TOOL_FUNCTION": return addToolTitle("FUNCTION");
        case "NEW_TOOL_CUSTOM": return addToolTitle("CUSTOM");
        case "USE_AGENT": return addToolTitle("AGENT");
        case "NEW_TOOL_AGENT":
        case "NEW_TOOL_AGENT_FORM": return addToolTitle("AGENT");
        case "NEW_TOOL_KNOWLEDGE_BASE": return addToolTitle("KNOWLEDGE_BASE");
        case "ADD_MCP": return addToolTitle("MCP");
        case "EDIT_MCP": return "Edit MCP Server";
        case "ADD_A2A": return addToolTitle("REMOTE_AGENT");
        case "EDIT_A2A": return "Edit A2A Agent";
        case "ADD_SKILL": return ADD_SKILL_TITLE;
        default: return ADD_TOOL_TITLE;
    }
}

export function AgentEditorPanelContent({ controller }: { controller: AgentEditorController }) {
    const agent = controller.agentNode;
    if (!agent) return null;
    switch (controller.view) {
        case "MEMORY":
            return <MemoryManagerConfig agentNode={agent} memoryNode={controller.memoryNode as FlowNode}
                memoryPropertyKey={controller.memoryPropertyKey} onSave={controller.close} />;
        case "MEMORY_STORE":
            return <MemoryStoreConfig agentNode={agent} storeNode={controller.memoryStoreNode as FlowNode}
                onSave={controller.close} />;
        case "ADD_TOOL":
            return <AddTool agentNode={agent}
                onCreateCustomTool={() => controller.openView("NEW_TOOL_CUSTOM")}
                onUseConnector={() => controller.openView("NEW_TOOL_CONNECTION")}
                onUseFunction={() => controller.openView("NEW_TOOL_FUNCTION")}
                onUseAgent={() => controller.openView("USE_AGENT")}
                onUseKnowledgeBase={() => controller.openView("NEW_TOOL_KNOWLEDGE_BASE")}
                onUseMcpServer={() => controller.openView("ADD_MCP")} onSave={controller.close} />;
        case "NEW_TOOL_CUSTOM":
        case "NEW_TOOL_CONNECTION":
        case "NEW_TOOL_FUNCTION":
        case "NEW_TOOL_KNOWLEDGE_BASE":
            return <NewTool agentNode={agent} projectPath={controller.projectPath}
                mode={controller.view === "NEW_TOOL_CUSTOM" ? NewToolSelectionMode.CUSTOM_TOOL
                    : controller.view === "NEW_TOOL_CONNECTION" ? NewToolSelectionMode.CONNECTION
                        : controller.view === "NEW_TOOL_KNOWLEDGE_BASE" ? NewToolSelectionMode.KNOWLEDGE_BASE
                            : NewToolSelectionMode.FUNCTION}
                onAddTool={controller.addToolInBackground} onBack={controller.back}
                onSetBackOverride={controller.setBackHandler} />;
        case "USE_AGENT":
            return <UseAgentOptions onUseIntegrationAgent={() => controller.openView("NEW_TOOL_AGENT")}
                onUseA2aAgent={() => controller.openView("ADD_A2A")} />;
        case "NEW_TOOL_AGENT":
            return <UseAgentTool agentNode={agent} onSelectAgent={controller.selectAgent} />;
        case "NEW_TOOL_AGENT_FORM":
            return <UseAgentToolForm agentNode={agent} agentVarName={controller.selectedAgentName}
                onAddTool={controller.addToolInBackground} />;
        case "ADD_MCP":
            return <AddMcpServer agentNode={agent} onAddTool={controller.addToolInBackground}
                onBack={controller.back}
                onSetBackOverride={controller.setBackHandler} />;
        case "EDIT_MCP":
            return <AddMcpServer editMode name={controller.selectedTool?.name} agentNode={agent}
                onSave={controller.close} />;
        case "ADD_A2A":
            return <AddRemoteAgent agentNode={agent} onAddTool={controller.addToolInBackground} />;
        case "EDIT_A2A":
            return <AddRemoteAgent editToolName={controller.selectedTool?.name} agentNode={agent}
                onSave={controller.close} />;
        case "ADD_SKILL":
            return <ImportSkillForm agentNode={agent} onSave={controller.closeAddingSkills}
                pending={controller.addingSkills.filter((edit) => edit.agentName === agentNameOf(agent)).map((edit) => edit.skill)} />;
        default:
            return null;
    }
}
