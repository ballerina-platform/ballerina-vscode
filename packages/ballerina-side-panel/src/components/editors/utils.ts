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

import { useRef } from "react";
import { startCase } from "lodash";
import { FormField } from "../Form/types";
import { CodeData, ExpressionProperty, getPrimaryInputType, Imports, InputType, LinePosition, RecordTypeField, toDisplayName, toSourceIdentifier } from "@wso2/ballerina-core";
import { BallerinaRpcClient } from "@wso2/ballerina-rpc-client";
import { InputMode } from "../..";
import type { NodeReferenceSelectItem } from "./NodeReferenceSelect";
import { assistTypes } from "./FieldAssist/fieldKinds";
import { EditorMode } from "./ExpandedEditor";
import { EXPANDABLE_MODES } from "./ExpandedEditor/modes/types";

// Re-exported so that the existing imports of these helpers keep working.
export { stringToRawArrayElements, buildStringArray } from "./rawValueUtils";

export function isDropdownField(field: FormField) {
    return field.type === "MULTIPLE_SELECT" || field.type === "SINGLE_SELECT" || field.type?.toUpperCase() === "ENUM";
}

export function getValueForDropdown(field: FormField, multiSelectIndex: number = 0) {
    if (field.type === "MULTIPLE_SELECT") {
        // For multiple select, check if field.value is an array with values
        if (Array.isArray(field.value) && field.value.length > 0 && field.value[multiSelectIndex]) {
            return field.value[multiSelectIndex];
        }
        // Return first item as default if available
        return field.items && field.items.length > 0 ? field.items[0] : undefined;
    }
    // For single select, return the value if it exists and is not empty, otherwise return first item
    if (field.value && field.value !== "") {
        return field.value;
    }
    return field.items && field.items.length > 0 ? field.items[0] : undefined;
}

export function getValueFromArrayField(field: FormField, valueIndex: number = 0) {
    if (field.type !== "EXPRESSION_SET" && field.type !== "TEXT_SET") {
        return undefined;
    }
    return Array.isArray(field.value) && field.value.length > 0 ? field.value[valueIndex] : field.items?.[0];
}

export function capitalize(str: string) {
    if (!str) {
        return '';
    }
    return startCase(str);
}

type RequiredRuleOptions = {
    isRequired: boolean;
    label?: string;
    message?: string;
};

export const buildRequiredRule = ({ isRequired, label, message }: RequiredRuleOptions) => {
    if (!isRequired) {
        return false;
    }

    return {
        value: true,
        message: message ?? `${label ?? "This field"} is required`,
    };
};

/**
 * Builds the rule that keeps a required repeatable list or map from being left empty. The editor holds its
 * value as an array of elements, an object of entries, or the source text after a mode switch, so each of
 * those shapes is checked for at least one entry.
 */
export const buildRequiredRepeatableRule = ({ isRequired, label }: RequiredRuleOptions) => {
    return (value: unknown) => {
        if (!isRequired) {
            return true;
        }
        let hasEntries = false;
        if (Array.isArray(value)) {
            hasEntries = value.length > 0;
        } else if (isRecord(value)) {
            hasEntries = Object.keys(value).length > 0;
        } else if (typeof value === "string") {
            const compact = value.replace(/\s/g, "");
            hasEntries = compact !== "";
        }
        return hasEntries || `${label ?? "This field"} is required`;
    };
};

/**
 * Reads the element values of a repeatable list held as an array of elements, so two lists can be compared by
 * what they hold regardless of the keys and diagnostics attached to each element.
 */
export const getArrayElementValues = (elements: unknown[]): string[] => {
    return elements.map((element: any) => (typeof element === "string" ? element : String(element?.value ?? "")));
};

/**
 * The expression text of a list or map value, written the way the list and map editors write it when the user
 * switches them to the expression mode (`[1, 2]`, `{ a: 1, b: 2}`). A nested list or map entry is written as its
 * own text. Any other value is returned as is.
 */
