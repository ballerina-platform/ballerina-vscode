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

// L1 (product-integrator#1513): the configurable value box shows a stored value as text and stores typed
// text back as a value. The two must be exact inverses, or every keystroke rewrites the box under the
// cursor (the reported quote pile-up after typing a newline).

// The core package is ESM-only; these helpers need nothing of it.
jest.mock("@wso2/ballerina-core", () => ({ __esModule: true }));

import {
    classifySaveResponse,
    fromTomlStringLiteral,
    hasTextEdits,
    isSameRecordValue,
    toRecordFieldValues,
    isSingleLineTomlType,
    toConfigValue,
    toConfigValueText,
    toTomlStringLiteral,
    validateStoredTomlValue,
    validateTomlValue,
} from "../../../../../views/BI/Configurables/ConfigurableItem/utils";
import { toStringLiteral } from "../../../../../views/BI/HelperPaneNew/Components/RecordFormView/model";
import { minifyRecordValue } from "../../../../../views/BI/Configurables/ConfigurableItem/utils";

const STRING_TYPES = ["string", "string?", "string|()", "() | string"];
const UNION_TYPES = ["string|int", "int|string", "string|boolean?", "string|int|()"];
const NON_STRING_TYPES = ["int", "float", "boolean", "int[]", "map<string>"];

const TEXTS = [
    "",
    "plain",
    "first line\nsecond line",
    "first line\n",
    "\nleading newline",
    "windows\r\nline endings",
    "tab\tseparated",
    'has "quotes" inside',
    '"fully quoted"',
    '""',
    "back\\slash",
    "looks like an escape: \\n \\t \\u0041",
    "trailing backslash \\",
    "control \u0001 and \u007f chars",
    "unicode ✓ 🙂",
    "  padded  ",
    "12",
    "true",
    "1.5",
    "[1, 2]",
    '"""triple"""',
];

describe("configurable value text <-> stored value", () => {
    it("INVARIANT: showing what was stored for typed text gives back exactly the typed text", () => {
        for (const type of [...STRING_TYPES, ...UNION_TYPES, ...NON_STRING_TYPES]) {
            for (const text of TEXTS) {
                expect({ type, text: toConfigValueText(toConfigValue(text, type), type) }).toEqual({ type, text });
            }
        }
    });

    it("INVARIANT: text stored as a string for a string type is a valid TOML string literal", () => {
        for (const text of TEXTS) {
            const stored = toConfigValue(text, "string");
            expect({ text, error: validateTomlValue(stored, "string") }).toEqual({ text, error: "" });
            expect(stored).not.toMatch(/[\n\r]/);
        }
    });

    it("INVARIANT: retyping the shown text stores the same value (no growth per keystroke)", () => {
        for (const type of [...STRING_TYPES, ...UNION_TYPES]) {
            for (const text of TEXTS) {
                const stored = toConfigValue(text, type);
                expect(toConfigValue(toConfigValueText(stored, type), type)).toBe(stored);
            }
        }
    });

    it("stores a multiline value with escaped newlines (#1513)", () => {
        expect(toConfigValue("first line\nsecond line", "string")).toBe('"first line\\nsecond line"');
    });

    it("shows a multiline value the language server returns with a raw newline as that text", () => {
        expect(toConfigValueText('"first line\nsecond line"', "string")).toBe("first line\nsecond line");
    });

    it("quotes typed text for a string with only nil beside it", () => {
        for (const type of STRING_TYPES) {
            expect({ type, stored: toConfigValue("hello", type) }).toEqual({ type, stored: '"hello"' });
        }
    });

    it("quotes union text that is no other member's value, and keeps another member's value as typed", () => {
        for (const type of UNION_TYPES) {
            expect({ type, stored: toConfigValue("hello", type) }).toEqual({ type, stored: '"hello"' });
            expect({ type, shown: toConfigValueText('"hello"', type) }).toEqual({ type, shown: "hello" });
        }
        expect(toConfigValue("12", "string|int")).toBe("12");
        expect(toConfigValue("12", "string|int|()")).toBe("12");
        expect(toConfigValue("true", "string|boolean?")).toBe("true");
        expect(toConfigValue("12a", "string|int")).toBe('"12a"');
    });

    it("leaves non-string values untouched", () => {
        for (const type of NON_STRING_TYPES) {
            expect(toConfigValue('"x"\n', type)).toBe('"x"\n');
            expect(toConfigValueText('"x"', type)).toBe('"x"');
        }
    });
});

describe("validateStoredTomlValue", () => {
    it("accepts a string the language server returns with a raw newline", () => {
        expect(validateStoredTomlValue('"first line\nsecond line"', "string")).toBe("");
    });

    it("flags a stored value that does not match the type", () => {
        expect(validateStoredTomlValue("42", "string")).not.toBe("");
        expect(validateStoredTomlValue("true", "string")).not.toBe("");
        expect(validateStoredTomlValue("true", "string|int")).not.toBe("");
    });
});

