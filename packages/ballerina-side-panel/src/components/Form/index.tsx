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

import React, { forwardRef, useCallback, useMemo, useEffect, useImperativeHandle, useState, useRef } from "react";
import isEqual from "lodash/isEqual";
import { FieldErrors, useForm } from "react-hook-form";
import {
    Banner,
    Button,
    Codicon,
    ErrorBanner,
    LinkButton,
    ThemeColors,
    SidePanelBody,
    CheckBox,
    Typography,
    CompletionItem,
    ProgressRing
} from "@wso2/ui-toolkit";
import styled from "@emotion/styled";
import { indentedFieldStyles } from "./styles";

import { ExpressionFormField, FieldDerivation, FieldFooterRenderer, FieldGroup, FormExpressionEditorProps, FormField, FormImports, FormValues, InjectedComponent } from "./types";
import { FieldFactory } from "../editors/FieldFactory";
import { InputMode } from "../editors/MultiModeExpressionEditor/ChipExpressionEditor/types";
import { assistProperty, getValueForDropdown, isDropdownField } from "../editors/utils";
import {
    Diagnostic,
    CodeData,
    LineRange,
    NodeKind,
    SubPanel,
    SubPanelView,
    FormDiagnostics,
    FlowNode,
    ExpressionProperty,
    RecordTypeField,
    VisualizableField,
    NodeProperties,
    VisualizerLocation,
    getPrimaryInputType,
    MACHINE_VIEW,
    EditorDisplayMode,
    Imports,
    getSecondaryInputType,
    DIRECTORY_MAP,
    ValidationResult,
    AvailableNode,
} from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { FormContext, Provider, FormFieldLoadingProvider, useFormContext, useFormFieldLoadingContext, useReportUnsavedChanges } from "../../context";
import {
    formatJSONLikeString,
    updateFormFieldWithImports,
    hasIncompleteRequiredFormFields,
    groupHasBlockingIssue,
    shouldRunExternalFormValidation,
    isPrioritizedField,
    isNodeTypeField,
    PARAMETER_KINDS,
    hasRequiredParameters,
    hasOptionalParameters,
    collectFieldKeys,
    resolveValidationFieldKey,
} from "./utils";
import { DiagnosticsStoreContext, useDiagnosticsStoreState } from "./DiagnosticsStore";
import { IdentifierRenameLog } from "../editors/identifierRenames";
import { createDiagnosticsRevisions } from "./diagnosticsRevisions";
import { carryOverDefaults } from "./carryOverDefaults";
import FormDescription from "./FormDescription";
import MarkdownDescription from "./MarkdownDescription";
import TypeHelperText from "./TypeHelperText";
import { CHIP_EXPRESSION_EDITOR_HEIGHT, FIELD_INPUT_GAP, FORM_FIELD_GAP } from "../editors/MultiModeExpressionEditor/ChipExpressionEditor/constants";
import { FieldsFormAssist } from "../editors/FieldAssist/FormAssist";
import { SectionChanges, useCopilotChanged } from "../editors/FieldAssist/AssistMark";
import { keysWithin } from "../editors/FieldAssist/formFields";
import { AssistFieldTree, AssistHostProvider, FormErrorReport, FormErrors, useAssistHost } from "../editors/FieldAssist/AssistHost";

// Sizes toolkit inputs like expression fields; every form container applies it.
export const FORM_INPUT_STYLES = `
    /* Toolkit inputs read this token; match the expression field height. */
    --input-height: ${CHIP_EXPRESSION_EDITOR_HEIGHT};
    /* Inline-block leaves a line gap under inputs, so side ribbons and buttons could not line up with them. */
    & vscode-text-field,
    & vscode-text-area,
    & vscode-text-area::part(control) {
        display: block;
    }
    /* An empty slotted label still takes room above the control. */
    & vscode-text-area:has(label:empty)::part(label) {
        display: none;
    }
    & vscode-text-area::part(control) {
        min-height: calc(var(--input-height) * 1px);
        padding-block: calc((var(--input-height) * 1px - 2px - 1lh) / 2);
    }
    /* Every input sits FIELD_INPUT_GAP under its label or description, as the expression fields do. */
    & vscode-text-field > div:not([slot]):last-of-type {
        margin-bottom: ${FIELD_INPUT_GAP};
    }
    /* The toolkit dropdown already keeps 4px under its label and 6px under its description. */
    & .dropdown-container > div + vscode-dropdown {
        margin-top: calc(${FIELD_INPUT_GAP} - 4px);
    }
    & .dropdown-container > div + div + vscode-dropdown {
        margin-top: calc(${FIELD_INPUT_GAP} - 6px);
    }
`;

namespace S {
    export const Container = styled(SidePanelBody) <{ nestedForm?: boolean; compact?: boolean; footerActionButton?: boolean }>`
        outline: none;
        ${FORM_INPUT_STYLES}
        display: flex;
        flex-direction: column;
        gap: ${({ compact }) => (compact ? "8px" : FORM_FIELD_GAP)};
        padding: ${({ nestedForm }) => (nestedForm ? "16px 4px" : "16px")};
        height: ${({ nestedForm, footerActionButton }) => {
            if (nestedForm) return "unset";
            if (footerActionButton) return "100%";
            return "calc(100vh - 50px)";
        }};
        max-height: ${({ footerActionButton }) => footerActionButton ? "100%" : "none"};
        min-height: ${({ footerActionButton }) => footerActionButton ? "0" : "auto"};
        overflow: ${({ nestedForm, footerActionButton }) => {
            if (nestedForm) return "visible";
            // Clips only vertically, so the scrolling content's bar can sit in the padding beside the form.
            if (footerActionButton) return "visible clip";
            return "auto";
        }};
        position: ${({ footerActionButton }) => footerActionButton ? "relative" : "static"};
        & > :last-child {
            margin-top: ${({ compact }) => (compact ? "12px" : "0")};
        }
    `;

    // Webview scrollbars overlay the content; this moves the bar into the padding beside the form, clear of the fields.
    export const ScrollableContent = styled.div<{}>`
        flex: 1;
        overflow-y: auto;
        overflow-x: hidden;
        margin-right: -14px;
        padding-right: 14px;
        display: flex;
        flex-direction: column;
        gap: ${FORM_FIELD_GAP};
    `;

    export const SectionTitle = styled.span`
        display: inline-flex;
        align-items: center;
        gap: 8px;
    `;

    export const Row = styled.div<{}>`
        display: flex;
        flex-direction: row;
        justify-content: space-between;
        align-items: center;
        width: 100%;
        /* A field's type shows only while the field has focus. */
        &:not(:focus-within) .field-type-chip {
            opacity: 0;
        }
    `;

    // A field rendered indented under the field above it, so the two read as grouped (e.g. a
    // fixed-value input that belongs to the checkbox above it).
    export const IndentedRow = styled(Row)`
        ${indentedFieldStyles}
    `;

    // The form's gap already puts 24px above a bordered section; its line then sits 16px above the first field.
    export const CategoryRow = styled.div<{ bottomBorder?: boolean; topBorder?: boolean }>`
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        align-items: flex-start;
        gap: ${FORM_FIELD_GAP};
        width: 100%;
        margin-top: ${({ topBorder }) => (topBorder ? "0" : "8px")};
        padding-bottom: ${({ bottomBorder }) => (bottomBorder ? "16px" : "0")};
        border-bottom: ${({ bottomBorder }) => (bottomBorder ? `1px solid ${ThemeColors.OUTLINE_VARIANT}` : "none")};
        padding-top: ${({ topBorder }) => (topBorder ? "16px" : "0")};
        border-top: ${({ topBorder }) => (topBorder ? `1px solid ${ThemeColors.OUTLINE_VARIANT}` : "none")};
    `;

    export const GroupCard = styled.div`
        width: 100%;
        border: 1px solid ${ThemeColors.OUTLINE_VARIANT};
        border-radius: 4px;
        background-color: ${ThemeColors.SURFACE_DIM};
        transition: background-color 120ms ease, border-color 120ms ease;

        &:hover {
            border-color: ${ThemeColors.PRIMARY};
        }
    `;

    export const GroupHeader = styled.button`
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        width: 100%;
        padding: 10px 12px;
        background: none;
        border: none;
        cursor: pointer;
        text-align: left;
        color: var(--vscode-editor-foreground);
        font-family: var(--vscode-font-family);

        &:focus-visible {
            outline: 1px solid ${ThemeColors.PRIMARY};
            outline-offset: -1px;
            border-radius: 4px;
        }
    `;

    export const GroupTitle = styled.span`
        font-family: var(--vscode-font-family);
        font-size: 13px;
        color: var(--vscode-editor-foreground);
    `;

    export const GroupIssueIcon = styled.span`
        display: flex;
        align-items: center;
        flex-shrink: 0;
        margin-left: auto;
        color: ${ThemeColors.ERROR};
    `;

    export const GroupChevron = styled.span<{ expanded?: boolean }>`
        display: flex;
        align-items: center;
        flex-shrink: 0;
        color: var(--vscode-descriptionForeground);
        transform: rotate(${({ expanded }) => (expanded ? "180deg" : "0deg")});
        transition: transform 150ms ease;
    `;

    export const GroupSection = styled.div`
        display: flex;
        flex-direction: column;
        gap: 16px;
        width: 100%;
    `;

    export const GroupDivider = styled.hr`
        width: 100%;
        margin: 0 0 8px;
        border: 0;
        border-top: 1px solid ${ThemeColors.OUTLINE_VARIANT};
    `;

    export const GroupBody = styled.div`
        display: flex;
        flex-direction: column;
        gap: ${FORM_FIELD_GAP};
        padding: 16px 14px;
        border-top: 1px solid ${ThemeColors.OUTLINE_VARIANT};
        margin-top: -1px;
    `;

    export const CheckboxRow = styled.div<{}>`
        display: flex;
        flex-direction: row;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        width: 100%;
    `;

    export const Footer = styled.div<{}>`
        display: flex;
        gap: 8px;
        flex-direction: row;
        justify-content: flex-end;
        align-items: center;
        margin-top: 8px;
        width: 100%;
    `;