export const toExpressionText = (value: unknown): unknown => {
    if (Array.isArray(value)) {
        return `[${value.map(toEntryText).join(", ")}]`;
    }
    if (value !== null && typeof value === "object") {
        const entries = Object.entries(value as Record<string, unknown>);
        return `{${entries.map(([key, entry]) => ` ${toMapKeySource(key)}: ${toEntryText(entry)}`).join(",")}}`;
    }
    return value;
};

/** The text of one list element or map entry, held as its text or as the form field holding it. */
const toEntryText = (entry: unknown): string => {
    const value = typeof entry === "string" ? entry : (entry as { value?: unknown })?.value;
    const text = value !== null && typeof value === "object" ? toExpressionText(value) : value;
    return String(text ?? "").trim();
};

/**
 * The input modes of an element of a repeatable list.
 * - An element the language server sent carries its own modes, with the one that fits its value selected. They are
 *   kept.
 * - An element read back from text, such as the value of the expression mode, has a value but no modes. It opens as
 *   an expression, as the language server opens an element of a list in the source. The template's selected mode
 *   could change its meaning: the SQL mode would save `q1` as the query `` `q1` ``.
 * - A new, empty element takes the list's template, whose selected mode suits an empty value (an SQL query for
 *   `sql:ParameterizedQuery[]`).
 */
export const getArrayElementTypes = (element: unknown, value: string, templateTypes: InputType[]): InputType[] => {
    const elementTypes = (element as { types?: unknown })?.types;
    if (Array.isArray(elementTypes) && elementTypes.length > 0) {
        return elementTypes as InputType[];
    }
    const expressionIndex = templateTypes.findIndex((type) => type.fieldType === "EXPRESSION");
    if (!value?.trim() || expressionIndex < 0) {
        return templateTypes;
    }
    return templateTypes.map((type, index) => ({ ...type, selected: index === expressionIndex }));
};

/**
 * Reads the key and value of each entry of a repeatable map held as the entries object the editor emits, so two
 * maps can be compared by what they hold regardless of the keys and diagnostics attached to each entry.
 */
export const getMapEntryValues = (entries: Record<string, unknown>): [string, string][] => {
    return Object.entries(entries).map(([entryKey, entry]: [string, any]) => [entryKey, String(entry?.value ?? "")]);
};

/**
 * Reads a list of diagnostics the language server attached to a field or an element, which arrive either as a
 * flat list or wrapped in a `{ hasDiagnostics, diagnostics }` object.
 */
export const normalizeDiagnostics = (rawDiagnostics: unknown): any[] => {
    if (Array.isArray(rawDiagnostics)) {
        return rawDiagnostics;
    }
    const diagnostics = (rawDiagnostics as { diagnostics?: unknown })?.diagnostics;
    return Array.isArray(diagnostics) ? diagnostics : [];
};

/**
 * Returns the error to show for a required repeatable list or map. The form clears its errors whenever it resets
 * on refreshed fields, and does not validate the field again until the next submit. Hence, once the form has
 * reported an error for the field, the rule is evaluated on the current value so the error stays until an entry
 * is added.
 */
export const useRepeatableRequiredError = (
    value: unknown,
    fieldError: string | undefined,
    validateRequired: (value: unknown) => true | string
): string | undefined => {
    const hasReportedErrorRef = useRef(false);
    if (fieldError) {
        hasReportedErrorRef.current = true;
        return fieldError;
    }
    if (!hasReportedErrorRef.current) {
        return undefined;
    }
    const result = validateRequired(value);
    return result === true ? undefined : result;
};

/**
 * Collects the messages to show under a repeatable list or map: the form's own error for the field and the
 * diagnostics the language server attached to the field as a whole. The form joins several diagnostics into one
 * error with new lines, so the error is split back into its messages before the duplicates are removed.
 */
