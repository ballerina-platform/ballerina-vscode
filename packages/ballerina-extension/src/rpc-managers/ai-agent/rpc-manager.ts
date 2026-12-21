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
import {
    A2aCardFetchRequest,
    A2aCardFetchResponse,
    A2aToolKitUpdateRequest,
    AIAgentAPI,
    AiModuleOrgRequest,
    AiModuleOrgResponse,
    AIGentToolsResponse,
    GenAgentDefinitionRequest,
    AIModelsRequest,
    AIModelsResponse,
    AINodesRequest,
    AINodesResponse,
    AIToolRequest,
    AIToolResponse,
    AIToolsRequest,
    AIToolsResponse,
    BISourceCodeResponse,
    EditAgentListRequest,
    UpdatedArtifactsResponse,
    FlowNode,
    McpToolUpdateRequest,
    GenerateAgentSkillsRequest,
    GenerateAgentSkillsResponse,
    McpToolsRequest,
    McpToolsResponse,
    MemoryManagersRequest,
    MemoryManagersResponse,
    NodePosition,
    AIGetPackageVersionRequest,
    AIGetPackageVersionResponse,
    DefaultProviderKind
} from "@wso2/ballerina-core";
import { existsSync } from "fs";
import path from "path";
import vscode from "vscode";
import { URI, Utils } from "vscode-uri";
import { StateMachine } from "../../stateMachine";
import { writeBallerinaFileDidOpen } from "../../utils/modification";
import { updateSourceCode } from "../../utils/source-utils";
import { ArtifactUpdateWait, startArtifactUpdateWait } from "../../utils/project-artifacts-handler";
import { addMissingImports, checkProjectDiagnostics, removeUnusedImports } from "../ai-panel/repair-utils";
import { CONFIGURE_DEFAULT_MODEL_COMMAND } from "../../features/ai/constants";
import { mcpAccessToken } from "../../features/agent-manager/mcp";
import { generateAgentSkills as generateAgentSkillsService } from "../../features/ai/service/agent-skills/agentSkills";
import { fetchAgentCard } from "./a2a-remote-agent";

const FIX_MISSING_IMPORTS_TIMEOUT_MS = 20000;

interface EntryPosition {
    filePath: string;
    position: NodePosition;
}

function textEditsOrThrow(source: BISourceCodeResponse | undefined): BISourceCodeResponse["textEdits"] {
    if (source?.errorMsg) {
        throw new Error(source.errorMsg);
    }
    if (!source?.textEdits) {
        throw new Error("No text edits were returned for the MCP toolkit.");
    }
    return source.textEdits;
}

export class AiAgentRpcManager implements AIAgentAPI {
    private async ensureAgentsFile(projectPath: string): Promise<string> {
        const agentsFilePath = Utils.joinPath(URI.file(projectPath), "agents.bal").fsPath;
        if (!existsSync(agentsFilePath)) {
            await writeBallerinaFileDidOpen(agentsFilePath, "");
        }
        return agentsFilePath;
    }

    async getAllAgents(params: AINodesRequest): Promise<AINodesResponse> {
        return new Promise(async (resolve) => {
            const context = StateMachine.context();
            try {
                const res: AINodesResponse = await context.langClient.getAllAgents(params);
                resolve(res);
            } catch (error) {
                console.log(error);
            }
        });
    }

    async getAllModels(params: AIModelsRequest): Promise<AINodesResponse> {
        return new Promise(async (resolve) => {
            const context = StateMachine.context();
            try {
                const res: AINodesResponse = await context.langClient.getAllModels(params);
                resolve(res);
            } catch (error) {
                console.log(error);
            }
        });
    }

    async getAllMemoryManagers(params: MemoryManagersRequest): Promise<MemoryManagersResponse> {
        return new Promise(async (resolve) => {
            const context = StateMachine.context();
            try {
                const res: MemoryManagersResponse = await context.langClient.getAllMemoryManagers(params);
                resolve(res);
            } catch (error) {
                console.log(error);
            }
        });
    }

    async getModels(params: AIModelsRequest): Promise<AIModelsResponse> {
        return new Promise(async (resolve) => {
            const context = StateMachine.context();
            try {
                const res: AIModelsResponse = await context.langClient.getModels(params);
                resolve(res);
            } catch (error) {
                console.log(error);
            }
        });
    }

