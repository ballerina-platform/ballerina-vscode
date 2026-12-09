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

import React, { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
    Button,
    Codicon,
    SearchBox,
    SidePanelBody,
    Switch,
    TextArea,
    Typography,
    ThemeColors,
    Tooltip,
} from "@wso2/ui-toolkit";
import styled from "@emotion/styled";
import { CloseIcon, LogIcon } from "../../resources";
import { PanelHeader } from "../Panel";
import { Category, Item, Node } from "./types";
import { cloneDeep, debounce } from "lodash";
import { GroupListSkeleton, NodeGridSkeleton, NodeListSkeleton } from "../Skeletons";
import { LoadMoreButton } from "../LoadMoreButton";
import GroupList from "../GroupList";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { ProductMode, seededProductMode } from "@wso2/ballerina-core";
import { getExpandedCategories, setExpandedCategories, getDefaultExpandedState } from "../../utils/localStorage";
import { ConnectionListItem } from "@wso2/wso2-platform-core";
import { cloudName as defaultCloudName } from "@wso2/ballerina-core/lib/rpc-types/platform-ext/interfaces";
import {
    CURRENT_INTEGRATION_CATEGORY_TITLE,
    getCategoryActions,
    isCategoryFixed,
    normalizeCategoryTitle,
    shouldShowEmptyCategory,
    shouldUseConnectionContainer
} from "./categoryConfig";
import { stripHtmlTags } from "../Form/utils";
import { matchesWithinGroups } from "../../utils/searchWords";

namespace S {
    export const Container = styled.div<{}>`
        width: 100%;
    `;

    export const HeaderContainer = styled.div<{}>`
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        padding: 16px;
    `;

    export const PanelBody = styled(SidePanelBody)`
        height: calc(100vh - 100px);
        padding-top: 0;
        overflow-y: auto;
    `;

    export const StyledSearchInput = styled(SearchBox)`
        height: 30px;
    `;

    export const CategoryRow = styled.div<{ showBorder?: boolean }>`
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        align-items: flex-start;
        width: 100%;
        margin-top: 0;
        margin-bottom: 0;
        padding-bottom: 0;
        border-bottom: none;
    `;

    export const Row = styled.div<{}>`
        display: flex;
        flex-direction: row;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        margin-top: 4px;
        margin-bottom: 4px;
        width: 100%;
    `;

    export const Grid = styled.div<{ columns: number }>`
        display: grid;
        grid-template-columns: repeat(${({ columns }) => columns}, minmax(0, 1fr));
        gap: 8px;
        width: 100%;
        margin-top: 8px;
        margin-bottom: 12px;
    `;

    export const Title = styled.div<{}>`
        font-size: 14px;
        font-family: GilmerBold;
        white-space: nowrap;
        &:first {
            margin-top: 0;
        }
    `;

    export const SubTitle = styled.div<{}>`
        font-size: 12px;
        opacity: 0.9;
    `;

    export const Description = styled(Typography)`
        width: 100%;
        font-weight: normal;
        font-size: 13px !important;
        margin: 0 0 12px !important;
        color: var(--vscode-descriptionForeground);
    `;

    export const BodyText = styled.div<{}>`
        font-size: 11px;
        opacity: 0.5;
    `;

    export const TooltipMarkdown = styled.div`
        font-size: 12px;
        line-height: 1.4;
        font-family: var(--vscode-font-family);

        p {
            margin: 0 0 6px 0;
        }

        p:last-of-type {
            margin-bottom: 0;
        }

        pre {
            display: none;
        }

        code {
            display: inline;
        }

        ul,
        ol {
            margin: 6px 0;
            padding-left: 18px;
        }

        li {
            margin: 2px 0;
        }
    `;

    export const TooltipCode = styled.code`
        display: block;
        margin-top: 6px;
        font-family: var(--vscode-editor-font-family);
        opacity: 0.85;
    `;

    export const Component = styled.div<{ enabled?: boolean }>`
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 5px;
        padding: 5px;
        border: 1px solid ${ThemeColors.OUTLINE_VARIANT};
        border-radius: 5px;
        min-height: 36px;
        cursor: ${({ enabled }) => (enabled ? "pointer" : "not-allowed")};
        font-size: 14px;
        min-width: 160px;
        max-width: 100%;
        ${({ enabled }) => !enabled && "opacity: 0.5;"}
        &:hover {
            ${({ enabled }) =>
                enabled &&
                `
                background-color: ${ThemeColors.PRIMARY_CONTAINER};
                border: 1px solid ${ThemeColors.HIGHLIGHT};
            `}
        }
    `;

    // Long node names wrap onto a second line instead of being cut: two columns of a side
    // panel are too narrow for a long activity or function name on one line.
    export const ComponentTitle = styled.div`
        flex: 1;
        min-width: 0;
        line-height: 1.25;
        overflow: hidden;
        overflow-wrap: anywhere;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
    `;

