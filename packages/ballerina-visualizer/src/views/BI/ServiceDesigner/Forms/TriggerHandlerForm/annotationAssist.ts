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

import { DropdownType, ExpressionProperty, FormAssistCondition, FormAssistGroup, FormAssistSlot, ParameterModel, PropertyModel } from "@wso2/ballerina-core";
import { useAssistSource } from "@wso2/ballerina-side-panel";
import { cloneDeep } from "lodash";
import type { HandlerUnit } from "./handlerLayout";
import { HTTP_ENUM_TYPES } from "../../utils";
import { FLAG_SLOT, choiceSlot, flagValue, slotProperty } from "../../../Forms/form-assist/slots";

// A handler's annotation, opt-in parameters, modifier toggles and bound headers as the form Copilot reads and sets them; they are not form fields.

type Entry = [string, PropertyModel];

const CODEDATA_FIELD_VALUE_CHOICE = "FIELD_VALUE_CHOICE";

const entriesOf = (model: PropertyModel) => Object.entries(model.properties ?? {}) as Entry[];
const isLeaf = (field: PropertyModel) => !field.properties || Object.keys(field.properties).length === 0;
// A group or modifier flag is stored in `value`, as "true"/"false" or a boolean.
const isOn = (model: PropertyModel) => String(model.value) === "true";
const isIncluded = (field: PropertyModel) => isLeaf(field) ? field.enabled !== false : isOn(field);
const selectOptions = (field: PropertyModel) => {
    const type = field.types?.find((option) => option.selected) ?? field.types?.[0];
    return type?.fieldType === "SINGLE_SELECT" ? (type as DropdownType).options : undefined;
};
/** A group's choice nodes, each a radio of branches. */
export const choicesOf = (field: PropertyModel) => entriesOf(field).filter(([, node]) => node.codedata?.type === CODEDATA_FIELD_VALUE_CHOICE);
const leavesOf = (branch: PropertyModel) => entriesOf(branch).filter(([, leaf]) => isLeaf(leaf));
const branchValue = (branch?: PropertyModel) => String(branch?.value ?? "");

export const annotationPath = (...keys: string[]) => keys.join(".");

/** A group's choices by their branches, and each branch's fields while that branch is chosen. */
function describeChoices(path: string, field: PropertyModel): FormAssistSlot[] {
    const on: FormAssistCondition[] = [{ path, values: ["true"] }];
    return choicesOf(field).flatMap(([valueKey, choice]) => {
        const choicePath = annotationPath(path, valueKey);
        const branches = choice.choices ?? [];
        const leaves = branches.flatMap((branch) => leavesOf(branch).map(([leafKey, leaf]): FormAssistSlot => ({
            path: annotationPath(choicePath, branchValue(branch), leafKey), label: leaf.metadata?.label || leafKey,
            description: leaf.metadata?.description, property: leaf as unknown as ExpressionProperty, value: String(leaf.value ?? ""),
            optional: leaf.optional, when: [...on, { path: choicePath, values: [branchValue(branch)] }],
        })));
        return [{
            path: choicePath, label: choice.metadata?.label || valueKey, description: choice.metadata?.description, optional: choice.optional, when: on,
            property: choiceSlot(branches.map((branch) => ({ value: branchValue(branch), label: branch.metadata?.label || branchValue(branch) }))),
            value: branchValue(branches.find((branch) => branch.enabled)),
        }, ...leaves];
    });
}

/** Each shown field of an annotation: a select by its options, a value, or a group's on/off with its choices; empty leaves a field out. */
export function describeAnnotation(annotationKey: string, annotation: PropertyModel, shown: (fieldKey: string) => boolean): FormAssistSlot[] {
    const entries = entriesOf(annotation);
    if (entries.length === 0) {
        return [{ path: annotationPath(annotationKey), label: annotation.metadata?.label || annotationKey, description: annotation.metadata?.description,
            property: annotation as unknown as ExpressionProperty, value: String(annotation.value ?? ""), optional: annotation.optional }];
    }
    return entries.filter(([fieldKey]) => shown(fieldKey)).flatMap(([fieldKey, field]): FormAssistSlot[] => {
        const options = isLeaf(field) ? selectOptions(field) : undefined;
        const unset = field.placeholder ? ` Empty means ${field.placeholder}.` : "";
        const base = { path: annotationPath(annotationKey, fieldKey), label: field.metadata?.label || fieldKey, optional: true };
        if (!isLeaf(field)) {
            return [{ ...base, description: field.metadata?.description, property: FLAG_SLOT, value: String(isIncluded(field)) }, ...describeChoices(base.path, field)];
        }
        return [{
            ...base,
            description: `${field.metadata?.description ?? ""}${unset}`.trim() || undefined,
            property: options ? choiceSlot(options.map(({ value, label }) => ({ value, label })))
                : field as unknown as ExpressionProperty,
            value: isIncluded(field) ? String(field.value ?? "") : "",
        }];
    });
}

