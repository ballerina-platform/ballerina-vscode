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

import { cloneDeep } from "lodash";
import { ELineRange, NodeProperties, Property, RecordTypeField, ToolParameterItem, ToolParameters,
    ToolParametersValue, ValueTypeConstraint, getPrimaryInputType } from "@wso2/ballerina-core";
import {
    ApprovalFunctionParam, FormField, FormImports, FormValues, PARAMETER_KINDS, Parameter, isNodeTypeField
} from "@wso2/ballerina-side-panel";
import { takesTypedesc } from "../../../utils/type-constraint";
import { withListElementImports } from "../../../utils/node-property-utils";

const SQL_PARAMETERIZED_TYPES = ["sql:ParameterizedQuery", "sql:ParameterizedCallQuery"];
const isSqlParameterizedField = (field: FormField): boolean =>
    field.types?.some(t => t.ballerinaType && SQL_PARAMETERIZED_TYPES.includes(t.ballerinaType)) ?? false;

/**
 * Whether the field is the type a call infers its result from. `targetType` and `rowType` are matched by key as well,
 * for properties that carry no `PARAM_FOR_TYPE_INFER` kind, but a typedesc parameter of either name is an argument.
 */
export function isInferredResultTypeField(field: FormField): boolean {
    return field.codedata?.kind === "PARAM_FOR_TYPE_INFER"
        || ((field.key === "targetType" || field.key === "rowType") && !PARAMETER_KINDS.has(field.codedata?.kind));
}

/** The type a tool parameter is declared with. */
function getToolParameterType(field: FormField): { fieldType?: string; ballerinaType?: string } | undefined {
    let inputType = getPrimaryInputType(field.types);
    if (inputType?.fieldType === "SINGLE_SELECT" && !inputType.ballerinaType) {
        inputType = field.types?.find(t => t.ballerinaType) || inputType;
    }
    return inputType;
}

export function createToolInputFields(filteredNodeParameterFields: FormField[]): FormField[] {
    const paramManagerValues = filteredNodeParameterFields
        .filter(field => !field.optional
            && !(field.key === "targetType" && isInferredResultTypeField(field))
            && !isSqlParameterizedField(field)
            // A tool's inputs come from the model as JSON, and the AI compiler plugin rejects a parameter that is no
            // anydata. A typedesc is left to its mapping, where the user names the type.
            && !takesTypedesc(field.types))
        .map((field, idx) => {
            const cleanKey = field.key.replace(/^\$/, '');
            const inputType = getToolParameterType(field);
            return {
                id: idx,
                icon: "",
                key: field.key,
                value: `${inputType?.ballerinaType || inputType?.fieldType} ${cleanKey}`,
                identifierEditable: true,
                identifierRange: {
                    fileName: "functions.bal",
                    startLine: { line: 0, offset: 0 },
                    endLine: { line: 0, offset: 0 }
                },
                formValues: {
                    variable: cleanKey,
                    type: inputType?.ballerinaType,
                    parameterDescription: field.documentation || ""
                }
            }
        });

    const paramManagerFormFields: FormField[] = [
        {
            key: "type",
            label: "Type",
            type: "TYPE",
            optional: false,
            advanced: false,
            editable: true,
            enabled: true,
            hidden: false,
            documentation: "Type of the parameter",
            value: "",
            advanceProps: [],
            diagnostics: [],
            metadata: { label: "Type", description: "Type of the parameter" },
            types: [{ fieldType: "TYPE", selected: false }],
        },
        {
            key: "variable",
            label: "Name",
            type: "IDENTIFIER",
            optional: false,
            advanced: false,
            editable: true,
            enabled: true,
            hidden: false,
            documentation: "Name of the parameter",
            value: "",
            advanceProps: [],
            diagnostics: [],
            metadata: { label: "Name", description: "Name of the parameter" },
            types: [{ fieldType: "IDENTIFIER", selected: false }],
        },
        {
            key: "parameterDescription",
            label: "Description",
            type: "STRING",
            optional: true,
            advanced: false,
            editable: true,
            enabled: true,
            hidden: false,
            documentation: "Description of the parameter",
            value: "",
            advanceProps: [],
            diagnostics: [],
            metadata: { label: "Description", description: "Description of the parameter" },
            types: [{ fieldType: "STRING", selected: false }]
        }
    ];

    return [
        {
            key: "parameters",
            label: "Tool Inputs",
            type: "PARAM_MANAGER",
            optional: true,
            advanced: false,
            editable: false,
            enabled: true,
            hidden: false,
            documentation: "Define the inputs the agent must provide when invoking this tool.",
            value: paramManagerValues,
            advanceProps: [],
            diagnostics: [],
            types: [{ fieldType: "PARAM_MANAGER", selected: false }],
            paramManagerProps: {
                paramValues: paramManagerValues,
                formFields: paramManagerFormFields,
                inScope: true,
                handleParameter: function (parameter: Parameter): Parameter {
                    return parameter;
                }
            }
        }
    ];
}


