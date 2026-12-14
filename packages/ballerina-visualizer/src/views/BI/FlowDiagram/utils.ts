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

import { Category, AvailableNode, BallerinaProjectComponents, FlowNode, NodeMetadata } from "@wso2/ballerina-core";
import { matchesWithinGroups } from "@wso2/ballerina-side-panel";
import type { Category as PanelCategory, Item as PanelItem } from "@wso2/ballerina-side-panel";
import type { BallerinaRpcClient } from "@wso2/ballerina-rpc-client";
import { URI, Utils } from "vscode-uri";
import type { SidePanelView } from "./PanelManager";

// Filter out connections where name starts with _ and module is "ai" or "ai.agent"
export const filterConnections = (categories: Category[]): Category[] => {
    return categories.map((category) => {
        if (category.metadata.label === "Connections") {
            const filteredItems = category.items.filter((item) => {
                if ("metadata" in item && "items" in item && item.items.length > 0 && "codedata" in item.items.at(0)) {
                    const name = item.metadata.label || "";
                    const module = (item.items.at(0) as AvailableNode)?.codedata.module || "";

                    // Filter out items where name starts with _ and module is "ai" or "ai.agent"
                    return !(name.startsWith("_") && (module === "ai" || module === "ai.agent"));
                }
                return true;
            });

            return {
                ...category,
                items: filteredItems,
            };
        }
        return category;
    });
};

export const transformCategories = (categories: Category[]): Category[] => {
    // First filter connections
    let filteredCategories = filterConnections(categories);

    // filter out some categories that are not supported in the diagram
    // TODO: these categories should be supported in the future
    const notSupportedCategories = [
        "PARALLEL_FLOW",
        "START",
        "TRANSACTION",
        "COMMIT",
        "ROLLBACK",
        "RETRY"
    ];

    filteredCategories = filteredCategories.map((category) => ({
        ...category,
        items: category?.items?.filter(
            (item) => !("codedata" in item) || !notSupportedCategories.includes((item as AvailableNode).codedata?.node)
        ),
    })) as Category[];

    // remove agents from categories
    filteredCategories = filteredCategories.filter((category) => category.metadata.label !== "Agents");

    return filteredCategories;
};

// The node kind of a connection's resource operation, which the palette names by its description. Declared
// here, not imported from "../../../constants", which loads @wso2/ballerina-core and with it the RPC stack.
const RESOURCE_ACTION_CALL = "RESOURCE_ACTION_CALL";

// Shown names carry no markup, so a tag in a description is not something to search for.
const stripHtmlTags = (text: string): string => text.replace(/<[^>]*>/g, "");

// Filters cached categories client-side, recursing into nested items so a matching child keeps its parent group.
// The query is matched word by word, so "variable declare" or "http get" find what "declare variable" and the
// "get" action of an "httpClient" connection would: the words need not be adjacent, in order, or in one term.
export const filterCategoriesLocally = (categories: any[], searchText: string): any[] => {
    if (!searchText.trim()) return categories;

    // A node is found by its label, the method it stands for, or a search-only keyword such as
    // the name it used to have. Descriptions stay out: nearly every one contains "workflow".
    // A resource operation of a connection is the exception. The palette shows its description
    // ("Send a message") as its name, and its label is only the method and path ("post /messages").
    const searchTermsOf = (item: any): string[] =>
        [
            item.title || item.label,
            item.method,
            ...(item.keywords ?? []),
            item.id === RESOURCE_ACTION_CALL && typeof item.description === "string"
                ? stripHtmlTags(item.description)
                : undefined,
        ].filter((term): term is string => typeof term === "string");

    // Every word has to be found, and at least one of them on the item itself: the rest may name the groups
    // the item sits in. Top-level category titles are left out, as they were before, so "workflow" does not
    // list everything under Workflow.
    const filterItemsRecursively = (items: any[], groupTerms: string[]): any[] => {
        if (!items) return [];

        return items.map((item: any) => {
            const ownTerms = searchTermsOf(item);
            if (matchesWithinGroups(searchText, ownTerms, groupTerms)) {
                return item;
            }
            // If this item has nested items (subcategory), recursively filter them
            if (item.items && Array.isArray(item.items)) {
                const filteredSubItems = filterItemsRecursively(item.items, [...groupTerms, ...ownTerms]);

                // Include this subcategory if it matches OR has matching nested items
                if (filteredSubItems.length > 0) {
                    return {
                        ...item,
                        items: filteredSubItems
                    };
                }
                return null; // Filter out this subcategory
            }
            return null;
        }).filter(item => item !== null);
    };

    return categories.map(category => ({
        ...category,
        items: filterItemsRecursively(category.items || [], [])
    })).filter(category => category.items && category.items.length > 0);
};

