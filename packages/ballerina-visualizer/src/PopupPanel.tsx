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

import styled from "@emotion/styled";
import React, { lazy, Suspense, useEffect, useState } from "react";
import { AvailableNode, MACHINE_VIEW, NodeKind, ParentPopupData, PopupMachineStateValue, PopupVisualizerLocation } from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { ThemeColors, Overlay } from "@wso2/ui-toolkit";
import { URI, Utils } from "vscode-uri";
import { CONNECTIONS_FILE } from "./constants";
// Each popup loads only its own code: opening the trigger picker must not load the connector marketplace (swagger-ui).
const FunctionForm = lazy(() => import("./views/BI/FunctionForm").then((m) => ({ default: m.FunctionForm })));
const DataMapper = lazy(() => import("./views/DataMapper").then((m) => ({ default: m.DataMapper })));
const AddConnectionPopup = lazy(() => import("./views/BI/Connection/AddConnectionPopup"));
const AddAgentPopup = lazy(() => import("./views/BI/AIChatAgent/AddAgentPopup"));
const AddAgentTriggerPopup = lazy(() => import("./views/BI/AIChatAgent/AddAgentTriggerPopup"));
const DeleteAgentPopup = lazy(() => import("./views/BI/AgentBuilderOverview/DeleteAgentDialog")
    .then((m) => ({ default: m.DeleteAgentPopup })));
const ConnectionConfigurationPopup = lazy(() => import("./views/BI/Connection/ConnectionConfigurationPopup")
    .then((m) => ({ default: m.ConnectionConfigurationPopup })));
const EditConnectionPopup = lazy(() => import("./views/BI/Connection/EditConnectionPopup"));
const ConfigurationCollector = lazy(() => import("./views/AIPanel/components/ConfigurationCollector")
    .then((m) => ({ default: m.ConfigurationCollector })));

const ViewContainer = styled.div<{ isFullScreen?: boolean }>`
    position: fixed;
    top: 0;
    right: 0;
    width: ${(props: { isFullScreen: boolean; }) => props.isFullScreen ? '100%' : '400px'};
    height: 100%;
    z-index: 2000;
    background-color: ${(props: { isFullScreen: boolean; }) =>
        props.isFullScreen ? ThemeColors.SURFACE_BRIGHT : 'transparent'};
`;

const TopBar = styled.div`
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0 20px 16px;
`;

interface PopupPanelProps {
    formState: PopupMachineStateValue;
    onClose: (parent?: ParentPopupData) => void;
    handleNavigateToOverview: () => void;
}