    async getTools(params: AIToolsRequest): Promise<AIToolsResponse> {
        return new Promise(async (resolve) => {
            const context = StateMachine.context();
            try {
                const res: AIToolsResponse = await context.langClient.getTools(params);
                resolve(res);
            } catch (error) {
                console.log(error);
            }
        });
    }

    /**
     * Writes a remote agent connection: the `ai:A2aToolKit` variable in `connections.bal`, and the variable in the
     * agent's `tools`.
     */
    /**
     * Adds entries to or removes entries from the list an agent is declared with, changing only those entries.
     */
    async editAgentList(params: EditAgentListRequest): Promise<UpdatedArtifactsResponse> {
        const { description, artifactData, ...edit } = params;
        try {
            const source = await StateMachine.langClient().editAgentList(edit);
            const artifacts = await updateSourceCode({
                textEdits: textEditsOrThrow(source), preformatted: source.formatted, description, artifactData
            });
            return { artifacts };
        } catch (error) {
            // The caller reports it, with the tool it was about.
            return { artifacts: [], error: error instanceof Error ? error.message : String(error) };
        }
    }

    async updateA2aToolKit(params: A2aToolKitUpdateRequest): Promise<void> {
        await this.writeToolKit(params.agentFlowNode, params.updatedNode);
    }

    /**
     * Writes a toolkit variable in `connections.bal` and adds it to the agent's `tools`. Both are generated in one
     * request, so they are applied as one edit: the toolkit is formatted, and in the agent only its list changes.
     */
    private async writeToolKit(agentFlowNode: FlowNode, toolKitNode: FlowNode): Promise<void> {
        const projectPath = StateMachine.context().projectPath;
        const agentsFilePath = Utils.joinPath(URI.file(projectPath), agentFlowNode.codedata.lineRange.fileName).fsPath;
        const connectionsFilePath = Utils.joinPath(URI.file(projectPath), "connections.bal").fsPath;
        if (!existsSync(connectionsFilePath)) {
            await writeBallerinaFileDidOpen(connectionsFilePath, "\n");
        }
        const { startLine, endLine } = agentFlowNode.codedata.lineRange;
        const source = await StateMachine.langClient().editAgentList({
            filePath: agentsFilePath,
            startLine,
            endLine,
            field: "tools",
            add: [String(toolKitNode.properties["variable"].value)],
            nodes: [{ filePath: connectionsFilePath, flowNode: toolKitNode }]
        });
        await updateSourceCode({ textEdits: textEditsOrThrow(source), preformatted: source.formatted });
    }

    async fetchA2aAgentCard(params: A2aCardFetchRequest): Promise<A2aCardFetchResponse> {
        return fetchAgentCard(params.source);
    }

    async getMcpTools(params: McpToolsRequest): Promise<McpToolsResponse> {
        return new Promise(async (resolve) => {
            const context = StateMachine.context();
            try {
                const accessToken = params.accessToken ?? await mcpAccessToken(params.serviceUrl).catch((): undefined => undefined);
                const res: McpToolsResponse = await context.langClient.getMcpTools({ ...params, accessToken });
                resolve(res);
            } catch (error) {
                console.log(error);
            }
        });
    }

    async genAgentDefinition(params: GenAgentDefinitionRequest): Promise<AIGentToolsResponse> {
        if (!params.description) {
            params.description = "";
        }
        await this.ensureAgentsFile(path.dirname(params.filePath));
        const response: AIGentToolsResponse = await StateMachine.langClient().genAgentDefinition(params);
        const artifacts = await updateSourceCode({
            textEdits: response.textEdits,
            description: "Create agent definition",
        });
        return { artifacts, textEdits: response.textEdits };
    }

    async generateAgentSkills(params: GenerateAgentSkillsRequest): Promise<GenerateAgentSkillsResponse> {
        return generateAgentSkillsService(params);
    }

    async fixMissingImports(): Promise<void> {
        // Every tool save awaits this, so a Language Server response that never comes must not hang the save.
        let timer: ReturnType<typeof setTimeout> | undefined;
        let gaveUp = false;
        const timedOut = new Promise<void>((resolve) => {
            timer = setTimeout(() => {
                gaveUp = true;
                console.log(`fixMissingImports gave up after ${FIX_MISSING_IMPORTS_TIMEOUT_MS} ms`);
                resolve();
            }, FIX_MISSING_IMPORTS_TIMEOUT_MS);
        });
        try {
            await Promise.race([this.applyImportFixes(() => gaveUp), timedOut]);
        } finally {
            clearTimeout(timer);
        }
    }