    export const IconContainer = styled.div`
        padding: 0 4px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        & svg {
            height: 16px;
            width: 16px;
        }
    `;

    export const HorizontalLine = styled.hr`
        width: 100%;
        border: 0;
        border-top: 1px solid ${ThemeColors.OUTLINE_VARIANT};
    `;

    export const CloseButton = styled(Button)`
        position: absolute;
        right: 10px;
        border-radius: 5px;
    `;

    export const HighlightedButton = styled.div`
        margin-top: 10px;
        margin-bottom: 12px;
        width: 100%;
        display: flex;
        flex-direction: row;
        justify-content: center;
        align-items: center;
        gap: 8px;
        padding: 6px 2px;
        color: ${ThemeColors.PRIMARY};
        border: 1px dashed ${ThemeColors.PRIMARY};
        border-radius: 5px;
        cursor: pointer;
        &:hover {
            border: 1px solid ${ThemeColors.PRIMARY};
            background-color: ${ThemeColors.PRIMARY_CONTAINER};
        }
    `;

    export const AiContainer = styled.div`
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 10px;
        width: 100%;
        margin-top: 20px;
    `;

    export const AdvancedSubcategoryContainer = styled.div<{ isLast?: boolean }>`
        display: flex;
        flex-direction: column;
        width: 100%;
        ${({ isLast }) => isLast && "padding-bottom: 6px;"}
    `;

    export const AdvancedSubcategoryHeader = styled.div`
        display: flex;
        flex-direction: row;
        justify-content: space-between;
        align-items: center;
        padding: 4px 12px;
        margin: 0 -12px;
        border-radius: 5px;
        cursor: pointer;
        transition: all 0.2s ease;
        border: 1px solid transparent;

        &:hover {
            background-color: ${ThemeColors.PRIMARY_CONTAINER};
        }

        &:hover > div:first-of-type {
            opacity: 1;
            color: ${ThemeColors.PRIMARY};
        }
    `;


    export const AdvancedSubTitle = styled.div<{ muted?: boolean }>`
        font-size: 12px;
        opacity: ${(props) => (props.muted ? 0.7 : 0.9)};
        color: ${(props) => (props.muted ? ThemeColors.ON_SURFACE_VARIANT : "inherit")};
        transition: all 0.2s ease;
    `;

    export const CategoryHeader = styled.div<{ fullWidth?: boolean }>`
        display: flex;
        flex-direction: row;
        justify-content: space-between;
        align-items: center;
        width: -webkit-fill-available;
        padding: 12px;
        cursor: pointer;
        transition: all 0.2s ease;
        border-radius: 5px;
        margin: ${({ fullWidth }) => fullWidth ? '0 -12px' : '0'};
        
        &:hover {
            background-color: ${ThemeColors.PRIMARY_CONTAINER};
        }
    `;

    export const CategoryHeaderFixed = styled.div<{ fullWidth?: boolean }>`
        display: flex;
        flex-direction: row;
        justify-content: space-between;
        align-items: center;
        width: -webkit-fill-available;
        padding: 12px;
        cursor: default;
        border-radius: 5px;
        margin: ${({ fullWidth }) => fullWidth ? '0 -12px' : '0'};
    `;

    export const CategoryCard = styled.div<{ hasBackground?: boolean }>`
        align-self: stretch;
        background-color: ${({ hasBackground }) => hasBackground ? `rgba(255, 255, 255, 0.02)` : 'transparent'};
        border-radius: 5px;
        padding: ${({ hasBackground }) => hasBackground ? '0 12px' : '0'};
        margin-bottom: 16px;
        border: ${({ hasBackground }) => hasBackground ? `1px solid ${ThemeColors.OUTLINE_VARIANT}` : 'none'};
        transition: all 0.2s ease;
        
        &:hover {
            ${({ hasBackground }) => hasBackground && `
                background-color: rgba(255, 255, 255, 0.04);
            `}
        }
    `;

    export const ChevronIcon = styled.div<{ isExpanded: boolean }>`
        transition: transform 0.2s ease;
        transform: ${({ isExpanded }) => isExpanded ? 'rotate(-90deg)' : 'rotate(90deg)'};
        display: flex;
        align-items: center;
        justify-content: center;
    `;

    export const CategorySeparator = styled.div`
        width: 100%;
        height: 1px;
        background-color: ${ThemeColors.OUTLINE_VARIANT};
        margin: 16px 0;
    `;
}

// Subcategories rendered as chevron-collapsible sections that start collapsed,
// in addition to the generic "More" section.
const COLLAPSED_SUBCATEGORIES = ["Child Workflows"];

