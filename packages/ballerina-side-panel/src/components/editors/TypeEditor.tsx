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

import React, { useEffect, useMemo, useRef, useState } from "react";
import { EditorView } from "@codemirror/view";
import {
    ErrorBanner,
    FormExpressionEditorRef,
    HelperPaneHeight,
    Icon,
    RequiredFormInput,
    Tooltip,
    CompletionItem,
} from "@wso2/ui-toolkit";
import { FormField, HelperpaneOnChangeOptions } from "../Form/types";
import { useFormContext } from "../../context";
import { useDiagnosticsStore } from "../Form/DiagnosticsStore";
import { Controller } from "react-hook-form";
import { S } from "./ExpressionEditor";
import { buildRequiredRule } from "./utils";
import { buildValidate } from "../Form/validationRules";
import { debounce } from "lodash";
import ReactMarkdown from "react-markdown";
import { NodeProperties } from "@wso2/ballerina-core";
import TypeModeSwitcher, { TypeInputMode } from "../TypeModeSwitcher";
import { useTypeDiagnostics } from "./useTypeDiagnostics";
import { WarningBanner } from "../Form/WarningBanner";

import { FieldTypeChip } from "./FieldTypeChip";
import ModeSwitcher from "../ModeSwitcher";
import { useModeSwitcherContext } from "./ModeSwitcherContext";
import { Ribbon } from "./MultiModeExpressionEditor/ChipExpressionEditor/components/FxButton";
import { FieldBorderScope } from "./MultiModeExpressionEditor/ChipExpressionEditor/styles";
import { ChipExpressionEditorComponent } from "./MultiModeExpressionEditor/ChipExpressionEditor/components/ChipExpressionEditor";
import { TypeModeEditorConfig } from "./MultiModeExpressionEditor/Configurations";
interface TypeEditorProps {
    field: FormField;
    openRecordEditor?: (open: boolean, newType?: string | NodeProperties) => void;
    openFormTypeEditor?: (open: boolean, newType?: string) => void;
    handleOnFieldFocus?: (key: string) => void;
    handleOnTypeChange?: (value?: string) => void;
    handleNewTypeSelected?: (type: string | CompletionItem) => void;
    isContextTypeEditorSupported?: boolean;
    autoFocus?: boolean;
    onBlur?: () => void | Promise<void>;
}

const EditorRibbon = ({ onClick }: { onClick?: () => void }) => {
    return (
        <Tooltip content="Add Type" containerSx={{ cursor: 'default' }}>
            {/* Its mousedown is not a click outside the open picker, and leaves the focus in the field. */}
            <Ribbon onClick={onClick} onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }}>
                <Icon name="bi-type" sx={{
                    fontSize: '12px',
                    width: '12px',
                    height: '12px'
                }} />
            </Ribbon>
        </Tooltip>
    );
};

