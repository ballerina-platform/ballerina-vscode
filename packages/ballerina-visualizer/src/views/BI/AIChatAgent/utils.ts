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

import { AgentEventChannel, AgentKind, AgentToolData, AgentTriggerEdit, SCHEDULE_MODULE, AvailableNode, BISearchRequest, BISearchResponse, Category, CodeData, ConfigVariable, DIRECTORY_MAP, ELineRange, EVENT_TYPE, Flow, FlowNode, GET_DEFAULT_MODEL_PROVIDER, isAgentDeclarationNode, isSamePath, LinePosition, LineRange, MACHINE_VIEW, NodeKind, NodeMetadata, NodePosition, ProjectStructureArtifactResponse, Property, SearchKind, SearchNodesQuery, ToolData, ToolParameters, VisualizerLocation, AgentUsage, triggerScopeNoun } from "@wso2/ballerina-core";
import { BallerinaRpcClient } from "@wso2/ballerina-rpc-client";
import { deleteComponentAt, removeAgentTrigger, type TriggerDeletionChoice } from "../FocusFlowDiagram/agentUsages";
import { findDurableAgentBox } from "../FlowDiagram/durableAgentUsages";
import { FormField } from "@wso2/ballerina-side-panel";
import { cloneDeep } from "lodash";
import { URI, Utils } from "vscode-uri";
import { BALLERINA } from "../../../constants";
import { convertNodePropertyToFormField } from "../../../utils/bi";
import { debouncedUndoRedoManager } from "../../../utils/debouncedUndoRedo";
import { OAUTH_GROUP } from "./toolForm";

const KNOWN_AGENT_NAME_SUFFIXES = ["agent", "model"];

export const AI_WSO2_MODEL_PROVIDER = "wso2ModelProvider";

const WSO2_MODEL_PROVIDER_CODEDATA: CodeData = {
    node: "MODEL_PROVIDER",
    org: "ballerina",
    module: "ai",
    packageName: "ai",
    symbol: "getDefaultModelProvider",
};

const OPENAI_PROVIDER_CODEDATA: CodeData = {
    node: "CLASS_INIT",
    org: "ballerinax",
    module: "ai",
    packageName: "ai",
    object: "OpenAiProvider",
    symbol: "init",
};

export function toCamelCase(name: string): string {
    const words = name.trim().split(/[\s_]+/).filter(Boolean);
    if (words.length === 0) return "";
    const firstWord = words[0];
    const leadingUpper = firstWord.match(/^[A-Z]+/);
    let lowerFirst: string;
    if (leadingUpper && leadingUpper[0].length === firstWord.length) {
        lowerFirst = firstWord.toLowerCase();
    } else if (leadingUpper && leadingUpper[0].length > 1) {
        lowerFirst = leadingUpper[0].slice(0, -1).toLowerCase() + firstWord.slice(leadingUpper[0].length - 1);
    } else {
        lowerFirst = firstWord.charAt(0).toLowerCase() + firstWord.slice(1);
    }
    return lowerFirst + words.slice(1).map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join("");
}

export function toBaseName(name: string): string {
    const camel = toCamelCase(name);
    const lower = camel.toLowerCase();
    for (const suffix of KNOWN_AGENT_NAME_SUFFIXES) {
        if (lower.endsWith(suffix) && lower.length > suffix.length) {
            return camel.slice(0, -suffix.length);
        }
    }
    return camel;
}

export interface CreatedBuiltInAgent {
    agentVarName: string;
    modelVarName: string;
    baseName: string;
    usedDefaultModelProvider: boolean;
}

export const fetchAgentNodeTemplate = async (
    rpcClient: BallerinaRpcClient,
    projectPath: string,
    templateFilePath: string = projectPath,
    templatePosition?: LinePosition
): Promise<FlowNode> => {
    const aiModuleOrg = await getAiModuleOrg(rpcClient);
    const agentSearchResponse = await rpcClient.getBIDiagramRpcClient().search({
        filePath: projectPath,
        queryMap: { orgName: aiModuleOrg },
        searchKind: "AGENT",
    });
    const agentNode = agentSearchResponse?.categories?.[0]?.items?.[0] as AvailableNode | undefined;
    if (!agentNode) {
        throw new Error("No agent node found in search response");
    }
    return getNodeTemplate(rpcClient, agentNode.codedata, templateFilePath, templatePosition);
};

function refreshNodeLineRangeFromArtifacts(
    node: FlowNode,
    artifacts: ProjectStructureArtifactResponse[] | undefined,
    name: string
): void {
    const artifact = artifacts?.find((a) => a.name === name);
    if (!artifact?.position) {
        return;
    }
    node.codedata.lineRange.startLine.line = artifact.position.startLine;
    node.codedata.lineRange.startLine.offset = artifact.position.startColumn;
    node.codedata.lineRange.endLine.line = artifact.position.endLine;
    node.codedata.lineRange.endLine.offset = artifact.position.endColumn;
}

// Read after our own edit: updateSourceCode waits for the republished artifacts, so these positions are current.
const currentPackageAgents = async (rpcClient: BallerinaRpcClient): Promise<ProjectStructureArtifactResponse[]> => {
    const [{ projectPath }, structure] = await Promise.all([
        rpcClient.getVisualizerLocation(),
        rpcClient.getBIDiagramRpcClient().getProjectStructure(),
    ]);
    const project = structure?.projects?.find((p) => isSamePath(p.projectPath, projectPath));
    return project?.directoryMap?.[DIRECTORY_MAP.AGENT] ?? [];
};

export const refreshAgentNodeLineRange = async (
    agentNode: FlowNode,
    rpcClient: BallerinaRpcClient,
    artifacts?: ProjectStructureArtifactResponse[]
): Promise<void> => {
    const agentVarName = agentNode?.properties?.variable?.value;
    if (typeof agentVarName !== "string" || !agentNode.codedata?.lineRange) {
        return;
    }
    if (artifacts?.some((artifact) => artifact?.name === agentVarName && artifact.position)) {
        refreshNodeLineRangeFromArtifacts(agentNode, artifacts, agentVarName);
        return;
    }
    const refreshed = await findFlowNodeByModuleVarName(agentVarName, rpcClient);
    if (refreshed?.codedata?.lineRange) {
        agentNode.codedata.lineRange = refreshed.codedata.lineRange;
    }
};

export const resolveAgentNodePosition = async (
    agentNode: FlowNode,
    rpcClient: BallerinaRpcClient
): Promise<NodePosition | undefined> => {
    const agentVarName = agentNode?.properties?.variable?.value;
    if (typeof agentVarName !== "string") {
        return undefined;
    }
    const position = (await currentPackageAgents(rpcClient)).find((artifact) => artifact.name === agentVarName)?.position;
    if (position) {
        return position;
    }
    const range = (await findFlowNodeByModuleVarName(agentVarName, rpcClient))?.codedata?.lineRange;
    return range
        ? {
            startLine: range.startLine.line,
            startColumn: range.startLine.offset,
            endLine: range.endLine.line,
            endColumn: range.endLine.offset,
        }
        : undefined;
};

export interface CreatedBuiltInAgent {
    agentVarName: string;
    modelVarName: string;
    baseName: string;
    usedDefaultModelProvider: boolean;
}

export const ensureModelProvider = async (
    rpcClient: BallerinaRpcClient,
    projectPath: string,
    baseName: string
): Promise<{ modelVarName: string; usedDefaultModelProvider: boolean }> => {
    const aiModuleOrg = await getAiModuleOrg(rpcClient);
    const modelProviderCodedata = aiModuleOrg === BALLERINA ? WSO2_MODEL_PROVIDER_CODEDATA : OPENAI_PROVIDER_CODEDATA;
    let modelVarName: string;

    if (aiModuleOrg === BALLERINA) {
        modelVarName = AI_WSO2_MODEL_PROVIDER;
        const existingModelProviders = await rpcClient.getBIDiagramRpcClient().searchNodes({
            filePath: projectPath,
            query: { kind: "MODEL_PROVIDER" as NodeKind },
        });
        const existingProvider = existingModelProviders?.output?.find(
            (node) => String(node.properties?.variable?.value) === AI_WSO2_MODEL_PROVIDER
        );
        if (!existingProvider) {
            const modelNodeTemplate = await getNodeTemplate(rpcClient, modelProviderCodedata, projectPath);
            modelNodeTemplate.properties.variable.value = modelVarName;
            await rpcClient.getBIDiagramRpcClient().getSourceCode({ filePath: projectPath, flowNode: modelNodeTemplate });
        }
    } else {
        modelVarName = `${baseName}Model`;
        const modelNodeTemplate = await getNodeTemplate(rpcClient, modelProviderCodedata, projectPath);
        modelNodeTemplate.properties.variable.value = modelVarName;
        await rpcClient.getBIDiagramRpcClient().getSourceCode({ filePath: projectPath, flowNode: modelNodeTemplate });
    }

    return { modelVarName, usedDefaultModelProvider: modelProviderCodedata.symbol === GET_DEFAULT_MODEL_PROVIDER };
};