/** A tool's mappings use its inputs, so the inputs are in scope of the form's other fields. */
export const withInputsInScope = (fields: FormField[]): FormField[] => fields.map((field) =>
    field.paramManagerProps ? { ...field, paramManagerProps: { ...field.paramManagerProps, inScope: true } } : field);

export function createDefaultParameterValue({ value, parameterDescription, type }: { value: string, parameterDescription?: string, type?: string }): ValueTypeConstraint {
    const defaultMetadata = {
        label: "",
        description: "",
    };
    return {
        metadata: defaultMetadata,
        valueType: "",
        value: {
            variable: {
                value,
                metadata: defaultMetadata,
                valueType: "",
                optional: false,
                editable: false,
                advanced: false
            },
            parameterDescription: {
                value: parameterDescription || "",
                metadata: defaultMetadata,
                valueType: "",
                optional: false,
                editable: false,
                advanced: false
            },
            type: {
                value: type || "",
                metadata: defaultMetadata,
                valueType: "",
                optional: false,
                editable: false,
                advanced: false
            }
        },
        optional: false,
        editable: false,
        advanced: false
    };
}

export function createToolParameters(): ToolParameters {
    return {
        metadata: {
            label: "Tool Inputs",
            description: "Define the inputs the agent must provide when invoking this tool."
        },
        types: [
            {
                fieldType: "REPEATABLE_PROPERTY",
                selected: false,
                template: {
                    metadata: {
                        label: "Parameter",
                        description: "Function parameter"
                    },
                    types: [{ fieldType: "FIXED_PROPERTY", selected: false }],
                    value: {
                        type: {
                            metadata: {
                                label: "Type",
                                description: "Type of the parameter"
                            },
                            types: [{ fieldType: "TYPE", selected: false }],
                            value: "",
                            optional: false,
                            editable: true,
                            advanced: false,
                            hidden: false
                        },
                        variable: {
                            metadata: {
                                label: "Name",
                                description: "Name of the parameter"
                            },
                            types: [{ fieldType: "IDENTIFIER", selected: false }],
                            value: "",
                            optional: false,
                            editable: true,
                            advanced: false,
                            hidden: false
                        },
                        parameterDescription: {
                            metadata: {
                                label: "Description",
                                description: "Description of the parameter"
                            },
                            valueType: "STRING",
                            value: "",
                            optional: true,
                            editable: true,
                            advanced: false,
                            hidden: false
                        }
                    },
                    optional: false,
                    editable: false,
                    advanced: false,
                    hidden: false
                }
            }],
        value: {},
        optional: true,
        editable: false,
        advanced: false,
        hidden: false
    };
}

