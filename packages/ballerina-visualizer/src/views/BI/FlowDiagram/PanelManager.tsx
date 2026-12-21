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

import { useEffect, useRef, useState, ReactNode } from "react";
import { Button, ThemeColors, Typography } from "@wso2/ui-toolkit";
import { PanelContainer, NodeList, CardList, ExpressionFormField, InsertTarget, InsertTargetContext } from "@wso2/ballerina-side-panel";
import { useCloudName } from "../../../providers/platform-ext-ctx-provider";
import {
    AvailableNode,
    FlowNode,
    LineRange,
    SubPanel,
    SubPanelView,
    FUNCTION_TYPE,
    EditorConfig,
    NodeKind,
} from "@wso2/ballerina-core";
import { ConnectorIcon, NodeIcon } from "@wso2/bi-diagram";
import { HelperView } from "../HelperView";
import { DataBrowserProps, takesPrompts, useValuePicker } from "../DataBrowser";
import FlowNodeForm from "../Forms/FlowNodeForm";
import { getContainerTitle, getNodeIcon, getSubPanelWidth } from "../../../utils/bi";
import styled from "@emotion/styled";
import { FormSubmitOptions } from ".";
import { ConnectionConfig, ConnectionCreator, ConnectionSelectionList, ConnectionKind } from "../../../components/ConnectionSelector";
import { AgentManagerModelProviderSection } from "../../../components/AgentManagerModels";
import { AiCatalogRefreshIndicator } from "../../../components/AiCatalogRefreshIndicator";
import { ComponentFormLoader } from "../../../components/ComponentFormLoader";
import { RelativeLoader } from "../../../components/RelativeLoader";
import { LoaderContainer } from "../../../components/RelativeLoader/styles";
import { ConnectionListItem } from "@wso2/wso2-platform-core";
import { ConnectorErrorView } from "./components/ErrorContainer";
import { formBackAvailable } from "./formBack";
import { NewActivityFromConnection } from "./NewActivityFromConnection";
import { ADD_TOOL_TITLE, addToolTitle } from "../AIChatAgent/AddTool";
import { AgentEditorPanelContent } from "../AIChatAgent/AgentEditorPanelContent";
import { ADD_SKILL_TITLE } from "../AIChatAgent/AddSkill";
import { AgentEditorController } from "../AIChatAgent/useAgentEditorController";

const Container = styled.div`
    display: flex;
    flex-direction: column;
    height: 100%;
`;


export enum SidePanelView {
    NODE_LIST = "NODE_LIST",
    FORM = "FORM",
    FUNCTION_LIST = "FUNCTION_LIST",
    WORKFLOW_LIST = "WORKFLOW_LIST",
    ACTIVITY_LIST = "ACTIVITY_LIST",
    ACTIVITY_FROM_CONNECTION = "ACTIVITY_FROM_CONNECTION",
    DATA_MAPPER_LIST = "DATA_MAPPER_LIST",
    NP_FUNCTION_LIST = "NP_FUNCTION_LIST",
    MODEL_PROVIDERS = "MODEL_PROVIDERS",
    MODEL_PROVIDER_LIST = "MODEL_PROVIDER_LIST",
    VECTOR_STORES = "VECTOR_STORES",
    VECTOR_STORE_LIST = "VECTOR_STORE_LIST",
    EMBEDDING_PROVIDERS = "EMBEDDING_PROVIDERS",
    EMBEDDING_PROVIDER_LIST = "EMBEDDING_PROVIDER_LIST",
    DATA_LOADERS = "DATA_LOADERS",
    DATA_LOADER_LIST = "DATA_LOADER_LIST",
    CHUNKERS = "CHUNKERS",
    CHUNKER_LIST = "CHUNKER_LIST",
    KNOWLEDGE_BASES = "KNOWLEDGE_BASES",
    KNOWLEDGE_BASE_LIST = "KNOWLEDGE_BASE_LIST",
    A2A_OBJECT_LIST = "A2A_OBJECT_LIST",
    // Intermediate page reached by clicking the "WSO2 Cloud Knowledge Base" box: lists existing
    // cloud knowledge bases and offers a "create new" action.
    WSO2_CLOUD_KB_LIST = "WSO2_CLOUD_KB_LIST",
    NEW_AGENT = "NEW_AGENT",
    ADD_TOOL = "ADD_TOOL",
    NEW_TOOL_CUSTOM = "NEW_TOOL_CUSTOM",
    NEW_TOOL_FROM_CONNECTION = "NEW_TOOL_FROM_CONNECTION",
    NEW_TOOL_FROM_FUNCTION = "NEW_TOOL_FROM_FUNCTION",
    USE_AGENT = "USE_AGENT",
    NEW_TOOL_FROM_AGENT = "NEW_TOOL_FROM_AGENT",
    NEW_TOOL_FROM_AGENT_FORM = "NEW_TOOL_FROM_AGENT_FORM",
    NEW_TOOL_FROM_KNOWLEDGE_BASE = "NEW_TOOL_FROM_KNOWLEDGE_BASE",
    ADD_MCP_SERVER = "ADD_MCP_SERVER",
    EDIT_MCP_SERVER = "EDIT_MCP_SERVER",
    ADD_REMOTE_AGENT = "ADD_REMOTE_AGENT",
    EDIT_REMOTE_AGENT = "EDIT_REMOTE_AGENT",
    ADD_SKILL = "ADD_SKILL",
    CONNECTION_CONFIG = "CONNECTION_CONFIG",
    CONNECTION_SELECT = "CONNECTION_SELECT",
    CONNECTION_CREATE = "CONNECTION_CREATE",
    AGENT_MEMORY_MANAGER = "AGENT_MEMORY_MANAGER",
    AGENT_MEMORY_STORE = "AGENT_MEMORY_STORE",
    AGENT_CONFIG = "AGENT_CONFIG",
    AGENT_LIST = "AGENT_LIST",
    ERROR = "ERROR",
    LOADING = "LOADING",
    ALL = "ALL"
}