export const getRepeatableErrorMessages = (fieldDiagnostics: unknown, error?: string): string[] => {
    const diagnostics: { message?: string }[] = normalizeDiagnostics(fieldDiagnostics);
    const errorMessages = error ? error.split("\n") : [];
    return [...new Set([...errorMessages, ...diagnostics.map((diagnostic) => diagnostic?.message)].filter(Boolean))];
};

/**
 * Translates a raw Ballerina compiler diagnostic for an identifier/name field into a
 * clearer, user-facing message. Validity is still decided entirely by the language server;
 * this only rewords the common cryptic diagnostics and falls back to the original message
 * when no friendly mapping is known.
 */
export function getFriendlyIdentifierMessage(rawMessage: string, label?: string): string {
    if (!rawMessage) {
        return rawMessage;
    }
    const name = (label ?? "name").toLowerCase();
    const msg = rawMessage.toLowerCase();
    if (msg.includes("redeclared") || msg.includes("already exists") || msg.includes("already defined")) {
        return `This ${name} is already used. Please choose a different name.`;
    }
    if (msg.includes("reserved keyword") || msg.includes("reserved-keyword")) {
        return `'${name}' cannot be a reserved keyword. Please choose a different name.`;
    }
    if (
        msg.includes("missing identifier") ||
        msg.includes("invalid token") ||
        msg.includes("invalid identifier") ||
        msg.includes("expected an identifier") ||
        msg.includes("identifier expected")
    ) {
        return `Invalid ${name}. Use letters, digits or underscores, and start with a letter or underscore.`;
    }
    return rawMessage;
}

export function sanitizeType(type: string) {
    if (type.includes('{') || type.includes('}') || (type.match(/:/g) || []).length > 1) {
        return type;
    }
    return type.includes(':') ? type.split(':').pop() : type;
}

export function getPropertyFromFormField(field: FormField): ExpressionProperty {
    return {
        metadata: field.metadata,
        value: field.value as string,
        optional: field.optional,
        editable: field.editable,
        advanced: field.advanced,
        placeholder: field.placeholder,
        types: field.types,
        codedata: field.codedata,
        imports: withStaticItemImports(field),
        diagnostics: {
            hasDiagnostics: field.diagnostics?.length > 0 ? true : false,
            diagnostics: field.diagnostics
        }
    }
}

/** The field as Copilot fills it: by its expression mode's type while it shows a text or number mode. */
// The language server reads the value as text; a list or map editor holds it as entries.
export const assistProperty = (field: FormField): ExpressionProperty =>
    ({ ...getPropertyFromFormField(field), value: String(toExpressionText(field.value) ?? ""), types: assistTypes(field) });

// A static item can be the field's value, so its imports must resolve when the value is checked
function withStaticItemImports(field: FormField): Imports | undefined {
    const itemImports = ((field.codedata?.staticItems ?? []) as NodeReferenceSelectItem[])
        .map((item) => item.imports)
        .filter(Boolean);
    return itemImports.length ? Object.assign({}, field.imports, ...itemImports) : field.imports;
}

export const getFieldKeyForAdvanceProp = (fieldKey: string, advancePropKey: string) => {
    // Get the parent key for the advance prop
    let parentKeyForAdvanceProp = advancePropKey;
    const splitedAdvanceProp = advancePropKey.split('.advanceProperties.');
    if (splitedAdvanceProp.length > 1) {
        parentKeyForAdvanceProp = splitedAdvanceProp.slice(0, -1).join('.advanceProperties.');
    }

    if (parentKeyForAdvanceProp === fieldKey) {
        return advancePropKey;
    }

    return `${fieldKey}.advanceProperties.${advancePropKey}`;
}

/**
 * A field that belongs to one branch of a choice — a dropdown option's fields, a checkbox state's — is a
 * definition: the value for its key lives in a property of its own, which the edit form fills in from the
 * node being edited. Returns the field carrying whatever the form currently holds for its key, since
 * without it the field's editor mounts with the definition's empty value and overwrites what was loaded.
 * Nested advanced children follow the same rule.
 */
