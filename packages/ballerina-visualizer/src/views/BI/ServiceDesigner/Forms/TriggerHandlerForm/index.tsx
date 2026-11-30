/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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

import { DataBrowserScope } from "../../../DataBrowser";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import styled from "@emotion/styled";
import {
    ActionButtons,
    CheckBox,
    CheckBoxGroup,
    Codicon,
    Divider,
    Dropdown,
    ErrorBanner,
    LinkButton,
    ProgressIndicator,
    Tooltip,
    Typography,
} from "@wso2/ui-toolkit";
import { PanelBody } from "../../styles";
import {
    Diagnostic,
    FunctionModel,
    GeneralPayloadContext,
    getPrimaryInputType,
    Imports,
    isMcpModule,
    LineRange,
    ParameterModel,
    PropertyModel,
    ServiceModel,
    Type,
    ValidationResult,
} from "@wso2/ballerina-core";
import { cloneDeep } from "lodash";
import WarningPopup from "@wso2/ballerina-side-panel/lib/components/WarningPopup";
import { AssistMark, FormField, FormValues, MarkdownDescription, ParamConfig, SectionChanges, Parameter as SidePanelParameter } from "@wso2/ballerina-side-panel";
import { useRpcContext } from "@wso2/ballerina-rpc-client";

import { EntryPointTypeCreator } from "../../../../../components/EntryPointTypeCreator";
import { Parameters } from "./Parameters/Parameters";
import { ParamEditor as HeaderParamEditor } from "../ResourceForm/Parameters/ParamEditor";
import { ParamItem as HeaderParamItem } from "../ResourceForm/Parameters/ParamItem";
import ArtifactForm from "../../../Forms/ArtifactForm";
import { AnnotationExpressionFieldHandle } from "./AnnotationExpressionField";
import { AnnotationConfigSection } from "./AnnotationConfigSection";
import { isMcpToolFieldShown, McpAdvancedSection, withMcpToolRules } from "./McpAdvancedSection";
import { applyHeaders, HEADERS_GROUP, paramPath, unitKeys, useHandlerUnitsAssist } from "./annotationAssist";
import {
    addedParametersOf,
    CODEDATA_METADATA_FLAG,
    CODEDATA_PAYLOAD_MODIFIER,
    CODEDATA_PAYLOAD_TYPE_INCLUDED_RECORD,
    addableCatalogOf,
    bindingGroupDiverges,
    bindingGroupOf,
    boundRepresentativeOf,
    composePayloadType,
    decomposePayloadType,
    editTargetsOf,
    functionSignatureKey,
    groupedPayloadParametersOf,
    handlerGroupId,
    hasDefaultPayload,
    isModifierActive,
    isPayloadParameter,
    payloadParametersOf,
    showsVariantSelector,
    propertiesOfRole,
    withAddedParameters,
} from "./payloadComposer";
import {
    orderArtifactFieldKeys,
    resolveHandlerLayout,
    type HandlerUnit,
    type HandlerUnitKind,
    type ResolvedSection,
} from "./handlerLayout";

const SIGNATURE_CHANGE_BODY_WARNING =
    "This edit will change the handler signature. Nodes in the function body may be broken due to this change. Continue?";

const EditorContentColumn = styled.div`
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding-bottom: 20px;
    gap: 10px;
`;

const InfoBanner = styled.div`
    display: flex;
    gap: 8px;
    padding: 8px 12px;
    border-left: 3px solid var(--vscode-focusBorder);
    background: var(--vscode-inputValidation-infoBackground);
    border-radius: 4px;
    align-items: flex-start;
`;

const FlagsColumn = styled.div`
    margin-top: 12px;
    display: flex;
    flex-direction: column;
    gap: 12px;
`;

const AddButtonWrapper = styled.div`
    margin: 16px 0 8px;
`;

const HeaderAddButtonWrapper = styled.div`
    margin-top: 8px;
`;

const CollapsibleHeader = styled.div`
    display: flex;
    align-items: center;
    padding: 8px 0;
    cursor: pointer;
    user-select: none;
    &:hover {
        opacity: 0.8;
    }
`;

// Inset like the side panel form, so the advanced fields share the fields' left edge.
const CollapsibleContent = styled.div<{ isExpanded: boolean }>`
    display: ${({ isExpanded }: { isExpanded: boolean }) => (isExpanded ? "block" : "none")};
    padding-inline-start: 4px;
    margin-top: 8px;
`;

export interface TriggerHandlerFormProps {
    functionModel?: FunctionModel;
    serviceModel: ServiceModel;
    isSaving: boolean;
    onSave: (functionModel: FunctionModel, openDiagram?: boolean) => void;
    onClose: () => void;
    isNew?: boolean;
    filePath?: string;
    /** The handler group being added (set by the catalog picker in add mode). */
    selectedGroup?: string;
    /**
     * Rule failures from the language server's save-time gate. This form renders its leaves itself
     * (rather than through the shared `Form`), so they are shown as a form-level banner with the
     * field label the server interpolated into each message.
     */
    serverValidationErrors?: ValidationResult[];
}

/** A ParamManager template's own sub-fields, in the order they should render as a mini add/edit form. */
const PARAM_TEMPLATE_SUB_FIELDS = ["type", "name", "defaultValue", "documentation"] as const;

type HandlerUnitKindSet = ReadonlySet<HandlerUnitKind>;
const ARTIFACT_KINDS: HandlerUnitKindSet = new Set<HandlerUnitKind>(["ARTIFACT_FIELD"]);
const FLAG_KINDS: HandlerUnitKindSet = new Set<HandlerUnitKind>(["FLAG", "MODIFIER"]);
const ADVANCED_KINDS: HandlerUnitKindSet = new Set<HandlerUnitKind>(["ADVANCED_PARAM", "HEADERS"]);

/** Renames a template sub-field's own key onto ParamManager's conventional key for that concept. */
function paramManagerFieldKey(key: string): string {
    if (key === "name") {
        return "variable";
    }
    if (key === "defaultValue") {
        return "defaultable";
    }
    return key;
}

/**
 * The ParamManager add/edit mini-form for one addable-parameter kind (`functionModel.schema.parameter`
 * / `.header`) — walking the template's own `type`/`name`/`defaultValue`/`documentation`/`headerName`
 * sub-properties, each already carrying its own `metadata.label`. The same shape
 * `functions/http_resource.json`'s non-schema-driven `schema` map already uses.
 */
