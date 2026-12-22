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

// How the record form reads the record model the language server hands the record editor.
//
// A field's `value` is Ballerina source, which `typesManager/generateValue` (RecordValueGenerator)
// emits as is: a string field holds `"text"`, not `text`. The form writes a string as that basic
// literal: it is what the language server writes for a configurable's value too (ballerinaStringLiteral),
// so the two can be compared, and anything the form cannot show as a literal stays an expression.

import type { TypeField } from "@wso2/ballerina-core";
import { holdsOwnExpression } from "../RecordConstructView/utils/unionValue";

/** Simple types the form edits as a literal. */
export const PRIMITIVE_TYPE_NAMES = ["string", "int", "float", "decimal", "byte", "boolean"] as const;
// With the built-in subtypes, such as `int:Signed8` and `string:Char`, which edit as their base type.
export type PrimitiveTypeName = typeof PRIMITIVE_TYPE_NAMES[number] | `${"int" | "string"}:${string}`;

const NUMERIC_TYPE_NAMES = new Set<string>(["int", "float", "decimal", "byte"]);

/** What a field of the record is shown as. */
export type FieldKind =
    /** A string, number or boolean, typed as a literal or written as an expression. */
    | "primitive"
    /** One of a fixed set of names (`enum`, or a union of constants): a dropdown. */
    | "choice"
    /** A record, or a union whose chosen member is a record: a section of its own fields. */
    | "record"
    /** An array: a list of items. */
    | "array"
    /** An `ai:Prompt`: written as a prompt, or as an expression. */
    | "prompt"
    /** An `ai:ModelProvider`: one of the project's model providers, or an expression. */
    | "modelProvider"
    /** Anything else: written as an expression. */
    | "expression";

// Types of `ballerina/ai` with editors of their own, as the agent's forms have.
const AI_FIELD_KINDS: Record<string, FieldKind> = { Prompt: "prompt", ModelProvider: "modelProvider" };

const aiFieldKind = (field: TypeField): FieldKind | undefined =>
    field.typeInfo?.orgName === "ballerina" && field.typeInfo?.moduleName === "ai"
        ? AI_FIELD_KINDS[field.typeInfo.name] : undefined;

/** The input a primitive field's literal mode uses; each pairs with Expression in the mode switch. */
export type LiteralMode = "Text" | "Number" | "Boolean";

// `int:Signed8` and `string:Char` take the literals of the type they narrow.
const baseTypeName = (typeName: string) => typeName.replace(/^(int|string):\w+$/, "$1");

export function isPrimitiveTypeName(typeName: string | undefined): typeName is PrimitiveTypeName {
    return !!typeName && (PRIMITIVE_TYPE_NAMES as readonly string[]).includes(baseTypeName(typeName));
}

export function literalModeOf(typeName: PrimitiveTypeName): LiteralMode {
    if (typeName === "boolean") {
        return "Boolean";
    }
    return NUMERIC_TYPE_NAMES.has(baseTypeName(typeName)) ? "Number" : "Text";
}

/** A union member that names a constant (`"AUTO"`), not a type: it has no fields and no type of its own. */
function isConstantMember(member: TypeField): boolean {
    return !member.fields && !member.members && !member.memberType && !member.typeInfo
        && !!member.typeName && !isPrimitiveTypeName(member.typeName)
        && !["record", "union", "enum", "array", "map", "intersection", "readonly", "anydata", "any", "json",
            "object", "error", "xml", "table", "stream", "nil", "()"].includes(member.typeName);
}

/** What the form calls nil `()`: a value left out of a field that must name one. */
export const NIL_LABEL = "None";

export const isNil = (field: TypeField | undefined) => field?.typeName === "()";

/** Whether a union can hold nil beside its other members. */
export const takesNil = (field: TypeField) => field.typeName === "union" && (field.members ?? []).some(isNil);

// A union whose nil normalizeNil hid, which an expression may still give; a symbol survives spreads and skips JSON.
const NIL_LEFT_OUT = Symbol("nilLeftOut");
type NilLeftOut = TypeField & { [NIL_LEFT_OUT]?: true };

/**
 * A union that takes nil, as the form shows it. Left out, a field that may be left out, or has a default, is nil
 * already, so it offers no None. Nil it holds in source stays None picked: the language server sends no default, and
 * one that isn't nil would replace it if the field were left out. A `()` read from source is the nil member picked.
 */