export const createBuiltInAgent = async (
    rpcClient: BallerinaRpcClient,
    projectPath: string,
    agentName: string
): Promise<CreatedBuiltInAgent> => {
    const baseName = toBaseName(agentName);
    const { modelVarName, usedDefaultModelProvider } = await ensureModelProvider(rpcClient, projectPath, baseName);

    const agentNodeTemplate = await fetchAgentNodeTemplate(rpcClient, projectPath);
    const agentVarName = `${baseName}Agent`;
    agentNodeTemplate.properties.role.value = agentName;
    agentNodeTemplate.properties.instructions.value = "";
    agentNodeTemplate.properties.model.value = modelVarName;
    agentNodeTemplate.properties.tools.value = "[]";
    agentNodeTemplate.properties.variable.value = agentVarName;
    await rpcClient.getBIDiagramRpcClient().getSourceCode({ filePath: projectPath, flowNode: agentNodeTemplate });

    return { agentVarName, modelVarName, baseName, usedDefaultModelProvider };
};

export const AGENT_ID_AUTH_CONFIG_ID: CodeData = {
    node: "AGENT_ID_AUTH_CONFIG" as any,
    org: "ballerina",
    module: "ai",
    packageName: "ai",
    symbol: "AgentIdAuthConfig",
};

export const fetchOAuthConfigProperties = async (
    rpcClient: BallerinaRpcClient,
    filePath: string,
    position: LinePosition = { line: 0, offset: 0 }
): Promise<{ key: string; property: Property }[]> => {
    try {
        const response = await rpcClient.getBIDiagramRpcClient().getNodeTemplate({
            position,
            filePath,
            id: AGENT_ID_AUTH_CONFIG_ID,
        });
        if (!response?.flowNode?.properties) return [];
        return Object.entries(response.flowNode.properties).map(([key, property]) => ({
            key,
            property: { ...property, optional: true, advanced: true } as Property,
        }));
    } catch (error) {
        console.error("Error fetching OAuth config properties:", error);
        return [];
    }
};

export function buildOAuthFields(entries: { key: string; property: Property }[]): FormField[] {
    return entries.map(({ key, property }) => ({
        ...convertNodePropertyToFormField(key, property),
        group: OAUTH_GROUP,
        advanced: false,
    }));
}

export const fetchAgentRunReturnType = async (
    rpcClient: BallerinaRpcClient,
    filePath: string,
    agentVarName: string,
    hostClassName?: string
): Promise<string> => {
    try {
        const response = await rpcClient.getBIDiagramRpcClient().getNodeTemplate({
            position: { line: 0, offset: 0 },
            filePath,
            id: {
                node: "AGENT_TOOL",
                data: {
                    toolKind: "AGENT_CALL",
                    agentVarName,
                    ...(hostClassName ? { hostClassName } : {}),
                },
            } as CodeData,
        });
        const value = (response?.flowNode?.properties as any)?.type?.value;
        return typeof value === "string" ? value.trim() : "";
    } catch (error) {
        console.error("Error resolving the agent run return type:", error);
        return "";
    }
};

export const getNodeTemplate = async (
    rpcClient: BallerinaRpcClient,
    codeData: CodeData,
    filePath: string,
    position: LinePosition = { line: 0, offset: 0 }
) => {
    const response = await rpcClient.getBIDiagramRpcClient().getNodeTemplate({
        position: position,
        filePath: filePath,
        id: codeData,
    });
    console.log(">>> get node template response", response);
    return response?.flowNode;
};

export const checkAiPackageVersionSupport = async (
    rpcClient: BallerinaRpcClient,
    projectPath: string,
    minVersion: string = "1.11.0"
): Promise<boolean> => {
    try {
        const response = await rpcClient.getAIAgentRpcClient().getPackageVersion({
            projectPath,
            org: "ballerina",
            packageName: "ai",
        });
        if (!response?.version) return false;
        const parts = response.version.split(".").map(Number);
        const minParts = minVersion.split(".").map(Number);
        for (let i = 0; i < Math.max(parts.length, minParts.length); i++) {
            if ((parts[i] || 0) > (minParts[i] || 0)) return true;
            if ((parts[i] || 0) < (minParts[i] || 0)) return false;
        }
        return true;
    } catch {
        return false;
    }
};

export const getAiModuleOrg = async (rpcClient: BallerinaRpcClient, nodeKind?: NodeKind) => {
    if (nodeKind && (nodeKind === "NP_FUNCTION" || nodeKind === "NP_FUNCTION_DEFINITION")) return BALLERINA;
    const visualizerContext = await rpcClient.getVisualizerLocation();
    const aiModuleOrgResponse = await rpcClient
        .getAIAgentRpcClient()
        .getAiModuleOrg({ projectPath: visualizerContext.projectPath });
    console.log(">>> agent org", aiModuleOrgResponse.orgName);
    return aiModuleOrgResponse.orgName;
}

const AI_COMPONENT_SEARCH_KINDS: SearchKind[] = [
    "MODEL_PROVIDER", "EMBEDDING_PROVIDER", "VECTOR_STORE", "CHUNKER", "DATA_LOADER", "SHORT_TERM_MEMORY_STORE",
    "KNOWLEDGE_BASE",
];

// Answers first with the components the LS already knows, then again with the list refreshed from Ballerina Central.
// onSlowLoad fires only when nothing is known locally, so callers show a loader just for the slow path.
export const searchAiComponents = async (
    rpcClient: BallerinaRpcClient,
    request: BISearchRequest,
    onResponse: (response: BISearchResponse, refreshing: boolean) => void,
    onSlowLoad?: () => void
): Promise<void> => {
    const diagramClient = rpcClient.getBIDiagramRpcClient();
    const cached = AI_COMPONENT_SEARCH_KINDS.includes(request.searchKind)
        ? await diagramClient.search({ ...request, queryMap: { ...request.queryMap, cachedOnly: "true" } })
        : undefined;
    if (cached?.categories?.some((category) => category.items?.length > 0)) {
        onResponse(cached, true);
    } else {
        onSlowLoad?.();
    }
    onResponse(await diagramClient.search(request), false);
};

export const getNPFilePath = async (rpcClient: BallerinaRpcClient) => {
    const visualizerContext = await rpcClient.getVisualizerLocation();
    // Create the NP file path
    const agentFilePath = Utils.joinPath(URI.file(visualizerContext.projectPath), "functions.bal").fsPath;
    return agentFilePath;
};

export const getMainFilePath = async (rpcClient: BallerinaRpcClient) => {
    // Get the main file path and update the node
    const visualizerContext = await rpcClient.getVisualizerLocation();
    // Create the main file path
    const mainFilePath = Utils.joinPath(URI.file(visualizerContext.projectPath), "main.bal").fsPath;
    return mainFilePath;
};

// A durable agent's role, model and capabilities are on the agent box of its declaration canvas.
export const findDurableAgent = async (name: string, rpcClient: BallerinaRpcClient): Promise<FlowNode | undefined> => {
    const artifact = (await currentPackageAgents(rpcClient))
        .find((agent) => agent.name === name && agent.kind === DIRECTORY_MAP.DURABLE_AGENT);
    const position = artifact?.position;
    if (!position) {
        return undefined;
    }
    const flow = (await rpcClient.getBIDiagramRpcClient().getFlowModel({
        filePath: artifact.path,
        startLine: { line: position.startLine, offset: position.startColumn },
        endLine: { line: position.endLine, offset: position.endColumn },
    }))?.flowModel;
    return findDurableAgentBox(flow);
};

