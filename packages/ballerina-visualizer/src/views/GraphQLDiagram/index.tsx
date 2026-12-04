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

import { useEffect, useState } from "react";
import {
    Type,
    NodePosition,
    GetGraphqlTypeResponse,
    GetGraphqlTypeRequest,
    EVENT_TYPE,
    MACHINE_VIEW,
    TypeNodeKind,
    Member,
    Protocol,
    TypeFunctionModel,
    toDisplayPath
} from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { TypeDiagram as TypeDesignDiagram } from "@wso2/type-diagram";
import {
    Button,
    ProgressRing,
    ThemeColors,
    View,
    ViewContent,
    Typography,
    Icon,
} from "@wso2/ui-toolkit";
import styled from "@emotion/styled";
import { GraphqlServiceEditor } from "./GraphqlServiceEditor";
import { PanelContainer } from "@wso2/ballerina-side-panel";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { TopNavigationBar } from "../../components/TopNavigationBar";
import { TitleBar } from "../../components/TitleBar";
import { GraphqlObjectViewer } from "./ObjectViewer";
import { FormTypeEditor } from "../BI/TypeEditor";
import { EditorContext, StackItem } from "@wso2/type-editor";
import DynamicModal from "../../components/Modal";
import { BreadcrumbContainer, BreadcrumbItem, BreadcrumbSeparator } from "../BI/Forms/FlowNodeForm";
import React from "react";
import { useProjectContentRefresh } from "../BI/PackageOverview/utils";
import { RequestContextPanel } from "./RequestContext/RequestContextPanel";
import { GRAPHQL_CONTEXT_QUERY_KEY, useGraphqlContext } from "./RequestContext/useGraphqlContext";


const SpinnerContainer = styled.div`
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
`;

// Holds the diagram of the service shown before while the selected one loads. Its nodes still carry that service's
// positions, so it cannot be clicked until the selected service's diagram replaces it.
const DiagramFrame = styled.div<{ busy: boolean }>`
    width: 100%;
    height: 100%;
    ${({ busy }: { busy: boolean }) => busy && "pointer-events: none; opacity: 0.6;"}
`;

const ActionButton = styled(Button)`
    display: flex;
    align-items: center;
    gap: 4px;
`;


const SubTitleWrapper = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
`;

const Path = styled.span`
    color: var(--vscode-foreground);
    font-family: var(--vscode-editor-font-family);
    font-size: 13px;