interface NodeListProps {
    categories: Category[];
    showAiPanel?: boolean;
    title?: string;
    titleIcon?: React.ReactNode;
    description?: string;
    onSelect: (id: string, metadata?: any) => void;
    onSelectConnector?: (id: string, metadata?: any) => void; // For connector routing
    onSearchTextChange?: (text: string) => void;
    onAddConnection?: () => void;
    onAddFunction?: () => void;
    onAdd?: () => void;
    addButtonLabel?: string;
    connectionAddLabel?: string;
    onBack?: () => void;
    onClose?: () => void;
    searchPlaceholder?: string;
    onImportDevantConn?: (devantConn: ConnectionListItem) => void;
    onLinkDevantProject?: () => void;
    onRefreshDevantConnections?: () => void;
    /** The cloud's name as the person knows it, for the cloud connection actions. */
    cloudName?: string;
    searchText?: string;
    panelBodySx?: React.CSSProperties;
    alwaysCollapsedCategories?: string[];
    alwaysExpandedCategories?: string[];
    loading?: boolean;
    // Per-section pagination. Expanded categories with more results get a Load more button; clicking it asks
    // the parent to fetch and append one page for that category. loadingSections disables the button while fetching.
    onLoadMoreSection?: (sectionTitle: string) => void;
    sectionsWithMore?: Record<string, boolean>;
    loadingSections?: Record<string, boolean>;
    // Opens the function search for the current query. A search spanning several kinds shows only the first
    // functions, so this offers the full, paginated list.
    onShowMoreFunctions?: () => void;
}