export function normalizeNil(field: TypeField): TypeField {
    if (!takesNil(field)) {
        return field;
    }
    const value = typeof field.value === "string" ? field.value.trim() : "";
    const nilPicked = value === "()" || field.members.some((member) => isNil(member) && member.selected);
    if ((field.optional || field.defaultable) && !nilPicked) {
        const shown: NilLeftOut = { ...field, members: field.members.filter((member) => !isNil(member)) };
        shown[NIL_LEFT_OUT] = true;
        return shown;
    }
    return value === "()"
        ? { ...field, value: "", members: field.members.map((member) => ({ ...member, selected: isNil(member) })) }
        : field;
}

/** The member a union's value comes from: the selected one, else the one the editor would show first. */
export function selectedUnionMember(union: TypeField): TypeField | undefined {
    const members = union.members ?? [];
    return members.find((member) => member.selected)
        ?? members.find((member) => member.typeName !== "()") ?? members[0];
}

/** The member whose editor a union shows: the picked one, or with nil picked, the first that holds a value. */
export function valueMember(union: TypeField): TypeField {
    const picked = resolveUnion(union);
    return isNil(picked) ? (union.members ?? []).find((member) => !isNil(member)) ?? picked : picked;
}

/** Picks nil for a union whose value was emptied, else the member its value is typed as. */
export function pickValueMember(union: TypeField, empty: boolean): void {
    const target = empty ? union.members.find(isNil) : valueMember(union);
    union.members.forEach((member) => {
        member.selected = member === target;
    });
}

/**
 * The field that stands for a union in the form: the union itself when it is a set of constants, else its
 * chosen member, so a union of records shows that record's fields and a union of `string|()` shows a string.
 */
export function resolveUnion(union: TypeField): TypeField {
    const members = union.members ?? [];
    if (members.length > 0 && members.every((member) => isConstantMember(member) || member.typeName === "()")) {
        return union;
    }
    return selectedUnionMember(union) ?? union;
}

export function fieldKind(field: TypeField): FieldKind {
    const aiKind = aiFieldKind(field);
    if (aiKind) {
        return aiKind;
    }
    switch (field.typeName) {
        case "record":
            return holdsOwnExpression(field) ? "expression" : "record";
        case "enum":
            return "choice";
        case "array":
            return "array";
        case "union": {
            const resolved = resolveUnion(field);
            if (resolved === field) {
                return "choice";
            }
            // () picked for an optional record keeps the record's section, to pick the record again from the form.
            if (resolved.typeName === "()" && field.members.some((member) => member.typeName === "record")) {
                return "record";
            }
            const memberKind = fieldKind(valueMember(field));
            // With nil picked, a simple value's or a choice's editor stays: emptying it, or picking None, is nil.
            if (isNil(resolved)) {
                return memberKind === "primitive" || memberKind === "choice" ? memberKind : "expression";
            }
            // A union of records that holds an expression of its own, with no member chosen, is that expression:
            // generateUnionValue writes it before any member, so edits to a member's fields would be lost.
            if (memberKind === "record" && holdsOwnExpression(field)) {
                return "expression";
            }
            // A union's own value carries an expression or a literal (RecordValueGenerator writes it when
            // the union is selected); a nested choice under a union is left to the tree.
            return ["record", "primitive", "array", "choice"].includes(memberKind) ? memberKind : "expression";
        }
        default:
            return isPrimitiveTypeName(field.typeName) ? "primitive" : "expression";
    }
}

/** Fields of a record that the form shows: the ones checked in the tree. */
// Required fields first, then those with a default, then optional ones; records of fields come after all of them.
const fieldRank = (field: TypeField): number =>
    (fieldKind(field) === "record" ? 3 : 0) + (field.optional ? 2 : field.defaultable ? 1 : 0);

/** The order the tree and the form both list a record's fields in, so no field after a section seems to be in it. */
export const byFieldOrder = (a: TypeField, b: TypeField): number => fieldRank(a) - fieldRank(b);

/** The fields a record shows, in the tree's order. */
export function shownFields(record: TypeField): TypeField[] {
    return (record.fields ?? []).filter((field) => field.selected).sort(byFieldOrder);
}

/** The record whose fields a "record" field's section lists: the field itself, or a union's chosen member. */
export function sectionRecord(field: TypeField): TypeField {
    return field.typeName === "union" ? resolveUnion(field) : field;
}

/** The names a choice offers, in order. */
export function choiceOptions(field: TypeField): string[] {
    return (field.members ?? []).map((member) => member.typeName);
}

/** The name a choice currently holds, read from the selected member or, for a union, its literal value. */
export function choiceValue(field: TypeField): string | undefined {
    const selected = (field.members ?? []).find((member) => member.selected);
    if (selected) {
        return selected.typeName;
    }
    const literal = typeof field.value === "string" ? parseStringLiteral(field.value) : undefined;
    return literal ?? undefined;
}

