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

import { debounce } from "lodash";
import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { Category as PanelCategory } from "@wso2/ballerina-side-panel";
import styled from "@emotion/styled";
import { MemoizedDiagram, GetHelperPaneFunction } from "@wso2/bi-diagram";
import {
    BIAvailableNodesRequest,
    Flow,
    FlowNode,
    FunctionNode,
    Branch,
    Category,
    AvailableNode,
    LineRange,
    EVENT_TYPE,
    VisualizerLocation,
    CurrentBreakpointsResponse as BreakpointInfo,
    ParentPopupData,
    ExpressionProperty,
    TRIGGER_CHARACTERS,
    TriggerCharacter,
    TextEdit,
    ParentMetadata,
    UpdatedArtifactsResponse,
    NodePosition,
    NodeMetadata,
    AgentUsage,
    FOCUS_FLOW_DIAGRAM_VIEW,
    FocusFlowDiagramView,
    ProductMode,
} from "@wso2/ballerina-core";
import { PanelContainer, useConfirmDiscard } from "@wso2/ballerina-side-panel";
import { ConnectionConfig, ConnectionCreator, ConnectionSelectionList } from "../../../components/ConnectionSelector";
import { ComponentFormLoader } from "../../../components/ComponentFormLoader";
import { FlowNodeForm } from "../Forms/FlowNodeForm";
import { AgentEditorPanelContent, getAgentEditorPanelTitle } from "../AIChatAgent/AgentEditorPanelContent";
import { AgentEditorView, useAgentEditorController, useStableFlow } from "../AIChatAgent/useAgentEditorController";
import { confirmTriggerDeletion, drawToolEdits, goToAgent, goToAgentDefinitionFromInstance, resolveAgentDefinitionLocation, saveAgentDeclaration, serializeAgentToolsEdit, startAddAgentTrigger, startAgentChat, startEditAgentTrigger } from "../AIChatAgent/utils";
import { buildAgentRenderNode, withAgentUsages } from "./agent";
import {
    agentCallerProtocols,
    enteringUsageKeys,
    removeAgentTrigger,
    deleteComponentAt,
    findAgentUsages,
    getAgentTriggerScopes,
    findAgentToolTargets,
    getCachedToolTargets,
    getCachedUsages,
    resolveTriggerScopes,
    setCachedToolTargets,
    setCachedUsages,
    usageCacheKey,
} from "./agentUsages";

import { AgentPromptDisplay } from "./AgentPromptDisplay";

import {
    addDraftNodeToDiagram,
    convertBalCompletion,
    convertBICategoriesToSidePanelCategories,
    getFlowNodeForNaturalFunction,
    calculateExpressionOffsets,
    updateLineRange,
} from "../../../utils/bi";
import { getNodeTemplateForConnection } from "../FlowDiagram/utils";
import { View, ProgressRing, ProgressIndicator, ThemeColors, CompletionItem } from "@wso2/ui-toolkit";
import { EXPRESSION_EXTRACTION_REGEX } from "../../../constants";
import { ConnectionKind } from "../../../components/ConnectionSelector";
import { SidePanelView, useHeldWhileClosing } from "../FlowDiagram/PanelManager";
import { PanelOverlayProvider } from "../FlowDiagram/context/PanelOverlayContext";
import { PanelOverlayRenderer } from "../FlowDiagram/PanelOverlayRenderer";
import { AgentScopeProvider, scopeOf } from "../AIChatAgent/agentScope";
import { createPromptHelperPane } from "./utils";
import { useAssistantName, useProductMode } from "../../../hooks/useProductMode";
import { useAgentDeletion } from "../AgentBuilderOverview/DeleteAgentDialog";
import { createRequestGate } from "../../../utils/request-gate";

const USAGE_REFETCH_WINDOW_MS = 600;

const Container = styled.div<{ embedded?: boolean }>`
    width: 100%;
    height: ${(props: { embedded?: boolean }) => props.embedded ? "100%" : "calc(100vh - 50px)"};
`;

const SpinnerContainer = styled.div`
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
`;

export interface BIFocusFlowDiagramProps {
    projectPath: string;
    filePath: string;
    view?: FocusFlowDiagramView;
    position?: NodePosition;
    embedded?: boolean;
    onUpdate: () => void;
    onReady: (fileName: string, parentMetadata?: ParentMetadata, position?: NodePosition) => void;
}

type AgentPanel = "NONE" | "FORM";