const updatedEntries = (entries: Entry[], update: (key: string, model: PropertyModel) => PropertyModel | undefined) =>
    entries.flatMap(([key, model]): Entry[] => {
        const updated = update(key, model);
        return updated ? [[key, updated]] : [];
    });
const withProperties = (model: PropertyModel, entries: Entry[]): PropertyModel =>
    ({ ...model, properties: { ...model.properties, ...Object.fromEntries(entries) } });

function applyLeaf(field: PropertyModel, value?: string): PropertyModel | undefined {
    if (value === undefined) {
        return undefined;
    }
    return value.trim() ? { ...field, enabled: true, value: value.trim() } : { ...field, enabled: false };
}

function applyBranch(branchPath: string, branch: PropertyModel, values: Record<string, string>): PropertyModel {
    const leaves = updatedEntries(leavesOf(branch), (leafKey, leaf) => {
        const value = values[annotationPath(branchPath, leafKey)];
        return value === undefined ? undefined : { ...leaf, value: value.trim() };
    });
    return leaves.length ? withProperties(branch, leaves) : branch;
}

// A field set under a branch chooses that branch, unless the choice itself is set.
function applyChoice(choicePath: string, choice: PropertyModel, values: Record<string, string>): PropertyModel | undefined {
    const branches = choice.choices ?? [];
    const written = branches.map((branch) => applyBranch(annotationPath(choicePath, branchValue(branch)), branch, values));
    const touched = written.find((branch, index) => branch !== branches[index]);
    const chosen = values[choicePath]?.trim() ?? (touched && branchValue(touched));
    if (chosen === undefined) {
        return undefined;
    }
    return { ...choice, value: chosen, choices: written.map((branch) => ({ ...branch, enabled: branchValue(branch) === chosen })) };
}

// A choice set in a group turns the group on, unless its on/off is set.
function applyGroup(path: string, field: PropertyModel, values: Record<string, string>): PropertyModel | undefined {
    const choices = updatedEntries(choicesOf(field), (valueKey, choice) => applyChoice(annotationPath(path, valueKey), choice, values));
    const on = flagValue(values[path]);
    if (on === undefined && choices.length === 0) {
        return undefined;
    }
    return { ...withProperties(field, choices), enabled: true, value: String(on ?? true) };
}

/** The annotation with the Copilot's values set; a field it emptied is left out, as its form leaves it out. */
export function applyAnnotation(annotationKey: string, annotation: PropertyModel, values: Record<string, string>): PropertyModel | undefined {
    const whole = values[annotationPath(annotationKey)];
    if (whole !== undefined) {
        return { ...annotation, value: whole };
    }
    const changed = updatedEntries(entriesOf(annotation), (fieldKey, field) => {
        const path = annotationPath(annotationKey, fieldKey);
        return isLeaf(field) ? applyLeaf(field, values[path]) : applyGroup(path, field, values);
    });
    return changed.length ? withProperties(annotation, changed) : undefined;
}

export const paramPath = (id: string) => `context.${id}`;

const toggleSlot = (path: string, fallback: string, model: PropertyModel, on: boolean): FormAssistSlot => ({
    path, label: model.metadata?.label || fallback, description: model.metadata?.description, property: FLAG_SLOT, value: String(on), optional: true,
});

/** The MCP runtime values a tool can take, each on or off. */
export const describeParams = (params: [string, ParameterModel][]): FormAssistSlot[] =>
    params.map(([id, param]) => toggleSlot(paramPath(id), id, param, !!param.enabled));

export const HEADERS_GROUP = "httpHeaders";