export const updateToolParameters = (params: ToolParameterItem[], baseParams?: ToolParameters): ToolParameters => {
    const newToolParameters = baseParams ? cloneDeep(baseParams) : createToolParameters();
    const paramKeys = params.map((param: ToolParameterItem) => param.formValues.variable);

    if (newToolParameters.value && typeof newToolParameters.value === "object" && !Array.isArray(newToolParameters.value)) {
        // Remove keys that are no longer present
        Object.keys(newToolParameters.value).forEach((key) => {
            if (!paramKeys.includes(key)) {
                delete (newToolParameters.value as ToolParametersValue)[key];
            }
        });

        // Add or update parameters
        paramKeys.forEach((key: string) => {
            const paramData = params.find((param: ToolParameterItem) => param.formValues.variable === key)?.formValues;
            const existingParam = (newToolParameters.value as ToolParametersValue)[key];

            if (existingParam?.value?.variable) {
                existingParam.value.variable.value = paramData?.variable || key;
                existingParam.value.parameterDescription.value = paramData?.parameterDescription || "";
                existingParam.value.type.value = paramData?.type || "";
            } else {
                (newToolParameters.value as ToolParametersValue)[key] = createDefaultParameterValue({
                    value: paramData?.variable || key,
                    parameterDescription: paramData?.parameterDescription,
                    type: paramData?.type,
                });
            }
        });
    }
    return newToolParameters;
};

export const cleanServerUrl = (url: string): string | null => {
    if (url === null || url === undefined) return null;
    return url.replace(/^"|"$/g, '').trim();
};

export const HIDDEN_TOOL_NODE_PROPERTY_KEYS = ["variable", "checkError", "connection", "resourcePath"];

export function prepareToolInputFields(fields: FormField[]): FormField[] {
    const includedKeys: string[] = [];
    fields.forEach((field, idx) => {
        if (HIDDEN_TOOL_NODE_PROPERTY_KEYS.includes(field.key)) {
            field.hidden = true;
            return;
        }
        if (isSqlParameterizedField(field)) {
            field.value = "";
        }
        if (isInferredResultTypeField(field)) {
            if (field.types?.[0]?.fieldType === "RECORD_FIELD_SELECTOR") {
                field.optional = false;
                field.advanced = false;
            } else {
                field.optional = true;
                field.advanced = true;
                field.value = field?.defaultValue || "";
                return;
            }
        }
        // The tool's return type. A typedesc parameter is a TYPE field too, but it is an argument to map.
        if (isNodeTypeField(field)) {
            fields[idx].documentation = "The data type this tool will return to the agent.";
            return;
        }
        // A typedesc maps to a type the user picks: no tool input of its name exists to map it to.
        if (field.optional == false && field.key != "type" && !isSqlParameterizedField(field)
            && !takesTypedesc(field.types)) {
            const rawValue = field.key.startsWith('$') ? "'" + field.key.substring(1) : field.key;
            field.value = rawValue;
        }
        field.label = `${field.label} Mapping`;
        if (field.type === "SQL_QUERY" && field.types
            && !field.types.some(t => t.ballerinaType === "sql:ParameterizedQuery")) {
            field.type = "EXPRESSION";
            field.types = field.types.map(t => ({ ...t, selected: t.fieldType === "EXPRESSION" }));
        }
        includedKeys.push(field.key);
    });
    return fields.filter(field => includedKeys.includes(field.key));
}

/**
 * A tool's property set to the value mapped to it in the form, with the imports that value needs: what the field's
 * helper imported, such as the module of a type picked for a typedesc argument, and for a list, what its elements'
 * helpers imported. Without them the tool's call names a module the source never imports.
 */
export function withMappedValue(property: Property, key: string, value: unknown, formImports?: FormImports): Property {
    const imports = withListElementImports(formImports?.[key], value, formImports);
    return {
        ...property,
        value: value as Property["value"],
        ...(imports ? { imports: { ...(property.imports ?? {}), ...imports } } : {}),
    };
}

const CODE_FENCE_REGEX = /```[\s\S]*?```/g;

// LS descriptions can embed fenced code samples that are noise in a form field.
export const stripCodeFences = (text: string): string => text.replace(CODE_FENCE_REGEX, "").trim();