export function BIFocusFlowDiagram(props: BIFocusFlowDiagramProps) {
    const { projectPath, filePath, view, onUpdate, onReady, embedded } = props;
    const embeddedPositionRef = useRef<NodePosition | undefined>(props.position);
    const { rpcClient } = useRpcContext();
    const isAgent = view === FOCUS_FLOW_DIAGRAM_VIEW.AGENT;
    const isAgentType = view === FOCUS_FLOW_DIAGRAM_VIEW.TYPED_AGENT;

    const agentDeclRef = useRef<FlowNode>();
    const [agentPanel, setAgentPanel] = useState<AgentPanel>("NONE");
    const agentPanelRef = useRef(agentPanel);
    const usageFetchTimerRef = useRef<ReturnType<typeof setTimeout>>();
    const usageRequestIdRef = useRef(0);
    const lastUsageFetchAtRef = useRef(0);
    const usagesDirtyRef = useRef(true);
    const usagesContentRef = useRef(0);
    const deletingTriggerRef = useRef(false);
    const focusFetchRef = useRef({ running: false, again: false });
    const agentEditorViewRef = useRef("NONE");
    const editorLoadingRef = useRef(false);
    const deferredRefreshRef = useRef(false);
    const backgroundSaveRef = useRef(false);
    // The declaration the agent form opened with; a refetch while it is open must not reset what the user typed.
    const [agentFormNode, setAgentFormNode] = useState<FlowNode>();
    const [savingAgentForm, setSavingAgentForm] = useState(false);
    const [connectionLoading, setConnectionLoading] = useState<{ node?: AvailableNode }>();

    const [model, setModel] = useState<Flow>();
    const [suggestedModel, setSuggestedModel] = useState<Flow>();
    const [showProgressIndicator, setShowProgressIndicator] = useState(false);
    const [usagesLoading, setUsagesLoading] = useState(false);
    const [breakpointInfo, setBreakpointInfo] = useState<BreakpointInfo>();
    const [showConnectionPanel, setShowConnectionPanel] = useState(false);
    const [selectedConnectionKind, setSelectedConnectionKind] = useState<ConnectionKind>();
    const [connectionView, setConnectionView] = useState<SidePanelView.CONNECTION_CONFIG | SidePanelView.CONNECTION_SELECT | SidePanelView.CONNECTION_CREATE>();
    const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);

    const selectedNodeRef = useRef<FlowNode>();
    const nodeTemplateRef = useRef<FlowNode>();
    const topNodeRef = useRef<FlowNode | Branch>();
    const targetRef = useRef<LineRange>();
    const originalFlowModel = useRef<Flow>();
    const suggestedText = useRef<string>();
    const selectedClientName = useRef<string>();
    const initialCategoriesRef = useRef<PanelCategory[]>([]);
    const showEditForm = useRef<boolean>(false);

    const prevCompletionFetchText = useRef<string>();
    // completionNow is not cancelled by a newer request, so only the newest response may publish.
    const completionsGate = useRef(createRequestGate()).current;
    const [completions, setCompletions] = useState<CompletionItem[]>([]);
    const [filteredCompletions, setFilteredCompletions] = useState<CompletionItem[]>([]);
    const triggerCompletionOnNextRequest = useRef<boolean>(false);
    const [selectedNode, setSelectedNode] = useState<FunctionNode | undefined>();
    const expressionOffsetRef = useRef<number>(0); // To track the expression offset on adding import statements

    useEffect(() => {
        if (embedded && props.position) {
            embeddedPositionRef.current = props.position;
        }
    }, [embedded, props.position?.startLine, props.position?.endLine]);

    useEffect(() => {
        if (isAgent) {
            getAgentModel();
        } else if (isAgentType) {
            getAgentTypeModel();
        } else {
            debouncedGetFlowModel();
        }
    }, []);

    useEffect(() => {
        const unsubscribeContentUpdated = rpcClient.onProjectContentUpdated((state: boolean) => {
            console.log(">>> on project content updated", state);
            if (deletingTriggerRef.current) {
                return;
            }
            usagesDirtyRef.current = true;
            usagesContentRef.current++;
            if (isAgent || isAgentType) {
                // An editor operation refetches once at the agent's new position when it closes.
                if (agentEditorViewRef.current !== "NONE" || agentPanelRef.current !== "NONE" || editorLoadingRef.current
                    || backgroundSaveRef.current) {
                    deferredRefreshRef.current = true;
                    return;
                }
                refreshFocusModel();
                return;
            }
            fetchNodes(topNodeRef.current, targetRef.current, true);
        });
        rpcClient.onParentPopupSubmitted((parent: ParentPopupData) => {
            console.log(">>> on parent popup submitted", parent);
            if (!parent?.recentIdentifier && !parent?.artifactType) {
                return;
            }
            if (isAgent || isAgentType) {
                refreshFocusModel();
                return;
            }
            const toNode = topNodeRef.current;
            const target = targetRef.current;
            fetchNodes(toNode, target, false);
        });
        return () => {
            unsubscribeContentUpdated();
        };
    }, [rpcClient]);

    const debouncedGetFlowModel = useCallback(
        debounce(() => {
            getFlowModel();
        }, 1000),
        [rpcClient]
    );

    // One fetch at a time; changes that land during it get exactly one more fetch.
    const refreshFocusModel = useCallback(() => {
        const state = focusFetchRef.current;
        if (state.running) {
            state.again = true;
            return;
        }
        state.running = true;
        void (isAgentType ? getAgentTypeModel() : getAgentModel()).finally(() => {
            state.running = false;
            if (state.again) {
                state.again = false;
                refreshFocusModel();
            }
        });
    }, [rpcClient]);

    const getFlowModel = () => {
        setShowProgressIndicator(true);
        onUpdate();
        rpcClient
            .getBIDiagramRpcClient()
            .getBreakpointInfo()
            .then((response) => {
                setBreakpointInfo(response);
                rpcClient
                    .getBIDiagramRpcClient()
                    .getFlowModel({})
                    .then(async (model) => {
                        console.log(">>> focus diagram flow model", model);
                        if (model?.flowModel) {
                            const functionName = (model.flowModel.nodes.find((node) => node.codedata.node === "EVENT_START")?.metadata.data as ParentMetadata).label || "";
                            const node = await rpcClient.getBIDiagramRpcClient().getFunctionNode({
                                projectPath,
                                fileName: filePath,
                                functionName: functionName
                            });

                            setSelectedNode(node.functionDefinition);

                            if (node?.functionDefinition) {
                                const flowNode = getFlowNodeForNaturalFunction(node.functionDefinition);
                                // Enrich model provider metadata with icon URL from connections
                                const modelProviderValue = flowNode.properties?.modelProvider?.value as string;
                                if (modelProviderValue && Array.isArray(model.flowModel.connections)) {
                                    const matchingConnection = model.flowModel.connections.find(
                                        (c: any) => c?.properties?.variable?.value === modelProviderValue
                                    );
                                    if (matchingConnection?.metadata?.icon && flowNode.properties?.modelProvider?.metadata?.data) {
                                        (flowNode.properties.modelProvider.metadata.data as any).iconUrl = matchingConnection.metadata.icon;
                                    }
                                }
                                model.flowModel.nodes.push(flowNode);
                                setModel(model.flowModel);
                                const eventStartNode = model.flowModel.nodes.find(
                                    (node) => node.codedata.node === "EVENT_START"
                                );
                                const eventStartMetadata = eventStartNode?.metadata.data as ParentMetadata | undefined;
                                const parentMetadata = eventStartMetadata
                                    ? { ...eventStartMetadata, sourceCode: eventStartNode?.codedata?.sourceCode }
                                    : undefined;
                                // Get visualizer location and pass position to onReady
                                rpcClient.getVisualizerLocation().then((location: VisualizerLocation) => {
                                    onReady(model.flowModel.fileName, parentMetadata, location?.position);
                                });
                            }
                        }
                    })
                    .finally(() => {
                        setShowProgressIndicator(false);
                        onReady(undefined, undefined, undefined);
                    });
            });
    };


    const loadAgentUsages = (renderNode: FlowNode, flow: Flow, pos: NodePosition, projectKey: string) => {
        const key = usageCacheKey(projectKey, filePath, String(renderNode.properties?.variable?.value ?? ""));
        const cached = getCachedUsages(key);
        if (!usagesDirtyRef.current && cached) {
            return;
        }
        clearTimeout(usageFetchTimerRef.current);
        const requestId = ++usageRequestIdRef.current;
        // Block the spinner only when there's nothing cached to show yet.
        if (!cached) {
            setUsagesLoading(true);
        }
        // Leading edge: a single change refetches at once; only bursts wait out the window.
        const inBurst = cached && Date.now() - lastUsageFetchAtRef.current < USAGE_REFETCH_WINDOW_MS;
        usageFetchTimerRef.current = setTimeout(async () => {
            lastUsageFetchAtRef.current = Date.now();
            const contentAtStart = usagesContentRef.current;
            try {
                const location = await rpcClient.getVisualizerLocation();
                const [response, localScopes] = await Promise.all([
                    rpcClient.getBIDiagramRpcClient().getDesignModel({ projectPath: location?.projectPath }),
                    getAgentTriggerScopes(rpcClient),
                ]);
                if (requestId !== usageRequestIdRef.current || usagesContentRef.current !== contentAtStart) {
                    return;
                }
                if (!response?.designModel) {
                    console.error(">>> agent focus: design model unavailable, keeping the previous usages");
                    setUsagesLoading(false);
                    return;
                }
                const agentRef = {
                    filePath,
                    startLine: pos.startLine,
                    symbol: typeof renderNode.properties?.variable?.value === "string"
                        ? renderNode.properties.variable.value.trim()
                        : undefined,
                };
                const triggerScopes = await resolveTriggerScopes(
                    rpcClient, localScopes, agentCallerProtocols(response.designModel, agentRef));
                if (requestId !== usageRequestIdRef.current || usagesContentRef.current !== contentAtStart) {
                    return;
                }
                const usages = findAgentUsages(response.designModel, agentRef, triggerScopes);
                const toolTargets = findAgentToolTargets(response.designModel, agentRef);
                usagesDirtyRef.current = false;
                const previous = getCachedUsages(key);
                const sameTargets = JSON.stringify(getCachedToolTargets(key)) === JSON.stringify(toolTargets);
                setCachedUsages(key, usages);
                setCachedToolTargets(key, toolTargets);
                setUsagesLoading(false);
                if (previous && sameTargets && JSON.stringify(previous) === JSON.stringify(usages)) {
                    return;
                }
                setModel({
                    ...flow,
                    nodes: [withAgentUsages(renderNode, usages, enteringUsageKeys(previous, usages), toolTargets)],
                });
            } catch (error) {
                console.error(">>> agent focus: failed to load agent usages", error);
                if (requestId === usageRequestIdRef.current) {
                    setUsagesLoading(false);
                }
            }
        }, inBurst ? USAGE_REFETCH_WINDOW_MS : 0);
    };

    useEffect(() => () => clearTimeout(usageFetchTimerRef.current), []);

    const tryAgentTrigger = async (usage: AgentUsage) => {
        const tryIt = usage.tryIt;
        if (!tryIt) {
            return;
        }
        const resource = tryIt.resource
            ? { methodValue: tryIt.resource.method, pathValue: tryIt.resource.path }
            : undefined;
        try {
            await rpcClient.getCommonRpcClient().executeCommand({
                commands: ["ballerina.tryIt", false, resource, { basePath: tryIt.basePath, listener: tryIt.listener }],
            });
        } catch (error) {
            console.error(">>> agent focus: failed to open try it", error);
            rpcClient.getCommonRpcClient().showErrorMessage({ message: "Failed to open Try It." });
        }
    };

    type TriggerRemoval = { run: () => Promise<unknown>; noun: "endpoint" | "trigger" };

    const confirmedRemoval = async (usage: AgentUsage): Promise<TriggerRemoval | undefined> => {
        if (usage.type === "automation") {
            const choice = await rpcClient.getCommonRpcClient().showInformationModal({
                message: "Are you sure you want to delete the automation?",
                detail: "The agent will no longer run when the integration starts.",
                items: ["Delete Trigger"],
            });
            return choice === "Delete Trigger"
                ? { run: () => deleteComponentAt(rpcClient, usage.label, usage.documentUri, usage.position), noun: "trigger" }
                : undefined;
        }
        const scope = usage.trigger && await confirmTriggerDeletion(rpcClient, usage);
        return scope
            ? { run: () => removeAgentTrigger(rpcClient, usage.trigger, scope), noun: scope === "endpoint" ? "endpoint" : "trigger" }
            : undefined;
    };

    const deleteAgentTrigger = async (usage: AgentUsage) => {
        const removal = await confirmedRemoval(usage);
        if (!removal) {
            return;
        }
        setShowProgressIndicator(true);
        deletingTriggerRef.current = true;
        try {
            // Queued with the tool edits, so its changes never join a tool deletion's undo step.
            await serializeAgentToolsEdit(removal.run);
            usagesDirtyRef.current = true;
            usagesContentRef.current++;
            refreshFocusModel();
        } catch (error) {
            console.error(">>> agent focus: failed to delete trigger", error);
            rpcClient.getCommonRpcClient().showErrorMessage({
                message: `Unable to delete the ${removal.noun}. `
                    + "Some changes may have been applied. Review the source before retrying.",
            });
        } finally {
            deletingTriggerRef.current = false;
            setShowProgressIndicator(false);
        }
    };

    const getAgentFocusModel = async (kind: "AGENT" | "TYPED_AGENT", posOverride?: NodePosition) => {
        const logLabel = kind === "AGENT" ? "agent focus" : "agent-type focus";
        // A refresh of an agent already on screen must not blank the title bar actions or touch the canvas lock
        const isInitialLoad = !agentDeclRef.current;
        if (isInitialLoad) {
            setShowProgressIndicator(true);
            onUpdate();
        }
        try {
            const location = await rpcClient.getVisualizerLocation();
            const pos = posOverride ?? (embedded ? embeddedPositionRef.current : location?.position) ?? location?.position;
            if (!pos) {
                console.error(`>>> ${logLabel}: no position in visualizer location`, location);
                return;
            }
            if (embedded) {
                embeddedPositionRef.current = pos;
            }

            const response = await rpcClient.getBIDiagramRpcClient().getFlowModel({
                filePath,
                startLine: { line: pos.startLine, offset: pos.startColumn },
                endLine: { line: pos.endLine, offset: pos.endColumn },
            });
            const fetchedFlow = response?.flowModel;
            const agentDecl = fetchedFlow?.nodes?.find((node) => node.codedata?.node === kind);
            if (!agentDecl) {
                console.error(`>>> ${logLabel}: ${kind} node not found`, { filePath, pos });
                return;
            }
            agentDeclRef.current = agentDecl;

            const connections = fetchedFlow?.connections || [];
            const projectKey = location?.projectPath ?? projectPath ?? "";
            const cacheKey = usageCacheKey(projectKey, filePath, String(agentDecl.properties?.variable?.value ?? ""));
            const baseNode: FlowNode = kind === "AGENT"
                ? buildAgentRenderNode(agentDecl, connections)
                : {
                    ...agentDecl,
                    id: agentDecl.id || "agent-type-focus-node",
                    branches: [],
                    flags: agentDecl.flags ?? 0,
                    returning: true,
                };
            const renderNode = withAgentUsages(baseNode, getCachedUsages(cacheKey) ?? [], [], getCachedToolTargets(cacheKey));
            const flow: Flow = { fileName: filePath, nodes: [renderNode], connections };
            setModel(flow);
            loadAgentUsages(renderNode, flow, pos, projectKey);

            const breakpointResponse = await rpcClient.getBIDiagramRpcClient().getBreakpointInfo();
            setBreakpointInfo(breakpointResponse);
            onReady(filePath, undefined, pos);
        } catch (error) {
            console.error(`>>> ${logLabel}: error building model`, error);
        } finally {
            if (isInitialLoad) {
                setShowProgressIndicator(false);
            }
            onReady(undefined, undefined, undefined);
        }
    };

    const getAgentModel = (posOverride?: NodePosition) => getAgentFocusModel("AGENT", posOverride);

    const getAgentTypeModel = (posOverride?: NodePosition) => getAgentFocusModel("TYPED_AGENT", posOverride);

    const handleEditAgentTypeForm = () => {
        if (!agentDeclRef.current) {
            return;
        }
        setAgentFormNode(agentDeclRef.current);
        setAgentPanel("FORM");
    };

    const buildAgentTypeFieldOverrides = (node: FlowNode) => {
        const modelParam = (node.metadata?.data as NodeMetadata)?.agentInfo?.modelProvider?.propertyKey;
        const overrides: Record<string, { hidden?: boolean; label?: string; documentation?: string }> = {
            type: { hidden: true },
        };
        if (modelParam) {
            overrides[modelParam] = { hidden: true };
        }
        overrides.variable = { ...overrides.variable, label: "Agent Name", documentation: "Name of the agent" };
        return overrides;
    };

    const handleCloseAgentPanel = () => {
        setShowConnectionPanel(false);
        setAgentPanel("NONE");
    };

    const handleEditAgentModel = (_node: FlowNode) => {
        const agentDecl = agentDeclRef.current;
        if (!agentDecl) {
            return;
        }
        selectedNodeRef.current = agentDecl;
        setAgentPanel("NONE");
        setSelectedConnectionKind("MODEL_PROVIDER");
        setConnectionView(SidePanelView.CONNECTION_CONFIG);
        setShowConnectionPanel(true);
    };

    const handleEditAgentForm = (_node: FlowNode) => {
        const agentDecl = agentDeclRef.current;
        if (!agentDecl) {
            return;
        }
        setShowConnectionPanel(false);
        setAgentFormNode(agentDecl);
        setAgentPanel("FORM");
    };

    const handleSubmitAgentForm = async (updatedNode: FlowNode | undefined) => {
        if (!updatedNode) {
            return;
        }
        setSavingAgentForm(true);
        try {
            const fileName = model?.fileName;
            await saveAgentDeclaration(updatedNode, agentFormNode, rpcClient, (flowNode) =>
                rpcClient.getBIDiagramRpcClient().getSourceCode({ filePath: fileName, flowNode }));
        } catch (error) {
            console.error(">>> agent focus: error saving agent form", error);
        } finally {
            setSavingAgentForm(false);
            handleCloseAgentPanel();
        }
    };

    const handleOnCloseSidePanel = () => {
        selectedNodeRef.current = undefined;
        nodeTemplateRef.current = undefined;
        topNodeRef.current = undefined;
        targetRef.current = undefined;
        selectedClientName.current = undefined;
        showEditForm.current = false;

        // restore original model
        if (originalFlowModel.current) {
            // const updatedModel = removeDraftNodeFromDiagram(model);
            // setModel(updatedModel);
            debouncedGetFlowModel();
            originalFlowModel.current = undefined;
            setSuggestedModel(undefined);
            suggestedText.current = undefined;
        }
    };

    const fetchNodes = (
        parent: FlowNode | Branch,
        target: LineRange,
        updateFlowModel = true
    ) => {
        const getNodeRequest: BIAvailableNodesRequest = {
            position: target.startLine,
            filePath: model?.fileName || parent?.codedata?.lineRange.fileName,
        };
        console.log(">>> get available node request", getNodeRequest);
        // save original model
        originalFlowModel.current = model;
        // show side panel with available nodes
        setShowProgressIndicator(true);
        rpcClient
            .getBIDiagramRpcClient()
            .getAvailableNodes(getNodeRequest)
            .then((response) => {
                console.log(">>> Available nodes", response);
                if (!response.categories) {
                    console.error(">>> Error getting available nodes", response);
                    return;
                }
                // filter out some categories that are not supported in the diagram
                // TODO: these categories should be supported in the future
                const notSupportedCategories = [
                    "PARALLEL_FLOW",
                    "LOCK",
                    "START",
                    "TRANSACTION",
                    "COMMIT",
                    "ROLLBACK",
                    "RETRY",
                ];
                const filteredCategories = response.categories.map((category) => ({
                    ...category,
                    items: category?.items?.filter(
                        (item) =>
                            !("codedata" in item) ||
                            !notSupportedCategories.includes((item as AvailableNode).codedata?.node)
                    ),
                })) as Category[];
                const convertedCategories = convertBICategoriesToSidePanelCategories(filteredCategories);
                initialCategoriesRef.current = convertedCategories; // Store initial categories
                // add draft node to model
                if (updateFlowModel) {
                    const updatedFlowModel = addDraftNodeToDiagram(model, parent, target);
                    setModel(updatedFlowModel);
                }
            })
            .finally(() => {
                setShowProgressIndicator(false);
            });
    };

    const handleOnAddComment = (comment: string, target: LineRange) => {
        console.log(">>> on add comment", { comment, target });
        const updatedNode: FlowNode = {
            id: "40715",
            metadata: {
                label: "Comment",
                description: "This is a comment",
            },
            codedata: {
                node: "COMMENT",
                lineRange: {
                    fileName: "currency.bal",
                    ...target,
                },
            },
            returning: false,
            properties: {
                comment: {
                    metadata: {
                        label: "Comment",
                        description: "Comment to describe the flow",
                    },
                    value: `\n${comment}\n\n`, // HACK: add extra new lines to get last position right
                    optional: false,
                    advanced: false,
                    editable: true,
                },
            },
            branches: [],
            flags: 0,
        };

        rpcClient
            .getBIDiagramRpcClient()
            .getSourceCode({
                filePath: model.fileName,
                flowNode: updatedNode,
            })
            .then((response) => {
                console.log(">>> Updated source code", response);
                if (response.artifacts.length > 0) {
                    // clear memory
                    selectedNodeRef.current = undefined;
                    handleOnCloseSidePanel();
                } else {
                    console.error(">>> Error updating source code", response);
                    // handle error
                }
            });
    };

    const handleOnFormSubmit = (updatedNode?: FlowNode) => {
        if (!updatedNode) {
            console.log(">>> No updated node found");
            updatedNode = selectedNodeRef.current;
        }
        setShowProgressIndicator(true);
        rpcClient
            .getBIDiagramRpcClient()
            .getSourceCode({
                filePath: model.fileName,
                flowNode: updatedNode
            })
            .then((response) => {
                console.log(">>> Updated source code", response);
                if (response.artifacts.length > 0) {
                    // clear memory
                    selectedNodeRef.current = undefined;
                    getFlowModel();
                    handleOnCloseSidePanel();
                } else {
                    console.error(">>> Error updating source code", response);
                    // handle error
                }
            })
            .finally(() => {
                setShowProgressIndicator(false);
            });
    };

    const handleOnEditNode = async (node: FlowNode) => {
        console.log(">>> on edit node", node);
        selectedNodeRef.current = node;
        if (suggestedText.current) {
            // use targetRef from suggested model
        } else {
            topNodeRef.current = undefined;
            targetRef.current = node.codedata.lineRange;
        }
        if (!targetRef.current) {
            return;
        }
        setShowProgressIndicator(true);
        rpcClient.getBIDiagramRpcClient().getNodeTemplate({
            position: targetRef.current.startLine,
            filePath: model.fileName,
            id: node.codedata,
        }).then((response) => {
            const nodesWithCustomForms = ["IF", "FORK"];
            if (!response.flowNode.properties && !nodesWithCustomForms.includes(response.flowNode.codedata.node)) {
                setShowProgressIndicator(false);
                showEditForm.current = false;
                return;
            }

            nodeTemplateRef.current = response.flowNode;
            showEditForm.current = true;
        })
            .finally(() => {
                setShowProgressIndicator(false);
            });
    };

    const handleOnGoToSource = (node: FlowNode) => {
        const targetPosition: NodePosition = {
            startLine: node.codedata.lineRange.startLine.line,
            startColumn: node.codedata.lineRange.startLine.offset,
            endLine: node.codedata.lineRange.endLine.line,
            endColumn: node.codedata.lineRange.endLine.offset,
        };
        rpcClient.getCommonRpcClient().goToSource({ position: targetPosition });
    };

    const handleAddBreakpoint = (node: FlowNode) => {
        const request = {
            filePath: model?.fileName,
            breakpoint: {
                line: node.codedata.lineRange.startLine.line,
                column: node.codedata.lineRange.startLine?.offset,
            },
        };

        rpcClient.getBIDiagramRpcClient().addBreakpointToSource(request);
    };

    const handleRemoveBreakpoint = (node: FlowNode) => {
        const request = {
            filePath: model?.fileName,
            breakpoint: {
                line: node.codedata.lineRange.startLine.line,
                column: node.codedata.lineRange.startLine?.offset,
            },
        };

        rpcClient.getBIDiagramRpcClient().removeBreakpointFromSource(request);
    };

    const handleOpenView = async (location: VisualizerLocation) => {
        console.log(">>> open view: ", { location });
        const context: VisualizerLocation = {
            documentUri: location.documentUri,
            position: location.position,
            projectPath: location.projectPath || undefined,
        };
        await rpcClient.getVisualizerRpcClient().openView({ type: EVENT_TYPE.OPEN_VIEW, location: context });
    };

    const handleGoToAgent = (node: FlowNode) => goToAgent(node, rpcClient);

    const handleGoToAgentDefinition = (node: FlowNode) => goToAgentDefinitionFromInstance(node, rpcClient);

    const handleGetAgentDefinitionLocation = (node: FlowNode) => resolveAgentDefinitionLocation(node, rpcClient);

    const flowModel = originalFlowModel.current && suggestedModel ? suggestedModel : model;

    /* expression editor related */
    const handleExpressionEditorCancel = () => {
        setFilteredCompletions([]);
        setCompletions([]);
        triggerCompletionOnNextRequest.current = false;
    };

    const debouncedRetrieveCompletions = useCallback(
        debounce(
            async (
                value: string,
                property: ExpressionProperty,
                offset: number,
                triggerCharacter?: string
            ) => {
                const request = completionsGate.begin();
                let expressionCompletions: CompletionItem[] = [];
                const { parentContent, currentContent } = value
                    .slice(0, offset)
                    .match(EXPRESSION_EXTRACTION_REGEX)?.groups ?? {};
                if (
                    completions.length > 0 &&
                    !triggerCharacter &&
                    parentContent === prevCompletionFetchText.current
                ) {
                    expressionCompletions = completions
                        .filter((completion) => {
                            const lowerCaseText = currentContent.toLowerCase();
                            const lowerCaseLabel = completion.label.toLowerCase();

                            return lowerCaseLabel.includes(lowerCaseText);
                        })
                        .sort((a, b) => a.sortText.localeCompare(b.sortText));
                } else {
                    const { lineOffset, charOffset } = calculateExpressionOffsets(value, offset);
                    let completions = await rpcClient.getBIDiagramRpcClient().getExpressionCompletionsNow({
                        filePath: filePath,
                        context: {
                            expression: value,
                            startLine: updateLineRange(
                                selectedNode.properties['prompt'].codedata.lineRange,
                                expressionOffsetRef.current
                            ).startLine,
                            lineOffset: lineOffset,
                            offset: charOffset,
                            codedata: selectedNode.codedata,
                            property: property
                        },
                        completionContext: {
                            triggerKind: triggerCharacter ? 2 : 1,
                            triggerCharacter: triggerCharacter as TriggerCharacter
                        }
                    });

                    // Convert completions to the ExpressionEditor format
                    let convertedCompletions: CompletionItem[] = [];
                    completions?.forEach((completion) => {
                        if (completion.detail) {
                            // HACK: Currently, completion with additional edits apart from imports are not supported
                            // Completions that modify the expression itself (ex: member access)
                            convertedCompletions.push(convertBalCompletion(completion));
                        }
                    });
                    if (!completionsGate.isCurrent(request)) {
                        return;
                    }
                    setCompletions(convertedCompletions);

                    if (triggerCharacter) {
                        expressionCompletions = convertedCompletions;
                    } else {
                        expressionCompletions = convertedCompletions
                            .filter((completion) => {
                                const lowerCaseText = currentContent.toLowerCase();
                                const lowerCaseLabel = completion.label.toLowerCase();

                                return lowerCaseLabel.includes(lowerCaseText);
                            })
                            .sort((a, b) => a.sortText.localeCompare(b.sortText));
                    }
                }

                prevCompletionFetchText.current = parentContent ?? "";
                setFilteredCompletions(expressionCompletions);
            },
            250,
            { leading: true } // The first keystroke fetches at once; keystrokes after it are coalesced.
        ),
        [rpcClient, completions, filePath, selectedNode]
    );

    const handleRetrieveCompletions = useCallback(
        async (
            value: string,
            property: ExpressionProperty,
            offset: number,
            triggerCharacter?: string
        ) => {
            await debouncedRetrieveCompletions(value, property, offset, triggerCharacter);

            if (triggerCharacter) {
                await debouncedRetrieveCompletions.flush();
            }
        },
        [debouncedRetrieveCompletions]
    );

    const handleCompletionItemSelect = async (value: string, additionalTextEdits?: TextEdit[]) => {
        if (additionalTextEdits?.[0]?.newText) {
            const response = await rpcClient.getBIDiagramRpcClient().updateImports({
                filePath: filePath,
                importStatement: additionalTextEdits[0].newText,
            });
            expressionOffsetRef.current += response.importStatementOffset;
        }
        debouncedRetrieveCompletions.cancel();
        handleExpressionEditorCancel();
    };

    const handleGetExpressionTokens = async (
        expression: string,
        fileName: string,
        position: { line: number; offset: number }
    ): Promise<number[]> => {
        return rpcClient.getBIDiagramRpcClient().getExpressionTokens({
            expression: expression,
            filePath: fileName,
            position: position
        });
    };

    const handleExpressionEditorBlur = () => {
        handleExpressionEditorCancel();
    };

    const handleOnEditNPFunctionModel = (node: FlowNode) => {
        console.log(">>> on edit np function model provider", node);
        selectedNodeRef.current = node;
        setSelectedConnectionKind('MODEL_PROVIDER');
        setConnectionView(SidePanelView.CONNECTION_CONFIG);
        setShowConnectionPanel(true);
    };

    const handleCloseConnectionPanel = () => {
        setShowConnectionPanel(false);
        selectedNodeRef.current = undefined;
        if (isAgent || isAgentType) {
            setAgentPanel("NONE");
        } else {
            getFlowModel();
        }
    };

    const handleNavigateToSelectionList = () => {
        setConnectionView(SidePanelView.CONNECTION_SELECT);
    };

    const handleSelectConnection = async (nodeId: string, metadata?: any) => {
        setConnectionLoading({ node: (metadata as { node?: AvailableNode })?.node });

        try {
            const { flowNode, connectionKind } = await getNodeTemplateForConnection(
                nodeId,
                metadata,
                targetRef.current,
                model?.fileName,
                rpcClient
            );

            nodeTemplateRef.current = flowNode;
            setSelectedConnectionKind(connectionKind as ConnectionKind);
            setConnectionView(SidePanelView.CONNECTION_CREATE);
        } finally {
            setConnectionLoading(undefined);
        }
    };

    const handleUpdateNodeWithConnection = async (selectedNode: FlowNode) => {
        const clonedNode = structuredClone(selectedNode);

        const isNpFunction = clonedNode.codedata.node === "NP_FUNCTION";
        if (isNpFunction)
            clonedNode.codedata.node = "NP_FUNCTION_DEFINITION";

        // The connection panel cannot change the agent's tools, so the agent keeps the ones it has now.
        await saveAgentDeclaration(clonedNode, undefined, rpcClient, (flowNode) => rpcClient
            .getBIDiagramRpcClient()
            .getSourceCode({ filePath: model?.fileName, flowNode, isFunctionNodeUpdate: isNpFunction }));
        handleCloseConnectionPanel();
    };

    const createHelperPane = useCallback<GetHelperPaneFunction>((
        fieldKey,
        exprRef,
        anchorRef,
        defaultValue,
        value,
        onChange,
        changeHelperPaneState,
        helperPaneHeight,
        recordTypeField,
        isAssignIdentifier,
        valueTypeConstraint,
        inputMode
    ) => {
        if (!selectedNode || !model) {
            return <></>;
        }

        return createPromptHelperPane({
            selectedNode,
            model,
            fieldKey,
            exprRef,
            anchorRef,
            defaultValue,
            value,
            onChange,
            changeHelperPaneState,
            helperPaneHeight,
            recordTypeField,
            valueTypeConstraint,
            inputMode,
            completions,
            filteredCompletions,
            projectPath,
            rpcClient,
            debouncedRetrieveCompletions
        });
    }, [model, projectPath, completions, filteredCompletions, debouncedRetrieveCompletions, rpcClient, selectedNode]);

    const productMode = useProductMode();
    const agentEditor = useAgentEditorController({
        projectPath,
        filePath,
        onModelSelect: handleEditAgentModel,
        onRefresh: (position) => {
            deferredRefreshRef.current = false;
            return isAgentType ? getAgentTypeModel(position) : getAgentModel(position);
        },
        onLoadingChange: (loading) => {
            editorLoadingRef.current = loading;
            setShowProgressIndicator(loading);
        },
        // Tool deletions save without the progress bar or the canvas lock; content updates wait for them to finish.
        onBackgroundSaveChange: (saving) => {
            backgroundSaveRef.current = saving;
        },
        resolveAgentNode: (node) => agentDeclRef.current ?? node,
        onChat: productMode === ProductMode.AGENT_BUILDER ? undefined : (node) => startAgentChat(node, filePath, rpcClient),
        onAddTrigger: (node) => startAddAgentTrigger(node, rpcClient),
        onEditTrigger: (usage, node) => void startEditAgentTrigger(node, usage, rpcClient),
        onDeleteTrigger: (usage) => void deleteAgentTrigger(usage),
        onTryTrigger: (usage) => void tryAgentTrigger(usage),
    });

    agentEditorViewRef.current = agentEditor.view;
    const { syncToolEdits } = agentEditor;
    useEffect(() => {
        syncToolEdits(model);
    }, [model, syncToolEdits]);

    const { deletingTools, addingTools } = agentEditor;
    const shownModel = useMemo(() => drawToolEdits(flowModel, deletingTools, addingTools), [flowModel, deletingTools, addingTools]);
    const drawnModel = useStableFlow(shownModel);
    agentPanelRef.current = agentPanel;
    useEffect(() => {
        if (agentEditor.view === "NONE" && agentPanel === "NONE" && deferredRefreshRef.current) {
            deferredRefreshRef.current = false;
            refreshFocusModel();
        }
    }, [agentEditor.view, agentPanel]);

    const isAgentPanelOpen = agentPanel !== "NONE" || showConnectionPanel || agentEditor.view !== "NONE";
    const confirmDiscard = useConfirmDiscard();
    const handleOverlayClick = () => {
        if (showConnectionPanel) {
            handleCloseConnectionPanel();
        } else if (agentPanel !== "NONE") {
            handleCloseAgentPanel();
        } else {
            agentEditor.cancel();
        }
    };

    const assistantName = useAssistantName();

    const memoizedDiagramProps = useMemo(
        () => ({
            model: flowModel,
            onAddComment: handleOnAddComment,
            onNodeSelect: handleOnEditNode,
            onNodeSave: handleOnFormSubmit,
            goToSource: handleOnGoToSource,
            addBreakpoint: handleAddBreakpoint,
            removeBreakpoint: handleRemoveBreakpoint,
            openView: handleOpenView,
            goToAgent: handleGoToAgent,
            projectPath,
            breakpointInfo,
            expressionContext: {
                completions: filteredCompletions,
                triggerCharacters: TRIGGER_CHARACTERS,
                retrieveCompletions: handleRetrieveCompletions,
                onCompletionItemSelect: handleCompletionItemSelect,
                onBlur: handleExpressionEditorBlur,
                onCancel: handleExpressionEditorCancel,
                getHelperPane: createHelperPane,
                getExpressionTokens: handleGetExpressionTokens
            },
            aiNodes: {
                onModelSelect: handleOnEditNPFunctionModel,
            },
            aiAssistantName: assistantName,
        }),
        [flowModel, projectPath, breakpointInfo, filteredCompletions, createHelperPane, handleGetExpressionTokens, assistantName]
    );

    const noop = () => { };

    const onAgentDeleted = useCallback((deleted: boolean) => {
        if (deleted && !embedded) {
            rpcClient.getVisualizerRpcClient().goHome({ isPackageOverview: true });
        }
    }, [rpcClient, embedded]);
    const agentDeletion = useAgentDeletion(rpcClient, projectPath, onAgentDeleted);
    const requestAgentDeletion = (node: FlowNode) => {
        const agent = agentDeclRef.current ?? node;
        void agentDeletion.request({
            path: filePath,
            startLine: agent.codedata.lineRange.startLine.line,
            name: String(agent.properties?.variable?.value ?? ""),
            kind: "agent",
        });
    };

    const agentFocusDiagramProps = useMemo(
        () => ({
            model: drawnModel,
            onNodeSelect: isAgentType ? handleEditAgentTypeForm : handleEditAgentForm,
            onAddNode: noop,
            onDeleteNode: requestAgentDeletion,
            goToSource: handleOnGoToSource,
            openView: handleOpenView,
            goToAgent: handleGoToAgent,
            goToAgentDefinition: handleGoToAgentDefinition,
            getAgentDefinitionLocation: handleGetAgentDefinitionLocation,
            projectPath,
            breakpointInfo,
            readOnly: showProgressIndicator,
            isAgentFocusView: true,
            embedded,
            overlay: {
                visible: isAgentPanelOpen,
                onClickOverlay: () => confirmDiscard(handleOverlayClick),
            },
            agentNode: agentEditor.diagramCallbacks,
            aiAssistantName: assistantName,
        }),
        [projectPath, breakpointInfo, showProgressIndicator, embedded, isAgentPanelOpen,
            showConnectionPanel, agentPanel, agentEditor.diagramCallbacks, drawnModel, isAgentType, assistantName, agentDeletion.request]
    );

    const diagramProps = isAgentType || isAgent ? agentFocusDiagramProps : memoizedDiagramProps;

    const agentTypePromptInjection = (() => {
        const agent = (agentDeclRef.current?.metadata?.data as NodeMetadata | undefined)?.agentInfo?.systemPrompt;
        if (!agent || (!agent.role && !agent.instructions)) {
            return undefined;
        }
        return [{ component: <AgentPromptDisplay role={agent.role} instructions={agent.instructions} />, index: 0 }];
    })();

    const agentPanelTitle: string | undefined = (() => {
        if (showConnectionPanel) {
            return "Configure Model Provider Connection";
        }
        if (agentPanel === "FORM") {
            return isAgentType ? "Configure Agent" : "Edit Agent";
        }
        return agentEditor.view !== "NONE" ? getAgentEditorPanelTitle(agentEditor) : undefined;
    })();

    const agentPanelOnBack: (() => void) | undefined = (() => {
        if (showConnectionPanel) {
            if (connectionView === SidePanelView.CONNECTION_SELECT) {
                return () => setConnectionView(SidePanelView.CONNECTION_CONFIG);
            }
            if (connectionView === SidePanelView.CONNECTION_CREATE) {
                return () => setConnectionView(SidePanelView.CONNECTION_SELECT);
            }
            return undefined;
        }
        if (agentPanel === "FORM") {
            return undefined;
        }
        const backViews: AgentEditorView[] =
            ["NEW_TOOL_CUSTOM", "NEW_TOOL_CONNECTION", "NEW_TOOL_FUNCTION", "ADD_MCP", "ADD_A2A", "USE_AGENT", "NEW_TOOL_AGENT",
                "NEW_TOOL_AGENT_FORM", "NEW_TOOL_KNOWLEDGE_BASE"];
        return backViews.includes(agentEditor.view) ? agentEditor.back : undefined;
    })();

    const closeAgentPanel = showConnectionPanel ? handleCloseConnectionPanel
        : agentPanel !== "NONE" ? handleCloseAgentPanel : () => agentEditor.cancel();
    const providerPart = connectionView === SidePanelView.CONNECTION_CREATE ? "NEW_MODEL_PROVIDER" : "MODEL_PROVIDER";
    const agentScope = scopeOf(agentDeclRef.current ?? agentEditor.agentNode,
        showConnectionPanel ? providerPart : agentPanel === "FORM" ? "AGENT" : agentEditor.view, closeAgentPanel);

    const renderAgentPanelContent = () => {
        if (showConnectionPanel) {
            if (!selectedNodeRef.current) {
                return null;
            }
            return (
                <>
                    {connectionView === SidePanelView.CONNECTION_CONFIG && (
                        <ConnectionConfig
                            fileName={filePath}
                            connectionKind={selectedConnectionKind}
                            selectedNode={selectedNodeRef.current}
                            onSave={handleUpdateNodeWithConnection}
                            onNavigateToSelectionList={handleNavigateToSelectionList}
                        />
                    )}
                    {connectionView === SidePanelView.CONNECTION_SELECT && connectionLoading && (
                        <ComponentFormLoader node={connectionLoading.node} />
                    )}
                    {connectionView === SidePanelView.CONNECTION_SELECT && !connectionLoading && (
                        <ConnectionSelectionList
                            connectionKind={selectedConnectionKind}
                            selectedNode={selectedNodeRef.current}
                            onSelect={handleSelectConnection}
                            expandedGroupId={expandedGroupId}
                            onExpandedGroupChange={setExpandedGroupId}
                        />
                    )}
                    {connectionView === SidePanelView.CONNECTION_CREATE && (
                        <ConnectionCreator
                            connectionKind={selectedConnectionKind}
                            nodeFormTemplate={nodeTemplateRef.current}
                            selectedNode={selectedNodeRef.current}
                            onSave={handleUpdateNodeWithConnection}
                        />
                    )}
                </>
            );
        }
        if (agentPanel === "FORM" && agentFormNode) {
            const node = agentFormNode;
            const fieldOverrides = isAgentType
                ? buildAgentTypeFieldOverrides(node)
                : { model: { hidden: true }, type: { hidden: true }, variable: { label: "Agent Name", documentation: "Name of the agent" } };
            return (
                <FlowNodeForm
                    fileName={model?.fileName || ""}
                    node={node}
                    nodeFormTemplate={node}
                    targetLineRange={node.codedata?.lineRange as any}
                    projectPath={projectPath}
                    editForm={true}
                    onSubmit={handleSubmitAgentForm}
                    submitText={savingAgentForm ? "Saving..." : "Save"}
                    showProgressIndicator={savingAgentForm}
                    disableSaveButton={savingAgentForm}
                    fieldOverrides={fieldOverrides}
                    injectedComponents={isAgentType ? agentTypePromptInjection : undefined}
                    hideInfoBanner={isAgentType && Boolean(agentTypePromptInjection)}
                />
            );
        }
        return agentEditor.view !== "NONE" ? <AgentEditorPanelContent controller={agentEditor} /> : null;
    };

    const heldPanel = useHeldWhileClosing({ title: agentPanelTitle, content: isAgentPanelOpen ? renderAgentPanelContent() : null }, isAgentPanelOpen);

    return (
        <PanelOverlayProvider>
            <View>
                {(showProgressIndicator || connectionLoading) && model && (
                    <ProgressIndicator color={ThemeColors.PRIMARY} />
                )}
                <Container embedded={embedded}>
                    {(!model || usagesLoading) && (
                        <SpinnerContainer>
                            <ProgressRing color={ThemeColors.PRIMARY} />
                        </SpinnerContainer>
                    )}
                    {model && !usagesLoading && <MemoizedDiagram {...diagramProps} />}
                </Container>
            </View>

            <AgentScopeProvider value={agentScope}>
                <PanelContainer
                    title={heldPanel.title}
                    show={isAgentPanelOpen}
                    onClose={closeAgentPanel}
                    onBack={agentPanelOnBack}
                >
                    {heldPanel.content}
                </PanelContainer>
                <PanelOverlayRenderer />
            </AgentScopeProvider>
            {agentDeletion.dialog}
        </PanelOverlayProvider>
    );
}
