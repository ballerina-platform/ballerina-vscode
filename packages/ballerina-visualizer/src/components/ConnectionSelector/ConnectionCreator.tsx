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

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { FormLoadingState } from "@wso2/ballerina-side-panel";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { PanelOverlayContext } from "../../views/BI/FlowDiagram/context/PanelOverlayContext";
import { ConnectionConfigView } from "../../views/BI/Connection/ConnectionConfigView";
import { InfoBox } from "../InfoBox";
import { ConnectionCreatorProps } from "./types";
import { getConnectionSpecialConfig } from "./config";
import { updateNodeWithConnectionVariable, updateNodeLineRange } from "./utils";
import { cloneDeep } from "lodash";
import { FlowNode, GET_DEFAULT_EMBEDDING_PROVIDER, GET_DEFAULT_MODEL_PROVIDER } from "@wso2/ballerina-core";
import { URI, Utils } from "vscode-uri";
import { CONNECTIONS_FILE } from "../../constants";
import { settlePendingSetup } from "../../views/BI/FlowDiagram/utils";

export function ConnectionCreator(props: ConnectionCreatorProps): JSX.Element {
    const { connectionKind, selectedNode, nodeFormTemplate, onSave } = props;

    const connectionSymbol = useMemo(() => nodeFormTemplate?.codedata?.symbol || '', [nodeFormTemplate?.codedata?.symbol]);
    const specialConfig = useMemo(() => getConnectionSpecialConfig(connectionSymbol) || {}, [connectionSymbol]);
    const shouldShowInfo = useMemo(() => specialConfig.shouldShowInfo?.(connectionSymbol) ?? false, [specialConfig, connectionSymbol]);

    const { rpcClient } = useRpcContext();
    const isInPopup = !useContext(PanelOverlayContext);
    const [loading, setLoading] = useState<boolean>(true);
    const [savingForm, setSavingForm] = useState<boolean>(false);

    const projectPath = useRef<string>("");
    const templateRef = useRef(nodeFormTemplate);
    useEffect(() => () => void settlePendingSetup(templateRef.current, false), []);
    const connectionsFilePath = useRef<string>("");

    useEffect(() => {
        initPanel();
    }, [nodeFormTemplate]);

    const initPanel = async () => {
        setLoading(true);
        projectPath.current = await rpcClient.getVisualizerLocation().then((location) => location.projectPath);
        connectionsFilePath.current = Utils.joinPath(URI.file(projectPath.current), CONNECTIONS_FILE).fsPath;
        setLoading(false);
    };

    const handleOnSave = useCallback(async (node?: FlowNode) => {
        if (!node) {
            return;
        }
        setSavingForm(true);
        const nodeTemplate = cloneDeep(node);
        Object.values(nodeTemplate.properties).forEach((prop: any) => {
            if (prop) {
                prop.imports = {};
            }
        });
        try {
            const response = await rpcClient
                .getBIDiagramRpcClient()
                .getSourceCode({
                    filePath: projectPath.current,
                    flowNode: nodeTemplate,
                    isConnector: nodeTemplate?.codedata?.node === "NEW_CONNECTION",
                });
            // Update the selected node with the new connection variable
            const createdVariableName = nodeTemplate?.properties?.variable?.value as string;
            updateNodeWithConnectionVariable(connectionKind, selectedNode, createdVariableName);
            // Update the line range for the selected node if it was updated
            updateNodeLineRange(selectedNode, response.artifacts);
            if (connectionSymbol === GET_DEFAULT_MODEL_PROVIDER || connectionSymbol === GET_DEFAULT_EMBEDDING_PROVIDER) {
                const providerKind = connectionSymbol === GET_DEFAULT_EMBEDDING_PROVIDER ? "embedding" : "model";
                await rpcClient.getAIAgentRpcClient().configureDefaultModelProvider(providerKind);
            }
            const committed = settlePendingSetup(nodeFormTemplate, true);
            onSave?.(selectedNode, response.artifacts, createdVariableName);
            await committed;
        } catch (error) {
            console.error(`>>> Error creating ${connectionKind}`, error);
        }
    }, [onSave, rpcClient, connectionKind, connectionSymbol, nodeFormTemplate]);

    return (
        <>
            {loading && <FormLoadingState />}
            {!loading && nodeFormTemplate && (
                <ConnectionConfigView
                    fileName={connectionsFilePath.current}
                    selectedNode={nodeFormTemplate}
                    onSubmit={handleOnSave}
                    submitText={savingForm ? "Saving..." : "Save"}
                    isSaving={savingForm}
                    footerActionButton={isInPopup}
                    injectedComponents={shouldShowInfo && specialConfig.infoMessage ? [
                        {
                            component: <InfoBox
                                text={specialConfig.infoMessage.text}
                                description={specialConfig.infoMessage.description}
                                codeCommand={specialConfig.infoMessage.codeCommand}
                            />,
                            index: 0
                        }
                    ] : undefined}
                />
            )}
        </>
    );
}