// Identifies a panel item when merging categories. A node's id is its node kind, which every function or connector
// shares, so nodes are told apart by their codedata.
export const getPanelItemKey = (item: PanelItem): string => {
    if (!("id" in item)) {
        return `category:${item.title}`;
    }
    const codedata = item.metadata?.codedata;
    return codedata
        ? `node:${item.id}:${codedata.org}:${codedata.module}:${codedata.object}:${codedata.symbol}`
        : `node:${item.id}:${item.label}`;
};

// Merges panel items: subcategories that share a title are merged recursively, and nodes already present are dropped.
const mergePanelItems = (prev: PanelItem[], next: PanelItem[]): PanelItem[] => {
    const merged = [...prev];
    const nodeKeys = new Set(prev.filter((item) => "id" in item).map(getPanelItemKey));
    for (const item of next) {
        if ("id" in item) {
            const key = getPanelItemKey(item);
            if (!nodeKeys.has(key)) {
                nodeKeys.add(key);
                merged.push(item);
            }
            continue;
        }
        const index = merged.findIndex((existing) => !("id" in existing) && existing.title === item.title);
        if (index < 0) {
            merged.push(item);
            continue;
        }
        const existing = merged[index] as PanelCategory;
        merged[index] = { ...existing, items: mergePanelItems(existing.items ?? [], item.items ?? []) };
    }
    return merged;
};

const countFunctionLeafNodes = (categories: PanelCategory[] = []): number =>
    categories.reduce((total, category) => {
        const items = (category?.items ?? []) as any[];
        return total + items.reduce((sum, item) => sum + ("id" in item ? 1 : countFunctionLeafNodes([item])), 0);
    }, 0);

// Counts the leaf nodes within a single section (top-level category matched by title).
export const countSectionLeafNodes = (categories: PanelCategory[], sectionTitle: string): number =>
    countFunctionLeafNodes(categories.filter((category) => category.title === sectionTitle));

// Merges categories into the given ones, keeping each category at its first position. Used both to combine the
// master search results and to add a "Show more" page to the categories already shown.
export const mergePanelCategories = (prev: PanelCategory[], next: PanelCategory[]): PanelCategory[] =>
    mergePanelItems(prev, next) as PanelCategory[];

// The palette's own views: the node list and the cross-kind search over it. A list-opening node
// (Call Activity, Run Workflow, ...) picked from either is a first click, not a pick from its list.
// Typed against the enum's values so a renamed member fails the build instead of turning this off.
export const opensListFromPalette = (sidePanelView: `${SidePanelView}`): boolean =>
    sidePanelView === "NODE_LIST" || sidePanelView === "ALL";

// Builds the master search panel. Only the static panel nodes are filtered by label: the language server has already
// matched its results on name, description and package, the same way the function and connection searches do, so
// filtering them again by label would drop valid results.
export const buildMasterSearchCategories = (
    staticCategories: PanelCategory[],
    searchCategories: PanelCategory[],
    searchText: string
): PanelCategory[] =>
    mergePanelCategories([], [
        ...filterCategoriesLocally(staticCategories, searchText),
        ...searchCategories.filter((category) => category.items?.length > 0),
    ]);

export const findFunctionByName = (components: BallerinaProjectComponents, functionName: string) => {
    for (const pkg of components.packages) {
        for (const module of pkg.modules) {
            const foundFunction = module.functions.find((func: any) => func.name === functionName);
            if (foundFunction) {
                const pkgUri = URI.parse(pkg.filePath);
                const joinedUri = Utils.joinPath(pkgUri, foundFunction.filePath);
                foundFunction.filePath = joinedUri.fsPath;
                return foundFunction;
            }
        }
    }
    return null;
};

export const findClassByName = (components: BallerinaProjectComponents, className: string) => {
    for (const pkg of components.packages) {
        for (const module of pkg.modules) {
            const foundClass = module.classes.find((cls: any) => cls.name === className);
            if (foundClass) {
                const pkgUri = URI.parse(pkg.filePath);
                const joinedUri = Utils.joinPath(pkgUri, foundClass.filePath);
                foundClass.filePath = joinedUri.fsPath;
                return foundClass;
            }
        }
    }
    return null;
};

export async function deleteMcpToolkit(rpcClient: BallerinaRpcClient, name: string): Promise<void> {
    const { projectPath } = await rpcClient.getVisualizerLocation();
    const agentManager = rpcClient.getAgentManagerRpcClient();
    // The configurables an Agent Manager pick generated for it go too, once nothing else reads them; read before, so only those it frees go.
    const referenced = await agentManager.getReferencedAgentManagerConfigurables({ projectPath }).catch((): string[] => []);
    await deleteMcpToolkitSource(rpcClient, name);
    await agentManager.removeUnusedAgentManagerConfigurables({ projectPath, referenced }).catch((): undefined => undefined);
}