describe("string literal codec", () => {
    it("decodes TOML and Ballerina escapes", () => {
        expect(fromTomlStringLiteral('"a\\nb\\t\\"c\\"\\\\"')).toBe('a\nb\t"c"\\');
        expect(fromTomlStringLiteral('"\\u0041\\U0001F642\\u{1F642}"')).toBe("A🙂🙂");
    });

    it("rejects values that are not a single string literal", () => {
        for (const value of ["", '"', "abc", '"a" "b"', '"abc\\"', "'abc'"]) {
            expect(fromTomlStringLiteral(value)).toBeUndefined();
        }
    });

    it("escapes control characters as unicode escapes", () => {
        expect(toTomlStringLiteral("\u0001")).toBe('"\\u0001"');
    });
});

describe("isSingleLineTomlType", () => {
    it("is true only for scalar non-string types", () => {
        for (const type of ["int", "byte", "float", "decimal", "boolean", "int?", "int|()", "int|float|()"]) {
            expect({ type, single: isSingleLineTomlType(type) }).toEqual({ type, single: true });
        }
        for (const type of ["string", "string?", "string|int", "string|()", "()", "int[]", "map<string>", "json", ""]) {
            expect({ type, single: isSingleLineTomlType(type) }).toEqual({ type, single: false });
        }
    });
});

describe("hasTextEdits", () => {
    it("is true only when some file has an edit, whatever error comes with it", () => {
        expect(hasTextEdits({ textEdits: { "Config.toml": [{}] } })).toBe(true);
        expect(hasTextEdits({ textEdits: { "config.bal": [], "Config.toml": [{}] } })).toBe(true);
        for (const response of [undefined, {}, { textEdits: {} }, { textEdits: { "Config.toml": [] } }]) {
            expect({ response, wrote: hasTextEdits(response) }).toEqual({ response, wrote: false });
        }
    });
});

describe("classifySaveResponse", () => {
    const EDITS = { textEdits: { "Config.toml": [{}] } };
    const edit = { name: "apiKey", value: '"secret"' };

    it("counts written edits as saved, with any error as a warning", () => {
        expect(classifySaveResponse(EDITS, edit)).toEqual({ saved: true, written: true, warning: undefined });
        expect(classifySaveResponse({ ...EDITS, errorMsg: "Config.toml contains syntax errors." }, edit))
            .toEqual({ saved: true, written: true, warning: "Config.toml contains syntax errors." });
    });

    it("INVARIANT: fails, but never keeps to send again, edits that reached the editor but not the disk", () => {
        expect(classifySaveResponse({ ...EDITS, saveErrorMsg: "not saved", errorMsg: "syntax" }, edit))
            .toEqual({ saved: true, written: true, error: "not saved", warning: "syntax" });
    });

    it("keeps an edit the language server refused, or that wrote nothing without a reason", () => {
        expect(classifySaveResponse({ errorMsg: "not valid" }, edit)).toEqual({ saved: false, written: false, error: "not valid" });
        expect(classifySaveResponse({ textEdits: {} }, edit))
            .toEqual({ saved: false, written: false, error: "Could not write apiKey to Config.toml" });
        expect(classifySaveResponse(undefined, edit).saved).toBe(false);
    });

    it("counts clearing a value Config.toml never held as saved, though nothing is written", () => {
        for (const value of ["", '""', "  "]) {
            expect(classifySaveResponse({ textEdits: {} }, { name: "apiKey", value })).toEqual({ saved: true, written: false });
        }
    });
});

