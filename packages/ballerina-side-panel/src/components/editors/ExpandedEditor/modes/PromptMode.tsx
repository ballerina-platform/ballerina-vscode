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

import { TextSelection } from "prosemirror-state";
import React, { useState, useRef } from "react";
import { EditorView as CodeMirrorView } from "@codemirror/view";
import { EditorView as ProseMirrorView } from "prosemirror-view";
import { EditorModeExpressionProps } from "./types";
import { ChipExpressionEditorComponent } from "../../MultiModeExpressionEditor/ChipExpressionEditor/components/ChipExpressionEditor";
import { RichTextTemplateEditor } from "../../MultiModeExpressionEditor/RichTextTemplateEditor/RichTextTemplateEditor";
import { RichTemplateMarkdownToolbar } from "../controls/RichTemplateMarkdownToolbar";
import { RawTemplateMarkdownToolbar } from "../controls/RawTemplateMarkdownToolbar";
import { ErrorBanner } from "@wso2/ui-toolkit";
import { RawTemplateEditorConfig, StringTemplateEditorConfig } from "../../MultiModeExpressionEditor/Configurations";
import { HELPER_PANE_ENABLED } from "../../MultiModeExpressionEditor/ChipExpressionEditor/ChipExpressionDefaultConfig";
import { getPrimaryInputType } from "@wso2/ballerina-core";
import { ConditionalEditorContainer } from "./styles";
import { FIELD_BORDER } from "../../MultiModeExpressionEditor/ChipExpressionEditor/constants";

const SIMPLE_PROMPT_FIELDS = ["query", "instructions", "role"];

// The source editor sits flush under the toolbar and keeps its border on focus, as the rich editor does.
const DOCKED_UNDER_TOOLBAR = {
    "--field-top-radius": "0",
    "--field-top-border-style": "none",
    "--field-focus-border": `var(--field-changed-border, ${FIELD_BORDER})`
} as React.CSSProperties;