interface PanelManagerProps {
    showSidePanel: boolean;
    sidePanelView: SidePanelView;
    subPanel: SubPanel;
    categories: any[];
    selectedNode?: FlowNode;
    nodeFormTemplate?: FlowNode;
    selectedClientName?: string;
    showEditForm?: boolean;
    /** True when the call form open is step 3 of the create-activity-from-connection wizard. */
    targetLineRange?: LineRange;
    connections?: any[];
    fileName?: string;
    projectPath?: string;
    editForm?: boolean;
    updatedExpressionField?: ExpressionFormField;
    showProgressIndicator?: boolean;
    canGoBack?: boolean;
    selectedConnectionKind?: ConnectionKind;
    showProgressSpinner?: boolean;
    refreshingAiComponents?: boolean;
    formLoadingNode?: AvailableNode;
    progressMessage?: string;
    progressTitle?: string;
    errorMessage?: string;
    agentEditor?: AgentEditorController;

    // Action handlers
    onClose: () => void;
    onBack?: () => void;
    onSelectNode: (nodeId: string, metadata?: any) => void;
    onAddConnection?: () => void;
    onAddFunction?: () => void;
    onAddWorkflow?: () => void;
    onAddActivity?: () => void;
    onAddActivityFromConnection?: () => void;
    onActivityFromConnectionCreated?: (activityName: string) => void;
    onActivityFromConnectionCreatedReturnToList?: (activityName: string) => void;
    onAddNPFunction?: () => void;
    onAddDataMapper?: () => void;
    onAddModelProvider?: () => void;
    onAddVectorStore?: () => void;
    onAddEmbeddingProvider?: () => void;
    onAddVectorKnowledgeBase?: () => void;
    onAddDataLoader?: () => void;
    onAddChunker?: () => void;
    onSubmitForm: (updatedNode?: FlowNode, editorConfig?: EditorConfig, options?: FormSubmitOptions) => void;
    /** The open node form began (true) or finished (false) an in-place rename of its own. */
    onInPlaceRenameChange?: (renaming: boolean) => void;
    onDiscardSuggestions: () => void;
    onSubPanel: (subPanel: SubPanel) => void;
    onUpdateExpressionField: (updatedExpressionField: ExpressionFormField) => void;
    onResetUpdatedExpressionField: () => void;
    onSearchFunction?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    // Load more pagination for the function list.
    onLoadMoreFunctionSection?: (sectionTitle: string) => void;
    onShowMoreFunctions?: () => void;
    functionSectionsWithMore?: Record<string, boolean>;
    loadingFunctionSections?: Record<string, boolean>;
    onSearchWorkflow?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    onSearchActivity?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    onSearchNpFunction?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    onSearchAll?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    onSearchModelProvider?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    onSearchVectorStore?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    onSearchEmbeddingProvider?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    onSearchVectorKnowledgeBase?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    onSearchDataLoader?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    onSearchChunker?: (searchText: string, functionType: FUNCTION_TYPE) => void;
    onSearchTextChange?: (searchText: string) => void;
    searchText?: string;
    expandedGroupId?: string | null;
    onExpandedGroupChange?: (groupId: string | null) => void;
    onAddAgent?: () => void;
    onNavigateToPanel?: (targetPanel: SidePanelView, connectionKind?: ConnectionKind) => void;
    setSidePanelView: (view: SidePanelView) => void;
    onChangeSelectedNode?: (node: FlowNode) => void;

