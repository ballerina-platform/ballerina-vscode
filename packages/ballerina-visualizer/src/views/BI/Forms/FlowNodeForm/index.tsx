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

import { DataBrowserScope, takesExpressions, takesPrompts } from "../../DataBrowser";
import { validateWorkflowAudience } from "./workflowAudienceValidation";
import { RefObject, useCallback, useEffect, useMemo, useRef, useState, forwardRef, useImperativeHandle } from "react";
import {
    EVENT_TYPE,
    FlowNode,
    LineRange,
    NodePosition,
    SubPanel,
    VisualizerLocation,
    TRIGGER_CHARACTERS,
    TriggerCharacter,
    FormDiagnostics,
    TextEdit,
    SubPanelView,
    LinePosition,
    ExpressionProperty,
    Type,
    RecordTypeField,
    Imports,
    CodeData,
    VisualizableField,
    Member,
    TypeNodeKind,
    NodeKind,
    EditorConfig,
    InputType,
    getPrimaryInputType,
    functionKinds,
    NodeProperties,
    NodePropertyKey,
    ConnectionConfigurableChoices,
    CONNECTION_CONFIGURABLES_DATA_KEY,
    DiagnosticMessage,
    AvailableNode,
    ParentPopupData,
    isAgentCallNode,
    isAgentDeclarationNode,
} from "@wso2/ballerina-core";
import {
    FieldDerivation,
    FormField,
    FormValues,
    Form,
    FormHandle,
    ExpressionFormField,
    FormExpressionEditorProps,
    PanelContainer,
    FormImports,
    HelperpaneOnChangeOptions,
    InputMode,
    ExpressionEditorDevantProps,
    getTypeCompletionSearchText,
    getInputModeFromTypes,
    InjectedComponent,
    useReportUnsavedChanges,
    IdentifierRenameLog,
    useTrustedRange,
    UNTRUSTED_RANGE_MESSAGE,
} from "@wso2/ballerina-side-panel";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import {
    Button,
    CompletionItem,
    FormExpressionEditorRef,
    HelperPaneHeight,
    Icon,
    LabelInfo,
    ThemeColors,
    Tooltip,
} from "@wso2/ui-toolkit";
import styled from "@emotion/styled";

import {
    convertBalCompletion,
    convertNodePropertiesToFormFields,
    convertToFnSignature,
    convertToVisibleTypes,
    enrichFormTemplatePropertiesWithValues,
    filterUnsupportedDiagnostics,
    getFormProperties,
    getImportsForFormFields,
    mergeFormImports,
    calculateExpressionOffsets,
    injectHighlightTheme,
    removeDuplicateDiagnostics,
    updateLineRange,
    convertRecordTypeToCompletionItem,
    convertItemsToCompletionItems,
} from "../../../../utils/bi";
import {
    getTypedescConstraint, getUserDefinedTypeNames, isTypedescField, restrictCurrentModuleTypes, takesTypedesc
} from "../../../../utils/type-constraint";
import { createRequestGate } from "../../../../utils/request-gate";
import IfForm from "../IfForm";
import { ConnectionConfigurationPopup } from "../../Connection/ConnectionConfigurationPopup";
import { createPortal } from "react-dom";
import { cloneDeep, debounce, isEqual } from "lodash";
import { debounceByKey } from "../../../../utils/debounceByKey";
import {
    clearHiddenDependentValues,
    dependentKeys,
    forgetRetype,
    picksWorkflow,
    retypeFieldsFromTemplate,
    shouldRetype,
} from "./dependentFields";
import {
    createNodeWithUpdatedLineRange,
    deserializeForDiagnosticsAPI,
    processFormData,
    removeEmptyNodes,
    updateNodeWithProperties,
    assistExpressionInForm,
    runAssistActions,
    AssistInput,
} from "../form-utils";
import { NodeFormAssist, hasNodeFormAssist } from "../form-assist/NodeFormAssist";
import ForkForm from "../ForkForm";
import { FormTypeEditor } from "../../TypeEditor";
import { getTypeHelper } from "../../TypeHelper";
import { EXPRESSION_EXTRACTION_REGEX, TypeHelperContext } from "../../../../constants";
import MatchForm from "../MatchForm";
import { FormSubmitOptions } from "../../FlowDiagram";
import { AI_PROMPT_TYPE, getHelperPaneNew } from "../../HelperPaneNew";
import { ConfigureRecordPage, RecordConfigurablesSupport } from "../../HelperPaneNew/Views/RecordConfigModal";
import {
    configurableValuesShown,
    FieldConfigurables,
    RenameConfigurable,
    renameConfigurableInChoices,
    replaceIdentifiers
} from "../../HelperPaneNew/Components/RecordFormView/configurables";
import { useConnectionFieldConfigurables } from "./useConnectionFieldConfigurables";
import {
    adoptExistingConfigurables,
    connectionRangeAfterRename,
    isSameLineRange,
    makesConfigurables,
    mayAdoptConfigurables,
    OWN_VALUE_PATH,
    withRecordModeOnly
} from "./fieldConfigurables";
import { FormSkeleton } from "../../../../components/Skeletons";
import { VariableForm } from "../DeclareVariableForm";
import KnowledgeBaseForm from "../KnowledgeBaseForm";
import SendEventForm from "../SendEventForm";
import { EditorContext, StackItem, TypeHelperItem } from "@wso2/type-editor";
import DynamicModal from "../../../../components/Modal";
import { EntryPointTypeCreator } from "../../../../components/EntryPointTypeCreator";
import React from "react";
import { SidePanelView } from "../../FlowDiagram/PanelManager";
import { ConnectionKind, useCreateNode } from "../../../../components/ConnectionSelector";
import { getFilteredTypesByKind } from "../../TypeEditor/utils";
import { useAssistTarget } from "../../AIChatAgent/agentScope";
import { useModalStack } from "../../../../Context";
import { getArrayElementValues, getArraySubFormFieldFromTypes, stringToRawArrayElements, stringToRawObjectEntries } from "@wso2/ballerina-side-panel/lib/components/editors/utils";
import { useAssistantName } from "../../../../hooks/useProductMode";
import { getTypeInputModes, getVariableExpressionTypes, withDeclaredType } from "./variableInputModes";

interface FlowNodeTypeEditorState {
    isOpen: boolean;
    fieldKey?: string; // Optional, to store the key of the field being edited
    newTypeValue?: string;
    // Whether the field the editor was opened from takes a typedesc. Read from that field's own types, as a list
    // element (`ar-elm-<uuid>`) is a field of its nested form, not one of this form's fields.
    typedesc?: boolean;
}

export interface ResolvedType {
    name: string;
    value: string;
    sortText?: string;
    codeData?: CodeData;
    labelDetails?: LabelInfo;
}

export interface ResolvedType {
    name: string;
    value: string;
    sortText?: string;
    codeData?: CodeData;
    labelDetails?: LabelInfo;
}

interface FlowNodeFormProps {
    fileName: string;
    node: FlowNode;
    nodeFormTemplate?: FlowNode; // used in edit forms
    connections?: FlowNode[];
    clientName?: string;
    targetLineRange: LineRange;
    projectPath?: string;
    editForm?: boolean;
    isGraphql?: boolean;
    submitText?: string;
    onSubmit: (node?: FlowNode, editorConfig?: EditorConfig, formImports?: FormImports, rawFormValues?: FormValues) => void;
    /**
     * Called when an in-place rename (IdentifierEditor) of this form's begins (true) and when it ends (false), so the
     * host can tell the form's own renames from other ones it hears about.
     */
    onInPlaceRenameChange?: (renaming: boolean) => void;
    showProgressIndicator?: boolean;
    subPanelView?: SubPanelView;
    openSubPanel?: (subPanel: SubPanel) => void;
    updatedExpressionField?: ExpressionFormField;
    resetUpdatedExpressionField?: () => void;
    disableSaveButton?: boolean;
    actionButtonConfig?: {
        actionLabel: string;
        description?: string; // Optional description explaining what the action button does
        callback: () => void;
    };
    // Saves the variable a field's "+ New Variable" declares; a form without it offers no "+ New Variable".
    // It is not the form's own save: a connection form's `onSubmit` would save the variable as the
    // connection (wso2/product-integrator#1770), so the two stay apart.
    onSaveNewVariable?: (updatedNode?: FlowNode, editorConfig?: EditorConfig, options?: FormSubmitOptions) => void;
    isInModal?: boolean;
    scopeFieldAddon?: React.ReactNode;
    onChange?: (fieldKey: string, value: any, allValues: FormValues) => void;
    injectedComponents?: InjectedComponent[];
    navigateToPanel?: (panel: SidePanelView, connectionKind?: ConnectionKind) => void;
    fieldPriority?: Record<string, number>; // Map of field keys to priority numbers (lower = rendered first)
    fieldOverrides?: Record<string, Partial<FormField>>;
    footerActionButton?: boolean; // Render save button as footer action button
    hideInfoBanner?: boolean; // Hide the auto-generated "no required parameters" info banner
    derivedFields?: FieldDerivation[]; // Configuration for auto-deriving field values from other fields
    bottomFields?: string[];
    devantExpressionEditor?: ExpressionEditorDevantProps;
    customValidator?: (fieldKey: string, value: any, allValues: FormValues) => string | undefined; // Custom validation function for form fields
    defaultExpandAdvanced?: boolean;
    onConnectionCreated?: () => void; // Notified when a connection (e.g. model provider) is created from a field
    onClose?: () => void;
}

const SUPERSEDED = Symbol("superseded");
// Nodes with their own form; the others are rebuilt from their properties.
const CUSTOM_FORM_NODES = new Set(["IF", "MATCH", "FORK"]);
// How many times, and how far apart, the connection is looked for after a configurable's rename edited its source.
const RANGE_LOOKUP_ATTEMPTS = 3;
const RANGE_LOOKUP_RETRY_MS = 500;

const EXPRESSION_FIELD_TYPES = new Set([
    "EXPRESSION",
    "ACTION_OR_EXPRESSION",
    "LV_EXPRESSION",
    "ACTION_EXPRESSION",
    "EXPRESSION_SET",
]);

const propertyDiagnostics = (nodeWithDiagnostics: FlowNode | null): DiagnosticMessage[] =>
    Object.values(nodeWithDiagnostics?.properties ?? {}).flatMap((property): DiagnosticMessage[] => {
        if (property?.types?.length === 1 && getPrimaryInputType(property.types)?.fieldType === "REPEATABLE_LIST") {
            // For repeatable list, check diagnostics for each element in the list
            return Array.isArray(property.value)
                ? property.value.map((val: any) => val?.diagnostics?.diagnostics ?? []).flat()
                : [];
        }
        if (property?.types?.some(t => t.fieldType === "REPEATABLE_MAP") && typeof property.value === 'object' && property.value !== null && !Array.isArray(property.value)) {
            // For repeatable map, check diagnostics for each entry in the map
            return Object.values(property.value as Record<string, any>).map((val) => val?.diagnostics?.diagnostics ?? []).flat();
        }
        return property?.diagnostics?.diagnostics ?? [];
    });

const hasPropertyDiagnosticMessages = (nodeWithDiagnostics: FlowNode | null): boolean =>
    propertyDiagnostics(nodeWithDiagnostics).some((diagnostic) => Boolean(diagnostic?.message?.trim()));

// The node's diagnostics that no field shows; a field's own error is fixed from that field.
const nodeOnlyDiagnostics = (nodeWithDiagnostics: FlowNode | null): DiagnosticMessage[] => {
    const shownOnFields = new Set(propertyDiagnostics(nodeWithDiagnostics).map((diagnostic) => diagnostic.message));
    return (nodeWithDiagnostics?.diagnostics?.diagnostics ?? []).filter((diagnostic) => !shownOnFields.has(diagnostic.message));
};

// Statement-level errors (an empty `return;`) belong to the form's only expression field when it has one, so they
// show and get fixed there; anything else stays on the form. `keepOnly` limits them to errors already on screen.
const placeNodeDiagnostics = (fields: FormField[], nodeWithDiagnostics: FlowNode | null, keepOnly?: Set<string>) => {
    const nodeDiagnostics = nodeOnlyDiagnostics(nodeWithDiagnostics)
        .filter((diagnostic) => !keepOnly || keepOnly.has(diagnostic.message));
    const expressionFields = fields.filter((field) => !field.hidden && !field.advanced && field.editable !== false
        && field.types?.some((type) => EXPRESSION_FIELD_TYPES.has(type.fieldType)));
    if (nodeDiagnostics.length === 0 || expressionFields.length !== 1) {
        return { fields, formDiagnostics: nodeDiagnostics, shown: nodeDiagnostics };
    }
    const owner = expressionFields[0];
    return {
        fields: fields.map((field) => field === owner
            ? { ...field, diagnostics: [...(field.diagnostics ?? []), ...nodeDiagnostics] }
            : field),
        formDiagnostics: [] as DiagnosticMessage[],
        shown: nodeDiagnostics,
    };
};

type RepeatableMapEntry = {
    key: string;
    value: string;
};

const getRepeatableMapEntriesFromValue = (value: unknown): RepeatableMapEntry[] => {
    if (typeof value === "string") {
        return stringToRawObjectEntries(value);
    }

    if (value && typeof value === "object" && !Array.isArray(value)) {
        return Object.entries(value as Record<string, any>).map(([entryKey, entryValue]) => ({
            key: entryKey,
            value: typeof entryValue === "object" && entryValue !== null
                ? String((entryValue as any).value ?? "")
                : String(entryValue ?? "")
        }));
    }

    return [];
};

const getRepeatableMapDiagnosticsByKey = (value: unknown): Record<string, any> | undefined => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
        return value as Record<string, any>;
    }

    return undefined;
};

// Styled component for the action button description
const ActionButtonDescription = styled.div`
    font-size: var(--vscode-font-size);
    color: ${ThemeColors.ON_SURFACE_VARIANT};
    margin-bottom: 8px;
    line-height: 1.4;
`;

// Styled component for the action button container
const ActionButtonContainer = styled.div`
    display: flex;
    flex-direction: column;
    width: 100%;
`;

// Styled component for the action button
const StyledActionButton = styled(Button)`
    width: 100%;
    & > vscode-button {
        width: 100%;
    }
`;

const ActionButton = styled(Button)`
    display: flex;
    align-items: center;
    gap: 4px;
`;

const DiagnosticsActionContent = styled.span`
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    white-space: nowrap;
    width: 100%;
`;

export const BreadcrumbContainer = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 20px;
    background: ${ThemeColors.SURFACE_CONTAINER};
    border-bottom: 1px solid ${ThemeColors.OUTLINE_VARIANT};
`;

export const BreadcrumbItem = styled.span`
    color: ${ThemeColors.ON_SURFACE_VARIANT};
    font-size: var(--vscode-font-size);
    
    &:last-child {
        color: ${ThemeColors.ON_SURFACE};
        font-weight: 500;
    }