    export const FooterActionButtonContainer = styled.div<{}>`
        position: sticky;
        bottom: 0;
        display: flex;
        justify-content: center;
        align-items: center;
        gap: 8px;
        z-index: 10;
        width: 100%;
        padding: 16px 0 0;
        border-top: 1px solid var(--vscode-panel-border);
    `;

    export const FooterActionButton = styled(Button)`
        width: 100% !important;
        min-width: 0 !important;
        display: flex !important;
        justify-content: center;
        align-items: center;
        height: 35px !important;
    `;

    export const TitleContainer = styled.div<{}>`
        display: flex;
        flex-direction: column;
        gap: 4px;
        width: 100%;
        margin-bottom: 8px;
    `;

    export const Title = styled.div<{}>`
        font-size: 14px;
        font-family: GilmerBold;
        text-wrap: nowrap;
        &:first {
            margin-top: 0;
        }
    `;

    export const BodyText = styled.div<{}>`
        font-size: 11px;
        opacity: 0.5;
    `;

    export const DrawerContainer = styled.div<{}>`
        width: 400px;
    `;

    export const ButtonContainer = styled.div<{}>`
        display: flex;
        flex-direction: row;
        flex-grow: 1;
        justify-content: flex-end;
    `;

    export const DataMapperRow = styled.div`
        display: flex;
        justify-content: center;
        width: 100%;
        margin: 10px 0;
    `;

    export type EditorContainerStyleProp = {
        color: string;
    };
    export const EditorContainer = styled.div<EditorContainerStyleProp>`
        display: flex;
        flex-direction: row;
        justify-content: space-between;
        align-items: center;
        width: 100%;
        padding: 8px;
        border-radius: 4px;
        /* border: 1px solid ${(props: EditorContainerStyleProp) => props.color}; */
        position: relative;
        z-index: 1;

        &::before {
            content: "";
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background-color: ${(props: EditorContainerStyleProp) => props.color};
            opacity: 0.1;
            z-index: -1;
            border-radius: inherit;
        }
    `;

    export const UseDataMapperButton = styled(Button)`
        & > vscode-button {
            width: 250px;
            height: 30px;
            color: var(--vscode-button-secondaryForeground);
            border: 1px solid var(--vscode-welcomePage-tileBorder);
        }
        align-self: center;
    `;

    export const InfoLabel = styled.div`
        font-size: var(--vscode-font-size);
        color: ${ThemeColors.ON_SURFACE_VARIANT};
    `;

    export const ActionButtonContainer = styled.div`
        display: flex;
        justify-content: flex-start;
    `;

    export const MarkdownWrapper = styled.div`
        position: relative;
        width: 100%;
        margin-bottom: -12px;
    `;

    export const FormDiagnosticsContainer = styled.div`
        display: flex;
        flex-direction: column;
        gap: 8px;
        width: 100%;
    `;

    export const FormDiagnosticsActionContainer = styled.div`
        display: flex;
        justify-content: flex-end;
        align-items: center;
        width: fit-content;
        align-self: flex-end;
    `;

    export const MarkdownContainer = styled.div<{ isExpanded: boolean }>`
        width: 100%;
        ${({ isExpanded }) =>
            !isExpanded &&
            `
            max-height: 200px;
            mask-image: linear-gradient(to bottom, black 160px, transparent 200px);
        `}
        transition: max-height 0.3s ease-in-out;
    `;

    export const ConcertContainer = styled.div`
        display: flex;
        align-items: center;
        gap: 4px;
        width: 100%;
        border-radius: 4px;
    `;

    export const ConcertMessage = styled.div`
        font-size: 13px;
        color: ${ThemeColors.ON_SURFACE_VARIANT};
    `;
}
export interface FormProps {
    infoLabel?: string;
    hideInfoBanner?: boolean;
    formFields: FormField[];
    submitText?: string;
    cancelText?: string;
    actionButton?: React.ReactNode; // Action button to display at the top
    targetLineRange?: LineRange; // TODO: make them required after connector wizard is fixed
    fileName?: string; // TODO: make them required after connector wizard is fixed
    projectPath?: string;
    selectedNode?: NodeKind;
    onSubmit?: (data: FormValues, dirtyFields?: any) => void;
    onBlur?: (data: FormValues, dirtyFields?: any) => void;
    onFormValidation?: (data: FormValues, dirtyFields?: any) => Promise<boolean>;
    isSaving?: boolean;
    openRecordEditor?: (isOpen: boolean, fields: FormValues, editingField?: FormField, newType?: string | NodeProperties) => void;
    openView?: (location: VisualizerLocation) => void;
    openSubPanel?: (subPanel: SubPanel) => void;
    subPanelView?: SubPanelView;
    onCancelForm?: () => void;
    oneTimeForm?: boolean;
    expressionEditor?: FormExpressionEditorProps;
    updatedExpressionField?: ExpressionFormField;
    resetUpdatedExpressionField?: () => void;
    mergeFormDataWithFlowNode?: (data: FormValues, targetLineRange: LineRange) => FlowNode;
    handleVisualizableFields?: (filePath: string, typeName?: string) => void;
    visualizableField?: VisualizableField;
    recordTypeFields?: RecordTypeField[];
    nestedForm?: boolean;
    isInferredReturnType?: boolean;
    disableSaveButton?: boolean;
    /** Why the host disabled Save, when the user can't otherwise tell; shown above the fields. */
    saveBlockedReason?: string;
    compact?: boolean;
    concertRequired?: boolean;
    concertMessage?: string;
    formImports?: FormImports;
    popupManager?: {
        addPopup: (modal: React.ReactNode, id: string, title: string, height?: number, width?: number) => void;
        removeLastPopup: () => void;
        closePopup: (id: string) => void;
    }
    formDiagnostics?: { message: string; severity: "ERROR" | "WARNING" | "INFO" }[];
    formDiagnosticsAction?: React.ReactNode;
    // Rule failures returned by the language server's save-time gate. Each is rendered on the field
    // its `propertyPath` resolves to; anything unresolvable falls back to the form-level banner.
    serverValidationErrors?: ValidationResult[];
    preserveOrder?: boolean;
    groups?: FieldGroup[];
    opensPrefilled?: boolean;
    handleSelectedTypeChange?: (type: string | CompletionItem) => void;
    scopeFieldAddon?: React.ReactNode;
    onChange?: (fieldKey: string, value: any, allValues: FormValues, isFieldDirty?: boolean) => void;
    injectedComponents?: InjectedComponent[];
    hideSaveButton?: boolean; // Option to hide the save button
    footerActionButton?: boolean; // Render save button as footer action button
    footerCancelButton?: boolean; // Pair the footer action button with a secondary onCancelForm button
    onValidityChange?: (isValid: boolean) => void; // Callback for form validity status
    // Optional extra primary action rendered next to the save button (e.g. a "Next" that submits the
    // form but continues to a following step). Validated through the same path as save.
    secondarySubmitButton?: { text: string; onClick: (data: FormValues, dirtyFields?: any) => void };
    changeOptionalFieldTitle?: string; // Option to change the title of optional fields
    openFormTypeEditor?: (open: boolean, newType?: string, editingField?: FormField) => void;
    derivedFields?: FieldDerivation[]; // Configuration for auto-deriving field values from other fields
    bottomFields?: string[];
    updateImports?: (key: string, imports: Imports) => void;
    defaultExpandAdvanced?: boolean;
    onRequestCreateConnection?: (params: {
        selectedConnector: AvailableNode;
        onSaved: (variableName: string) => void;
    }) => void;
    onCreateNode?: (kind: string, onCreated: (variableName: string) => void, nodeCodeData?: CodeData) => void;
    /** Draws under each field's editor what the host adds for that field, such as a connection's configurable line. */
    renderFieldFooter?: FieldFooterRenderer;
    // The host's log of in-place renames, when the host must move ranges of its own (its node's)
    // by the renames made in this form. Without it, a nested form shares its parent form's log.
    renameLog?: IdentifierRenameLog;
}

// A host may hand a field its diagnostics as a list or wrapped as `{ diagnostics: [...] }`.
const toDiagnosticList = (fieldDiagnostics: FormField["diagnostics"]): FormDiagnostics["diagnostics"] => {
    const raw = fieldDiagnostics as any;
    return Array.isArray(raw) ? raw : (raw?.diagnostics ?? []);
};

// A refresh while editing must not make an edited value its own default, or the form stops counting as dirty.
const keepOpenedDefaults = (defaults: FormValues, opened: FormValues | undefined, dirtyFields: Record<string, unknown>) => {
    const base = opened ?? {};
    Object.keys(dirtyFields)
        .filter((key) => key in base)
        .forEach((key) => { defaults[key] = base[key]; });
};

const shownDiagnostics = (diagnostics: Diagnostic[]) =>
    diagnostics.filter((d) => d.code !== "BCE2066" || d.message !== "incompatible types: expected 'any', found 'error'");

/** What a parent can do to a mounted form through its ref. */
export interface FormHandle {
    /** Sets a field the way an edit would, so watchers and derived fields follow it. */
    setFieldValue: (key: string, value: unknown) => void;
    /** Checks fields again against their current rules, so an error from rules that have since changed is cleared. */
    revalidate: (keys: string[]) => void;
}

