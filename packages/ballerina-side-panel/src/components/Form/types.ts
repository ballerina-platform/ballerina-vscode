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

import { ReactNode, RefObject } from "react";
import { DiagnosticMessage, FormDiagnostics, TextEdit, PropertyModel, LinePosition, LineRange, ExpressionProperty, Metadata, RecordTypeField, Imports, ConfigProperties, ELineRange, ExpressionAssistRequest, ExpressionAssistResponse } from "@wso2/ballerina-core";
import { ParamConfig } from "../ParamManager/ParamManager";
import { CompletionItem, FormExpressionEditorRef, HelperPaneHeight, HelperPaneOrigin, OptionProps } from "@wso2/ui-toolkit";
import { InputMode } from "../editors/MultiModeExpressionEditor/ChipExpressionEditor/types";
import { InputType } from "@wso2/ballerina-core/lib/interfaces/bi";
import { FieldAssistInput, RunAssistActions } from "../editors/FieldAssist/FieldAssist";
import type { RunFormAssist } from "../editors/FieldAssist/FormAssist";
import type { LoadRecordModel } from "../editors/RecordSummary/RecordSummary";


export type FormValues = {
    [key: string]: any;
};

export type FieldDerivation = {
    sourceField: string;
    targetField: string;
    deriveFn: (sourceValue: any) => any;
    breakOnManualEdit?: boolean;
};

/** A parameter of the tool an approval function gates, as mirrored into that function. */
export type ApprovalFunctionParam = {
    type: string;
    name: string;
};

/** Configuration for the AGENT_TOOL_APPROVAL field ("Requires Approval" + its approval function). */
export type ApprovalFieldConfig = {
    /** Form key holding the approval function's name. */
    functionKey: string;
    /** Form key flagging that the named function is new and must be generated on save. */
    generateKey: string;
    /** Approval function the tool already references, if any. */
    initialFunction?: string;
    /** "view" opens the add form as a panel over the side panel; "inline" expands it in place. */
    presentation: "view" | "inline";
    /** Name prefilled into the add form, e.g. `sendEmailApproval`; computed from the form values when a function. */
    defaultFunctionName: string | ((values: Record<string, any>) => string);
    /** Tool name used in the add form's explanation; computed from the form values when a function. */
    toolName?: string | ((values: Record<string, any>) => string);
    /** Reads the tool's current parameters (excluding a leading `ai:Context`) from the form values. */
    getToolParameters: (values: Record<string, any>) => ApprovalFunctionParam[];
    /** Opens an existing approval function. */
    onOpenFunction?: (name: string) => void;
    /**
     * Reads an existing approval function's parameters and the tools that use it, to warn about a mismatch; whether
     * anything else refers to it, to warn before a save deletes it; and where its name is declared, so the add
     * form's name check treats it as an existing declaration.
     */
    getFunctionInfo?: (name: string) => Promise<{
        params: ApprovalFunctionParam[];
        usedBy: string[];
        referencedElsewhere?: boolean;
        nameLineRange?: ELineRange;
    } | null>;
};

/** A part the form shows among its fields, e.g. a custom toggle. */
export interface InjectedComponent {
    component: ReactNode;
    index: number;
    advanced?: boolean;
    // The form Copilot parts it holds, so a closed Advanced section shows their changes.
    assistKeys?: string[];
}