/**
 * Deletes a remote agent's toolkit variable. The configurables it reads are left alone: the A2A Agent form never
 * creates any, so each one was written by the user and may be read elsewhere.
 */
export async function deleteA2aToolkit(rpcClient: BallerinaRpcClient, name: string): Promise<void> {
    const moduleNodes = await rpcClient.getBIDiagramRpcClient().getModuleNodes();
    const variable = moduleNodes.flowModel?.variables?.find(
        (candidate) => candidate.codedata?.node === "A2A_TOOL_KIT" && candidate.properties.variable?.value === name
    );
    if (!variable) {
        return;
    }
    const filePath = (await rpcClient.getVisualizerRpcClient().joinProjectPath({
        segments: [variable.codedata.lineRange.fileName],
    })).filePath;
    await rpcClient.getBIDiagramRpcClient().deleteFlowNode({ filePath, flowNode: variable });
}

async function deleteMcpToolkitSource(rpcClient: BallerinaRpcClient, name: string): Promise<void> {
    const variableNodes = await rpcClient.getBIDiagramRpcClient().getModuleNodes();
    const mcpVariable = variableNodes.flowModel?.variables?.find(
        (variable) => variable.codedata?.node === "MCP_TOOL_KIT" && variable.properties.variable?.value === name
    );
    if (!mcpVariable) {
        return;
    }

    const className = mcpVariable.properties?.toolKitName?.value as string | undefined;
    const mcpVariableFilePath = (await rpcClient.getVisualizerRpcClient().joinProjectPath({
        segments: [mcpVariable.codedata.lineRange.fileName],
    })).filePath;
    await rpcClient.getBIDiagramRpcClient().deleteFlowNode({
        filePath: mcpVariableFilePath,
        flowNode: mcpVariable,
    });

    if (mcpVariable.properties?.type?.value === "ai:McpToolKit" || !className) {
        return;
    }
    const project = await rpcClient.getBIDiagramRpcClient().getProjectComponents();
    const classInfo: any = project?.components ? findClassByName(project.components, className) : null;
    if (!classInfo) {
        return;
    }
    await rpcClient.getBIDiagramRpcClient().deleteByComponentInfo({
        filePath: classInfo.filePath,
        component: {
            name: "CLASS",
            filePath: classInfo.filePath,
            startLine: classInfo.startLine,
            startColumn: classInfo.startColumn,
            endLine: classInfo.endLine,
            endColumn: classInfo.endColumn,
        },
    });
}

/** Work a picker did before its form opened: kept once the form saves, undone if it closes without saving. */
export interface PendingSetup {
    commit: () => Promise<void>;
    discard: () => void;
}

// Keyed by the template object, so every form host that opens it can settle it without passing it along.
const pendingSetups = new WeakMap<FlowNode, PendingSetup>();

export function attachPendingSetup(template: FlowNode, setup?: PendingSetup): void {
    if (setup) {
        pendingSetups.set(template, setup);
    }
}

export async function settlePendingSetup(template: FlowNode | undefined, saved: boolean): Promise<void> {
    const setup = template && pendingSetups.get(template);
    if (!setup) {
        return;
    }
    pendingSetups.delete(template);
    if (saved) {
        await setup.commit();
    } else {
        setup.discard();
    }
}

const missingTemplateMessage = (node: AvailableNode): string => {
    const label = node.metadata?.label;
    return (node.metadata?.data as NodeMetadata)?.pullRequired
        ? `Could not download the required package for ${label}. Check your internet connection and try again.`
        : `Could not load ${label}. Please try again.`;
};

export const getNodeTemplateForConnection = async (
    nodeId: string,
    metadata: any,
    targetRef: any,
    modelFileName: string | undefined,
    rpcClient: any
) => {
    const { node } = metadata as { node: AvailableNode };

    const response = await rpcClient
        .getBIDiagramRpcClient()
        .getNodeTemplate({
            position: targetRef?.startLine || { line: 0, offset: 0 },
            filePath: modelFileName,
            id: node.codedata,
        });

    const flowNode = response?.flowNode;
    if (!flowNode) {
        rpcClient.getCommonRpcClient().showErrorMessage({ message: missingTemplateMessage(node) });
        throw new Error(`No node template for ${node.metadata?.label}`);
    }
    flowNode.metadata = {
        ...node.metadata,
        description: flowNode?.metadata?.description || node?.metadata?.description,
    };
    // A picker can fill in fields before the form opens, e.g. an Agent Manager LLM service provider.
    metadata.prepareTemplate?.(flowNode);
    attachPendingSetup(flowNode, metadata.pendingSetup);

    let connectionKind: string;
    switch (nodeId) {
        case "MODEL_PROVIDER":
        case "CLASS_INIT":
            connectionKind = 'MODEL_PROVIDER';
            break;
        default:
            connectionKind = nodeId;
    }

    return { flowNode, connectionKind };
};
