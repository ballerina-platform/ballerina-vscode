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

import { useEffect, useMemo, useState } from "react";
import styled from "@emotion/styled";
import { ArtifactData, FlowNode, NodePosition, Property,
    RecordTypeField, ToolData, toolListEditError } from "@wso2/ballerina-core";
import { FieldGroup, FormField, FormImports, FormValues } from "@wso2/ballerina-side-panel";
import { Icon } from "@wso2/ui-toolkit";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import ArtifactForm from "../Forms/ArtifactForm";
import { RelativeLoader } from "../../../components/RelativeLoader";
import { ImplementationBadge } from "../../../components/ImplementationBadge";
import { getImportsForProperty } from "../../../utils/bi";
import { INCLUDE_CONTEXT_KEY, RESULT_TYPE_GROUP, buildIncludeContextField, buildToolFormGroups } from "./toolForm";
import { addToolToCurrentAgent, AgentToolHostClass, buildAgentCallToolNode, buildOAuthFields, fetchAgentRunReturnType, fetchOAuthConfigProperties, resolveAgentNodePosition, saveToolOnAgent } from "./utils";
import { useEndOfFile } from "../../../hooks/useEndOfFile";
import { buildAgentToolFields, buildApprovalToolData, createRequiresApprovalField,
    extractRecordTypeFieldsFromEntries, stripCodeFencesInline } from "./formUtils";
import { createApprovalFunctionActions } from "./approvalFunctionActions";

const LoaderContainer = styled.div`
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
`;

interface UseAgentToolFormProps {
    agentNode?: FlowNode;
    agentVarName: string;
    agentReceiver?: string;
    agentLabel?: string;
    submitText?: string;
    artifactData?: ArtifactData;
    onBeforeSave?: () => Promise<void>;
    onSave?: (agentPosition?: NodePosition) => void;
    onToolSaved?: (toolName: string) => void;
    hostClass?: AgentToolHostClass;
    // Takes over saving a tool for `agentNode`: shows it on the agent at once and runs `save` in the background.
    onAddTool?: (tool: ToolData, save: () => Promise<NodePosition | undefined>) => void;
    // How "+ Add Approval Function" opens its form: "view" slides a panel over the side panel; "inline" expands it
    // in place, for a host the panel would open behind (a popup).
    approvalPresentation?: "view" | "inline";
}

