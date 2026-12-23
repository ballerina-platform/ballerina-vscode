/* eslint-disable react-hooks/exhaustive-deps */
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

import styled from '@emotion/styled';
import { ConfigVariable, EVENT_TYPE, FlowNode, MACHINE_VIEW } from '@wso2/ballerina-core';
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { PanelContainer, FormValues } from '@wso2/ballerina-side-panel';
import FlowNodeForm from '../../Forms/FlowNodeForm';
import { hasTextEdits } from '../ConfigurableItem/utils';
import { useState } from 'react';

namespace S {
    export const FormContainer = styled.div`
        display: flex;
        flex-direction: column;
        gap: 4px;
        width: inherit;
    `;
}

/** What went wrong with a submitted edit, for the view to show, since the form closes either way. */
export interface EditOutcome {
    error?: string;
    /** The .toml files the edit reached in the editor but not on disk. */
    unsavedTomlPaths?: string[];
}

export interface ConfigFormProps {
    isOpen: boolean;
    onClose?: () => void;
    variable: ConfigVariable;
    title: string;
    filename: string;
    packageName: string;
    moduleName: string;
    /** Called once the form is submitted, with the variable's name as saved when the update succeeded. */
    onSubmit?: (savedName?: string, outcome?: EditOutcome) => void;
}

export function EditForm(props: ConfigFormProps) {
    const { isOpen, onClose, onSubmit, variable, title, filename } = props;
    const [isSaving, setIsSaving] = useState(false);

    const { rpcClient } = useRpcContext();

    const handleSave = async (data: FlowNode) => {
        setIsSaving(true);
        // update the variable with the previous variable name value if modified
        if (data?.properties?.variable?.modified) {
            data = {
                ...data,
                properties: {
                    ...data.properties,
                    variable: {
                        ...data.properties.variable,
                        oldValue: String(variable.properties.variable.value)
                    }
                }
            };
        }

        let savedName: string | undefined;
        let outcome: EditOutcome = {};
        await rpcClient.getBIDiagramRpcClient().updateConfigVariablesV2({
            configFilePath: props.filename,
            configVariable: data,
            packageName: props.packageName,
            moduleName: props.moduleName,
        }).then((response) => {
            // Edits applied with a warning (e.g. a syntax error elsewhere in Config.toml) are a rename all the same.
            const applied = hasTextEdits(response);
            if (applied || !response?.errorMsg) {
                savedName = String(data?.properties?.variable?.value ?? '');
            }
            const errors = [response?.saveErrorMsg, response?.errorMsg ? String(response.errorMsg) : undefined]
                .filter(Boolean);
            outcome = {
                error: errors.length > 0 ? errors.join('\n') : undefined,
                unsavedTomlPaths: applied && response?.saveErrorMsg
                    ? Object.keys(response.textEdits).filter(path => path.endsWith('.toml'))
                    : undefined,
            };
        }).finally(() => {
            onSubmit?.(savedName, outcome);
        });
        setIsSaving(false);
        onClose();
    };

    const goToViewConfig = () => {
        rpcClient.getVisualizerRpcClient().openView({
            type: EVENT_TYPE.OPEN_VIEW,
            location: {
                view: MACHINE_VIEW.ViewConfigVariables,
            },
        });
    };

    return (
        <>
            <PanelContainer
                title={title}
                show={isOpen}
                onClose={onClose ? onClose : goToViewConfig}
            >
                <FlowNodeForm
                    fileName={filename}
                    node={variable}
                    targetLineRange={{
                        startLine: variable.codedata?.lineRange?.startLine,
                        endLine: variable.codedata?.lineRange?.endLine
                    }}
                    onSubmit={handleSave}
                    showProgressIndicator={isSaving}
                />
            </PanelContainer>
        </>
    );
}

export default EditForm;