export function TypeEditor(props: TypeEditorProps) {
    const { field,
        openFormTypeEditor,
        isContextTypeEditorSupported,
        handleOnFieldFocus,
        handleOnTypeChange, autoFocus,
        handleNewTypeSelected
    } = props;
    const { form, expressionEditor, targetLineRange, fileName } = useFormContext();
    const { control } = form;
    // Set when the field offers another mode besides the type editor, such as the expression mode of a typedesc.
    const modeSwitcherContext = useModeSwitcherContext();
    const showModeSwitcher = modeSwitcherContext?.isModeSwitcherEnabled && !field.hideModeSwitcher;
    const {
        referenceTypes,
        retrieveVisibleTypes,
        getTypeHelper,
        onFocus,
        onBlur,
        onCancel,
        checkTypeDiagnostics
    } = expressionEditor;

    const exprRef = useRef<FormExpressionEditorRef>(null);
    const typeBrowserRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView>();
    const [focused, setFocused] = useState<boolean>(false);
    const [isTypeEditorHovered, setIsTypeEditorHovered] = useState<boolean>(false);
    const [typeInputMode, setTypeInputMode] = useState<TypeInputMode>(isContextTypeEditorSupported ? TypeInputMode.GUIDED : undefined);
    const [formDiagnostics, setFormDiagnostics] = useState(field.diagnostics);
    const isGuided = isContextTypeEditorSupported && typeInputMode === TypeInputMode.GUIDED && !!openFormTypeEditor;

    useEffect(() => {
        setFormDiagnostics(field.diagnostics);
    }, [field.diagnostics]);

    const handleFocus = async (value: string) => {
        setFocused(true);

        // In guided mode, open FormTypeEditor instead of TypeHelper
        if (isGuided) {
            openFormTypeEditor(true, value);
            return;
        }

        // Trigger actions on focus
        await onFocus?.();
        await retrieveVisibleTypes(value, value.length, true, field.types, field.key);
        handleOnFieldFocus?.(field.key);
    };

    const handleBlur = async () => {
        setFocused(false);
        // Trigger actions on blur
        await onBlur?.();
        // Trigger the on Blur from parent
        await props.onBlur?.();
    };

    const handleCancel = () => {
        onCancel?.();
    }

    const handleTypeEdit = (value: string) => {
        handleOnTypeChange && handleOnTypeChange(value);
    };

    const debouncedTypeEdit = debounce(handleTypeEdit, 300);

    const diagnosticsStore = useDiagnosticsStore();
    const diagnosticsStoreRef = useRef(diagnosticsStore);
    diagnosticsStoreRef.current = diagnosticsStore;
    const { validateType, typeErrorMessage, typeWarningMessage } = useTypeDiagnostics(field, {
        enabled: !!checkTypeDiagnostics,
        warnOnModuleQualified: true,
    });

    // Any field replacement from the host re-checks a type with a finding, since "Add Type" passes back the same value.
    // Keep the dependency on `field`, not `field.value`, or the created type keeps its stale error.
    useEffect(() => {
        if (diagnosticsStoreRef.current?.getField(field.key).compiler.length) {
            validateType(form.getValues(field.key));
        }
    }, [field]);

    const handleModeChange = (value: TypeInputMode) => {
        setTypeInputMode(value);
    };

    // The editor's helper pane hosts the type helper; a pick replaces the field's type.
    const handleGetTypeHelper = (
        value: string,
        onChange: (value: string, options?: HelperpaneOnChangeOptions) => void,
        helperPaneHeight: HelperPaneHeight
    ) => getTypeHelper(
        field.key,
        field.types,
        typeBrowserRef,
        value,
        viewRef.current?.state.selection.main.head ?? value.length,
        true,
        (newType: string, newCursor: number) => {
            onChange(newType, { replaceFullText: true });
            viewRef.current?.dispatch({ selection: { anchor: Math.min(newCursor, newType.length) } });
        },
        (isOpen: boolean) => {
            if (!isOpen) {
                onChange(viewRef.current?.state.doc.toString() ?? value, { replaceFullText: true, closeHelperPane: true });
            }
        },
        helperPaneHeight,
        handleCancel,
        exprRef
    );

    // The type picker takes keys (capture phase) and the caret from a text input; the field's wrapper stands in
    // for one, so arrow keys, Enter and Escape reach the picker before the editor.
    const handleEditorViewReady = (view: EditorView) => {
        viewRef.current = view;
        const keyTarget = typeBrowserRef.current;
        Object.defineProperties(keyTarget, {
            selectionStart: { get: () => view.state.selection.main.head, configurable: true },
            value: { get: () => view.state.doc.toString(), configurable: true },
        });
        (exprRef as React.MutableRefObject<unknown>).current = { inputElement: keyTarget, focus: () => view.focus() };
    };

    const configuration = useMemo(() => new TypeModeEditorConfig(
        ({ onClick }) => <EditorRibbon onClick={isGuided
            ? () => openFormTypeEditor(true, form.getValues(field.key))
            // Focus first, so the picker's keys reach it, as they do when it opens from typing.
            : () => { viewRef.current?.focus(); onClick?.(); }} />,
        !isGuided
    ), [isGuided, field.key]);

    const showRibbon = !isContextTypeEditorSupported || typeInputMode === TypeInputMode.ADVANCED;

    return (
        <S.Container
            onMouseEnter={() => setIsTypeEditorHovered(true)}
            onMouseLeave={() => setIsTypeEditorHovered(false)}
        >
            <S.HeaderContainer>
                <S.Header style={{ width: '100%' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '8px', width: '100%' }}>
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                            <S.LabelContainer>
                                <S.Label>{field.label}</S.Label>
                                {!field.optional && <RequiredFormInput />}
                                <FieldTypeChip types={field.types} />
                            </S.LabelContainer>
                            {field.documentation && (
                                <S.EditorMdContainer>
                                    <ReactMarkdown>{field.documentation}</ReactMarkdown>
                                </S.EditorMdContainer>
                            )}
                        </div>
                        <div style={{ flexShrink: 0, display: 'flex', gap: '8px', alignItems: 'flex-end' }}>
                            {(focused || isTypeEditorHovered) && isContextTypeEditorSupported && openFormTypeEditor && (
                                <TypeModeSwitcher
                                    value={typeInputMode}
                                    onChange={handleModeChange}
                                />
                            )}
                            {showModeSwitcher && (
                                <ModeSwitcher
                                    fieldKey={field.key}
                                    value={modeSwitcherContext.inputMode}
                                    isRecordTypeField={modeSwitcherContext.isRecordTypeField}
                                    onChange={modeSwitcherContext.onModeChange}
                                    types={modeSwitcherContext.types}
                                />
                            )}
                        </div>
                    </div>
                </S.Header>
            </S.HeaderContainer>
            <Controller
                control={control}
                name={field.key}
                defaultValue={field.value}
                rules={{
                    required: buildRequiredRule({ isRequired: !field.optional, label: field.label }),
                    validate: buildValidate(field)
                }}
                render={({ field: { name, value, onChange }, fieldState: { error } }) => (
                    <FieldBorderScope>
                        <div
                            ref={typeBrowserRef}
                            // Only the field itself, not the type helper it hosts, counts as focusing it.
                            onFocus={(event) => event.target === viewRef.current?.contentDOM && handleFocus(value)}
                        >
                            <ChipExpressionEditorComponent
                                key={`${field.key}-${typeInputMode}`}
                                configuration={configuration}
                                hideFxButton={!showRibbon}
                                isExpandedVersion={false}
                                completions={[]}
                                value={value}
                                fileName={fileName}
                                targetLineRange={targetLineRange}
                                ariaLabel={field.label}
                                autoFocus={autoFocus}
                                getHelperPane={isGuided ? undefined : handleGetTypeHelper}
                                onEditorViewReady={handleEditorViewReady}
                                onChange={(updatedValue: string) => {
                                    if (updatedValue === value) {
                                        // A type just created under this name comes back unchanged; check it again.
                                        if (typeErrorMessage || typeWarningMessage) {
                                            validateType(updatedValue);
                                        }
                                        return;
                                    }

                                    setFormDiagnostics([]);
                                    onChange(updatedValue);
                                    // Before the first submit the form does not re-check a field on change, so an
                                    // error shown here (a type "is required") would outlive the type typed into it.
                                    if (error) {
                                        void form.trigger?.(field.key);
                                    }
                                    debouncedTypeEdit(updatedValue);
                                    validateType(updatedValue);
                                    field.onValueChange?.(updatedValue);

                                    const typeExists = referenceTypes.find((type) => type.label === updatedValue);
                                    handleNewTypeSelected && handleNewTypeSelected(typeExists ? typeExists : updatedValue)
                                }}
                                onBlur={handleBlur}
                            />
                        </div>
                        {(error?.message || typeErrorMessage) && (
                            <ErrorBanner errorMsg={error?.message?.toString() || typeErrorMessage} />
                        )}
                        {!error?.message && !typeErrorMessage && typeWarningMessage && (
                            <WarningBanner warningMsg={typeWarningMessage} />
                        )}
                        {(!error?.message && !typeErrorMessage && !typeWarningMessage) && formDiagnostics && formDiagnostics.length > 0 && (
                            <ErrorBanner errorMsg={formDiagnostics.map(d => d.message).join('\n')} />
                        )}
                    </FieldBorderScope>
                )}
            />
        </S.Container>
    );
}