    // The fixes write whole files, so once the caller has moved on they would overwrite its later edits.
    private async applyImportFixes(gaveUp: () => boolean): Promise<void> {
        const context = StateMachine.context();
        let artifactUpdate: ArtifactUpdateWait | undefined;
        try {
            const projectDiags = await checkProjectDiagnostics(context.langClient, context.projectPath);
            if (gaveUp()) {
                return;
            }
            // Callers read positions from the project structure next, and an import line moves them.
            artifactUpdate = startArtifactUpdateWait(() => undefined);
            const added = await addMissingImports(projectDiags, context.langClient);
            const removed = !gaveUp() && await removeUnusedImports(projectDiags, context.langClient);
            if (added || removed) {
                await context.langClient.flushArtifacts([vscode.Uri.file(context.projectPath).toString()])
                    .catch((): undefined => undefined);
                await artifactUpdate.notified;
            }
        } catch (e) {
            console.log("fixMissingImports failed", e);
        } finally {
            artifactUpdate?.cancel();
        }
    }

    async getPackageVersion(params: AIGetPackageVersionRequest): Promise<AIGetPackageVersionResponse> {
        const context = StateMachine.context();
        try {
            return await context.langClient.getPackageVersion(params);
        } catch (error) {
            console.log(error);
            return { version: "" };
        }
    }

    async getAiModuleOrg(params: AiModuleOrgRequest): Promise<AiModuleOrgResponse> {
        return new Promise(async (resolve) => {
            const context = StateMachine.context();
            try {
                const res: AiModuleOrgResponse = await context.langClient.getAiModuleOrg(params);
                resolve(res);
            } catch (error) {
                console.log(error);
            }
        });
    }

    async updateMCPToolKit(params: McpToolUpdateRequest): Promise<void> {
        // 1. Use the updatedNode from params for the MCP ToolKit edits
        if (params.updatedNode) {
            if (params.selectedTools.length === 0) {
                params.updatedNode.properties["permittedTools"].value = `()`;
            } else {
                if ("permittedTools" in params.updatedNode.properties) {
                    params.updatedNode.properties["permittedTools"].value = `[${params.selectedTools.map(tool => `"${tool}"`).join(", ")}]`;
                }
            }

            // Set per-tool scopes on the node for the LS to generate @ai:AgentTool annotations
            const filteredScopes: Record<string, string[]> = {};
            if (params.toolScopes && params.selectedTools.length > 0) {
                for (const tool of params.selectedTools) {
                    const scopes = params.toolScopes[tool];
                    if (scopes && scopes.length > 0) {
                        filteredScopes[tool] = scopes;
                    }
                }
            }

            if (Object.keys(filteredScopes).length > 0) {
                (params.updatedNode.properties as any)["toolScopes"] = {
                    metadata: { label: "Tool Scopes" },
                    valueType: "EXPRESSION",
                    value: JSON.stringify(filteredScopes),
                    optional: true,
                    editable: true,
                    advanced: true,
                    hidden: true,
                    codedata: {
                        kind: "INCLUDED_FIELD",
                        originalName: "toolScopes"
                    }
                };
            } else {
                // Remove stale toolScopes from the node when all scopes have been cleared
                delete (params.updatedNode.properties as any)["toolScopes"];
            }

        }

        await this.writeToolKit(params.agentFlowNode, params.updatedNode);
    }

    private toCamelCase(str: string): string {
        const words = str
            .replace(/[^a-zA-Z0-9]+/g, ' ')
            .trim()
            .split(/\s+/);
        return words
            .map((word, index) =>
                index === 0
                    ? word.toLowerCase()
                    : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
            )
            .join('');
    }

    async getTool(params: AIToolRequest): Promise<AIToolResponse> {
        return new Promise(async (resolve) => {
            const context = StateMachine.context();
            try {
                const res: AIToolResponse = await context.langClient.getTool(params);
                resolve(res);
            } catch (error) {
                console.log(error);
            }
        });
    }

    async configureDefaultModelProvider(kind: DefaultProviderKind): Promise<void> {
        await vscode.commands.executeCommand(CONFIGURE_DEFAULT_MODEL_COMMAND, kind);
    }
}