function paramTemplateFormFields(template: ParameterModel | undefined): FormField[] {
    if (!template) {
        return [];
    }
    const fields: FormField[] = [];
    for (const key of PARAM_TEMPLATE_SUB_FIELDS) {
        const sub = template[key] as PropertyModel | undefined;
        if (sub?.metadata?.label) {
            fields.push({
                key: paramManagerFieldKey(key),
                label: sub.metadata.label,
                type: getPrimaryInputType(sub.types)?.fieldType || "STRING",
                optional: sub.optional ?? false,
                editable: sub.editable ?? true,
                advanced: sub.advanced ?? false,
                documentation: sub.metadata?.description || "",
                value: (sub.value as string) ?? "",
                types: sub.types,
                enabled: sub.enabled ?? true,
            });
        }
    }
    return fields;
}

/** One already-added parameter, as the collapsed card + editable form ParamManager expects. */
function paramManagerValueOf(p: ParameterModel, index: number): SidePanelParameter {
    const defaultVal = p.defaultValue as PropertyModel | undefined;
    const documentationVal = p.documentation as PropertyModel | undefined;
    const displayDefault = defaultVal?.value ? ` = ${defaultVal.value}` : "";
    return {
        id: index,
        key: p.name?.value ?? "",
        value: `${p.type?.value ?? ""} ${p.name?.value ?? ""}${displayDefault}`.trim(),
        icon: "symbol-variable",
        identifierEditable: p.name?.editable ?? true,
        identifierRange: p.name?.codedata?.lineRange,
        hidden: p.hidden ?? false,
        imports: p.type?.imports ?? {},
        formValues: {
            variable: p.name?.value ?? "",
            type: p.type?.value ?? "",
            defaultable: defaultVal?.value ?? "",
            documentation: documentationVal?.value ?? "",
        },
    };
}

/** Recomposes a ParamManager row's collapsed-card display text after an edit. */
function composeParamManagerValue(param: SidePanelParameter): SidePanelParameter {
    const name = `${param.formValues["variable"] ?? ""}`;
    const type = `${param.formValues["type"] ?? ""}`;
    const defaultRaw = param.formValues["defaultable"];
    const hasDefault = defaultRaw !== undefined && defaultRaw !== null && `${defaultRaw}`.trim() !== "";
    let value = `${type} ${name}`.trim();
    if (hasDefault) {
        value += ` = ${`${defaultRaw}`.trim()}`;
    }
    return { ...param, key: name, value };
}

/** Converts a ParamManager row back into the wire `ParameterModel` merged into `functionModel.parameters`. */
function toParameterModel(param: SidePanelParameter): ParameterModel {
    const name = `${param.formValues["variable"] ?? ""}`;
    const type = `${param.formValues["type"] ?? ""}`;
    const defaultRaw = param.formValues["defaultable"];
    const hasDefault = defaultRaw !== undefined && defaultRaw !== null && `${defaultRaw}`.trim() !== "";
    const documentation = `${param.formValues["documentation"] ?? ""}`.trim();

    const model: ParameterModel = {
        kind: "REQUIRED",
        enabled: true,
        editable: true,
        optional: hasDefault,
        advanced: false,
        type: {
            value: type,
            enabled: true,
            editable: true,
            optional: false,
            advanced: false,
            types: [{ fieldType: "TYPE", selected: true }],
            imports: param.imports,
        },
        name: {
            value: name,
            enabled: true,
            editable: param.identifierEditable ?? true,
            optional: false,
            advanced: false,
            types: [{ fieldType: "IDENTIFIER", selected: true }],
        },
    };
    if (hasDefault) {
        model.defaultValue = {
            value: `${defaultRaw}`.trim(), enabled: true, editable: true, optional: true, advanced: false,
        };
    }
    if (documentation) {
        model.documentation = { value: documentation, enabled: true, editable: true, optional: true, advanced: false };
    }
    return model;
}

/** The "+ Add Parameter" ParamManager field for the generic addable-parameter kind. */
function buildParamManagerField(fn: FunctionModel, template: ParameterModel): FormField {
    const paramValues = addedParametersOf(fn, "parameter").map((p, index) => paramManagerValueOf(p, index));
    return {
        key: "parameters",
        label: "Parameters",
        type: "PARAM_MANAGER",
        optional: true,
        editable: true,
        enabled: true,
        documentation: template.metadata?.description || "",
        value: paramValues,
        paramManagerProps: {
            paramValues,
            formFields: paramTemplateFormFields(template),
            handleParameter: composeParamManagerValue,
        },
        types: [{ fieldType: "PARAM_MANAGER", selected: false }],
        addNewButtonLabel: template.metadata?.label || "Parameter",
    };
}

/**
 * Builds the ArtifactForm field list for a handler's user-renamable name / addable parameters /
 * editable return type (e.g. an MCP tool) — in that display order: name, then the parameter manager,
 * then return type. Individually-bound HTTP headers are handled separately (see `headerParameters`
 * below), reusing HTTP resource's own header editor rather than the generic ParamManager, since they
 * need the exact same autocomplete-header-name + auto-derived-identifier behavior.
 *
 * Recomputed only when the underlying handler changes (initial load, edit target, or variant switch)
 * — never from a live keystroke — so the `fields` identity ArtifactForm receives stays stable and
 * typing doesn't get interrupted by ArtifactForm's own `useEffect(() => setFields(fields), [fields])`
 * resync.
 */
function buildArtifactFields(fn: FunctionModel | null | undefined): FormField[] {
    if (!fn) {
        return [];
    }
    const fields: FormField[] = [];
    if (fn.kind === "RESOURCE" && fn.accessor?.editable) {
        fields.push({
            key: "accessor",
            label: fn.accessor.metadata?.label || "Accessor",
            type: getPrimaryInputType(fn.accessor.types)?.fieldType || "SINGLE_SELECT",
            optional: false,
            editable: true,
            advanced: fn.accessor.advanced,
            enabled: fn.accessor.enabled ?? true,
            documentation: fn.accessor.metadata?.description || "",
            value: fn.accessor.value,
            types: fn.accessor.types,
        });
    }
    if (fn.name?.editable) {
        fields.push({
            key: "name",
            label: fn.name.metadata?.label || "Function Name",
            type: getPrimaryInputType(fn.name.types)?.fieldType || "IDENTIFIER",
            optional: fn.name.optional ?? false,
            editable: true,
            advanced: fn.name.advanced,
            enabled: fn.name.enabled ?? true,
            documentation: fn.name.metadata?.description || "",
            value: fn.name.value,
            types: fn.name.types,
            lineRange: fn.name.codedata?.lineRange,
        });
    }
    if (fn.documentation?.editable) {
        fields.push({
            key: "documentation",
            label: fn.documentation.metadata?.label || "Description",
            type: getPrimaryInputType(fn.documentation.types)?.fieldType || "STRING",
            optional: fn.documentation.optional ?? true,
            editable: true,
            advanced: fn.documentation.advanced,
            enabled: fn.documentation.enabled ?? true,
            placeholder: fn.documentation.placeholder,
            documentation: fn.documentation.metadata?.description || "",
            value: fn.documentation.value,
            types: fn.documentation.types,
        });
    }
    if (fn.canAddParameters && fn.schema?.parameter) {
        fields.push(buildParamManagerField(fn, fn.schema.parameter as ParameterModel));
    }
    if (fn.returnType?.editable) {
        fields.push({
            key: "returnType",
            label: fn.returnType.metadata?.label || "Return Type",
            type: "TYPE",
            optional: fn.returnType.optional ?? false,
            editable: true,
            advanced: fn.returnType.advanced,
            enabled: fn.returnType.enabled ?? true,
            documentation: fn.returnType.metadata?.description || "",
            value: fn.returnType.value,
            types: fn.returnType.types,
        });
    }
    return fields;
}