export const findFlowNodeByModuleVarName = async (variableName: string, rpcClient: BallerinaRpcClient, moduleNodes?: Flow) => {
    try {
        const sanitizedVarName = variableName.trim().replace(/\n/g, "");

        // Get connections either from parameter or by fetching module nodes
        const nodeList = moduleNodes ?? (await rpcClient.getBIDiagramRpcClient().getModuleNodes()).flowModel;

        // Find the node with matching variable name
        let flowNode = nodeList?.connections.find((node) => {
            const value = node.properties?.variable?.value;
            return typeof value === "string" && value === sanitizedVarName;
        });

        // If not found in connections, search in variables
        if (!flowNode) {
            flowNode = nodeList?.variables.find((node) => {
                const value = node.properties?.variable?.value;
                return typeof value === "string" && value === sanitizedVarName;
            });
        }
        if (!flowNode) {
            console.error(`Flow node with variable name '${variableName}' not found`);
            return null;
        }

        return flowNode;
    } catch (error) {
        console.error("Error finding flow node by variable name:", error);
        return null;
    }
};

export const findFlowNode = async (
    rpcClient: BallerinaRpcClient,
    filePath: string,
    position?: LinePosition,
    query?: SearchNodesQuery
) => {
    try {
        const searchResult = await rpcClient.getBIDiagramRpcClient().searchNodes({
            filePath,
            position,
            query
        });

        if (!searchResult?.output?.length) {
            console.error("Flow node not found");
            return null;
        }

        return searchResult.output;
    } catch (error) {
        console.error("Error finding flow node:", error);
        return null;
    }
};

/** Scopes the search to `node`'s position so local variables and class fields resolve, not just module-level declarations. */
export const findAgentScopedNode = async (
    rpcClient: BallerinaRpcClient,
    node: FlowNode,
    kind: SearchNodesQuery["kind"],
    name?: string,
    fallbackFilePath?: string
): Promise<FlowNode | undefined> => {
    if (!name?.trim() || name.trim() === "()") {
        return undefined;
    }
    const fileName = node.codedata?.lineRange?.fileName;
    const filePath = fileName
        ? (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [fileName] })).filePath
        : fallbackFilePath;
    const nodes = await findFlowNode(rpcClient, filePath, node.codedata?.lineRange?.startLine, {
        kind, exactMatch: name.trim(),
    });
    return nodes?.[0];
};

// `fileName` may already be absolute (e.g. via ConnectionSelector's updateNodeLineRange); joining again would double the project prefix.
export const resolveFilePath = async (
    rpcClient: BallerinaRpcClient, fileName: string | undefined, fallback: string
): Promise<string> => {
    if (!fileName) return fallback;
    if (fileName.startsWith("/") || fileName.startsWith("\\\\") || /^[a-zA-Z]:[\\/]/.test(fileName)) {
        return fileName;
    }
    return (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [fileName] })).filePath;
};

export const findAgentNodeFromAgentCallNode = async (agentCallNode: FlowNode, rpcClient: BallerinaRpcClient) => {
    if (!agentCallNode || agentCallNode.codedata?.node !== "AGENT_CALL") {
        return null;
    }

    // Extract and validate agent name from connection property
    let agentName = agentCallNode.properties?.connection?.value;
    if (typeof agentName !== "string") {
        console.error("Agent connection value is not a string");
        return null;
    }

    // Resolve file path from agent call node location
    const fileName = agentCallNode.codedata?.lineRange?.fileName;
    if (!fileName) {
        console.error("File name not found in agent call node");
        return null;
    }

    const filePath = (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [fileName] })).filePath;

    // Extract line position for search context
    const startLine = agentCallNode.codedata?.lineRange?.startLine;
    const linePosition: LinePosition | undefined = startLine
        ? {
            line: startLine.line,
            offset: startLine.offset
        }
        : undefined;

    // Search for the agent node by name
    const query: SearchNodesQuery = {
        kind: "AGENT",
        exactMatch: agentName
    };

    const nodes = await findFlowNode(rpcClient, filePath, linePosition, query);
    console.log(">>> agent nodes found", { nodes });
    if (nodes && nodes.length > 0) {
        return nodes[0];
    }

    return;
};

export const resolveAgentLocation = async (
    agentRunNode: FlowNode,
    rpcClient: BallerinaRpcClient
): Promise<{ filePath: string; position: NodePosition; agentName: string } | null> => {
    const agentName = agentRunNode.properties?.connection?.value;
    const callSiteFile = agentRunNode.codedata?.lineRange?.fileName;
    if (typeof agentName !== "string" || !callSiteFile) return null;
    const visualizerRpc = rpcClient.getVisualizerRpcClient();
    const { filePath: callSitePath } = await visualizerRpc.joinProjectPath({ segments: [callSiteFile] });
    const nodes = await findFlowNode(rpcClient, callSitePath, agentRunNode.codedata?.lineRange?.startLine, {
        kind: "TYPED_AGENT",
        exactMatch: agentName,
    });
    const declRange = nodes?.[0]?.codedata?.lineRange;
    if (!declRange) return null;
    const { filePath: declPath } = await visualizerRpc.joinProjectPath({ segments: [declRange.fileName] });
    return {
        filePath: declPath,
        agentName,
        position: {
            startLine: declRange.startLine.line,
            startColumn: declRange.startLine.offset,
            endLine: declRange.endLine.line,
            endColumn: declRange.endLine.offset,
        },
    };
};

export const goToAgentFromRunNode = async (agentRunNode: FlowNode, rpcClient: BallerinaRpcClient) => {
    const location = await resolveAgentLocation(agentRunNode, rpcClient);
    if (!location) return;
    await rpcClient.getVisualizerRpcClient().openView({
        type: EVENT_TYPE.OPEN_VIEW,
        location: {
            documentUri: location.filePath,
            position: location.position,
        },
    });
};

export const goToAgent = async (node: FlowNode, rpcClient: BallerinaRpcClient) => {
    if (node.codedata?.node === "AGENT_CALL") {
        const agentNode = await findAgentNodeFromAgentCallNode(node, rpcClient);
        if (!agentNode) return;
        const declRange = agentNode.codedata?.lineRange;
        if (!declRange) return;
        const { filePath } = await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [declRange.fileName] });
        await rpcClient.getVisualizerRpcClient().openView({
            type: EVENT_TYPE.OPEN_VIEW,
            location: {
                documentUri: filePath,
                position: {
                    startLine: declRange.startLine.line,
                    startColumn: declRange.startLine.offset,
                    endLine: declRange.endLine.line,
                    endColumn: declRange.endLine.offset,
                },
            },
        });
    } else {
        return goToAgentFromRunNode(node, rpcClient);
    }
};

export const startAgentChat = (node: FlowNode, filePath: string, rpcClient: BallerinaRpcClient) => {
    const properties = node.properties as Record<string, { value?: unknown }> | undefined;
    const holder = isAgentDeclarationNode(node.codedata?.node)
        ? properties?.variable
        : properties?.connection;
    const agentVarName = typeof holder?.value === "string" ? holder.value.trim() : "";
    if (!agentVarName || !filePath) {
        console.error("Cannot start inline agent chat: missing agent variable name or file path");
        return;
    }
    rpcClient.getBIDiagramRpcClient().startInlineAgentChat({ agentVarName, filePath, agentNode: node });
};

export const startAddAgentTrigger = (node: FlowNode, rpcClient: BallerinaRpcClient) => {
    const agentVarName = agentVarNameOf(node);
    if (!agentVarName) {
        console.error("Cannot add an agent trigger: missing agent variable name");
        return;
    }
    const kind = agentKindOf(node);
    openAddAgentTrigger(rpcClient, agentVarName, kind === "durable" ? "ballerina" : node.codedata?.org, kind);
};

export const openServiceConfiguration = (rpcClient: BallerinaRpcClient, { documentUri, position }: AgentTriggerEdit) => {
    void rpcClient.getVisualizerRpcClient().openView({
        type: EVENT_TYPE.OPEN_VIEW,
        location: { view: MACHINE_VIEW.BIServiceConfigView, documentUri, position },
    });
};