export function NodeList(props: NodeListProps) {
    const {
        categories,
        showAiPanel,
        title,
        titleIcon,
        description,
        onSelect,
        onSelectConnector,
        onSearchTextChange,
        onAddConnection,
        onAddFunction,
        onAdd,
        addButtonLabel,
        connectionAddLabel,
        onBack,
        onClose,
        searchPlaceholder,
        onImportDevantConn,
        onLinkDevantProject,
        onRefreshDevantConnections,
        cloudName = defaultCloudName(),
        panelBodySx,
        alwaysCollapsedCategories,
        alwaysExpandedCategories,
        loading,
        onLoadMoreSection,
        sectionsWithMore,
        loadingSections,
        onShowMoreFunctions
    } = props;

    const [searchText, setSearchText] = useState<string>("");
    const [showGeneratePanel, setShowGeneratePanel] = useState(false);

    useEffect(() => {
        if (props.searchText !== undefined) {
            setSearchText(props.searchText);
        }
    }, [props.searchText]);
    const [isSearching, setIsSearching] = useState(false);
    const [expandedMoreSections, setExpandedMoreSections] = useState<Record<string, boolean>>({});
    const [expandedCategories, setExpandedCategoriesState] = useState<Record<string, boolean>>({});
    const [searchCollapsedCategories, setSearchCollapsedCategories] = useState<Record<string, boolean>>({});
    const [searchCollapsedMoreSections, setSearchCollapsedMoreSections] = useState<Record<string, boolean>>({});
    const [searchCollapsedConnections, setSearchCollapsedConnections] = useState<Record<string, boolean>>({});
    const { rpcClient } = useRpcContext();
    const [isNPSupported, setIsNPSupported] = useState(false);

    useEffect(() => {
        rpcClient
            .getCommonRpcClient()
            .isNPSupported()
            .then((supported) => {
                setIsNPSupported(supported);
            });
    }, []);

    // Initialize expanded categories state from localStorage
    useEffect(() => {
        if (categories && categories.length > 0) {
            const categoryTitles = categories.map(cat => cat.title);
            const storedState = getExpandedCategories();
            const defaultState = getDefaultExpandedState(categoryTitles);
            
            // Merge stored state with defaults, prioritizing stored state
            const mergedState = { ...defaultState, ...storedState };

            // Force specified categories to always start collapsed
            if (alwaysCollapsedCategories) {
                alwaysCollapsedCategories.forEach((cat) => {
                    mergedState[cat] = false;
                });
            }

            if (alwaysExpandedCategories) {
                alwaysExpandedCategories.forEach((cat) => {
                    mergedState[cat] = true;
                });
            }

            setExpandedCategoriesState(mergedState);
        }
    }, [categories]);

    useEffect(() => {
        if (onSearchTextChange) {
            if (!searchText.trim()) {
                setIsSearching(false);
                debouncedSearch.cancel();
                onSearchTextChange("");
                return;
            }
            setIsSearching(true);
            debouncedSearch(searchText);
            return () => debouncedSearch.cancel();
        }
    }, [searchText]);

    useEffect(() => {
        setSearchCollapsedCategories({});
        setSearchCollapsedMoreSections({});
        setSearchCollapsedConnections({});
    }, [searchText]);

    const handleSearch = (text: string) => {
        onSearchTextChange(text);
    };

    const debouncedSearch = debounce(handleSearch, 1100);

    const handleOnSearch = (text: string) => {
        setSearchText(text);
    };

    const handleBackClick = () => {
        setSearchText("");
        onBack();
    }

    useEffect(() => {
        setIsSearching(false);
    }, [categories]);

    const toggleMoreSection = (sectionKey: string) => {
        if (searchText && searchText.length > 0) {
            setSearchCollapsedMoreSections((prev) => ({
                ...prev,
                [sectionKey]: !prev[sectionKey],
            }));
            return;
        }
        setExpandedMoreSections((prev) => ({
            ...prev,
            [sectionKey]: !prev[sectionKey],
        }));
    };

    const toggleCategory = (categoryTitle: string) => {
        if (searchText && searchText.length > 0) {
            setSearchCollapsedCategories((prev) => ({
                ...prev,
                [categoryTitle]: !prev[categoryTitle],
            }));
            return;
        }
        const newExpandedState = {
            ...expandedCategories,
            [categoryTitle]: !expandedCategories[categoryTitle],
        };
        setExpandedCategoriesState(newExpandedState);

        // Don't persist expanded state for always-collapsed categories
        if (alwaysCollapsedCategories?.includes(categoryTitle)) {
            return;
        }
        setExpandedCategories(newExpandedState);
    };

    // The parent supplies continuation for server-side searches as well as the default view. Local-only searches
    // do not supply these callbacks/flags and remain unpaginated. Continuations are requested only by button clicks.
    const isPaginatedSection = (categoryTitle: string): boolean =>
        Boolean(onLoadMoreSection) && sectionsWithMore != null && categoryTitle in sectionsWithMore;

    const handleAddNode = (node: Node, category?: string) => {
        if (node.enabled) {
            // Check if this item is from a "Connectors" category and should use connector routing
            if (category === "Connectors" && onSelectConnector) {
                onSelectConnector(node.id, { node: node.metadata, category });
            } else {
                onSelect(node.id, { node: node.metadata, category });
            }
        }
    };

    const handleAddConnection = () => {
        if (onAddConnection) {
            onAddConnection();
        }
    };

    const handleAddFunction = () => {
        if (onAddFunction) {
            onAddFunction();
        }
    };

    const handleAdd = () => {
        if (onAdd) {
            onAdd();
        }
    };

    const handleOnLinkDevantProject = () => {
        if (onLinkDevantProject){
            onLinkDevantProject();
        }
    }

    const handleOnRefreshDevantConnections = () => {
        if (onRefreshDevantConnections){
            onRefreshDevantConnections();
        }
    }
    
    const renderTooltipContent = (description?: string, method?: string): React.ReactNode | undefined => {
        const cleaned = stripHtmlTags(description || "").trim();
        if (!cleaned && !method) {
            return undefined;
        }

        return (
            <S.TooltipMarkdown>
                {cleaned && <ReactMarkdown>{cleaned}</ReactMarkdown>}
                {method && <S.TooltipCode>{method}</S.TooltipCode>}
            </S.TooltipMarkdown>
        );
    };

    const getNodesContainer = (items: (Node | Category)[], parentCategoryTitle?: string) => {
        const safeItems = items.filter((item) => item != null);
        const nodes = safeItems.filter((item): item is Node => "id" in item && !("title" in item));
        const subcategories = safeItems.filter((item): item is Category => "title" in item && "items" in item);
        const visibleNodes = nodes.filter((node) => !(["NP_FUNCTION"].includes(node.id) && !isNPSupported));

        return (
            <>
                {visibleNodes.length > 0 && (
                    <S.Grid columns={2}>
                        {visibleNodes.map((node, index) => {
                            const tooltip = renderTooltipContent(node.description, node.method);
                            return (
                                <Tooltip
                                    key={node.id + index}
                                    content={tooltip}
                                    position="bottom"
                                    offset={{top: 16, left: 20}}
                                    sx={{
                                        maxWidth: "280px",
                                        whiteSpace: "normal",
                                        wordWrap: "break-word",
                                        overflowWrap: "break-word"
                                    }}
                                >
                                    <S.Component
                                        enabled={node.enabled}
                                        onClick={() => handleAddNode(node, parentCategoryTitle)}
                                    >
                                        <S.IconContainer>{node.icon || <LogIcon />}</S.IconContainer>
                                        {/* The row carries one tooltip and no more: the styled one
                                            when the node describes itself, the browser's own with
                                            the name when it does not, so a name clipped at two
                                            lines can still be read. */}
                                        <S.ComponentTitle title={tooltip ? undefined : node.label}>
                                            {node.label}
                                        </S.ComponentTitle>
                                    </S.Component>
                                </Tooltip>
                            );
                        })}
                    </S.Grid>
                )}
                {subcategories.map((subcategory, index) => {
                    // Chevron-collapsible subcategories that start collapsed: the generic
                    // "More" section and advanced groups like the workflow context functions.
                    const isCollapsibleSubcategory =
                        subcategory.title === "More" || COLLAPSED_SUBCATEGORIES.includes(subcategory.title);

                    if (isCollapsibleSubcategory) {
                        const sectionKey = `${parentCategoryTitle}-${subcategory.title}`;
                        const isExpanded = searchText?.length > 0
                            ? !searchCollapsedMoreSections[sectionKey]
                            : expandedMoreSections[sectionKey];
                        const isLastSubcategory = index === subcategories.length - 1;

                        return (
                            <S.AdvancedSubcategoryContainer key={subcategory.title + index} isLast={isLastSubcategory}>
                                <S.AdvancedSubcategoryHeader onClick={() => toggleMoreSection(sectionKey)}>
                                    <S.AdvancedSubTitle muted={subcategory.title === "More"}>{subcategory.title}</S.AdvancedSubTitle>
                                    <Button
                                        appearance="icon"
                                        sx={{
                                            transition: "all 0.2s ease",
                                            "&:hover": {
                                                backgroundColor: "transparent !important",
                                            },
                                        }}
                                    >
                                        <Codicon name={isExpanded ? "chevron-up" : "chevron-down"} />
                                    </Button>
                                </S.AdvancedSubcategoryHeader>
                                {isExpanded && <div>{getNodesContainer(subcategory.items, parentCategoryTitle)}</div>}
                            </S.AdvancedSubcategoryContainer>
                        );
                    } else {
                        return (
                            <S.CategoryRow key={subcategory.title + index} showBorder={false}>
                                <S.Row>
                                    <Tooltip content={subcategory.description}>
                                        <S.SubTitle>{subcategory.title}</S.SubTitle>
                                    </Tooltip>
                                </S.Row>
                                {subcategory.items &&
                                    subcategory.items.length > 0 &&
                                    getNodesContainer(subcategory.items, parentCategoryTitle)}
                            </S.CategoryRow>
                        );
                    }
                })}
            </>
        );
    };

    const getConnectionContainer = (categories: Category[], enableSingleNodeDirectNav?: boolean) => (
        <S.Grid columns={1}>
            {categories.map((category, index) =>
                category.isLoading ? (
                    <GroupListSkeleton key={"skeleton" + index} />
                ) : (
                    <GroupList
                        key={category.title + index + "tooltip"}
                        category={category}
                        expand={searchText?.length > 0 ? !searchCollapsedConnections[category.title] : undefined}
                        onToggle={(isOpen) => {
                            if (searchText?.length > 0) {
                                setSearchCollapsedConnections((prev) => ({ ...prev, [category.title]: !isOpen }));
                            }
                        }}
                        onSelect={handleAddNode}
                        onImportDevantConn={onImportDevantConn}
                        cloudName={cloudName}
                        enableSingleNodeDirectNav={enableSingleNodeDirectNav}
                    />
                ))
            }
        </S.Grid>
    );

    const getCategoryContainer = (groups: Category[], isSubCategory = false, parentCategoryTitle?: string) => {
        // Configuration for special categories
        const categoryConfig = {
            "Connections": { hasBackground: false }, // Existing connections (already configured)
            "Connectors": { hasBackground: true }, // Available connectors to be added
            "Statement": { hasBackground: true, showSeparatorBefore: true }, // Show separator before Statement
            "AI": { hasBackground: true, targetPosition: 3 }, // 4th position (0-indexed)
            "Control": { hasBackground: true },
            "Error Handling": { hasBackground: true },
            "Concurrency": { hasBackground: true },
            "Logging": { hasBackground: true },
            "Model Providers": { hasBackground: false },
            "Embedding Providers": { hasBackground: false },
            "Knowledge Bases": { hasBackground: false },
            "Vector Stores": { hasBackground: false },
            "Data Loaders": { hasBackground: false },
            "Chunkers": { hasBackground: false },
        };
        
        // Reorder categories to move AI as 4th category; Agent Builder keeps it right after Connections
        const reorderedGroups = [...groups];
        const aiCategoryIndex = reorderedGroups.findIndex(group => group.title === "AI");
        const isAgentBuilder = seededProductMode() === ProductMode.AGENT_BUILDER;
        if (!isAgentBuilder && aiCategoryIndex !== -1 && aiCategoryIndex < 3) {
            const aiCategory = reorderedGroups.splice(aiCategoryIndex, 1)[0];
            reorderedGroups.splice(3, 0, aiCategory);
        }
        const agentGroupIndex = parentCategoryTitle === "AI"
            ? reorderedGroups.findIndex(group => group.title === "Agent")
            : -1;
        if (agentGroupIndex > 0) {
            reorderedGroups.unshift(...reorderedGroups.splice(agentGroupIndex, 1));
        }
        
        const content = (
            <>
                {reorderedGroups.map((group, index) => {
                    const normalizedGroupTitle = normalizeCategoryTitle(group.title);
                    const normalizedParentCategoryTitle = parentCategoryTitle
                        ? normalizeCategoryTitle(parentCategoryTitle)
                        : undefined;
                    // If subcategory is inside "Current Project" (or legacy "Current Workspace"),
                    // show "Current Integration" actions when the subcategory refers to the current integration.
                    const categoryActions = (normalizedParentCategoryTitle === CURRENT_INTEGRATION_CATEGORY_TITLE) ?
                       ( group.title?.includes("(current)") ? getCategoryActions(CURRENT_INTEGRATION_CATEGORY_TITLE, title) : getCategoryActions(normalizedGroupTitle, title)) 
                    : 
                    getCategoryActions(normalizedGroupTitle, title);
                    const config = categoryConfig[normalizedGroupTitle] || { hasBackground: true };
                    const shouldShowSeparator = config.showSeparatorBefore;

                    // An empty filtered page can still have a continuation. Keep its section/button visible so
                    // the next eligible function is reachable instead of interpreting this page as exhaustion.
                    const hasPendingPage = !isSubCategory && isPaginatedSection(group?.title)
                        && (Boolean(sectionsWithMore?.[group?.title]) || Boolean(loadingSections?.[group?.title]));
                    if (!group || !group.items || group.items.length === 0) {
                        if (!hasPendingPage && !shouldShowEmptyCategory(normalizedGroupTitle, isSubCategory)
                            && categoryActions.length === 0 && !group?.isLoading) {
                            return null;
                        }
                    }
                    if (searchText && (!group.items || group.items.length === 0) && !hasPendingPage) {
                        return null;
                    }
                    // skip current integration category if onAddFunction is not provided and items are empty
                    if (!onAddFunction && normalizedGroupTitle === CURRENT_INTEGRATION_CATEGORY_TITLE && (!group.items || group.items.length === 0)) {
                        return null;
                    }

                    const isCategoryExpanded = shouldExpandAll
                        ? !searchCollapsedCategories[group.title]
                        : expandedCategories[group.title] !== false;

                    return (
                        <React.Fragment key={group.title + index}>
                            {shouldShowSeparator && <S.CategorySeparator />}
                            <S.CategoryCard hasBackground={config.hasBackground && !isSubCategory}>
                                <S.CategoryRow showBorder={false}>
                                    {!isSubCategory ? (
                                        (() => {
                                            const isFixed = isCategoryFixed(normalizedGroupTitle);
                                            const HeaderComponent = isFixed ? S.CategoryHeaderFixed : S.CategoryHeader;
                                            const headerProps = isFixed ? 
                                                { fullWidth: config.hasBackground && !isSubCategory } : 
                                                { fullWidth: config.hasBackground && !isSubCategory, onClick: () => toggleCategory(group.title) };
                                            
                                            return (
                                                <HeaderComponent {...headerProps}>
                                                    <S.Row style={{ margin: 0, cursor: isFixed ? 'default' : 'pointer' }}>
                                                        <S.Title>{group.title}</S.Title>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    {categoryActions.map((action, actionIndex) => {
                                                        const handlers = {
                                                            onAddConnection: handleAddConnection,
                                                            onAddFunction: handleAddFunction,
                                                            onAdd: handleAdd,
                                                            onLinkDevantProject: handleOnLinkDevantProject,
                                                            onRefreshDevantConnections: handleOnRefreshDevantConnections
                                                        };
                                                        
                                                        const handler = handlers[action.handlerKey];
                                                        const propsHandler = props[action.handlerKey];
                                                        
                                                        // Only render if the handler exists in props
                                                        if (!propsHandler || !handler) return null;

                                                        const tooltipText = (action.handlerKey === "onAddConnection" && connectionAddLabel)
                                                            || (typeof action.tooltip === "function" ? action.tooltip(cloudName) : action.tooltip) || addButtonLabel || "";
                                                        
                                                        return (
                                                            <Tooltip key={`${group.title}-${actionIndex}`} content={tooltipText}>
                                                                <Button
                                                                    appearance="icon"
                                                                    data-testid={`node-list-action-${action.handlerKey}`}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handler();
                                                                    }}
                                                                >
                                                                    <Codicon name={action?.codeIcon || "add"} />
                                                                </Button>
                                                            </Tooltip>
                                                        );
                                                    })}
                                                    {!isFixed && (
                                                        <Tooltip content={isCategoryExpanded ? "Collapse" : "Expand"}>
                                                            <S.ChevronIcon isExpanded={isCategoryExpanded}>
                                                                <Codicon name="chevron-right" />
                                                            </S.ChevronIcon>
                                                        </Tooltip>
                                                    )}
                                                </div>
                                            </S.Row>
                                        </HeaderComponent>
                                            );
                                        })()
                                    ) : (
                                        <S.Row>
                                            <Tooltip content={group.description}>
                                                <S.SubTitle>{group.title}</S.SubTitle>
                                            </Tooltip>
                                        </S.Row>
                                    )}
                                    {(isSubCategory || isCategoryExpanded || isCategoryFixed(group.title)) && (
                                        <>
                                            {(isSubCategory || (!group.items || group.items.length === 0)) &&
                                                !searchText &&
                                                !isSearching &&
                                                categoryActions.map((action, actionIndex) => {
                                                    const handlers = {
                                                        onAddConnection: handleAddConnection,
                                                        onAddFunction: handleAddFunction,
                                                        onAdd: handleAdd,
                                                        onLinkDevantProject: handleOnLinkDevantProject,
                                                        onRefreshDevantConnections: handleOnRefreshDevantConnections
                                                    };
                                                    
                                                    const handler = handlers[action.handlerKey];
                                                    const propsHandler = props[action.handlerKey];
                                                    
                                                    // Only render if the handler exists in props
                                                    if (!propsHandler || !handler || action.hideOnEmptyState) return null;

                                                    const buttonLabel = (action.handlerKey === "onAddConnection" && connectionAddLabel)
                                                        || action.emptyStateLabel || addButtonLabel || "Add";
                                                    
                                                    return (
                                                        <S.HighlightedButton
                                                            key={`empty-${group.title}-${actionIndex}`}
                                                            style={{padding: '5px 10px', width: '100%'}}
                                                            onClick={handler}
                                                        >
                                                            <Codicon name={action?.codeIcon || "add"} iconSx={{ fontSize: 12 }} />
                                                            {buttonLabel}
                                                        </S.HighlightedButton>
                                                    );
                                                })}
                                            {(() => {
                                                if (group.isLoading) {
                                                    return <NodeGridSkeleton />;
                                                }
                                                const itemsContent =
                                                    group.items &&
                                                    group.items.length > 0 &&
                                                    // 1. Connection container: parent uses it and ALL items are categories
                                                    shouldUseConnectionContainer(normalizedGroupTitle) &&
                                                    group.items.filter((item) => item != null).every((item) => !("id" in item))
                                                        ? getConnectionContainer(group.items as Category[], normalizedGroupTitle === "Agent")
                                                        : // 2. If ALL items don't have id (all are categories) and none need
                                                        // chevron-collapsible treatment, use getCategoryContainer
                                                        group.items.filter((item) => item != null).every((item) => !("id" in item)) &&
                                                        !(group.items as Category[]).some(
                                                            (item) => item && (item.title === "More" || COLLAPSED_SUBCATEGORIES.includes(item.title))
                                                        )
                                                        ? getCategoryContainer(
                                                              group.items as Category[],
                                                              true,
                                                              !isSubCategory ? group.title : parentCategoryTitle
                                                          )
                                                        : // 3. Otherwise (has items with id, mixed or collapsible subcategories): node container
                                                          getNodesContainer(
                                                              group.items as (Node | Category)[],
                                                              !isSubCategory ? group.title : parentCategoryTitle
                                                          );

                                                if (isSubCategory || !isPaginatedSection(group.title) || !hasPendingPage) {
                                                    return itemsContent;
                                                }
                                                const isLoadingPage = Boolean(loadingSections?.[group.title]);
                                                return (
                                                    <>
                                                        {itemsContent}
                                                        <LoadMoreButton
                                                            label={`Load more ${group.title} functions`}
                                                            loading={isLoadingPage}
                                                            onClick={() => onLoadMoreSection(group.title)}
                                                        />
                                                    </>
                                                );
                                            })()}
                                        </>
                                    )}
                                </S.CategoryRow>
                            </S.CategoryCard>
                        </React.Fragment>
                    );
                })}
            </>
        );

        const isEmpty = React.Children.toArray(content.props.children).every((child) => child === null);
        return isEmpty && searchText ? <div style={{ padding: "10px 0 12px" }}>No matching results found</div> : content;
    };

    // Filter out category items based on search text. A word of the search may also name a group the
    // item sits in, which groupTexts carries down.
    const filterItems = (items: Item[], groupTexts: (string | undefined)[] = []): Item[] => {
        if (!items) return [];

        return items
            .filter((item) => item != null)
            .map((item) => {
                if ("items" in item && "title" in item) {
                    // This is a Category (like "More")
                    const filteredItems = filterItems(item.items, [...groupTexts, item.title, item.description]);
                    const categoryMatches = matchesWithinGroups(searchText, [item.title, item.description], groupTexts);

                    // Keep the category if it matches or has matching items. A category found by its name keeps
                    // all its items, as on the card list: its nodes need not carry the words that found it.
                    if (categoryMatches || filteredItems.length > 0) {
                        return {
                            ...item,
                            items: categoryMatches ? item.items : filteredItems,
                        };
                    }
                    return null;
                } else if ("id" in item && "label" in item) {
                    // This is a Node
                    if (matchesWithinGroups(searchText, [item.label, item.description], groupTexts)) {
                        return item;
                    }
                    return null;
                }
                return null;
            })
            .filter(Boolean) as Item[];
    };

    const filteredCategories = cloneDeep(categories).map((category) => {
        if (!category || !category.items || onSearchTextChange) {
            return category;
        }
        category.items = filterItems(category.items) || [];
        return category;
    });

    // Find the call function node across all categories
    const callFunctionNode = filteredCategories
        .flatMap((group) => group?.items || [])
        .filter((item) => item != null)
        .find((item) => "id" in item && item.id === "FUNCTION");

    // The default view opens the function list, and a search opens the function search for the same query.
    const showMoreFunctions = searchText ? Boolean(onShowMoreFunctions) : Boolean(callFunctionNode);
    const handleShowMoreFunctions = () => {
        if (searchText) {
            onShowMoreFunctions?.();
        } else if (callFunctionNode) {
            handleAddNode(callFunctionNode as Node);
        }
    };

    // When searching, expand all categories
    const shouldExpandAll = searchText && searchText.length > 0;
    const hasPageHeader = Boolean(onBack && title);

    return (
        <S.Container>
            {hasPageHeader && <PanelHeader title={title} titleIcon={titleIcon} onBack={handleBackClick} onClose={onClose} />}
            <S.HeaderContainer>
                {(showAiPanel || (!hasPageHeader && onClose)) && (
                    <S.Row>
                        {showAiPanel && (
                            <Switch
                                leftLabel="Search"
                                rightLabel="Generate"
                                checked={showGeneratePanel}
                                checkedColor={ThemeColors.PRIMARY}
                                enableTransition={true}
                                onChange={() => {
                                    setShowGeneratePanel(!showGeneratePanel);
                                }}
                                sx={{
                                    margin: "auto",
                                    zIndex: "2",
                                    border: "unset",
                                }}
                                disabled={false}
                            />
                        )}
                        {!hasPageHeader && onClose && (
                            <S.CloseButton appearance="icon" onClick={onClose}>
                                <CloseIcon />
                            </S.CloseButton>
                        )}
                    </S.Row>
                )}
                {!showGeneratePanel && description && (
                    <S.Description variant="body2">{description}</S.Description>
                )}
                {!showGeneratePanel && (
                    <S.Row>
                        <S.StyledSearchInput
                            value={searchText}
                            placeholder={searchPlaceholder || "Search"}
                            autoFocus={true}
                            onChange={handleOnSearch}
                            size={60}
                        />
                    </S.Row>
                )}
            </S.HeaderContainer>
            {(loading || isSearching) && (
                <S.PanelBody>
                    <NodeListSkeleton />
                </S.PanelBody>
            )}
            {!showGeneratePanel && !isSearching && !loading && (
                <S.PanelBody style={{ ...props.panelBodySx }}>
                    {getCategoryContainer(filteredCategories)}
                    {/* Show More Functions button - moved outside Logging category */}
                    {showMoreFunctions && (
                        <S.AdvancedSubcategoryContainer key={"showMoreFunctions"} style={{ marginBottom: "12px" }}>
                            <S.AdvancedSubcategoryHeader onClick={handleShowMoreFunctions}>
                                <S.AdvancedSubTitle muted>Show More Functions</S.AdvancedSubTitle>
                                <Button
                                    appearance="icon"
                                    sx={{
                                        transition: "all 0.2s ease",
                                        "&:hover": {
                                            backgroundColor: "transparent !important",
                                        },
                                    }}
                                >
                                    <Codicon name="chevron-right" />
                                </Button>
                            </S.AdvancedSubcategoryHeader>
                        </S.AdvancedSubcategoryContainer>
                    )}
                </S.PanelBody>
            )}
            {showAiPanel && showGeneratePanel && !loading && (
                <S.PanelBody style={{ ...props.panelBodySx }}>
                    <S.AiContainer>
                        <S.Title>Describe what you want you want to do</S.Title>
                        <TextArea
                            rows={10}
                            placeholder={
                                "E.g. I need to add functionality to validate user input before saving to the database."
                            }
                            sx={{ width: "100%" }}
                        ></TextArea>
                        <Button>Generate</Button>
                    </S.AiContainer>
                </S.PanelBody>
            )}
        </S.Container>
    );
}

export default NodeList;
