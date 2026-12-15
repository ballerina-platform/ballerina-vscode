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

// L1: the "(Default: …)" hint of a field. A dropdown names its default by the entry it presents as selected, the
// option whose value the placeholder holds (EnumEditor), so the hint has to read as that entry does.

import type { InputType } from "@wso2/ballerina-core";
import type { FormField } from "../components/Form/types";
import { displayPlaceholder, getDefaultHint } from "../components/editors/defaultHint";

const field = (partial: Partial<FormField>): FormField => partial as FormField;

const select = (options: { label: string; value: string }[]): InputType =>
    ({ fieldType: "SINGLE_SELECT", selected: false, options } as InputType);
const expression: InputType = { fieldType: "EXPRESSION", selected: false } as InputType;
const number: InputType = { fieldType: "NUMBER", selected: false } as InputType;

// `http:HttpVersion`, an enum labelled by member name and valued by what the member holds.
const httpVersion = select([
    { label: "HTTP_1_0", value: "\"1.0\"" },
    { label: "HTTP_1_1", value: "\"1.1\"" },
    { label: "HTTP_2_0", value: "\"2.0\"" },
]);
// `kafka:SecurityProtocol`, a union of constants, which carries no names and is labelled by value.
const securityProtocol = select([
    { label: "PLAINTEXT", value: "\"PLAINTEXT\"" },
    { label: "SSL", value: "\"SSL\"" },
]);

const DROPDOWN_FIELDS: Record<string, FormField> = {
    "enum default resolved to the value": field({
        types: [httpVersion, expression], placeholder: "\"2.0\"", defaultValue: "\"2.0\"",
    }),
    "enum default left as the member name": field({
        types: [httpVersion, expression], placeholder: "\"2.0\"", defaultValue: "http:HTTP_2_0",
    }),
    "constant union default": field({
        types: [securityProtocol, expression], placeholder: "\"PLAINTEXT\"", defaultValue: "\"PLAINTEXT\"",
    }),
    "select that is not the first input type": field({
        types: [number, select([{ label: "INFER_TOOL_COUNT", value: "\"INFER_TOOL_COUNT\"" }]), expression],
        placeholder: "\"INFER_TOOL_COUNT\"", defaultValue: "\"INFER_TOOL_COUNT\"",
    }),
    "default offered by the second of two selects": field({
        types: [httpVersion, securityProtocol, expression], placeholder: "\"SSL\"", defaultValue: "\"SSL\"",
    }),
};

describe("getDefaultHint", () => {
    // Invariant: whenever the dropdown presents an entry as the default, the hint is that entry's label.
    it.each(Object.entries(DROPDOWN_FIELDS))("names the selected entry: %s", (_, formField) => {
        const presented = formField.types.flatMap(type => ("options" in type ? type.options : []))
            .find(option => option.value === formField.placeholder);
        expect(presented).toBeDefined();
        expect(getDefaultHint(formField)).toBe(presented!.label);
    });

    it("states no default for a field that declares none", () => {
        expect(getDefaultHint(field({ types: [httpVersion, expression], placeholder: "", defaultValue: "" })))
            .toBeUndefined();
    });

    // Many fields hold a placeholder, one naming an option or not, without declaring a default.
    const PLACEHOLDER_ONLY: [string, InputType[], string][] = [
        ["a dropdown", [httpVersion, expression], "\"1.1\""],
        ["no dropdown", [number, expression], "0"],
    ];
    it.each(PLACEHOLDER_ONLY)("states no default from a placeholder alone, with %s", (_, types, placeholder) => {
        expect(getDefaultHint(field({ types, placeholder, defaultValue: "" }))).toBeUndefined();
        expect(getDefaultHint(field({ types, placeholder }))).toBeUndefined();
    });

    it("falls back to the declared default when it names no option", () => {
        // A union of constants whose default could not be resolved keeps the constant's name.
        expect(getDefaultHint(field({
            types: [securityProtocol, expression], placeholder: "", defaultValue: "PROTOCOL_PLAINTEXT",
        }))).toBe("PROTOCOL_PLAINTEXT");
    });

    it("states the declared default of a field without a dropdown", () => {
        expect(getDefaultHint(field({ types: [number, expression], placeholder: "0", defaultValue: "512" })))
            .toBe("512");
    });

    it("states the declared default without the whitespace around it", () => {
        expect(getDefaultHint(field({ types: [number, expression], defaultValue: "  512 " }))).toBe("512");
    });

    it.each(["()", "object {}", " () "])("states no default for %p", defaultValue => {
        expect(getDefaultHint(field({ types: [expression], defaultValue }))).toBeUndefined();
    });
});

describe("displayPlaceholder", () => {
    it("shows Default for an empty record", () => {
        expect(displayPlaceholder(field({ types: [expression], placeholder: "{}" }))).toBe("Default");
    });

    it.each(["()", "[]", "\"\"", "object {}", "new ()", "true", "false", "0", "0.0", "0.0d", " () "])(
        "hides the literal %p", placeholder => {
            expect(displayPlaceholder(field({ types: [expression], placeholder }))).toBe("");
        });

    it.each(["4096", "0.5", "\"localhost\"", "How can I help?", "", undefined])("keeps %p", placeholder => {
        expect(displayPlaceholder(field({ types: [expression], placeholder }))).toBe(placeholder);
    });

    // Ollama `mirostat`: a `0|1|2` select whose default option the placeholder names.
    it.each(["0", "true", "\"\""])("keeps %p when it names a dropdown option", placeholder => {
        const options = [{ label: placeholder, value: placeholder }, { label: "1", value: "1" }];
        expect(displayPlaceholder(field({ types: [select(options), expression], placeholder }))).toBe(placeholder);
    });

    it("is stable once applied", () => {
        const record = field({ types: [expression], placeholder: "{}" });
        record.placeholder = displayPlaceholder(record);
        expect(displayPlaceholder(record)).toBe("Default");
    });
});