/** Selects one name of a choice. RecordValueGenerator reads an enum, and a union of constants, from its selected member. */
export function setChoiceValue(field: TypeField, name: string): void {
    for (const member of field.members ?? []) {
        member.selected = member.typeName === name;
    }
    // A literal left from an expression would win over the member (the generator reads `value` first).
    field.value = "";
}

// Nil beside a named set of constants, as in `ProbeColor?`, follows its names as None (`()`).
const keepsNilApart = (field: TypeField): boolean => valueMember(field) !== field && takesNil(field);

/** The names a choice's dropdown offers, None last when nil is kept apart from them. */
export function choiceNames(field: TypeField): string[] {
    const names = choiceOptions(valueMember(field));
    return keepsNilApart(field) ? [...names, "()"] : names;
}

/** The name a choice's dropdown shows: `()` for None kept apart, else the name picked. */
export function pickedChoice(field: TypeField): string | undefined {
    return keepsNilApart(field) && isNil(resolveUnion(field)) ? "()" : choiceValue(valueMember(field));
}

/** Picks a name of a choice, or None, in place of an expression the field held. */
export function pickChoice(field: TypeField, name: string): void {
    const choice = valueMember(field);
    const apart = keepsNilApart(field);
    if (apart) {
        pickValueMember(field, name === "()");
    }
    if (!apart || name !== "()") {
        setChoiceValue(choice, name);
    }
    field.value = "";
}

/** The type a field's chip shows: `string`, `ProxyConfig`, `string[]`, `HttpVersion`. */
export function typeLabel(field: TypeField | undefined): string {
    if (!field) {
        return "";
    }
    switch (field.typeName) {
        case "array":
            return `${typeLabel(field.memberType)}[]`;
        case "record":
        case "enum":
            return field.typeInfo?.name ?? field.typeName;
        case "union":
            // Nil is offered as None where it can be picked, so the type names what else the field holds.
            return field.typeInfo?.name ?? (field.members ?? []).filter((member) => !isNil(member)).map(typeLabel).join("|");
        default:
            return field.typeInfo?.name ?? field.typeName;
    }
}

const DECLARABLE_TYPE_NAMES = new Set<string>([...PRIMITIVE_TYPE_NAMES, "json", "anydata", "xml", "()"]);

/**
 * The type a field's value is checked against, as the expression check declares it: built-ins, named types
 * (recording in `imports` the module each prefix needs), and arrays and unions of them. Undefined for anything else.
 */
export function declaredType(field: TypeField, imports: Record<string, string>, ownModule?: string): string | undefined {
    const info = field.typeInfo;
    if (DECLARABLE_TYPE_NAMES.has(field.typeName)) {
        return field.typeName;
    }
    // A type of the project's own module is named bare: a module can't import itself.
    if (info?.name && `${info.orgName}/${info.moduleName}` === ownModule) {
        return info.name;
    }
    if (info?.name && info.orgName && info.moduleName) {
        const prefix = info.moduleName.split(".").pop();
        imports[prefix] = `${info.orgName}/${info.moduleName}${info.version ? `:${info.version}` : ""}`;
        return `${prefix}:${info.name}`;
    }
    if (field.typeName === "array") {
        const member = field.memberType && declaredType(field.memberType, imports, ownModule);
        return member && (member.includes("|") ? `(${member})[]` : `${member}[]`);
    }
    const members = field.typeName === "union" ? (field.members ?? []).map((member) => declaredType(member, imports, ownModule)) : [];
    const union = members.length && members.every(Boolean) ? members.join("|") : undefined;
    return union && (field as NilLeftOut)[NIL_LEFT_OUT] ? `${union}|()` : union;
}

/** Whether a field must be given: neither optional (`field?`) nor defaultable (`field = default`). */
export function isRequiredField(field: TypeField): boolean {
    return !(field.optional || field.defaultable);
}

/** The dotted path of a field below the record, with an array item's index: `auth.token`, `rules[0].path`. */
export function childPath(parent: string, name: string | undefined): string {
    const key = name ?? "";
    return parent ? `${parent}.${key}` : key;
}

export function itemPath(parent: string, index: number): string {
    return `${parent}[${index}]`;
}

// ---- Literals -------------------------------------------------------------------------------------------------

/**
 * Text as a Ballerina string literal, escaped as the language server writes one (ConnectionConfigurables
 * .ballerinaStringLiteral): a control character, C0 or C1, as a code point. The language server compares the two to
 * tell a value saved unchanged, so they must agree.
 */