export const PromptMode: React.FC<EditorModeExpressionProps> = ({
    value,
    onChange,
    field,
    completions = [],
    fileName,
    targetLineRange,
    sanitizedExpression,
    extractArgsFromFunction,
    getHelperPane,
    rawExpression,
    error,
    formDiagnostics,
    inputMode,
    onNormalizeValue,
    readOnly,
    errorAction
}) => {
    const isSimpleMode = SIMPLE_PROMPT_FIELDS.includes(field.key) && !getHelperPane;
    const hideHelperPaneToggle = isSimpleMode || !HELPER_PANE_ENABLED;

    const [isSourceView, setIsSourceView] = useState<boolean>(false);
    const [codeMirrorView, setCodeMirrorView] = useState<CodeMirrorView | null>(null);
    const [proseMirrorView, setProseMirrorView] = useState<ProseMirrorView | null>(null);
    const [helperPaneToggle, setHelperPaneToggle] = useState<{
        ref: React.RefObject<HTMLButtonElement>;
        isOpen: boolean;
        onClick: () => void;
    } | null>(null);
    const richToolbarRef = useRef<HTMLDivElement>(null);
    const rawToolbarRef = useRef<HTMLDivElement>(null);

    const handleChange = (updatedValue: string, updatedCursorPosition: number) => {
        onChange(updatedValue, updatedCursorPosition);
    };

    const handleHelperPaneStateChange = (state: {
        isOpen: boolean;
        ref: React.RefObject<HTMLButtonElement>;
        toggle: () => void;
    }) => {
        setHelperPaneToggle({
            ref: state.ref,
            isOpen: state.isOpen,
            onClick: state.toggle
        });
    };

    const handleToggleView = () => {
        setIsSourceView(!isSourceView);
    };

    if (readOnly) {
        return (
            <ConditionalEditorContainer>
                <RichTextTemplateEditor
                    value={value}
                    completions={[]}
                    fileName={fileName}
                    targetLineRange={targetLineRange}
                    configuration={getPrimaryInputType(field.types)?.ballerinaType === "string" ? new StringTemplateEditorConfig() : new RawTemplateEditorConfig()}
                    placeholder={field.placeholder}
                    readOnly={true}
                />
            </ConditionalEditorContainer>
        );
    }

    return (
        <>
            {/* Toolbar */}
            {isSourceView ? (
                <RawTemplateMarkdownToolbar
                    ref={rawToolbarRef}
                    editorView={codeMirrorView}
                    isSourceView={isSourceView}
                    onToggleView={handleToggleView}
                    hideHelperPaneToggle={hideHelperPaneToggle}
                    helperPaneToggle={helperPaneToggle || undefined}
                />
            ) : (
                <RichTemplateMarkdownToolbar
                    ref={richToolbarRef}
                    editorView={proseMirrorView}
                    isSourceView={isSourceView}
                    onToggleView={handleToggleView}
                    hideHelperPaneToggle={hideHelperPaneToggle}
                    helperPaneToggle={helperPaneToggle || undefined}
                />
            )}

            {/* Editor */}
            <ConditionalEditorContainer style={isSourceView ? DOCKED_UNDER_TOOLBAR : undefined}>
                {isSourceView ? (
                    <ChipExpressionEditorComponent
                        value={value}
                        onChange={handleChange}
                        onNormalizeValue={onNormalizeValue}
                        completions={isSimpleMode ? [] : completions}
                        sanitizedExpression={sanitizedExpression}
                        fileName={fileName}
                        targetLineRange={targetLineRange}
                        extractArgsFromFunction={isSimpleMode ? undefined : extractArgsFromFunction}
                        getHelperPane={isSimpleMode ? undefined : getHelperPane}
                        rawExpression={rawExpression}
                        isInExpandedMode={true}
                        isExpandedVersion={true}
                        showHelperPaneToggle={false}
                        onHelperPaneStateChange={handleHelperPaneStateChange}
                        onEditorViewReady={setCodeMirrorView}
                        autoFocus
                        toolbarRef={isSimpleMode ? undefined : rawToolbarRef}
                        enableListContinuation={true}
                        inputMode={inputMode}
                        configuration={getPrimaryInputType(field.types)?.ballerinaType === "string" ? new StringTemplateEditorConfig() : new RawTemplateEditorConfig()}
                        placeholder={field.placeholder}
                    />
                ) : (
                    <RichTextTemplateEditor
                        value={value}
                        onChange={handleChange}
                        completions={isSimpleMode ? [] : completions}
                        fileName={fileName}
                        targetLineRange={targetLineRange}
                        extractArgsFromFunction={isSimpleMode ? undefined : extractArgsFromFunction}
                        getHelperPane={isSimpleMode ? undefined : getHelperPane}
                        onEditorViewReady={(view) => {
                            setProseMirrorView(view);
                            view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
                            // Focus makes this editor the Data Browser's insert target.
                            view.focus();
                        }}
                        onHelperPaneStateChange={handleHelperPaneStateChange}
                        configuration={getPrimaryInputType(field.types)?.ballerinaType === "string" ? new StringTemplateEditorConfig() : new RawTemplateEditorConfig()}
                        placeholder={field.placeholder}
                    />
                )}
            </ConditionalEditorContainer>

            {/* Error Banner */}
            {error ?
                <ErrorBanner sx={{ maxHeight: "50px", overflowY: "auto" }} errorMsg={error.message.toString()} action={errorAction?.([error.message.toString()])} /> :
                formDiagnostics && formDiagnostics.length > 0 &&
                <ErrorBanner sx={{ maxHeight: "50px", overflowY: "auto" }} errorMsg={formDiagnostics.map(d => d.message).join(', ')} action={errorAction?.(formDiagnostics.map(d => d.message))} />
            }
        </>
    );
};