/** ArtifactForm fields ordered by the authored `layout`. Done in the rebuild, not render, so the
 * `fields` array identity stays stable while the user types. */
function buildOrderedArtifactFields(fn: FunctionModel | null | undefined): FormField[] {
    const fields = buildArtifactFields(fn);
    if (!fn?.layout || fields.length < 2) {
        return fields;
    }
    const keys = fields.map((field) => field.key);
    const ordered = orderArtifactFieldKeys(resolveHandlerLayout(fn, keys), keys);
    return ordered
        .map((key) => fields.find((field) => field.key === key))
        .filter((field): field is FormField => !!field);
}

/**
 * Generic add/edit form for a schema-driven trigger handler (unified TriggerModel wire shape) — the
 * connector-agnostic counterpart of the FTP-specific FileIntegrationForm. Every section is driven by
 * schema markers rather than connector names:
 *
 * - variant selection — sibling functions sharing `group`, labelled by `variantLabel`;
 * - read-only markers — properties with codedata.type METADATA_FLAG;
 * - stream/modifier toggles — properties with codedata.type PAYLOAD_MODIFIER, recomposing the
 *   payload type through the templates the connector shipped;
 * - payload schema — the DATA_BINDING parameter (codedata.bindable), bound via the type creator;
 * - opt-in framework params — parameters marked `advanced` (caller and friends);
 * - function annotations — properties with codedata.type COMPLEX_FUNCTION_ANNOTATION (a granular
 *   per-field tree) or ANNOTATION_ATTACHMENT (a connector-synthesized whole-value expression);
 * - a user-renamable name / editable return type (e.g. an MCP tool) — rendered through ArtifactForm
 *   so it gets the real IdentifierField/TypeEditor widgets (type completion, identifier validation)
 *   rather than a plain text box.
 */