const FormBody = forwardRef<FormHandle, FormProps>((props: FormProps, ref) => {
    const {
        infoLabel,
        hideInfoBanner = false,
        formFields,
        selectedNode,
        submitText,
        cancelText,
        actionButton,
        onSubmit,
        onBlur,
        onFormValidation,
        isSaving,
        onCancelForm,
        oneTimeForm,
        openRecordEditor,
        openSubPanel,
        subPanelView,
        expressionEditor,
        targetLineRange,
        fileName,
        handleVisualizableFields,
        visualizableField,
        recordTypeFields,
        nestedForm,
        popupManager,
        formDiagnostics,
        formDiagnosticsAction,
        saveBlockedReason,
        serverValidationErrors,
        compact = false,
        isInferredReturnType,
        concertRequired = true,
        concertMessage,
        formImports,
        preserveOrder = false,
        groups,
        opensPrefilled = false,
        bottomFields = [],
        handleSelectedTypeChange,
        scopeFieldAddon,
        injectedComponents,
        hideSaveButton = false,
        footerActionButton = false,
        footerCancelButton = false,
        onValidityChange,
        secondarySubmitButton,
        changeOptionalFieldTitle = undefined,
        openFormTypeEditor,
        derivedFields = [],
        updateImports,
        onRequestCreateConnection,
        onCreateNode,
        renderFieldFooter,
    } = props;

    const { rpcClient } = useRpcContext();

    const {
        control,
        getValues,
        register,
        unregister,
        handleSubmit,
        reset,
        watch,
        setValue,
        setError,
        clearErrors,
        trigger,
        getFieldState,
        resetField,
        formState: { isValidating, isValid: formStateIsValid, errors, dirtyFields, isDirty },
    } = useForm<FormValues>();
    // The defaults the last reset applied: the values an edited field is compared against to tell it is dirty
    const appliedDefaultValuesRef = useRef<FormValues>({});

    useImperativeHandle(ref, () => ({
        setFieldValue: (key: string, value: unknown) => setValue(key, value, { shouldDirty: true }),
        revalidate: (keys: string[]) => { void trigger(keys); },
    }), [setValue, trigger]);

    // Owned here (not just rendered via DiagnosticsStoreProvider below) so the Save button can read
    // hasBlockingErrors()/isAnyValidating() directly: Form renders the provider as its own
    // descendant, so Form itself is never inside it and could not otherwise reach the context value.
    const diagnosticsStore = useDiagnosticsStoreState();

    // The defaults of the last refresh; cleared on save so the next refresh starts clean.
    const openedValuesRef = useRef<FormValues>();

    // The in-place renames applied while this form is open, so a rename lands where its identifier
    // is now rather than where it was read. A nested form (a parameter's editor) shares its
    // parent's log: renaming the function moves the parameters, and renaming one moves the next.
    const parentRenameLog = useFormContext()?.renameLog;
    const ownRenameLog = useRef<IdentifierRenameLog>();
    if (!props.renameLog && !parentRenameLog && !ownRenameLog.current) {
        ownRenameLog.current = new IdentifierRenameLog();
    }
    // A host's own log comes first: the host saves with ranges this form's renames move.
    const renameLog = props.renameLog ?? parentRenameLog ?? ownRenameLog.current;
    renameLog.trackFields(formFields);

    // Per field, not `isDirty`: that compares the whole form, so a value an editor normalized on load counts too.
    const hasEdits = Object.keys(dirtyFields).length > 0;
    useEffect(() => {
        if (!fileName || !rpcClient) {
            return;
        }
        rpcClient.getBIDiagramRpcClient().formDirtyDidChange({ filePath: fileName, isDirty: hasEdits });
    }, [hasEdits, fileName, rpcClient]);
    useReportUnsavedChanges(hasEdits);

    // Failures the language server's save-time gate produced. They arrive after submit, so they are
    // pushed onto their fields here rather than through the per-keystroke validate rules.
    const [unmappedValidationErrors, setUnmappedValidationErrors] = useState<ValidationResult[]>([]);
    // `formFields` is read inside the effect but deliberately kept out of its dependencies: several
    // callers pass a freshly-built array (e.g. `formFields={[formField]}` in FormArrayEditor), whose
    // identity changes every render. Depending on it here would re-run the effect on every render,
    // and the state writes below would re-render again — a loop that never converges. A ref gives
    // the effect the current fields without making them a trigger.
    const formFieldsRef = useRef(formFields);
    formFieldsRef.current = formFields;
    useEffect(() => {
        if (!serverValidationErrors?.length) {
            // Keep the existing (already empty) array rather than allocating a new one, so this is
            // a genuine no-op instead of a re-render.
            setUnmappedValidationErrors((previous) => (previous.length === 0 ? previous : []));
            return;
        }
        const fieldKeys = collectFieldKeys(formFieldsRef.current);
        const unmapped: ValidationResult[] = [];
        serverValidationErrors.forEach((validationError) => {
            const key = resolveValidationFieldKey(validationError.propertyPath, fieldKeys);
            if (key) {
                setError(key, { type: "server_validation", message: validationError.message });
            } else {
                unmapped.push(validationError);
            }
        });
        setUnmappedValidationErrors((previous) =>
            previous.length === 0 && unmapped.length === 0 ? previous : unmapped);
    }, [serverValidationErrors, setError]);

    // A form rebuilt after a Copilot change or revert in an advanced field keeps that section open.
    const advancedFields = formFields.filter((field) => field.advanced);
    const advancedKeys = [...keysWithin(advancedFields), ...(injectedComponents ?? []).filter((part) => part.advanced).flatMap((part) => part.assistKeys ?? [])];
    const copilotChanged = useCopilotChanged(advancedKeys);
    const [showAdvancedOptions, setShowAdvancedOptions] = useState(props.defaultExpandAdvanced ?? copilotChanged);
    const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
    const toggleGroup = (groupId: string) =>
        setExpandedGroups((prev) => {
            const group = (props.groups ?? []).find((candidate) => candidate.id === groupId);
            const current = prev[groupId] ?? !(group?.defaultCollapsed ?? true);
            return { ...prev, [groupId]: !current };
        });
    const [activeFormField, setActiveFormField] = useState<string | undefined>(undefined);
    const [diagnosticsInfo, setDiagnosticsInfo] = useState<FormDiagnostics[] | undefined>(undefined);
    // Diagnostics a field arrived with (e.g. a saved node reopened) describe the value it arrived with, so
    // a drop takes them along, and so does a fresh result for the field, which describes its value now.
    // Held by identity rather than cleared on the field: a host that rebuilds the field brings a new
    // array, which describes the field as it is then and counts again.
    const [droppedFieldDiagnostics, setDroppedFieldDiagnostics] = useState<Record<string, FormField["diagnostics"]>>({});
    // For the formFields effect, which must not re-run (and reset the form) on a drop.
    const droppedFieldDiagnosticsRef = useRef(droppedFieldDiagnostics);
    droppedFieldDiagnosticsRef.current = droppedFieldDiagnostics;
    const [isMarkdownExpanded, setIsMarkdownExpanded] = useState(false);
    const [isIdentifierEditing, setIsIdentifierEditing] = useState(false);
    const [manuallyEditedFields, setManuallyEditedFields] = useState<Set<string>>(new Set());
    const [isSubComponentEnabled, setIsSubComponentEnabled] = useState(false);
    const [optionalFieldsTitle, setOptionalFieldsTitle] = useState("Advanced Configurations");

    const markdownRef = useRef<HTMLDivElement>(null);

    const [isUserConcert, setIsUserConcert] = useState(false);
    const [savingButton, setSavingButton] = useState<string | null>(null);
    const [isValidatingForm, setIsValidatingForm] = useState(false);

    // Read parent form's loading context (present when this is a nested form)
    const parentLoadingContext = useFormFieldLoadingContext();
    const nestedFormIdRef = useRef(`nested-form-${Math.random().toString(36).slice(2)}`);

    const [loadingFields, setLoadingFields] = useState<Set<string>>(new Set());
    const registerLoading = useCallback((fieldId: string) => {
        setLoadingFields(prev => {
            const next = new Set(prev);
            next.add(fieldId);
            return next;
        });
    }, []);
    const unregisterLoading = useCallback((fieldId: string) => {
        setLoadingFields(prev => {
            if (!prev.has(fieldId)) return prev;
            const next = new Set(prev);
            next.delete(fieldId);
            return next;
        });
    }, []);
    const [initialLoadSettled, setInitialLoadSettled] = useState(false);
    const expectsInitialLoadRef = useRef<boolean | null>(null);
    if (expectsInitialLoadRef.current === null) {
        expectsInitialLoadRef.current = (props.formFields ?? []).some(
            (field) => !field.hidden && typeof field.value === "string" && field.value !== ""
        );
    }
    const sawInitialLoadingRef = useRef(false);
    useEffect(() => {
        if (loadingFields.size > 0) {
            sawInitialLoadingRef.current = true;
        }
        if (initialLoadSettled || loadingFields.size > 0) {
            return;
        }
        if (sawInitialLoadingRef.current) {
            setInitialLoadSettled(true);
            return;
        }
        const timer = setTimeout(() => setInitialLoadSettled(true), 0);
        return () => clearTimeout(timer);
    }, [loadingFields.size, initialLoadSettled]);

    const isFormLoading = !initialLoadSettled && (loadingFields.size > 0 || expectsInitialLoadRef.current);

    // Bubble loading state up to the parent form when this is a nested form
    useEffect(() => {
        if (!nestedForm) return;
        const id = nestedFormIdRef.current;
        if (isFormLoading) {
            parentLoadingContext.registerLoading(id);
        } else {
            parentLoadingContext.unregisterLoading(id);
        }
        return () => {
            parentLoadingContext.unregisterLoading(id);
        };
    }, [isFormLoading, nestedForm]);


    useEffect(() => {
        // Check if the form is a onetime usage or not. This is checked due to reset issue with nested forms in param manager
        if (!oneTimeForm) {
            // Reset form with new values when formFields change
            const defaultValues: FormValues = {};
            const diagnosticsMap: FormDiagnostics[] = [];
            const supersededKeys = new Set<string>();
            const formValues = getValues();
            console.log("Existing form values: ", formValues);

            // First, preserve ALL existing form values; an edited field keeps the default it was edited from
            Object.assign(defaultValues, carryOverDefaults(formValues, dirtyFields, appliedDefaultValuesRef.current));

            formFields.forEach((field) => {
                // Only set field defaults if no existing value is present
                if (defaultValues[field.key] === undefined) {
                    if (field.hidden) {
                        defaultValues[field.key] = field.value;
                    } else if (isDropdownField(field)) {
                        defaultValues[field.key] = getValueForDropdown(field) ?? "";
                    } else if (field.type === "FLAG") {
                        defaultValues[field.key] = field.value;
                    } else if (typeof field.value === "string") {
                        defaultValues[field.key] = formatJSONLikeString(field.value) ?? "";
                    } else {
                        defaultValues[field.key] = field.value;
                    }
                    if (field.key === "variable") {
                        defaultValues[field.key] = formValues[field.key] ?? defaultValues[field.key] ?? "";
                    }
                    if (field.key === "parameters" && field.value?.length && field.value.length === 0) {
                        defaultValues[field.key] = formValues[field.key] ?? [];
                    }

                    // Handle choice fields and their properties
                    if (field?.choices && field.choices.length > 0) {
                        // Get the selected choice index (default to 0 if not set)
                        const selectedChoiceIndex = formValues[field.key] !== undefined ? Number(formValues[field.key]) : 0;

                        const selectedChoice = field.choices[selectedChoiceIndex];

                        if (selectedChoice && selectedChoice?.properties) {
                            Object.entries(selectedChoice.properties).forEach(([propKey, propValue]) => {
                                // Preserve existing form values if they exist, otherwise use propValue.value
                                if (formValues[propKey] !== undefined && formValues[propKey] !== "") {
                                    defaultValues[propKey] = formValues[propKey];
                                } else if (propValue?.value !== undefined && defaultValues[propKey] === undefined) {
                                    defaultValues[propKey] = propValue.value;
                                }

                                diagnosticsMap.push({ key: propKey, diagnostics: [] });
                            });
                        }
                    }

                    // A refresh that hands back the same field keeps its dropped diagnostics dropped, and
                    // keeps whatever result replaced them.
                    const isDropped = droppedFieldDiagnosticsRef.current[field.key] === field.diagnostics;
                    if (isDropped) {
                        supersededKeys.add(field.key);
                    }
                    diagnosticsMap.push({ key: field.key, diagnostics: isDropped ? [] : toDiagnosticList(field.diagnostics) });
                }

                const primaryInputType = getPrimaryInputType(field.types)?.fieldType;
                if (primaryInputType === "TYPE" || primaryInputType === "ACTION_TYPE") {
                    const existingType = formValues[field.key];
                    const newType = field.value;
                    const isValueChanged = existingType !== newType;
                    const isFieldDirty = dirtyFields?.[field.key];
                    if (isValueChanged) {
                        const newValue = isFieldDirty ? existingType : newType;
                        setValue(field.key, newValue, { shouldValidate: true, shouldDirty: false });
                        defaultValues[field.key] = newValue;
                        getVisualiableFields();
                    } else if (newType === undefined) {
                        defaultValues[field.key] = "";
                    } else {
                        defaultValues[field.key] = newType;
                    }
                }

                // Handle the case where the name is updated dynamically (e.g., from a sibling field's onValueChange like headerName)
                // Sync from field.value when it differs from form - but preserve user edits (when field was manually touched)
                if (field.key === "name" && field.value !== undefined && field.value !== null) {
                    const existingName = formValues[field.key];
                    const newName = typeof field.value === "string" ? (formatJSONLikeString(field.value) ?? field.value) : String(field.value);
                    // Only sync from field when: form is stale (external update) or user hasn't edited the name field
                    if (existingName !== newName && !dirtyFields?.[field.key]) {
                        setValue(field.key, newName, { shouldDirty: false });
                        defaultValues[field.key] = newName;
                    }
                }
            });
            setDiagnosticsInfo((previous) =>
                diagnosticsMap.map((item) =>
                    supersededKeys.has(item.key) ? previous?.find((p) => p.key === item.key) ?? item : item
                )
            );
            const opened = openedValuesRef.current;
            keepOpenedDefaults(defaultValues, opened, dirtyFields);
            openedValuesRef.current = defaultValues;
            reset(defaultValues, { keepDirtyValues: true, keepDirty: opened !== undefined });
            appliedDefaultValuesRef.current = defaultValues;

            if (changeOptionalFieldTitle) {
                setOptionalFieldsTitle("Advanced Configurations");
            }
        }
    }, [formFields, reset]);

    const handleOnSave = (data: FormValues) => {
        console.log(">>> saved form fields", { data });
        openedValuesRef.current = undefined;
        onSubmit && onSubmit(data, dirtyFields);
    };

    const canRunExternalFormValidation = (values: FormValues) => shouldRunExternalFormValidation({
        formStateIsValid,
        errors,
        hasIncompleteRequiredFields: hasIncompleteRequiredFormFields(formFields, values),
    });

    const runExternalFormValidation = async (data: FormValues): Promise<boolean> => {
        if (!onFormValidation) {
            return true;
        }

        setIsValidatingForm(true);

        try {
            const validationResult = await onFormValidation(data, dirtyFields);
            return validationResult;
        } finally {
            setIsValidatingForm(false);
        }
    }

    const handleFormValidation = async (formData?: FormValues, forceValidation?: boolean): Promise<boolean> => {
        const data = formData ?? getValues();
        if (!onFormValidation || (!forceValidation && !canRunExternalFormValidation(data))) {
            return true;
        }

        return runExternalFormValidation(data);
    }

    const handleOnBlur = async () => {
        const values = getValues();
        if (onFormValidation && !canRunExternalFormValidation(values)) {
            return;
        }
        onBlur?.(values, dirtyFields);
    };

    const handleOpenRecordEditor = (open: boolean, typeField?: FormField, newType?: string | NodeProperties) => {
        openRecordEditor?.(open, getValues(), typeField, newType);
    };

    const handleOnShowAdvancedOptions = () => {
        setShowAdvancedOptions(true);
    };

    const handleOnHideAdvancedOptions = () => {
        setShowAdvancedOptions(false);
    };

    const handleOnFieldFocus = (key: string) => {
        const isActiveSubPanel = subPanelView !== SubPanelView.UNDEFINED;

        if (isActiveSubPanel && activeFormField !== key) {
            openSubPanel && openSubPanel({ view: SubPanelView.UNDEFINED });
        }
        setActiveFormField(key);
    };

    const diagnosticsRevisionsRef = useRef(createDiagnosticsRevisions());

    const handleSetDiagnosticsInfo = useCallback((diagnostics: FormDiagnostics) => {
        setDiagnosticsInfo(prev => {
            const otherDiagnostics = prev?.filter((item) => item.key !== diagnostics.key) || [];
            return [...otherDiagnostics, diagnostics];
        });
    }, []);

    // Bumped per field on every diagnostics request and on every drop. A result is applied only if
    // nothing bumped it since it was requested, so neither a slower answer about an earlier value
    // nor a fetch requested before a drop (still debounced in the host, or in flight) can land.
    const bumpDiagnosticsRequest = (key: string) => diagnosticsRevisionsRef.current.next(key);

    const expressionEditorRef = useRef(expressionEditor);
    expressionEditorRef.current = expressionEditor;

    const dropArrivedDiagnostics = (key: string, arrivedWith?: FormField["diagnostics"]) => {
        if (arrivedWith?.length) {
            setDroppedFieldDiagnostics((previous) =>
                previous[key] === arrivedWith ? previous : { ...previous, [key]: arrivedWith }
            );
        }
    };

    const handleClearFieldDiagnostics = useCallback((key: string, arrivedWith?: FormField["diagnostics"]) => {
        bumpDiagnosticsRequest(key);
        dropArrivedDiagnostics(key, arrivedWith);
        handleSetDiagnosticsInfo({ key, diagnostics: [] });
        expressionEditorRef.current?.onFieldDiagnosticsCleared?.(key);
    }, [handleSetDiagnosticsInfo]);

    const handleOpenSubPanel = (subPanel: SubPanel) => {
        let updatedSubPanel = subPanel;
        openSubPanel(updatedSubPanel);
    };

    const handleNewTypeSelected = (type: string | CompletionItem) => {
        handleSelectedTypeChange && handleSelectedTypeChange(type);
    }

    const getVisualiableFields = () => {
        const typeName = watch("type");
        typeName && handleVisualizableFields && handleVisualizableFields(fileName, typeName);
    };

    const handleGetExpressionDiagnostics = async (
        showDiagnostics: boolean,
        expression: string,
        key: string,
        property: ExpressionProperty
    ) => {
        // HACK: For variable nodes, update the type value in the node
        const isVariableNode = selectedNode === "VARIABLE";
        const request = bumpDiagnosticsRequest(key);
        const setDiagnosticsUnlessDropped = (diagnostics: FormDiagnostics): boolean => {
            if (!diagnosticsRevisionsRef.current.isCurrent(key, request)) {
                return false;
            }
            const arrivedWith = formFieldsRef.current.find((field) => field.key === key)?.diagnostics;
            if (diagnostics.checkFailed) {
                // No verdict: the diagnostics the field arrived with still block Save, so keep them shown.
                const isCounted = arrivedWith?.length && droppedFieldDiagnosticsRef.current[key] !== arrivedWith;
                handleSetDiagnosticsInfo({ key, diagnostics: isCounted ? toDiagnosticList(arrivedWith) : [] });
                return true;
            }
            handleSetDiagnosticsInfo(diagnostics);
            // A check that ran describes the value as it is now, so the diagnostics the field arrived with
            // no longer count; otherwise fixing a value kept across a mode switch would leave them blocking
            // Save with no error shown. A `showDiagnostics=false` answer is not a check and changes nothing.
            if (showDiagnostics) {
                dropArrivedDiagnostics(key, arrivedWith);
            }
            return true;
        };
        await expressionEditor?.getExpressionFormDiagnostics?.(
            showDiagnostics,
            expression,
            key,
            property,
            setDiagnosticsUnlessDropped,
            isVariableNode,
            watch("type")
        );
    };

    // Recursively collect advanced fields from selected choices (including nested choices)
    const advancedChoiceFields = useMemo(() => {
        const fields: FormField[] = [];
        const formValues = getValues();

        // Recursive function to traverse nested choices
        const collectAdvancedFields = (properties: any) => {
            if (!properties) return;

            Object.entries(properties).forEach(([propKey, propValue]: [string, any]) => {
                // If this property is a choice field, recurse into selected choice
                if (propValue?.choices && propValue.choices.length > 0) {
                    const selectedChoiceIndex = formValues[propKey] !== undefined ? Number(formValues[propKey]) : 0;
                    const selectedChoice = propValue.choices[selectedChoiceIndex];

                    if (selectedChoice && selectedChoice?.properties && !selectedChoice.advanced && !propValue.advanced) {
                        // Recursively collect from nested choice properties
                        collectAdvancedFields(selectedChoice.properties);
                    }
                }
                // Skip GROUP_SECTION properties - they handle their own advanced fields internally
                else if (propValue?.properties && !propValue.advanced && getPrimaryInputType(propValue?.types)?.fieldType === "GROUP_SECTION") {
                    // Do not traverse into GROUP_SECTION; its ChoiceForm renders advanced fields within the group
                }
                // If this property is advanced, add it to the list
                else if (propValue.advanced && propValue.enabled && !propValue.hidden && !propValue.choices) {
                    const choiceFormField: FormField = {
                        key: propKey,
                        label: propValue?.metadata?.label || propKey.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, str => str.toUpperCase()),
                        type: getPrimaryInputType(propValue.types)?.fieldType,
                        documentation: propValue?.metadata?.description || "",
                        types: propValue.types,
                        editable: propValue.editable,
                        enabled: propValue?.enabled ?? true,
                        optional: propValue.optional,
                        value: propValue.value,
                        advanced: propValue.advanced,
                        diagnostics: [],
                        items: propValue.items,
                        choices: propValue.choices,
                        placeholder: propValue.placeholder,
                    };
                    fields.push(choiceFormField);
                }
            });
        };

        // Start collection from top-level form fields
        formFields.forEach((field) => {
            if (field?.choices && field.choices.length > 0) {
                const selectedChoiceIndex = formValues[field.key] !== undefined ? Number(formValues[field.key]) : 0;
                const selectedChoice = field.choices[selectedChoiceIndex];

                if (selectedChoice && selectedChoice?.properties && !field.advanced) {
                    collectAdvancedFields(selectedChoice.properties);
                }
            }
        });

        return fields;
    }, [formFields, watch()]);

    // Initialize form values for advanced choice fields
    useEffect(() => {
        advancedChoiceFields.forEach(field => {
            const currentValue = getValues(field.key);
            // Only set the value if it's currently undefined and the field has a value
            if (currentValue === undefined && field.value !== undefined) {
                setValue(field.key, field.value);
            }
        });
    }, [advancedChoiceFields, getValues, setValue]);

    // Drop react-hook-form state for fields that were removed from formFields. A dynamic form can
    // remove a field (e.g. a required parameter's inline value field disappears when its checkbox is
    // re-checked); react-hook-form otherwise keeps that field's last value and any validation error,
    // which leaves the form invalid (Save/Next disabled) even though the field is gone. Unregister the
    // removed keys and revalidate so validity reflects only the fields currently on screen.
    // Only fields that already show an error are re-checked: validating the whole form here marks every
    // field not yet filled in as required, and before the first submit typing does not clear that error
    // (the Generate form's Expected Type stayed "required" with a type in it, wso2/product-integrator#2810).
    const prevFieldKeysRef = useRef<string[]>([]);
    useEffect(() => {
        const currentKeys = new Set(formFields.map((field) => field.key));
        const removedKeys = prevFieldKeysRef.current.filter((key) => !currentKeys.has(key));
        if (removedKeys.length > 0) {
            unregister(removedKeys);
            // By field state, not the top-level error keys: a dotted key such as `config.type` keeps
            // its error nested under `config`.
            const erroredKeys = Array.from(currentKeys).filter((key) => getFieldState(key as keyof FormValues & string).error);
            if (erroredKeys.length > 0) {
                trigger(erroredKeys);
            }
        }
        prevFieldKeysRef.current = Array.from(currentKeys);
    }, [formFields, unregister, trigger, getFieldState]);

    // has advance fields
    const groupIds = useMemo(() => new Set((groups ?? []).map((group) => group.id)), [groups]);
    const isGroupedField = (field: FormField) => Boolean(field.group && groupIds.has(field.group));
    const hasAdvanceFields =
        formFields.some((field) => field.advanced && field.enabled && !field.hidden && !isGroupedField(field))
        || advancedChoiceFields.length > 0
        || injectedComponents?.some((component) => component.advanced) === true;
    const variableField = formFields.find((field) => field.key === "variable" && !isGroupedField(field));
    // Exclude PARAM_FOR_TYPE_INFER fields (e.g. the activity/human-task "Databinding Type"): those are
    // rendered via targetTypeField below, so matching them here too would render the same field twice.
    const typeField = formFields.find((field) => !field.advanced && !field.hidden && !isGroupedField(field) && field.codedata?.kind !== "PARAM_FOR_TYPE_INFER" && isNodeTypeField(field));
    const expressionField = formFields.find((field) => {
        const expressionMode = getSecondaryInputType(field.types)?.fieldType;
        return expressionMode === "EXPRESSION" || expressionMode === "ACTION_OR_EXPRESSION";
    });
    const targetTypeField = formFields.find((field) => field.codedata?.kind === "PARAM_FOR_TYPE_INFER" && !isGroupedField(field));
    const bottomFieldList = bottomFields.length > 0
        ? formFields.filter((field) => bottomFields.includes(field.key) && !field.hidden && !isGroupedField(field))
        : [];
    const hasParameters = hasRequiredParameters(formFields, selectedNode) || hasOptionalParameters(formFields);
    // A Return has one field; its description and parameter banner only repeat it.
    const isReturnNode = selectedNode === "RETURN";

    const canOpenInDataMapper = (selectedNode === "VARIABLE" &&
        expressionField &&
        visualizableField?.isDataMapped) ||
        selectedNode === "DATA_MAPPER_CREATION";

    const canOpenInFunctionEditor = selectedNode === "FUNCTION_CREATION";

    // A nested form (an array element, a map entry) is given no location of its own, so its editors
    // take the parent's: without a file the language server returns no tokens and no chips render.
    // Only the context inherits it; the props stay unset so the nested form never reports dirtiness.
    const parentContext = useFormContext();
    const assistHost = useAssistHost();
    const partOfParentForm = isPartOfParentForm(parentContext, assistHost);
    const editorTargetLineRange = targetLineRange ?? (nestedForm ? parentContext?.targetLineRange : undefined);
    const editorFileName = fileName ?? (nestedForm ? parentContext?.fileName : undefined);

    const contextValue: FormContext = {
        form: {
            control,
            getValues,
            setValue,
            watch,
            register,
            unregister,
            setError,
            clearErrors,
            trigger,
            resetField,
            formState: { isValidating, errors },
        },
        expressionEditor: {
            ...expressionEditor,
            getExpressionEditorDiagnostics: handleGetExpressionDiagnostics,
        },
        updateImports,
        clearFieldDiagnostics: handleClearFieldDiagnostics,
        droppedFieldDiagnostics,
        targetLineRange: editorTargetLineRange,
        fileName: editorFileName,
        popupManager: popupManager,
        nodeInfo: {
            kind: selectedNode,
        },
        fields: formFields,
        onRequestCreateConnection,
        onCreateNode,
        renameLog,
        renderFieldFooter,
        assistHost,
        partOfParentForm,
        assistPrefix: partOfParentForm ? parentContext?.nestedAssistPrefix : undefined,
    };

    const isEmptyValue = (value: unknown) => value === undefined || value === "";
    const focusableFields = formFields.filter(
        (field) => field.editable !== false && !field.advanced && !field.hidden && field.type !== "VIEW" && !isGroupedField(field)
    );
    const firstIdentifierField = focusableFields.find(
        (field) => getPrimaryInputType(field.types)?.fieldType === "IDENTIFIER"
    );
    // Only a value the form still needs takes the cursor, so a saved node opens without one.
    const autoFocusField = firstIdentifierField && (!opensPrefilled || isEmptyValue(firstIdentifierField.value))
        ? firstIdentifierField
        : !opensPrefilled
            ? focusableFields.find((field) => isEmptyValue(field.value) && !field.optional)
            : undefined;
    const containerRef = useFocusOnOpen(!!onSubmit && !hideSaveButton);
    const saveTooltip = `${submitText || "Save"} (${SAVE_SHORTCUT_LABEL})`;

    // Errors follow the diagnostics after render; setting them while rendering updates the fields' controllers mid-render.
    useEffect(() => {
        diagnosticsInfo?.forEach(({ key, diagnostics }) => {
            if (!key) {
                return;
            }
            if (!Array.isArray(diagnostics) || diagnostics.length === 0) {
                // Only the expression diagnostics' own errors; other validators (e.g. PathEditor) keep theirs.
                if (errors[key]?.type === "expression_diagnostic") {
                    clearErrors(key);
                    // clearErrors does not refresh formState.isValid, so Save re-enables only after a revalidation.
                    trigger(key);
                }
                return;
            }
            setError(key, { type: "expression_diagnostic", message: shownDiagnostics(diagnostics).map((d) => d.message).join("\n") });
        });
    }, [diagnosticsInfo, formFields, droppedFieldDiagnostics]);

    const isValid = useMemo(() => {
        const diagnosticsBlock = diagnosticsInfo?.some(({ key, diagnostics }) =>
            key && Array.isArray(diagnostics) && shownDiagnostics(diagnostics).some((d) => d.severity === 1));
        const fieldsBlock = formFields.some((field) =>
            !!field.diagnostics?.length && droppedFieldDiagnostics[field.key] !== field.diagnostics);
        return !diagnosticsBlock && !fieldsBlock;
    }, [diagnosticsInfo, formFields, droppedFieldDiagnostics]);

    const prevValuesRef = useRef<FormValues>({});
    const lastDerivedValuesRef = useRef<Record<string, any>>({});
    const watchedValues = watch();
    const hasIncompleteRequiredFields = !!onFormValidation &&
        hasIncompleteRequiredFormFields(formFields, watchedValues);

    // Computed once per render and shared by disableSaveButton below and the onValidityChange effect,
    // rather than calling the store twice — see the disableSaveButton comment for what these cover.
    const hasBlockingLiveErrors = diagnosticsStore.hasBlockingErrors();
    const isLiveValidating = diagnosticsStore.isAnyValidating();

    const liveErrorMessages = (fieldKey: string): string[] => {
        const fieldDiagnostics = diagnosticsStore.getField(fieldKey);
        return [...fieldDiagnostics.client, ...fieldDiagnostics.ls, ...fieldDiagnostics.compiler]
            .filter((diagnostic) => diagnostic.severity === "ERROR").map((diagnostic) => diagnostic.message);
    };

    const hasFieldLiveError = (fieldKey: string): boolean => liveErrorMessages(fieldKey).length > 0;

    const errorCount = Object.keys(errors).length;
    const formIsValid = isValid && formStateIsValid && !isValidating && errorCount === 0 && !hasIncompleteRequiredFields &&
        (!concertMessage || !concertRequired || isUserConcert) && !isIdentifierEditing && !isSubComponentEnabled &&
        !hasBlockingLiveErrors && !isLiveValidating;

    // Call onValidityChange when form validity changes
    useEffect(() => {
        onValidityChange?.(formIsValid);
    }, [formIsValid, onValidityChange]);

    const handleIdentifierEditingStateChange = (isEditing: boolean) => {
        setIsIdentifierEditing(isEditing);
    };

    const handleConcertChange = (checked: boolean) => {
        setIsUserConcert(checked);
    };

    // hasBlockingErrors()/isAnyValidating() cover the live connector `validations[]` rules rendered
    // directly by the editors (see TextEditor/ExpressionEditor): those ERRORs are visible to the user
    // but, unlike react-hook-form's own errors, were not previously reflected in formStateIsValid —
    // so Save was clickable while a field still showed a red error. isAnyValidating additionally
    // blocks submit while a debounced language-server check is still in flight for any field, so a
    // click cannot race a verdict that has not landed yet.
    const disableSaveButton =
        isValidating || props.disableSaveButton || (concertMessage && concertRequired && !isUserConcert) ||
        isIdentifierEditing || isSubComponentEnabled || isValidatingForm || hasIncompleteRequiredFields ||
        !formStateIsValid || Object.keys(errors).length > 0 ||
        hasBlockingLiveErrors || isLiveValidating;

    const handleShowMoreClick = () => {
        setIsMarkdownExpanded(!isMarkdownExpanded);
        // If collapsing, scroll to top of container with smooth animation
        if (isMarkdownExpanded) {
            const container = document.querySelector(".side-panel-body");
            container?.scrollTo({ top: 0, behavior: "smooth" });
        }
    };

    useEffect(() => {
        if (props.onChange) {
            const prevValues = prevValuesRef.current;
            Object.entries(watchedValues).forEach(([key, value]) => {
                if (!isEqual(prevValues[key], value)) {
                    props.onChange?.(key, value, watchedValues, getFieldState(key).isDirty);
                }
            });
            prevValuesRef.current = { ...watchedValues };
        }
    }, [watchedValues]);

    // Handle derived fields: auto-generate target field values from source fields
    useEffect(() => {
        if (derivedFields.length === 0) return;

        derivedFields.forEach(({ sourceField, targetField, deriveFn, breakOnManualEdit = true }) => {
            if (breakOnManualEdit && manuallyEditedFields.has(targetField)) {
                return;
            }

            const currentTargetValue = watchedValues[targetField];
            const lastDerived = lastDerivedValuesRef.current[targetField];

            if (breakOnManualEdit && lastDerived !== undefined && currentTargetValue !== lastDerived) {
                setManuallyEditedFields(prev => {
                    if (prev.has(targetField)) return prev;
                    const newSet = new Set(prev);
                    newSet.add(targetField);
                    return newSet;
                });
                return;
            }

            const derivedValue = deriveFn(watchedValues[sourceField]);
            lastDerivedValuesRef.current[targetField] = derivedValue;
            if (derivedValue !== currentTargetValue) {
                setValue(targetField, derivedValue);
            }
        });
    }, [watchedValues, derivedFields, manuallyEditedFields, setValue]);

    const handleOnOpenInDataMapper = () => {
        setSavingButton('dataMapper');
        handleSubmit((data) => {
            if (data.expression === '' && visualizableField?.defaultValue) {
                data.expression = visualizableField.defaultValue;
            }
            return handleOnSave({
                ...data,
                editorConfig: {
                    view: selectedNode === "VARIABLE" ? MACHINE_VIEW.InlineDataMapper : MACHINE_VIEW.DataMapper,
                    displayMode: EditorDisplayMode.VIEW,
                },
            });
        })();
    };

    const handleOnOpenInFunctionEditor = () => {
        setSavingButton('functionEditor');
        handleSubmit((data) => {
            return handleOnSave({
                ...data,
                editorConfig: {
                    view: MACHINE_VIEW.BIDiagram,
                    displayMode: EditorDisplayMode.VIEW,
                    artifactType: DIRECTORY_MAP.FUNCTION,
                },
            });
        })();
    };

    const handleSaveShortcut = (event: React.KeyboardEvent) => {
        const canSave = onSubmit && !hideSaveButton && !disableSaveButton && !isSaving;
        if (isSaveShortcut(event) && canSave) {
            event.preventDefault();
            event.stopPropagation();
            handleOnSaveClick();
        }
    };

    const handleOnSaveClick = () => {
        setSavingButton('save');

        handleSubmit(
            async (data) => {
                try {
                    const isValidForm = await runExternalFormValidation(data);
                    if (!isValidForm) {
                        console.error(">>> Form validation failed, not saving", { data: props, formData: data });
                        setSavingButton(null);
                        return;
                    }
                    handleOnSave(data);
                } catch (error) {
                    console.error(">>> Error validating form before save", error);
                    setSavingButton(null);
                }
            },
            () => {
                setSavingButton(null);
            }
        )();
    };

    // Mirrors handleOnSaveClick for the optional secondary action ("Next"): validate through the same
    // path, then route to the caller's handler instead of the save handler.
    const handleOnSecondaryClick = () => {
        if (!secondarySubmitButton) {
            return;
        }
        setSavingButton('secondary');
        handleSubmit(
            async (data) => {
                try {
                    const isValidForm = await runExternalFormValidation(data);
                    if (!isValidForm) {
                        setSavingButton(null);
                        return;
                    }
                    secondarySubmitButton.onClick(data, dirtyFields);
                } catch (error) {
                    console.error(">>> Error validating form before secondary action", error);
                    setSavingButton(null);
                }
            },
            () => {
                setSavingButton(null);
            }
        )();
    };

    const formContent = (
        <>
            {actionButton && <S.ActionButtonContainer>{actionButton}</S.ActionButtonContainer>}
            {infoLabel && !compact && !isReturnNode && (
                <S.MarkdownWrapper>
                    <S.MarkdownContainer ref={markdownRef} isExpanded={isMarkdownExpanded}>
                        <MarkdownDescription description={infoLabel} />
                    </S.MarkdownContainer>
                    {markdownRef.current && markdownRef.current.scrollHeight > 200 && (
                        <S.ButtonContainer>
                            <LinkButton
                                onClick={handleShowMoreClick}
                                sx={{ fontSize: 12, padding: 8, color: ThemeColors.PRIMARY, gap: 4 }}
                            >
                                <Codicon
                                    name={isMarkdownExpanded ? "chevron-up" : "chevron-down"}
                                    iconSx={{ fontSize: 12 }}
                                    sx={{ height: 12 }}
                                />
                                {isMarkdownExpanded ? "Show Less" : "Show More"}
                            </LinkButton>
                        </S.ButtonContainer>
                    )}
                </S.MarkdownWrapper>
            )}
            {!preserveOrder && !compact && !hideInfoBanner && !isReturnNode && (
                <FormDescription formFields={formFields} selectedNode={selectedNode} />
            )}
            <FormErrorReport errors={collectFormErrors(formFields, errors, liveErrorMessages, formDiagnostics)} />
            {formDiagnostics && formDiagnostics.length > 0 && (
                <S.FormDiagnosticsContainer>
                    <ErrorBanner
                        errorMsg={formDiagnostics.map((diagnostic) => diagnostic.message).join("\n")}
                        sx={{ alignItems: "flex-start" }}
                    />
                    {formDiagnosticsAction && (
                        <S.FormDiagnosticsActionContainer>
                            {formDiagnosticsAction}
                        </S.FormDiagnosticsActionContainer>
                    )}
                </S.FormDiagnosticsContainer>
            )}
            {saveBlockedReason && (
                <S.FormDiagnosticsContainer data-testid="form-save-blocked" role="status">
                    <Banner type="warning" icon={<Codicon name="warning" />} message={saveBlockedReason} />
                </S.FormDiagnosticsContainer>
            )}
            {unmappedValidationErrors.length > 0 && (
                <S.FormDiagnosticsContainer>
                    <ErrorBanner errorMsg={unmappedValidationErrors.map((error) => error.message).join("\n")} />
                </S.FormDiagnosticsContainer>
            )}

            {/*
                 * Two rendering modes based on preserveOrder prop:
                 *
                 * 1. preserveOrder = true: Render all fields in original order from formFields array
                 * 2. preserveOrder = false: Render name and type fields at the bottom, and rest at top
                 */}
            {expressionEditor?.assistForm && !partOfParentForm && (
                <AssistFieldTree fields={formFields} form={{ getValues, setValue }} toProperty={assistProperty} updateImports={updateImports} />
            )}
            {expressionEditor?.assistForm && (
                <FieldsFormAssist run={expressionEditor.assistForm} abort={expressionEditor.abortExpressionAssist} onContinueInChat={expressionEditor.continueFormInChat} runAssistActions={expressionEditor.runAssistActions}
                    savedValue={(path) => savedFieldValue(formFields, path)} />
            )}
            <S.CategoryRow bottomBorder={false}>
                {(() => {
                    const fieldsToRender = [...formFields]
                        .sort((a, b) => (b.groupNo ?? 0) - (a.groupNo ?? 0))
                        .filter((field) => field.type !== "VIEW")
                        .filter((field) => !isGroupedField(field));

                    const renderedComponents: React.ReactNode[] = [];
                    let renderedFieldCount = 0;
                    const injectedIndices = new Set<number>(); // Track which injections have been added

                    const nonAdvancedInjections = injectedComponents?.filter((ic) => !ic.advanced);

                    fieldsToRender.forEach((field) => {
                        // Check if we need to inject components before this field
                        if (nonAdvancedInjections) {
                            nonAdvancedInjections.forEach((injected) => {
                                if (injected.index === renderedFieldCount && !injectedIndices.has(injected.index)) {
                                    renderedComponents.push(
                                        <React.Fragment key={`injected-${injected.index}`}>
                                            {injected.component}
                                        </React.Fragment>
                                    );
                                    injectedIndices.add(injected.index);
                                }
                            });
                        }

                        if (field.advanced || field.hidden) {
                            return;
                        }
                        // When preserveOrder is false, skip prioritized fields (they'll be rendered at bottom)
                        if (!preserveOrder && (isPrioritizedField(field) || bottomFields.includes(field.key))) {
                            return;
                        }
                        if (!preserveOrder && bottomFields.includes(field.key)) {
                            return;
                        }

                        const updatedField = updateFormFieldWithImports(field, formImports);
                        const RowComponent = updatedField.indent ? S.IndentedRow : S.Row;
                        renderedComponents.push(
                            <RowComponent key={updatedField.key}>
                                <FieldFactory
                                    field={updatedField}
                                    selectedNode={selectedNode}
                                    openRecordEditor={
                                        openRecordEditor &&
                                        ((open: boolean, newType?: string | NodeProperties) => handleOpenRecordEditor(open, updatedField, newType))
                                    }
                                    openSubPanel={handleOpenSubPanel}
                                    subPanelView={subPanelView}
                                    handleFormValidation={handleFormValidation}
                                    handleOnFieldFocus={handleOnFieldFocus}
                                    autoFocus={autoFocusField?.key === field.key && !hideSaveButton}
                                    recordTypeFields={recordTypeFields}
                                    onIdentifierEditingStateChange={handleIdentifierEditingStateChange}
                                    setSubComponentEnabled={setIsSubComponentEnabled}
                                    // A typedesc argument is not the node's type, so it must not set the
                                    // form's selected type that other fields' helpers prefill from.
                                    handleNewTypeSelected={PARAMETER_KINDS.has(updatedField.codedata?.kind) ? undefined : handleNewTypeSelected}
                                    onBlur={handleOnBlur}
                                    isContextTypeEditorSupported={updatedField?.isContextTypeSupported}
                                    openFormTypeEditor={
                                        openFormTypeEditor &&
                                        ((open: boolean, newType?: string) => openFormTypeEditor(open, newType, updatedField))
                                    }
                                    updateImports={updateImports}
                                />
                                {updatedField.key === "scope" && scopeFieldAddon}
                            </RowComponent>
                        );
                        renderedFieldCount++;
                    });

                    // Check if we need to inject components after all fields
                    if (nonAdvancedInjections) {
                        nonAdvancedInjections.forEach((injected) => {
                            if (injected.index >= renderedFieldCount && !injectedIndices.has(injected.index)) {
                                renderedComponents.push(
                                    <React.Fragment key={`injected-${injected.index}`}>
                                        {injected.component}
                                    </React.Fragment>
                                );
                                injectedIndices.add(injected.index);
                            }
                        });
                    }

                    return renderedComponents;
                })()}
                {hasAdvanceFields && <S.GroupDivider />}
                {hasAdvanceFields && (
                    <S.Row>
                        <S.SectionTitle>
                            {optionalFieldsTitle}
                            <SectionChanges keys={advancedKeys} onReveal={handleOnShowAdvancedOptions} />
                        </S.SectionTitle>
                        <S.ButtonContainer>
                            {!showAdvancedOptions && (
                                <LinkButton
                                    onClick={handleOnShowAdvancedOptions}
                                    sx={{ fontSize: 12, padding: 8, color: ThemeColors.PRIMARY, gap: 4 }}
                                >
                                    <Codicon
                                        name={"chevron-down"}
                                        iconSx={{ fontSize: 12 }}
                                        sx={{ height: 12 }}
                                    />
                                    Expand
                                </LinkButton>
                            )}
                            {showAdvancedOptions && (
                                <LinkButton
                                    onClick={handleOnHideAdvancedOptions}
                                    sx={{ fontSize: 12, padding: 8, color: ThemeColors.PRIMARY, gap: 4 }}
                                >
                                    <Codicon
                                        name={"chevron-up"}
                                        iconSx={{ fontSize: 12 }}
                                        sx={{ height: 12 }}
                                    />Collapse
                                </LinkButton>
                            )}
                        </S.ButtonContainer>
                    </S.Row>
                )}
                {hasAdvanceFields &&
                    showAdvancedOptions &&
                    (() => {
                        const advancedComponents: React.ReactNode[] = [];
                        let advancedFieldCount = 0;
                        const advancedInjectedIndices = new Set<number>();
                        const advancedInjections = injectedComponents?.filter((ic) => ic.advanced);

                        formFields.forEach((field) => {
                            if (field.advanced && !field.hidden && !isGroupedField(field)) {
                                if (advancedInjections) {
                                    advancedInjections.forEach((injected) => {
                                        if (injected.index === advancedFieldCount && !advancedInjectedIndices.has(injected.index)) {
                                            advancedComponents.push(
                                                <React.Fragment key={`injected-advanced-${injected.index}`}>
                                                    {injected.component}
                                                </React.Fragment>
                                            );
                                            advancedInjectedIndices.add(injected.index);
                                        }
                                    });
                                }

                                const updatedField = updateFormFieldWithImports(field, formImports);
                                advancedComponents.push(
                                    <S.Row key={updatedField.key}>
                                        <FieldFactory
                                            field={updatedField}
                                            handleFormValidation={handleFormValidation}
                                            openRecordEditor={
                                                openRecordEditor &&
                                                ((open: boolean, newType?: string | NodeProperties) => handleOpenRecordEditor(open, updatedField, newType))
                                            }
                                            subPanelView={subPanelView}
                                            handleOnFieldFocus={handleOnFieldFocus}
                                            recordTypeFields={recordTypeFields}
                                            onIdentifierEditingStateChange={handleIdentifierEditingStateChange}
                                            onBlur={handleOnBlur}
                                        />
                                    </S.Row>
                                );
                                advancedFieldCount++;
                            }
                        });

                        if (advancedInjections) {
                            advancedInjections.forEach((injected) => {
                                if (injected.index >= advancedFieldCount && !advancedInjectedIndices.has(injected.index)) {
                                    advancedComponents.push(
                                        <React.Fragment key={`injected-advanced-${injected.index}`}>
                                            {injected.component}
                                        </React.Fragment>
                                    );
                                    advancedInjectedIndices.add(injected.index);
                                }
                            });
                        }

                        return advancedComponents;
                    })()}
                {(() => {
                    const sections = (groups ?? [])
                        .map((group) => ({
                            group,
                            groupFields: formFields.filter(
                                (field) => field.group === group.id && !field.hidden && field.enabled !== false
                            ),
                        }))
                        .filter((section) => section.groupFields.length > 0);
                    if (sections.length === 0) {
                        return null;
                    }
                    return (
                        <S.GroupSection>
                        <S.GroupDivider />
                        {sections.map(({ group, groupFields }) => {
                    const renderGroupField = (field: FormField) => {
                        const updatedField = updateFormFieldWithImports(field, formImports);
                        return (
                            <S.Row key={updatedField.key}>
                                <FieldFactory
                                    field={updatedField}
                                    selectedNode={selectedNode}
                                    openRecordEditor={
                                        openRecordEditor &&
                                        ((open: boolean, newType?: string | NodeProperties) =>
                                            handleOpenRecordEditor(open, updatedField, newType))
                                    }
                                    openSubPanel={handleOpenSubPanel}
                                    subPanelView={subPanelView}
                                    handleOnFieldFocus={handleOnFieldFocus}
                                    recordTypeFields={recordTypeFields}
                                    onIdentifierEditingStateChange={handleIdentifierEditingStateChange}
                                    onBlur={handleOnBlur}
                                    handleFormValidation={handleFormValidation}
                                />
                            </S.Row>
                        );
                    };
                    const expanded = expandedGroups[group.id] ?? !(group.defaultCollapsed ?? true);
                    const showIssueIcon = !expanded && groupHasBlockingIssue({
                        groupFields,
                        errors,
                        values: watchedValues,
                        hasFieldError: hasFieldLiveError,
                    });
                    return (
                        <S.GroupCard key={group.id}>
                            <S.GroupHeader
                                type="button"
                                aria-expanded={expanded}
                                onClick={() => toggleGroup(group.id)}
                            >
                                <S.GroupTitle>{group.label}</S.GroupTitle>
                                <SectionChanges fields={groupFields}
                                    onReveal={() => setExpandedGroups((prev) => ({ ...prev, [group.id]: true }))} />
                                {showIssueIcon && (
                                    <S.GroupIssueIcon
                                        title="This section has a required or invalid field"
                                        aria-label="This section has a required or invalid field"
                                    >
                                        <Codicon name="warning" iconSx={{ fontSize: 14 }} sx={{ height: 14 }} />
                                    </S.GroupIssueIcon>
                                )}
                                <S.GroupChevron expanded={expanded}>
                                    <Codicon name="chevron-down" iconSx={{ fontSize: 14 }} sx={{ height: 14 }} />
                                </S.GroupChevron>
                            </S.GroupHeader>
                            <S.GroupBody style={{ display: expanded ? "flex" : "none" }}>
                                {groupFields.map(renderGroupField)}
                            </S.GroupBody>
                        </S.GroupCard>
                            );
                        })}
                        </S.GroupSection>
                    );
                })()}
                {hasAdvanceFields &&
                    showAdvancedOptions &&
                    advancedChoiceFields.map((field) => {
                        const updatedField = updateFormFieldWithImports(field, formImports);
                        return (
                            <S.Row key={updatedField.key}>
                                <FieldFactory
                                    field={updatedField}
                                    openRecordEditor={
                                        openRecordEditor &&
                                        ((open: boolean, newType?: string | NodeProperties) => handleOpenRecordEditor(open, updatedField, newType))
                                    }
                                    subPanelView={subPanelView}
                                    handleOnFieldFocus={handleOnFieldFocus}
                                    recordTypeFields={recordTypeFields}
                                    onIdentifierEditingStateChange={handleIdentifierEditingStateChange}
                                    onBlur={handleOnBlur}
                                    handleFormValidation={handleFormValidation}
                                />
                            </S.Row>
                        );
                    })}
            </S.CategoryRow>

            {!preserveOrder && (variableField || typeField || targetTypeField || bottomFieldList.length > 0) && (
                <S.CategoryRow topBorder={!compact && hasParameters}>
                    {variableField && (
                        <S.Row>
                            <FieldFactory
                                field={variableField}
                                handleOnFieldFocus={handleOnFieldFocus}
                                recordTypeFields={recordTypeFields}
                                onIdentifierEditingStateChange={handleIdentifierEditingStateChange}
                                onBlur={handleOnBlur}
                                handleFormValidation={handleFormValidation}
                            />
                        </S.Row>
                    )}
                    {typeField && !isInferredReturnType && (
                        <S.Row>
                            <FieldFactory
                                field={typeField}
                                openRecordEditor={
                                    openRecordEditor &&
                                    ((open: boolean, newType?: string | NodeProperties) => handleOpenRecordEditor(open, typeField, newType))
                                }
                                handleOnFieldFocus={handleOnFieldFocus}
                                recordTypeFields={recordTypeFields}
                                onIdentifierEditingStateChange={handleIdentifierEditingStateChange}
                                handleNewTypeSelected={handleNewTypeSelected}
                                onBlur={handleOnBlur}
                                handleFormValidation={handleFormValidation}
                            />
                        </S.Row>
                    )}
                    {targetTypeField && !targetTypeField.advanced && (
                        <>
                            <S.Row>
                                <FieldFactory
                                    field={targetTypeField}
                                    handleOnFieldFocus={handleOnFieldFocus}
                                    recordTypeFields={recordTypeFields}
                                    onIdentifierEditingStateChange={handleIdentifierEditingStateChange}
                                    handleNewTypeSelected={handleNewTypeSelected}
                                    onBlur={handleOnBlur}
                                    handleFormValidation={handleFormValidation}
                                />
                            </S.Row>
                            {typeField && (
                                <TypeHelperText
                                    targetTypeField={targetTypeField}
                                    typeField={typeField}
                                />
                            )}
                        </>
                    )}
                    {bottomFieldList.map((field) => {
                        const updatedField = updateFormFieldWithImports(field, formImports);
                        return (
                            <S.Row key={updatedField.key}>
                                <FieldFactory
                                    field={updatedField}
                                    handleOnFieldFocus={handleOnFieldFocus}
                                    recordTypeFields={recordTypeFields}
                                    onIdentifierEditingStateChange={handleIdentifierEditingStateChange}
                                    onBlur={handleOnBlur}
                                    handleFormValidation={handleFormValidation}
                                />
                            </S.Row>
                        );
                    })}
                </S.CategoryRow>
            )}

            {concertMessage && (
                <S.ConcertContainer>
                    <CheckBox checked={isUserConcert} onChange={handleConcertChange} label={concertMessage} />
                </S.ConcertContainer>
            )}
        </>
    );

    return (
        <DiagnosticsStoreContext.Provider value={diagnosticsStore}>
            <FormFieldLoadingProvider
                loadingFields={loadingFields}
                registerLoading={registerLoading}
                unregisterLoading={unregisterLoading}
            >
                <Provider {...contextValue}>
                    <S.Container ref={containerRef} tabIndex={-1} nestedForm={nestedForm} compact={compact} footerActionButton={footerActionButton} className="side-panel-body" onKeyDown={handleSaveShortcut}>
                        {isFormLoading && <FormLoadingIndicator />}
                        {/* NOTE: isFormLoading is only expected to be true during initial field value
    resolution on form open. If this ever becomes true during user interaction,
    it will drop focus — treat that as a bug in the loading registration logic. */}
                        <div style={{ display: isFormLoading ? "none" : "contents" }}>
                            {footerActionButton ? (
                                <S.ScrollableContent>
                                    {formContent}
                                </S.ScrollableContent>
                            ) : (
                                formContent
                            )}
                            {onSubmit && !hideSaveButton && !footerActionButton && (
                                <S.Footer>
                                    {onCancelForm && (
                                        <Button appearance="secondary" onClick={onCancelForm}>
                                            {" "}
                                            {cancelText || "Cancel"}{" "}
                                        </Button>
                                    )}
                                    {canOpenInDataMapper &&
                                        <Button
                                            appearance="secondary"
                                            onClick={handleOnOpenInDataMapper}
                                            disabled={isSaving}
                                        >
                                            {isSaving && savingButton === 'dataMapper' ? (
                                                <Typography variant="progress">{submitText || "Opening in Data Mapper..."}</Typography>
                                            ) : submitText || "Open in Data Mapper"}
                                        </Button>
                                    }
                                    {canOpenInFunctionEditor && (
                                        <Button
                                            appearance="secondary"
                                            onClick={handleOnOpenInFunctionEditor}
                                            disabled={isSaving}
                                        >
                                            {isSaving && savingButton === 'functionEditor' ? (
                                                <Typography variant="progress">{submitText || "Opening in Function Editor..."}</Typography>
                                            ) : submitText || "Open in Function Editor"}
                                        </Button>
                                    )}
                                    {secondarySubmitButton && (
                                        <Button
                                            appearance="secondary"
                                            onClick={handleOnSecondaryClick}
                                            disabled={disableSaveButton || isSaving}
                                        >
                                            {isSaving && savingButton === 'secondary' ? (
                                                <Typography variant="progress">{secondarySubmitButton.text}</Typography>
                                            ) : (
                                                secondarySubmitButton.text
                                            )}
                                        </Button>
                                    )}
                                    <Button
                                        appearance="primary"
                                        onClick={handleOnSaveClick}
                                        disabled={disableSaveButton || isSaving}
                                        tooltip={saveTooltip}
                                    >
                                        {isValidatingForm ? (
                                            <Typography variant="progress">Validating...</Typography>
                                        ) : isSaving && savingButton === 'save' ? (
                                            <Typography variant="progress">{submitText || "Saving..."}</Typography>
                                        ) : (
                                            submitText || "Save"
                                        )}
                                    </Button>
                                </S.Footer>
                            )}
                            {onSubmit && !hideSaveButton && footerActionButton && (
                                <S.FooterActionButtonContainer>
                                    {footerCancelButton && onCancelForm && (
                                        <Button
                                            appearance="secondary"
                                            onClick={onCancelForm}
                                            disabled={isSaving}
                                            buttonSx={{ height: "35px" }}
                                        >
                                            {cancelText || "Cancel"}
                                        </Button>
                                    )}
                                    <S.FooterActionButton
                                        appearance="primary"
                                        onClick={handleOnSaveClick}
                                        disabled={disableSaveButton || isSaving}
                                        tooltip={saveTooltip}
                                        buttonSx={{ width: "100%", height: "35px" }}
                                    >
                                        {isValidatingForm ? (
                                            <Typography variant="progress">Validating...</Typography>
                                        ) : isSaving && savingButton === 'save' ? (
                                            <Typography variant="progress">{submitText || "Saving..."}</Typography>
                                        ) : (
                                            submitText || "Save"
                                        )}
                                    </S.FooterActionButton>
                                </S.FooterActionButtonContainer>
                            )}
                        </div>
                    </S.Container>
                </Provider>
            </FormFieldLoadingProvider>
        </DiagnosticsStoreContext.Provider>
    );
});