    // AI Agent handlers
    onSelectNewConnection?: (nodeId: string, metadata?: any) => void;
    onSelectConnectorPopup?: (nodeId: string, metadata?: any) => void;
    onUpdateNodeWithConnection?: (selectedNode: FlowNode) => void;

    // Devant handlers
    onImportDevantConn?: (devantConn: ConnectionListItem) => void
    onLinkDevantProject?: () => void;
    onRefreshDevantConnections?: () => void;
    // Intermediate page rendered for the WSO2_CLOUD_KB_LIST view (existing cloud KBs + create new).
    wso2CloudKbListSection?: ReactNode;
}

const TITLE_ICON_SIZE = 18;

// A connector action shows its connector's icon, as its canvas node does.
const formTitleIcon = (view: SidePanelView, node?: FlowNode) => {
    if (view !== SidePanelView.FORM || !node) {
        return undefined;
    }
    const icon = getNodeIcon(node, undefined, undefined, TITLE_ICON_SIZE);
    const isActionCall = node.codedata.node === "REMOTE_ACTION_CALL" || node.codedata.node === "RESOURCE_ACTION_CALL";
    return isActionCall
        ? <ConnectorIcon url={node.metadata.icon} codedata={node.codedata} fallbackIcon={icon}
            style={{ width: TITLE_ICON_SIZE, height: TITLE_ICON_SIZE, fontSize: TITLE_ICON_SIZE }} />
        : icon;
};

// The palette entry that opens each list page, so its header shows the same icon.
const LIST_PAGE_NODE_KIND: Partial<Record<SidePanelView, NodeKind>> = {
    [SidePanelView.FUNCTION_LIST]: "FUNCTION",
    [SidePanelView.WORKFLOW_LIST]: "WORKFLOW_RUN",
    [SidePanelView.ACTIVITY_LIST]: "ACTIVITY_CALL",
    [SidePanelView.NP_FUNCTION_LIST]: "NP_FUNCTION",
    [SidePanelView.DATA_MAPPER_LIST]: "DATA_MAPPER_CALL",
    [SidePanelView.AGENT_LIST]: "AGENTS",
    [SidePanelView.MODEL_PROVIDER_LIST]: "MODEL_PROVIDERS",
    [SidePanelView.MODEL_PROVIDERS]: "MODEL_PROVIDERS",
    [SidePanelView.VECTOR_STORE_LIST]: "VECTOR_STORES",
    [SidePanelView.VECTOR_STORES]: "VECTOR_STORES",
    [SidePanelView.EMBEDDING_PROVIDER_LIST]: "EMBEDDING_PROVIDERS",
    [SidePanelView.EMBEDDING_PROVIDERS]: "EMBEDDING_PROVIDERS",
    [SidePanelView.KNOWLEDGE_BASE_LIST]: "KNOWLEDGE_BASES",
    [SidePanelView.KNOWLEDGE_BASES]: "KNOWLEDGE_BASES",
    [SidePanelView.WSO2_CLOUD_KB_LIST]: "KNOWLEDGE_BASES",
    [SidePanelView.DATA_LOADER_LIST]: "DATA_LOADERS",
    [SidePanelView.DATA_LOADERS]: "DATA_LOADERS",
    [SidePanelView.CHUNKER_LIST]: "CHUNKERS",
    [SidePanelView.CHUNKERS]: "CHUNKERS",
};

const CONNECTION_PAGES = [SidePanelView.CONNECTION_CONFIG, SidePanelView.CONNECTION_SELECT, SidePanelView.CONNECTION_CREATE];

const connectionTitleIcon = (view: SidePanelView, kind?: ConnectionKind) =>
    kind && CONNECTION_PAGES.includes(view) ? <NodeIcon type={kind} size={TITLE_ICON_SIZE} /> : undefined;

const panelTitleIcon = (view: SidePanelView, node?: FlowNode, kind?: ConnectionKind) =>
    formTitleIcon(view, node) ?? connectionTitleIcon(view, kind);

const listTitleIcon = (view: SidePanelView) => {
    const kind = LIST_PAGE_NODE_KIND[view];
    return kind ? <NodeIcon type={kind} size={TITLE_ICON_SIZE} /> : undefined;
};

/** What a closing panel keeps showing while it animates out: the last value it had while open. */
export function useHeldWhileClosing<T>(value: T, open: boolean): T {
    const held = useRef(value);
    if (open) {
        held.current = value;
    }
    return open ? value : held.current;
}

