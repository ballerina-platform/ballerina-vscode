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

import { TypeField } from "@wso2/ballerina-core";
import { formatMethodName } from "../../../utils/formatMethodName";

const PATH_SEP = "__";

type FieldKind = "group" | "choice" | "variant" | "list" | "value";

const typeLabel = (type: string): string =>
    formatMethodName(type.split(":").pop().replace(/Config(uration)?$/, "")) || type;

const isRequired = (field: TypeField): boolean => !field.optional && !field.defaultable;

// A record's fields, required ones first, since those are what it needs before anything else.
export function childFields(field: TypeField): TypeField[] {
    const fields = (field.fields ?? [])
        .flatMap((child) => child?.typeName === "inclusion" ? childFields(child.inclusionType ?? child) : [child])
        .filter((child) => child?.name && !child.hide && !child.isRestType);
    return [...fields.filter(isRequired), ...fields.filter((child) => !isRequired(child))];
}

function kindOf(field: TypeField): FieldKind {
    // A record given as an expression (`deliverTo: address`) reads as that expression.
    if (field.typeName === "record" && field.fields?.length && !String(field.value ?? "").trim()) {
        return "group";
    }
    if (field.typeName === "array") {
        return isRecordField(field.memberType) ? "list" : "value";
    }
    const members = field.members ?? [];
    if (field.typeName === "enum" && members.length) {
        return "choice";
    }
    return field.typeName === "union" && members.some(isRecordField) ? "variant" : "value";
}

// A field with fields of its own under it: a record, a union with a record among its types, or a list of either.
function isRecordField(field?: TypeField): boolean {
    const kind = field && kindOf(field);
    return kind === "group" || kind === "variant" || kind === "list";
}

// A record that contains itself recurs as a reference: its type, no fields.
const isReference = (field?: TypeField): boolean => !!field?.typeInfo && !field.typeName;

// Nil, as the record editor names it.
const NONE = "None";
const isNil = (member?: TypeField): boolean => member?.typeName === "()";

const memberName = (member: TypeField): string => isNil(member) ? NONE
    : member.typeName === "record" ? member.name ?? member.typeName
        : member.typeName === "array" ? `${member.memberType ? memberName(member.memberType) : "any"}[]`
            : isReference(member) ? member.typeInfo.name : member.typeName;

const memberLabel = (member: TypeField): string => member.typeName === "array"
    ? `${member.memberType?.typeName === "record" ? `${typeLabel(memberName(member.memberType))} ` : ""}List`
    : member.typeName === "record" || isReference(member) ? typeLabel(memberName(member)) : member.typeName;

// The types a union offers; nil is what leaving the field out already gives.
const options = (field: TypeField): TypeField[] => (field.members ?? []).filter((member) => member.typeName !== "()");

// A union's chosen type, else the plain one its value was written as, else its first.
const shownMember = (field: TypeField): TypeField | undefined => field.members?.find((member) => member.selected)
    ?? (field.value ? options(field).find((member) => !isRecordField(member)) : undefined)
    ?? options(field)[0];

// The list a field holds: its own, or that of the list type chosen for a union.
function listOf(field: TypeField): TypeField | undefined {
    const kind = kindOf(field);
    const member = kind === "variant" ? shownMember(field) : undefined;
    return kind === "list" ? field : member && kindOf(member) === "list" ? member : undefined;
}

const elementsOf = (list: TypeField): TypeField[] => list.elements ?? [];

// The position of a list item under its parent, or -1 for a field.
const itemIndex = (parent: TypeField | undefined, field: TypeField): number => {
    const list = parent && listOf(parent);
    return list ? elementsOf(list).indexOf(field) : -1;
};

const childKey = (prefix: string, parent: TypeField | undefined, field: TypeField): string => {
    const index = itemIndex(parent, field);
    return `${prefix}${PATH_SEP}${index >= 0 ? `@${index}` : field.name}`;
};

// A list item's type, which for a list of unions is the type chosen for it.
const elementLabel = (element: TypeField): string =>
    typeLabel(memberName(kindOf(element) === "variant" ? shownMember(element) : element));

// The fields shown for a record: every required one, and the optional ones that were added.
const shownFields = (fields: TypeField[]): TypeField[] => fields.filter((field) => isRequired(field) || field.selected);

