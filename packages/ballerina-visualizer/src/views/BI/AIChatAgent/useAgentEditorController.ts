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


import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AgentNodeActions } from "@wso2/bi-diagram";
import { AgentSkillData, AgentUsage, EVENT_TYPE, Flow, FlowNode, MACHINE_VIEW, NodeMetadata, NodePosition, ProjectStructureArtifactResponse, SearchNodesQuery, ToolData, VisualizerLocation }
    from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { deleteA2aToolkit, deleteMcpToolkit, findFunctionByName } from "../FlowDiagram/utils";
import { createApprovalFunctionActions } from "./approvalFunctionActions";
import {
    AddingTool,
    DeletingTool,
    drawnFlowKey,
    drawsAgentTool,
    findAgentScopedNode as findAgentScopedNodeAt,
    findFlowNodeByModuleVarName,
    getWorkspaceAgentTools,
    isToolUsedByOtherAgent,
    keepIf,
    refreshAgentNodeLineRange,
    removeMcpServerFromAgentNode,
    removeToolFromAgentNode,
    resolveAgentNodePosition,
    serializeAgentToolsEdit,
    settleEntry,
    withCurrentAgentTools,
    withUndoGroup,
    writeAgentNode,
} from "./utils";
import { getExistingToolNames } from "./toolForm";
import { openAgentSkill, removeSkillFromAgent } from "./agentSkillsActions";
import { SkillEdit, agentNameOf } from "./agentSkillsEdit";

export type AgentEditorView =
    | "NONE" | "MEMORY" | "MEMORY_STORE" | "ADD_TOOL" | "NEW_TOOL_CUSTOM" | "NEW_TOOL_CONNECTION"
    | "NEW_TOOL_FUNCTION" | "USE_AGENT" | "NEW_TOOL_AGENT" | "NEW_TOOL_AGENT_FORM" | "NEW_TOOL_KNOWLEDGE_BASE"
    | "ADD_MCP" | "EDIT_MCP" | "ADD_A2A" | "EDIT_A2A"
    | "ADD_SKILL";

export interface AgentEditorHost {
    projectPath: string;
    filePath?: string;
    onModelSelect(node: FlowNode): void;
    onRefresh(position?: NodePosition): void | Promise<void>;
    onSelectionChange?(node?: FlowNode): void;
    onLoadingChange?(loading: boolean): void;
    // Tool deletions save in the background without the loading state; true while any are queued or saving.
    onBackgroundSaveChange?(saving: boolean): void;
    onChat?(node: FlowNode): void;
    onAddTrigger?(node: FlowNode): void;
    onDeleteTrigger?(usage: AgentUsage, node: FlowNode): void;
    onEditTrigger?(usage: AgentUsage, node: FlowNode): void;
    onTryTrigger?(usage: AgentUsage, node: FlowNode): void;
    resolveAgentNode?(node: FlowNode): FlowNode;
}

export interface AgentEditorController {
    view: AgentEditorView;
    projectPath: string;
    agentNode?: FlowNode;
    memoryNode?: FlowNode;
    memoryStoreNode?: FlowNode;
    memoryPropertyKey: string;
    selectedTool?: ToolData;
    selectedAgentName: string;
    diagramCallbacks: AgentNodeActions;
    openView(view: AgentEditorView): void;
    selectAgent(name: string): void;
    close(position?: NodePosition): void;
    // Closes after an Add Skill form saved: `added` are drawn pending until the refreshed model has them.
    // `keepOpen` leaves the panel open, for skills saved while others failed.
    closeAddingSkills(position?: NodePosition, added?: AgentSkillData[], keepOpen?: boolean): void;
    cancel(): void;
    back(): void;
    setBackHandler(handler: (() => void) | null): void;
    // Tool edits on their way to the source; hosts draw them over the model (drawToolEdits) until it catches up.
    deletingTools: DeletingTool[];
    addingTools: AddingTool[];
    // Hosts pass each flow they fetch, so a finished edit stops being drawn over the model once the source shows it.
    syncToolEdits(flow?: Flow): void;
    // Closes the panel and shows the tool at once; `save` runs in the tool-edit queue and returns the agent's position.
    addToolInBackground(tool: ToolData, save: () => Promise<NodePosition | undefined>): void;
    // Skill edits saved but not yet in the model; hosts draw them over it (drawSkillEdits) until the refresh ends.
    removingSkills: SkillEdit[];
    addingSkills: SkillEdit[];
}

