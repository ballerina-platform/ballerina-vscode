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

import React, { useEffect, useRef, useState } from 'react';
import { isEqual } from 'lodash';

import styled from '@emotion/styled';
import { ParamEditor } from './ParamEditor';
import { ParamItem } from './ParamItem';
import { Codicon, ErrorBanner, LinkButton, RequiredFormInput, ThemeColors } from '@wso2/ui-toolkit';
import { FormField, FormValues } from '../Form/types';
import { getGraphqlIdForField } from './graphqlId';
import { Controller } from 'react-hook-form';
import { useAssistKey, useFormContext } from '../../context';
import { useAssistHost } from '../editors/FieldAssist/AssistHost';
import { withoutRow } from '../editors/FieldAssist/ChangeReview';
import { Imports, NodeKind } from '@wso2/ballerina-core';
import { useRpcContext } from '@wso2/ballerina-rpc-client';
import { FieldFactory } from '../editors/FieldFactory';
import { buildRequiredRule, getFieldKeyForAdvanceProp } from '../editors/utils';

export interface Parameter {
    id: number;
    formValues: FormValues;
    key: string;
    /** The key the parameter was loaded from source under. Unlike `key`, which follows the
     *  edited name, it is kept as loaded, so an in-place rename can still be detected. */
    loadedKey?: string;
    value: string;
    icon: string;
    identifierEditable: boolean;
    identifierRange: any;
    hidden?: boolean;
    imports?: Imports;
}


// Rows follow a new list Copilot writes into the form, keeping the range objects the rename log tracks; the same list re-rendered keeps a row still being added.
export function useHeldParameters(value: Parameter[] | undefined, parameters: Parameter[], setParameters: (parameters: Parameter[]) => void) {
    const held = useRef(value);
    useEffect(() => {
        const changed = !isEqual(value, held.current);
        held.current = value;
        if (!changed || !Array.isArray(value) || isEqual(value, parameters)) {
            return;
        }
        setParameters(value.map((param) => {
            const tracked = parameters.find((known) => known.identifierRange && isEqual(known.identifierRange, param.identifierRange));
            return tracked ? { ...param, identifierRange: tracked.identifierRange } : param;
        }));
    }, [value]);
}

// Copilot marks each shown parameter on its own row (`parameters-1`); deleting a row moves the marks below it up.
export function useRowMarks(propertyKey: string, parameters: Parameter[]) {
    const host = useAssistHost();
    const fieldKey = useAssistKey(propertyKey);
    const rowKey = (index: number) => `${fieldKey}-${parameters.slice(0, index).filter((param) => !param.hidden).length}`;
    const rowRemoved = (index: number) => host?.setApplied((current) => current && withoutRow(current, rowKey(index)));
    return { rowKey, rowRemoved };
}

export interface ParamConfig {
    paramValues: Parameter[];
    formFields: FormField[];
    handleParameter: (parameter: Parameter) => Parameter;
    // The parameters are variables the form's other fields can use, e.g. a tool's inputs in its path.
    inScope?: boolean;
}

export interface ParamManagerProps {
    propertyKey: string;
    paramConfigs: ParamConfig;
    onChange?: (parameters: ParamConfig) => void,
    openRecordEditor?: (open: boolean) => void;
    readonly?: boolean;
    selectedNode?: NodeKind;
    setSubComponentEnabled?: (isAdding: boolean) => void;
    /** Overrides the "+ Add X" button text (defaults to the selectedNode-derived label below). */
    addButtonLabel?: string;
    /** The list the form holds, which the rows follow. */
    value?: Parameter[];
}

const AddButtonWrapper = styled.div`
	margin: 8px 0;
`;

const ParamContainer = styled.div`
	display: block;
    width: 100%;
`;

const HeaderContainer = styled.div`
    display: flex;
    flex-direction: column;
    gap: 4px;
`;

const Description = styled.div`
    color: var(--vscode-list-deemphasizedForeground);
`;

const LabelContainer = styled.label`
    display: flex;
    align-items: center;
`;

const Label = styled.label`
    color: var(--vscode-editor-foreground);
`;

const Row = styled.div<{}>`
    display: flex;
    flex-direction: row;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    padding-inline: 8px;
    margin-bottom: 8px;
`;

const EditorContainer = styled.div<{}>`
    padding-inline: 8px;
`

const ButtonContainer = styled.div<{}>`
    display: flex;
    flex-direction: row;
    flex-grow: 1;
    justify-content: flex-end;
`;

export interface ParamManagerEditorProps {
    field: FormField;
    handleOnFieldFocus?: (key: string) => void;
    openRecordEditor?: (open: boolean) => void;
    selectedNode?: NodeKind;
    setSubComponentEnabled?: (isAdding: boolean) => void;
}