// What sits under a field: a record's fields, a list's items, or what the type chosen for a union holds.
function nestedFields(field: TypeField): TypeField[] {
    const kind = kindOf(field);
    if (kind === "group") {
        return childFields(field);
    }
    if (kind === "list") {
        return elementsOf(field);
    }
    const member = kind === "variant" ? shownMember(field) : undefined;
    return member && isRecordField(member) ? nestedFields(member) : [];
}

// A union whose chosen type is a plain value, which is then the union's own value.
const plainVariant = (field: TypeField): boolean => kindOf(field) === "variant" && !isRecordField(shownMember(field));

interface Section {
    key: string;
    // The records from the top down to this one; empty for the top record.
    path: TypeField[];
    fields: TypeField[];
}

// Every record in the value, depth first, with the fields it shows itself.
function sections(fields: TypeField[], key: string, path: TypeField[] = []): Section[] {
    const shown = shownFields(fields);
    const parent = path[path.length - 1];
    return [
        { key, path, fields: shown.filter((field) => !isRecordField(field)) },
        ...shown.filter(isRecordField)
            .flatMap((field) => sections(nestedFields(field), childKey(key, parent, field), [...path, field])),
    ];
}

export interface SummaryItem {
    key: string;
    label: string;
    value: string;
    depth: number;
    heading?: boolean;
    // What the summary says while the field holds nothing.
    unset?: string;
}

// A string's text, and a template that is a single interpolation as the name it reads; `""` stays, unlike unset.
const unquote = (text: string): string => {
    const literal = text.match(/^"((?:[^"\\]|\\.)*)"$/s)?.[1] ?? text.match(/^string\s*`([^`]*)`$/s)?.[1] ?? text;
    return (literal.match(/^\$\{([^}]*)\}$/)?.[1] ?? literal) || text;
};

const takesNil = (field: TypeField): boolean => kindOf(field) === "value" && !!field.members?.some((member) => member.typeName === "()");

// A required field that takes nil is written as nil when left empty, and nil reads back as empty.
const ownText = (field: TypeField): string => {
    const text = String(field.value ?? "").trim();
    return takesNil(field) && text === "()" ? "" : text;
};

// An item that holds nil reads None.
const elementText = (element: TypeField): string => String(element.value ?? "") || (isNil(shownMember(element)) ? NONE : "");

const shownValue = (field: TypeField): string => unquote(ownText(field))
    || field.elements?.map(elementText).join(", ")
    || (kindOf(field) === "choice" ? memberName(shownMember(field)) : "");

// A record heading's note: a list's size, an item's or a union's chosen type, or the value a union holds.
function headingValue(parent: TypeField | undefined, record: TypeField): string {
    const list = listOf(record);
    if (list) {
        const count = elementsOf(list).length;
        return `${count} ${count === 1 ? "item" : "items"}`;
    }
    if (itemIndex(parent, record) >= 0) {
        return elementLabel(record);
    }
    if (plainVariant(record)) {
        // Nil picked for a record reads None, as the record editor picks it.
        return unquote(String(record.value ?? "").trim()) || (isNil(shownMember(record)) ? NONE : "");
    }
    return kindOf(record) === "variant" ? memberLabel(shownMember(record)) : "";
}

// What a record holds: each record under it as a heading over its own fields, so nesting reads at a glance.
export function summaryItems(fields: TypeField[], key: string): SummaryItem[] {
    return sections(fields, key).flatMap((section) => {
        const depth = section.path.length;
        const record = section.path[depth - 1];
        const parent = section.path[depth - 2];
        const index = record ? itemIndex(parent, record) : -1;
        const heading: SummaryItem[] = record ? [{
            key: section.key,
            label: index >= 0 ? String(index + 1) : formatMethodName(record.name),
            value: headingValue(parent, record),
            depth: depth - 1,
            heading: true,
        }] : [];
        return [...heading, ...section.fields.map((field) => ({
            key: childKey(section.key, record, field),
            label: formatMethodName(field.name),
            value: shownValue(field),
            depth,
            unset: takesNil(field) ? NONE : isRequired(field) ? "Required" : "Default",
        }))];
    });
}

// Every optional field and record at any depth.
function addableFields(fields: TypeField[]): TypeField[] {
    return fields.flatMap((field) => {
        const own = isRequired(field) ? [] : [field];
        return isRecordField(field) ? [...own, ...addableFields(nestedFields(field))] : own;
    });
}

// The fields a person can add; records that only open onto more aren't counted.
export const optionalFieldCount = (fields: TypeField[]): number =>
    addableFields(fields).filter((field) => !addableFields(nestedFields(field)).length).length;