// Asks for the form before opening the popup, so a schedule it cannot show goes straight to its configuration.
export const startEditAgentTrigger = async (node: FlowNode, usage: AgentUsage, rpcClient: BallerinaRpcClient) => {
    const agentName = agentVarNameOf(node);
    const listenerName = usage.trigger?.listeners?.[0]?.symbol ?? usage.label;
    if (!agentName || !listenerName) {
        console.error("Cannot edit an agent trigger: missing agent variable name or listener");
        return;
    }
    const agentKind = agentKindOf(node);
    const agentOrgName = agentKind === "durable" ? "ballerina" : node.codedata?.org;
    const edit: AgentTriggerEdit = {
        listenerName,
        documentUri: usage.trigger?.documentUri ?? usage.documentUri,
        position: usage.trigger?.position ?? usage.position,
    };
    const form = await rpcClient.getServiceDesignerRpcClient().getServiceInitModel({
        filePath: "", orgName: "ballerina", pkgName: SCHEDULE_MODULE, moduleName: SCHEDULE_MODULE,
        listenerName, agentName, agentOrgName, agentKind,
    }).catch((): undefined => undefined);
    if (form?.serviceInitModel) {
        openAddAgentTrigger(rpcClient, agentName, agentOrgName, agentKind, undefined, edit);
    } else {
        openServiceConfiguration(rpcClient, edit);
    }
};

export const startAddDurableEventTrigger = (node: FlowNode, event: ToolData, rpcClient: BallerinaRpcClient) => {
    const agentVarName = agentVarNameOf(node);
    if (!agentVarName || !event?.name) {
        console.error("Cannot add a data-event trigger: missing agent variable name or channel");
        return;
    }
    const declared = (event as { values?: Record<string, string> }).values;
    openAddAgentTrigger(rpcClient, agentVarName, "ballerina", "durable", {
        name: event.name,
        request: declared?.requestType,
        response: declared?.responseType,
    });
};

export const agentVarNameOf = (node: FlowNode): string => {
    if (agentKindOf(node) === "durable") {
        const agentName = (node.metadata?.data as { agentName?: string } | undefined)?.agentName;
        return typeof agentName === "string" ? agentName.trim() : "";
    }
    const properties = node.properties as Record<string, { value?: unknown }> | undefined;
    const holder = isAgentDeclarationNode(node.codedata?.node) ? properties?.variable : properties?.connection;
    return typeof holder?.value === "string" ? holder.value.trim() : "";
};

export const agentKindOf = (node: FlowNode): AgentKind | undefined =>
    node.codedata?.node === "DURABLE_AGENT_RUN" ? "durable" : undefined;

export const openAddAgentTrigger = (
    rpcClient: BallerinaRpcClient,
    agentName: string,
    agentOrgName?: string,
    agentKind?: AgentKind,
    agentEvent?: AgentEventChannel,
    editTrigger?: AgentTriggerEdit
) => {
    void rpcClient.getVisualizerRpcClient().openView({
        type: EVENT_TYPE.OPEN_VIEW,
        isPopup: true,
        location: {
            view: MACHINE_VIEW.BIAddAgentTrigger,
            artifactInfo: { agentName, agentOrgName, agentKind, agentEvent, editTrigger },
        },
    });
};

export const resolveAgentDefinitionLocation = async (
    instanceNode: FlowNode,
    rpcClient: BallerinaRpcClient
): Promise<VisualizerLocation | undefined> => {
    const className = instanceNode?.codedata?.object;
    if (!className) return undefined;
    const moduleName = instanceNode?.codedata?.module;
    const structure = await rpcClient.getBIDiagramRpcClient().getProjectStructure();
    for (const project of structure?.projects ?? []) {
        const defs = project.directoryMap?.[DIRECTORY_MAP.AGENT_DEFINITION] ?? [];
        const match =
            defs.find((a) => a.name === className && (!moduleName || !a.moduleName || a.moduleName === moduleName)) ??
            defs.find((a) => a.name === className);
        if (match?.path && match.position) {
            return {
                view: MACHINE_VIEW.AgentDefinitionDesigner,
                documentUri: match.path,
                position: match.position,
                projectPath: project.projectPath,
                identifier: match.name,
                artifactType: DIRECTORY_MAP.AGENT_DEFINITION,
            };
        }
    }
    return undefined;
};

// Keyed like `toAgentToolReference`: `<last segment of the package name>:<tool>`; artifacts come only from default modules.
export const getWorkspaceAgentTools = async (rpcClient: BallerinaRpcClient): Promise<Map<string, VisualizerLocation>> => {
    const structure = await rpcClient.getBIDiagramRpcClient().getProjectStructure();
    const tools = new Map<string, VisualizerLocation>();
    for (const project of structure?.projects ?? []) {
        const prefix = project.projectName.split(".").pop();
        for (const tool of project.directoryMap?.[DIRECTORY_MAP.AGENT_TOOL] ?? []) {
            tools.set(`${prefix}:${tool.name}`, {
                documentUri: tool.path,
                position: tool.position,
                projectPath: project.projectPath,
                identifier: tool.name,
            });
        }
    }
    return tools;
};

export const goToAgentDefinitionFromInstance = async (instanceNode: FlowNode, rpcClient: BallerinaRpcClient) => {
    const location = await resolveAgentDefinitionLocation(instanceNode, rpcClient);
    if (!location) return;
    await rpcClient.getVisualizerRpcClient().openView({ type: EVENT_TYPE.OPEN_VIEW, location });
};

export const removeToolFromAgentNode = async (agentNode: FlowNode, toolName: string) => {
    if (!agentNode || agentNode.codedata?.node !== "AGENT") return null;
    // clone the node to avoid modifying the original
    const updatedAgentNode = cloneDeep(agentNode);
    let toolsValue = updatedAgentNode.properties.tools.value;
    // remove new lines from the tools value
    if (typeof toolsValue === "string") {
        toolsValue = toolsValue.replace(/\n/g, "");
    }
    // Remove the tools from the tools array
    if (typeof toolsValue === "string") {
        const toolsArray = parseToolsString(toolsValue);
        if (toolsArray.length > 0) {
            // Remove the tool
            const existingTools = toolsArray.filter((t) => t !== toolName);
            // Update the tools value
            toolsValue = existingTools.length === 1 ? `[${existingTools[0]}]` : `[${existingTools.join(", ")}]`;
        } else {
            toolsValue = `[]`;
        }
    } else if (Array.isArray(toolsValue)) {
        toolsValue = (toolsValue as Property[]).filter((tool: any) => tool.value !== toolName);
    } else {
        console.error("Tools value is not a string or array", toolsValue);
        return agentNode;
    }
    // update the node
    updatedAgentNode.properties.tools.value = toolsValue;
    updatedAgentNode.codedata.isNew = false;
    return updatedAgentNode;
};

export const removeMcpServerFromAgentNode = (agentNode: FlowNode, toolkitNameToRemove: string) => {
    if (!agentNode || agentNode.codedata?.node !== "AGENT") return null;

    const updatedAgentNode = cloneDeep(agentNode);
    let toolsValue = updatedAgentNode.properties.tools.value;

    if (Array.isArray(toolsValue)) {
        const pattern = new RegExp(`name:\\s*"${toolkitNameToRemove}"`);
        toolsValue = (toolsValue as Property[]).filter(
            (tool: any) => !pattern.test(tool.value) && tool.value !== toolkitNameToRemove
        );
    } else {
        console.error("Tools value is not an array", toolsValue);
        return agentNode;
    }

    updatedAgentNode.properties.tools.value = toolsValue;
    return updatedAgentNode;
};

let agentToolsEdits: Promise<unknown> = Promise.resolve();

// Each edit writes back the whole tool list, so two in flight would drop each other's tool.
export const serializeAgentToolsEdit = <T>(edit: () => Promise<T>): Promise<T> => {
    const run = agentToolsEdits.then(edit, edit);
    agentToolsEdits = run.then((): undefined => undefined, (): undefined => undefined);
    debouncedUndoRedoManager.waitFor(run);
    return run;
};