// Saving clears the node and then the view while the panel slides out; it keeps showing what it held instead.
const useHeldPanel = <T,>(panel: T, show: boolean, view: SidePanelView, node?: FlowNode): T =>
    useHeldWhileClosing(panel, show && !(view === SidePanelView.FORM && !node));

const formBrowserProps = (
    fileName: string | undefined,
    targetLineRange: LineRange | undefined,
    node: FlowNode | undefined,
    onSubmitForm: PanelManagerProps["onSubmitForm"]
): DataBrowserProps | undefined =>
    fileName && targetLineRange
        ? { fileName, targetLineRange, codedata: node?.codedata, onSubmitForm, takesPrompts: takesPrompts(Object.values(node?.properties ?? {})) }
        : undefined;

export function PanelManager(props: PanelManagerProps) {
    const cloud = useCloudName();
    const {
        showSidePanel,
        sidePanelView,
        subPanel,
        categories,
        selectedNode,
        nodeFormTemplate,
        selectedClientName,
        showEditForm,
        targetLineRange,
        connections,
        fileName,
        projectPath,
        editForm,
        updatedExpressionField,
        showProgressIndicator,
        canGoBack,
        selectedConnectionKind,
        showProgressSpinner = false,
        refreshingAiComponents = false,
        formLoadingNode,
        progressMessage = "Loading...",
        progressTitle,
        setSidePanelView,
        onClose,
        onBack,
        onSelectNode,
        onAddConnection,
        onAddFunction,
        onAddWorkflow,
        onAddActivity,
        onAddActivityFromConnection,
        onActivityFromConnectionCreated,
        onActivityFromConnectionCreatedReturnToList,
        onAddNPFunction,
        onAddDataMapper,
        onAddAgent,
        onAddModelProvider,
        onAddVectorStore,
        onAddEmbeddingProvider,
        onAddVectorKnowledgeBase,
        onAddDataLoader,
        onAddChunker,
        onSubmitForm,
        onInPlaceRenameChange,
        onDiscardSuggestions,
        onSubPanel,
        onUpdateExpressionField,
        onResetUpdatedExpressionField,
        onSearchFunction,
        onLoadMoreFunctionSection,
        onShowMoreFunctions,
        functionSectionsWithMore,
        loadingFunctionSections,
        onSearchWorkflow,
        onSearchActivity,
        onSearchNpFunction,
        onSearchTextChange,
        searchText,
        expandedGroupId,
        onExpandedGroupChange,
        onSearchAll,
        onSearchModelProvider,
        onSearchVectorStore,
        onSearchEmbeddingProvider,
        onSearchVectorKnowledgeBase,
        onSearchDataLoader,
        onSearchChunker,
        onSelectNewConnection,
        onSelectConnectorPopup,
        onUpdateNodeWithConnection,
        agentEditor,
        onNavigateToPanel,
        errorMessage,
        onImportDevantConn,
        onLinkDevantProject,
        onRefreshDevantConnections,
        wso2CloudKbListSection,
    } = props;
    const aiCatalogRefreshIndicator = refreshingAiComponents ? <AiCatalogRefreshIndicator /> : undefined;
    const [insertTarget, setInsertTarget] = useState<InsertTarget | null>(null);

    const findSubPanelComponent = (subPanel: SubPanel) => {
        switch (subPanel.view) {
            case SubPanelView.HELPER_PANEL:
                return (
                    <HelperView
                        filePath={subPanel.props.sidePanelData.filePath}
                        position={subPanel.props.sidePanelData.range}
                        updateFormField={onUpdateExpressionField}
                        editorKey={subPanel.props.sidePanelData.editorKey}
                        onClosePanel={onSubPanel}
                        configurePanelData={subPanel.props.sidePanelData?.configurePanelData}
                    />
                );
            default:
                return null;
        }
    };

    const renderPanelContent = () => {
        switch (sidePanelView) {
            case SidePanelView.NODE_LIST:
                return (
                    <NodeList
                        onSearchTextChange={onSearchTextChange}
                        searchText={searchText}
                        categories={categories}
                        onSelect={onSelectNode}
                        onAddConnection={onAddConnection}
                        onClose={onClose}
                        onImportDevantConn={onImportDevantConn}
                        onLinkDevantProject={onLinkDevantProject}
                        onRefreshDevantConnections={onRefreshDevantConnections}
                        cloudName={cloud}
                    />
                );

            // Each list picked from the palette is its own NodeList: the component keeps its search box in its
            // own state, so a list reached through the palette's search otherwise inherits that search text and
            // hides its empty sections (wso2/product-integrator#2624).
            case SidePanelView.FUNCTION_LIST:
                return (
                    <NodeList key={SidePanelView.FUNCTION_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onSearchTextChange={(searchText) => onSearchFunction?.(searchText, FUNCTION_TYPE.REGULAR)}
                        onAddFunction={onAddFunction}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Functions"}
                        searchPlaceholder={"Search library functions"}
                        searchText={searchText}
                        onBack={canGoBack ? onBack : undefined}
                        onLoadMoreSection={onLoadMoreFunctionSection}
                        sectionsWithMore={functionSectionsWithMore}
                        loadingSections={loadingFunctionSections}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.WORKFLOW_LIST:
                return (
                    <NodeList key={SidePanelView.WORKFLOW_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onSearchTextChange={(searchText) => onSearchWorkflow?.(searchText, FUNCTION_TYPE.REGULAR)}
                        onAddFunction={onAddWorkflow}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Durable Workflows"}
                        searchPlaceholder={"Search durable workflows"}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.ACTIVITY_LIST:
                return (
                    <NodeList key={SidePanelView.ACTIVITY_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onSearchTextChange={(searchText) => onSearchActivity?.(searchText, FUNCTION_TYPE.REGULAR)}
                        onAddFunction={onAddActivity}
                        onAdd={onAddActivityFromConnection}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Activities"}
                        searchPlaceholder={"Search activities"}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.ACTIVITY_FROM_CONNECTION:
                return (
                    <NewActivityFromConnection
                        fileName={fileName}
                        onActivityCreated={onActivityFromConnectionCreated}
                        onActivityCreatedReturnToList={onActivityFromConnectionCreatedReturnToList}
                    />
                );

            case SidePanelView.NP_FUNCTION_LIST:
                return (
                    <NodeList key={SidePanelView.NP_FUNCTION_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onSearchTextChange={(searchText) => onSearchAll?.(searchText, FUNCTION_TYPE.REGULAR)}
                        onAddFunction={onAddNPFunction}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Natural Functions"}
                        searchText={searchText}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.DATA_MAPPER_LIST:
                return (
                    <NodeList key={SidePanelView.DATA_MAPPER_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onSearchTextChange={(searchText) =>
                            onSearchFunction(searchText, FUNCTION_TYPE.EXPRESSION_BODIED)
                        }
                        onAddFunction={onAddDataMapper}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Data Mappers"}
                        searchText={searchText}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.AGENT_LIST:
                return (
                    <NodeList key={SidePanelView.AGENT_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onAdd={onAddAgent}
                        addButtonLabel={"Add Agent"}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Agents"}
                        searchPlaceholder={"Search agents"}
                        searchText={searchText}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.MODEL_PROVIDER_LIST:
                return (
                    <NodeList key={SidePanelView.MODEL_PROVIDER_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onAdd={onAddModelProvider}
                        addButtonLabel={"Add Model Provider"}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Model Providers"}
                        searchPlaceholder={"Search model providers"}
                        onSearchTextChange={(searchText) => onSearchModelProvider?.(searchText, FUNCTION_TYPE.REGULAR)}
                        searchText={searchText}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.A2A_OBJECT_LIST:
                return (
                    <NodeList key={SidePanelView.A2A_OBJECT_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onClose={onClose}
                        title={categories?.[0]?.title}
                        searchPlaceholder={`Search ${(categories?.[0]?.title ?? "").toLowerCase()}`}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.MODEL_PROVIDERS:
                return (
                    <CardList
                        categories={categories}
                        onSelect={onSelectNode}
                        leadingSection={<AgentManagerModelProviderSection categories={categories} onSelect={onSelectNode} />}
                        extraSection={aiCatalogRefreshIndicator}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Model Providers"}
                        searchPlaceholder={"Search model providers"}
                        onBack={canGoBack ? onBack : undefined}
                        expandedGroupId={expandedGroupId}
                        onExpandedGroupChange={onExpandedGroupChange}
                    />
                );

            case SidePanelView.VECTOR_STORE_LIST:
                return (
                    <NodeList key={SidePanelView.VECTOR_STORE_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onAdd={onAddVectorStore}
                        addButtonLabel={"Add Vector Store"}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Vector Stores"}
                        searchPlaceholder={"Search vector stores"}
                        onSearchTextChange={(searchText) => onSearchVectorStore?.(searchText, FUNCTION_TYPE.REGULAR)}
                        searchText={searchText}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.VECTOR_STORES:
                return (
                    <CardList
                        categories={categories}
                        onSelect={onSelectNode}
                        extraSection={aiCatalogRefreshIndicator}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Vector Stores"}
                        searchPlaceholder={"Search vector stores"}
                        onBack={canGoBack ? onBack : undefined}
                        expandedGroupId={expandedGroupId}
                        onExpandedGroupChange={onExpandedGroupChange}
                    />
                );

            case SidePanelView.EMBEDDING_PROVIDER_LIST:
                return (
                    <NodeList key={SidePanelView.EMBEDDING_PROVIDER_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onAdd={onAddEmbeddingProvider}
                        addButtonLabel={"Add Embedding Provider"}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Embedding Providers"}
                        searchPlaceholder={"Search embedding providers"}
                        onSearchTextChange={(searchText) =>
                            onSearchEmbeddingProvider?.(searchText, FUNCTION_TYPE.REGULAR)
                        }
                        searchText={searchText}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.EMBEDDING_PROVIDERS:
                return (
                    <CardList
                        categories={categories}
                        onSelect={onSelectNode}
                        extraSection={aiCatalogRefreshIndicator}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Embedding Providers"}
                        searchPlaceholder={"Search embedding providers"}
                        onBack={canGoBack ? onBack : undefined}
                        expandedGroupId={expandedGroupId}
                        onExpandedGroupChange={onExpandedGroupChange}
                    />
                );

            case SidePanelView.KNOWLEDGE_BASE_LIST:
                return (
                    <NodeList key={SidePanelView.KNOWLEDGE_BASE_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onAdd={onAddVectorKnowledgeBase}
                        addButtonLabel={"Add Knowledge Base"}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Knowledge Bases"}
                        searchPlaceholder={"Search knowledge bases"}
                        onSearchTextChange={(searchText) =>
                            onSearchVectorKnowledgeBase?.(searchText, FUNCTION_TYPE.REGULAR)
                        }
                        searchText={searchText}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.KNOWLEDGE_BASES:
                return (
                    <CardList
                        categories={categories}
                        onSelect={onSelectNode}
                        extraSection={aiCatalogRefreshIndicator}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Knowledge Bases"}
                        searchPlaceholder={"Search knowledge bases"}
                        onBack={canGoBack ? onBack : undefined}
                        expandedGroupId={expandedGroupId}
                        onExpandedGroupChange={onExpandedGroupChange}
                    />
                );

            case SidePanelView.WSO2_CLOUD_KB_LIST:
                return (
                    <CardList
                        categories={[]}
                        onSelect={onSelectNode}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={`${cloud} Knowledge Bases`}
                        searchPlaceholder={"Search knowledge bases"}
                        onBack={canGoBack ? onBack : undefined}
                        extraSection={wso2CloudKbListSection}
                    />
                );

            case SidePanelView.DATA_LOADER_LIST:
                return (
                    <NodeList key={SidePanelView.DATA_LOADER_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onAdd={onAddDataLoader}
                        addButtonLabel={"Add Data Loader"}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Data Loaders"}
                        searchPlaceholder={"Search data loaders"}
                        onSearchTextChange={(searchText) =>
                            onSearchDataLoader?.(searchText, FUNCTION_TYPE.REGULAR)
                        }
                        searchText={searchText}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.DATA_LOADERS:
                return (
                    <CardList
                        categories={categories}
                        onSelect={onSelectNode}
                        extraSection={aiCatalogRefreshIndicator}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Data Loaders"}
                        searchPlaceholder={"Search data loaders"}
                        onBack={canGoBack ? onBack : undefined}
                        expandedGroupId={expandedGroupId}
                        onExpandedGroupChange={onExpandedGroupChange}
                    />
                );

            case SidePanelView.CHUNKER_LIST:
                return (
                    <NodeList key={SidePanelView.CHUNKER_LIST}
                        categories={categories}
                        onSelect={onSelectNode}
                        onAdd={onAddChunker}
                        addButtonLabel={"Add Chunker"}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Chunkers"}
                        searchPlaceholder={"Search chunkers"}
                        onSearchTextChange={(searchText) =>
                            onSearchChunker?.(searchText, FUNCTION_TYPE.REGULAR)
                        }
                        searchText={searchText}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.CHUNKERS:
                return (
                    <CardList
                        categories={categories}
                        onSelect={onSelectNode}
                        extraSection={aiCatalogRefreshIndicator}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"Chunkers"}
                        searchPlaceholder={"Search chunkers"}
                        onBack={canGoBack ? onBack : undefined}
                        expandedGroupId={expandedGroupId}
                        onExpandedGroupChange={onExpandedGroupChange}
                    />
                );

            case SidePanelView.AGENT_MEMORY_MANAGER:
            case SidePanelView.AGENT_MEMORY_STORE:
            case SidePanelView.ADD_TOOL:
            case SidePanelView.NEW_TOOL_CUSTOM:
            case SidePanelView.NEW_TOOL_FROM_CONNECTION:
            case SidePanelView.NEW_TOOL_FROM_FUNCTION:
            case SidePanelView.USE_AGENT:
            case SidePanelView.NEW_TOOL_FROM_AGENT:
            case SidePanelView.NEW_TOOL_FROM_AGENT_FORM:
            case SidePanelView.NEW_TOOL_FROM_KNOWLEDGE_BASE:
            case SidePanelView.ADD_MCP_SERVER:
            case SidePanelView.EDIT_MCP_SERVER:
            case SidePanelView.ADD_REMOTE_AGENT:
            case SidePanelView.EDIT_REMOTE_AGENT:
            case SidePanelView.ADD_SKILL:
                return agentEditor ? <AgentEditorPanelContent controller={agentEditor} /> : null;

            case SidePanelView.CONNECTION_CONFIG:
                return (
                    <ConnectionConfig
                        fileName={fileName}
                        connectionKind={selectedConnectionKind}
                        selectedNode={selectedNode}
                        onSave={onUpdateNodeWithConnection}
                        onNavigateToSelectionList={() => onNavigateToPanel?.(SidePanelView.CONNECTION_SELECT)}
                    />
                );

            case SidePanelView.CONNECTION_SELECT:
                return (
                    <ConnectionSelectionList
                        connectionKind={selectedConnectionKind}
                        onSelect={onSelectNewConnection}
                        expandedGroupId={expandedGroupId}
                        onExpandedGroupChange={onExpandedGroupChange}
                    />
                );

            case SidePanelView.CONNECTION_CREATE:
                return (
                    <ConnectionCreator
                        connectionKind={selectedConnectionKind}
                        nodeFormTemplate={nodeFormTemplate}
                        selectedNode={selectedNode}
                        onSave={onUpdateNodeWithConnection}
                    />
                );

            case SidePanelView.ERROR:
                return (
                    <ConnectorErrorView
                        errorMessage={errorMessage}
                        onRetry={onBack}
                    />
                );

            case SidePanelView.LOADING:
                return (
                    <NodeList
                        loading
                        categories={categories}
                        onSelect={onSelectNode}
                        onSelectConnector={onSelectConnectorPopup}
                        onSearchTextChange={onSearchTextChange}
                        searchText={searchText}
                        onClose={onClose}
                        title={"All Components"}
                        searchPlaceholder={"Search all components"}
                        onBack={canGoBack ? onBack : undefined}
                        cloudName={cloud}
                    />
                );

            case SidePanelView.FORM:
                return (
                    <>
                    <FlowNodeForm
                        key={selectedNode?.id ?? 'no-node'}
                        fileName={fileName}
                        node={selectedNode}
                        nodeFormTemplate={nodeFormTemplate}
                        connections={connections}
                        clientName={selectedClientName}
                        targetLineRange={targetLineRange}
                        projectPath={projectPath}
                        editForm={editForm}
                        onSubmit={onSubmitForm}
                        onInPlaceRenameChange={onInPlaceRenameChange}
                        showProgressIndicator={showProgressIndicator}
                        subPanelView={subPanel.view}
                        openSubPanel={onSubPanel}
                        updatedExpressionField={updatedExpressionField}
                        resetUpdatedExpressionField={onResetUpdatedExpressionField}
                        // Inserts a field's "+ New Variable" before this node. Kept apart from onSubmit:
                        // not every form's save can take a variable (see FlowNodeForm).
                        onSaveNewVariable={onSubmitForm}
                        navigateToPanel={onNavigateToPanel}
                        onClose={onClose}
                    />
                    </>
                );

            case SidePanelView.ALL:
                return (
                    <NodeList
                        categories={categories}
                        onSelect={onSelectNode}
                        onSelectConnector={onSelectConnectorPopup}
                        onSearchTextChange={onSearchTextChange}
                        searchText={searchText}
                        onClose={onClose}
                        titleIcon={listTitleIcon(sidePanelView)}
                        title={"All Components"}
                        searchPlaceholder={"Search all components"}
                        onBack={canGoBack ? onBack : undefined}
                        onShowMoreFunctions={onShowMoreFunctions}
                        cloudName={cloud}
                    />
                );

            default:
                return null;
        }
    };

    const onBackCallback = (() => {
        switch (sidePanelView) {
            case SidePanelView.NEW_TOOL_CUSTOM:
            case SidePanelView.NEW_TOOL_FROM_CONNECTION:
            case SidePanelView.NEW_TOOL_FROM_FUNCTION:
            case SidePanelView.USE_AGENT:
            case SidePanelView.NEW_TOOL_FROM_KNOWLEDGE_BASE:
            case SidePanelView.ADD_MCP_SERVER:
                return () => agentEditor ? agentEditor.back() : setSidePanelView(SidePanelView.ADD_TOOL);
            case SidePanelView.NEW_TOOL_FROM_AGENT:
            case SidePanelView.ADD_REMOTE_AGENT:
                return () => agentEditor ? agentEditor.back() : setSidePanelView(SidePanelView.USE_AGENT);
            case SidePanelView.NEW_TOOL_FROM_AGENT_FORM:
                return () => agentEditor ? agentEditor.back() : setSidePanelView(SidePanelView.NEW_TOOL_FROM_AGENT);
            case SidePanelView.CONNECTION_SELECT:
            case SidePanelView.CONNECTION_CREATE:
                return onBack;
            case SidePanelView.ACTIVITY_FROM_CONNECTION:
                return canGoBack ? onBack : undefined;
            case SidePanelView.FORM:
                return formBackAvailable(showEditForm, canGoBack, selectedNode) ? onBack : undefined;
            default:
                return undefined;
        }
    })();

    const agentPanelTitle = (() => {
        switch (sidePanelView) {
            case SidePanelView.AGENT_MEMORY_MANAGER:
                return "Configure Memory";
            case SidePanelView.AGENT_MEMORY_STORE:
                return "Configure Memory Store";
            case SidePanelView.USE_AGENT:
                return addToolTitle("AGENT");
            case SidePanelView.NEW_TOOL_FROM_AGENT:
            case SidePanelView.NEW_TOOL_FROM_AGENT_FORM:
                return addToolTitle("AGENT");
            case SidePanelView.NEW_TOOL_FROM_KNOWLEDGE_BASE:
                return addToolTitle("KNOWLEDGE_BASE");
            case SidePanelView.ADD_MCP_SERVER:
                return addToolTitle("MCP");
            case SidePanelView.EDIT_MCP_SERVER:
                return "Edit MCP Server";
            case SidePanelView.ADD_REMOTE_AGENT:
                return addToolTitle("REMOTE_AGENT");
            case SidePanelView.EDIT_REMOTE_AGENT:
                return "Edit A2A Agent";
            case SidePanelView.NEW_TOOL_FROM_CONNECTION:
                return addToolTitle("CONNECTION");
            case SidePanelView.NEW_TOOL_FROM_FUNCTION:
                return addToolTitle("FUNCTION");
            case SidePanelView.NEW_TOOL_CUSTOM:
                return addToolTitle("CUSTOM");
            case SidePanelView.ADD_TOOL:
                return ADD_TOOL_TITLE;
            case SidePanelView.ADD_SKILL:
                return ADD_SKILL_TITLE;
            default:
                return undefined;
        }
    })();

    const panel = {
        title: showProgressSpinner && progressTitle
            ? progressTitle
            : agentPanelTitle ?? getContainerTitle(sidePanelView, selectedNode, selectedClientName,
                selectedConnectionKind),
        titleIcon: panelTitleIcon(sidePanelView, selectedNode, selectedConnectionKind),
        content: (
            <Container onClick={onDiscardSuggestions}>
                {showProgressSpinner && formLoadingNode && <ComponentFormLoader node={formLoadingNode} />}
                {showProgressSpinner && !formLoadingNode && (
                    <LoaderContainer>
                        <RelativeLoader message={progressMessage} />
                    </LoaderContainer>
                )}
                {!showProgressSpinner && (
                    renderPanelContent()
                )}
            </Container>
        ),
    };
    const shown = useHeldPanel(panel, showSidePanel, sidePanelView, selectedNode);

    const subPanelContent = findSubPanelComponent(subPanel);
    const browserProps = sidePanelView === SidePanelView.FORM && !subPanelContent
        ? formBrowserProps(fileName, targetLineRange, selectedNode, onSubmitForm)
        : undefined;
    const { context: insertContext, picker } = useValuePicker(browserProps, insertTarget, setInsertTarget);

    return (
        <InsertTargetContext.Provider value={insertContext}>
            {picker}
            <PanelContainer
                title={shown.title}
                titleIcon={shown.titleIcon}
                show={showSidePanel}
                onClose={onClose}
                onBack={onBackCallback}
                subPanelWidth={getSubPanelWidth(subPanel)}
                subPanel={subPanelContent}
            >
                {shown.content}
            </PanelContainer>
        </InsertTargetContext.Provider>
    );
}