export function UseAgentToolForm(props: UseAgentToolFormProps): JSX.Element {
    const { agentNode, agentVarName, agentReceiver, agentLabel = agentVarName, submitText = "Save Tool", onBeforeSave,
        onSave, onToolSaved, hostClass, artifactData, onAddTool, approvalPresentation = "view" } = props;
    const { rpcClient } = useRpcContext();

    const [agentFilePath, setAgentFilePath] = useState<string>("");
    const agentFileEnd = useEndOfFile(agentFilePath);
    const [ready, setReady] = useState<boolean>(false);
    const [saving, setSaving] = useState<boolean>(false);
    const [oauthProperties, setOauthProperties] = useState<{ key: string; property: Property }[]>([]);
    const [defaultReturnType, setDefaultReturnType] = useState<string>("");
    const approvalActions = useMemo(() => createApprovalFunctionActions(rpcClient), [rpcClient]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            const filePath = hostClass
                ? hostClass.filePath
                : (await rpcClient.getVisualizerRpcClient().joinProjectPath({
                    segments: [agentNode?.codedata?.lineRange?.fileName ?? "agents.bal"],
                })).filePath;
            if (cancelled) return;
            setAgentFilePath(filePath);
            setOauthProperties(await fetchOAuthConfigProperties(rpcClient, filePath));
            setDefaultReturnType(await fetchAgentRunReturnType(rpcClient, filePath, agentVarName,
                hostClass?.className));
            if (cancelled) return;
            setReady(true);
        })();
        return () => {
            cancelled = true;
        };
    }, [agentNode, hostClass, agentVarName, agentLabel]);

    const oauthFields = useMemo<FormField[]>(() => buildOAuthFields(oauthProperties), [oauthProperties]);

    const recordTypeFields = useMemo<RecordTypeField[]>(
        () => extractRecordTypeFieldsFromEntries(oauthProperties),
        [oauthProperties]
    );

    const fields = useMemo<FormField[]>(() => [
        ...buildAgentToolFields(
            `${agentVarName}Tool`,
            `Delegates a query to ${agentLabel === "Agent" ? "the generic agent" : agentLabel}.`
        ),
        // An agent-call tool always takes `string query`, so its approval function does too.
        createRequiresApprovalField(undefined, {
            presentation: approvalPresentation,
            baseName: `${agentVarName}Tool`,
            toolName: `${agentVarName}Tool`,
            getToolParameters: () => [{ type: "string", name: "query" }],
            ...approvalActions,
        }),
        buildIncludeContextField() as FormField,
        ...oauthFields,
        {
            key: "returnType",
            label: "Result Type",
            type: "TYPE",
            optional: true,
            editable: true,
            documentation: "The data type this tool will return to the agent.",
            value: defaultReturnType,
            placeholder: "string",
            types: [{ fieldType: "TYPE", selected: true }],
            group: RESULT_TYPE_GROUP,
            advanced: false,
            enabled: true,
        },
    ], [agentVarName, agentLabel, approvalActions, approvalPresentation, oauthFields, defaultReturnType]);

    const groups = useMemo<FieldGroup[]>(() => buildToolFormGroups(fields), [fields]);

    const overriddenReturnType = (submitted: string): string =>
        submitted.trim() === defaultReturnType.trim() ? "" : submitted;

    // A tool saved in the background closes the panel at once, so the form shows no saving state.
    const inBackground = Boolean(onAddTool && agentNode) && !hostClass;

    const handleSubmit = async (data: FormValues, formImports?: FormImports) => {
        if (saving) {
            return;
        }
        setSaving(!inBackground);
        try {
            await onBeforeSave?.();
            const toolName = String(data["name"] ?? "").trim() || `${agentVarName}Tool`;
            const description = stripCodeFencesInline(String(data["description"] ?? ""));
            const toolFilePath = hostClass ? hostClass.filePath : agentFilePath;
            const approvalData = buildApprovalToolData(data);
            const returnType = overriddenReturnType(String(data["returnType"] ?? ""));
            const toolNode = buildAgentCallToolNode(toolName, agentVarName, data[INCLUDE_CONTEXT_KEY] === true,
                description, hostClass, agentReceiver, returnType, approvalData);

            // The LS only registers the import itself when it resolves the type itself.
            const returnTypeImports = returnType ? getImportsForProperty("returnType", formImports) : undefined;
            if (returnTypeImports && Object.keys(returnTypeImports).length > 0) {
                toolNode.codedata.data = {
                    ...toolNode.codedata.data,
                    returnTypeImports: JSON.stringify(returnTypeImports),
                };
            }

            const authConfig: Record<string, string> = {};
            for (const { key } of oauthProperties) {
                const value = data[key];
                if (value !== undefined && value !== "") {
                    authConfig[key] = String(value);
                }
            }
            if (Object.keys(authConfig).length > 0) {
                toolNode.codedata.data = { ...toolNode.codedata.data, auth: JSON.stringify(authConfig) };
            }

            if (inBackground) {
                // "Agent" is the type the LS reports for an agent delegation tool, so it draws with the agent icon at once.
                onAddTool({ name: toolName, description, type: "Agent" }, async () => {
                    const created = await rpcClient.getBIDiagramRpcClient().getSourceCode({
                        filePath: toolFilePath,
                        flowNode: toolNode,
                        artifactData,
                    });
                    if (!created || created.error) {
                        throw new Error(created?.error || "The tool could not be generated.");
                    }
                    const updatedAgentNode = await addToolToCurrentAgent(agentNode, toolName, rpcClient, created.artifacts);
                    if (!updatedAgentNode) {
                        throw new Error("The tool was created but could not be attached to the agent.");
                    }
                    return await resolveAgentNodePosition(updatedAgentNode, rpcClient);
                });
                onToolSaved?.(toolName);
                return;
            }

            // Refused before the function is written, when the agent's list could not take it.
            const refusal = !hostClass ? toolListEditError(agentNode?.properties?.tools?.value) : undefined;
            if (refusal) {
                throw new Error(refusal);
            }
            const toolResponse = await rpcClient.getBIDiagramRpcClient().getSourceCode({
                filePath: toolFilePath,
                flowNode: toolNode,
                artifactData,
            });
            let agentPosition: NodePosition | undefined;
            if (!hostClass && agentNode) {
                const updatedAgentNode = await saveToolOnAgent(agentNode, toolName, rpcClient, toolResponse?.artifacts);
                if (updatedAgentNode) {
                    agentPosition = await resolveAgentNodePosition(updatedAgentNode, rpcClient);
                }
            }
            onToolSaved?.(toolName);
            onSave?.(agentPosition);
        } catch (error) {
            console.error("Failed to add agent as a tool", error);
            await rpcClient.getCommonRpcClient().showErrorMessage({
                message: `Failed to add the tool. ${error instanceof Error ? error.message : ""}`.trim(),
            });
        } finally {
            setSaving(false);
        }
    };

    if (!ready) {
        return (
            <LoaderContainer>
                <RelativeLoader />
            </LoaderContainer>
        );
    }

    return (
        <ArtifactForm
            preserveFieldOrder={false}
            fileName={agentFilePath}
            targetLineRange={agentFileEnd}
            fields={fields}
            groups={groups}
            opensPrefilled
            recordTypeFields={recordTypeFields}
            onSubmit={handleSubmit}
            submitText={submitText}
            isSaving={saving}
            helperPaneSide="left"
            injectedComponents={[
                {
                    component: (
                        <ImplementationBadge title={agentLabel}>
                            <Icon name="bi-ai-agent" sx={{ width: 14, height: 14, fontSize: 14 }} />
                            {agentLabel}
                        </ImplementationBadge>
                    ),
                    index: 0,
                },
            ]}
        />
    );
}