export function withHeldValue(field: FormField, values: Record<string, any> | undefined): FormField {
    const held = values?.[field.key];
    const withChildren = field.advanceProps
        ? { ...field, advanceProps: field.advanceProps.map((child) => withHeldValue(child, values)) }
        : field;
    // Only an absent key means "never set". An empty string is a value the form holds — a cleared
    // field — and folding it in with undefined would snap it back to the definition's default on the
    // next render. Indistinguishable today, since every branch definition defaults to "".
    return held === undefined ? withChildren : withModeForHeldValue({ ...withChildren, value: held });
}

// A field that edits a list of names or an expression opens in the mode its held value fits: a list
// in the list mode, text in the expression mode. The branch definition always selects the list
// mode, so a reference loaded from source would otherwise show as an empty list and be dropped
// by the next save. Text can only be the expression editor's — the list mode holds arrays.
function withModeForHeldValue(field: FormField): FormField {
    const types = field.types ?? [];
    const listMode = types.find((type) => type.fieldType === "TEXT_SET");
    const expressionMode = types.find((type) => type.fieldType === "EXPRESSION");
    if (!listMode || !expressionMode) {
        return field;
    }
    const asExpression = typeof field.value === "string" && field.value.trim() !== "";
    if (!asExpression && !Array.isArray(field.value)) {
        return field;
    }
    const chosen = asExpression ? expressionMode : listMode;
    return { ...field, types: types.map((type) => ({ ...type, selected: type === chosen })) };
}


export const isRecord = (value: unknown): value is Record<string, unknown> => {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
    );
};

export const getValueForTextModeEditor = (value: string | any[] | Record<string, unknown>) => {
    if (isRecord(value)) return null;
    if (Array.isArray(value)) return value.at(0);
    if (value) {
        // Only remove starting and ending double quotes, preserve quotes within the string
        if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
            return value.slice(1, -1);
        }
        return value;
    }
    return value ?? "";
}

export function isExpandableMode(mode: InputMode): mode is EditorMode {
    return EXPANDABLE_MODES.includes(mode as EditorMode);
}

export function toEditorMode(mode: InputMode): EditorMode | undefined {
    return isExpandableMode(mode) ? mode : undefined;
}

export const getArraySubFormFieldFromTypes = (formId: string, types: InputType[]): FormField => {
    return {
        key: `ar-elm-${formId}`,
        label: "",
        type: getPrimaryInputType(types)?.fieldType || "",
        optional: false,
        editable: true,
        documentation: "",
        value: "",
        types: types.map(type => ({ ...type })),
        enabled: true
    }
}

export const getMapKeyField = (key: string, value: string): FormField => ({
    key,
    label: "Key",
    type: "IDENTIFIER",
    optional: false,
    editable: true,
    documentation: "",
    value,
    // A map key names a field, not a variable: the "Object" scope makes the LS skip its
    // redeclared-symbol check, which would otherwise flag a key that shares a variable's name.
    types: [{ fieldType: "IDENTIFIER", scope: "Object", selected: true }],
    enabled: true
});

export const getMapSubFormFieldFromTypes = (formId: string, types: InputType[]): FormField[] => {
    return [
        getMapKeyField(`mp-key-${formId}`, ""),
        {
            key: `mp-val-${formId}`,
            label: "Value",
            type: getPrimaryInputType(types)?.fieldType || "",
            optional: false,
            editable: true,
            documentation: "",
            value: "",
            types: types.map(type => ({ ...type })),
            enabled: true
        }
    ]
}

export function stringToRawObjectEntries(
    input: string
): { key: string; value: string }[] {

    // remove outer { }
    const s = input.trim().slice(1, -1);

    const result: { key: string; value: string }[] = [];

    let current = "";
    let depth = 0;
    let inString = false;

    for (let i = 0; i < s.length; i++) {
        const char = s[i];
        const prev = s[i - 1];

        // toggle string state
        if (char === '"' && prev !== "\\") {
            inString = !inString;
            current += char;
            continue;
        }

        if (!inString) {
            if (char === "{" || char === "[") depth++;
            if (char === "}" || char === "]") depth--;

            // top-level comma → end of one pair
            if (char === "," && depth === 0) {
                pushPair(current, result);
                current = "";
                continue;
            }
        }

        current += char;
    }

    if (current.trim()) {
        pushPair(current, result);
    }

    return result;
}