// An empty required value is the fill hint's job, not an error to fix.
function collectFormErrors(fields: FormField[], errors: FieldErrors<FormValues>, live: (key: string) => string[],
    formDiagnostics?: FormProps["formDiagnostics"]): FormErrors {
    const reported = (key: string) => errors[key] && errors[key].type !== "required" ? String(errors[key].message ?? "").split("\n") : [];
    return {
        fields: fields
            .map((field) => ({ label: field.label || field.key, messages: [...new Set([...reported(field.key), ...live(field.key)])].filter(Boolean) }))
            .filter((field) => field.messages.length > 0),
        outside: (formDiagnostics ?? []).filter((diagnostic) => diagnostic.severity === "ERROR").map((diagnostic) => diagnostic.message),
    };
}

// The value a field opened with, which is the saved one until the form is saved.
const savedFieldValue = (fields: FormField[], key: string): string | undefined => {
    const value = fields.find((field) => field.key === key)?.value;
    return value == null ? undefined : String(value);
};

// A form inside another form's field under the same Copilot, e.g. one row of a list, is part of that field.
const isPartOfParentForm = (parent: FormContext | undefined, host: unknown) => !!parent?.form && parent.assistHost === host;

// A form on a page has no panel to hold its Copilot thread, so it holds its own.
export const Form = forwardRef<FormHandle, FormProps>((props: FormProps, ref) => {
    const body = <FormBody {...props} ref={ref} />;
    return useAssistHost() ? body : <AssistHostProvider>{body}</AssistHostProvider>;
});

export default Form;

const FormLoadingIndicator = () => (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: "12px", flex: 1, minHeight: "300px" }}>
        <ProgressRing color={ThemeColors.PRIMARY} />
        <span style={{ fontSize: "12px", color: ThemeColors.ON_SURFACE_VARIANT }}>Loading form data...</span>
    </div>
);

// The form's own loading view, for callers that are still fetching what the form needs.
export const FormLoadingState = () => (
    <S.Container className="side-panel-body">
        <FormLoadingIndicator />
    </S.Container>
);

export const isSaveShortcut = (event: React.KeyboardEvent) => event.key === "Enter" && (event.metaKey || event.ctrlKey);

export const SAVE_SHORTCUT_LABEL = typeof navigator !== "undefined" && /Mac/i.test(navigator.userAgent) ? "⌘Enter" : "Ctrl+Enter";

// Focus lands in the form when it opens, so the save shortcut works before any field is clicked.
export function useFocusOnOpen(enabled = true) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (enabled && !ref.current?.contains(document.activeElement)) {
            ref.current?.focus({ preventScroll: true });
        }
    }, []);
    return ref;
}

export const FormRow = S.Row;
export const FormButtonContainer = S.ButtonContainer;