// Same, for fields that must stay on a single line (tool descriptions are written into source).
export const stripCodeFencesInline = (text: string): string =>
    text.replace(CODE_FENCE_REGEX, "").replace(/\r?\n/g, " ").trim();

// Form keys of the "Requires Approval" control. The checkbox is the field itself; these two are
// registered by the side-panel ApprovalEditor.
export const APPROVAL_FUNCTION_KEY = "approvalFunction";
export const GENERATE_APPROVAL_FUNCTION_KEY = "generateApprovalFunction";

// Prefill state for the "Requires Approval" control when editing a tool that already has the gate set.
export interface ExistingApprovalConfig {
    functionName?: string;
}

// The prefill from what the language server reports about a tool's @ai:AgentTool annotation: no gate when it
// doesn't require approval; otherwise the gate, with the local function it names, if any. A qualified or inline
// function isn't reported, so it reads as a gate without an attached function.
export function existingApprovalConfig(
    requiresApproval?: boolean, approvalFunction?: string
): ExistingApprovalConfig | undefined {
    if (!requiresApproval) {
        return undefined;
    }
    return approvalFunction ? { functionName: approvalFunction } : {};
}

// What a tool's edit form opened with: the "Requires Approval" control's state, and the `requiresApproval` value
// as written in the annotation (reported by the language server).
export interface InitialApproval {
    checked: boolean;
    functionName: string;
    source?: string;
}

export function initialApproval(existing: ExistingApprovalConfig | undefined, source?: string): InitialApproval {
    return { checked: existing !== undefined, functionName: existing?.functionName ?? "", source };
}

const isChecked = (value: unknown) => value === true || value === "true";

const submittedFunctionName = (data: FormValues): string =>
    typeof data[APPROVAL_FUNCTION_KEY] === "string" ? data[APPROVAL_FUNCTION_KEY].trim() : "";

// The `requiresApproval` value the control's submitted state stands for, or undefined when the gate is off.
export function resolveApprovalSource(data: FormValues): string | undefined {
    if (!isChecked(data["requiresApproval"])) return undefined;
    return submittedFunctionName(data) || "true";
}

// The control only shows `true` or a local function, so a qualified reference (`mod:fn`) or an inline function
// opens as a ticked box with no function. While the control is left as it opened, the value as written stands.
function keepsWrittenApproval(data: FormValues, initial?: InitialApproval): initial is InitialApproval & {
    source: string;
} {
    if (initial?.source === undefined) return false;
    const checked = isChecked(data["requiresApproval"]);
    return checked === initial.checked && (!checked || submittedFunctionName(data) === initial.functionName);
}

// The `requiresApproval` value an edit save writes into an annotation it rebuilds, or undefined to leave it out.
export function approvalSourceForSave(data: FormValues, initial?: InitialApproval): string | undefined {
    return keepsWrittenApproval(data, initial) ? initial.source : resolveApprovalSource(data);
}