`;

export const BreadcrumbSeparator = styled.span`
    color: ${ThemeColors.ON_SURFACE_VARIANT};
    font-size: var(--vscode-font-size);
`;

// The seeded node holds only the form's properties; an empty value is the same however it is written.
const changesProperties = (seeded: FlowNode, saved: FlowNode) =>
    Object.entries(seeded.properties ?? {}).some(([key, property]) =>
        JSON.stringify(property?.value ?? "") !== JSON.stringify(saved.properties?.[key as keyof typeof saved.properties]?.value ?? ""));

const FlowNodeFormContent = forwardRef<FormHandle, FlowNodeFormProps>(function FlowNodeFormContent(props: FlowNodeFormProps, ref: React.ForwardedRef<FormHandle>) {
    const assistantName = useAssistantName();
    const {
        fileName,
        node,
        nodeFormTemplate,
        connections,
        clientName,
        targetLineRange: initialTargetLineRange,
        projectPath,
        showProgressIndicator,
        isGraphql,
        onSubmit,
        onInPlaceRenameChange,
        subPanelView,
        openSubPanel,
        updatedExpressionField,
        resetUpdatedExpressionField,
        disableSaveButton,
        actionButtonConfig,
        submitText,
        onSaveNewVariable,
        isInModal,
        scopeFieldAddon,
        onChange,
        injectedComponents,
        fieldPriority,
        footerActionButton,
        hideInfoBanner,
        customValidator,
    } = props;

    const { rpcClient } = useRpcContext();
    const assistTarget = useAssistTarget(rpcClient);

    // Renaming a configurable the connection uses across the project can make the connection's source longer or
    // shorter; the range it is saved at is then read again. A different range given to the form starts over from it.
    const [rangeAfterRename, setRangeAfterRename] = useState<{ from: LineRange; range: LineRange }>();
    const targetLineRange = rangeAfterRename && isSameLineRange(rangeAfterRename.from, initialTargetLineRange)
        ? rangeAfterRename.range
        : initialTargetLineRange;
    // While a configurable is renamed, the connection's source is changing under the form: saving it then would
    // write it over a range that is about to be stale, so the form isn't saved until the rename is done.
    const [renamingConfigurable, setRenamingConfigurable] = useState(false);
    const renamingConfigurableRef = useRef(false);
    // A rename changed the source but where the connection now is could not be read: saving stays blocked, since the
    // range the form has may no longer be the connection's.
    const [rangeUnresolved, setRangeUnresolved] = useState(false);
    const rangeUnresolvedRef = useRef(false);

    const [baseFields, setBaseFields] = useState<FormField[]>([]);
    const [formDiagnostics, setFormDiagnostics] = useState<DiagnosticMessage[]>([]);
    const [isAiUserAuthenticated, setIsAiUserAuthenticated] = useState(false);
    const formImportsRef = useRef<FormImports>({});

    // The in-place renames made in this form (IdentifierEditor). A rename edits the source at once,
    // so it moves the end of the node it names while targetLineRange keeps the range read at load;
    // a save with that range would leave part of the old declaration or cut into what follows
    // (#2830). Tracking targetLineRange lets the save move it by exactly the renames made after it
    // was read. A host that passes a freshly read range after a rename starts that range afresh.
    const renameLogRef = useRef<IdentifierRenameLog>();
    if (!renameLogRef.current) {
        renameLogRef.current = new IdentifierRenameLog();
    }
    // The object the log knows targetLineRange by: a host that rebuilds the range on every render keeps
    // the first one, so the renames made since still move it.
    // A range re-read after renaming a configurable (rangeAfterRename) starts afresh even over the same span.
    const trackedTargetLineRange = renameLogRef.current.trackHostRange(
        targetLineRange,
        !!rangeAfterRename && targetLineRange === rangeAfterRename.range
    );
    /** targetLineRange moved by the in-place renames made in this form since it was read. */
    const currentTargetLineRange = (): LineRange =>
        renameLogRef.current.current(trackedTargetLineRange) ?? targetLineRange;
    // A rename changed the source in a way the log could not follow (it got only the LS's edits, or an edit replaced
    // text across one of the node's ends): the moved range may not cover the node, and saving could overwrite what
    // follows it. Saving stays blocked until the form is opened again and reads the node afresh.
    const rangeTrusted = useTrustedRange(renameLogRef.current, trackedTargetLineRange);
    // Tells the host when an in-place rename of this form's is in flight (see onInPlaceRenameChange).
    const onInPlaceRenameChangeRef = useRef(onInPlaceRenameChange);
    onInPlaceRenameChangeRef.current = onInPlaceRenameChange;
    useEffect(() => {
        const log = renameLogRef.current;
        let renaming = false;
        return log.subscribe(() => {
            if (log.isRenaming() !== renaming) {
                renaming = log.isRenaming();
                onInPlaceRenameChangeRef.current?.(renaming);
            }
        });
    }, []);
    const saveBlocked = renamingConfigurable || rangeUnresolved || !rangeTrusted;
    const [typeEditorState, setTypeEditorState] = useState<FlowNodeTypeEditorState>({ isOpen: false, newTypeValue: "" });
    // The live editor of the type field that opened "Create New Type", so the created type lands in that field,
    // also when it sits inside a sub-form (a Data Waits entry) whose values live in a nested form.
    const typeHelperOnChangeRef = useRef<(newType: string, newCursorPosition: number) => void>();
    const [isTypeEditorOpen, setIsTypeEditorOpen] = useState<boolean>(false);
    const [editingTypeName, setEditingTypeName] = useState<string>("");
    const [visualizableField, setVisualizableField] = useState<VisualizableField>();
    const [recordTypeFields, setRecordTypeFields] = useState<RecordTypeField[]>([]);

    const fields = useMemo(() => {
        if (!props.fieldOverrides || baseFields.length === 0) {
            return baseFields;
        }
        return baseFields.map(field => {
            const override = props.fieldOverrides[field.key];
            if (override) {
                return { ...field, ...override };
            }
            return field;
        });
    }, [baseFields, props.fieldOverrides]);

    /* Expression editor related state and ref variables */
    const prevCompletionFetchText = useRef<string>("");
    const [completions, setCompletions] = useState<CompletionItem[]>([]);
    const completionsRef = useRef<CompletionItem[]>([]);
    // completionNow is not cancelled by a newer request, so only the newest response may publish.
    const completionsGate = useRef(createRequestGate()).current;
    const [filteredCompletions, setFilteredCompletions] = useState<CompletionItem[]>([]);
    const [types, setTypes] = useState<CompletionItem[]>([]);
    // The last fetched list, set only together with typesCacheKeyRef so the two always describe the same fetch.
    const typesRef = useRef<CompletionItem[]>([]);
    // What the cached types were fetched for (the constraint, and whether the search was narrowed to it): a field
    // fetching for anything else needs its own list.
    const typesCacheKeyRef = useRef<string | undefined>(undefined);
    // Only the latest type request publishes, so a slow one for an earlier field cannot replace a later one's types.
    const typesRequestGate = useRef(createRequestGate()).current;
    const [filteredTypes, setFilteredTypes] = useState<CompletionItem[]>([]);
    const expressionOffsetRef = useRef<number>(0); // To track the expression offset on adding import statements

    const [pendingConnectionPopup, setPendingConnectionPopup] = useState<{
        selectedConnector: AvailableNode;
        onSaved: (variableName: string) => void;
    } | null>(null);

    const handleRequestCreateConnection = (params: {
        selectedConnector: AvailableNode;
        onSaved: (variableName: string) => void;
    }) => {
        setPendingConnectionPopup(params);
    };

    const handleCloseConnectionPopup = (parent?: ParentPopupData) => {
        if (parent?.recentIdentifier && pendingConnectionPopup?.onSaved) {
            pendingConnectionPopup.onSaved(parent.recentIdentifier);
        }
        setPendingConnectionPopup(null);
    };

    useEffect(() => { completionsRef.current = completions; }, [completions]);

    const { addModal, closeModal, popModal } = useModalStack()

    const [selectedType, setSelectedType] = useState<ResolvedType | null>(null);

    const skipFormValidation = useMemo(() => {
        const isAgentNode = node && (
            isAgentCallNode(node.codedata.node) &&
            node.codedata.org === "ballerina" &&
            node.codedata.module === "ai" &&
            node.codedata.packageName === "ai" &&
            node.codedata.object === "Agent" &&
            node.codedata.symbol === "run"
        );
        const isDataMapperCreationNode = node && node.codedata.node === "DATA_MAPPER_CREATION";
        const isFunctionCreationNode = node && node.codedata.node === "FUNCTION_CREATION";

        return isAgentNode || isDataMapperCreationNode || isFunctionCreationNode;
    }, [node]);

    const importsCodedataRef = useRef<any>(null); // To store codeData for getVisualizableFields
    const formOpenedRef = useRef(false); // Tracks whether the expr:// form document has been opened (lazy)
    const typeResolutionId = useRef(0);
    // The type the expression's modes were last asked for; a lookup for any other type is stale.
    const requestedTypeName = useRef<string | undefined>(undefined);
    // The type the expression's Record mode was last built for
    const recordTypeName = useRef<string | undefined>(undefined);

    //stack for recursive type creation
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

    const replaceTop = (item: StackItem) => {
        if (stack.length === 0) return;
        setStack((prev) => {
            const newStack = [...prev];
            //preserve fieldIndex if exists
            if (newStack[newStack.length - 1].fieldIndex) {
                item.fieldIndex = newStack[newStack.length - 1].fieldIndex;
            }
            newStack[newStack.length - 1] = item;
            return newStack;
        });
    }

    // Each popup edits its own level, so the parent's edits never land on the type created from one of its fields.
    const levelEditorContext = (level: number) => ({
        stack, push: pushTypeStack, pop: popTypeStack, peek: peekTypeStack,
        replaceTop: (item: StackItem) => {
            setStack((prev) => prev.map((current, i) =>
                i === level ? { ...item, fieldIndex: item.fieldIndex ?? current.fieldIndex } : current));
        },
    });

    // Called when a popup opens, not only on close: the closing popup's editor can still write to the stack.
    const resetStack = () => {
        setStack([{ isDirty: false, type: undefined }]);
    }

    const setRefetchForCurrentModal = (shouldRefetch: boolean) => {
        setRefetchStates((prev) => {
            const newStates = [...prev];
            if (newStates.length > 0) {
                newStates[newStates.length - 1] = shouldRefetch;
            }
            return newStates;
        });
    };

    useEffect(() => {
        if (rpcClient) {
            // Set current theme
            rpcClient
                .getVisualizerRpcClient()
                .getThemeKind()
                .then((theme) => {
                    injectHighlightTheme(theme);
                });

            // Update highlight theme when theme changes
            rpcClient.onThemeChanged((theme) => {
                injectHighlightTheme(theme);
            });

            rpcClient.getAiPanelRpcClient().isUserAuthenticated()
                .then((isAuth) => {
                    setIsAiUserAuthenticated(isAuth);
                })
                .catch(() => {
                    setIsAiUserAuthenticated(false);
                });
        }
    }, [rpcClient]);

    useEffect(() => {
        if (showProgressIndicator) {
            return;
        }
        if (!node) {
            return;
        }

        if ((node.codedata.node === "VARIABLE" || node.codedata.node === "CONFIG_VARIABLE") &&
            node.properties?.type?.value &&
            (node.properties.type.value as string).length > 0) {
            handleValueTypeConstChange(node.properties.type.value as string);
        }
        if (node.codedata.node === "IF") {
            return;
        }
        formOpenedRef.current = false;
        initForm(node);

        return () => {
            if (formOpenedRef.current) {
                handleFormClose();
            }
        };
    }, [node, showProgressIndicator]);


    const handleFormOpen = () => {
        rpcClient
            .getBIDiagramRpcClient()
            .formDidOpen({ filePath: fileName })
            .then(() => {
                console.log(">>> Form opened");
            });
    };

    const handleFormClose = () => {
        rpcClient
            .getBIDiagramRpcClient()
            .formDidClose({ filePath: fileName })
            .then(() => {
                console.log(">>> Form closed");
            });
    };

    const ensureFormOpened = () => {
        if (!formOpenedRef.current) {
            formOpenedRef.current = true;
            handleFormOpen();
        }
    };

    // Sorts form fields based on the fieldPriority prop.
    //  Fields with lower priority numbers are rendered first.
    const sortFieldsByPriority = (fields: FormField[]): FormField[] => {
        if (!fieldPriority || Object.keys(fieldPriority).length === 0) {
            return fields;
        }

        return [...fields].sort((a, b) => {
            const priorityA = fieldPriority[a.key] ?? Number.MAX_SAFE_INTEGER;
            const priorityB = fieldPriority[b.key] ?? Number.MAX_SAFE_INTEGER;

            // If priorities are equal, maintain original order
            if (priorityA === priorityB) {
                return 0;
            }

            return priorityA - priorityB;
        });
    };

    const normalizeTextFields = (fields: FormField[]): FormField[] => {
        return fields.map((field) => {
            const primaryInputType = getPrimaryInputType(field.types);
            const isTextField = field.type === "TEXT" || primaryInputType?.fieldType === "TEXT";
            const normalizedLabel = `${field.metadata?.label ?? field.label ?? ""}`.toLowerCase();
            const isDescriptionField = normalizedLabel.includes("description") || normalizedLabel.includes("discription");

            if (isTextField && isDescriptionField) {
                return {
                    ...field,
                    type: "TEXTAREA",
                };
            }
            return field;
        });
    };

    const hideTypeDescriptionField = (fields: FormField[]): FormField[] => {
        return fields.map((field) => {
            if (field.key === "typeDescription") {
                return {
                    ...field,
                    hidden: true,
                };
            }
            return field;
        });
    };

    // The form assist rebuilds the form from the node it filled; a new node from outside starts over.
    const formValuesRef = useRef<FormValues>({});
    const [assistSeed, setAssistSeed] = useState<{ node: FlowNode; key: number }>();
    // The form Copilot rebuilds the form under a new key; the replaced form still reports a blur as it goes.
    const reseedsRef = useRef(0);
    const formReseeds = reseedsRef.current;
    useEffect(() => {
        setAssistSeed(undefined);
        formValuesRef.current = {};
    }, [node]);
    const trackFormValues = (_key: string, _value: unknown, allValues: FormValues) => { formValuesRef.current = allValues; };
    const reseedForm = (patched: FlowNode) => {
        // A check still running reads the values from before.
        diagnosticsRequestRef.current++;
        reseedsRef.current++;
        if (!CUSTOM_FORM_NODES.has(patched.codedata.node)) {
            initForm(patched);
        }
        setAssistSeed((seed) => ({ node: patched, key: (seed?.key ?? 0) + 1 }));
    };
    // The rebuilt form starts from the Copilot's values, so it holds no edits of its own until the user makes some.
    useReportUnsavedChanges(!!assistSeed && changesProperties(assistSeed.node, node));

    const initForm = (node: FlowNode) => {
        const formProperties = getFormProperties(node);
        let enrichedNodeProperties;
        if (nodeFormTemplate) {
            const formTemplateProperties = getFormProperties(nodeFormTemplate);
            enrichedNodeProperties = enrichFormTemplatePropertiesWithValues(formProperties, formTemplateProperties);
        }

        const nodeProperties = enrichedNodeProperties || formProperties;

        if (node.codedata.node === "WORKFLOW" && nodeProperties?.inputType) {
            const inputTypeProperty = nodeProperties.inputType;
            const typeModelName = (getPrimaryInputType(inputTypeProperty.types) as any)?.typeModel?.name;
            nodeProperties.inputType = {
                ...inputTypeProperty,
                editable: true,
                value: inputTypeProperty.value || typeModelName || "",
            };
        }

        // hide connection property if node is a REMOTE_ACTION_CALL or RESOURCE_ACTION_CALL node
        if (node.codedata.node === "REMOTE_ACTION_CALL" || node.codedata.node === "RESOURCE_ACTION_CALL") {
            if (enrichedNodeProperties?.connection) {
                enrichedNodeProperties.connection.optional = true;
            } else if (formProperties?.connection) {
                formProperties.connection.optional = true;
            }
        }

        if (node.codedata.node === "VARIABLE") {
            const codedata = importsCodedataRef.current || { symbol: formProperties?.type.value };
            rpcClient
                .getDataMapperRpcClient()
                .getVisualizableFields({ filePath: fileName, codedata })
                .then((res) => {
                    setVisualizableField(res.visualizableProperties);
                });
        }

        // Extract fields with typeMembers where kind is RECORD_TYPE
        const recordTypeFields = Object.entries(formProperties)
            .filter(([_, property]) => {
                const primaryInputType = getPrimaryInputType(property?.types);

                return primaryInputType?.typeMembers &&
                    primaryInputType?.typeMembers.some(member => member.kind === "RECORD_TYPE");
            })
            .map(([key, property]) => ({
                key,
                property,
                recordTypeMembers: getPrimaryInputType(property?.types)?.typeMembers.filter(member => member.kind === "RECORD_TYPE")
            }));

        setRecordTypeFields(recordTypeFields);

        // get node properties
        let fields = convertNodePropertiesToFormFields(nodeProperties, connections, clientName);

        if (node.codedata.node === "WORKFLOW") {
            fields = fields.map((field) => {
                if (field.key !== "inputType") {
                    return field;
                }
                return {
                    ...field,
                    editable: true,
                    isContextTypeSupported: true,
                };
            });
        }

        fields = normalizeTextFields(fields);
        fields = hideTypeDescriptionField(fields);
        if (node.codedata.node === "NEW_CONNECTION") {
            fields = withRecordModeOnly(fields, new Set(recordTypeFields.map((recordField) => recordField.key)));
        }

        const placed = placeNodeDiagnostics(sortFieldsByPriority(fields), node);
        shownNodeErrors.current = new Set(placed.shown.map((diagnostic) => diagnostic.message));
        setFormDiagnostics(placed.formDiagnostics);
        const sortedFields = placed.fields;
        // `Form` reports every field as changed on first render; the opening values must not count.
        retypedForRef.current = Object.fromEntries(sortedFields.map((field) => [field.key, field.value]));
        // A template still in flight for the node that was open belongs to that node, not this one.
        retypeRequest.current++;
        setBaseFields(sortedFields);
        formImportsRef.current = getImportsForFormFields(sortedFields);
        // An adoption still in flight belongs to the node that was open, whatever this one is.
        adoptRequestRef.current++;
        setAdoptingConfigurables(false);
        if (mayAdoptConfigurables(node, sortedFields)) {
            void adoptFieldConfigurables(node, sortedFields);
        }
    };

    const diagnosticsRequestRef = useRef(0);
    // Node-level errors on screen; a blur check of a half-filled form may only clear them, never add new ones.
    const shownNodeErrors = useRef(new Set<string>());
    // The newest check asked for, and the tail of the checks queued before it.
    const latestDiagnostics = useRef<{ form: string; result: Promise<FlowNode | null> }>();
    const diagnosticsQueue = useRef<Promise<unknown>>(Promise.resolve());

    const setDiagnosticsToFields = (data: FormValues, nodeWithDiagnostics: FlowNode, onBlur = false) => {
        const updatedFields = fields.map((field) => {
            const updatedField = { ...field };

            const isRepeatableList = field.types?.length === 1 && getPrimaryInputType(field.types)?.fieldType === "REPEATABLE_LIST";
            const selectedInputType = isRepeatableList ? getPrimaryInputType(field.types) : field.types?.find(t => t.selected);
            const isContainingRepeatableList = field.types?.some(t => t.fieldType === "REPEATABLE_LIST");
            const isContainingRepeatableMap = field.types?.some(t => t.fieldType === "REPEATABLE_MAP");


            const nodeProperties = nodeWithDiagnostics?.properties as any;
            let propertyDiagnostics: any = nodeProperties?.[field.key]?.diagnostics?.diagnostics;

            // Update value from current form data and update diagnostics
            if (data[field.key] !== undefined) {
                if ((isContainingRepeatableList || isContainingRepeatableMap) && data[field.key] === "") {
                    updatedField.value = "";
                }
                else if (isContainingRepeatableList && Array.isArray(nodeProperties?.[field.key]?.value)) {
                    if (selectedInputType?.fieldType === "REPEATABLE_LIST") {
                        let initialValues: string[];
                        if (typeof data[field.key] === 'string') {
                            initialValues = stringToRawArrayElements(data[field.key]);
                        } else {
                            // When the value is an array (from FormArrayEditor), extract values directly
                            initialValues = getArrayElementValues(data[field.key] as any[]);
                        }
                        const initialFields = initialValues.map((val, index) => {
                            const key = crypto.randomUUID();
                            return {
                                ...getArraySubFormFieldFromTypes(key, (selectedInputType as any).template.types as InputType[]),
                                value: val,
                                diagnostics: nodeProperties?.[field.key]?.value?.[index]?.diagnostics?.diagnostics ?? []
                            };
                        });
                        updatedField.value = initialFields;
                    }
                    else {
                        updatedField.value = data[field.key];
                        propertyDiagnostics = nodeProperties?.[field.key]?.value?.map((val: any) => val?.diagnostics?.diagnostics ?? []).flat() ?? [];
                    }
                }

                else if (isContainingRepeatableMap) {
                    // Diagnostics responses do not preserve a single map shape consistently.
                    // Optional maps may omit `value`, while populated maps can come back either
                    // as editor-friendly objects or as serialized source strings.
                    const repeatableMapDiagnostics = getRepeatableMapDiagnosticsByKey(nodeProperties?.[field.key]?.value);
                    if (selectedInputType?.fieldType === "REPEATABLE_MAP") {
                        const initialValues = getRepeatableMapEntriesFromValue(data[field.key]);
                        // Keep value as a Record to match processToOutputFormat shape expected by FormMapEditorNew
                        const outputRecord: Record<string, unknown> = {};
                        initialValues.forEach((val) => {
                            const key = crypto.randomUUID();
                            outputRecord[val.key] = {
                                ...getArraySubFormFieldFromTypes(key, (selectedInputType as any).template.types as InputType[]),
                                key: `mp-val-${key}`,
                                value: val.value,
                                diagnostics: repeatableMapDiagnostics?.[val.key]?.diagnostics?.diagnostics ?? []
                            };
                        });
                        updatedField.value = outputRecord;
                    }
                    else {
                        updatedField.value = data[field.key];
                    }
                }
                else {
                    updatedField.value = data[field.key];
                }
            }


            // If the field is a repeatable list, store a copy of collected diagnostics for each element in the root
            // level so that the exp mode also can show the diagnostics. Property-level diagnostics don't have a
            // `range`, so use a simple message-based dedupe and provide explicit typing to satisfy TypeScript.
            if (isRepeatableList && !(Array.isArray(propertyDiagnostics) && propertyDiagnostics.length > 0)) {
                const repeatableListValue = nodeProperties?.[field.key]?.value;
                const collectedDiagnostics = (
                    Array.isArray(repeatableListValue)
                        ? repeatableListValue.map((val: any) => val?.diagnostics?.diagnostics)
                        : []
                ).flat().filter(Boolean) as Array<{ message?: string; severity?: string }>;

                propertyDiagnostics = collectedDiagnostics.filter((d, i, arr) =>
                    arr.findIndex(x => x.message === d.message) === i
                );
            }

            if (isContainingRepeatableMap && !(Array.isArray(propertyDiagnostics) && propertyDiagnostics.length > 0)) {
                const collectedDiagnostics = Object.values(
                    getRepeatableMapDiagnosticsByKey(nodeProperties?.[field.key]?.value) ?? {}
                )
                    .map((value: any) => value?.diagnostics?.diagnostics)
                    .flat()
                    .filter(Boolean) as Array<{ message?: string; severity?: string }>;

                propertyDiagnostics = collectedDiagnostics.filter((d, i, arr) =>
                    arr.findIndex(x => x.message === d.message) === i
                );
            }

            if (propertyDiagnostics && Array.isArray(propertyDiagnostics)) {
                updatedField.diagnostics = propertyDiagnostics;
            } else {
                updatedField.diagnostics = [];
            }
            if (customValidator) {
                const customValidationMessage = customValidator(field.key, data[field.key], data);
                if (customValidationMessage) {
                    updatedField.diagnostics = [...updatedField.diagnostics, {
                        message: customValidationMessage,
                        severity: "ERROR"
                    }]
                }
            }
            return updatedField;
        });
        const placed = placeNodeDiagnostics(updatedFields, nodeWithDiagnostics, onBlur ? shownNodeErrors.current : undefined);
        shownNodeErrors.current = new Set(placed.shown.map((diagnostic) => diagnostic.message));
        setFormDiagnostics(placed.formDiagnostics);
        setBaseFields(placed.fields);
    }

    const handleOnSubmit = (data: FormValues, dirtyFields: any) => {
        // Not the values: a connection's can hold its configurables' values from Config.toml.
        console.log(">>> FlowNodeForm handleOnSubmit");
        if (renamingConfigurableRef.current || rangeUnresolvedRef.current
            || !renameLogRef.current.isTrusted(trackedTargetLineRange)) {
            return;
        }
        if (node && targetLineRange) {
            // A name still being typed is applied; one the user still has to settle (a rename across the project,
            // a name that isn't valid) is shown to them, and the connection is saved once they have.
            if (!fieldConfigurables.commitRename()) {
                return;
            }
            const updatedNode = mergeFormDataWithFlowNode(data, targetLineRange, dirtyFields);
            const editorConfig = data["editorConfig"];
            onSubmit(updatedNode, editorConfig, formImportsRef.current);
        }
    };

    const diagnosticsTargetRange = useMemo(
        () => node?.codedata?.lineRange || nodeFormTemplate?.codedata?.lineRange || targetLineRange,
        [node, nodeFormTemplate, targetLineRange]
    );

    const canFixFormDiagnostics = useMemo(
        () => formDiagnostics.length > 0 && !!diagnosticsTargetRange && !showProgressIndicator && isAiUserAuthenticated,
        [diagnosticsTargetRange, formDiagnostics, isAiUserAuthenticated, showProgressIndicator]
    );

    const formDiagnosticsFixTooltip = !isAiUserAuthenticated
        ? `You need to be logged into ${assistantName} to fix diagnostics`
        : !diagnosticsTargetRange
            ? "No source location available for diagnostics"
            : formDiagnostics.length === 0
                ? "No diagnostics found to fix"
                : undefined;

    const handleFixFormDiagnostics = useCallback(() => {
        if (!canFixFormDiagnostics || !diagnosticsTargetRange) {
            return;
        }

        const filePath = diagnosticsTargetRange.fileName || fileName;
        const fixPrompt = [
            "Fix the following diagnostics at this code location:",
            ...formDiagnostics.map((diagnostic, index) => `${index + 1}. [${diagnostic.severity}] ${diagnostic.message}`),
            "",
            "Apply the minimum required code changes to resolve these diagnostics.",
        ].join("\n");

        rpcClient.getAiPanelRpcClient().openAIPanel({
            type: "text",
            text: fixPrompt,
            planMode: false,
            codeContext: {
                type: "addition",
                position: {
                    line: diagnosticsTargetRange.startLine.line,
                    offset: diagnosticsTargetRange.startLine.offset,
                },
                filePath,
            },
            autoSubmit: true,
        });
    }, [canFixFormDiagnostics, diagnosticsTargetRange, fileName, formDiagnostics, rpcClient]);

    const buildValidationData = (data: FormValues): FormValues => {
        const expressionFieldKeys = fields
            .filter(field => field.types?.some(t => EXPRESSION_FIELD_TYPES.has(t.fieldType))).map(field => field.key);
        return {
            ...data,
            ...Object.fromEntries(
                expressionFieldKeys
                    .filter(key => typeof data[key] === "string")
                    .map(key => [key, deserializeForDiagnosticsAPI(data[key] as string)])
            ),
        };
    };

    const handleOnBlur = async (data: FormValues, dirtyFields: any) => {
        if (formReseeds !== reseedsRef.current) {
            return;
        }
        if (node && targetLineRange && !skipFormValidation) {
            const validationData = buildValidationData(data);

            const updatedNode = mergeFormDataWithFlowNode(validationData, targetLineRange, dirtyFields);
            const requestId = ++diagnosticsRequestRef.current;
            const nodeWithDiagnostics = await getFormWithDiagnostics(updatedNode);
            // No LS verdict: keep the diagnostics already shown rather than clearing them
            if (nodeWithDiagnostics && requestId === diagnosticsRequestRef.current) {
                setDiagnosticsToFields(data, nodeWithDiagnostics, true);
            }
        }
    };

    // The fields typed from a dropdown's choice take their type from the template for the new
    // choice; the last fetch wins when choices change faster than templates arrive.
    const retypeRequest = useRef(0);
    // The value each field was last seen holding, so a re-report of the same value does nothing.
    const retypedForRef = useRef<Record<string, unknown>>({});
    const retypeDependentFields = useCallback(async (fieldKey: string, value: unknown) => {
        // Only the forms that pick a workflow: elsewhere a dropdown holds something that is not a
        // symbol, and a template fetched for it would ask for one that does not exist.
        if (!node || !picksWorkflow(node.codedata?.node) || !fileName) {
            return;
        }
        // The dropdown check comes first: handleFormChange reports every field, and a bump from one
        // of the others would strand the fetch the dropdown's own change is waiting on.
        const changed = baseFields.find((field) => field.key === fieldKey);
        if (!changed?.types?.some((type) => type.fieldType === "SINGLE_SELECT")) {
            return;
        }
        // Captured before the await: initForm replaces the ref's object when another node opens,
        // and a late answer must not write this node's record into that one.
        const lastSeen = retypedForRef.current;
        const previous = lastSeen[fieldKey];
        if (!shouldRetype(lastSeen, fieldKey, value)) {
            // A value that is gone or unchanged must also strand any fetch still in flight for the
            // one before it, or its answer would retype fields for a workflow no longer chosen.
            retypeRequest.current++;
            return;
        }
        const request = ++retypeRequest.current;
        try {
            const response = await rpcClient.getBIDiagramRpcClient().getNodeTemplate({
                position: targetLineRange?.startLine,
                filePath: fileName,
                id: { ...node.codedata, symbol: value },
            });
            if (request !== retypeRequest.current || !response?.flowNode) {
                forgetRetype(lastSeen, fieldKey, value, previous);
                return;
            }
            const template = getFormProperties(response.flowNode) ?? {};
            setBaseFields((prev) => {
                const keys = dependentKeys(prev, template, fieldKey);
                return keys.length === 0 ? prev : retypeFieldsFromTemplate(prev, keys, template);
            });
        } catch (error) {
            forgetRetype(lastSeen, fieldKey, value, previous);
            console.error(">>> Failed to retype the fields that follow", fieldKey, error);
        }
    }, [baseFields, fileName, node?.codedata, rpcClient, targetLineRange]);

    // A connection's form, new or edited: whether it is one, the form's values as last typed (so a preview sees the
    // connection name), and what the user chose for the configurables of each record field, by field key.
    const isConnectionForm = makesConfigurables(node);
    // A new connection's required values start configurable; an existing one's literals stay unless the user says so.
    const isNewConnection = node?.codedata?.isNew === true;
    const latestFormValuesRef = useRef<FormValues | undefined>(undefined);
    const configurableChoicesRef = useRef<Record<string, ConnectionConfigurableChoices>>({});
    // Everything the record editor knows of each field's configurables, by field key.
    const fieldConfigurablesRef = useRef<Record<string, FieldConfigurables>>({});
    // A connection's record field shows its configurables' names, as saving will write it. The value each name
    // stands for is kept here, by field key then name, and put back wherever the name still is when the field's value
    // is used (saved, checked, opened in the record editor): an edit the user makes around the names keeps them.
    const configurableValuesRef = useRef<Record<string, Record<string, string>>>({});
    // The value the record editor last gave each field, so a slower preview of an older value is ignored.
    const latestRecordValueRef = useRef<Record<string, string>>({});
    // The latest record preview asked for each field, so an older one that answers last is ignored.
    const recordPreviewRequestRef = useRef<Record<string, number>>({});
    // Which opening of the record editor is current: a preview that answers once its editor closed changes nothing.
    const recordSessionRef = useRef(0);
    /**
     * Renames a configurable the connection already uses across the project, as soon as the user agrees, from the
     * record editor or a field of the form. Every value that uses it, in any field, then uses the new name, so saving
     * the connection keeps it; and the connection is saved where its source now is.
     */
    const renameConfigurable: RenameConfigurable = async ({ from, to, declaration }) => {
        // One rename at a time: each edits the source and reads the connection's range again after.
        if (renamingConfigurableRef.current) {
            return false;
        }
        renamingConfigurableRef.current = true;
        setRenamingConfigurable(true);
        try {
            const response = await rpcClient.getBIDiagramRpcClient().renameIdentifier({
                fileName: declaration.filePath,
                position: { line: declaration.line, character: declaration.offset },
                newName: to,
                // Its value in Config.toml goes with it, so it is shown under the new name when the form reopens.
                configurableName: from
            });
            if (!response?.renamed) {
                return false;
            }
            configurableChoicesRef.current = Object.fromEntries(Object.entries(configurableChoicesRef.current)
                .map(([key, choices]) => [key, renameConfigurableInChoices(choices, from, to)]));
            fieldConfigurablesRef.current = Object.fromEntries(Object.entries(fieldConfigurablesRef.current)
                .map(([key, choices]) => [key, renameConfigurableInChoices(choices, from, to)]));
            fieldConfigurables.applyRename(from, to);
            // A new connection has no source yet, so nothing moved under it.
            if (!isNewConnection) {
                await rereadConnectionRange();
            }
            return true;
        } finally {
            renamingConfigurableRef.current = false;
            setRenamingConfigurable(false);
        }
    };

    /**
     * Reads again where the connection is, after a rename across the project edited its source. Only the lookup is
     * tried again, a few times; if it never finds the connection, saving stays blocked.
     */
    const rereadConnectionRange = async () => {
        const from = initialTargetLineRange;
        for (let attempt = 0; attempt < RANGE_LOOKUP_ATTEMPTS; attempt++) {
            if (attempt > 0) {
                await new Promise((resolve) => setTimeout(resolve, RANGE_LOOKUP_RETRY_MS));
            }
            try {
                const { flowModel } = await rpcClient.getBIDiagramRpcClient().getModuleNodes();
                // An MCP toolkit is listed with the module's variables.
                const range = connectionRangeAfterRename(
                    [...(flowModel?.connections ?? []), ...(flowModel?.variables ?? [])], node);
                if (range) {
                    setRangeAfterRename({ from, range });
                    rangeUnresolvedRef.current = false;
                    setRangeUnresolved(false);
                    return;
                }
            } catch (error) {
                console.error(">>> Could not read where the connection is after renaming a configurable", error);
            }
        }
        rangeUnresolvedRef.current = true;
        setRangeUnresolved(true);
    };

    // The fields whose value is the argument itself (a Kafka consumer's bootstrap servers, say) make it configurable
    // with a line under the field, as the record editor does for a record's fields.
    const fieldConfigurables = useConnectionFieldConfigurables(isConnectionForm, () =>
        rpcClient.getBIDiagramRpcClient().getConnectionConfigurables({
            filePath: fileName,
            flowNode: mergeFormDataWithFlowNode({ ...(latestFormValuesRef.current ?? {}) }, targetLineRange)
        }),
        renameConfigurable,
        isNewConnection
    );
    // Opening an existing connection: its configurables' values are read before the form shows them.
    const [adoptingConfigurables, setAdoptingConfigurables] = useState(false);
    const adoptRequestRef = useRef(0);

    /**
     * Opening an existing connection: a field that uses a configurable shows its value from Config.toml, with "Make
     * configurable" checked under the configurable's name, as for a new connection.
     */
    const adoptFieldConfigurables = async (opened: FlowNode, openedFields: FormField[]) => {
        const requestId = ++adoptRequestRef.current;
        setAdoptingConfigurables(true);
        try {
            const response = await rpcClient.getBIDiagramRpcClient()
                .getConnectionConfigurables({ filePath: fileName, flowNode: opened });
            if (requestId !== adoptRequestRef.current) {
                return;
            }
            // The fields then keep showing the configurables they use, as the source has them.
            if (response?.errorMsg) {
                console.error(">>> Could not read the connection's configurables:", response.errorMsg);
                return;
            }
            const adopted = adoptExistingConfigurables(openedFields, response?.configurables);
            if (Object.keys(adopted.choices).length === 0) {
                return;
            }
            fieldConfigurables.adopt(adopted.choices, response);
            retypedForRef.current = Object.fromEntries(adopted.fields.map((field) => [field.key, field.value]));
            setBaseFields(adopted.fields);
        } catch (error) {
            console.error(">>> Could not read the connection's configurables", error);
        } finally {
            if (requestId === adoptRequestRef.current) {
                setAdoptingConfigurables(false);
            }
        }
    };

    /** A field's value with the configurable names it shows put back to the values they stand for. */
    const withConfigurableValues = (fieldKey: string, value: any): any => {
        const values = configurableValuesRef.current[fieldKey];
        return values && typeof value === "string" ? replaceIdentifiers(value, values) : value;
    };

    const handleFormChange = useCallback(
        (fieldKey: string, value: any, allValues: FormValues, isFieldDirty?: boolean) => {
            latestFormValuesRef.current = allValues;
            fieldConfigurables.schedulePreview(fieldKey);
            // Only a user edit clears the banner: values normalized on mount are reported too, but not as dirty
            if (isFieldDirty) {
                setFormDiagnostics(prev => prev.length > 0 ? [] : prev);
            }
            formValuesRef.current = allValues;
            void retypeDependentFields(fieldKey, value);
            // A record field may show the configurables' names in place of the values they stand for.
            onChange?.(fieldKey, withConfigurableValues(fieldKey, value), allValues);
        },
        [onChange, retypeDependentFields]
    );


    const mergeFormDataWithFlowNode = (data: FormValues, targetLineRange: LineRange, dirtyFields?: any): FlowNode => {
        const clonedNode = cloneDeep(node);

        // When a template is available, enrich the cloned node's properties with the
        // template's property structure before saving. This ensures that properties
        // with null values (e.g. the expression on a bare `return;`) are replaced with
        // fully-formed Property objects so that updateNodeProperties can set their values.
        if (nodeFormTemplate) {
            const formProperties = getFormProperties(clonedNode);
            const formTemplateProperties = getFormProperties(nodeFormTemplate);
            const enrichedProperties = enrichFormTemplatePropertiesWithValues(formProperties, formTemplateProperties);

            if (clonedNode.branches?.at(0)?.properties) {
                clonedNode.branches[0].properties = enrichedProperties;
            } else {
                clonedNode.properties = enrichedProperties;
            }
        }

        // Create updated node with new line range, moved by any in-place rename made since it was read
        const updatedNode = createNodeWithUpdatedLineRange(clonedNode, currentTargetLineRange());

        // assign to a existing variable
        // A field showing configurable names is saved with the values they stand for; saving declares the names.
        Object.keys(configurableValuesRef.current).forEach((key) => {
            if (key in data) {
                data[key] = withConfigurableValues(key, data[key]);
            }
        });
        const processedData = clearHiddenDependentValues(processFormData(data), baseFields);

        // Update node properties
        const nodeWithUpdatedProps = updateNodeWithProperties(clonedNode, updatedNode, processedData, formImportsRef.current, dirtyFields);

        // check all nodes and remove empty nodes
        return withConfigurableChoices(removeEmptyNodes(nodeWithUpdatedProps));
    };

    /**
     * A connection, new or edited, carries what the user chose for each field's configurables in that property's
     * codedata, which is where the language server reads them when it saves the connection.
     */
    const withConfigurableChoices = (flowNode: FlowNode, overrides?: Record<string, ConnectionConfigurableChoices>): FlowNode => {
        const choicesByKey = { ...configurableChoicesRef.current, ...overrides };
        if (!isConnectionForm || !flowNode?.properties) {
            return flowNode;
        }
        const properties = { ...flowNode.properties } as NodeProperties;
        Object.entries(properties).forEach(([key, property]) => {
            const recordChoices = choicesByKey[key];
            const own = property ? fieldConfigurables.choiceFor(key, property) : null;
            // Nothing chosen for the property: it carries no choices, so the language server leaves it as it is.
            if (!property || ((!recordChoices || Object.keys(recordChoices).length === 0) && own === null)) {
                return;
            }
            const choices = { ...recordChoices, ...(own ? { [OWN_VALUE_PATH]: own } : {}) };
            properties[key as NodePropertyKey] = {
                ...property,
                codedata: {
                    ...property.codedata,
                    data: { ...property.codedata?.data, [CONNECTION_CONFIGURABLES_DATA_KEY]: choices as any }
                }
            };
        });
        return { ...flowNode, properties };
    };

    /** Lets the record editor of a connection's field make its values configurable; nothing for other forms. */
    const recordConfigurablesFor = (fieldKey: string): RecordConfigurablesSupport | undefined => {
        if (!isConnectionForm) {
            return undefined;
        }
        return {
            initialChoices: fieldConfigurablesRef.current[fieldKey] ?? {},
            onChoicesChange: (choices, all) => {
                configurableChoicesRef.current = { ...configurableChoicesRef.current, [fieldKey]: choices };
                fieldConfigurablesRef.current = { ...fieldConfigurablesRef.current, [fieldKey]: all };
            },
            rename: renameConfigurable,
            newConnection: isNewConnection,
            preview: async (recordValue, choices) => {
                const values = { ...(latestFormValuesRef.current ?? {}), [fieldKey]: recordValue };
                const flowNode = withConfigurableChoices(
                    mergeFormDataWithFlowNode(values, targetLineRange), { [fieldKey]: choices });
                const requestId = (recordPreviewRequestRef.current[fieldKey] ?? 0) + 1;
                recordPreviewRequestRef.current[fieldKey] = requestId;
                const session = recordSessionRef.current;
                const response = await rpcClient.getBIDiagramRpcClient()
                    .getConnectionConfigurables({ filePath: fileName, flowNode });
                const shown = response?.arguments?.[fieldKey];
                const onChangeCallback = recordConfigPageState.onChangeCallback;
                // Only a preview of the choices the connection saves with says what the field shows: one asked with
                // other choices (the editor reading the configurables in use as it opens) is a query, and changes
                // nothing here.
                const current = configurableChoicesRef.current[fieldKey];
                if (current !== undefined && isEqual(choices, current)
                    && requestId === recordPreviewRequestRef.current[fieldKey] && session === recordSessionRef.current
                    && shown !== undefined
                    && recordValue === latestRecordValueRef.current[fieldKey] && onChangeCallback) {
                    // The field shows the names only when each can be put back to its value; else it keeps the values.
                    const values = shown === recordValue ? undefined : configurableValuesShown(recordValue, shown);
                    if (values) {
                        configurableValuesRef.current[fieldKey] = values;
                        onChangeCallback(shown);
                    } else {
                        delete configurableValuesRef.current[fieldKey];
                    }
                }
                return response;
            }
        };
    };

    const handleOpenView = async (location: VisualizerLocation) => {
        const context: VisualizerLocation = {
            documentUri: location.documentUri,
            position: location.position,
        };
        await rpcClient.getVisualizerRpcClient().openView({ type: EVENT_TYPE.OPEN_VIEW, location: context });
    };

    const handleOpenTypeEditor = (isOpen: boolean, f: FormValues, editingField?: FormField, newType?: string | NodeProperties) => {
        // Get f.value and assign that value to field value
        const updatedFields = fields.map((field) => {
            const updatedField = { ...field };
            if (f[field.key]) {
                updatedField.value = f[field.key];
            }
            return updatedField;
        });
        setBaseFields(updatedFields);
        const newTypeValue = typeof newType === 'string' ? newType : f[editingField?.key];
        typeHelperOnChangeRef.current = undefined;
        resetStack();
        setTypeEditorState({ isOpen, fieldKey: editingField?.key, newTypeValue, typedesc: takesTypedesc(editingField?.types) });
    };

    const handleOpenFormTypeEditor = (open: boolean, typeName?: string, editingField?: FormField) => {
        typeHelperOnChangeRef.current = undefined;
        setTypeEditorState((prevState) => ({
            ...prevState,
            fieldKey: editingField?.key,
            newTypeValue: typeName || "",
            typedesc: takesTypedesc(editingField?.types),
        }));
        setIsTypeEditorOpen(open);
        setEditingTypeName(typeName || "");
    };

    const handleTypeEditorClose = () => {
        setIsTypeEditorOpen(false);
        setEditingTypeName("");
    };

    const handleTypeEditorStateChange = (state: boolean) => {
        if (!state) {
            if (stack.length > 1) {
                popTypeStack();
                return;
            }
            resetStack();
            typeHelperOnChangeRef.current = undefined;
        }
        setTypeEditorState({ ...typeEditorState, isOpen: state });
    }

    const handleUpdateImports = (key: string, imports: Imports, codedata?: CodeData) => {
        importsCodedataRef.current = codedata;
        formImportsRef.current = mergeFormImports(formImportsRef.current, key, imports);
    }

    const handleTypeCreated = (type: Type | string, imports?: Imports) => {
        const typeName = typeof type === "string" ? type : type?.name;
        if (typeName) {
            const targetFieldKey = typeEditorState.fieldKey || "type";
            const updatedFields = fields.map((field) => {
                if (field.key === targetFieldKey) {
                    return { ...field, value: typeName };
                }
                return field;
            });
            setBaseFields(updatedFields);
            if (imports) {
                handleUpdateImports(targetFieldKey, imports);
            }
        }
        // handleTypeEditorClose();
    };

    /* Expression editor related functions */
    const handleExpressionEditorCancel = () => {
        // Drop a type request still waiting out its debounce too: it would otherwise take a fresh token when it
        // fires and publish types for a field that has closed.
        debouncedGetVisibleTypesRef.current?.cancel();
        typesRequestGate.invalidate();
        setFilteredCompletions([]);
        setCompletions([]);
        setFilteredTypes([]);
    };

    // Fetches completions for an expression, publishes them to the editor, and returns them.
    const fetchCompletions = useCallback(
        async (
            value: string,
            property: ExpressionProperty,
            offset: number,
            triggerCharacter?: string
        ) => {
            const request = completionsGate.begin();
            let expressionCompletions: CompletionItem[] = [];
            const { parentContent, currentContent } = value
                .slice(0, offset)
                .match(EXPRESSION_EXTRACTION_REGEX)?.groups ?? {};
            const cachedCompletions = completionsRef.current;
            if (
                cachedCompletions.length > 0 &&
                !triggerCharacter &&
                parentContent !== undefined &&
                parentContent === prevCompletionFetchText.current
            ) {
                expressionCompletions = cachedCompletions
                    .filter((completion) => {
                        const lowerCaseText = currentContent.toLowerCase();
                        const lowerCaseLabel = completion.label.toLowerCase();

                        return lowerCaseLabel.includes(lowerCaseText);
                    })
                    .sort((a, b) => a.sortText.localeCompare(b.sortText));
            } else {
                const { lineOffset, charOffset } = calculateExpressionOffsets(value, offset);
                let completions = await rpcClient.getBIDiagramRpcClient().getExpressionCompletionsNow({
                    filePath: fileName,
                    context: {
                        expression: value,
                        startLine: updateLineRange(targetLineRange, expressionOffsetRef.current).startLine,
                        lineOffset: lineOffset,
                        offset: charOffset,
                        codedata: node.codedata,
                        property: property
                    },
                    completionContext: {
                        triggerKind: triggerCharacter ? 2 : 1,
                        triggerCharacter: triggerCharacter as TriggerCharacter
                    }
                });

                // Convert completions to the ExpressionEditor format
                let convertedCompletions: CompletionItem[] = [];
                completions?.forEach((completion) => {
                    if (completion.detail) {
                        // HACK: Currently, completion with additional edits apart from imports are not supported
                        // Completions that modify the expression itself (ex: member access)
                        convertedCompletions.push(convertBalCompletion(completion));
                    }
                });
                if (!completionsGate.isCurrent(request)) {
                    return convertedCompletions;
                }
                setCompletions(convertedCompletions);

                if (triggerCharacter) {
                    expressionCompletions = convertedCompletions;
                } else {
                    expressionCompletions = convertedCompletions
                        .filter((completion) => {
                            const lowerCaseText = currentContent.toLowerCase();
                            const lowerCaseLabel = completion.label.toLowerCase();

                            return lowerCaseLabel.includes(lowerCaseText);
                        })
                        .sort((a, b) => a.sortText.localeCompare(b.sortText));
                }
            }

            prevCompletionFetchText.current = parentContent ?? "";
            setFilteredCompletions(expressionCompletions);
            return expressionCompletions;
        },
        [rpcClient, fileName, targetLineRange, node]
    );

    const debouncedRetrieveCompletions = useMemo(
        // The first keystroke fetches at once; keystrokes after it are coalesced.
        () => debounce(fetchCompletions, 250, { leading: true }),
        [fetchCompletions]
    );

    const handleRetrieveCompletions = useCallback(
        async (
            value: string,
            property: ExpressionProperty,
            offset: number,
            triggerCharacter?: string
        ) => {
            await debouncedRetrieveCompletions(value, property, offset, triggerCharacter);

            if (triggerCharacter) {
                await debouncedRetrieveCompletions.flush();
            }
        },
        [debouncedRetrieveCompletions]
    );

    // The helper pane's field requests return their own response, so they bypass the shared debouncer:
    // its flush() runs, and returns, whichever call was queued last. A queued call is dropped, as flush() would.
    const retrieveCompletionsWithResult = useCallback(
        async (
            value: string,
            property: ExpressionProperty,
            offset: number,
            triggerCharacter?: string
        ): Promise<CompletionItem[] | undefined> => {
            if (!triggerCharacter) {
                await handleRetrieveCompletions(value, property, offset);
                return undefined;
            }
            debouncedRetrieveCompletions.cancel();
            return fetchCompletions(value, property, offset, triggerCharacter);
        },
        [handleRetrieveCompletions, debouncedRetrieveCompletions, fetchCompletions]
    );

    const debouncedGetVisibleTypes = useCallback(
        debounce(
            async (
                value: string,
                cursorPosition: number,
                fetchReferenceTypes: boolean,
                valueTypeConstraint?: string,
                typedescConstraint?: string,
                typedescValue?: boolean
            ) => {
                const requestToken = typesRequestGate.begin();
                // A typedesc lists only the types it can name, so it never shares a list with another type field.
                const cacheKey = `${valueTypeConstraint ?? ""}|${typedescConstraint ?? ""}|${typedescValue ? "typedesc" : ""}`;
                let visibleTypes: CompletionItem[] = typesCacheKeyRef.current === cacheKey ? typesRef.current : [];
                if (!visibleTypes.length) {
                    const searchResponse = await rpcClient.getBIDiagramRpcClient().search({
                        filePath: fileName,
                        position: targetLineRange,
                        queryMap: {
                            q: '',
                            offset: 0,
                            limit: 1000
                        },
                        searchKind: 'TYPE'
                    });

                    const basicTypes = await rpcClient.getBIDiagramRpcClient().getVisibleTypes({
                        filePath: fileName,
                        position: updateLineRange(targetLineRange, expressionOffsetRef.current).startLine,
                        ...(valueTypeConstraint && { typeConstraint: valueTypeConstraint }),
                        ...(typedescValue && { typedescValue: true })
                    });
                    // Only a typedesc field narrows the search to its constraint. Other type fields keep every type
                    // of the module, as their constraint only ever narrowed the builtin types.
                    const searchCategories = typedescConstraint
                        ? restrictCurrentModuleTypes(searchResponse.categories, getUserDefinedTypeNames(basicTypes))
                        : searchResponse.categories;

                    const rawAllItems = searchCategories.flatMap(category =>
                        category.items.flatMap(item => {
                            if ('codedata' in item) {
                                return [item];
                            } else if ('items' in item) {
                                return item.items;
                            }
                            return [];
                        })
                    );

                    // Deduplicate search items by org+module+symbol to avoid showing the same
                    // type multiple times when it appears in both "Current Integration" and "Imported" categories
                    const seenKeys = new Set<string>();
                    const allItems = rawAllItems.filter(Boolean).filter(item => {
                        const cd = (item as { codedata?: CodeData }).codedata;
                        const key =
                            cd?.org && cd?.module && cd?.symbol
                                ? `${cd.org}:${cd.module}:${cd.symbol}`
                                : item?.metadata?.label;

                        if (!key) {
                            return true;
                        }
                        if (seenKeys.has(key)) return false;
                        seenKeys.add(key);
                        return true;
                    });

                    const isFetchingTypesForDM = valueTypeConstraint === "json";
                    const visibleSearchTypes = convertItemsToCompletionItems(allItems);
                    // Filter out basic types already covered by search results to avoid duplicates
                    const searchLabels = new Set(visibleSearchTypes.map(t => t.label));
                    const visibleBasicTypes = convertToVisibleTypes(basicTypes, isFetchingTypesForDM)
                        .filter(t => !searchLabels.has(t.label));
                    visibleTypes = [...visibleSearchTypes, ...visibleBasicTypes];
                    // The list is cached under the key it was fetched for even when a later request has taken over,
                    // so a field asking for the same key again reuses it.
                    typesRef.current = visibleTypes;
                    typesCacheKeyRef.current = cacheKey;
                }
                // Only the latest request publishes, from the cache as well as from a fetch: a stale fetch may have
                // cached its list without publishing it, so the published types can belong to another key.
                if (!typesRequestGate.isCurrent(requestToken)) {
                    return;
                }
                setTypes(visibleTypes);

                if (!fetchReferenceTypes) {
                    const effectiveText = getTypeCompletionSearchText(value, cursorPosition);
                    let filteredTypes = visibleTypes.filter((type) => {
                        const lowerCaseText = effectiveText.toLowerCase();
                        const lowerCaseLabel = type.label.toLowerCase();

                        return lowerCaseLabel.includes(lowerCaseText);
                    });
                    setFilteredTypes(filteredTypes);
                }
            },
            250
        ),
        [rpcClient, fileName, targetLineRange]
    );

    const handleGetVisibleTypes = useCallback(
        async (value: string, cursorPosition: number, fetchReferenceTypes?: boolean, types?: InputType[]) => {
            await debouncedGetVisibleTypes(value, cursorPosition, fetchReferenceTypes,
                getPrimaryInputType(types)?.ballerinaType, getTypedescConstraint(types), isTypedescField(types));
        },
        [debouncedGetVisibleTypes]
    );

    const debouncedRetrieveCompletionsRef = useRef(debouncedRetrieveCompletions);
    const debouncedGetVisibleTypesRef = useRef(debouncedGetVisibleTypes);
    useEffect(() => {
        debouncedRetrieveCompletionsRef.current = debouncedRetrieveCompletions;
    }, [debouncedRetrieveCompletions]);
    useEffect(() => {
        debouncedGetVisibleTypesRef.current = debouncedGetVisibleTypes;
    }, [debouncedGetVisibleTypes]);
    useEffect(() => () => {
        debouncedRetrieveCompletionsRef.current.cancel();
        debouncedGetVisibleTypesRef.current.cancel();
    }, []);

    const extractArgsFromFunction = async (value: string, property: ExpressionProperty, cursorPosition: number) => {
        const { lineOffset, charOffset } = calculateExpressionOffsets(value, cursorPosition);
        // Merge the latest imports from formImportsRef to avoid stale field.imports when a
        // helper pane item is selected (formImportsRef is updated synchronously before onChange
        // fires, but the field prop hasn't re-rendered yet with the new imports).
        const latestImports = Object.values(formImportsRef.current).reduce<Imports>(
            (acc, fieldImports) => ({ ...acc, ...fieldImports }),
            {}
        );
        const signatureHelp = await rpcClient.getBIDiagramRpcClient().getSignatureHelp({
            filePath: fileName,
            context: {
                expression: value,
                startLine: updateLineRange(targetLineRange, expressionOffsetRef.current).startLine,
                lineOffset: lineOffset,
                offset: charOffset,
                codedata: node.codedata,
                property: { ...property, imports: { ...(property.imports || {}), ...latestImports } },
            },
            signatureHelpContext: {
                isRetrigger: false,
                triggerKind: 1,
            },
        });

        return await convertToFnSignature(signatureHelp);
    };

    const requestFormDiagnostics = async (node: FlowNode, nodeToProcess: FlowNode): Promise<FlowNode | null> => {
        try {
            const response = await rpcClient.getBIDiagramRpcClient().getFormDiagnostics({
                flowNode: nodeToProcess,
                filePath: fileName
            });
            // No LS verdict: the node passed in still carries the diagnostics it opened with
            return (response.flowNode as FlowNode) ?? null;
        } catch (error) {
            console.error(">>> Error getting form diagnostics", error);
            return null;
        }
    };

    // One check at a time: an unchanged form shares the running check; an overtaken check is skipped unless a save needs it.
    const getFormWithDiagnostics = (node: FlowNode, ownValues = false): Promise<FlowNode | null> => {
        // Update node with new line range only for creation forms (not edit forms)
        const nodeToProcess = props.editForm
            ? node
            : createNodeWithUpdatedLineRange(node, currentTargetLineRange());
        const form = JSON.stringify(nodeToProcess);
        if (latestDiagnostics.current?.form === form) {
            return latestDiagnostics.current.result;
        }
        const turn = diagnosticsQueue.current.then<FlowNode | null | typeof SUPERSEDED>(() =>
            ownValues || latestDiagnostics.current?.form === form ? requestFormDiagnostics(node, nodeToProcess) : SUPERSEDED
        );
        diagnosticsQueue.current = turn;
        const check = {
            form,
            result: turn.then((result) => (result === SUPERSEDED ? latestDiagnostics.current!.result : result))
        };
        latestDiagnostics.current = check;
        // A settled answer goes stale when other code changes, so only a running check is shared.
        check.result.finally(() => {
            if (latestDiagnostics.current === check) {
                latestDiagnostics.current = undefined;
            }
        });
        return check.result;
    };

    const hasNodeErrorMessages = (nodeWithDiagnostics: FlowNode | null): boolean =>
        (nodeWithDiagnostics?.diagnostics?.diagnostics ?? []).some(
            (diagnostic) => diagnostic?.severity === "ERROR" && Boolean(diagnostic?.message?.trim())
        );

    const handleFormValidation = async (data: FormValues, dirtyFields?: any): Promise<boolean> => {
        // A task naming nobody is refused when the source is generated, which is after the save has
        // left the panel. Catching it here keeps the panel open with what was typed.
        //
        // Reported as a notification rather than a field diagnostic: a diagnostic seeds the form's
        // own error state, which disables Save and is cleared only when the fields are rebuilt —
        // and the only thing that rebuilds them is a validation pass the disabled button can no
        // longer start. The panel would be stuck holding a message about a field the person had
        // already fixed.
        const audienceError = validateWorkflowAudience(data, node?.codedata?.node);
        if (audienceError) {
            rpcClient.getCommonRpcClient().showErrorMessage({ message: audienceError.message });
            return false;
        }
        if (node && targetLineRange && !skipFormValidation) {
            const validationData = buildValidationData(data);
            const updatedNode = mergeFormDataWithFlowNode(validationData, targetLineRange, dirtyFields);
            const requestId = ++diagnosticsRequestRef.current;
            const nodeWithDiagnostics = await getFormWithDiagnostics(updatedNode, true);
            // No LS verdict: keep the diagnostics already shown rather than clearing them
            if (nodeWithDiagnostics && requestId === diagnosticsRequestRef.current) {
                setDiagnosticsToFields(data, nodeWithDiagnostics);
            }

            // HACK: Ignore top-level hasDiagnostics when LS sends no diagnostic message. Node-level errors also block,
            // since a call-wide error sits only on the node and the banner or the only expression field shows it.
            if (nodeWithDiagnostics?.diagnostics?.hasDiagnostics &&
                (hasPropertyDiagnosticMessages(nodeWithDiagnostics) || hasNodeErrorMessages(nodeWithDiagnostics))) {
                return false
            }
        }
        return true;
    };

    // Debounced per field: with one shared debounce, a check for another field replaced a pending check, so
    // an edit in one field could leave another field's invalid value unchecked and saveable.
    const handleExpressionFormDiagnostics = useCallback(
        debounceByKey(
            async (
                showDiagnostics: boolean,
                expression: string,
                key: string,
                property: ExpressionProperty,
                setDiagnosticsInfo: (diagnostics: FormDiagnostics) => void,
                isVariableNode?: boolean,
                variableType?: string
            ) => {
                if (!showDiagnostics) {
                    setDiagnosticsInfo({ key, diagnostics: [] });
                    return;
                }

                // Add form imports
                const existingImports = property.imports ?? undefined;
                const newImports = formImportsRef.current[key];
                const mergedImports = newImports
                    ? { ...(existingImports || {}), ...newImports }
                    : existingImports;
                const types = withDeclaredType(property.types, isVariableNode && key === "expression", variableType);
                const updatedProperty = mergedImports !== undefined
                    ? { ...property, imports: mergedImports, types }
                    : { ...property, types };

                try {
                    const response = await rpcClient.getBIDiagramRpcClient().getExpressionDiagnostics({
                        filePath: fileName,
                        context: {
                            expression: deserializeForDiagnosticsAPI(expression),
                            startLine: updateLineRange(targetLineRange, expressionOffsetRef.current).startLine,
                            lineOffset: 0,
                            offset: 0,
                            codedata: node.codedata,
                            property: updatedProperty,
                            fieldKey: key,
                        },
                    });

                    let uniqueDiagnostics = removeDuplicateDiagnostics(response.diagnostics);

                    // HACK: filter unknown module and undefined type diagnostics for local connections
                    uniqueDiagnostics = filterUnsupportedDiagnostics(uniqueDiagnostics);

                    setDiagnosticsInfo({ key, diagnostics: uniqueDiagnostics });
                } catch (error) {
                    // No verdict if the LS call fails: the form keeps the diagnostics the field arrived with
                    console.error(">>> Error getting expression diagnostics", error);
                    setDiagnosticsInfo({ key, diagnostics: [], checkFailed: true });
                }

            },
            (_showDiagnostics: boolean, _expression: string, key: string, _property: ExpressionProperty, _setDiagnosticsInfo: (diagnostics: FormDiagnostics) => void) => key,
            250
        ),
        [rpcClient, fileName, targetLineRange, node, formImportsRef.current]
    );

    const handleAssistExpression = useCallback((input: AssistInput) => {
        ensureFormOpened();
        return assistExpressionInForm(rpcClient, {
            fileName,
            startLine: updateLineRange(targetLineRange, expressionOffsetRef.current).startLine,
            codedata: node.codedata,
            imports: formImportsRef.current[input.key],
        }, input, assistTarget.agent);
    }, [rpcClient, fileName, targetLineRange, node, assistTarget.agent]);

    const handleCompletionItemSelect = async (
        value: string,
        fieldKey: string,
        additionalTextEdits?: TextEdit[]
    ) => {
        if (additionalTextEdits?.[0]?.newText) {
            const response = await rpcClient.getBIDiagramRpcClient().updateImports({
                filePath: fileName,
                importStatement: additionalTextEdits[0].newText,
            });
            expressionOffsetRef.current += response.importStatementOffset;

            if (response.prefix && response.moduleId) {
                const importStatement = {
                    [response.prefix]: response.moduleId
                }
                handleUpdateImports(fieldKey, importStatement);
            }
        }
        debouncedRetrieveCompletions.cancel();
        debouncedGetVisibleTypes.cancel();
        handleExpressionEditorCancel();
    };

    const handleExpressionEditorBlur = () => {
        handleExpressionEditorCancel();
    };

    // A type made or picked for a typedesc argument is a value passed to the call, not the form's own type: it must
    // not become the selected type that other fields' helpers prefill from.
    const isEditingTypedescField = () => !!typeEditorState.typedesc;

    const onTypeChange = async (type: Type, outermost = true) => {
        if (type.codedata.node === "RECORD" && !isEditingTypedescField()) {
            handleSelectedTypeChange(convertRecordTypeToCompletionItem(type));
        }
        // A type made inside another belongs to that type's field; the form's field takes the outermost one.
        if (!outermost) {
            return;
        }
        const writeToEditor = typeHelperOnChangeRef.current;
        if (writeToEditor) {
            // A dirty field keeps its value over a base-field update, so the type goes through the field's editor.
            typeHelperOnChangeRef.current = undefined;
            writeToEditor(type.name, type.name.length);
            return;
        }
        const updatedFields = fields.map((field) => {
            if (field.key === typeEditorState.fieldKey) {
                return { ...field, value: type.name };
            }
            return field;
        });
        setBaseFields(updatedFields);
    };

    const handleValueTypeConstChange = async (valueTypeConstraint: string) => {
        requestedTypeName.current = valueTypeConstraint;
        // A lookup the form opened with can land after the user picked another type, whose modes it must not replace.
        const isStale = () => requestedTypeName.current !== valueTypeConstraint;
        const newTypes = await rpcClient.getBIDiagramRpcClient().getVisibleTypes({
            filePath: fileName,
            position: updateLineRange(targetLineRange, expressionOffsetRef.current).startLine
        });
        if (isStale()) {
            return;
        }
        const matchedReferenceType = newTypes.find(t => t.label === valueTypeConstraint);
        if (matchedReferenceType) {
            updateRecordTypeFields({
                value: matchedReferenceType.insertText,
                name: matchedReferenceType.label,
                labelDetails: matchedReferenceType.labelDetails,
            }, valueTypeConstraint)
            return;
        }
        const type = await searchImportedTypeByName(valueTypeConstraint);
        if (isStale()) {
            return;
        }
        if (!type) {
            // An unlisted type (int?, int[], map<string>) can still have input modes of its own
            const typeWithModes = toTypeWithModes(valueTypeConstraint);
            if (typeWithModes) {
                updateRecordTypeFields(typeWithModes, valueTypeConstraint);
            }
            return;
        }

        updateRecordTypeFields({
            value: type.name,
            name: type.name,
            codeData: type.codedata,
            labelDetails: type.labelDetails,
        }, valueTypeConstraint);
    }

    const handleGetHelperPane = (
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
        defaultTypes?: InputType[],
        inputMode?: InputMode,
    ) => {
        const handleHelperPaneClose = () => {
            debouncedRetrieveCompletions.cancel();
            changeHelperPaneState(false);
            handleExpressionEditorCancel();
        }

        return getHelperPaneNew({
            fieldKey: fieldKey,
            fileName: fileName,
            targetLineRange: updateLineRange(targetLineRange, expressionOffsetRef.current),
            anchorRef: anchorRef,
            onClose: handleHelperPaneClose,
            defaultValue: defaultValue,
            currentValue: value,
            onChange: onChange,
            helperPaneHeight: helperPaneHeight,
            recordTypeField: recordTypeField,
            isAssignIdentifier: isAssignIdentifier,
            updateImports: handleUpdateImports,
            completions: completions,
            projectPath: projectPath,
            onSaveNewVariable: onSaveNewVariable,
            selectedType: selectedType,
            filteredCompletions: filteredCompletions,
            isInModal: isInModal,
            types: defaultTypes,
            handleRetrieveCompletions: retrieveCompletionsWithResult,
            inputMode: inputMode,
            devantExpressionEditor: props.devantExpressionEditor,
        });
    };

    const handleGetTypeHelper = (
        fieldKey: string,
        types: InputType[],
        typeBrowserRef: RefObject<HTMLDivElement>,
        currentType: string,
        currentCursorPosition: number,
        typeHelperState: boolean,
        onChange: (newType: string, newCursorPosition: number) => void,
        changeHelperPaneState: (isOpen: boolean) => void,
        typeHelperHeight: HelperPaneHeight,
        onTypeCreate: () => void,
        exprRef?: RefObject<FormExpressionEditorRef>,
    ) => {
        const formField = fields.find(f => f.key === fieldKey);
        const handleCreateNewType = (typeName: string) => {
            typeHelperOnChangeRef.current = onChange;
            onTypeCreate();
            resetStack();
            setTypeEditorState({ isOpen: true, newTypeValue: typeName, fieldKey: fieldKey, typedesc: takesTypedesc(types) });
        }

        const handleCloseCompletions = () => {
            debouncedGetVisibleTypes.cancel();
            handleExpressionEditorCancel();
        }

        const typeHelperContext = TypeHelperContext.HTTP_STATUS_CODE;

        return getTypeHelper({
            fieldKey: fieldKey,
            types: types,
            typeBrowserRef: typeBrowserRef,
            filePath: fileName,
            targetLineRange: updateLineRange(targetLineRange, expressionOffsetRef.current),
            currentType: currentType,
            currentCursorPosition: currentCursorPosition,
            helperPaneHeight: typeHelperHeight,
            typeHelperState: typeHelperState,
            onChange: onChange,
            changeTypeHelperState: changeHelperPaneState,
            updateImports: handleUpdateImports,
            onTypeCreate: handleCreateNewType,
            onCloseCompletions: handleCloseCompletions,
            exprRef: exprRef,
            typeHelperContext,
        });
    }

    const getExpressionTokens = async (expression: string, filePath: string, position: LinePosition): Promise<number[]> => {
        return rpcClient.getBIDiagramRpcClient().getExpressionTokens({
            expression: expression,
            filePath: filePath,
            position: position
        })
    }

    const popupManager = {
        addPopup: addModal,
        removeLastPopup: popModal,
        closePopup: closeModal
    }

    const handleCreateNode = useCreateNode(fileName, targetLineRange, props.onConnectionCreated);
    const handleCreateNodeInModal = useCreateNode(fileName, targetLineRange, props.onConnectionCreated, { preferModal: true });


    // State to manage record config page modal
    const [recordConfigPageState, setRecordConfigPageState] = useState<{
        isOpen: boolean;
        fieldKey?: string;
        currentValue?: string;
        recordTypeField?: RecordTypeField;
        onChangeCallback?: (value: string, isUserEdit?: boolean, imports?: Imports) => void;
    }>({
        isOpen: false
    });

    const openRecordConfigPage = (fieldKey: string, currentValue: string, recordTypeField: RecordTypeField, onChangeCallback: (value: string, isUserEdit?: boolean, imports?: Imports) => void) => {
        // A field showing configurable names opens on the values they stand for.
        const openingValue = withConfigurableValues(fieldKey, currentValue);
        latestRecordValueRef.current[fieldKey] = openingValue;
        recordSessionRef.current++;
        setRecordConfigPageState({
            isOpen: true,
            fieldKey,
            currentValue: openingValue,
            recordTypeField,
            onChangeCallback
        });
    };

    const closeRecordConfigPage = () => {
        recordSessionRef.current++;
        setRecordConfigPageState({
            isOpen: false
        });
    };

    const expressionEditor = useMemo(() => {
        return {
            completions: filteredCompletions,
            triggerCharacters: TRIGGER_CHARACTERS,
            retrieveCompletions: handleRetrieveCompletions,
            extractArgsFromFunction: extractArgsFromFunction,
            types: filteredTypes,
            referenceTypes: types,
            rpcManager: {
                getExpressionTokens: getExpressionTokens
            },
            retrieveVisibleTypes: handleGetVisibleTypes,
            getHelperPane: handleGetHelperPane,
            getTypeHelper: handleGetTypeHelper,
            getExpressionFormDiagnostics: (...args: Parameters<typeof handleExpressionFormDiagnostics>) => {
                ensureFormOpened();
                // Configurable names shown before saving aren't declared yet: the values they stand for are checked.
                const [showDiagnostics, expression, key, property, ...rest] = args;
                const checked = withConfigurableValues(key, expression);
                if (checked !== expression) {
                    return handleExpressionFormDiagnostics(showDiagnostics, checked, key, { ...property, value: checked }, ...rest);
                }
                return handleExpressionFormDiagnostics(...args);
            },
            onCompletionItemSelect: handleCompletionItemSelect,
            onFocus: ensureFormOpened,
            onBlur: handleExpressionEditorBlur,
            onCancel: handleExpressionEditorCancel,
            onOpenRecordConfigPage: openRecordConfigPage,
            assistExpression: handleAssistExpression,
            abortExpressionAssist: (requestId) => rpcClient.getAiPanelRpcClient().abortExpressionAssist({ requestId }),
            runAssistActions: (actions, fieldValue) => runAssistActions(rpcClient, fileName, actions, fieldValue),
            helperPaneOrigin: "vertical" as const,
            helperPaneHeight: "default" as const,
        } satisfies FormExpressionEditorProps;
    }, [
        filteredCompletions,
        types,
        filteredTypes,
        handleRetrieveCompletions,
        extractArgsFromFunction,
        handleGetVisibleTypes,
        handleGetHelperPane,
        handleExpressionFormDiagnostics,
        handleAssistExpression,
        handleCompletionItemSelect,
        handleExpressionEditorBlur,
        handleExpressionEditorCancel,
        openRecordConfigPage,
        fileName,
    ]);

    const fetchVisualizableFields = async (filePath: string, typeName?: string) => {
        if (isAgentDeclarationNode(node.codedata.node)) {
            return;
        }
        const codedata = importsCodedataRef.current || { symbol: typeName };
        const res = await rpcClient
            .getDataMapperRpcClient()
            .getVisualizableFields({ filePath, codedata });
        setVisualizableField(res.visualizableProperties);
        importsCodedataRef.current = null;
    };

    const onSaveType = (type: Type | string) => {
        const editingTypedesc = isEditingTypedescField();
        if (!editingTypedesc) {
            handleValueTypeConstChange(typeof type === 'string' ? type : (type as Type).name);
        }
        if (stack.length > 0) {
            if (stack.length > 1) {
                const newStack = [...stack]
                const currentTop = newStack[newStack.length - 1];
                const newTop = newStack[newStack.length - 2];
                const fieldIndex = newTop.fieldIndex;
                if (fieldIndex === undefined) {
                    return;
                }
                if (newTop.type.codedata.node === "CLASS") {
                    const fn = newTop.type.functions?.[fieldIndex];
                    if (!fn) { return; }
                    fn.returnType = currentTop!.type.name;
                } else {
                    const member = newTop.type.members?.[fieldIndex];
                    if (!member) { return; }
                    member.type = currentTop!.type.name;
                }
                newStack[newStack.length - 2] = newTop;
                newStack.pop();
                setStack(newStack);
                // The closed popup's entry goes with it, so the refetch below reaches the popup that holds the new type's field.
                setRefetchStates((prev) => prev.slice(0, -1));
            }
            setRefetchForCurrentModal(true);
        }
        if (!editingTypedesc) {
            handleSelectedTypeChange(typeof type === 'string' ? type : (type as Type).name);
        }
        setTypeEditorState({ ...typeEditorState, isOpen: stack.length !== 1 });
    }

    /**
     * Creates a record type field for the expression property
     */
    const createExpressionRecordTypeField = (
        key: string,
        property: any,
        packageInfo: string,
        type: { name: string; labelDetails?: { description?: string } },
        packageName?: string,
    ) => {
        return {
            key,
            property,
            recordTypeMembers: [{
                kind: "RECORD_TYPE",
                type: type.name || "",
                packageInfo: packageInfo,
                packageName: packageName,
                selected: false
            }]
        };
    };


    /**
     * Stands a type name the type lookup did not resolve (such as int?, int[] or map<string>) in for a
     * resolved type when it has input modes of its own, so the expression still offers them. Anything
     * else stays unresolved.
     */
    const toTypeWithModes = (typeName?: string) => {
        return getTypeInputModes(typeName).length > 0 ? { name: typeName.trim(), value: typeName.trim() } : undefined;
    };

    /**
     * Updates record type fields and value type constraints when a type is selected.
     * This is used in variable declaration forms where the variable type dynamically changes.
     */
    const updateRecordTypeFields = (
        type?: { value: string, codeData?: CodeData, name: string; labelDetails?: { description?: string, detail?: string } },
        // The type as written in the type field. A resolved imported type's name can drop its module
        // prefix (ParameterizedQuery for sql:ParameterizedQuery), so the input modes are read from this.
        typeName?: string,
    ) => {
        // Create the record type field for expression
        const expressionEntry = Object.entries(getFormProperties(node))
            .find(([_, property]) => {
                if (node.codedata.node === "VARIABLE") {
                    return property.metadata?.label === "Expression";
                } else if (node.codedata.node === "CONFIG_VARIABLE") {
                    return property.metadata?.label === "Default Value";
                }
                return false;
            });

        if (!expressionEntry) return;
        const [key, property] = expressionEntry;
        // Every branch below keeps this as the expression mode (see getVariableExpressionTypes)
        const serverExpressionType = property.types?.find(t => EXPRESSION_FIELD_TYPES.has(t.fieldType))?.fieldType;
        if (!type) {
            recordTypeName.current = undefined;
            setRecordTypeFields(prevFields => prevFields.filter(f => f.key !== key));
            setBaseFields(prevFields => prevFields.map(field => {
                if (field.key === key) {
                    return {
                        ...field,
                        types: getVariableExpressionTypes([], serverExpressionType)
                    };
                }
                return field;
            }));
            return;
        }

        // If not a Record, remove the 'expression' entry from recordTypeFields and return
        if (type?.labelDetails?.description?.toLocaleLowerCase() !== "record" && type.codeData?.node !== "RECORD") {
            recordTypeName.current = undefined;
            setRecordTypeFields(prevFields => prevFields.filter(f => f.key !== key));
            // On the declare variable node, a type with input modes of its own (int, string, int[], map<T>,
            // sql:ParameterizedQuery...) offers them alongside the expression, as a record does. A
            // configurable's default value stays an expression.
            const typeInputModes = node.codedata.node === "VARIABLE" ? getTypeInputModes(typeName ?? type.name) : [];
            setBaseFields(prevFields => prevFields.map(field => {
                if (field.key === key) {
                    return {
                        ...field,
                        types: getVariableExpressionTypes(typeInputModes, serverExpressionType)
                    };
                }
                return field;
            }));
            return;
        }
        const packageInfo = type.codeData ? `${type.codeData.org}:${type.codeData.module}:${type.codeData.version}` : '';
        const recordTypeField = createExpressionRecordTypeField(key, property, packageInfo, type, type.codeData?.module);
        if (!recordTypeField) return;
        recordTypeName.current = typeName ?? type.name;

        setBaseFields(prevFields => prevFields.map(field => {
            if (field.key === key) {
                return {
                    ...field,
                    types: getVariableExpressionTypes(
                        [{ fieldType: "RECORD_MAP_EXPRESSION", selected: true }],
                        serverExpressionType
                    )
                };
            }
            return field;
        }));
        setRecordTypeFields(prevFields => {
            const prevIndex = prevFields.findIndex(f => f.key === recordTypeField.key);
            if (prevIndex !== -1) {
                const updated = [...prevFields];
                updated[prevIndex] = recordTypeField;
                return updated;
            } else {
                return [...prevFields, recordTypeField];
            }
        });
    };


    /**
     * Handles type selection from completion items (used in type editor)
     */
    const handleSelectedTypeChange = async (type: CompletionItem | string) => {
        const resolutionId = ++typeResolutionId.current;
        requestedTypeName.current = typeof type === "string" ? type : type?.value;
        if (!type) {
            setSelectedType(null);
            updateRecordTypeFields(undefined);
            return;
        }
        let matchedType: ResolvedType | undefined;
        if (typeof type === "string") {
            matchedType = await findTypeByName(type);
        }
        else {
            matchedType = await findTypeByName(type.value);
        }
        if (resolutionId !== typeResolutionId.current) {
            return;
        }
        setSelectedType(matchedType ?? null);
        const typeName = typeof type === "string" ? type : type.value;
        if (!matchedType && recordTypeName.current === typeName) {
            // onSaveType's fresh lookup for this same type already resolved it as a record that this lookup's
            // types do not list yet (one just created), so its Record mode is kept.
            return;
        }
        updateRecordTypeFields(matchedType ?? toTypeWithModes(typeName), typeName);
    };

    const findMatchedType = (items: TypeHelperItem[], typeName: string) => {
        return items?.find(item => {
            const moduleName = item.codedata.module?.split(".").pop() ?? item.codedata.module;
            return `${moduleName}:${item.insertText}` === typeName;
        });
    }

    /**
     * Searches for a type by name from the available types
     */
    const searchImportedTypeByName = async (typeName: string): Promise<TypeHelperItem | undefined> => {
        // Return early if required data is not available
        if (!fileName || !typeName) {
            return undefined;
        }

        const newTypes = await rpcClient
            .getBIDiagramRpcClient()
            .search({
                filePath: fileName,
                position: targetLineRange,
                queryMap: {
                    q: '',
                    offset: 0,
                    limit: 60
                },
                searchKind: 'TYPE'
            })
            .then((response) => {
                return getFilteredTypesByKind(response.categories, [functionKinds.IMPORTED, functionKinds.CURRENT]);
            })
            .finally(() => {

            });

        let type: TypeHelperItem | undefined;
        if (!newTypes.length || !newTypes[0].subCategory) {
            return undefined;
        }
        for (const category of newTypes[0].subCategory) {
            const matchedType = findMatchedType(category.items, typeName);
            if (matchedType) {
                type = matchedType;
                break;
            }
        }
        return type;
    };

    const findTypeByName = async (typeName: string): Promise<ResolvedType | undefined> => {
        if (!typeName || typeName.length === 0) {
            return undefined;
        }
        let matchedOtherTypes = await searchImportedTypeByName(typeName);
        if (matchedOtherTypes) {
            return ({
                name: matchedOtherTypes.name,
                value: matchedOtherTypes.insertText,
                codeData: matchedOtherTypes.codedata,
                sortText: matchedOtherTypes.sortText,
                labelDetails: matchedOtherTypes.labelDetails
            });
        }
        let matchedReferenceType = types.find(t => t.label === typeName);
        if (matchedReferenceType) {
            return ({
                name: matchedReferenceType.label,
                value: matchedReferenceType.value,
                sortText: matchedReferenceType.sortText,
                labelDetails: matchedReferenceType.labelDetails
            });
        }
        return undefined;
    }

    const getDefaultValue = (typeName?: string) => {
        return ({
            type: {
                name: typeName || "MyType",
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
            },
            isDirty: false
        })
    }

    const getNewTypeCreateForm = (fieldIndex?: number, typeName?: string) => {
        const currentTopItem = peekTypeStack();
        if (currentTopItem) {
            currentTopItem.fieldIndex = fieldIndex;
            replaceTop(currentTopItem);
        }
        pushTypeStack(getDefaultValue(typeName));
    }

    const typeEditorAt = (item: StackItem, i: number) => (
        <EditorContext.Provider value={levelEditorContext(i)}>
            <FormTypeEditor
                type={item.type}
                newType={item.isDirty}
                newTypeValue={typeEditorState.newTypeValue}
                isGraphql={isGraphql}
                onTypeChange={(type) => onTypeChange(type, i === 0)}
                onSaveType={onSaveType}
                onTypeCreate={() => { }}
                isPopupTypeForm={true}
                getNewTypeCreateForm={getNewTypeCreateForm}
                refetchTypes={refetchStates[i]}
            />
        </EditorContext.Provider>
    );

    const nodeAssist = (toNode: () => FlowNode) => (
        <NodeFormAssist
            node={assistSeed?.node ?? node}
            saved={node}
            location={{ fileName, startLine: targetLineRange.startLine, codedata: (assistSeed?.node ?? node).codedata }}
            toNode={toNode}
            reseed={reseedForm}
            onClose={props.onClose}
        />
    );

    // handle if node form
    if (node?.codedata.node === "IF") {
        return (
            <IfForm
                key={assistSeed?.key}
                fileName={fileName}
                node={assistSeed?.node ?? node}
                assist={nodeAssist}
                targetLineRange={targetLineRange}
                expressionEditor={expressionEditor}
                showProgressIndicator={showProgressIndicator}
                onSubmit={onSubmit}
                openSubPanel={openSubPanel}
                updatedExpressionField={updatedExpressionField}
                subPanelView={subPanelView}
                resetUpdatedExpressionField={resetUpdatedExpressionField}
            />
        );
    }

    // handle match node form
    if (node?.codedata.node === "MATCH") {
        return (
            <MatchForm
                key={assistSeed?.key}
                fileName={fileName}
                node={assistSeed?.node ?? node}
                assist={nodeAssist}
                targetLineRange={targetLineRange}
                expressionEditor={expressionEditor}
                onSubmit={onSubmit}
                showProgressIndicator={showProgressIndicator}
                openSubPanel={openSubPanel}
                updatedExpressionField={updatedExpressionField}
                subPanelView={subPanelView}
                resetUpdatedExpressionField={resetUpdatedExpressionField}
            />
        );
    }

    // handle fork node form
    if (node?.codedata.node === "FORK") {
        return (
            <EditorContext.Provider value={{ stack, push: pushTypeStack, pop: popTypeStack, peek: peekTypeStack, replaceTop: replaceTop }}>
                <ForkForm
                    key={assistSeed?.key}
                    fileName={fileName}
                    node={assistSeed?.node ?? node}
                    assist={nodeAssist}
                    targetLineRange={targetLineRange}
                    openRecordEditor={handleOpenTypeEditor}
                    expressionEditor={expressionEditor}
                    showProgressIndicator={showProgressIndicator}
                    onSubmit={onSubmit}
                    openSubPanel={openSubPanel}
                    updatedExpressionField={updatedExpressionField}
                    resetUpdatedExpressionField={resetUpdatedExpressionField}
                    subPanelView={subPanelView}
                />
                {
                    stack.map((item, i) => <DynamicModal
                        key={i}
                        width={420}
                        height={600}
                        anchorRef={undefined}
                        title="Create New Type"
                        openState={typeEditorState.isOpen}
                        setOpenState={handleTypeEditorStateChange}>
                        {stack.slice(0, i + 1).length > 1 && (
                            <BreadcrumbContainer>
                                {stack.slice(0, i + 1).map((stackItem, index) => (
                                    <React.Fragment key={index}>
                                        {index > 0 && <BreadcrumbSeparator>/</BreadcrumbSeparator>}
                                        <BreadcrumbItem>
                                            {stackItem?.type?.name || "New Type"}
                                        </BreadcrumbItem>
                                    </React.Fragment>
                                ))}
                            </BreadcrumbContainer>
                        )}
                        <div style={{ height: '560px', overflow: 'auto' }}>
                            {typeEditorAt(item, i)}
                        </div>
                    </DynamicModal>)
                }
            </EditorContext.Provider>
        );
    }

    const formAssist = node && targetLineRange && (
        <NodeFormAssist
            node={node}
            location={{ fileName, startLine: updateLineRange(targetLineRange, expressionOffsetRef.current).startLine, codedata: node.codedata }}
            toNode={() => mergeFormDataWithFlowNode({ ...formValuesRef.current }, targetLineRange)}
            reseed={reseedForm}
            onClose={props.onClose}
        />
    );

    // handle vector knowledge base form
    if (node?.codedata.node === "KNOWLEDGE_BASE") {
        return (
            <KnowledgeBaseForm
                key={assistSeed?.key}
                fileName={fileName}
                node={assistSeed?.node ?? node}
                onChange={trackFormValues}
                injectedComponents={[{ component: formAssist, index: 0 }]}
                targetLineRange={trackedTargetLineRange}
                renameLog={renameLogRef.current}
                expressionEditor={expressionEditor}
                showProgressIndicator={showProgressIndicator}
                onSubmit={onSubmit}
                openSubPanel={openSubPanel}
                updatedExpressionField={updatedExpressionField}
                resetUpdatedExpressionField={resetUpdatedExpressionField}
                subPanelView={subPanelView}
                disableSaveButton={disableSaveButton}
                navigateToPanel={props.navigateToPanel}
                onCreateNode={handleCreateNodeInModal}
                footerActionButton={footerActionButton}
            />
        );
    }

    if (!node) {
        console.log(">>> Node is undefined");
        return null;
    }

    // customize info label based on the node type
    const notSupportedLabel =
        "This statement is not supported in low-code yet. Please use the Ballerina source code to modify it accordingly.";
    const infoLabel = node.codedata.node === "EXPRESSION" ? notSupportedLabel : node.metadata.description;

    // Create action button from config if provided
    const actionButton = actionButtonConfig ? (
        <ActionButtonContainer>
            {actionButtonConfig.description && (
                <ActionButtonDescription>{actionButtonConfig.description}</ActionButtonDescription>
            )}
            <StyledActionButton appearance="secondary" onClick={actionButtonConfig.callback}>
                {actionButtonConfig.actionLabel}
            </StyledActionButton>
        </ActionButtonContainer>
    ) : undefined;

    // handle declare variable node form
    if (node?.codedata.node === "VARIABLE") {
        // HACK: make the type field optional for variable declaration form
        const typeField = fields.find(field => getPrimaryInputType(field.types)?.fieldType === "TYPE");
        if (typeField) {
            typeField.optional = true;
        }

        return (
            <EditorContext.Provider value={{ stack, push: pushTypeStack, pop: popTypeStack, peek: peekTypeStack, replaceTop: replaceTop }}>
                <VariableForm
                    key={assistSeed?.key}
                    formFields={fields}
                    renameLog={renameLogRef.current}
                    projectPath={projectPath}
                    selectedNode={node.codedata.node}
                    onChange={trackFormValues}
                    injectedComponents={[{ component: formAssist, index: 0 }]}
                    openRecordEditor={handleOpenTypeEditor}
                    onSubmit={handleOnSubmit}
                    onBlur={handleOnBlur}
                    openView={handleOpenView}
                    openSubPanel={openSubPanel}
                    subPanelView={subPanelView}
                    expressionEditor={expressionEditor}
                    targetLineRange={targetLineRange}
                    fileName={fileName}
                    isSaving={showProgressIndicator}
                    onFormValidation={handleFormValidation}
                    submitText={submitText}
                    updatedExpressionField={updatedExpressionField}
                    resetUpdatedExpressionField={resetUpdatedExpressionField}
                    mergeFormDataWithFlowNode={mergeFormDataWithFlowNode}
                    handleVisualizableFields={fetchVisualizableFields}
                    visualizableField={visualizableField}
                    infoLabel={infoLabel}
                    hideInfoBanner={hideInfoBanner}
                    disableSaveButton={disableSaveButton || saveBlocked}
                    saveBlockedReason={rangeTrusted ? undefined : UNTRUSTED_RANGE_MESSAGE}
                    footerActionButton={footerActionButton}
                    actionButton={actionButton}
                    recordTypeFields={recordTypeFields}
                    isInferredReturnType={!!node.codedata?.inferredReturnType}
                    formImports={formImportsRef.current}
                    updateImports={handleUpdateImports}
                    handleSelectedTypeChange={handleSelectedTypeChange}
                    preserveOrder={
                        node.codedata.node === ("VARIABLE" as NodeKind) ||
                        node.codedata.node === ("CONFIG_VARIABLE" as NodeKind) ||
                        // A data event declares two types — the request and the reply. The default
                        // layout lifts "the" type field into a slot of its own, and that slot holds one
                        // field, so the second type is skipped everywhere and never rendered. Keeping
                        // template order renders both.
                        node.codedata.node === ("DURABLE_AGENT_REGISTER_EVENT" as NodeKind)
                    }
                />
                <EntryPointTypeCreator
                    isOpen={isTypeEditorOpen}
                    onClose={handleTypeEditorClose}
                    onTypeCreate={handleTypeCreated}
                    initialTypeName={editingTypeName || "WorkflowInput"}
                    modalTitle="Define Workflow Input Type"
                    modalWidth={650}
                    modalHeight={600}
                />
                {
                    stack.map((item, i) => <DynamicModal
                        key={i}
                        width={420}
                        height={600}
                        anchorRef={undefined}
                        title="Create New Type"
                        openState={typeEditorState.isOpen}
                        setOpenState={handleTypeEditorStateChange}>
                        {stack.slice(0, i + 1).length > 1 && (
                            <BreadcrumbContainer>
                                {stack.slice(0, i + 1).map((stackItem, index) => (
                                    <React.Fragment key={index}>
                                        {index > 0 && <BreadcrumbSeparator>/</BreadcrumbSeparator>}
                                        <BreadcrumbItem>
                                            {stackItem?.type?.name || "New Type"}
                                        </BreadcrumbItem>
                                    </React.Fragment>
                                ))}
                            </BreadcrumbContainer>
                        )}
                        <div style={{ height: '560px', overflow: 'auto' }}>
                            {typeEditorAt(item, i)}
                        </div>
                    </DynamicModal>)
                }
                {recordConfigPageState.isOpen &&
                    recordConfigPageState.fieldKey &&
                    recordConfigPageState.recordTypeField &&
                    recordConfigPageState.onChangeCallback && (
                        <DynamicModal
                            width={800}
                            height={600}
                            anchorRef={undefined}
                            title="Record Configuration"
                            openState={recordConfigPageState.isOpen}
                            setOpenState={(isOpen: boolean) => {
                                if (!isOpen) {
                                    closeRecordConfigPage();
                                }
                            }}
                            closeOnBackdropClick={true}
                            closeButtonIcon="minimize"
                        >
                            <ConfigureRecordPage
                                fileName={fileName}
                                targetLineRange={updateLineRange(targetLineRange, expressionOffsetRef.current)}
                                onChange={(value: string, isRecordConfigureChange: boolean, isUserEdit?: boolean, imports?: Imports) => {
                                    latestRecordValueRef.current[recordConfigPageState.fieldKey!] = value;
                                    recordConfigPageState.onChangeCallback!(value, isUserEdit, imports);
                                }}
                                currentValue={recordConfigPageState.currentValue || ""}
                                recordTypeField={recordConfigPageState.recordTypeField}
                                onClose={closeRecordConfigPage}
                                getHelperPane={handleGetHelperPane}
                                field={fields.find(f => f.key === recordConfigPageState.fieldKey)}
                                triggerCharacters={TRIGGER_CHARACTERS}
                                configurables={recordConfigurablesFor(recordConfigPageState.fieldKey)}
                                formContext={{
                                    expressionEditor: expressionEditor,
                                    popupManager: popupManager,
                                    nodeInfo: {
                                        kind: node.codedata.node
                                    },
                                    onCreateNode: handleCreateNodeInModal,
                                    onRequestCreateConnection: handleRequestCreateConnection
                                }}
                            />
                        </DynamicModal>
                    )}
            </EditorContext.Provider>
        );
    }

    // Sending to a child workflow asks for the same workflow → data event → payload chain as
    // sending to a top-level one; the form is keyed by field names, so it serves both.
    if (node?.codedata.node === "SEND_DATA" || node?.codedata.node === "CHILD_WORKFLOW_SEND_DATA") {
        return (
            <SendEventForm
                key={assistSeed?.key}
                fileName={fileName}
                node={assistSeed?.node ?? node}
                targetLineRange={targetLineRange}
                expressionEditor={expressionEditor}
                formFields={fields}
                showProgressIndicator={showProgressIndicator}
                onSubmit={onSubmit}
                openSubPanel={openSubPanel}
                updatedExpressionField={updatedExpressionField}
                resetUpdatedExpressionField={resetUpdatedExpressionField}
                subPanelView={subPanelView}
                disableSaveButton={disableSaveButton}
                submitText={submitText}
                footerActionButton={footerActionButton}
                scopeFieldAddon={scopeFieldAddon}
                onChange={(fieldKey, value, allValues) => {
                    formValuesRef.current = allValues;
                    onChange?.(fieldKey, value, allValues);
                }}
                projectPath={projectPath}
                injectedComponents={[...(injectedComponents ?? []), { component: formAssist, index: 0 }]}
            />
        );
    }

    // default form
    return (
        <EditorContext.Provider
            value={{ stack, push: pushTypeStack, pop: popTypeStack, peek: peekTypeStack, replaceTop: replaceTop }}
        >
            {fields && adoptingConfigurables && <FormSkeleton />}
            {fields && !adoptingConfigurables && (
                <Form
                    key={assistSeed?.key}
                    ref={ref}
                    formFields={fields}
                    renameLog={renameLogRef.current}
                    formDiagnostics={formDiagnostics}
                    formDiagnosticsAction={formDiagnostics.length > 0 && !hasNodeFormAssist(node) ? (
                        <Tooltip content={formDiagnosticsFixTooltip}>
                            <span style={{ display: "block" }}>
                                <ActionButton onClick={handleFixFormDiagnostics} disabled={!canFixFormDiagnostics} appearance='primary'>
                                    <Icon name="bi-ai-agent" sx={{ width: 16, height: 16, fontSize: 16, marginRight: 8 }} />
                                    Fix with AI
                                </ActionButton>
                            </span>
                        </Tooltip>
                    ) : undefined}
                    projectPath={projectPath}
                    selectedNode={node.codedata.node}
                    openRecordEditor={handleOpenTypeEditor}
                    openFormTypeEditor={handleOpenFormTypeEditor}
                    popupManager={popupManager}
                    onSubmit={handleOnSubmit}
                    onBlur={handleOnBlur}
                    openView={handleOpenView}
                    openSubPanel={openSubPanel}
                    subPanelView={subPanelView}
                    onCreateNode={handleCreateNode}
                    expressionEditor={expressionEditor}
                    targetLineRange={targetLineRange}
                    fileName={fileName}
                    isSaving={showProgressIndicator}
                    onFormValidation={handleFormValidation}
                    submitText={submitText}
                    updatedExpressionField={updatedExpressionField}
                    resetUpdatedExpressionField={resetUpdatedExpressionField}
                    mergeFormDataWithFlowNode={mergeFormDataWithFlowNode}
                    handleVisualizableFields={fetchVisualizableFields}
                    visualizableField={visualizableField}
                    infoLabel={infoLabel}
                    hideInfoBanner={hideInfoBanner}
                    disableSaveButton={disableSaveButton || saveBlocked}
                    saveBlockedReason={rangeTrusted ? undefined : UNTRUSTED_RANGE_MESSAGE}
                    footerActionButton={footerActionButton}
                    actionButton={actionButton}
                    recordTypeFields={recordTypeFields}
                    isInferredReturnType={!!node.codedata?.inferredReturnType}
                    formImports={formImportsRef.current}
                    handleSelectedTypeChange={handleSelectedTypeChange}
                    preserveOrder={
                        Boolean(fieldPriority) ||
                        node.codedata.node === ("VARIABLE" as NodeKind) ||
                        node.codedata.node === ("CONFIG_VARIABLE" as NodeKind) ||
                        node.codedata.node === ("ASSIGN" as NodeKind) ||
                        node.codedata.node === ("FUNCTION_CREATION" as NodeKind) ||
                        node.codedata.node === ("DATA_MAPPER_CREATION" as NodeKind) ||
                        // See the note on the other Form above: a data event's second type field is
                        // dropped by the default layout, so this form keeps its template order.
                        node.codedata.node === ("DURABLE_AGENT_REGISTER_EVENT" as NodeKind)
                    }
                    scopeFieldAddon={scopeFieldAddon}
                    onChange={handleFormChange}
                    injectedComponents={[...(injectedComponents ?? []), { component: formAssist, index: 0 }]}
                    derivedFields={props.derivedFields}
                    bottomFields={props.bottomFields}
                    updateImports={handleUpdateImports}
                    defaultExpandAdvanced={props.defaultExpandAdvanced}
                    onRequestCreateConnection={handleRequestCreateConnection}
                    renderFieldFooter={fieldConfigurables.renderFieldFooter}
                />
            )}
            {pendingConnectionPopup && createPortal(
                <ConnectionConfigurationPopup
                    selectedConnector={pendingConnectionPopup.selectedConnector}
                    fileName={fileName}
                    target={targetLineRange?.startLine}
                    onClose={handleCloseConnectionPopup}
                    onBack={() => setPendingConnectionPopup(null)}
                />,
                document.body
            )}
            <EntryPointTypeCreator
                isOpen={isTypeEditorOpen}
                onClose={handleTypeEditorClose}
                onTypeCreate={handleTypeCreated}
                initialTypeName={editingTypeName || "WorkflowInput"}
                modalTitle="Define Workflow Input Type"
                modalWidth={650}
                modalHeight={600}
            />
            {stack.map((item, i) => (
                <DynamicModal
                    key={i}
                    width={420}
                    height={600}
                    anchorRef={undefined}
                    title="Create New Type"
                    openState={typeEditorState.isOpen}
                    setOpenState={handleTypeEditorStateChange}
                >
                    {stack.slice(0, i + 1).length > 2 && (
                        <BreadcrumbContainer>
                            {stack.slice(0, i + 1).map((stackItem, index) => (
                                <React.Fragment key={index}>
                                    {index > 0 && <BreadcrumbSeparator>/</BreadcrumbSeparator>}
                                    <BreadcrumbItem>{stackItem?.type?.name || "NewType"}</BreadcrumbItem>
                                </React.Fragment>
                            ))}
                        </BreadcrumbContainer>
                    )}
                    <div style={{ height: '560px', overflow: 'auto' }}>
                        {typeEditorAt(item, i)}
                    </div>
                </DynamicModal>
            ))}
            {recordConfigPageState.isOpen &&
                recordConfigPageState.fieldKey &&
                recordConfigPageState.recordTypeField &&
                recordConfigPageState.onChangeCallback && (
                    <DynamicModal
                        width={800}
                        height={600}
                        anchorRef={undefined}
                        title="Record Configuration"
                        openState={recordConfigPageState.isOpen}
                        setOpenState={(isOpen: boolean) => {
                            if (!isOpen) {
                                closeRecordConfigPage();
                            }
                        }}
                        closeOnBackdropClick={true}
                        closeButtonIcon="minimize"
                    >
                        <ConfigureRecordPage
                            fileName={fileName}
                            targetLineRange={updateLineRange(targetLineRange, expressionOffsetRef.current)}
                            onChange={(value: string, isRecordConfigureChange: boolean, isUserEdit?: boolean, imports?: Imports) => {
                                latestRecordValueRef.current[recordConfigPageState.fieldKey!] = value;
                                recordConfigPageState.onChangeCallback!(value, isUserEdit, imports);
                            }}
                            currentValue={recordConfigPageState.currentValue || ""}
                            recordTypeField={recordConfigPageState.recordTypeField}
                            onClose={closeRecordConfigPage}
                            getHelperPane={handleGetHelperPane}
                            field={fields.find(f => f.key === recordConfigPageState.fieldKey)}
                            triggerCharacters={TRIGGER_CHARACTERS}
                            configurables={recordConfigurablesFor(recordConfigPageState.fieldKey)}
                            formContext={{
                                expressionEditor: expressionEditor,
                                popupManager: popupManager,
                                nodeInfo: {
                                    kind: node.codedata.node
                                },
                                onCreateNode: handleCreateNodeInModal,
                                onRequestCreateConnection: handleRequestCreateConnection
                            }}
                        />
                    </DynamicModal>
                )}
        </EditorContext.Provider>
    );
});

export const FlowNodeForm = forwardRef<FormHandle, FlowNodeFormProps>(function FlowNodeForm(props, ref) {
    return (
        <DataBrowserScope
            fileName={props.fileName}
            targetLineRange={props.targetLineRange}
            codedata={props.node?.codedata}
            cloud={props.devantExpressionEditor}
            enabled={takesExpressions(Object.values(props.node?.properties ?? {}))}
            takesPrompts={takesPrompts(Object.values(props.node?.properties ?? {}))}
        >
            <FlowNodeFormContent {...props} ref={ref} />
        </DataBrowserScope>
    );
});

export default FlowNodeForm;
