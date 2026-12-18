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
    DefaultProviderKind,
    AgentSkillWriteResponse,
    ImportAgentSkillRequest,
    InspectAgentSkillFolderRequest,
    InspectAgentSkillFolderResponse,
    OpenAgentSkillRequest,
    AgentSkillRemovedRequest,
    EditAgentSkillsRequest,
    EditAgentSkillsResponse,
    PickAgentSkillFolderRequest,
    PickAgentSkillFolderResponse,
    ResolveAgentSkillsRequest,
    ResolveAgentSkillsResponse,
} from "@wso2/ballerina-core";
import { existsSync, readFileSync } from "fs";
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
import { addToolToList } from "./tool-list";
import {
    findPackage,
    importAgentSkill,
    inspectAgentSkillFolder,
    openTarget,
    packageBalSources,
    packagedLeftover,
    resolveAgentSkills,
    skillFolderStillUsed,
    waitForEntryRemoval,
    skillPickerStartDir,
} from "./agent-skills";

const MOVE_TO_TRASH = "Move to Trash";
const SHOW_IN_EXPLORER = "Show in Explorer";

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
    async updateA2aToolKit(params: A2aToolKitUpdateRequest): Promise<void> {
        await this.writeToolKit(params.agentFlowNode, params.updatedNode);
    }

    /**
     * Writes a toolkit variable in `connections.bal` and adds it to the agent's `tools`. The agent and the toolkit are
     * generated together, so both files change in one formatted edit.
     */
    private async writeToolKit(agentFlowNode: FlowNode, toolKitNode: FlowNode): Promise<void> {
        const projectPath = StateMachine.context().projectPath;
        const agentsFilePath = Utils.joinPath(URI.file(projectPath), agentFlowNode.codedata.lineRange.fileName).fsPath;
        const connectionsFilePath = Utils.joinPath(URI.file(projectPath), "connections.bal").fsPath;
        if (!existsSync(connectionsFilePath)) {
            await writeBallerinaFileDidOpen(connectionsFilePath, "\n");
        }
        const toolKitName = String(toolKitNode.properties["variable"].value);
        agentFlowNode.properties["tools"].value = addToolToList(agentFlowNode.properties["tools"].value, toolKitName);

        const nodes = [
            { filePath: agentsFilePath, flowNode: agentFlowNode },
            { filePath: connectionsFilePath, flowNode: toolKitNode },
        ];
        const source = await StateMachine.langClient().getSourceCode(
            { filePath: agentsFilePath, flowNode: agentFlowNode, nodes }
        );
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

    // ---- Agent Skills (SKILL.md folders) ----

    async resolveAgentSkills(params: ResolveAgentSkillsRequest): Promise<ResolveAgentSkillsResponse> {
        try {
            return resolveAgentSkills(params);
        } catch (error) {
            return { skills: [], error: (error as Error).message };
        }
    }

    async inspectAgentSkillFolder(params: InspectAgentSkillFolderRequest): Promise<InspectAgentSkillFolderResponse> {
        try {
            return inspectAgentSkillFolder(params);
        } catch (error) {
            return { folders: [], error: (error as Error).message };
        }
    }

    async importAgentSkill(params: ImportAgentSkillRequest): Promise<AgentSkillWriteResponse> {
        try {
            return importAgentSkill(params);
        } catch (error) {
            return { error: (error as Error).message };
        }
    }

    async pickAgentSkillFolder(params: PickAgentSkillFolderRequest): Promise<PickAgentSkillFolderResponse> {
        const pkg = findPackage(params.filePath);
        const start = pkg && (params.startPath
            ? path.resolve(pkg.packagePath, params.startPath)
            : skillPickerStartDir(pkg, params.agentName));
        const picked = await vscode.window.showOpenDialog({
            title: params.title,
            canSelectFiles: false,
            canSelectFolders: true,
            canSelectMany: false,
            openLabel: "Select Folder",
            defaultUri: start && existsSync(start) ? vscode.Uri.file(start) : undefined,
        });
        return { path: picked?.[0]?.fsPath };
    }

    /**
     * Adds skill folders to an agent's skills list or removes one entry. The LS computes the edits from the syntax tree,
     * so only the list changes and the comments in it stay; they are applied as one undo step.
     */
    async editAgentSkills(params: EditAgentSkillsRequest): Promise<EditAgentSkillsResponse> {
        try {
            const response = await StateMachine.langClient().editAgentSkills({
                filePath: params.filePath,
                agentName: params.agentName,
                line: params.line,
                add: params.add,
                remove: params.remove && {
                    kind: params.remove.kind, path: params.remove.path, source: params.remove.source,
                },
            });
            if (response?.errorMsg) {
                return { error: response.errorMsg };
            }
            if (!response?.textEdits) {
                return { error: "The language server returned no edits for the agent's skills" };
            }
            const edits = Object.values(response.textEdits).flat();
            if (edits.length > 0) {
                await updateSourceCode({ textEdits: response.textEdits, description: params.description, preformatted: true });
            }
            return { agentRange: response.agentRange };
        } catch (error) {
            return { error: (error as Error).message };
        }
    }

    /**
     * After a skill entry is removed, says when its folder is still in resources/ (so still packaged) and offers to move
     * it to the trash, unless code in the package still uses it. Returns at once; the notification waits on its own.
     */
    async notifyAgentSkillRemoved(params: AgentSkillRemovedRequest): Promise<void> {
        const pkg = findPackage(params.filePath);
        const dir = pkg && packagedLeftover(pkg, params.skill);
        if (!pkg || !dir) {
            return;
        }
        const openText = (file: string) => vscode.workspace.textDocuments
            .find((doc) => doc.uri.scheme === "file" && path.resolve(doc.uri.fsPath) === path.resolve(file))?.getText();
        const read = (file: string) => {
            try {
                return openText(file) ?? readFileSync(file, "utf8");
            } catch {
                return undefined;
            }
        };
        const stillUsed = () => skillFolderStillUsed(pkg, dir, packageBalSources(pkg, read));
        // The removal is sent before the file changes: until it lands, the entry would make the folder look used.
        await waitForEntryRemoval(() => read(params.filePath), params.skill.source);
        if (stillUsed()) {
            return;
        }
        const relative = path.relative(pkg.packagePath, dir).split(path.sep).join("/");
        void (async () => {
            const choice = await vscode.window.showInformationMessage(
                `Removed ${path.basename(dir)} from ${params.agentName}. Its folder, ${relative}, is still in resources/, ` +
                "so it's still packaged with the integration. Move it to the trash if no agent needs it.",
                MOVE_TO_TRASH, SHOW_IN_EXPLORER
            );
            if (choice === SHOW_IN_EXPLORER) {
                await vscode.commands.executeCommand("revealInExplorer", vscode.Uri.file(dir));
            } else if (choice === MOVE_TO_TRASH) {
                // The code may have changed while the notification was open.
                if (stillUsed()) {
                    vscode.window.showWarningMessage(`${relative} is used by the integration again, so it was kept.`);
                    return;
                }
                try {
                    await vscode.workspace.fs.delete(vscode.Uri.file(dir), { recursive: true, useTrash: true });
                } catch (error) {
                    vscode.window.showErrorMessage(`Couldn't move ${relative} to the trash: ${error instanceof Error ? error.message : String(error)}`);
                }
            }
        })();
    }

    async openAgentSkill(params: OpenAgentSkillRequest): Promise<void> {
        const target = openTarget(params.path, params.reveal);
        if (target.open) {
            await vscode.window.showTextDocument(vscode.Uri.file(target.open), { preview: false });
        } else if (target.reveal) {
            await vscode.commands.executeCommand("revealInExplorer", vscode.Uri.file(target.reveal));
        } else {
            vscode.window.showWarningMessage(target.error);
        }
    }
}