// Updates the `requiresApproval` field of an @ai:AgentTool annotation for an edit save. Left untouched while the
// control is as it opened.
export function upsertApprovalField(annotationStr: string, data: FormValues, initial?: InitialApproval): string {
    if (keepsWrittenApproval(data, initial)) return annotationStr;
    return upsertScalarAnnotationField(annotationStr, "requiresApproval", resolveApprovalSource(data),
        initial?.source);
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Insert, replace, or remove a scalar `key: value` field (no nested braces, unlike auth's record value) inside an
// @ai:AgentTool annotation string. When the value as written is known it's matched exactly, so a value with commas
// (an inline function's parameters) is replaced whole. Otherwise the match runs to the next comma, close brace or
// line end, which covers `true`, a name and `mod:fn`, and keeps the line break before a closing brace.
export function upsertScalarAnnotationField(
    annotationStr: string, key: string, source: string | undefined, currentSource?: string
): string {
    const field = `\\b${key}\\b\\s*:\\s*`;
    const match = (currentSource && new RegExp(field + escapeRegExp(currentSource)).exec(annotationStr))
        || new RegExp(`${field}[^,}\\n]+`).exec(annotationStr);
    if (match) {
        let s = match.index;
        let e = match.index + match[0].length;
        if (source) {
            return annotationStr.slice(0, s) + `${key}: ${source}` + annotationStr.slice(e);
        }
        const lead = annotationStr.slice(0, s).match(/,\s*$/);
        // `\s*` after the comma also swallows the removed field's now-blank line (its trailing
        // newline + the next field's leading indentation), so removal doesn't leave an empty line.
        const trail = annotationStr.slice(e).match(/^\s*,\s*/);
        if (lead) s -= lead[0].length;
        else if (trail) e += trail[0].length;
        return (annotationStr.slice(0, s) + annotationStr.slice(e))
            .replace(/@ai:AgentTool\s*\{\s*\}/, "@ai:AgentTool");
    }
    if (!source) {
        return annotationStr;
    }
    if (annotationStr.match(/@ai:AgentTool\s*\{/)) {
        return annotationStr.replace(/@ai:AgentTool\s*\{/, `@ai:AgentTool {\n    ${key}: ${source},`);
    }
    return annotationStr.replace(/@ai:AgentTool/, `@ai:AgentTool {\n    ${key}: ${source}\n}`);
}

export interface RequiresApprovalOptions {
    // "view" for the add-tool side panel (the add form opens over it); "inline" for full-page forms.
    presentation?: "view" | "inline";
    // Name the default approval-function name is derived from (the wrapped function or the tool);
    // a function reads it from the current form values, e.g. a tool name the user is still typing.
    baseName?: string | ((values: FormValues) => string);
    toolName?: string | ((values: FormValues) => string);
    getToolParameters?: (values: FormValues) => ApprovalFunctionParam[];
    onOpenFunction?: (name: string) => void;
    getFunctionInfo?: (name: string) => Promise<{
        params: ApprovalFunctionParam[];
        usedBy: string[];
        referencedElsewhere?: boolean;
        nameLineRange?: ELineRange;
    } | null>;
}

const isAiContextType = (type: string): boolean => type.replace(/\s/g, "") === "ai:Context";

// The tool's parameters as the approval function must mirror them: every tool form keeps its
// parameters as items carrying `formValues.type` / `formValues.variable` (REPEATABLE_PROPERTY,
// PARAM_MANAGER and the side panel's Tool Inputs alike). A leading `ai:Context` is dropped, since
// the ai module binds only the tool's own parameters to an approval function.
export function readToolParameters(values: FormValues, key: string = "parameters"): ApprovalFunctionParam[] {
    const raw = values?.[key];
    const items: any[] = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw) : [];
    const params = items
        .map((item) => ({
            type: String(item?.formValues?.type ?? "").trim(),
            name: String(item?.formValues?.variable ?? "").trim(),
        }))
        .filter((param) => param.type && param.name);
    return params.length > 0 && isAiContextType(params[0].type) ? params.slice(1) : params;
}

// `sendEmail` -> `sendEmailApproval`; a trailing `Tool` is dropped so `sendEmailTool` reads the same.
export function defaultApprovalFunctionName(baseName?: string): string {
    let base = (baseName ?? "").replace(/^'/, "").replace(/[^A-Za-z0-9_]/g, "");
    if (base.length > 4 && base.endsWith("Tool")) {
        base = base.slice(0, -4);
    }
    if (!base || !/^[A-Za-z_]/.test(base)) {
        return "toolApproval";
    }
    return `${base.charAt(0).toLowerCase()}${base.slice(1)}Approval`;
}

// The "Requires Approval" field shared by every tool form. Rendered by the side-panel
// ApprovalEditor: a checkbox, then either "+ Add Approval Function" or the attached function with
// Open / Remove. A new function is generated by the language server when the tool is saved.
export function createRequiresApprovalField(
    existing?: ExistingApprovalConfig, options: RequiresApprovalOptions = {}
): FormField {
    return {
        key: "requiresApproval",
        label: "Requires Approval",
        type: "AGENT_TOOL_APPROVAL",
        optional: true,
        editable: true,
        documentation: "Pause this tool before it runs and wait for human approval.",
        value: Boolean(existing),
        types: [{ fieldType: "AGENT_TOOL_APPROVAL", selected: false }],
        enabled: true,
        approvalConfig: {
            functionKey: APPROVAL_FUNCTION_KEY,
            generateKey: GENERATE_APPROVAL_FUNCTION_KEY,
            initialFunction: existing?.functionName ?? "",
            presentation: options.presentation ?? "view",
            defaultFunctionName: (values: FormValues) => {
                const base = options.baseName ?? options.toolName;
                return defaultApprovalFunctionName(typeof base === "function" ? base(values) : base);
            },
            toolName: options.toolName,
            getToolParameters: options.getToolParameters ?? ((values) => readToolParameters(values)),
            onOpenFunction: options.onOpenFunction,
            getFunctionInfo: options.getFunctionInfo,
        },
    } as FormField;
}

// The `codedata.data` fields that carry the human-in-the-loop gate to the language server,
// derived from the "Requires Approval" control's submitted state. Shared by every tool form.
//   - box unchecked         -> {} (no gate).
//   - checked, no function  -> { requiresApproval: "true" } (unconditional).
//   - checked, existing fn  -> { requiresApproval: <name> }.
//   - checked, added fn     -> { requiresApproval: <name>, generateApprovalFunction: "true" } (the LS
//                              generates the function with the tool's parameters on save).
export function buildApprovalToolData(
    data: FormValues
): { requiresApproval?: string; generateApprovalFunction?: string } {
    const isOn = (value: unknown) => value === true || value === "true";
    if (!isOn(data["requiresApproval"])) {
        return {};
    }
    const approvalFn = typeof data[APPROVAL_FUNCTION_KEY] === "string" ? data[APPROVAL_FUNCTION_KEY].trim() : "";
    const result: { requiresApproval?: string; generateApprovalFunction?: string } = {
        requiresApproval: approvalFn || "true",
    };
    if (approvalFn && isOn(data[GENERATE_APPROVAL_FUNCTION_KEY])) {
        result.generateApprovalFunction = "true";
    }
    return result;
}

export function buildAgentToolFields(nameValue: string, descriptionValue: string): FormField[] {
    return [
        {
            key: "name",
            label: "Tool Name",
            type: "IDENTIFIER",
            optional: false,
            editable: true,
            documentation: "Enter a unique name for the tool.",
            value: nameValue,
            types: [{ fieldType: "IDENTIFIER", scope: "Global", selected: false }],
            enabled: true,
        },
        {
            key: "description",
            label: "Description",
            type: "TEXTAREA",
            growRange: { start: 3, offset: 12 },
            optional: true,
            editable: true,
            documentation: "Describe what this tool does. The agent uses this to decide when to invoke the tool.",
            value: descriptionValue,
            types: [{ fieldType: "STRING", selected: false }],
            enabled: true,
        },
    ];
}

export type PropertyEntry = { key: string; property: Property };


export function extractRecordTypeFieldsFromEntries(entries: PropertyEntry[]): RecordTypeField[] {
    return entries
        .filter(({ property }) => getPrimaryInputType(property?.types)?.typeMembers
            ?.some(member => member.kind === "RECORD_TYPE"))
        .map(({ key, property }) => ({
            key,
            property,
            recordTypeMembers: getPrimaryInputType(property?.types)?.typeMembers
                .filter(member => member.kind === "RECORD_TYPE"),
        }));
}

export function extractRecordTypeFields(properties: NodeProperties): RecordTypeField[] {
    return extractRecordTypeFieldsFromEntries(
        Object.entries(properties).map(([key, property]) => ({ key, property }))
    );
}