// Everything `edit` writes becomes one undo step.
export const withUndoGroup = async <T>(rpcClient: BallerinaRpcClient, edit: () => Promise<T>, description?: string): Promise<T> => {
    await rpcClient.getVisualizerRpcClient().beginUndoGroup();
    try {
        return await edit();
    } finally {
        await rpcClient.getVisualizerRpcClient().endUndoGroup(description).catch((): undefined => undefined);
    }
};

// A queued edit's entry once saved: marked settled, or dropped at once when the save failed.
export const settleEntry = <T extends { settled?: boolean }>(entry: T, ok: boolean) => (current: T[]): T[] =>
    ok ? current.map((item) => (item === entry ? { ...item, settled: true } : item)) : current.filter((item) => item !== entry);

// The same array when nothing is dropped, so the state does not change.
export const keepIf = <T>(keep: (item: T) => boolean) => (current: T[]): T[] => {
    const kept = current.filter(keep);
    return kept.length === current.length ? current : kept;
};

const allNodes = (nodes: FlowNode[] = []): FlowNode[] =>
    nodes.flatMap((node) => [node, ...(node.branches ?? []).flatMap((branch) => allNodes(branch.children))]);

// A local agent is no module variable, so it is read from the flow of the function that declares it.
const findLocalAgent = async (agentNode: FlowNode, name: string, rpcClient: BallerinaRpcClient) => {
    const range = agentNode.codedata?.lineRange;
    if (!range?.fileName) {
        return undefined;
    }
    const { filePath } = await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [range.fileName] });
    const fn = await rpcClient.getBIDiagramRpcClient().getEnclosedFunction({ filePath, position: range.startLine });
    if (!fn?.startLine) {
        return undefined;
    }
    const flow = (await rpcClient.getBIDiagramRpcClient().getFlowModel({
        filePath, startLine: fn.startLine, endLine: fn.endLine,
    }))?.flowModel;
    return allNodes(flow?.nodes)
        .find((candidate) => candidate.codedata?.node === "AGENT" && candidate.properties?.variable?.value === name);
};

// A panel's agent copy dates from when it opened, so it misses tools saved since.
export const withCurrentAgentTools = async (
    agentNode: FlowNode,
    rpcClient: BallerinaRpcClient,
    moduleNodes?: Flow
): Promise<{ node: FlowNode; current: boolean }> => {
    const node = cloneDeep(agentNode);
    const agentVarName = node?.properties?.variable?.value;
    if (typeof agentVarName !== "string" || !agentVarName) {
        return { node, current: false };
    }
    const latest = await findFlowNodeByModuleVarName(agentVarName, rpcClient, moduleNodes)
        ?? await findLocalAgent(node, agentVarName, rpcClient);
    if (latest?.codedata?.node !== "AGENT" || !latest.properties?.tools || !node.properties?.tools) {
        return { node, current: false };
    }
    node.properties.tools.value = cloneDeep(latest.properties.tools.value);
    if (latest.codedata.lineRange) {
        node.codedata.lineRange = latest.codedata.lineRange;
    }
    return { node, current: true };
};

// A tool whose deletion is queued or saving; `settled` once its edits are in the source.
export type DeletingTool = { nodeId?: string; agentName?: string; name: string; settled?: boolean };

// A tool whose addition is queued or saving, drawn as `tool` (pending) until the source has it.
export type AddingTool = DeletingTool & { tool: ToolData };

const drawsAgent = (node: FlowNode, entry: DeletingTool) =>
    (entry.nodeId !== undefined && node.id === entry.nodeId)
    || (entry.agentName !== undefined && node.codedata?.node === "AGENT" && node.properties?.variable?.value === entry.agentName);

// The flow drawn without the tools being deleted, so a deletion shows at once while its edits wait their turn.
export const hideDeletingTools = (flow: Flow | undefined, deleting: DeletingTool[]): Flow | undefined => {
    if (!flow || deleting.length === 0) {
        return flow;
    }
    const strip = (node: FlowNode): FlowNode => {
        const data = node.metadata?.data as NodeMetadata | undefined;
        const tools = data?.agentInfo?.tools;
        const hidden = deleting.filter((entry) => drawsAgent(node, entry)).map((entry) => entry.name);
        const stripped = hidden.length > 0 && tools?.some((tool) => hidden.includes(tool.name))
            ? {
                ...node,
                metadata: {
                    ...node.metadata,
                    data: { ...data, agentInfo: { ...data.agentInfo, tools: tools.filter((tool) => !hidden.includes(tool.name)) } },
                },
            } as FlowNode
            : node;
        return stripped.branches?.length
            ? { ...stripped, branches: stripped.branches.map((branch) => ({ ...branch, children: branch.children?.map(strip) })) }
            : stripped;
    };
    return { ...flow, nodes: flow.nodes?.map(strip), connections: flow.connections?.map(strip) };
};

// What the canvas draws; tools are drawn from metadata, so the tools property and the declaration's source are left out.
export const drawnFlowKey = (flow: Flow | undefined): string =>
    JSON.stringify(flow ?? null, (key, value) =>
        key === "animateUsages" || key === "sourceCode" || (key === "tools" && value && !Array.isArray(value))
            ? undefined : value);

// The flow drawn with tools still being added: each shows on its agent, dimmed, until the source has the real one.
export const showAddingTools = (flow: Flow | undefined, adding: AddingTool[]): Flow | undefined => {
    if (!flow || adding.length === 0) {
        return flow;
    }
    const add = (node: FlowNode): FlowNode => {
        const data = node.metadata?.data as NodeMetadata | undefined;
        const tools = data?.agentInfo?.tools ?? [];
        const missing = adding
            .filter((entry) => drawsAgent(node, entry) && !tools.some((tool) => tool.name === entry.name))
            .map((entry) => ({ ...entry.tool, name: entry.name, pending: true }));
        const added = missing.length > 0 && data?.agentInfo
            ? {
                ...node,
                metadata: { ...node.metadata, data: { ...data, agentInfo: { ...data.agentInfo, tools: [...tools, ...missing] } } },
            } as FlowNode
            : node;
        return added.branches?.length
            ? { ...added, branches: added.branches.map((branch) => ({ ...branch, children: branch.children?.map(add) })) }
            : added;
    };
    return { ...flow, nodes: flow.nodes?.map(add) };
};

// The flow with the tool edits that have not reached the source yet: deletions hidden, additions shown pending.
export const drawToolEdits = (flow: Flow | undefined, deleting: DeletingTool[], adding: AddingTool[]): Flow | undefined =>
    showAddingTools(hideDeletingTools(flow, deleting), adding);

// Whether a fetched flow draws the tool on its agent; ends a settled deletion (false) or addition (true).
export const drawsAgentTool = (flow: Flow | undefined, entry: DeletingTool): boolean =>
    allNodes(flow?.nodes).some((node) => drawsAgent(node, entry)
        && ((node.metadata?.data as NodeMetadata | undefined)?.agentInfo?.tools ?? []).some((tool) => tool.name === entry.name));

// Keeps the agent's current tools unless this edit changed them, so a stale form never brings back a deleted tool.
export const saveAgentDeclaration = <T>(
    edited: FlowNode,
    startedFrom: FlowNode | undefined,
    rpcClient: BallerinaRpcClient,
    write: (node: FlowNode) => Promise<T>
): Promise<T> =>
    serializeAgentToolsEdit(async () => {
        const editedTools = String(edited?.properties?.tools?.value ?? "");
        const startedTools = String(startedFrom?.properties?.tools?.value ?? "");
        if (edited?.codedata?.node !== "AGENT" || (startedFrom && editedTools !== startedTools)) {
            return write(edited);
        }
        const { node } = await withCurrentAgentTools(edited, rpcClient);
        return write(node);
    });

export const saveToolOnAgent = (
    agentNode: FlowNode,
    toolName: string,
    rpcClient: BallerinaRpcClient,
    artifacts?: ProjectStructureArtifactResponse[],
    imports?: Record<string, string>
): Promise<FlowNode | null> =>
    serializeAgentToolsEdit(() => addToolToCurrentAgent(agentNode, toolName, rpcClient, artifacts, imports));