export function toStringLiteral(text: string): string {
    let out = "";
    for (const ch of text) {
        const code = ch.codePointAt(0) ?? 0;
        switch (ch) {
            case "\\": out += "\\\\"; break;
            case "\"": out += "\\\""; break;
            case "\n": out += "\\n"; break;
            case "\r": out += "\\r"; break;
            case "\t": out += "\\t"; break;
            default:
                out += code < 0x20 || (code >= 0x7f && code <= 0x9f) ? `\\u{${code.toString(16).toUpperCase()}}` : ch;
        }
    }
    return `"${out}"`;
}

/** The text of a single Ballerina string literal, or `undefined` for any other source, such as a template or a reference. */
export function parseStringLiteral(source: string): string | undefined {
    const trimmed = source.trim();
    if (!/^"(?:[^"\\\n]|\\.)*"$/.test(trimmed)) {
        return undefined;
    }
    let out = "";
    const body = trimmed.slice(1, -1);
    for (let i = 0; i < body.length; i++) {
        const ch = body[i];
        if (ch !== "\\") {
            out += ch;
            continue;
        }
        const next = body[++i];
        switch (next) {
            case "n": out += "\n"; break;
            case "r": out += "\r"; break;
            case "t": out += "\t"; break;
            case "u": {
                const match = /^\{([0-9a-fA-F]{1,6})\}/.exec(body.slice(i + 1));
                if (!match) {
                    return undefined;
                }
                const codePoint = parseInt(match[1], 16);
                // Past U+10FFFF there is no character: not a literal the form can show.
                if (codePoint > 0x10FFFF) {
                    return undefined;
                }
                out += String.fromCodePoint(codePoint);
                i += match[0].length;
                break;
            }
            case "\\":
            case "\"":
                out += next;
                break;
            default:
                // Ballerina has no other escape: not a literal the form can show.
                return undefined;
        }
    }
    return out;
}

const INT_LITERAL = /^-?(?:0|[1-9][0-9]*)$/;
const INT_MIN = BigInt("-9223372036854775808");
const INT_MAX = BigInt("9223372036854775807");
// Its whole part is written without leading zeros, as Ballerina requires: 0.5 and .5, not 007.5.
const DECIMAL_LITERAL = /^-?(?:(?:0|[1-9][0-9]*)(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?[dDfF]?$/;

/** Whether text is a number literal of the type; a `float` or `decimal` takes an integer too. */
export function isNumberLiteral(text: string, typeName: PrimitiveTypeName): boolean {
    const trimmed = text.trim();
    const base = baseTypeName(typeName);
    if (base === "int" || base === "byte") {
        if (!INT_LITERAL.test(trimmed)) {
            return false;
        }
        // An int is signed 64-bit: compared exactly, as a Number rounds at that size.
        return base === "int"
            ? BigInt(trimmed) >= INT_MIN && BigInt(trimmed) <= INT_MAX
            : Number(trimmed) >= 0 && Number(trimmed) <= 255;
    }
    return DECIMAL_LITERAL.test(trimmed);
}

/**
 * What a primitive field's literal input shows for its source value, or `undefined` when the source is not a
 * literal of the type (a reference, a call, a template), which the form then shows as an expression.
 */
export function literalText(source: string | undefined, typeName: PrimitiveTypeName): string | undefined {
    if (source === undefined || source === null || source.trim() === "") {
        return "";
    }
    const trimmed = source.trim();
    switch (literalModeOf(typeName)) {
        case "Text":
            return parseStringLiteral(trimmed);
        case "Boolean":
            return trimmed === "true" || trimmed === "false" ? trimmed : undefined;
        default:
            return isNumberLiteral(trimmed, typeName) ? trimmed : undefined;
    }
}

/** The source a literal input's text stands for: a string is quoted, a number or boolean is written as typed. */
export function literalSource(text: string, typeName: PrimitiveTypeName): string {
    if (text === "") {
        return "";
    }
    return literalModeOf(typeName) === "Text" ? toStringLiteral(text) : text.trim();
}

export const scrollBehavior = (): ScrollBehavior =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "auto" : "smooth";

// Where the form draws each shown field, so a click on its name in the tree can scroll to it.
export const fieldElements = new WeakMap<TypeField, HTMLElement>();

/** Scrolls the form to a field; one the form does not show, as under a collapsed section, stays out of view. */
export function revealField(field: TypeField) {
    fieldElements.get(field)?.scrollIntoView?.({ block: "start", behavior: scrollBehavior() });
}