export function ParamManagerEditor(props: ParamManagerEditorProps) {
    const { field, openRecordEditor, selectedNode, setSubComponentEnabled } = props;
    const { form } = useFormContext();
    const { control, setValue, getValues } = form;

    const hasAdvancedFields = field.advanceProps?.length > 0;
    const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);

    const handleOnShowAdvancedOptions = () => {
        setShowAdvancedOptions(true);
    }

    const handleOnHideAdvancedOptions = () => {
        setShowAdvancedOptions(false);
    }

    return (
        <ParamContainer>
            <HeaderContainer>
                <LabelContainer>
                    <Label>{field.label}</Label>
                    {!field.optional && <RequiredFormInput />}
                </LabelContainer>
                <Description>{field.documentation}</Description>
            </HeaderContainer>
            <Controller
                control={control}
                name={field.key}
                rules={{
                    required: buildRequiredRule({
                        isRequired: !field.optional,
                        label: field.label,
                        message: `${selectedNode === "DATA_MAPPER_DEFINITION" ? 'Input type' : field.label} is required`
                    })
                }}
                render={({ field: { onChange, value }, fieldState: { error } }) => (
                    <>
                        <ParamManager
                            value={value}
                            propertyKey={field.key}
                            paramConfigs={field.paramManagerProps}
                            openRecordEditor={openRecordEditor}
                            onChange={async (config: ParamConfig) => {
                                onChange(config.paramValues);
                            }}
                            selectedNode={selectedNode}
                            setSubComponentEnabled={setSubComponentEnabled}
                            addButtonLabel={field.addNewButtonLabel}
                            readonly={field.readonlyParameters === true}
                        />
                        {error && <ErrorBanner errorMsg={error.message.toString()} />}
                    </>
                )}
            />
            {hasAdvancedFields && (
                <Row>
                    Optional Configurations
                    <ButtonContainer>
                        {!showAdvancedOptions && (
                            <LinkButton
                                onClick={handleOnShowAdvancedOptions}
                                sx={{ fontSize: 12, padding: 8, color: ThemeColors.PRIMARY, gap: 4 }}
                            >
                                <Codicon name={"chevron-down"} iconSx={{ fontSize: 12 }} sx={{ height: 12 }} />
                                Expand
                            </LinkButton>
                        )}
                        {showAdvancedOptions && (
                            <LinkButton
                                onClick={handleOnHideAdvancedOptions}
                                sx={{ fontSize: 12, padding: 8, color: ThemeColors.PRIMARY, gap: 4 }}
                            >
                                <Codicon name={"chevron-up"} iconSx={{ fontSize: 12 }} sx={{ height: 12 }} />
                                Collapse
                            </LinkButton>
                        )}
                    </ButtonContainer>
                </Row>
            )}
            {hasAdvancedFields && showAdvancedOptions && (
                <EditorContainer>
                    {field.advanceProps.map((advanceProp) => {
                        advanceProp.key = getFieldKeyForAdvanceProp(field.key, advanceProp.key);
                        if (getValues(advanceProp.key) === undefined) {
                            setValue(advanceProp.key, advanceProp.value);
                        }
                        return <FieldFactory field={advanceProp} />
                    })}
                </EditorContainer>
            )}
        </ParamContainer>
    );

}