function pushPair(
    text: string,
    result: { key: string; value: string }[]
) {
    let depth = 0;
    let inString = false;

    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        const prev = text[i - 1];

        if (char === '"' && prev !== "\\") {
            inString = !inString;
        }

        if (!inString) {
            if (char === "{" || char === "[") depth++;
            if (char === "}" || char === "]") depth--;

            // first top-level colon
            if (char === ":" && depth === 0) {
                const key = text.slice(0, i).trim();
                const value = text.slice(i + 1).trim();

                result.push({
                    key: key,
                    value: value
                });
                return;
            }
        }
    }
}

export function buildStringMap(elements: FormField[][] | string): string {
    if (typeof elements === "string") return elements;
    let finalString = "{";
    elements.forEach((el, index) => {
        let processedValue = ((el[1].value as string) ?? "").trim();
        const keyValue = toMapKeySource((el[0].value as string) ?? "");

        if (index !== 0) {
            finalString += `, ${keyValue}: ${processedValue}`;
        }
        else {
            finalString += ` ${keyValue}: ${processedValue}`;
        }
    });

    return finalString + "}";
}

export function getRecordTypeFields(fields: FormField[]): RecordTypeField[] {
    return fields.filter(field => {
        const types = field.types;
        if (!types) return false;
        return types.some(
            type =>
            (
                type.typeMembers &&
                type.typeMembers.some(member => member.kind === "RECORD_TYPE")
            )
        );
    })
        .map((field) => ({
            key: field.key,
            property: getPropertyFromFormField(field),
            recordTypeMembers: field.types
                .flatMap(type => type.typeMembers || [])
                .filter(member => member.kind === "RECORD_TYPE")
        }));
}

export const mapDiagnosticsServerityToFormSeverity = (severity: 1 | 2 | 3 | 4) => {
    switch (severity) {
        case 1:
            return "ERROR";
        case 2:
            return "WARNING";
        default:
            return "INFO";
    }
}

/**
 * Node kinds whose names must already be valid source: a configurable's name is also its Config.toml key, which is
 * written from the source name, so `issue-number` is not accepted for it.
 */
const SOURCE_FORM_NODE_KINDS = ["CONFIG_VARIABLE"];

/** Whether names of this node kind are edited in source form (see SOURCE_FORM_NODE_KINDS). */
export function requiresSourceForm(nodeKind?: string): boolean {
    return SOURCE_FORM_NODE_KINDS.includes(nodeKind);
}

/** An escaped backslash (`\\`) or a numeric escape for one (`\u{5C}`): the name holds a literal backslash. */
const LITERAL_BACKSLASH = /\\\\|\\u\{0*5[cC]\}/;

/**
 * The source form of a map key, as `buildStringMap` writes it. The key field takes a plain name (`type`,
 * `issue-number`), which is not a valid field name as typed, so it is escaped (`'type`, `issue\-number`) as the language
 * server does for the map's object form. A key already in source form is kept; so are a string key (`"a b"`), a
 * computed key (`[k]`), a key with a numeric escape (`a\u{2D}b`), which escaping would rewrite, and a key with a literal
 * backslash (`a\\b`), which escaping would read as a different name.
 */
export function toMapKeySource(key: string): string {
    const trimmed = key.trim();
    if (!trimmed || trimmed.startsWith("\"") || trimmed.startsWith("[") || trimmed.includes("\\u{")
        || LITERAL_BACKSLASH.test(trimmed)) {
        return trimmed;
    }
    return toSourceIdentifier(trimmed);
}

/** The property codedata type of a listener's name, which the service writers put in the source as given. */
const SOURCE_FORM_CODEDATA_TYPES = ["LISTENER_VAR_NAME"];