`;

interface GraphQLDiagramProps {
    projectPath: string;
    filePath: string;
    position: NodePosition;
    serviceIdentifier: string;
}

// The side panel loads its types when it opens, and again once a nested popup closes, so a type made there is known to
// the panel's fields.
const panelRefetchesTypes = (stack: StackItem[], refetchStates: boolean[]) => stack.length === 1 || refetchStates[0];

export function GraphQLDiagram(props: GraphQLDiagramProps) {
    const { projectPath, filePath, position, serviceIdentifier } = props;
    const { rpcClient } = useRpcContext();
    const queryClient = useQueryClient();
    const [isServiceEditorOpen, setIsServiceEditorOpen] = useState<boolean>(false);
    const [isTypeEditorOpen, setIsTypeEditorOpen] = useState(false);
    const [editingType, setEditingType] = useState<Type>();
    const [focusedNodeId, setFocusedNodeId] = useState<string | undefined>(undefined);
    const [isRequestContextOpen, setIsRequestContextOpen] = useState<boolean>(false);

    const [stack, setStack] = useState<StackItem[]>([{
        isDirty: false,
        type: undefined
    }]);

    const [refetchStates, setRefetchStates] = useState<boolean[]>([false]);

    const pushTypeStack = (item: StackItem) => {
        setStack((prev) => [...prev, item]);
        setRefetchStates((prev) => {
            const newStates = [...prev];
            if (newStates.length > 0) {
                newStates[newStates.length - 1] = false;
            }
            return [...newStates, false];
        });
    };

    const popTypeStack = () => {
        setStack((prev) => {
            const newStack = prev.slice(0, -1);
            // If stack becomes empty, reset to initial state
            if (newStack.length === 0) {
                return [{
                    isDirty: false,
                    type: undefined
                }];
            }
            return newStack;
        });
        setRefetchStates((prev) => {
            const newStates = [...prev];
            const currentState = newStates.pop();
            if (currentState && newStates.length > 0) {
                newStates[newStates.length - 1] = true;
            }
            // If no states left, add initial state
            if (newStates.length === 0) {
                newStates.push(false);
            }
            return newStates;
        });
    };

    const peekTypeStack = (): StackItem | null => {
        return stack.length > 0 ? stack[stack.length - 1] : null;
    };

    // Each editor edits its own level: the side panel's type is level 0, so a nested type can be given to its field.
    const levelEditorContext = (level: number) => ({
        stack, push: pushTypeStack, pop: popTypeStack, peek: peekTypeStack,
        replaceTop: (item: StackItem) => {
            setStack((prev) => prev.map((current, i) =>
                i === level ? { ...item, fieldIndex: item.fieldIndex ?? current.fieldIndex } : current));
        },
    });

    // Helper function to convert TypeNodeKind to display name
    const getTypeKindDisplayName = (typeNodeKind?: TypeNodeKind): string => {
        switch (typeNodeKind) {
            case "RECORD":
                return "Object"; // In edit mode, always show as "Object"
            case "ENUM":
                return "Enum";
            case "CLASS":
                return "Object";
            case "UNION":
                return "Union";
            case "ARRAY":
                return "Array";
            default:
                return "";
        }
    };

    const fetchGraphqlTypeModel = async () => {
        if (!filePath) return null;

        const typeModelRequest: GetGraphqlTypeRequest = {
            filePath: filePath,
            linePosition: { line: position?.startLine, offset: position?.startColumn },
        };

        const response = await rpcClient.getGraphqlDesignerRpcClient().getGraphqlTypeModel(typeModelRequest);
        console.log(">>> Graphql Type Model", response);
        if (!response) {
            throw new Error("Failed to fetch GraphQL type model");
        }
        return response;
    };

    const {
        data: graphqlTypeModel,
        isLoading,
        isPlaceholderData: isTypeModelPlaceholder,
        isFetching: isTypeModelFetching,
        error,
    } = useQuery<GetGraphqlTypeResponse>({
        queryKey: ["graphqlTypeModel", filePath, position],
        queryFn: fetchGraphqlTypeModel,
        // An edit above the service moves its position, which is part of the key. Keep showing the current diagram
        // while the moved service loads, instead of dropping back to the loading spinner.
        placeholderData: keepPreviousData,
        retry: 3,
        retryDelay: 2000,
        enabled: !!filePath && !!rpcClient,
    });

    const {
        data: requestContext,
        isLoading: isRequestContextLoading,
        isPlaceholderData: isRequestContextPlaceholder,
    } = useGraphqlContext(filePath, position);
    const contextSupported = !!requestContext?.supported;

    useProjectContentRefresh(rpcClient, () => {
        // Instead of calling getGraphqlDesignModel directly, invalidate the query
        queryClient.invalidateQueries({ queryKey: ["graphqlTypeModel"] });
        // An edit made anywhere, including in source and in the Request Context panel, can change the context.
        queryClient.invalidateQueries({ queryKey: [GRAPHQL_CONTEXT_QUERY_KEY] });
    });

    const openRequestContext = () => {
        setIsServiceEditorOpen(false);
        setIsRequestContextOpen(true);
    };

    const handleOnGoToSource = (node: Type) => {
        if (!rpcClient || !node.codedata.lineRange) {
            return;
        }
        const targetPosition: NodePosition = {
            startLine: node.codedata.lineRange?.startLine?.line,
            startColumn: node.codedata.lineRange?.startLine?.offset,
            endLine: node.codedata.lineRange?.endLine?.line,
            endColumn: node.codedata.lineRange?.endLine?.offset,
        };

        rpcClient.getCommonRpcClient().goToSource({ position: targetPosition, fileName: node.codedata.lineRange?.fileName });
    };

    const onTypeEdit = async (typeId: string, isGraphqlRoot?: boolean) => {
        if (isGraphqlRoot) {
            setIsRequestContextOpen(false);
            setIsServiceEditorOpen(true);
            return;
        }

        // find the type by checking the references of graphqlTypeModel
        const type = graphqlTypeModel?.refs.find((type) => type.name === typeId);
        if (type) {
            setEditingType(type);
            setIsTypeEditorOpen(true);
        } else {
            console.error("Type not found");
        }
    };

    const onTypeChange = async () => {
        setIsTypeEditorOpen(false);
        setEditingType(undefined);
    };

    const onTypeEditorClosed = () => {
        setIsTypeEditorOpen(false);
        setEditingType(undefined);
    };

    const handleServiceEdit = async () => {
        await rpcClient.getVisualizerRpcClient().openView({
            type: EVENT_TYPE.OPEN_VIEW,
            location: {
                view: MACHINE_VIEW.BIServiceConfigView,
                position: {
                    startLine: position?.startLine,
                    startColumn: position?.startColumn,
                    endLine: position?.endLine,
                    endColumn: position?.endColumn,
                },
                documentUri: filePath,
            },
        });
    };

    const handleOperationSelect = (operation: TypeFunctionModel) => {
        // While the model refetches, the rows still carry the ranges from before the edit. Opening one of those could
        // land on the wrong position, so wait for the fresh model.
        if (isTypeModelFetching) {
            return;
        }
        const lineRange = operation.codedata?.lineRange;
        if (!lineRange) {
            rpcClient.getCommonRpcClient().showErrorMessage({
                message: `Unable to locate the operation '${operation.name}' in the source.`,
            });
            return;
        }
        rpcClient.getVisualizerRpcClient().openView({
            type: EVENT_TYPE.OPEN_VIEW,
            location: {
                position: {
                    startLine: lineRange.startLine.line,
                    startColumn: lineRange.startLine.offset,
                    endLine: lineRange.endLine.line,
                    endColumn: lineRange.endLine.offset,
                },
                documentUri: filePath,
            },
        });
    };

    const handleOnImplementation = async (type: Type) => {
        await rpcClient.getVisualizerRpcClient().openView({
            type: EVENT_TYPE.OPEN_VIEW,
            location: {
                view: MACHINE_VIEW.BIServiceClassDesigner,
                type: type,
                isGraphql: true,
                position: {
                    startLine: type.codedata.lineRange?.startLine?.line,
                    startColumn: type.codedata.lineRange?.startLine?.offset,
                    endLine: type.codedata.lineRange?.endLine?.line,
                    endColumn: type.codedata.lineRange?.endLine?.offset,
                },
                documentUri: type.codedata.lineRange?.fileName,
            },
        });
        setEditingType(undefined);
    };

    const handleFocusedNodeIdChange = (nodeId: string) => {
        setFocusedNodeId(nodeId);
    };

    const verifyTypeDelete = async (typeId: string): Promise<boolean> => {
        if (!graphqlTypeModel?.refs) {
            return false;
        }
        const component = graphqlTypeModel.refs.find((type) => type.name === typeId);
        if (!component) {
            return false;
        }

        try {
            const response = await rpcClient.getBIDiagramRpcClient().verifyTypeDelete({
                filePath: component.codedata?.lineRange?.fileName,
                startPosition: component.codedata?.lineRange?.startLine,
            });

            if (response.errorMsg) {
                rpcClient.getCommonRpcClient().showErrorMessage({
                    message: response.errorMsg || "Failed to find usages.",
                });
                throw new Error(response.errorMsg);
            }
            return !!response.canDelete;
        } catch (error: any) {
            rpcClient.getCommonRpcClient().showErrorMessage({
                message: error?.message || "Failed to find usages.",
            });
            throw error;
        }
    };

    // After user confirms in the diagram, delete without re-verifying.
    const onTypeDelete = async (typeId: string) => {
        const component = graphqlTypeModel?.refs.find((type) => type.name === typeId);
        if (!component) {
            return;
        }
        await rpcClient.getBIDiagramRpcClient().deleteType({
            filePath: component.codedata?.lineRange?.fileName,
            lineRange: {
                startLine: component.codedata?.lineRange?.startLine,
                endLine: component.codedata?.lineRange?.endLine,
            }
        }).then((response) => {
            if (response.errorMsg) {
                rpcClient.getCommonRpcClient().showErrorMessage({
                    message: response.errorMsg || "Failed to delete type. Please check the console for more details.",
                });
                throw new Error(response.errorMsg || "Failed to delete type. Please check the console for more details.");
            }
        }).catch((error) => {
            rpcClient.getCommonRpcClient().showErrorMessage({
                message: error.message || "Failed to delete type. Please check the console for more details.",
            });
        });
    };

    const createNewType = (name?: string): Type => ({
        name: name ?? "",
        members: [] as Member[],
        editable: true,
        metadata: {
            description: "",
            label: ""
        },
        properties: {},
        codedata: {
            node: "RECORD" as TypeNodeKind
        },
        includes: [] as string[],
        allowAdditionalFields: false
    });

    const setRefetchForCurrentModal = (shouldRefetch: boolean) => {
        setRefetchStates((prev) => {
            const newStates = [...prev];
            if (newStates.length > 0) {
                newStates[newStates.length - 1] = shouldRefetch;
            }
            return newStates;
        });
    };

    const onSaveType = () => {
        if (stack.length > 0) {
            if (stack.length > 1) {
                const newStack = [...stack]
                const currentTop = newStack[newStack.length - 1];
                const newTop = newStack[newStack.length - 2];
                // A nested popup holds the index of the field it was opened from.
                const member = newTop.type?.members?.[currentTop.fieldIndex];
                if (member) {
                    member.type = currentTop.type.name;
                }
                newStack[newStack.length - 2] = newTop;
                newStack.pop();
                setStack(newStack);
                // The closed popup's entry goes with it, so the refetch below reaches the editor that holds the new type's field.
                setRefetchStates((prev) => prev.slice(0, -1));
            }
            setRefetchForCurrentModal(true);
        }
        setIsTypeEditorOpen(stack.length !== 1);
    }

    const getNewTypeCreateForm = (fieldIndex?: number, typeName?: string) => {
        pushTypeStack({
            type: createNewType(typeName),
            isDirty: false,
            fieldIndex: fieldIndex
        });
        setIsTypeEditorOpen(true);
    }

    const handleTypeEditorStateChange = (state: boolean) => {
        if (!state) {
            if (stack.length > 1) {
                popTypeStack();
                return;
            }
        }
        setIsTypeEditorOpen(state);
    }


    return (
        <>
            <View>
                <TopNavigationBar projectPath={projectPath} />
                {!focusedNodeId && (
                    <TitleBar
                        title="GraphQL"
                        subtitleElement={
                            <SubTitleWrapper>
                                <Path>{toDisplayPath(graphqlTypeModel?.type.name)}</Path>
                            </SubTitleWrapper>
                        }
                        actions={
                            <ActionButton appearance="secondary" onClick={handleServiceEdit} data-testid="edit-service-btn">
                                <Icon
                                    name="bi-settings"
                                    sx={{
                                        marginRight: 5,
                                        fontSize: "16px",
                                        width: "16px",
                                    }}
                                /> Configure
                            </ActionButton>
                        }
                    />
                )}
                {focusedNodeId && (
                    <TitleBar
                        title={focusedNodeId}
                        subtitle="Type"
                        onBack={() => setFocusedNodeId(undefined)}
                    />
                )}
                <ViewContent>
                    {isLoading ? (
                        <SpinnerContainer>
                            <ProgressRing color={ThemeColors.PRIMARY} />
                        </SpinnerContainer>
                    ) : error ? (
                        <SpinnerContainer>
                            <Typography variant="body1">Error fetching GraphQL model. Retrying...</Typography>
                        </SpinnerContainer>
                    ) : graphqlTypeModel ? (
                        <DiagramFrame busy={isTypeModelPlaceholder} aria-busy={isTypeModelPlaceholder}>
                            <TypeDesignDiagram
                                typeModel={graphqlTypeModel.refs}
                                rootService={graphqlTypeModel.type}
                                isGraphql={true}
                                goToSource={handleOnGoToSource}
                                onTypeEdit={onTypeEdit}
                                focusedNodeId={focusedNodeId}
                                updateFocusedNodeId={handleFocusedNodeIdChange}
                                onTypeDelete={onTypeDelete}
                                verifyTypeDelete={verifyTypeDelete}
                                hasRequestContext={!!requestContext?.configured}
                                onOpenRequestContext={contextSupported ? openRequestContext : undefined}
                                onOperationSelect={handleOperationSelect}
                            />
                        </DiagramFrame>
                    ) : null}
                </ViewContent>
            </View>
            {isServiceEditorOpen && (
                <GraphqlServiceEditor
                    data-testid="graphql-service-editor"
                    serviceIdentifier={serviceIdentifier}
                    filePath={filePath}
                    lineRange={{
                        startLine: {
                            line: position?.startLine,
                            offset: position?.startColumn,
                        },
                        endLine: {
                            line: position?.endLine,
                            offset: position?.endColumn,
                        },
                    }}
                    onClose={() => setIsServiceEditorOpen(false)}
                />
            )}
            {isRequestContextOpen && contextSupported && (
                <RequestContextPanel
                    filePath={filePath}
                    position={position}
                    context={requestContext}
                    // A placeholder is the previous service's context, shown while this one's loads.
                    loading={isRequestContextLoading || isRequestContextPlaceholder}
                    onClose={() => setIsRequestContextOpen(false)}
                    onOpenServiceConfig={() => {
                        setIsRequestContextOpen(false);
                        handleServiceEdit();
                    }}
                />
            )}
            {isTypeEditorOpen && editingType && editingType.codedata.node !== "CLASS" && (
                <PanelContainer
                    title={`Edit Type${getTypeKindDisplayName(editingType?.codedata?.node) ?
                        ` : ${getTypeKindDisplayName(editingType?.codedata?.node)}` :
                        ''}`}
                    show={true}
                    onClose={onTypeEditorClosed}
                >
                    <EditorContext.Provider value={levelEditorContext(0)}>
                        <FormTypeEditor
                            key={editingType.name}
                            type={editingType}
                            onTypeChange={onTypeChange}
                            newType={false}
                            isPopupTypeForm={false}
                            isGraphql={true}
                            onTypeCreate={() => { }}
                            onSaveType={onSaveType}
                            getNewTypeCreateForm={getNewTypeCreateForm}
                            refetchTypes={panelRefetchesTypes(stack, refetchStates)} />
                    </EditorContext.Provider>
                </PanelContainer>
            )}
            {stack.slice(1).map((item, i) => {
                return (
                    <DynamicModal
                        key={i}
                        width={420}
                        height={600}
                        anchorRef={undefined}
                        title="Create New Type"
                        openState={isTypeEditorOpen}
                        setOpenState={handleTypeEditorStateChange}>
                        <BreadcrumbContainer>
                            {stack.slice(1, i + 2).map((stackItem, index) => (
                                <React.Fragment key={index}>
                                    {index > 0 && <BreadcrumbSeparator>/</BreadcrumbSeparator>}
                                    <BreadcrumbItem>
                                        {stackItem?.type?.name || "NewType"}
                                    </BreadcrumbItem>
                                </React.Fragment>
                            ))}
                        </BreadcrumbContainer>
                        <div style={{ height: '560px', overflow: 'auto' }}>
                            <EditorContext.Provider value={levelEditorContext(i + 1)}>
                                <FormTypeEditor
                                    key={editingType?.name ?? 'new-type'}
                                    type={item.type}
                                    newType={item.isDirty}
                                    newTypeValue={item.type?.name ?? ''}
                                    isPopupTypeForm={true}
                                    isGraphql={true}
                                    // A nested type belongs to its parent's field; only the side panel's editor closes the editor.
                                    onTypeChange={() => undefined}
                                    onTypeCreate={() => { }}
                                    onSaveType={onSaveType}
                                    getNewTypeCreateForm={getNewTypeCreateForm}
                                    refetchTypes={refetchStates[i + 1]}
                                />
                            </EditorContext.Provider>
                        </div>
                    </DynamicModal>
                )
            })}
            {isTypeEditorOpen && editingType && editingType.codedata.node === "CLASS" && (
                <GraphqlObjectViewer
                    serviceIdentifier={serviceIdentifier}
                    onClose={onTypeEditorClosed}
                    type={editingType}
                    onImplementation={handleOnImplementation}
                />
            )}
        </>
    );
}