// saveToolOnAgent's edit, for code that already runs in the tool-list queue.
export const addToolToCurrentAgent = async (
    agentNode: FlowNode,
    toolName: string,
    rpcClient: BallerinaRpcClient,
    artifacts?: ProjectStructureArtifactResponse[],
    imports?: Record<string, string>
): Promise<FlowNode | null> => {
    const { node, current } = await withCurrentAgentTools(agentNode, rpcClient);
    return addToolToReadAgent(node, toolName, rpcClient, artifacts, !current, imports);
};

// For an agent read earlier in the same queued edit: only the edit whose `artifacts` are given can have moved it.
export const addToolToReadAgent = async (
    agentNode: FlowNode,
    toolName: string,
    rpcClient: BallerinaRpcClient,
    artifacts?: ProjectStructureArtifactResponse[],
    refresh = true,
    imports?: Record<string, string>
): Promise<FlowNode | null> => {
    const updatedAgentNode = await addToolToAgentNode(agentNode, toolName, imports);
    if (!updatedAgentNode) {
        return null;
    }
    if (refresh) {
        await refreshAgentNodeLineRange(updatedAgentNode, rpcClient, artifacts);
    }
    await writeAgentNode(updatedAgentNode, rpcClient);
    return updatedAgentNode;
};

export const writeAgentNode = async (agentNode: FlowNode, rpcClient: BallerinaRpcClient) => {
    const { filePath } = await rpcClient.getVisualizerRpcClient().joinProjectPath({
        segments: [agentNode.codedata.lineRange.fileName],
    });
    const response = await rpcClient.getBIDiagramRpcClient().getSourceCode({ filePath, flowNode: agentNode });
    if (response?.error) {
        throw new Error(response.error);
    }
    return response;
};

export const toAgentToolReference = (codedata: CodeData): { toolName: string; imports?: Record<string, string> } => {
    if (codedata.data?.moduleRelation === "CURRENT_MODULE") {
        return { toolName: codedata.symbol };
    }
    const prefix = codedata.module.split(".").pop();
    return { toolName: `${prefix}:${codedata.symbol}`, imports: { [prefix]: `${codedata.org}/${codedata.module}` } };
};

// Agent tools show the tool icon; empty packages and the "(Current Integration)" suffix, which adds "Create Function", are dropped.
export const toAgentToolsCategory = (category: Category): Category => ({
    ...category,
    metadata: { ...category.metadata, label: category.metadata.label.replace(/ \(Current Integration\)$/i, "") },
    items: category.items
        .map((item) => "codedata" in item
            ? { ...item, metadata: { ...item.metadata, icon: "bi-wrench" } }
            : toAgentToolsCategory(item as Category))
        .filter((item) => "codedata" in item || (item as Category).items.length > 0),
});

export const addToolToAgentNode = async (agentNode: FlowNode, toolName: string, imports?: Record<string, string>) => {
    if (!agentNode || agentNode.codedata?.node !== "AGENT") return null;
    // clone the node to avoid modifying the original
    const updatedAgentNode = cloneDeep(agentNode);
    let toolsValue = updatedAgentNode.properties.tools.value;
    if (toolsValue == undefined) {
        toolsValue = [];
    }
    if (typeof toolsValue === "string") {
        const toolsArray = parseToolsString(toolsValue);
        if (toolsArray.length > 0) {
            // Add the tool if not exists
            if (!toolsArray.includes(toolName)) {
                toolsArray.push(toolName);
            }
            // Update the tools value
            toolsValue = toolsArray.length === 1 ? `[${toolsArray[0]}]` : `[${toolsArray.join(", ")}]`;
        } else {
            toolsValue = `[${toolName}]`;
        }
    } else if (Array.isArray(toolsValue)) {
        // Check if the tool already exists in the array
        const toolExists = toolsValue.some((tool: any) => tool.value === toolName);
        if (!toolExists) {
            (toolsValue as Property[]).push({
                metadata: {
                    label: toolName,
                    description: "",
                },
                value: toolName,
                optional: false,
                editable: false
            });
        }
    } else {
        console.error("Tools value is not a string or array", toolsValue);
        return agentNode;
    }
    updatedAgentNode.properties.tools.value = toolsValue;
    if (imports) {
        updatedAgentNode.properties.tools.imports = { ...updatedAgentNode.properties.tools.imports, ...imports };
    }
    updatedAgentNode.codedata.isNew = false;
    return updatedAgentNode;
};

export interface AgentToolHostClass {
    className: string;
    filePath: string;
}

type WrappedNodeToolData = Extract<AgentToolData, { node: FlowNode }>;

export function buildAgentToolNode(wrappedNode: FlowNode, toolName: string, description: string, connection: string,
    toolParameters?: ToolParameters, hostClass?: AgentToolHostClass, includeContext = false): FlowNode {
    const auth = wrappedNode.codedata.data?.auth;
    const requiresApproval = wrappedNode.codedata.data?.requiresApproval;
    const generateApprovalFunction = wrappedNode.codedata.data?.generateApprovalFunction;
    const data = {
        description,
        includeContext,
        ...(typeof auth === "string" ? { auth } : {}),
        ...(requiresApproval !== undefined ? { requiresApproval } : {}),
        ...(generateApprovalFunction !== undefined ? { generateApprovalFunction } : {}),
        ...(hostClass ? { hostClassName: hostClass.className, filePath: hostClass.filePath } : {}),
    } as WrappedNodeToolData;
    // Set one by one: a literal holding both keys reads as a client configuration to the code scan.
    data.node = wrappedNode;
    data.connection = connection;
    return createAgentToolNode(toolName, data, toolParameters ? { parameters: toolParameters } : {});
}

export function buildAgentCallToolNode(toolName: string, agentVarName: string, includeContext: boolean,
    description: string, hostClass?: AgentToolHostClass, agentReceiver?: string,
    returnType?: string,
    approvalData?: { requiresApproval?: string; generateApprovalFunction?: string }): FlowNode {
    const data: AgentToolData = {
        toolKind: "AGENT_CALL",
        agentVarName,
        includeContext,
        description,
        ...(returnType?.trim() ? { returnType: returnType.trim() } : {}),
        ...(agentReceiver ? { agentReceiver } : {}),
        ...(hostClass ? { hostClassName: hostClass.className, filePath: hostClass.filePath } : {}),
        ...(approvalData ?? {}),
    };
    return createAgentToolNode(toolName, data);
}

function createAgentToolNode(toolName: string, data: AgentToolData,
    extraProperties: FlowNode["properties"] = {}): FlowNode {
    return {
        id: "0",
        metadata: { label: "Agent Tool", description: "" },
        codedata: { node: "AGENT_TOOL", isNew: true, data },
        properties: {
            functionName: {
                metadata: { label: "Name", description: "Name of the tool" },
                valueType: "IDENTIFIER",
                value: toolName,
                optional: false,
                editable: true,
                advanced: false,
            } as Property,
            ...extraProperties,
        },
        branches: [],
        returning: false,
    };
}

export interface McpServerConfig {
    name: string;
    serviceUrl: string;
    configs: Record<string, string>;
    toolSelection: string;
    selectedTools: string[];
};