type ToolEditOutcome = { ok: boolean; position?: NodePosition };

const memoryKeyOf = (node?: FlowNode): string =>
    (node?.metadata?.data as NodeMetadata)?.agentInfo?.memory?.propertyKey || "memory";

const memoryStoreNameOf = (node?: FlowNode): string | undefined =>
    (node?.metadata?.data as NodeMetadata)?.agentInfo?.memory?.presentation?.store?.name;

// A new model object rebuilds the canvas and closes any open menu, so an unchanged picture keeps the old object.
export function useStableFlow(flow: Flow | undefined, enabled = true): Flow | undefined {
    const ref = useRef<{ key: string; flow?: Flow }>({ key: "" });
    const key = useMemo(() => (enabled ? drawnFlowKey(flow) : ""), [enabled, flow]);
    if (enabled && ref.current.key !== key) {
        ref.current = { key, flow };
    }
    return enabled ? ref.current.flow : flow;
}

export function useAgentEditorController(host: AgentEditorHost): AgentEditorController {
    const { rpcClient } = useRpcContext();
    const approvalActions = useMemo(() => createApprovalFunctionActions(rpcClient), [rpcClient]);
    const [view, setView] = useState<AgentEditorView>("NONE");
    const [agentNode, setAgentNode] = useState<FlowNode>();
    const [memoryNode, setMemoryNode] = useState<FlowNode>();
    const [memoryStoreNode, setMemoryStoreNode] = useState<FlowNode>();
    const [selectedTool, setSelectedTool] = useState<ToolData>();
    const [selectedAgentName, setSelectedAgentName] = useState("");
    const [backOverride, setBackOverride] = useState<(() => void) | null>(null);
    const [deletingTools, setDeletingTools] = useState<DeletingTool[]>([]);
    const [addingTools, setAddingTools] = useState<AddingTool[]>([]);
    const [removingSkills, setRemovingSkills] = useState<SkillEdit[]>([]);
    const [addingSkills, setAddingSkills] = useState<SkillEdit[]>([]);
    const queuedEdits = useRef(0);
    const lastEditPosition = useRef<NodePosition>();
    // A save that finishes after the user opened another panel must not close that panel.
    const sessionRef = useRef(0);
    const [session, setSession] = useState(0);
    const startSession = useCallback(() => {
        sessionRef.current += 1;
        setSession(sessionRef.current);
    }, []);
    // A ref, since the diagram keeps the callbacks it was built with until the flow changes.
    const workspaceTools = useRef<Map<string, VisualizerLocation>>(new Map());
    useEffect(() => {
        const refresh = () => {
            void getWorkspaceAgentTools(rpcClient).then((tools) => { workspaceTools.current = tools; });
        };
        refresh();
        return rpcClient.onProjectContentUpdated(refresh);
    }, [rpcClient]);
    const isImportedTool = (tool: ToolData) => tool.name.includes(":");
    const activate = useCallback((node: FlowNode) => {
        setAgentNode(node);
        host.onSelectionChange?.(node);
    }, [host]);

    const setLoading = (loading: boolean) => host.onLoadingChange?.(loading);

    const resetView = useCallback(() => {
        setBackOverride(null);
        setView("NONE");
        setMemoryNode(undefined);
        setMemoryStoreNode(undefined);
        setSelectedTool(undefined);
        setSelectedAgentName("");
        setAgentNode(undefined);
        host.onSelectionChange?.(undefined);
        startSession();
    }, [host, startSession]);

    const close = useCallback((position?: NodePosition) => {
        if (session === sessionRef.current) {
            resetView();
        }
        void host.onRefresh(position);
    }, [resetView, host, session]);

    const closeAddingSkills = useCallback((position?: NodePosition, addedSkills: AgentSkillData[] = [], keepOpen = false) => {
        if (!keepOpen && session === sessionRef.current) {
            resetView();
        }
        // The refresh takes seconds, so the added skills show now; the refreshed model draws them for real.
        const added: SkillEdit[] = agentNode ? addedSkills.map((skill) => ({ agentName: agentNameOf(agentNode), skill })) : [];
        if (added.length > 0) {
            setAddingSkills((current) => [...current, ...added]);
        }
        void Promise.resolve(host.onRefresh(position))
            .catch((): undefined => undefined)
            .then(() => added.length > 0 && setAddingSkills((current) => current.filter((item) => !added.includes(item))));
    }, [agentNode, resetView, host, session]);

    const cancel = useCallback(() => {
        resetView();
    }, [resetView]);

    const resolveToolComponent = useCallback(async (toolName: string) => {
        const project = await rpcClient.getBIDiagramRpcClient().getProjectComponents();
        const found: any = project?.components ? findFunctionByName(project.components, toolName) : null;
        if (!found) {
            return null;
        }
        return {
            documentUri: found.filePath,
            lineRange: {
                fileName: found.filePath,
                startLine: { line: found.startLine, offset: found.startColumn },
                endLine: { line: found.endLine, offset: found.endColumn },
            },
        };
    }, [rpcClient]);

    const resolveToolFunction = useCallback(async (toolName: string, agentNode: FlowNode) => {
        const agentFileName = agentNode.codedata?.lineRange?.fileName || "agents.bal";
        const response = await rpcClient.getBIDiagramRpcClient().getFunctionNode({
            functionName: toolName,
            fileName: agentFileName,
            projectPath: host.projectPath,
        });
        const lineRange = response?.functionDefinition?.codedata?.lineRange;
        if (lineRange) {
            const { filePath: documentUri } = await rpcClient
                .getVisualizerRpcClient()
                .joinProjectPath({ segments: [lineRange.fileName] });
            return { documentUri, lineRange };
        }
        return resolveToolComponent(toolName);
    }, [host.projectPath, resolveToolComponent, rpcClient]);

    const findAgentScopedNode = useCallback((
        node: FlowNode, kind: SearchNodesQuery["kind"], name?: string
    ): Promise<FlowNode | undefined> => findAgentScopedNodeAt(rpcClient, node, kind, name, host.filePath),
    [host.filePath, rpcClient]);

    const selectMemory = useCallback(async (node: FlowNode) => {
        activate(node);
        const value = (node.properties as any)?.[memoryKeyOf(node)]?.value;
        setMemoryNode(await findAgentScopedNode(node, "MEMORY", typeof value === "string" ? value : undefined));
        setBackOverride(null);
        startSession();
        setView("MEMORY");
    }, [activate, findAgentScopedNode, startSession]);

    const selectMemoryStore = useCallback(async (node: FlowNode) => {
        activate(node);
        const store = await findAgentScopedNode(node, "SHORT_TERM_MEMORY_STORE", memoryStoreNameOf(node));
        if (!store) {
            console.error("Memory store declaration not found");
            return;
        }
        setMemoryStoreNode(store);
        setBackOverride(null);
        startSession();
        setView("MEMORY_STORE");
    }, [activate, findAgentScopedNode, startSession]);

    const deleteMemory = useCallback(async (node: FlowNode) => {
        activate(node);
        setLoading(true);
        let nextPosition: NodePosition | undefined;
        // After any queued tool deletions, and from the agent's tools as they are now, so none of them come back.
        await serializeAgentToolsEdit(async () => {
            try {
                await rpcClient.getVisualizerRpcClient().beginUndoGroup();
                const memoryKey = memoryKeyOf(node);
                const name = node.properties?.variable?.value as string;
                const memory = (node.properties as any)?.[memoryKey]?.value;
                const latest = await withCurrentAgentTools(node, rpcClient);
                const updated = structuredClone(latest.node);
                let deleteArtifacts: ProjectStructureArtifactResponse[] | undefined;
                if (typeof memory === "string" && memory.trim() && memory.trim() !== "()") {
                    const memoryVar = await findAgentScopedNode(node, "MEMORY", memory.trim());
                    if (memoryVar) {
                        const path = (await rpcClient.getVisualizerRpcClient().joinProjectPath({
                            segments: [memoryVar.codedata.lineRange.fileName],
                        })).filePath;
                        const response = await rpcClient.getBIDiagramRpcClient().deleteFlowNode({
                            filePath: path, flowNode: memoryVar,
                        });
                        deleteArtifacts = response?.artifacts;
                    }
                }
                if (deleteArtifacts || !latest.current) {
                    await refreshAgentNodeLineRange(updated, rpcClient, deleteArtifacts);
                }
                (updated.properties as any)[memoryKey].value = "()";
                const path = (await rpcClient.getVisualizerRpcClient().joinProjectPath({
                    segments: [updated.codedata.lineRange.fileName],
                })).filePath;
                const response = await rpcClient.getBIDiagramRpcClient().getSourceCode({ filePath: path, flowNode: updated });
                nextPosition = response?.artifacts?.find((artifact) => artifact.name === name)?.position
                    ?? await resolveAgentNodePosition(updated, rpcClient);
            } catch (error) {
                console.error("Failed to delete memory", error);
                await rpcClient.getCommonRpcClient().showErrorMessage({
                    message: "Failed to delete memory. The deletion may be partially applied.",
                });
            } finally {
                await rpcClient.getVisualizerRpcClient().endUndoGroup("Memory Deletion").catch((): undefined => undefined);
            }
        });
        setLoading(false);
        close(nextPosition);
    }, [activate, close, findAgentScopedNode, rpcClient]);

    const openTool = useCallback(async (tool: ToolData, node: FlowNode, form: boolean) => {
        if (!tool?.name) {
            return;
        }
        // The tool's flow keeps the agent too, so its Configure page can pass it on.
        const target = { view: form ? MACHINE_VIEW.AIAgentToolForm : MACHINE_VIEW.BIDiagram, agentMetadata: { agent: node } };
        if (isImportedTool(tool)) {
            const location = workspaceTools.current.get(tool.name);
            if (location) {
                await rpcClient.getVisualizerRpcClient().openView({
                    type: EVENT_TYPE.OPEN_VIEW,
                    location: { ...location, ...target },
                });
            }
            return;
        }
        const resolved = await resolveToolFunction(tool.name, node);
        if (!resolved) {
            return;
        }
        const toolPosition = {
            startLine: resolved.lineRange.startLine.line, startColumn: resolved.lineRange.startLine.offset,
            endLine: resolved.lineRange.endLine.line, endColumn: resolved.lineRange.endLine.offset,
        };
        await rpcClient.getVisualizerRpcClient().openView({
            type: EVENT_TYPE.OPEN_VIEW,
            location: {
                documentUri: resolved.documentUri,
                identifier: tool.name,
                position: toolPosition,
                ...target,
            },
        });
    }, [resolveToolFunction, rpcClient]);

    const deleteMcpVariableAndClass = useCallback((tool: ToolData) => deleteMcpToolkit(rpcClient, tool.name), [rpcClient]);

    // The canvas already shows the edit's outcome, so nothing waits on it; one refresh follows once the queue empties.
    const runToolEdit = useCallback((edit: () => Promise<ToolEditOutcome>, settle: (ok: boolean) => void) => {
        queuedEdits.current += 1;
        if (queuedEdits.current === 1) {
            host.onBackgroundSaveChange?.(true);
        }
        void serializeAgentToolsEdit(edit)
            .catch((): ToolEditOutcome => ({ ok: false }))
            .then(async ({ ok, position }) => {
                settle(ok);
                lastEditPosition.current = position ?? lastEditPosition.current;
                queuedEdits.current -= 1;
                if (queuedEdits.current > 0) {
                    return;
                }
                host.onBackgroundSaveChange?.(false);
                const refreshAt = lastEditPosition.current;
                lastEditPosition.current = undefined;
                const refreshed = host.onRefresh(refreshAt);
                if (refreshed) {
                    // The model now comes from the source, so settled edits need no more drawing over it.
                    await refreshed.catch((): undefined => undefined);
                    setDeletingTools((current) => current.filter((item) => !item.settled));
                    setAddingTools((current) => current.filter((item) => !item.settled));
                }
            });
    }, [host]);

    // Runs in the tool-list queue, so it reads the agent and the function as the previous edits left them.
    const removeToolFromSource = useCallback(async (
        tool: ToolData, node: FlowNode, approvalFunction?: string
    ): Promise<ToolEditOutcome> => {
        let nextPosition: NodePosition | undefined;
        try {
            await rpcClient.getVisualizerRpcClient().beginUndoGroup();
            if (tool.type?.includes("MCP Server")) {
                const latest = await withCurrentAgentTools(node, rpcClient);
                const updated = removeMcpServerFromAgentNode(latest.node, tool.name);
                if (updated) {
                    await writeAgentNode(updated, rpcClient);
                }
                await deleteMcpVariableAndClass(tool);
                // Deleting the toolkit class can drop an import above the agent and move it.
                return { ok: true, position: await resolveAgentNodePosition(node, rpcClient) };
            }
            if (tool.type === "A2A Agent") {
                const latest = await withCurrentAgentTools(node, rpcClient);
                const updated = await removeToolFromAgentNode(latest.node, tool.name);
                if (updated) {
                    await writeAgentNode(updated, rpcClient);
                }
                await deleteA2aToolkit(rpcClient, tool.name);
                // Deleting the toolkit can drop an import above the agent and move it.
                return { ok: true, position: await resolveAgentNodePosition(node, rpcClient) };
            }
            const agentVarName = node.properties?.variable?.value as string;
            const agentPosition = (artifacts?: ProjectStructureArtifactResponse[]) =>
                artifacts?.find((artifact) => artifact.name === agentVarName)?.position;
            // One read serves both the agent's current tool list and the check on the other agents below.
            const moduleNodes = (await rpcClient.getBIDiagramRpcClient().getModuleNodes()).flowModel;
            const latest = await withCurrentAgentTools(node, rpcClient, moduleNodes);
            const updated = await removeToolFromAgentNode(latest.node, tool.name);
            if (updated) {
                if (!latest.current) {
                    const current = await findFlowNodeByModuleVarName(agentVarName, rpcClient, moduleNodes);
                    if (current?.codedata?.lineRange) {
                        updated.codedata.lineRange = current.codedata.lineRange;
                    }
                }
                nextPosition = agentPosition((await writeAgentNode(updated, rpcClient))?.artifacts);
            }
            // Another agent may still list the tool; deleting its function would break that agent.
            const resolved = isToolUsedByOtherAgent(moduleNodes, agentVarName, tool.name)
                ? null
                : await resolveToolComponent(tool.name);
            if (resolved) {
                const response = await rpcClient.getBIDiagramRpcClient().deleteByComponentInfo({
                    filePath: resolved.documentUri,
                    component: {
                        name: tool.name, filePath: resolved.documentUri,
                        startLine: resolved.lineRange.startLine.line, startColumn: resolved.lineRange.startLine.offset,
                        endLine: resolved.lineRange.endLine.line, endColumn: resolved.lineRange.endLine.offset,
                        resources: [],
                    },
                });
                // Deleting the function can shift the agent, so only this edit's artifacts tell where it is now.
                nextPosition = agentPosition(response?.artifacts);
            }
            if (approvalFunction) {
                await approvalActions.deleteIfUnused(approvalFunction);
                // Deleting the approval function can move the agent, so the artifacts above no longer place it.
                nextPosition = undefined;
            }
            nextPosition ??= await resolveAgentNodePosition(node, rpcClient);
            return { ok: true, position: nextPosition };
        } catch (error) {
            console.error("Failed to delete tool", error);
            await rpcClient.getCommonRpcClient().showErrorMessage({
                message: `Failed to delete the tool ${tool.name}. The deletion may be partially applied.`,
            });
            return { ok: false };
        } finally {
            await rpcClient.getVisualizerRpcClient().endUndoGroup(`Tool Deletion - ${tool.name}`)
                .catch((): undefined => undefined);
        }
    }, [approvalActions, deleteMcpVariableAndClass, resolveToolComponent, rpcClient]);

    // The tool disappears at once and its edits queue up, so deleting several tools in a row never waits on a save.
    const deleteTool = useCallback(async (tool: ToolData, node: FlowNode, drawn?: FlowNode) => {
        // Read the tool's approval function before the tool's annotation goes away with it.
        const approvalFunction = tool.type?.includes("MCP Server") || tool.type === "A2A Agent" ? undefined : await approvalActions.approvalFunctionOfTool(
            tool.name, node.codedata?.lineRange?.fileName || "agents.bal", host.projectPath
        );
        // Deleting the tool also deletes its approval function, and any logic written in it, so ask first.
        if (approvalFunction) {
            const answer = await rpcClient.getCommonRpcClient().showInformationModal({
                message: `Delete ${tool.name}?`,
                detail: `Its approval function ${approvalFunction} is deleted too, unless another tool uses it.`,
                items: ["Delete"],
            });
            if (answer !== "Delete") {
                return;
            }
        }
        const entry: DeletingTool = {
            nodeId: drawn?.id,
            agentName: typeof node.properties?.variable?.value === "string" ? node.properties.variable.value : undefined,
            name: tool.name,
        };
        setDeletingTools((current) => [...current, entry]);
        if ((view === "EDIT_MCP" || view === "EDIT_A2A") && selectedTool?.name === tool.name) {
            resetView();
        }
        // A failed deletion leaves the tool in the source, so it shows again at once.
        runToolEdit(() => removeToolFromSource(tool, node, approvalFunction), (ok) => setDeletingTools(settleEntry(entry, ok)));
    }, [approvalActions, host.projectPath, removeToolFromSource, resetView, rpcClient, runToolEdit, selectedTool, view]);

    const addToolInBackground = useCallback((tool: ToolData, save: () => Promise<NodePosition | undefined>) => {
        const agentName = agentNode?.properties?.variable?.value;
        const entry: AddingTool = { agentName: typeof agentName === "string" ? agentName : undefined, name: tool.name, tool };
        setAddingTools((current) => [...current, entry]);
        resetView();
        const saveTool = async (): Promise<ToolEditOutcome> => {
            try {
                // The form checked the name against the source, which an earlier queued add may not have reached yet.
                if (agentNode && getExistingToolNames((await withCurrentAgentTools(agentNode, rpcClient)).node).includes(tool.name)) {
                    throw new Error("A tool with this name is already on the agent.");
                }
                return { ok: true, position: await withUndoGroup(rpcClient, save) };
            } catch (error) {
                console.error("Failed to add tool", error);
                await rpcClient.getCommonRpcClient().showErrorMessage({
                    message: `Failed to add the tool ${tool.name}. ${error instanceof Error ? error.message : ""}`.trim(),
                });
                return { ok: false };
            }
        };
        // A failed addition is not in the source, so it disappears at once.
        runToolEdit(saveTool, (ok) => setAddingTools(settleEntry(entry, ok)));
    }, [agentNode, resetView, rpcClient, runToolEdit]);

    const syncToolEdits = useCallback((flow?: Flow) => {
        setDeletingTools(keepIf((item: DeletingTool) => !item.settled || drawsAgentTool(flow, item)));
        setAddingTools(keepIf((item: AddingTool) => !item.settled || !drawsAgentTool(flow, item)));
    }, []);

    const resolve = useCallback(
        (node: FlowNode) => (host.resolveAgentNode ? host.resolveAgentNode(node) : node),
        [host]);

    const diagramCallbacks = useMemo<AgentNodeActions>(() => ({
        onModelSelect: (node) => { const n = resolve(node); activate(n); host.onModelSelect(n); },
        onAddTool: (node) => { setBackOverride(null); activate(resolve(node)); startSession(); setView("ADD_TOOL"); },
        onAddMcpServer: (node) => {
            setBackOverride(null); activate(resolve(node)); setSelectedTool(undefined); startSession(); setView("ADD_MCP");
        },
        onSelectTool: (tool, node) => void openTool(tool, resolve(node), true),
        onSelectMcpToolkit: (tool, node) => {
            setBackOverride(null); activate(resolve(node)); setSelectedTool(tool); startSession(); setView("EDIT_MCP");
        },
        onSelectA2aToolkit: (tool, node) => {
            setBackOverride(null); activate(resolve(node)); setSelectedTool(tool); startSession(); setView("EDIT_A2A");
        },
        onDeleteTool: (tool, node) => void deleteTool(tool, resolve(node), node),
        onAddSkill: (node) => { setBackOverride(null); activate(resolve(node)); startSession(); setView("ADD_SKILL"); },
        onOpenSkill: (skill, node) => {
            openAgentSkill(resolve(node), skill, rpcClient).catch((error) => console.error("Failed to open the skill", error));
        },
        onRemoveSkill: (skill, node) => {
            // Hidden at once; it shows again if the removal fails, and the refreshed model leaves it out for real.
            const agent = resolve(node);
            const entry: SkillEdit = { agentName: agentNameOf(agent), skill };
            setRemovingSkills((current) => [...current, entry]);
            removeSkillFromAgent(agent, skill, rpcClient)
                .then((position) => host.onRefresh(position))
                .catch((error) => {
                    console.error("Failed to remove the skill", error);
                    rpcClient.getCommonRpcClient().showErrorMessage({ message: `Couldn't remove the skill: ${error.message}` });
                })
                .finally(() => setRemovingSkills((current) => current.filter((item) => item !== entry)));
        },
        goToTool: (tool, node) => void openTool(tool, resolve(node), false),
        canOpenTool: (tool) => !isImportedTool(tool) || workspaceTools.current.has(tool.name),
        onSelectMemoryManager: (node) => void selectMemory(resolve(node)),
        onSelectMemoryStore: (node) => void selectMemoryStore(resolve(node)),
        onDeleteMemoryManager: (node) => void deleteMemory(resolve(node)),
        onChatWithAgent: host.onChat && ((node) => host.onChat(resolve(node))),
        onAddTrigger: host.onAddTrigger && ((node) => host.onAddTrigger(resolve(node))),
        onDeleteTrigger: host.onDeleteTrigger && ((usage, node) => host.onDeleteTrigger(usage, resolve(node))),
        onEditTrigger: host.onEditTrigger && ((usage, node) => host.onEditTrigger(usage, resolve(node))),
        onTryTrigger: host.onTryTrigger && ((usage, node) => host.onTryTrigger(usage, resolve(node))),
    }), [activate, deleteMemory, deleteTool, host, openTool, resolve, rpcClient, selectMemory, selectMemoryStore, startSession]);

    const setBackHandler = useCallback(
        (handler: (() => void) | null) => setBackOverride(() => handler),
        []
    );

    const back = () => {
        if (backOverride) {
            backOverride();
            return;
        }
        if (view === "NEW_TOOL_AGENT_FORM") {
            setView("NEW_TOOL_AGENT");
            return;
        }
        if (view === "NEW_TOOL_AGENT" || view === "ADD_A2A") {
            setView("USE_AGENT");
            return;
        }
        setView("ADD_TOOL");
    };

    const openView = useCallback((next: AgentEditorView) => {
        setBackOverride(null);
        setView(next);
    }, []);

    const selectAgent = (name: string) => {
        setBackOverride(null);
        setSelectedAgentName(name);
        setView("NEW_TOOL_AGENT_FORM");
    };

    return {
        view, projectPath: host.projectPath, agentNode, memoryNode, memoryStoreNode, memoryPropertyKey: memoryKeyOf(agentNode),
        selectedTool, selectedAgentName,
        diagramCallbacks,
        openView, selectAgent, close, closeAddingSkills, cancel, back, setBackHandler,
        deletingTools, addingTools, syncToolEdits, addToolInBackground,
        removingSkills, addingSkills,
    };
}