export type FormField = {
    key: string;
    label: string;
    type: null | string;
    optional: boolean;
    advanced?: boolean;
    editable: boolean;
    hidden?: boolean;
    /** Render this field indented under the preceding field, to show it belongs to it (e.g. a
     * fixed-value input that belongs to the checkbox above it). */
    indent?: boolean;
    placeholder?: string;
    defaultValue?: string;
    documentation: string;
    value: string | any;
    advanceProps?: FormField[];
    diagnostics?: DiagnosticMessage[];
    items?: string[];
    /** AUTOCOMPLETE only: allow typing a value not in `items` (creates a new entry). Defaults to
     * true when unset, preserving the editor's original behavior; set false for a strict pick-list. */
    allowItemCreate?: boolean;
    itemOptions?: OptionProps[]
    choices?: PropertyModel[];
    dynamicFormFields?: { [key: string]: FormField[] }
    paramManagerProps?: ParamConfig;
    types: InputType[];
    hideModeSwitcher?: boolean;
    growRange?: { start: number; offset: number };
    group?: string;
    groupNo?: number;
    groupName?: string;
    addNewButton?: boolean;
    addNewButtonLabel?: string;
    enabled: boolean;
    lineRange?: LineRange;
    metadata?: Metadata;
    isContextTypeSupported?: boolean;
    /** TYPE only: keep the undefined-type error when the form checks the type (`checkTypeDiagnostics`). Off by
     * default: most type fields offer to create a type that does not exist yet, and would otherwise flag the name
     * being typed for it. */
    validateType?: boolean;
    codedata?: { [key: string]: any };
    /**
     * An IDENTIFIER field whose name is written to the source as given: it is shown as written and must already be
     * valid source (`'type`, `issue\-number`), so a plain name such as `issue-number` is rejected.
     */
    sourceFormName?: boolean;
    imports?: { [key: string]: string };
    actionLabel?: string | JSX.Element;
    properties?: ConfigProperties;
    actionCallback?: () => void;
    editCallback?: (value: string) => void;
    onValueChange?: (value: string | boolean) => void;
    /** AGENT_TOOL_APPROVAL only. */
    approvalConfig?: ApprovalFieldConfig;
    /** PARAM_MANAGER / REPEATABLE_PROPERTY only: show the parameters without add, edit or delete. Separate from
     * `editable`, which the language server sets to false on every function's parameters list. */
    readonlyParameters?: boolean;
    isGraphqlId?: boolean;
    sliderProps?: {
        min?: number;
        max?: number;
        step?: number;
        showValue?: boolean;
        showMarkers?: boolean;
        valueFormatter?: (value: number) => string;
    };
};

/**
 * Draws something under a field's editor, such as a control a host adds for that field. It's given the field, the
 * mode its editor is in, and its current value; it returns nothing for a field it doesn't decorate.
 */
export type FieldFooterRenderer = (field: FormField, inputMode: InputMode, value: any) => ReactNode;

export type FieldGroup = {
    id: string;
    label: string;
    defaultCollapsed?: boolean;
};

export type ParameterValue = {
    value: {
        variable: { value: string };
        type: { value: string };
        parameterDescription: { value: string };
    };
};

export type ExpressionFormField = {
    key: string;
    value: string;
    cursorPosition: LinePosition;
    isConfigured?: boolean
};

export type HelperPaneCompletionItem = {
    label: string;
    type?: string;
    insertText: string;
    kind?: string;
    codedata?: any;
}

export type HelperPaneCompletionCategory = {
    label: string;
    items: HelperPaneCompletionItem[];
}


export type HelperpaneOnChangeOptions = {
    closeHelperPane?: boolean;
    replaceFullText?: boolean;
    // Separates the value from an identifier or literal it would otherwise run into.
    padToNeighbours?: boolean;
}

export type HelperPaneVariableInfo = {
    category: HelperPaneCompletionCategory[];
}

export type HelperPaneFunctionCategory = {
    label: string;
    items?: HelperPaneCompletionItem[];
    subCategory?: HelperPaneFunctionCategory[];
}

export type HelperPaneFunctionInfo = {
    category: HelperPaneFunctionCategory[];
}

export type HelperPaneData = HelperPaneVariableInfo | HelperPaneFunctionInfo;

type FormCompletionConditionalProps = {
    completions: CompletionItem[];
    triggerCharacters: readonly string[];
    retrieveCompletions: (
        value: string,
        property: ExpressionProperty,
        offset: number,
        triggerCharacter?: string
    ) => Promise<void>;
    extractArgsFromFunction?: (
        value: string,
        property: ExpressionProperty,
        cursorPosition: number
    ) => Promise<{
        label: string;
        args: string[];
        currentArgIndex: number;
    }>;
} | {
    completions?: never;
    triggerCharacters?: never;
    retrieveCompletions?: never;
    extractArgsFromFunction?: never;
}

type FormTypeConditionalProps = {
    types: CompletionItem[];
    referenceTypes: CompletionItem[];
    retrieveVisibleTypes: (
        value: string,
        cursorPosition: number,
        fetchReferenceTypes: boolean,
        types: InputType[],
        fieldKey?: string
    ) => Promise<void>;
    getTypeHelper: (
        fieldKey: string,
        types: InputType[],
        typeBrowserRef: RefObject<HTMLDivElement>,
        currentType: string,
        currentCursorPosition: number,
        typeHelperState: boolean,
        onChange: (newType: string, newCursorPosition: number) => void,
        changeTypeHelperState: (isOpen: boolean) => void,
        helperPaneHeight: HelperPaneHeight,
        onTypeCreate: () => void,
        exprRef?: RefObject<FormExpressionEditorRef>,
    ) => JSX.Element;
    helperPaneOrigin?: HelperPaneOrigin;
    helperPaneHeight: HelperPaneHeight;
} | {
    types?: never;
    referenceTypes?: never;
    retrieveVisibleTypes?: never;
    getTypeHelper?: never;
    helperPaneOrigin?: never;
    helperPaneHeight?: never;
}

