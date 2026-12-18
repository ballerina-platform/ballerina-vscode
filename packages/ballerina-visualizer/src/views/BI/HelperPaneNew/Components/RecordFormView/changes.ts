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

import type { TypeField } from "@wso2/ballerina-core";
import { formatMethodName } from "@wso2/ballerina-side-panel";
import { cloneTypeField, unionMemberName } from "../RecordConstructView/utils";
import { NIL_LABEL, PrimitiveTypeName, childPath, choiceValue, fieldKind, isNil, literalText, resolveUnion, sectionRecord, shownFields, typeLabel, valueMember } from "./model";

/** Where a change to the record's own type shows: under the type picker, which no field path names. */
export const RECORD_TYPE = "#type";

/** What a new value changed in one place of a record, as the record form shows it. */
export interface RecordChange {
    /** The field whose card shows the change: "" is the record as a whole, RECORD_TYPE its type. */
    path: string;
    label: string;
    before: string;
    after: string;
    /** Fields the change took out of the form, by label. */
    removed: string[];
    /** The fields, each as its field names from the record down, that undoing the change copies back. */
    restores: string[][];
}

/** A field's name as the side panel labels its fields (`baseUrl` is `Base URL`). */
export const fieldLabel = (field: TypeField) => formatMethodName(field.name ?? "");

/** A type as a person picks it: a named type in words (`ProbeBasic` as Probe Basic), a built-in as written (`string[]`). */
export const typeTitle = (type: TypeField) =>
    isNil(type) ? NIL_LABEL : type.typeInfo ? formatMethodName(typeLabel(type)) : typeLabel(type);

// What the form shows for a field's value: a literal as typed, a list by its length, anything else as written.
function shown(field: TypeField): string {
    const source = typeof field.value === "string" ? field.value : "";
    if (!source && isNil(resolveUnion(field))) {
        return NIL_LABEL;
    }
    switch (fieldKind(field)) {
        case "primitive":
            return literalText(source, valueMember(field).typeName as PrimitiveTypeName) ?? source;
        case "choice": {
            const name = choiceValue(field) ?? source;
            return name === "()" ? NIL_LABEL : name;
        }
        case "array": {
            const count = (field.typeName === "union" ? resolveUnion(field) : field).elements?.length ?? 0;
            return source || (count === 1 ? "1 Item" : `${count} Items`);
        }
        default:
            return source;
    }
}

// The parts of a field that make up its value, to tell whether two reads of it hold the same one; a value read
// from source that spans lines keeps the line break after it.
const valueOf = (field?: TypeField): unknown => field && {
    value: typeof field.value === "string" ? field.value.trim() : field.value,
    selected: field.selected,
    fields: field.fields?.map(valueOf),
    members: field.members?.map(valueOf),
    elements: field.elements?.map(valueOf),
};

const sameValue = (a: TypeField, b: TypeField) => JSON.stringify(valueOf(a)) === JSON.stringify(valueOf(b));

/**
 * The changes from `before` to `after`, one per field the form shows. A switch to another type is one change: the
 * fields of the new type come with it, so undoing it puts back the earlier type with its values.
 */
export function recordChanges(before: TypeField | undefined, after: TypeField): RecordChange[] {
    if (before && before.name !== after.name) {
        return [{ path: RECORD_TYPE, label: "Type", before: before.name, after: after.name, removed: shownFields(before).map(fieldLabel), restores: [] }];
    }
    return fieldChanges(before, after, [], "");
}