export const updateMcpServerToAgentNode = async (
    agentNode: FlowNode,
    toolConfig: McpServerConfig,
    originalToolName: string
) => {
    if (!agentNode || agentNode.codedata?.node !== "AGENT") return null;

    const updatedAgentNode = cloneDeep(agentNode);
    let toolsValue = updatedAgentNode.properties.tools.value;

    // Prepare the new tool string based on tool selection
    let newToolString;
    if (toolConfig.toolSelection.includes("Selected")) {
        const toolsString = toolConfig.selectedTools.map(tool => `"${tool}"`).join(", ");
        newToolString = `check new ai:McpToolKit("${toolConfig.serviceUrl}", permittedTools = [${toolsString}], info = {name: "${toolConfig.name}", version: ""})`;
    } else {
        newToolString = `check new ai:McpToolKit("${toolConfig.serviceUrl}", permittedTools = (), info = {name: "${toolConfig.name}", version: ""})`;
    }

    if (typeof toolsValue === "string") {
        // Fixed regex pattern that matches only the specific McpToolKit with the target name
        const pattern = new RegExp(
            `check new ai:McpToolKit\\([^}]*name:\\s*"${originalToolName}"[^}]*\\}\\)`,
            'g'
        );

        if (pattern.test(toolsValue)) {
            // Reset lastIndex before replace
            pattern.lastIndex = 0;
            toolsValue = toolsValue.replace(pattern, newToolString);
        } else {
            const trimmedValue = toolsValue.trim();
            const isWrappedInBrackets = trimmedValue.startsWith('[') && trimmedValue.endsWith(']');
            const innerContent = isWrappedInBrackets
                ? trimmedValue.slice(1, -1).trim()
                : trimmedValue;
            toolsValue = innerContent
                ? `[${innerContent}, ${newToolString}]`
                : `[${newToolString}]`;
        }
    } else if (Array.isArray(toolsValue)) {
        const pattern = new RegExp(`name:\\s*"${originalToolName}"`);
        const index = (toolsValue as Property[]).findIndex((tool: any) => pattern.test(tool.value));
        if (index !== -1) {
            (toolsValue as Property[])[index] = {
                ...(toolsValue as Property[])[index],
                value: newToolString,
            };
        } else {
            (toolsValue as Property[]).push({
                metadata: {
                    label: toolConfig.name,
                    description: "",
                },
                value: newToolString,
                optional: false,
                editable: false,
            });
        }
    } else {
        console.error("Tools value is not a string or array", toolsValue);
        return agentNode;
    }

    updatedAgentNode.properties.tools.value = toolsValue;
    updatedAgentNode.codedata.isNew = false;

    console.log(">>> Final updated tools value", toolsValue);
    return updatedAgentNode;
};

export const addMcpServerToAgentNode = async (agentNode: FlowNode, toolConfig: McpServerConfig) => {
    if (!agentNode || agentNode.codedata?.node !== "AGENT") return null;
    // clone the node to avoid modifying the original
    const updatedAgentNode = cloneDeep(agentNode);
    let toolsValue = updatedAgentNode.properties.tools.value;
    // remove new lines and normalize whitespace from the tools value

    console.log(">>> add tools", toolConfig);
    const toolsString = toolConfig.selectedTools.map(tool => `"${tool}"`).join(", ");
    let toolString = `check new ai:McpToolKit("${toolConfig.serviceUrl}", permittedTools = (), info = {name: "${toolConfig.name}", version: ""})`;
    if (toolConfig.toolSelection.includes("Selected")) {
        toolString = `check new ai:McpToolKit("${toolConfig.serviceUrl}", permittedTools = [${toolsString}], info = {name: "${toolConfig.name}", version: ""})`;
    }
    if (typeof toolsValue === "string") {
        const toolsArray = parseToolsString(toolsValue);
        if (toolsArray.length > 0) {
            // Add the tool if not exists
            if (!toolsArray.includes(toolString)) {
                toolsArray.push(toolString);
            }
            // Update the tools value
            toolsValue = toolsArray.length === 1 ? `[${toolsArray[0]}]` : `[${toolsArray.join(", ")}]`;
        } else {
            toolsValue = `[${toolString}]`;
        }
    } else if (Array.isArray(toolsValue)) {
        const toolExists = (toolsValue as Property[]).some((tool: any) => tool.value === toolString);
        if (!toolExists) {
            (toolsValue as Property[]).push({
                metadata: {
                    label: toolConfig.name,
                    description: "",
                },
                value: toolString,
                optional: false,
                editable: false,
            });
        }
    } else {
        console.error("Tools value is not a string or array", toolsValue);
        return agentNode;
    }
    // update the node
    updatedAgentNode.properties.tools.value = toolsValue;
    updatedAgentNode.codedata.isNew = false;
    return updatedAgentNode;
};

// remove agent node, model node when removing ag
export const removeAgentNode = async (agentCallNode: FlowNode, rpcClient: BallerinaRpcClient): Promise<boolean> => {
    if (!agentCallNode || agentCallNode.codedata?.node !== "AGENT_CALL") return false;
    try {
        // get agent node
        const agentNode = await findAgentNodeFromAgentCallNode(agentCallNode, rpcClient);
        if (!agentNode) {
            console.error("Agent node not found", agentCallNode);
            return false;
        }

        // get file path
        const agentFileName = agentNode.codedata.lineRange.fileName;
        const agentFilePath = (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [agentFileName] })).filePath;

        // delete the agent node
        await rpcClient.getBIDiagramRpcClient().deleteFlowNode({
            filePath: agentFilePath,
            flowNode: agentNode,
        });

        return true;
    } catch (error) {
        console.error("Failed to remove agent node", error);
        return false;
    }
};

export const updateFlowNodePropertyValuesWithKeys = (flowNode: FlowNode) => {
    const excludedKeys = ["variable", "type", "checkError", "targetType"];
    for (const key in flowNode.properties) {
        if (!excludedKeys.includes(key)) {
            (flowNode.properties as Record<string, { value: string }>)[key].value = key;
        }
    }
};

const agentToolNames = (agent: FlowNode): string[] => {
    const tools = agent.properties?.tools?.value;
    if (typeof tools === "string") {
        return parseToolsString(tools.replace(/\n/g, ""));
    }
    return Array.isArray(tools) ? (tools as Property[]).map((tool) => tool.value as string) : [];
};

export const isToolUsedByOtherAgent = (moduleNodes: Flow | undefined, agentVarName: string, toolName: string): boolean =>
    [...(moduleNodes?.connections ?? []), ...(moduleNodes?.variables ?? [])].some((node) =>
        node.codedata?.node === "AGENT"
        && node.properties?.variable?.value !== agentVarName
        && agentToolNames(node).includes(toolName));

export const parseToolsString = (toolsStr: string, removeQuotes: boolean = false): string[] => {
    // Remove brackets and split by comma
    const trimmed = toolsStr.trim();
    if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) {
        return [];
    }
    const inner = trimmed.substring(1, trimmed.length - 1).trim();
    // Handle empty array case
    if (!inner) {
        return [];
    }
    // Split by comma and process each element
    return inner.split(",").map((tool) => {
        const trimmedTool = tool.trim();
        // Remove surrounding single or double quotes if requested
        if (
            removeQuotes &&
            ((trimmedTool.startsWith('"') && trimmedTool.endsWith('"')) ||
                (trimmedTool.startsWith("'") && trimmedTool.endsWith("'")))
        ) {
            return trimmedTool.substring(1, trimmedTool.length - 1);
        }
        return trimmedTool;
    });
};

/**
 * Extracts access token from auth value string.
 * Expected format: {token: "..."}
 */
export const extractAccessToken = (authValue: string): string | null => {
    if (authValue === null) return null;

    try {
        const tokenMatch = authValue.match(/token:\s*"([^"]*)"/);
        return tokenMatch?.[1] ?? null;
    } catch (error) {
        console.error("Failed to parse auth token:", error);
        return "";
    }
};

/**
 * Gets the end of file line range for a given file.
 * Returns a LineRange object pointing to the end of the file.
 */
export const getEndOfFileLineRange = async (
    fileName: string,
    rpcClient: BallerinaRpcClient
): Promise<ELineRange> => {
    try {
        const filePath = (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [fileName] })).filePath;
        // Get the end of file position using the BIDiagram RPC client
        const endPosition = await rpcClient.getBIDiagramRpcClient().getEndOfFile({
            filePath: filePath
        });

        // Return a LineRange object with both start and end at the file's end position
        return {
            fileName: filePath,
            startLine: endPosition,
            endLine: endPosition
        };
    } catch (error) {
        console.error(`Error getting end of file line range for ${fileName}:`, error);
        return {
            fileName,
            startLine: { line: 0, offset: 0 },
            endLine: { line: 0, offset: 0 }
        };
    }
};