export function TriggerHandlerForm(props: TriggerHandlerFormProps) {
    const { serviceModel, isSaving, onSave, onClose, isNew, selectedGroup, serverValidationErrors } = props;
    const { rpcClient } = useRpcContext();

    const [functionModel, setFunctionModel] = useState<FunctionModel | null>(null);
    // The payload param (by name) the type-creator modal is open for — a handler can expose several
    // bindable payloads (e.g. CDC onUpdate's before/after), so we track which one is being defined.
    const [typeEditorParamName, setTypeEditorParamName] = useState<string | null>(null);
    const [isSignatureWarningOpen, setIsSignatureWarningOpen] = useState<boolean>(false);
    const [isAdvancedExpanded, setIsAdvancedExpanded] = useState<boolean>(false);
    const initialSignatureKeyRef = useRef<string | null>(null);

    // The name/return-type/parameters ArtifactForm fields — held separately from `functionModel` and
    // only ever rebuilt from the handler's source-of-truth (initial load / variant switch), never
    // from a keystroke, so the `fields` array identity ArtifactForm receives stays stable while typing.
    const [artifactFields, setArtifactFields] = useState<FormField[]>([]);
    const [isArtifactFieldsValid, setIsArtifactFieldsValid] = useState<boolean>(true);
    const [artifactLineRange, setArtifactLineRange] = useState<LineRange | undefined>(undefined);

    useEffect(() => {
        if (!props.filePath || !rpcClient) {
            return;
        }
        rpcClient.getBIDiagramRpcClient().getEndOfFile({ filePath: props.filePath }).then((res) => {
            setArtifactLineRange({ startLine: res, endLine: res });
        });
    }, [props.filePath, rpcClient]);

    const groupId = selectedGroup ?? (props.functionModel ? handlerGroupId(props.functionModel) : undefined);

    // Still-addable sibling variants of this handler group (e.g. CSV/JSON/XML of onFileChange), from
    // the service's addable catalog — consumed variants and mutually-exclusive siblings are already
    // filtered out (by the language server on the read path, and by addableCatalogOf on the client).
    const addableVariants = useMemo(() => {
        if (!groupId) {
            return [];
        }
        return addableCatalogOf(serviceModel).filter((fn) => handlerGroupId(fn) === groupId);
    }, [serviceModel, groupId]);

    // Seeds the form: add mode from the group's first addable variant, edit mode from the passed model.
    // Seeds once per source model, so a service refetch (e.g. after creating a configurable) that only
    // renews `addableVariants` does not overwrite in-form edits.
    const seededRef = useRef<{ isNew: boolean; source?: FunctionModel; seeded: boolean } | null>(null);
    useEffect(() => {
        const prev = seededRef.current;
        const sourceUnchanged = prev?.isNew === isNew && prev.source === props.functionModel;
        if (sourceUnchanged && prev.seeded) {
            return;
        }
        if (isNew) {
            const initial = props.functionModel ?? addableVariants[0];
            seededRef.current = { isNew, source: props.functionModel, seeded: !!initial };
            setFunctionModel(initial ? cloneDeep(initial) : null);
            setArtifactFields(buildOrderedArtifactFields(initial));
            setIsArtifactFieldsValid(true);
            initialSignatureKeyRef.current = null;
        } else {
            seededRef.current = { isNew, source: props.functionModel, seeded: true };
            setFunctionModel(props.functionModel ? cloneDeep(props.functionModel) : null);
            setArtifactFields(buildOrderedArtifactFields(props.functionModel));
            setIsArtifactFieldsValid(true);
            initialSignatureKeyRef.current = props.functionModel
                ? functionSignatureKey(props.functionModel) : null;
        }
    }, [isNew, props.functionModel, addableVariants]);

    // ----- variant selection -----

    const hasVariants = showsVariantSelector(isNew, functionModel, addableVariants);
    const selectedVariantLabel = functionModel?.variantLabel ?? functionModel?.name?.metadata?.label ?? "";

    const handleVariantChange = (label: string) => {
        const variant = addableVariants.find(
            (fn) => (fn.variantLabel ?? fn.name?.metadata?.label) === label
        );
        if (variant) {
            setFunctionModel(cloneDeep(variant));
            setArtifactFields(buildOrderedArtifactFields(variant));
            setIsArtifactFieldsValid(true);
        }
    };

    // ----- composition flags -----

    const metadataFlags = functionModel ? propertiesOfRole(functionModel, CODEDATA_METADATA_FLAG) : [];
    const modifierFlags = functionModel ? propertiesOfRole(functionModel, CODEDATA_PAYLOAD_MODIFIER) : [];
    const payloadParams = functionModel ? payloadParametersOf(functionModel) : [];
    const payloadParam = payloadParams[0];
    const groupedPayloadParams = functionModel ? groupedPayloadParametersOf(functionModel) : [];

    /** Recomposes every payload param's rendered type after a modifier/schema change. */
    const withRecomposedPayload = (fn: FunctionModel): FunctionModel => {
        const parameters = fn.parameters.map((p) =>
            isPayloadParameter(p) && p.type?.codedata
                ? { ...p, type: { ...p.type, value: composePayloadType(fn, p) } }
                : p
        );
        return { ...fn, parameters };
    };

    // ----- user-renamable name / editable return type / addable parameters -----
    // Most schema-driven handlers ship a fixed name, return type, and parameter list; a repeatable,
    // freely-named handler (e.g. an MCP tool) marks `name.editable` / `returnType.editable` /
    // `canAddParameters` instead so this form asks for them (via `artifactFields`/ArtifactForm below)
    // rather than emitting the catalog's placeholder verbatim. ArtifactForm reports live edits through
    // `onChange`; mirror them onto `functionModel` here so Save picks up the latest value.
    const handleArtifactFieldChange = (fieldKey: string, value: any) => {
        if (fieldKey === "parameters") {
            const newParams = (value as SidePanelParameter[]).map((p) => toParameterModel(p));
            setFunctionModel((prev) => (prev ? withAddedParameters(prev, "parameter", newParams) : prev));
            return;
        }
        setFunctionModel((prev) => {
            if (!prev) {
                return prev;
            }
            if (fieldKey === "name") {
                return { ...prev, name: { ...prev.name, value: String(value) } };
            }
            if (fieldKey === "accessor") {
                return { ...prev, accessor: { ...prev.accessor, value: String(value) } };
            }
            if (fieldKey === "returnType") {
                return { ...prev, returnType: { ...prev.returnType, value: String(value) } };
            }
            if (fieldKey === "documentation") {
                return { ...prev, documentation: { ...prev.documentation, value: String(value) } };
            }
            return prev;
        });
    };

    // From the latest model, so a change the form Copilot makes in the same tick is kept.
    const handleModifierToggle = (key: string, prop: PropertyModel, checked: boolean) => {
        // Modifier flags store their checked state in `value` — "true"/"false" strings, accepted
        // alongside booleans by both this form's composer and the language server's.
        setFunctionModel((prev) => prev && withRecomposedPayload({
            ...prev,
            properties: { ...prev.properties, [key]: { ...prop, value: String(checked) } },
        }));
    };

    // ----- payload schema binding -----

    const labelOfPayload = (param?: ParameterModel) => param?.metadata?.label || "Content Schema";
    // When a handler exposes more than one payload (e.g. CDC onUpdate's before/after), the shared
    // metadata label ("Database Entry") no longer tells them apart — append the param's own name
    // (the identifier used in the generated signature, e.g. `before`) so the user can tell which is
    // which. A single-payload handler keeps the plain label.
    const displayLabelOf = (param?: ParameterModel) => {
        const base = labelOfPayload(param);
        return groupedPayloadParams.length > 1 && param?.name?.value ? `${base} (${param.name.value})` : base;
    };
    // The payload param the type-creator modal is currently open for (by name).
    const typeEditorParam = payloadParams.find((p) => p.name?.value === typeEditorParamName);
    // An included-record databind (e.g. kafka's message shape) defaults the type creator to the
    // import tab — the schema's payload format is sample-driven (JSON) rather than built by hand.
    const typeCreatorDefaultTab =
        typeEditorParam?.type?.codedata?.type === CODEDATA_PAYLOAD_TYPE_INCLUDED_RECORD
            ? "import"
            : "create-from-scratch";

    const handleTypeCreated = (type: Type | string, imports?: Imports) => {
        const targetName = typeEditorParamName;
        setTypeEditorParamName(null);
        if (!functionModel || !targetName) {
            return;
        }
        const typeName = typeof type === "string" ? type : type.name;
        const target = payloadParams.find((p) => p.name?.value === targetName);
        // The parameter keeps its schema-shipped name — only the bound shape changes.
        const editTargets = new Set(target ? editTargetsOf(functionModel, target) : []);
        const parameters = functionModel.parameters.map((p) => {
            if (!isPayloadParameter(p) || !editTargets.has(p)) {
                return p;
            }
            const updatedType: PropertyModel = {
                ...p.type,
                codedata: { ...p.type.codedata, boundType: typeName },
            };
            if (imports) {
                updatedType.imports = imports;
            }
            return { ...p, type: updatedType, enabled: true };
        });
        setFunctionModel(withRecomposedPayload({ ...functionModel, parameters }));
    };

    const handleDeletePayloadSchema = (target: ParameterModel) => {
        if (!functionModel) {
            return;
        }
        const editTargets = new Set(editTargetsOf(functionModel, target));
        const parameters = functionModel.parameters.map((p) =>
            isPayloadParameter(p) && editTargets.has(p)
                ? { ...p, type: { ...p.type, codedata: { ...p.type.codedata, boundType: undefined } } }
                : p
        );
        setFunctionModel(withRecomposedPayload({ ...functionModel, parameters }));
    };

    // ----- opt-in framework params (advanced) -----

    // From the latest model, so an annotation change made in the same tick (e.g. by the form Copilot) is kept.
    const handleAdvancedParamToggle = (param: ParameterModel, checked: boolean) => {
        setFunctionModel((prev) => prev && { ...prev, parameters: prev.parameters.map((p) => (p === param ? { ...p, enabled: checked } : p)) });
    };

    // ----- individually bound HTTP headers -----
    // Reuses HTTP resource's own header editor/list (ResourceForm/Parameters) as-is — same
    // autocomplete header-name list, auto-derived identifier, and "Advanced Configurations" layout —
    // rather than the generic ParamManager, since that's the exact behavior asked for. Lives under the
    // Advanced Configurations section below alongside the fixed opt-in toggles.
    const [headerEditModel, setHeaderEditModel] = useState<ParameterModel | undefined>(undefined);
    const [isNewHeaderParam, setIsNewHeaderParam] = useState<boolean>(false);
    // The exact header object being edited, captured when editing starts — used to find-and-replace
    // it by identity at save time, rather than by array index. HeaderParamEditor's own submit calls
    // both `onChange` (live, once per keystroke/selection) and `onSave` (once, on final submit) for
    // the SAME save action; an index captured once and reused across both, combined with each call
    // independently writing to functionModel from a same-tick stale closure, was producing duplicate
    // parameters (one written by the live onChange, another by onSave, or a slot picked by a since-
    // shifted index) — e.g. both an `@http:Header string x` and an `@http:Header{name:...} string x`
    // for the same header. Object-identity replace is robust to either call firing, in either order.
    const [editingHeaderOriginal, setEditingHeaderOriginal] = useState<ParameterModel | undefined>(undefined);

    const headerTemplate = functionModel?.schema?.header as ParameterModel | undefined;
    const headerParameters = functionModel ? addedParametersOf(functionModel, "header") : [];

    const handleAddHeaderClick = () => {
        if (!headerTemplate) {
            return;
        }
        const fresh = cloneDeep(headerTemplate);
        fresh.name = { ...fresh.name, value: "" };
        fresh.httpParamType = "HEADER";
        setHeaderEditModel(fresh);
        setIsNewHeaderParam(true);
        setEditingHeaderOriginal(undefined);
    };

    const handleHeaderEditClick = (param: ParameterModel) => {
        setHeaderEditModel(param);
        setIsNewHeaderParam(false);
        setEditingHeaderOriginal(param);
    };

    // Live edits (e.g. picking a header name from the autocomplete) only update the in-progress draft
    // shown in the editor — never the committed functionModel — so they can never race with the final
    // save below, which is now the single commit point.
    const handleHeaderChange = (param: ParameterModel) => {
        setHeaderEditModel(param);
    };

    const handleHeaderSave = (param: ParameterModel) => {
        if (!functionModel) {
            return;
        }
        const updated = isNewHeaderParam || !editingHeaderOriginal
            ? [...headerParameters, param]
            : headerParameters.map((p) => (p === editingHeaderOriginal ? param : p));
        setFunctionModel(withAddedParameters(functionModel, "header", updated));
        setHeaderEditModel(undefined);
        setIsNewHeaderParam(false);
        setEditingHeaderOriginal(undefined);
    };

    const handleHeaderCancel = () => {
        setHeaderEditModel(undefined);
        setIsNewHeaderParam(false);
        setEditingHeaderOriginal(undefined);
    };

    const handleHeaderDelete = (param: ParameterModel) => {
        if (!functionModel) {
            return;
        }
        const updated = headerParameters.filter((p) => p !== param);
        setFunctionModel(withAddedParameters(functionModel, "header", updated));
        setHeaderEditModel(undefined);
        setEditingHeaderOriginal(undefined);
    };

    const handleHeadersApply = (rows: Record<string, string>[]) => {
        if (headerTemplate) {
            setFunctionModel((prev) => prev && withAddedParameters(prev, "header",
                applyHeaders(headerTemplate, addedParametersOf(prev, "header"), rows)));
        }
    };

    // ----- annotations -----

    const handleAnnotationChange = (annotationKey: string, updated: PropertyModel) => {
        setFunctionModel((prev) => prev
            ? { ...prev, properties: { ...prev.properties, [annotationKey]: updated } }
            : prev);
    };

    const handleAnnotationImportsChange = (annotationKey: string, imports: Imports) => {
        setFunctionModel((prev) => {
            const annotation = prev?.properties?.[annotationKey] as PropertyModel | undefined;
            if (!prev || !annotation) {
                return prev;
            }
            const updated = { ...annotation, imports: { ...(annotation.imports ?? {}), ...imports } };
            return { ...prev, properties: { ...prev.properties, [annotationKey]: updated } };
        });
    };

    // ----- expression diagnostics (annotation leaves) -----

    const fieldRefs = useRef<Record<string, AnnotationExpressionFieldHandle | null>>({});
    const [diagnosticsByField, setDiagnosticsByField] = useState<Record<string, Diagnostic[]>>({});
    const [validationStateByField, setValidationStateByField] = useState<Record<string, { isValidating: boolean }>>({});

    // Keyed on the variant identity (group + schema-shipped variant label), not `name.value`: the
    // latter is user-editable for handlers like an MCP tool (name.editable), so keying on it here —
    // and on the annotation section below — would wipe every annotation leaf's in-progress state on
    // every keystroke of a rename. `groupId`/`selectedVariantLabel` only change on an actual variant
    // switch or when editing a different handler, which is when annotation tracking should reset.
    useEffect(() => {
        setDiagnosticsByField({});
        setValidationStateByField({});
        fieldRefs.current = {};
    }, [groupId, selectedVariantLabel]);

    const registerFieldRef = useCallback((key: string, handle: AnnotationExpressionFieldHandle | null) => {
        if (handle) {
            fieldRefs.current[key] = handle;
        } else {
            delete fieldRefs.current[key];
        }
    }, []);

    const handleFieldDiagnostics = useCallback((key: string, diagnostics: Diagnostic[]) => {
        setDiagnosticsByField((prev) => ({ ...prev, [key]: diagnostics }));
    }, []);

    const handleFieldValidationState = useCallback((key: string, state: { isValidating: boolean }) => {
        setValidationStateByField((prev) => ({ ...prev, [key]: state }));
    }, []);

    const hasErrorDiagnostics = useMemo(
        () => Object.values(diagnosticsByField).some((diags) => diags?.some((d) => d.severity === 1)),
        [diagnosticsByField]
    );
    const hasPendingValidation = useMemo(
        () => Object.values(validationStateByField).some((s) => s?.isValidating),
        [validationStateByField]
    );

    // ----- save -----

    const hasSignatureChanged = (): boolean => {
        if (isNew || !functionModel || !initialSignatureKeyRef.current) {
            return false;
        }
        return functionSignatureKey(functionModel) !== initialSignatureKeyRef.current;
    };

    const handleSave = async () => {
        if (!functionModel) {
            return;
        }
        // Save-time revalidation of annotation expression fields — the authoritative gate, since
        // typing-time diagnostics are debounced and swallow LS errors silently.
        const liveRefs = Object.values(fieldRefs.current).filter(
            (handle): handle is AnnotationExpressionFieldHandle => handle !== null && handle !== undefined
        );
        if (liveRefs.length > 0) {
            const allDiagnostics = await Promise.all(liveRefs.map((h) => h.revalidate()));
            if (allDiagnostics.some((diags) => diags.some((d) => d.severity === 1))) {
                return;
            }
        }
        if (hasSignatureChanged()) {
            setIsSignatureWarningOpen(true);
            return;
        }
        onSave({ ...functionModel, enabled: true }, isNew);
    };

    const confirmSignatureChangeSave = () => {
        setIsSignatureWarningOpen(false);
        if (functionModel) {
            onSave({ ...functionModel, enabled: true }, isNew);
        }
    };

    const isSaveDisabled = hasErrorDiagnostics || hasPendingValidation
        || (artifactFields.length > 0 && !isArtifactFieldsValid);
    const saveTooltip = useMemo(() => {
        if (isSaving) {
            return "Saving...";
        }
        if (hasPendingValidation) {
            return "Waiting for expression diagnostics...";
        }
        if (isSaveDisabled) {
            return "Fix validation errors";
        }
        return "Save";
    }, [isSaveDisabled, isSaving, hasPendingValidation]);

    const payloadContext: GeneralPayloadContext = {
        protocol: serviceModel.listenerProtocol || serviceModel.moduleName,
        filterType: functionModel?.metadata?.label || "",
    };

    const sections = useMemo(
        () => functionModel ? resolveHandlerLayout(functionModel, artifactFields.map((field) => field.key)) : [],
        [functionModel, artifactFields]
    );

    useHandlerUnitsAssist({
        units: sections.flatMap((section) => section.units),
        headerTemplate,
        headers: headerParameters,
        onParamToggle: handleAdvancedParamToggle,
        onModifierToggle: handleModifierToggle,
        onHeadersApply: handleHeadersApply,
    });

    if (!functionModel) {
        return null;
    }

    const infoBannerText = functionModel.metadata?.notice;
    // Handler-level documentation. It rides on the function model, so selecting a different variant
    // (which swaps the whole model) re-renders this with the new variant's text. Rendered only when
    // non-empty — most handlers ship no description.
    const handlerDescription = functionModel.metadata?.description?.trim();
    const showAnnotationsDivider = hasVariants || metadataFlags.length > 0 || modifierFlags.length > 0;

    const advancedSections = sections.filter((section) => section.advanced);
    const looseAdvancedUnits = sections
        .filter((section) => !section.advanced && !section.label)
        .flatMap((section) => section.units.filter((unit) => ADVANCED_KINDS.has(unit.kind)));
    const bodySections = sections
        .filter((section) => !section.advanced)
        .map((section) => section.label
            ? section
            : { ...section, units: section.units.filter((unit) => !ADVANCED_KINDS.has(unit.kind)) })
        .filter((section) => section.units.length > 0);
    const hasAdvancedBox = looseAdvancedUnits.length > 0 || advancedSections.length > 0;
    // MCP presents its advanced box itself; the layout metadata still decides what goes in it.
    const isMcpAdvanced = isMcpModule(serviceModel.moduleName);

    const firstAnnotationSectionKey = bodySections
        .find((section) => section.units.some((unit) => unit.kind === "ANNOTATION"))?.key;

    // ----- per-unit renderers -----

    const renderVariant = (): ReactNode => hasVariants ? (
        /* Variant selection — sibling functions of the same group */
        <Dropdown
            id="trigger-handler-variant"
            label={payloadParam?.type?.metadata?.label ? "Format" : "Variant"}
            items={isNew
                ? addableVariants.map((fn) => ({
                    value: fn.variantLabel ?? fn.name?.metadata?.label ?? fn.name?.value ?? "",
                }))
                : [{ value: selectedVariantLabel }]}
            value={selectedVariantLabel}
            onValueChange={handleVariantChange}
            disabled={!isNew}
        />
    ) : null;

    /* Handler documentation — updates with the selected variant, hidden when empty */
    const renderDescription = (): ReactNode =>
        handlerDescription ? <MarkdownDescription description={handlerDescription} /> : null;

    /* User-renamable name / editable return type / addable parameters (e.g. an MCP
       tool). Rendered through ArtifactForm — the same IdentifierField/TypeEditor/
       ParamManager widgets (type completion, identifier validation, inline param
       table) the rest of the visualizer uses — with its own Save button hidden since
       this form's Save (below) owns the actual save. */
    const renderArtifactForm = (): ReactNode =>
        artifactFields.length > 0 && props.filePath && artifactLineRange ? (
            <ArtifactForm
                fileName={props.filePath}
                targetLineRange={artifactLineRange}
                fields={artifactFields}
                nestedForm={true}
                hideSaveButton={true}
                preserveFieldOrder={true}
                onChange={handleArtifactFieldChange}
                onValidityChange={setIsArtifactFieldsValid}
                onSubmit={() => { }}
            />
        ) : null;

    /* Read-only markers + modifier toggles (e.g. Rows, Stream) */
    const renderFlagsRun = (units: HandlerUnit[]): ReactNode => (
        <FlagsColumn>
            {units.map((unit) => {
                const key = unit.propertyKey ?? unit.id;
                const prop = unit.property ?? functionModel.properties?.[key];
                if (!prop) {
                    return null;
                }
                const isMetadata = unit.kind === "FLAG";
                return (
                    <div key={key}>
                        <AssistMark fieldKey={key} />
                        <CheckBoxGroup direction="vertical">
                            <CheckBox
                                label={prop.metadata?.label ?? key}
                                checked={isMetadata ? true : isModifierActive(prop)}
                                disabled={isMetadata ? true : prop.editable === false}
                                onChange={isMetadata ? () => { } : (checked) => handleModifierToggle(key, prop, checked)}
                                sx={{ description: prop.metadata?.description ?? "" }}
                            />
                        </CheckBoxGroup>
                    </div>
                );
            })}
        </FlagsColumn>
    );

    /* Payload schema — one section per binding group (CDC onUpdate's before/after share a group and
       render as a single section; see groupedPayloadParams). */
    const renderPayload = (unit: HandlerUnit): ReactNode => {
        const displayParam = boundRepresentativeOf(functionModel, unit.parameter);
        if (displayParam.type?.codedata?.bindable !== true) {
            return null;
        }
        const label = displayLabelOf(displayParam);
        const key = bindingGroupDiverges(functionModel, displayParam)
            ? (displayParam.name?.value ?? label)
            : (bindingGroupOf(displayParam) ?? displayParam.name?.value ?? label);
        return (
            <Fragment key={key}>
                {hasDefaultPayload(displayParam) ? (
                    <AddButtonWrapper>
                        <Tooltip
                            content={displayParam.metadata?.description
                                || `Define ${label} for easier access in the flow diagram`}
                            position="bottom"
                        >
                            <LinkButton onClick={() => setTypeEditorParamName(displayParam.name?.value ?? null)}>
                                <Codicon name="add" />
                                Define {label}
                            </LinkButton>
                        </Tooltip>
                    </AddButtonWrapper>
                ) : (
                    <div style={{ marginTop: 16 }}>
                        <Typography variant="body2" sx={{ marginBottom: 8 }}>
                            {label}
                        </Typography>
                        {/* The card shows the fully composed payload type (array/stream wrapper
                            applied) next to the parameter name — mirroring the generated handler
                            signature. Composition follows the active modifiers via
                            composePayloadType, so the chip re-renders when Stream is toggled.
                            Editing opens the inline schema editor, which strips the wrapper to
                            the bare element for editing and re-applies it on save; we decompose
                            that composed result back to the bound element (so recomposition
                            doesn't compound the wrapper), and let the name follow the editor. A
                            bindable payload is always editable, so force it on regardless of the
                            shipped flag. Some connectors (kafka, rabbitmq, the SQL CDC triggers)
                            bind to a fixed, structural identifier (records/message/before/after)
                            that the user never renames — those ship the payload's own
                            codedata.nameEditable:false (a PAYLOAD_TYPE-scoped flag, distinct
                            from the generic Parameter.name.editable used elsewhere for plain
                            identifier renaming), so we drop the Name field from both the card
                            and the editor and only let the bound type change. FTP's content
                            param leaves nameEditable unset (defaults true) and keeps the full
                            name+type editor. */}
                        <Parameters
                            parameters={[{
                                ...displayParam,
                                editable: true,
                                type: {
                                    ...displayParam.type,
                                    value: composePayloadType(functionModel, displayParam),
                                },
                            }]}
                            hideName={displayParam.type?.codedata?.nameEditable === false}
                            onChange={(edited) => {
                                if (edited.length === 0) {
                                    handleDeletePayloadSchema(displayParam);
                                    return;
                                }
                                const [editedPayload] = edited;
                                const editedElement = decomposePayloadType(
                                    functionModel, displayParam, editedPayload.type?.value ?? "");
                                const editedName = editedPayload.name?.value;
                                const editTargets = new Set(
                                    editTargetsOf(functionModel, displayParam)
                                );
                                const parameters = functionModel.parameters.map((p) => {
                                    if (!isPayloadParameter(p) || !editTargets.has(p)) {
                                        return p;
                                    }
                                    const isTarget = p === displayParam;
                                    return {
                                        ...p,
                                        name: isTarget && editedName !== undefined
                                            ? { ...p.name, value: editedName }
                                            : p.name,
                                        type: {
                                            ...p.type,
                                            imports: editedPayload.type?.imports ?? p.type?.imports,
                                            codedata: {
                                                ...p.type?.codedata,
                                                boundType: editedElement,
                                            },
                                        },
                                        enabled: true,
                                    };
                                });
                                setFunctionModel(
                                    withRecomposedPayload({ ...functionModel, parameters }));
                            }}
                            showPayload={true}
                            typeLabel={label}
                        />
                    </div>
                )}
            </Fragment>
        );
    };

    /* Function annotations — schema-shipped granular trees */
    const renderAnnotation = (unit: HandlerUnit): ReactNode => {
        const key = unit.propertyKey ?? unit.id;
        const annotation = unit.property ?? functionModel.properties?.[key];
        if (!annotation) {
            return null;
        }
        return (
            <AnnotationConfigSection
                // Keyed on the variant identity, not the user-editable name value
                // — see the effect above for why.
                key={`${groupId}-${selectedVariantLabel}-${key}`}
                annotationKey={key}
                annotation={annotation}
                filePath={props.filePath}
                targetLineRange={functionModel.codedata?.lineRange ?? artifactLineRange}
                disabled={isSaving}
                onChange={isMcpAdvanced
                    ? (annotationKey, updated) => handleAnnotationChange(annotationKey, withMcpToolRules(updated))
                    : handleAnnotationChange}
                onImportsChange={handleAnnotationImportsChange}
                registerFieldRef={registerFieldRef}
                onDiagnosticsChange={handleFieldDiagnostics}
                onValidationStateChange={handleFieldValidationState}
                plain={isMcpAdvanced}
                isFieldShown={isMcpAdvanced ? isMcpToolFieldShown : undefined}
            />
        );
    };

    /* Opt-in framework params (caller and friends) + individually bound HTTP headers */
    const renderAdvancedBody = (units: HandlerUnit[], inLabeledGroup = false): ReactNode => {
        const params = units.flatMap((unit) => unit.kind === "ADVANCED_PARAM" && unit.parameter ? [{ id: unit.id, param: unit.parameter }] : []);
        const withHeaders = units.some((unit) => unit.kind === "HEADERS") && headerTemplate;
        return (
            <>
                {params.map(({ id, param }, index) => (
                    <div key={id}>
                        <AssistMark fieldKey={paramPath(id)} />
                        <CheckBoxGroup direction="vertical">
                            <CheckBox
                                label={param.metadata?.label}
                                checked={param.enabled}
                                onChange={(checked) => handleAdvancedParamToggle(param, checked)}
                                sx={{
                                    marginTop: index === 0 ? 0 : 8,
                                    description: param.metadata?.description,
                                }}
                            />
                        </CheckBoxGroup>
                    </div>
                ))}
                {withHeaders && (
                    <div>
                        <AssistMark fieldKey={HEADERS_GROUP} />
                        <Typography variant="body2" sx={{ marginTop: 12, marginBottom: 0 }}>
                            {headerTemplate.metadata?.label || "HTTP Headers"}
                        </Typography>
                        {!inLabeledGroup && headerTemplate.metadata?.description && (
                            <Typography
                                variant="body3"
                                sx={{ color: "var(--vscode-descriptionForeground)", marginBottom: 4 }}
                            >
                                {headerTemplate.metadata.description}
                            </Typography>
                        )}
                        {renderHeaderControls()}
                    </div>
                )}
            </>
        );
    };

    /* The individually bound headers: their list, the open editor, and the add button */
    const renderHeaderControls = (): ReactNode => (
        <>
            {headerParameters.map((param, index) => (
                <HeaderParamItem
                    key={`header-${index}`}
                    param={param}
                    onDelete={handleHeaderDelete}
                    onEditClick={handleHeaderEditClick}
                />
            ))}
            {headerEditModel && (
                <HeaderParamEditor
                    isNew={isNewHeaderParam}
                    param={headerEditModel}
                    onChange={handleHeaderChange}
                    onSave={handleHeaderSave}
                    onCancel={handleHeaderCancel}
                    type="HEADER"
                />
            )}
            {!headerEditModel && (
                <HeaderAddButtonWrapper>
                    <LinkButton onClick={handleAddHeaderClick}>
                        <Codicon name="add" />
                        <>Header</>
                    </LinkButton>
                </HeaderAddButtonWrapper>
            )}
        </>
    );

    /** One section's units, batched into the chrome each kind needs. */
    const renderSectionUnits = (section: ResolvedSection): ReactNode[] => {
        const plain = !!section.label;
        const units = section.units;
        const firstAnnotationIndex = units.findIndex((unit) => unit.kind === "ANNOTATION");
        const nodes: ReactNode[] = [];
        const push = (key: string, node: ReactNode) => {
            if (node) {
                nodes.push(<Fragment key={key}>{node}</Fragment>);
            }
        };
        const runFrom = (from: number, kinds: HandlerUnitKindSet): HandlerUnit[] => {
            const run: HandlerUnit[] = [];
            for (let i = from; i < units.length && kinds.has(units[i].kind); i++) {
                run.push(units[i]);
            }
            return run;
        };

        let index = 0;
        while (index < units.length) {
            const unit = units[index];
            switch (unit.kind) {
                case "VARIANT":
                    push(unit.id, renderVariant());
                    index++;
                    break;
                case "DESCRIPTION":
                    push(unit.id, renderDescription());
                    index++;
                    break;
                case "ARTIFACT_FIELD": {
                    const run = runFrom(index, ARTIFACT_KINDS);
                    push("$artifact", renderArtifactForm());
                    index += run.length;
                    break;
                }
                case "FLAG":
                case "MODIFIER": {
                    const run = runFrom(index, FLAG_KINDS);
                    push(`flags-${unit.id}`, renderFlagsRun(run));
                    index += run.length;
                    break;
                }
                case "PAYLOAD":
                    push(`payload-${unit.id}`, renderPayload(unit));
                    index++;
                    break;
                case "ANNOTATION": {
                    const isFirstRun = section.key === firstAnnotationSectionKey && index === firstAnnotationIndex;
                    if (!plain && isFirstRun && showAnnotationsDivider) {
                        nodes.push(<Divider key={`annotations-divider-${unit.id}`} />);
                    }
                    push(`annotation-${unit.id}`, renderAnnotation(unit));
                    index++;
                    break;
                }
                case "ADVANCED_PARAM":
                case "HEADERS": {
                    const run = runFrom(index, ADVANCED_KINDS);
                    push(`advanced-${unit.id}`, renderAdvancedBody(run, plain));
                    index += run.length;
                    break;
                }
                default:
                    index++;
                    break;
            }
        }
        return nodes;
    };


    return (
        <DataBrowserScope fileName={props.filePath} targetLineRange={functionModel?.codedata?.lineRange}>
            {isSaving && <ProgressIndicator id="trigger-handler-form-loading-bar" />}
            <PanelBody>
                <EditorContentColumn>
                    {infoBannerText && (
                        <InfoBanner>
                            <Codicon name="info" sx={{ marginTop: 2 }} />
                            <Typography variant="body3" sx={{ color: "var(--vscode-foreground)" }}>
                                {infoBannerText}
                            </Typography>
                        </InfoBanner>
                    )}

                    {serverValidationErrors?.length > 0 && (
                        <ErrorBanner
                            errorMsg={serverValidationErrors.map((error) => error.message).join("\n")}
                        />
                    )}

                    {bodySections.map((section) => {
                        const body = renderSectionUnits(section);
                        if (body.length === 0) {
                            return null;
                        }
                        return (
                            <Fragment key={section.key}>
                                {section.label && (
                                    <>
                                        <Divider />
                                        <Typography variant="body2">{section.label}</Typography>
                                        {section.description && (
                                            <Typography
                                                variant="body3"
                                                sx={{
                                                    color: "var(--vscode-descriptionForeground)",
                                                    marginBottom: 4,
                                                }}
                                            >
                                                {section.description}
                                            </Typography>
                                        )}
                                    </>
                                )}
                                {body}
                            </Fragment>
                        );
                    })}

                    {hasAdvancedBox && (
                        <>
                            <Divider />
                            <CollapsibleHeader onClick={() => setIsAdvancedExpanded(!isAdvancedExpanded)}>
                                <Codicon
                                    name={isAdvancedExpanded ? "chevron-down" : "chevron-right"}
                                    sx={{ marginRight: 4 }}
                                />
                                <Typography variant="body3">Advanced Configurations</Typography>
                                <SectionChanges keys={unitKeys([...looseAdvancedUnits, ...advancedSections.flatMap((section) => section.units)])}
                                    onReveal={() => setIsAdvancedExpanded(true)} />
                            </CollapsibleHeader>
                            <CollapsibleContent isExpanded={isAdvancedExpanded}>
                                {isMcpAdvanced && (
                                    <McpAdvancedSection
                                        looseUnits={looseAdvancedUnits}
                                        sections={advancedSections}
                                        headerTemplate={headerTemplate}
                                        headerControls={renderHeaderControls()}
                                        onParamToggle={handleAdvancedParamToggle}
                                        renderOtherUnits={renderSectionUnits}
                                    />
                                )}
                                {!isMcpAdvanced && looseAdvancedUnits.length > 0 && renderAdvancedBody(looseAdvancedUnits)}
                                {!isMcpAdvanced && advancedSections.map((section) => {
                                    const body = renderSectionUnits(section);
                                    if (body.length === 0) {
                                        return null;
                                    }
                                    return (
                                        <Fragment key={section.key}>
                                            <Typography variant="body2" sx={{ marginTop: 12, marginBottom: 0 }}>
                                                {section.label}
                                            </Typography>
                                            {section.description && (
                                                <Typography
                                                    variant="body3"
                                                    sx={{
                                                        color: "var(--vscode-descriptionForeground)",
                                                        marginBottom: 4,
                                                    }}
                                                >
                                                    {section.description}
                                                </Typography>
                                            )}
                                            {body}
                                        </Fragment>
                                    );
                                })}
                            </CollapsibleContent>
                        </>
                    )}
                </EditorContentColumn>
                <ActionButtons
                    primaryButton={{
                        text: isSaving ? "Saving..." : "Save",
                        onClick: handleSave,
                        tooltip: saveTooltip,
                        disabled: isSaving || isSaveDisabled,
                        loading: isSaving,
                    }}
                    secondaryButton={{
                        text: "Cancel",
                        onClick: onClose,
                        tooltip: "Cancel",
                        disabled: isSaving,
                    }}
                    sx={{ justifyContent: "flex-end" }}
                />
            </PanelBody>

            <WarningPopup
                isOpen={isSignatureWarningOpen}
                onContinue={confirmSignatureChangeSave}
                onCancel={() => setIsSignatureWarningOpen(false)}
                message={SIGNATURE_CHANGE_BODY_WARNING}
            />

            <EntryPointTypeCreator
                isOpen={!!typeEditorParam}
                onClose={() => setTypeEditorParamName(null)}
                onTypeCreate={handleTypeCreated}
                initialTypeName={"Content"}
                modalTitle={`Define ${displayLabelOf(typeEditorParam)}`}
                payloadContext={payloadContext}
                defaultTab={typeCreatorDefaultTab}
                modalWidth={650}
                modalHeight={600}
            />
        </DataBrowserScope>
    );
}

export default TriggerHandlerForm;