// A field's names from the record down; a name may hold a dot (`'a\.b`), so the dotted path can't be split back.
function fieldChanges(before: TypeField | undefined, after: TypeField, names: string[], sectionLabel: string): RecordChange[] {
    const path = names.length ? names.reduce(childPath) : "";
    const changes: RecordChange[] = [];
    const removed: TypeField[] = [];
    for (const field of after.fields ?? []) {
        const earlier = before?.fields?.find((other) => other.name === field.name);
        const fieldNames = [...names, field.name ?? ""];
        if (!field.selected) {
            earlier?.selected && removed.push(earlier);
        } else if (!earlier?.selected) {
            changes.push(...addedChanges(earlier, field, fieldNames));
        } else {
            changes.push(...changesWithin(earlier, field, fieldNames));
        }
    }
    if (removed.length) {
        const labels = removed.map(fieldLabel);
        changes.push({
            path, label: sectionLabel, before: labels.join(", "), after: "", removed: labels,
            restores: removed.map((field) => [...names, field.name ?? ""]),
        });
    }
    return changes;
}

// A section the value adds is reviewed on each field it fills, unless it takes a type the form did not offer there.
function addedChanges(earlier: TypeField | undefined, field: TypeField, names: string[]): RecordChange[] {
    const opens = earlier && fieldKind(field) === "record" && unionMemberName(resolveUnion(earlier)) === unionMemberName(resolveUnion(field));
    const filled = opens ? fieldChanges(sectionRecord(earlier), sectionRecord(field), names, fieldLabel(field)) : [];
    const path = names.reduce(childPath);
    return filled.length ? filled : [{ path, label: fieldLabel(field), before: "", after: shown(field), removed: [], restores: [names] }];
}

function changesWithin(earlier: TypeField, field: TypeField, names: string[]): RecordChange[] {
    const path = names.reduce(childPath);
    if (fieldKind(field) !== "record" || fieldKind(earlier) !== "record") {
        return sameValue(earlier, field) ? [] : [{ path, label: fieldLabel(field), before: shown(earlier), after: shown(field), removed: [], restores: [names] }];
    }
    if (field.typeName === "union" && unionMemberName(resolveUnion(earlier)) !== unionMemberName(resolveUnion(field))) {
        return [{
            path, label: fieldLabel(field), before: typeTitle(resolveUnion(earlier)), after: typeTitle(resolveUnion(field)),
            removed: shownFields(sectionRecord(earlier)).map(fieldLabel), restores: [names],
        }];
    }
    return fieldChanges(sectionRecord(earlier), sectionRecord(field), names, fieldLabel(field));
}

// The record a section's path leads to: each name is a field, and a union stands for its chosen member.
const recordAt = (record: TypeField | undefined, names: string[]) => names.reduce<TypeField | undefined>((current, name) => {
    const field = current?.fields?.find((child) => child.name === name);
    return field && sectionRecord(field);
}, record);

const fieldAt = (record: TypeField | undefined, names: string[]) =>
    recordAt(record, names.slice(0, -1))?.fields?.find((field) => field.name === names[names.length - 1]);

function restoreField(record: TypeField, before: TypeField, names: string[]): void {
    const fields = recordAt(record, names.slice(0, -1))?.fields;
    const earlier = fieldAt(before, names);
    const index = fields?.findIndex((field) => field.name === earlier?.name) ?? -1;
    if (index >= 0) {
        fields[index] = cloneTypeField(earlier);
    }
}

// A section the earlier record left out, none of whose fields is now chosen where the earlier one's was not.
function emptied(record: TypeField, before: TypeField, names: string[]): boolean {
    const now = fieldAt(record, names);
    const earlier = fieldAt(before, names);
    const wasChosen = (name: string) => !!sectionRecord(earlier).fields?.find((field) => field.name === name)?.selected;
    return !!now && !!earlier && !earlier.selected && (sectionRecord(now).fields ?? []).every((field) => !!field.selected === wasChosen(field.name));
}

/** Puts the fields at `paths` back as `before` held them, with any section it left out that now holds nothing. */
export function restoreFields(record: TypeField, before: TypeField, paths: string[][]): void {
    for (const names of paths) {
        restoreField(record, before, names);
        for (let section = names.slice(0, -1); section.length && emptied(record, before, section); section = section.slice(0, -1)) {
            restoreField(record, before, section);
        }
    }
}