const STRING_TEMPLATE = /^string\s*`([^`]*)`$/;

/**
 * Checks if a value is a string literal: enclosed in double quotes, or a string template.
 */
export const isStringLiteral = (value: string): boolean => {
    const trimmed = value.trim();
    return (trimmed.startsWith('"') && trimmed.endsWith('"')) || STRING_TEMPLATE.test(trimmed);
};

/**
 * Removes enclosing double quotes, or a string template's backticks, from a string literal.
 */
export const removeQuotes = (value: string): string => {
    const trimmed = value.trim();
    const template = trimmed.match(STRING_TEMPLATE);
    if (template) {
        return template[1];
    }
    return isStringLiteral(trimmed) ? trimmed.substring(1, trimmed.length - 1) : trimmed;
};

/**
 * Finds a variable value in module variables.
 */
export const findValueInModuleVariables = async (
    variableName: string,
    rpcClient: BallerinaRpcClient,
    filePath: string
): Promise<string | null> => {
    const query: SearchNodesQuery = {
        kind: "VARIABLE",
        exactMatch: variableName
    };

    const variables = await findFlowNode(rpcClient, filePath, undefined, query);

    if (!variables || variables.length === 0) {
        return null;
    }

    const variable = variables[0];

    if (variable?.properties?.expression?.value && !variable?.codedata?.sourceCode?.includes("configurable")) {
        return variable.properties.expression.value as string;
    }

    return null;
};

type ConfigVariablesState = {
    [category: string]: {
        [module: string]: ConfigVariable[];
    };
};

/**
 * Finds a variable value in configurable variables using the API.
 */
export const findValueInConfigVariables = async (
    variableName: string,
    rpcClient: BallerinaRpcClient,
    projectPathUri: string
): Promise<string | null> => {
    try {
        const response = await rpcClient
            .getBIDiagramRpcClient()
            .getConfigVariablesV2({
                includeLibraries: false,
                projectPath: projectPathUri
            });

        if (!response?.configVariables) {
            return null;
        }

        const configVars = (response as any).configVariables as ConfigVariablesState;

        for (const category in configVars) {
            for (const module in configVars[category]) {
                const variable = configVars[category][module].find(
                    (v: ConfigVariable) => v.properties?.variable?.value === variableName
                );
                if (variable) {
                    // Return the value from configValue or defaultValue
                    const configValue = variable.properties?.configValue?.value as string | null;
                    if (configValue === "" || configValue === null) return null;
                    return configValue;
                }
            }
        }

        return null;
    } catch (error) {
        console.error(`Error fetching config variables for ${variableName}:`, error);
        return null;
    }
};

export const isUrl = (value: string): boolean => {
    const trimmed = value.trim();
    try {
        // Handle localhost without protocol
        if (trimmed.startsWith('localhost:')) {
            new URL('http://' + trimmed);
            return true;
        }
        new URL(trimmed);
        return true;
    } catch {
        return false;
    }
};

export const resolveVariableValue = async (
    value: string,
    rpcClient: BallerinaRpcClient,
    projectPathUri: string,
    filePath: string
): Promise<string | null> => {
    if (!value) {
        return null;
    }

    const trimmed = value.trim();

    // String literal - remove quotes and check for interpolation
    if (isStringLiteral(trimmed)) {
        const content = removeQuotes(trimmed);
        const interpolationMatch = content.match(/^\s*\$\{([^}]+)\}\s*$/);
        if (interpolationMatch) {
            const variableName = interpolationMatch[1];
            return resolveVariableValue(variableName, rpcClient, projectPathUri, filePath);
        }
        // A template that mixes text and interpolations has no value until it runs.
        if (STRING_TEMPLATE.test(trimmed) && content.includes("${")) {
            return null;
        }
        return content;
    }

    // URL - return as-is to skip variable lookups
    if (isUrl(trimmed)) {
        return trimmed;
    }

    // Check module variables
    const moduleValue = await findValueInModuleVariables(trimmed, rpcClient, filePath);
    if (moduleValue) {
        return removeQuotes(moduleValue);
    }

    // Check config variables
    const configValue = await findValueInConfigVariables(trimmed, rpcClient, projectPathUri);
    if (configValue) {
        return removeQuotes(configValue);
    }

    return null;
};

/**
 * Extracts variable names from an auth config string and resolves them.
 * Expected format: {token: "value"}, {token: string `value`} or {token: variableName}
 */
export const resolveAuthConfig = async (
    authValue: string,
    rpcClient: BallerinaRpcClient,
    projectPathUri: string,
    filePath: string
): Promise<string | null> => {
    if (!authValue) {
        return "";
    }

    let resolvedAuth = authValue;

    // Find all variable references in the auth config
    // Matches patterns like: token: variableName (without quotes), or the record editor's token: string `value`
    const variablePattern = /(\w+):\s*(string\s*`[^`]*`|[^",}\s]+)/g;
    const matches = [...authValue.matchAll(variablePattern)];

    for (const match of matches) {
        const [fullMatch, key, variableOrValue] = match;

        // Skip if it's already a quoted string
        if (variableOrValue.startsWith('"') || variableOrValue.startsWith("'")) {
            continue;
        }

        // Resolve the variable
        const resolvedValue = await resolveVariableValue(
            variableOrValue,
            rpcClient,
            projectPathUri,
            filePath
        );

        // Return null if the variable cannot be resolved
        if (resolvedValue === null) {
            return null;
        }

        // Replace in the auth string with quoted value
        resolvedAuth = resolvedAuth.replace(
            fullMatch,
            `${key}: "${resolvedValue}"`
        );
    }

    return resolvedAuth;
};

export type TriggerRemoval = { run: () => Promise<unknown>; noun: "endpoint" | "trigger" };

/** Asks to delete a trigger row and returns the edit that removes it, or nothing when the user cancels. */
export async function confirmTriggerRemoval(
    rpcClient: BallerinaRpcClient,
    usage: AgentUsage
): Promise<TriggerRemoval | undefined> {
    if (usage.type === "automation") {
        const choice = await rpcClient.getCommonRpcClient().showInformationModal({
            message: "Are you sure you want to delete the automation?",
            detail: "The automation and all of its steps will be deleted. The agent will no longer run when the integration starts.",
            items: ["Delete Automation"],
        });
        return choice === "Delete Automation"
            ? { run: () => deleteComponentAt(rpcClient, usage.label, usage.documentUri, usage.position), noun: "trigger" }
            : undefined;
    }
    const choice = usage.trigger && await confirmTriggerDeletion(rpcClient, usage);
    return choice
        ? { run: () => removeAgentTrigger(rpcClient, usage.trigger, choice), noun: choice === "endpoint" ? "endpoint" : "trigger" }
        : undefined;
}

export async function confirmTriggerDeletion(
    rpcClient: BallerinaRpcClient,
    usage: AgentUsage
): Promise<TriggerDeletionChoice | undefined> {
    const trigger = usage.trigger;
    const listeners = trigger.listeners.map((listener) => listener.symbol).join(", ");
    const listenerNote = listeners
        ? ` Its listener ${listeners} will also be deleted because no other service uses it.`
        : "";

    if (!trigger.entryPoint) {
        const confirmed = await rpcClient.getCommonRpcClient().showInformationModal({
            message: `Are you sure you want to delete the ${trigger.serviceName} trigger?`,
            detail: `The agent will no longer run when this trigger fires.${listenerNote}`,
            items: ["Delete Trigger"],
        });
        return confirmed === "Delete Trigger" ? "service" : undefined;
    }

    const isEndpoint = trigger.scope === "ENTRY_POINT";
    const label = triggerScopeNoun(trigger.scope);
    const only = `Delete ${label}`;
    const withService = `Delete ${label} and Service`;
    const consequence = isEndpoint
        ? "The agent will no longer be reachable at this endpoint."
        : "The agent will no longer run when this event occurs.";
    const remainder = trigger.orphansService
        ? `No other ${label.toLowerCase()} on ${trigger.serviceName} uses the agent, `
        + `so the service can be deleted as well.${listenerNote}`
        : `Other ${label.toLowerCase()}s on ${trigger.serviceName} are unaffected.`;

    const choice = await rpcClient.getCommonRpcClient().showInformationModal({
        message: `Are you sure you want to delete the ${trigger.entryPoint.label} ${label.toLowerCase()}?`,
        detail: `${consequence} ${remainder}`,
        items: trigger.orphansService ? [only, withService] : [only],
    });
    if (choice === only) {
        return "endpoint";
    }
    return choice === withService ? "service" : undefined;
}
