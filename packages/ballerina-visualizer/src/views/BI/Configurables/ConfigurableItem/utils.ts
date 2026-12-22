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

import { getPrimaryInputType, Property } from "@wso2/ballerina-core";
import { toStringLiteral } from "../../HelperPaneNew/Components/RecordFormView/model";

const TOML_STRING_PATTERN = /^"([^"\\\n\r]|\\(["\\bfnrt]|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}))*"$/;
const TOML_INVALID_ESCAPE_PATTERN = /^(?:[^\\]|\\(?:["\\bfnrt]|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}))*\\([\s\S]?)/;
const TOML_INTEGER_PATTERN = /^[+-]?(0|[1-9][0-9_]*|0x[0-9a-fA-F_]+|0o[0-7_]+|0b[01_]+)$/;
const TOML_FLOAT_PATTERN = /^[+-]?((\d[\d_]*(\.\d[\d_]*)?([eE][+-]?\d[\d_]*)?)|inf|nan)$/;
const TOML_BOOLEAN_PATTERN = /^(true|false)$/;

const getValidationTypeName = (type: string) => type.replace(/\?$/, '').trim();

const getValidationTypeNames = (type: string) => getValidationTypeName(type)
    .split('|')
    .map(getValidationTypeName);

// A string type with no other member but nil (string? or string|()), which Config.toml can't hold anyway.
const isPlainTomlStringType = (type: string) => {
    const typeNames = getValidationTypeNames(type);
    return typeNames.includes('string') && typeNames.every(typeName => typeName === 'string' || typeName === '()');
};

// The members of a union with string, other than string and nil.
const getOtherMemberTypeNames = (type: string) => {
    const typeNames = getValidationTypeNames(type);
    return typeNames.includes('string')
        ? typeNames.filter(typeName => typeName && typeName !== 'string' && typeName !== '()')
        : [];
};

export const getTomlPlaceholder = (type: string, defaultValue?: unknown): string => {
    if (defaultValue !== undefined && defaultValue !== null && defaultValue !== '') {
        return `Default: ${String(defaultValue)}`;
    }

    const trimmedType = getValidationTypeName(type);

    if (trimmedType.includes('|')) {
        return `Enter a valid value for ${type}`;
    }

    if (trimmedType.endsWith('[]') || trimmedType === 'array') {
        return 'Enter an array, e.g. [value1, value2]';
    }

    switch (trimmedType) {
        case 'string':
            return 'Enter text';
        case 'int':
            return 'Enter an integer';
        case 'byte':
            return 'Enter a byte value (0-255)';
        case 'float':
        case 'decimal':
            return 'Enter a number';
        case 'boolean':
            return 'Enter true or false';
        default:
            return type ? `Enter ${type}` : 'Enter a value';
    }
};

const getTomlIntegerValue = (value: string) => {
    const normalizedValue = value.replace(/_/g, '').replace(/^\+/, '');
    return Number(normalizedValue);
};

const splitTopLevelValues = (value: string) => {
    const values: string[] = [];
    let current = '';
    let depth = 0;
    let quote: string | null = null;
    let isEscaped = false;

    for (const char of value) {
        if (quote) {
            current += char;
            if (isEscaped) {
                isEscaped = false;
            } else if (char === '\\') {
                isEscaped = true;
            } else if (char === quote) {
                quote = null;
            }
            continue;
        }

        if (char === '"' || char === "'") {
            quote = char;
            current += char;
            continue;
        }

        if (char === '[' || char === '{') {
            depth++;
        } else if (char === ']' || char === '}') {
            depth--;
        }

        if (char === ',' && depth === 0) {
            values.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }

    values.push(current.trim());

    return values;
};

export const validateTomlValue = (value: string, type: string): string => {
    const trimmedValue = value.trim();
    const trimmedType = getValidationTypeName(type);

    if (!trimmedValue) {
        return '';
    }

    if (trimmedType.includes('|')) {
        const unionTypes = trimmedType.split('|').map(getValidationTypeName);
        return unionTypes.some(unionType => validateTomlValue(trimmedValue, unionType) === '')
            ? ''
            : `Enter a valid value for ${type}.`;
    }

    if (trimmedType.endsWith('[]')) {
        if (!trimmedValue.startsWith('[') || !trimmedValue.endsWith(']')) {
            return `Enter a array for ${type}.`;
        }

        const elementType = trimmedType.slice(0, -2);
        const arrayContent = trimmedValue.slice(1, -1).trim();
        if (!arrayContent) {
            return '';
        }

        const elements = splitTopLevelValues(arrayContent);
        for (let i = 0; i < elements.length; i++) {
            const element = elements[i];
            if (!element) {
                return `Element at index ${i} is empty in the ${type} array.`;
            }

            const elementError = validateTomlValue(element, elementType);
            if (elementError) {
                return `Element at index ${i}: ${elementError}`;
            }
        }
        return '';
    }

    switch (trimmedType) {
        case 'string': {
            if (TOML_STRING_PATTERN.test(trimmedValue)) {
                return '';
            }
            const invalidEscape = TOML_INVALID_ESCAPE_PATTERN.exec(trimmedValue.replace(/^"([\s\S]*)"$/, '$1'));
            if (invalidEscape) {
                return `Invalid escape sequence '\\${invalidEscape[1]}' in the string value.`;
            }
            return 'Enter a valid string value.';
        }
        case 'int':
        case 'byte':
            if (!TOML_INTEGER_PATTERN.test(trimmedValue)) {
                return `Enter a valid integer value for ${trimmedType}.`;
            }
            if (trimmedType === 'byte') {
                const byteValue = getTomlIntegerValue(trimmedValue);
                if (!Number.isInteger(byteValue) || byteValue < 0 || byteValue > 255) {
                    return 'Enter a byte value between 0 and 255.';
                }
            }
            return '';
        case 'float':
        case 'decimal':
            return TOML_FLOAT_PATTERN.test(trimmedValue)
                ? ''
                : `Enter a valid number value for ${trimmedType}.`;
        case 'boolean':
            return TOML_BOOLEAN_PATTERN.test(trimmedValue)
                ? ''
                : 'Enter true or false.';
        default:
            return '';
    }
};

const SINGLE_LINE_TYPE_NAMES = new Set(['int', 'byte', 'float', 'decimal', 'boolean']);

// Scalar types whose value can never span lines, so Enter must not insert a newline. Nil may sit beside them
// (int|() like int?), but a type of nil alone is not counted.
export const isSingleLineTomlType = (type: string) => {
    const typeNames = getValidationTypeNames(type);
    return typeNames.some(typeName => SINGLE_LINE_TYPE_NAMES.has(typeName))
        && typeNames.every(typeName => SINGLE_LINE_TYPE_NAMES.has(typeName) || typeName === '()');
};

const toUnicodeEscape = (char: string) => `\\u${char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;

// Quotes plain text as a TOML basic string, which is how the value travels to the language server and on
// into Config.toml. Control characters use TOML's \uXXXX form, which Ballerina does not accept (it needs
// \u{X}); that is fine because the language server copies the literal into Config.toml unchanged.
export const toTomlStringLiteral = (text: string): string => {
    let escaped = '';
    for (const char of text) {
        switch (char) {
            case '\\': escaped += '\\\\'; break;
            case '"': escaped += '\\"'; break;
            case '\n': escaped += '\\n'; break;
            case '\r': escaped += '\\r'; break;
            case '\t': escaped += '\\t'; break;
            default: {
                const code = char.codePointAt(0);
                escaped += code < 0x20 || code === 0x7f ? toUnicodeEscape(char) : char;
            }
        }
    }
    return `"${escaped}"`;
};

const SIMPLE_ESCAPES: Record<string, string> = { '"': '"', '\\': '\\', n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };

// Reads a double-quoted string literal back to plain text, or returns undefined when the value is not one.
// Lenient on purpose: a raw newline inside the quotes (as older language servers return a multiline value)
// is kept as a newline, and an unknown escape is kept verbatim.
export const fromTomlStringLiteral = (literal: string): string | undefined => {
    if (literal.length < 2 || !literal.startsWith('"') || !literal.endsWith('"')) {
        return undefined;
    }
    const body = literal.slice(1, -1);
    let text = '';
    for (let i = 0; i < body.length; i++) {
        const char = body[i];
        if (char === '"') {
            return undefined;
        }
        if (char !== '\\') {
            text += char;
            continue;
        }
        const next = body[i + 1];
        if (next === undefined) {
            return undefined;
        }
        if (next in SIMPLE_ESCAPES) {
            text += SIMPLE_ESCAPES[next];
            i++;
            continue;
        }
        const unicode = /^u\{([0-9a-fA-F]{1,6})\}|^u([0-9a-fA-F]{4})|^U([0-9a-fA-F]{8})/.exec(body.slice(i + 1));
        const codePoint = unicode ? parseInt(unicode[1] ?? unicode[2] ?? unicode[3], 16) : NaN;
        if (codePoint <= 0x10ffff) {
            text += String.fromCodePoint(codePoint);
            i += unicode[0].length;
            continue;
        }
        text += char;
    }
    return text;
};

// The text the value box shows for a stored value: for a string type, or a union with string, the text the
// string literal holds.
export const toConfigValueText = (storedValue: string, type: string): string => {
    if (!isPlainTomlStringType(type) && getOtherMemberTypeNames(type).length === 0) {
        return storedValue;
    }
    return fromTomlStringLiteral(storedValue) ?? storedValue;
};

// The value to store for what the user typed. For a string type it is the typed text, quoted and escaped.
// For a union with string, text that is already a valid value of another member is stored as typed and any
// other text is quoted, so "12" for string|int is the int. Editing a stored string "12" therefore stores the
// int (https://github.com/wso2/product-integrator/issues/3140). Any other type stores the text as typed.
// Invariant: toConfigValueText(toConfigValue(text, type), type) === text, so the box never rewrites the
// user's input under the cursor.
export const toConfigValue = (text: string, type: string): string => {
    if (isPlainTomlStringType(type)) {
        return toTomlStringLiteral(text);
    }
    const otherMemberTypeNames = getOtherMemberTypeNames(type);
    if (otherMemberTypeNames.length === 0) {
        return text;
    }
    const trimmedText = text.trim();
    const isOtherMemberValue = otherMemberTypeNames
        .some(typeName => validateTomlValue(trimmedText, typeName) === '');
    if (isOtherMemberValue && fromTomlStringLiteral(text) === undefined) {
        return text;
    }
    return toTomlStringLiteral(text);
};

// Validates a value as the language server returned it. A string literal is re-quoted first, so one handed
// back in a non-canonical form (e.g. with a raw newline) is not flagged; any other value is validated as
// stored, so a type error in Config.toml (e.g. 42 for a string) still shows.
export const validateStoredTomlValue = (storedValue: string, type: string): string => {
    const text = fromTomlStringLiteral(storedValue);
    return validateTomlValue(text !== undefined ? toTomlStringLiteral(text) : storedValue, type);
};

type ConfigurableDiagnostics = { diagnostics?: { message?: string; severity?: string }[] };

type ConfigurableDiagnosticSource = {
    diagnostics?: ConfigurableDiagnostics;
    properties?: { variable?: { diagnostics?: ConfigurableDiagnostics } };
};

// LS errors for a configurable: node-level (e.g. a redeclared name), with its `variable` property as a fallback.
export const getConfigurableErrorMessages = (variable?: ConfigurableDiagnosticSource): string[] => {
    const diagnostics = [
        ...(variable?.diagnostics?.diagnostics ?? []),
        ...(variable?.properties?.variable?.diagnostics?.diagnostics ?? []),
    ];
    const messages = diagnostics
        .filter((diagnostic) => diagnostic?.severity === "ERROR" && diagnostic?.message?.trim())
        .map((diagnostic) => diagnostic.message.trim());
    return Array.from(new Set(messages));
};

// Whether a configurable of this type is edited with the record editor, which checks its own fields.
export const isRecordConfigType = (type: Property | undefined): boolean => {
    const typeMembers = getPrimaryInputType(type?.types)?.typeMembers;
    if (!typeMembers?.length) {
        return false;
    }
    const recordType = typeMembers.find(m => type?.value.toString().includes(m.type));
    return recordType?.kind === 'RECORD_TYPE';
};

// Whether a configurable update's response carries edits, i.e. whether the value was written. The language server
// can report an error and still send edits, which the extension applies, so errorMsg alone does not say.
export const hasTextEdits = (response?: { textEdits?: Record<string, unknown[] | undefined> }): boolean =>
    Object.values(response?.textEdits ?? {}).some(edits => edits?.length > 0);

// No value: the language server writes nothing for it when Config.toml has none either.
export const isEmptyConfigValue = (value: string) => value.trim() === '' || value.trim() === '""';

/** What one value's save came to, from the response to its update. */
export interface SaveOutcome {
    /** The edit leaves the pending edits: written, or nothing to write. */
    saved: boolean;
    /** The value was written to Config.toml (in the editor, at least). */
    written: boolean;
    /** Why the save failed. */
    error?: string;
    /** A problem reported with a value written all the same, e.g. a syntax error elsewhere in Config.toml. */
    warning?: string;
}

/**
 * Classifies the response to one configurable value's update.
 *
 * Edits that reached the editor but not the disk (`saveErrorMsg`) leave the pending edits, as sending them again
 * would apply them twice, but the save failed. A refused update, or one that wrote nothing without a reason (e.g.
 * Config.toml could not be created), keeps its edit. Only clearing a value Config.toml never held legitimately
 * writes nothing.
 */
export const classifySaveResponse = (
    response: { textEdits?: Record<string, unknown[] | undefined>; errorMsg?: unknown; saveErrorMsg?: string } | undefined,
    edit: { name: string; value: string }
): SaveOutcome => {
    const written = hasTextEdits(response);
    const errorMsg = response?.errorMsg ? String(response.errorMsg) : undefined;
    if (written && response?.saveErrorMsg) {
        return { saved: true, written, error: response.saveErrorMsg, warning: errorMsg };
    }
    if (written) {
        return { saved: true, written, warning: errorMsg };
    }
    if (errorMsg) {
        return { saved: false, written, error: errorMsg };
    }
    if (!isEmptyConfigValue(edit.value)) {
        return { saved: false, written, error: `Could not write ${edit.name} to Config.toml` };
    }
    return { saved: true, written };
};

/** A number as it is written, e.g. `1_000`, `0xFF` or `1.5f`: read as a JS number it could lose digits. */
class RecordNumber {
    constructor(readonly text: string) { }
}

type RecordLiteral = string | RecordNumber | boolean | RecordLiteral[] | { [key: string]: RecordLiteral };

const RECORD_INTEGER_PATTERN = /^([+-]?)(0x[0-9a-f]+|0o[0-7]+|0b[01]+|\d+)$/i;

/**
 * Whether two numbers, each written in TOML or Ballerina, are the same number. An integer is compared as a BigInt,
 * as Ballerina ints are 64-bit; any other number as a float, without the Ballerina d or f suffix of a decimal one.
 */
const sameRecordNumber = (a: string, b: string): boolean => {
    const asInteger = (text: string) => {
        const match = RECORD_INTEGER_PATTERN.exec(text.replace(/_/g, ''));
        return match ? (match[1] === '-' ? -BigInt(match[2]) : BigInt(match[2])) : undefined;
    };
    const asFloat = (text: string) => {
        const plain = text.replace(/_/g, '');
        return Number(/^[+-]?0x/i.test(plain) ? NaN : plain.replace(/[dDfF]$/, '').replace(/^([+-]?)inf$/, '$1Infinity'));
    };
    const left = asInteger(a);
    const right = asInteger(b);
    if (left !== undefined && right !== undefined) {
        return left === right;
    }
    const leftFloat = asFloat(a);
    const rightFloat = asFloat(b);
    return leftFloat === rightFloat || (Number.isNaN(leftFloat) && Number.isNaN(rightFloat) && a === b);
};

/**
 * Reads a record value written either as a TOML inline table (`{name = "app", port = 80}`, what Config.toml
 * holds) or as a Ballerina mapping (`{name:"app",port:80}`, what the record editor generates).
 *
 * @returns the value, or undefined when it is not one this reads
 */
const parseRecordLiteral = (text: string): RecordLiteral | undefined => {
    let pos = 0;
    const skipSpace = () => {
        while (pos < text.length && /\s/.test(text[pos])) {
            pos++;
        }
    };
    const fail = (): never => {
        throw new Error(`Unexpected input at ${pos}`);
    };
    const readString = (): string => {
        const quote = text[pos++];
        let out = '';
        while (pos < text.length && text[pos] !== quote) {
            if (quote === '"' && text[pos] === '\\') {
                const escape = text[pos + 1];
                if (escape in SIMPLE_ESCAPES) {
                    out += SIMPLE_ESCAPES[escape];
                    pos += 2;
                } else if (escape === 'u' && text[pos + 2] === '{') {
                    // Ballerina's \u{1F600}
                    const end = text.indexOf('}', pos + 3);
                    const codePoint = end > pos + 3 ? parseInt(text.slice(pos + 3, end), 16) : NaN;
                    if (Number.isNaN(codePoint)) {
                        fail();
                    }
                    out += String.fromCodePoint(codePoint);
                    pos = end + 1;
                } else if (escape === 'u' || escape === 'U') {
                    const length = escape === 'u' ? 4 : 8;
                    out += String.fromCodePoint(parseInt(text.slice(pos + 2, pos + 2 + length), 16));
                    pos += 2 + length;
                } else {
                    fail();
                }
            } else {
                out += text[pos++];
            }
        }
        if (text[pos] !== quote) {
            fail();
        }
        pos++;
        return out;
    };
    const readKey = (): string => {
        skipSpace();
        // A TOML literal key closes with ' ('type' = 1); a Ballerina quoted field name only opens with it ('type: 1)
        const isLiteralKey = text[pos] === "'" && /^'[^'=:]*'/.test(text.slice(pos));
        if (text[pos] === '"' || isLiteralKey) {
            return readString();
        }
        if (text[pos] === "'") {
            pos++;
        }
        const start = pos;
        while (pos < text.length && /[A-Za-z0-9_\-]/.test(text[pos])) {
            pos++;
        }
        return pos > start ? text.slice(start, pos) : fail();
    };
    const readValue = (): RecordLiteral => {
        skipSpace();
        const char = text[pos];
        if (char === '{') {
            pos++;
            const record: { [key: string]: RecordLiteral } = {};
            skipSpace();
            while (text[pos] !== '}') {
                const key = readKey();
                skipSpace();
                if (text[pos] !== '=' && text[pos] !== ':') {
                    fail();
                }
                pos++;
                record[key] = readValue();
                skipSpace();
                if (text[pos] === ',') {
                    pos++;
                    skipSpace();
                } else if (text[pos] !== '}') {
                    fail();
                }
            }
            pos++;
            return record;
        }
        if (char === '[') {
            pos++;
            const list: RecordLiteral[] = [];
            skipSpace();
            while (text[pos] !== ']') {
                list.push(readValue());
                skipSpace();
                if (text[pos] === ',') {
                    pos++;
                    skipSpace();
                } else if (text[pos] !== ']') {
                    fail();
                }
            }
            pos++;
            return list;
        }
        if (char === '"' || char === "'") {
            return readString();
        }
        const start = pos;
        while (pos < text.length && !/[\s,}\]]/.test(text[pos])) {
            pos++;
        }
        const word = text.slice(start, pos);
        if (word === 'true' || word === 'false') {
            return word === 'true';
        }
        // Kept as written; it only has to read as a number. A Ballerina float or decimal can carry an f or d
        // suffix, which a hex number's digits are not; TOML allows _ between digits, inf and nan.
        const plain = word.replace(/_/g, '');
        const isNumber = RECORD_INTEGER_PATTERN.test(plain) || /^[+-]?(inf|nan)$/.test(plain)
            || !Number.isNaN(Number(plain.replace(/[dDfF]$/, '')));
        return word !== '' && isNumber ? new RecordNumber(word) : fail();
    };
    try {
        const value = readValue();
        skipSpace();
        return pos === text.length ? value : undefined;
    } catch {
        return undefined;
    }
};

const sameRecordLiteral = (a: RecordLiteral, b: RecordLiteral): boolean => {
    if (a instanceof RecordNumber || b instanceof RecordNumber) {
        return a instanceof RecordNumber && b instanceof RecordNumber && sameRecordNumber(a.text, b.text);
    }
    if (typeof a !== 'object' || typeof b !== 'object') {
        return a === b;
    }
    if (Array.isArray(a) || Array.isArray(b)) {
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, i) => sameRecordLiteral(item, b[i]));
    }
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => key in b && sameRecordLiteral(a[key], b[key]));
};

/**
 * Whether two record values are the same value, whichever way each is written: the record editor generates a
 * Ballerina mapping, while Config.toml holds a TOML inline table. A value either side cannot read counts as
 * different, so an edit is never dropped on a guess.
 */
export const isSameRecordValue = (a: string, b: string): boolean => {
    if (a === b) {
        return true;
    }
    const left = parseRecordLiteral(a);
    const right = parseRecordLiteral(b);
    return left !== undefined && right !== undefined && sameRecordLiteral(left, right);
};

/**
 * Reads a stored record value into the values its editor's fields hold. A string field holds a Ballerina string
 * literal, at any depth: nested records included, as the record editor hands them on as they are. A number keeps
 * the text it is written with, and an array is its source text, as the array editor holds it.
 *
 * @returns the field values by name, or undefined when the value is not one this reads
 */
export const toRecordFieldValues = (text: string): { [key: string]: unknown } | undefined => {
    // An array is handed on as source text, as the array editor writes it (JSON.stringify of its items): the
    // value generator reads every field value as text, and an array object made it write `ports: 80` or fail.
    const toArrayItem = (item: RecordLiteral): string => {
        if (item instanceof RecordNumber) {
            return item.text;
        }
        if (Array.isArray(item)) {
            return `[${item.map(toArrayItem).join(',')}]`;
        }
        if (typeof item === 'object') {
            return `{${Object.entries(item).map(([key, member]) => `${JSON.stringify(key)}:${toArrayItem(member)}`).join(',')}}`;
        }
        return JSON.stringify(item);
    };
    const toFieldValue = (value: RecordLiteral): unknown => {
        if (typeof value === 'string') {
            return toStringLiteral(value);
        }
        if (value instanceof RecordNumber) {
            return value.text;
        }
        if (Array.isArray(value)) {
            return toArrayItem(value);
        }
        if (typeof value !== 'object') {
            return value;
        }
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toFieldValue(item)]));
    };
    const value = parseRecordLiteral(text);
    return value !== undefined && typeof value === 'object' && !Array.isArray(value)
        ? toFieldValue(value) as { [key: string]: unknown }
        : undefined;
};

/**
 * The record editor's generated value on one line: whitespace between tokens goes, but text inside a string literal
 * stays as it is (a "Main St, Colombo" field kept its space). A space between two words is kept as one.
 */
export const minifyRecordValue = (value: string): string => {
    let out = '';
    let pendingSpace = false;
    for (let i = 0; i < value.length; i++) {
        const char = value[i];
        if (char === '"') {
            let end = i + 1;
            while (end < value.length && value[end] !== '"') {
                end += value[end] === '\\' ? 2 : 1;
            }
            out += (pendingSpace && /\w$/.test(out) ? ' ' : '') + value.slice(i, end + 1);
            pendingSpace = false;
            i = end;
        } else if (/\s/.test(char)) {
            pendingSpace = true;
        } else {
            if (pendingSpace && /\w$/.test(out) && /\w/.test(char)) {
                out += ' ';
            }
            pendingSpace = false;
            out += char;
        }
    }
    return out;
};