type FormHelperPaneConditionalProps = {
    getHelperPane: (
        fieldKey: string,
        exprRef: RefObject<FormExpressionEditorRef>,
        anchorRef: RefObject<HTMLDivElement>,
        defaultValue: string,
        value: string,
        onChange: (value: string, options?: HelperpaneOnChangeOptions) => void,
        changeHelperPaneState: (isOpen: boolean) => void,
        helperPaneHeight: HelperPaneHeight,
        recordTypeField?: RecordTypeField,
        isAssignIdentifier?: boolean,
        inputTypes?: InputType[],
        inputMode?: InputMode
    ) => JSX.Element;
    helperPaneOrigin?: HelperPaneOrigin;
    helperPaneHeight: HelperPaneHeight;
} | {
    getHelperPane?: never;
    helperPaneOrigin?: never;
    helperPaneHeight?: never;
}

type FormExpressionEditorBaseProps = {
    growRange?: { start: number; offset: number };
    getExpressionEditorDiagnostics?: (
        showDiagnostics: boolean,
        expression: string,
        key: string,
        property: ExpressionProperty
    ) => Promise<void>;
    getExpressionFormDiagnostics?: (
        showDiagnostics: boolean,
        expression: string,
        key: string,
        property: ExpressionProperty,
        /** Returns `false` when the form dropped the result as stale; a caller mirroring it should too. */
        setDiagnosticsInfo: (diagnostics: FormDiagnostics) => boolean | void,
        shouldUpdateNode?: boolean,
        variableType?: string
    ) => Promise<void>;
    /** Called when the form drops a field's diagnostics, for a caller that keeps its own copy. */
    onFieldDiagnosticsCleared?: (key: string) => void;
    // Opt-in: TYPE fields check their value through getExpressionFormDiagnostics, which the host must debounce per key.
    checkTypeDiagnostics?: boolean;
    onCompletionItemSelect?: (value: string, fieldKey: string, additionalTextEdits?: TextEdit[]) => Promise<void>;
    onFocus?: () => void | Promise<void>;
    onBlur?: () => void | Promise<void>;
    onCancel?: () => void;
    onSave?: (value: string) => void | Promise<void>;
    onRemove?: () => void;
    onSaveConfigurables?: (values: any) => void;
    onOpenRecordConfigPage?: (fieldKey: string, currentValue: string, recordTypeField: any, onChange: (value: string, isUserEdit?: boolean, imports?: Imports) => void) => void;
    // Reads a record value as its type tree, for the summary a record field shows.
    loadRecordModel?: LoadRecordModel;
    // In-field AI helper; fields show it only when the host form provides this.
    assistExpression?: (input: FieldAssistInput & { key: string; property: ExpressionProperty; variableType?: string; form?: ExpressionAssistRequest["form"]; variables?: ExpressionAssistRequest["variables"]; formParts?: string[]; canChangeFlow?: boolean }) => Promise<ExpressionAssistResponse>;
    abortExpressionAssist?: (requestId: string) => void;
    // Whole-form Copilot for a form with no node schema; the form fills it from its fields' own helpers.
    assistForm?: RunFormAssist;
    // Hands a change the form cannot hold to the main Copilot, with the form's values as plain lines.
    continueFormInChat?: (request: string, values: string[], context?: string) => void;
    // Carries out what an accepted suggestion needs outside the field, e.g. declaring a configurable.
    runAssistActions?: RunAssistActions;
}

type ExpressionEditorRPCManager = {
    getExpressionTokens: (
        expression: string,
        filePath: string,
        position: LinePosition
    ) => Promise<number[]>;
}

type ExpressionEditorFormProps = {
    rpcManager: ExpressionEditorRPCManager;
}

type SanitizedExpressionEditorProps = {
    rawExpression?: (expression: string) => string; // original expression
    sanitizedExpression?: (expression: string) => string; // sanitized expression that will be rendered in the editor
}

export type ExpressionEditorDevantProps = {
    devantConfigs?: string[];
    onAddDevantConfig?: (name: string, value: string, isSecret: boolean) => Promise<void>;
}

export type FormExpressionEditorProps =
    FormCompletionConditionalProps &
    FormTypeConditionalProps &
    FormHelperPaneConditionalProps &
    FormExpressionEditorBaseProps &
    ExpressionEditorFormProps &
    SanitizedExpressionEditorProps &
    ExpressionEditorDevantProps;

export type FormImports = {
    [fieldKey: string]: Imports;
}