const headerOf = (param: ParameterModel) => String(param.headerName?.value ?? "").replace(/"/g, "");
// The variable the header editor derives from a header name, e.g. X-Api-Key → xApiKey.
export const headerVariable = (header: string) => {
    const camel = header.replace(/[-.]([a-zA-Z])/g, (_, c: string) => c.toUpperCase()).replace(/[^a-zA-Z0-9]/g, "");
    return camel.charAt(0).toLowerCase() + camel.slice(1);
};

/** The individually bound headers, one row each, by header name and the type it is read as. */
export const describeHeaders = (template: ParameterModel, headers: ParameterModel[], types: string[]): FormAssistGroup => ({
    id: HEADERS_GROUP,
    label: template.metadata?.label || "HTTP Headers",
    rowLabel: "Header",
    description: template.metadata?.description,
    item: [
        { key: "header", label: "Header Name", property: slotProperty({ fieldType: "STRING" }) },
        { key: "type", label: "Type", property: choiceSlot(types.map((type) => ({ value: type, label: type }))) },
    ],
    rows: headers.map((param) => ({ header: headerOf(param), type: String(param.type?.value || "string") })),
    min: 0,
});

/** The header parameters for these rows: a header already bound keeps its parameter, a new one is made from the template; a repeated header is bound once. */
export function applyHeaders(template: ParameterModel, headers: ParameterModel[], rows: Record<string, string>[]): ParameterModel[] {
    const named = rows.map((row) => ({ row, header: (row.header ?? "").replace(/"/g, "").trim() })).filter(({ header }) => header);
    const unique = named.filter(({ header }, index) => named.findIndex((other) => other.header.toLowerCase() === header.toLowerCase()) === index);
    return unique.map(({ row, header }) => {
        const param = headers.find((known) => headerOf(known).toLowerCase() === header.toLowerCase())
            ?? { ...cloneDeep(template), httpParamType: "HEADER", name: { ...template.name, value: headerVariable(header) },
                headerName: { ...template.headerName, value: `"${header}"` } };
        return row.type?.trim() ? { ...param, type: { ...param.type, value: row.type.trim() } } : param;
    });
}

export interface HandlerUnitsAssist {
    units: HandlerUnit[];
    headerTemplate?: ParameterModel;
    headers: ParameterModel[];
    onParamToggle: (param: ParameterModel, checked: boolean) => void;
    onModifierToggle: (key: string, prop: PropertyModel, checked: boolean) => void;
    onHeadersApply: (rows: Record<string, string>[]) => void;
}

type Toggle = [FormAssistSlot, (on: boolean) => void];

const togglesOf = ({ units, onParamToggle, onModifierToggle }: HandlerUnitsAssist) => units.flatMap((unit): Toggle[] => {
    const { id, parameter: param, property: prop } = unit;
    if (unit.kind === "ADVANCED_PARAM" && param) {
        return [[toggleSlot(paramPath(id), id, param, !!param.enabled), (on) => onParamToggle(param, on)]];
    }
    if (unit.kind === "MODIFIER" && prop && prop.editable !== false) {
        return [[toggleSlot(id, id, prop, isOn(prop)), (on) => onModifierToggle(id, prop, on)]];
    }
    return [];
});

/** Registers the opt-in parameters, modifier toggles and bound headers among these units with the form Copilot. */
export function useHandlerUnitsAssist(assist: HandlerUnitsAssist) {
    const { units, headerTemplate, headers, onHeadersApply } = assist;
    const toggles = togglesOf(assist);
    const headerGroup = headerTemplate && units.some((unit) => unit.kind === "HEADERS")
        ? describeHeaders(headerTemplate, headers, HTTP_ENUM_TYPES) : undefined;
    useAssistSource({
        describe: () => ({ slots: toggles.map(([slot]) => slot), groups: headerGroup ? [headerGroup] : [] }),
        apply: ({ values = {}, groups = {} }) => {
            toggles.forEach(([slot, toggle]) => {
                const on = flagValue(values[slot.path]);
                if (on !== undefined) {
                    toggle(on);
                }
            });
            if (headerGroup && groups[HEADERS_GROUP]) {
                onHeadersApply(groups[HEADERS_GROUP]);
            }
        },
    });
}

/** The Copilot keys of what these units render, so their section opens when a Copilot change lands in it. */
export const unitKeys = (units: HandlerUnit[]): string[] => units.flatMap((unit) => {
    if (unit.kind === "ANNOTATION" && unit.propertyKey && unit.property) {
        return describeAnnotation(unit.propertyKey, unit.property, () => true).map((slot) => slot.path);
    }
    if (unit.kind === "ADVANCED_PARAM") {
        return [paramPath(unit.id)];
    }
    if (unit.kind === "MODIFIER") {
        return [unit.id];
    }
    if (unit.kind === "HEADERS") {
        return [HEADERS_GROUP];
    }
    return unit.fieldKey ? [unit.fieldKey] : [];
});