export function ParamManager(props: ParamManagerProps) {
    const { propertyKey, paramConfigs, readonly, onChange, openRecordEditor, selectedNode, setSubComponentEnabled, value } = props;
    const { rpcClient } = useRpcContext();

    const [editingSegmentId, setEditingSegmentId] = useState<number>(-1);
    const [isNew, setIsNew] = useState(false);
    const [parameters, setParameters] = useState<Parameter[]>(paramConfigs.paramValues);
    useHeldParameters(value, parameters, setParameters);
    const { rowKey, rowRemoved } = useRowMarks(propertyKey, parameters);
    const [paramComponents, setParamComponents] = useState<React.ReactElement[]>([]);
    const [isGraphql, setIsGraphql] = useState<boolean>(false);
    const [autoOpenedWaitDataEditor, setAutoOpenedWaitDataEditor] = useState<boolean>(false);
    const addButtonLabel = props.addButtonLabel ?? (selectedNode === "DATA_MAPPER_DEFINITION"
        ? "Input"
        : selectedNode === "WAIT_DATA"
            ? "Data Waits"
            : isGraphql
                ? "Argument"
                : "Parameter");

    const onEdit = (param: Parameter) => {
        setEditingSegmentId(param.id);
        setSubComponentEnabled?.(true);
    };

    const getNewParam = (fields: FormField[], index: number): Parameter => {
        const paramInfo: FormValues = {};
        fields.forEach((field) => {
            paramInfo[field.key] = "";
        });
        return {
            id: index,
            formValues: paramInfo,
            key: "",
            value: "",
            icon: "",
            identifierEditable: true,
            identifierRange: undefined
        };
    };

    const onAddClick = () => {
        const updatedParameters = [...parameters];
        setEditingSegmentId(updatedParameters.length);
        const newParams: Parameter = getNewParam(paramConfigs.formFields, updatedParameters.length);
        updatedParameters.push(newParams);
        setParameters(updatedParameters);
        setIsNew(true);
        setSubComponentEnabled?.(true);
    };

    const onDelete = (param: Parameter) => {
        const updatedParameters = [...parameters];
        const indexToRemove = param.id;
        if (indexToRemove >= 0 && indexToRemove < updatedParameters.length) {
            updatedParameters.splice(indexToRemove, 1);
            rowRemoved(indexToRemove);
        }
        const reArrangedParameters = updatedParameters.map((item, index) => ({
            ...item,
            id: index
        }));
        setParameters(reArrangedParameters);
        onChange({ ...paramConfigs, paramValues: reArrangedParameters });
    };

    const onChangeParam = (updatedParams: Parameter) => {
        const updatedParameters = [...parameters];
        const index = updatedParameters.findIndex(param => param.id === updatedParams.id);
        if (index !== -1) {
            updatedParameters[index] = paramConfigs.handleParameter(updatedParams);
        }
        setParameters(updatedParameters);
        onChange({ ...paramConfigs, paramValues: updatedParameters });
    };

    const onSaveParam = (paramConfig: Parameter) => {
        onChangeParam(paramConfig);
        setEditingSegmentId(-1);
        setIsNew(false);
        setSubComponentEnabled?.(false);
    };

    const onParamEditCancel = (param: Parameter) => {
        setEditingSegmentId(-1);
        setSubComponentEnabled?.(false);
        if (isNew) {
            onDelete(param);
        }
        setIsNew(false);
    };

    useEffect(() => {
        rpcClient.getVisualizerLocation().then(context => {
            if (context.view === "GraphQL Diagram") {
                setIsGraphql(true);
            }
        });
    }, []);

    useEffect(() => {
        renderParams();
    }, [parameters, editingSegmentId, paramConfigs, isGraphql]);

    useEffect(() => {
        if (
            selectedNode === "WAIT_DATA" &&
            !readonly &&
            !autoOpenedWaitDataEditor &&
            parameters.length === 0 &&
            editingSegmentId === -1
        ) {
            onAddClick();
            setAutoOpenedWaitDataEditor(true);
        }
    }, [selectedNode, readonly, autoOpenedWaitDataEditor, parameters.length, editingSegmentId]);

    const renderParams = () => {
        const render: React.ReactElement[] = [];
        parameters
            .forEach((param, index) => {
                if (editingSegmentId === index) {
                    const newParamConfig = {
                        ...paramConfigs,
                        formFields: paramConfigs.formFields.map(field => ({ ...field }))
                    };
                    newParamConfig.formFields.forEach(field => {
                        if (param.formValues[field.key]) {
                            field.value = param.formValues[field.key];
                            if (field.key === "variable") {
                                field.editable = param.identifierEditable;
                                field.lineRange = param.identifierRange;
                            }
                            const isGraphqlId = getGraphqlIdForField(field, param.formValues);
                            if (isGraphqlId !== undefined) {
                                field.isGraphqlId = isGraphqlId;
                            }
                        }
                    })
                    render.push(
                        <ParamEditor
                            key={param.id}
                            propertyKey={propertyKey}
                            parameter={param}
                            paramFields={newParamConfig.formFields}
                            onSave={onSaveParam}
                            onCancelEdit={onParamEditCancel}
                            openRecordEditor={openRecordEditor}
                            markKey={rowKey(index)}
                        />
                    )
                } else if ((editingSegmentId !== index && !(param.hidden ?? false))) {
                    render.push(
                        <ParamItem
                            key={param.id}
                            param={param}
                            markKey={rowKey(index)}
                            readonly={editingSegmentId !== -1 || readonly}
                            isGraphql={isGraphql}
                            onDelete={onDelete}
                            onEditClick={onEdit}
                        />
                    );
                }
            });
        setParamComponents(render);
    }

    return (
        <div>
            {paramComponents}
            {(editingSegmentId === -1) && (
                <AddButtonWrapper>
                    <LinkButton sx={readonly && { color: "var(--vscode-badge-background)" }} onClick={!readonly && onAddClick} >
                        <Codicon name="add" />
                        <>{`Add ${addButtonLabel}`}</>
                    </LinkButton>
                </AddButtonWrapper>
            )}
        </div>
    );
}