/**
 * Whether a name field is edited in source form: shown as written and checked strictly, because its writer puts the
 * name in the source as given rather than escaping it. That is a field marked with `sourceFormName`, a listener
 * name, or any name of a node kind in SOURCE_FORM_NODE_KINDS.
 */
export function requiresSourceFormName(field: Pick<FormField, "sourceFormName" | "codedata">, nodeKind?: string): boolean {
    return field?.sourceFormName === true || requiresSourceForm(nodeKind)
        || SOURCE_FORM_CODEDATA_TYPES.includes(field?.codedata?.type);
}

/**
 * The value to show in an editable name field: the plain name (`issue-number`) for a name the language server wrote
 * in source form (`issue\-number`). The language server escapes it again when it writes the source. A binding
 * pattern (`[a, b]`) and a name edited in source form (see requiresSourceFormName) are shown as they are. An escaped space or
 * comma (`first\ name`) or a numeric escape (`a\u{2D}b`) is part of a name, not a sign of a binding pattern.
 * A name with a literal backslash (`a\\b`, `a\u{5C}b`) is also shown as it is: its plain form (`ab`, `a\b`) is
 * valid source for a different name, so saving it unchanged would rename it.
 */
export function toEditableName(value: unknown, sourceForm = false): unknown {
    if (typeof value !== "string" || sourceForm || LITERAL_BACKSLASH.test(value)
        || !/^(?:\\u\{[0-9a-fA-F]+\}|\\.|[^\s[\]{},])+$/.test(value)) {
        return value;
    }
    return toDisplayName(value);
}

export type IdentifierDiagnostic = { message: string; severity: ReturnType<typeof mapDiagnosticsServerityToFormSeverity> };

/**
 * Asks the language server whether a name is valid for an identifier property: a Ballerina identifier, not a
 * reserved keyword, and, for the property's scope, not already declared. Returns the first diagnostic and the
 * first error, both reworded by {@link getFriendlyIdentifierMessage}; empty when the name is valid.
 */
export async function fetchIdentifierDiagnostics(
    rpcClient: BallerinaRpcClient,
    request: {
        filePath: string;
        startLine: LinePosition;
        value: string;
        property: ExpressionProperty;
        codedata?: CodeData;
        label?: string;
        /** The kind of the node the form edits; only the kinds in SOURCE_FORM_NODE_KINDS are sent. */
        nodeKind?: string;
        /** The name is written to the source as given, so a plain name is reported (see requiresSourceFormName). */
        sourceForm?: boolean;
    }
): Promise<{ first?: IdentifierDiagnostic; firstError?: IdentifierDiagnostic }> {
    // The language server accepts a plain name (issue-number) and escapes it when it writes the source, except for
    // a name whose writer puts it in the source as given, which it is told about with `sourceFormName`.
    const codedata = requiresSourceForm(request.nodeKind) && !request.codedata?.node
        ? { ...request.codedata, node: request.nodeKind } as CodeData
        : request.codedata;
    const response = await rpcClient.getBIDiagramRpcClient().getExpressionDiagnostics({
        filePath: request.filePath,
        context: {
            expression: request.value,
            startLine: request.startLine,
            offset: 0,
            lineOffset: 0,
            codedata,
            property: request.property,
            ...((request.sourceForm || requiresSourceForm(request.nodeKind)) && { sourceFormName: true }),
        },
    });
    const diagnostics = response?.diagnostics ?? [];
    const toDiagnostic = (diagnostic?: (typeof diagnostics)[number]): IdentifierDiagnostic | undefined =>
        diagnostic && {
            message: getFriendlyIdentifierMessage(diagnostic.message, request.label),
            severity: mapDiagnosticsServerityToFormSeverity(diagnostic.severity),
        };
    return {
        first: toDiagnostic(diagnostics[0]),
        firstError: toDiagnostic(diagnostics.find((diagnostic) => diagnostic.severity === 1)),
    };
}