describe("isSameRecordValue", () => {
    // What Config.toml holds, and what the record editor generates for the same fields
    const PAIRS: [string, string][] = [
        ['{name = "app"}', '{name:"app"}'],
        ['{name = "var3 name", id = 122, age = 11, address = {name1 = "name1", name2 = "name2"}}',
            '{name:"var3 name",id:122,age:11,address:{name1:"name1",name2:"name2"}}'],
        ['{rate = 1.5, on = true, tags = ["a", "b"]}', '{rate:1.5f,on:true,tags:["a","b"]}'],
        ['{amount = 10.25}', '{amount:10.25d}'],
        ['{text = "a \\"quoted\\" word"}', '{text:"a \\"quoted\\" word"}'],
        ['{"type" = "x"}', "{'type:\"x\"}"],
        ['{port = 80, host = "h"}', '{host:"h",port:80}'],
        // What the language server reads from Config.toml for the record editor
        ['{name: "Bryan", address: {name1: "My address", name2: "Makandana,Kesbewa1"}}',
            '{name:"Bryan",address:{name1:"My address",name2:"Makandana,Kesbewa1"}}'],
        ['{emoji = "\\u{1F600}"}', '{emoji:"\\uD83D\\uDE00"}'],
        ['{id = 9_007_199_254_740_993}', '{id:9007199254740993}'],
        ['{mask = 0xff, perms = 0o17, flags = 0b101}', '{mask:255,perms:15,flags:5}'],
        ['{limit = -1_000, ratio = 1e3}', '{limit:-1000,ratio:1000.0d}'],
    ];

    it("INVARIANT: matches a stored value and the editor's value for the same fields", () => {
        for (const [stored, generated] of PAIRS) {
            expect({ stored, generated, same: isSameRecordValue(stored, generated) })
                .toEqual({ stored, generated, same: true });
        }
    });

    it("INVARIANT: tells apart values that differ in any field, and never matches what it cannot read", () => {
        const DIFFERENT: [string, string][] = [
            ['{name = "app"}', '{name:"apps"}'],
            ['{name = "app"}', '{name:"app",id:1}'],
            ['{id = 1}', '{id:"1"}'],
            ['{tags = ["a", "b"]}', '{tags:["b","a"]}'],
            ['{address = {name1 = "a"}}', '{address:{name1:"b"}}'],
            ['{name = "app"', '{name:"app"}'],
            ['{name = app}', '{name:"app"}'],
            // Past 2^53, where a JS number can no longer tell them apart
            ['{id = 9007199254740993}', '{id:9007199254740992}'],
            ['{mask = 0xFF}', '{mask:0xF}'],
        ];
        for (const [a, b] of DIFFERENT) {
            expect({ a, b, same: isSameRecordValue(a, b) }).toEqual({ a, b, same: false });
        }
    });
});

describe("toRecordFieldValues", () => {
    it("INVARIANT: gives every string field a string literal, nested records included", () => {
        // A nested string handed on bare made the generated value {address:{name2:Makandana,Kesbewa1}}: invalid
        // TOML once written, and never the same as the stored value, so a reverted field still left an edit.
        expect(toRecordFieldValues('{name: "Bryan", id: 12, on: true, address: {name1: "My, address", name2: "x: y"}}'))
            .toEqual({ name: '"Bryan"', id: '12', on: true, address: { name1: '"My, address"', name2: '"x: y"' } });
    });

    it("INVARIANT: hands every array on as source text the array editor reads back to its items", () => {
        // The value generator reads every field value as text: an array object made it write `ports: 80` over
        // [80], or fail for [] and [80, 81].
        for (const [stored, items] of [["[]", []], ["[80]", [80]], ["[80, 81]", [80, 81]], ['["a", "b"]', ["a", "b"]]] as const) {
            const fields = toRecordFieldValues(`{name = "a", ports = ${stored}}`);
            expect({ stored, type: typeof fields.ports, items: JSON.parse(fields.ports as string) })
                .toEqual({ stored, type: "string", items });
        }
    });

    it("keeps a number as it is written, so no digit is lost", () => {
        expect(toRecordFieldValues('{id = 9007199254740993, mask = 0xFF, rate = 1.5}'))
            .toEqual({ id: "9007199254740993", mask: "0xFF", rate: "1.5" });
    });

    it("reads a TOML table and a Ballerina mapping alike, and nothing it cannot read", () => {
        expect(toRecordFieldValues('{name = "app"}')).toEqual({ name: '"app"' });
        expect(toRecordFieldValues('{name: app}')).toBeUndefined();
        expect(toRecordFieldValues('"app"')).toBeUndefined();
    });
});

describe("a stored string as a record field holds it", () => {
    it("escapes what a Ballerina string literal cannot hold as is, and reads back to the same text", () => {
        for (const text of ['plain', 'say "hi"', 'back\\slash', 'two\nlines\tand tab', 'bell\u0007', 'next line\u0085']) {
            const literal = toStringLiteral(text);
            expect({ text, same: isSameRecordValue(`{v: ${literal}}`, `{v = ${JSON.stringify(text)}}`) })
                .toEqual({ text, same: true });
        }
        expect(toStringLiteral('say "hi"')).toBe('"say \\"hi\\""');
    });
});

describe("minifyRecordValue", () => {
    it("INVARIANT: drops the whitespace between tokens and never touches a string's text", () => {
        expect(minifyRecordValue('{\n    address: "Main St, Colombo",\n    note: "a : [b] { c }",\n    port: 80\n}'))
            .toBe('{address:"Main St, Colombo",note:"a : [b] { c }",port:80}');
        expect(minifyRecordValue('{ quote: "say \\"hi, there\\"" , n : 1 }')).toBe('{quote:"say \\"hi, there\\"",n:1}');
    });

    it("keeps the value a revert compares as the stored one", () => {
        const generated = minifyRecordValue('{\n    address: "Main St, Colombo",\n    port: 80\n}');
        expect(isSameRecordValue('{address = "Main St, Colombo", port = 80}', generated)).toBe(true);
    });
});