const PopupPanel = (props: PopupPanelProps) => {
    const { formState, onClose, handleNavigateToOverview } = props;
    const { rpcClient } = useRpcContext();
    const [viewComponent, setViewComponent] = useState<React.ReactNode>();
    const [isFullScreen, setIsFullScreen] = useState(false);

    useEffect(() => {
        if (typeof formState === "object" && "open" in formState) {
            fetchContext();
        }
    }, [formState]);

    useEffect(() => {
        fetchContext();
    }, []);

    const handleApprovalClose = (approvalData: any | undefined) => {
        const requestId = approvalData?.requestId;

        if (requestId) {
            console.log('[PopupPanel] Approval view closed, notifying backend:', requestId);
            rpcClient.getVisualizerRpcClient().handleApprovalPopupClose({ requestId });
        }

        onClose();
    };

    const fetchContext = () => {
        rpcClient.getPopupVisualizerState().then((machineState: PopupVisualizerLocation) => {
            switch (machineState?.view) {
                case MACHINE_VIEW.AddConnectionWizard:
                    rpcClient.getVisualizerLocation().then((location) => {
                        setViewComponent(
                            <AddConnectionPopup
                                projectPath={location.projectPath}
                                fileName={location.documentUri || Utils.joinPath(URI.file(location.projectPath), CONNECTIONS_FILE).fsPath}
                                target={machineState.metadata?.target || undefined}
                                onClose={onClose}
                                onNavigateToOverview={handleNavigateToOverview}
                                isPopup={true}
                            />
                        );
                    });
                    break;
                case MACHINE_VIEW.BIAddAgentTrigger:
                    rpcClient.getVisualizerLocation().then((location) => {
                        setViewComponent(
                            <AddAgentTriggerPopup
                                agentName={machineState.artifactInfo?.agentName}
                                agentOrgName={machineState.artifactInfo?.agentOrgName}
                                agentKind={machineState.artifactInfo?.agentKind}
                                agentEvent={machineState.artifactInfo?.agentEvent}
                                editTrigger={machineState.artifactInfo?.editTrigger}
                                projectPath={location.projectPath}
                                onClose={onClose}
                            />
                        );
                    });
                    break;
                case MACHINE_VIEW.DeleteAgent:
                    setViewComponent(<DeleteAgentPopup location={machineState} onClose={onClose} />);
                    break;
                case MACHINE_VIEW.AddAgent:
                    rpcClient.getVisualizerLocation().then((location) => {
                        setViewComponent(
                            <AddAgentPopup
                                projectPath={location.projectPath}
                                onClose={onClose}
                                onNavigateToOverview={handleNavigateToOverview}
                                isPopup={true}
                            />
                        );
                    });
                    break;
                case MACHINE_VIEW.ConnectionConfiguration:
                    const connectorMetadata = machineState.metadata ?? {};

                    // Reconstruct the connector object from metadata
                    const selectedConnector: AvailableNode = {
                        metadata: {
                            label: connectorMetadata.selectedConnectorLabel || "",
                            description: connectorMetadata.selectedConnectorDescription || "",
                            icon: connectorMetadata.selectedConnectorIcon || ""
                        },
                        codedata: {
                            id: connectorMetadata.selectedConnectorId,
                            node: connectorMetadata.selectedConnectorNode as NodeKind,
                            org: connectorMetadata.selectedConnectorOrg,
                            module: connectorMetadata.selectedConnectorModule,
                            packageName: connectorMetadata.selectedConnectorPackageName,
                            object: connectorMetadata.selectedConnectorObject,
                            symbol: connectorMetadata.selectedConnectorSymbol,
                            version: connectorMetadata.selectedConnectorVersion,
                            isGenerated: connectorMetadata.selectedConnectorIsGenerated
                        },
                        enabled: true
                    };

                    rpcClient.getVisualizerLocation().then((location) => {
                        setViewComponent(
                            <ConnectionConfigurationPopup
                                selectedConnector={selectedConnector}
                                fileName={location.documentUri || location.projectPath}
                                target={connectorMetadata.target || undefined}
                                onClose={onClose}
                                onBack={onClose}
                                filteredCategories={[]}
                            />
                        );
                    });
                    break;
                case MACHINE_VIEW.EditConnectionWizard:
                    rpcClient.getVisualizerLocation().then((location) => {
                        setViewComponent(
                            <>
                                <EditConnectionPopup
                                    // Another connection starts over: what was chosen for one belongs to it.
                                    key={machineState?.identifier}
                                    connectionName={machineState?.identifier}
                                    onClose={onClose}
                                />
                            </>
                        );
                    });
                    break;
                case MACHINE_VIEW.BIFunctionForm:
                    setIsFullScreen(true);
                    rpcClient.getVisualizerLocation().then(async (location) => {
                        const defaultFunctionsFile = (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: ['functions.bal'] })).filePath;
                        setViewComponent(<FunctionForm
                            projectPath={location.projectPath}
                            filePath={defaultFunctionsFile}
                            functionName={undefined}
                            isPopup={true} />
                        );
                    });
                    break;
                case MACHINE_VIEW.BIWorkflowForm:
                    setIsFullScreen(true);
                    rpcClient.getVisualizerLocation().then(async (location) => {
                        const defaultFunctionsFile = (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: ['functions.bal'] })).filePath;
                        setViewComponent(
                            <FunctionForm
                                projectPath={location.projectPath}
                                filePath={defaultFunctionsFile}
                                functionName={undefined}
                                isWorkflow={true}
                                isPopup={true}
                            />
                        );
                    });
                    break;
                case MACHINE_VIEW.BIDurableAgentForm:
                    setIsFullScreen(true);
                    rpcClient.getVisualizerLocation().then(async (location) => {
                        // Durable agent declarations live in workflows.bal alongside the workflow
                        // artifacts, not in functions.bal — same target as the main panel form.
                        const workflowFile = (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: ['workflows.bal'] })).filePath;
                        setViewComponent(
                            <FunctionForm
                                projectPath={location.projectPath}
                                filePath={workflowFile}
                                functionName={undefined}
                                isDurableAgent={true}
                                isPopup={true}
                            />
                        );
                    });
                    break;
                case MACHINE_VIEW.BIActivityForm:
                    setIsFullScreen(true);
                    rpcClient.getVisualizerLocation().then(async (location) => {
                        const defaultFunctionsFile = (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: ['functions.bal'] })).filePath;
                        setViewComponent(
                            <FunctionForm
                                projectPath={location.projectPath}
                                filePath={defaultFunctionsFile}
                                functionName={undefined}
                                isActivity={true}
                                isPopup={true}
                            />
                        );
                    });
                    break;
                case MACHINE_VIEW.BIDataMapperForm:
                    setIsFullScreen(true);
                    rpcClient.getVisualizerLocation().then(async (location) => {
                        const defaultFunctionsFile = (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: ['data_mappings.bal'] })).filePath;
                        setViewComponent(
                            <FunctionForm
                                projectPath={location.projectPath}
                                filePath={defaultFunctionsFile}
                                functionName={undefined}
                                isDataMapper={true}
                                isPopup={true}
                            />
                        );
                    });
                    break;
                case MACHINE_VIEW.BINPFunctionForm:
                    setIsFullScreen(true);
                    rpcClient.getVisualizerLocation().then(async (location) => {
                        const defaultFunctionsFile = (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: ['functions.bal'] })).filePath;
                        setViewComponent(
                            <FunctionForm
                                projectPath={location.projectPath}
                                filePath={defaultFunctionsFile}
                                functionName={undefined}
                                isDataMapper={false}
                                isNpFunction={true}
                                isPopup={true}
                            />
                        );
                    });
                    break;
                case MACHINE_VIEW.InlineDataMapper:
                    setIsFullScreen(true);
                    setViewComponent(
                        <DataMapper
                            filePath={machineState.documentUri}
                            codedata={machineState?.dataMapperMetadata?.codeData}
                            name={machineState?.dataMapperMetadata?.name}
                            onClose={onClose}
                        />
                    );
                    break;
                case MACHINE_VIEW.ConfigurationCollector:
                    setViewComponent(
                        <ConfigurationCollector
                            data={machineState.agentMetadata?.configurationCollector}
                            onClose={() => handleApprovalClose(machineState.agentMetadata?.configurationCollector)}
                        />
                    );
                    break;
                default:
                    setViewComponent(null);
            }
        });
    };

    return (
        <ViewContainer isFullScreen={isFullScreen}>
            <Suspense fallback={null}>{viewComponent}</Suspense>
        </ViewContainer>
    );
};

export default PopupPanel;
