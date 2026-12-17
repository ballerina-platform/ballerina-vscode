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

// L1: how the record form reads and writes the record model, over the captured record configs the
// record editor already guards (fixtures/recordConfigs) plus the literal edge cases the LS won't hand us.

import type { TypeField } from "@wso2/ballerina-core";
import { loadFixtures } from "@wso2/test-config/fixtures";
import { normalizeIntersections } from "../../../../../../views/BI/HelperPaneNew/Components/RecordConstructView/utils/intersection";
import {
    PrimitiveTypeName,
    choiceOptions,
    choiceValue,
    declaredType,
    fieldKind,
    isNil,
    isNumberLiteral,
    isPrimitiveTypeName,
    literalSource,
    literalText,
    normalizeNil,
    parseStringLiteral,
    pickValueMember,
    resolveUnion,
    setChoiceValue,
    shownFields,
    toStringLiteral,
    typeLabel,
    valueMember,
} from "../../../../../../views/BI/HelperPaneNew/Components/RecordFormView/model";

interface RecordConfigFixture {
    recordConfig: TypeField;
}

const fixtures = loadFixtures<RecordConfigFixture>(
    __dirname, "..", "RecordConstructView", "utils", "fixtures", "recordConfigs");

/** Every field slot of a record, recursively, with a path naming it. */
function fieldsOf(record: TypeField, path = "root"): [string, TypeField][] {
    const out: [string, TypeField][] = [];
    for (const field of record.fields ?? []) {
        const here = `${path}.${field.name}`;
        out.push([here, field]);
        if (field.fields) {
            out.push(...fieldsOf(field, here));
        }
        for (const member of field.members ?? []) {
            if (member.fields) {
                out.push(...fieldsOf(member, `${here}<${member.name ?? member.typeName}>`));
            }
        }
    }
    return out;
}

describe("string literals", () => {
    it.each([
        ["", "\"\""],
        ["plain", "\"plain\""],
        ["say \"hi\"", "\"say \\\"hi\\\"\""],
        ["C:\\path", "\"C:\\\\path\""],
        ["two\nlines\ttab", "\"two\\nlines\\ttab\""],
        ["bell\u0007", "\"bell\\u{7}\""],
        ["next line\u0085", "\"next line\\u{85}\""],
        ["delete\u007F", "\"delete\\u{7F}\""],
        ["unicode é ☃", "\"unicode é ☃\""],
    ])("writes %j as %s and reads it back", (text, literal) => {
        expect(toStringLiteral(text)).toBe(literal);
        expect(parseStringLiteral(literal)).toBe(text);
    });

    it.each([
        "string `templ`",
        "\"a\" + \"b\"",
        "someVar",
        "\"unterminated",
        "\"two\" \"literals\"",
        "\"\\u{FFFFFF}\"",
        "\"\\q\"",
    ])("treats %s as not a literal", (source) => {
        expect(parseStringLiteral(source)).toBeUndefined();
    });
});

describe("an optional simple field", () => {
    it("is edited as a literal of its type", () => {
        const timeout: TypeField = {
            typeName: "union", name: "timeout", members: [{ typeName: "decimal", selected: true }, { typeName: "()" }],
        };
        expect(fieldKind(timeout)).toBe("primitive");
        expect(fieldKind({ ...timeout, members: [{ typeName: "string" }, { typeName: "()" }] })).toBe("primitive");
    });
});

describe("number literals", () => {
    it.each<[string, PrimitiveTypeName, boolean]>([
        ["30", "int", true],
        ["-5", "int", true],
        ["3.5", "int", false],
        ["007", "int", false],
        ["9223372036854775807", "int", true],
        ["-9223372036854775808", "int", true],
        ["9223372036854775808", "int", false],
        ["-9223372036854775809", "int", false],
        ["256", "byte", false],
        ["255", "byte", true],
        ["30", "decimal", true],
        ["2.5e3", "float", true],
        [".5", "decimal", true],
        ["0.5", "decimal", true],
        ["007.5", "decimal", false],
        ["00", "float", false],
        ["timeout", "decimal", false],
    ])("%s is a %s literal: %s", (text, typeName, expected) => {
        expect(isNumberLiteral(text, typeName)).toBe(expected);
    });
});

describe("literal round trip", () => {
    it.each<[PrimitiveTypeName, string]>([
        ["string", "https://api.example.com"],
        ["int", "3128"],
        ["decimal", "30.5"],
        ["boolean", "true"],
    ])("a %s literal %s reads back as typed", (typeName, text) => {
        expect(literalText(literalSource(text, typeName), typeName)).toBe(text);
    });

    it("leaves an expression for the expression editor", () => {
        expect(literalText("config.url", "string")).toBeUndefined();
        expect(literalText("getTimeout()", "decimal")).toBeUndefined();
        expect(literalText("isProd", "boolean")).toBeUndefined();
    });

    it("an empty field is empty text, and empty text writes nothing", () => {
        expect(literalText(undefined, "string")).toBe("");
        expect(literalSource("", "string")).toBe("");
    });
});

describe("choices", () => {
    const union: TypeField = {
        typeName: "union",
        name: "compression",
        members: [{ typeName: "AUTO" }, { typeName: "ALWAYS" }, { typeName: "NEVER" }],
    };

    it("a union of constants is a choice of its names", () => {
        expect(fieldKind(union)).toBe("choice");
        expect(choiceOptions(union)).toEqual(["AUTO", "ALWAYS", "NEVER"]);
    });

    it("selecting a name selects one member and drops a literal that would win over it", () => {
        const field: TypeField = { ...union, value: "\"NEVER\"", members: union.members!.map((m) => ({ ...m })) };
        setChoiceValue(field, "ALWAYS");
        expect(field.members!.filter((m) => m.selected).map((m) => m.typeName)).toEqual(["ALWAYS"]);
        expect(field.value).toBe("");
        expect(choiceValue(field)).toBe("ALWAYS");
    });

    it("a union of a record and nil shows the record", () => {
        const record: TypeField = { typeName: "record", name: "Proxy", fields: [] };
        const optional: TypeField = { typeName: "union", name: "proxy", members: [record, { typeName: "()" }] };
        expect(resolveUnion(optional)).toBe(record);
        expect(fieldKind(optional)).toBe("record");
    });
});

describe("declared type", () => {
    const mongo = { orgName: "ballerinax", moduleName: "mongodb", version: "5.2.4" };
    const address: TypeField = { typeName: "record", typeInfo: { ...mongo, name: "ServerAddress" } } as TypeField;

    it("names a built-in as is and needs no import", () => {
        const imports = {};
        expect(declaredType({ typeName: "string" } as TypeField, imports)).toBe("string");
        expect(imports).toEqual({});
    });

    it("qualifies a named type and records its module", () => {
        const imports = {};
        expect(declaredType(address, imports)).toBe("mongodb:ServerAddress");
        expect(imports).toEqual({ mongodb: "ballerinax/mongodb:5.2.4" });
    });

    it("names a type of the project's own module bare, as a module can't import itself", () => {
        const imports = {};
        const shade = { typeName: "union", typeInfo: { orgName: "acme", moduleName: "demo", name: "Shade" } } as TypeField;
        expect(declaredType({ typeName: "array", memberType: shade } as TypeField, imports, "acme/demo")).toBe("Shade[]");
        expect(imports).toEqual({});
    });

    it("edits int and string subtypes, decimals written with d, and constants that may be () or sit in a union", () => {
        expect(fieldKind({ typeName: "int:Signed8" } as TypeField)).toBe("primitive");
        expect(fieldKind({ typeName: "string:Char" } as TypeField)).toBe("primitive");
        expect(literalText("-8", "int:Signed8")).toBe("-8");
        expect(literalText("2.5d", "decimal")).toBe("2.5d");
        const level = { typeName: "union", members: [{ typeName: "LOW" }, { typeName: "HIGH", selected: true }, { typeName: "()" }] };
        expect(fieldKind(level as TypeField)).toBe("choice");
        const shade = { typeName: "union", name: "Shade", typeInfo: { name: "Shade" }, members: [{ typeName: "DARK", selected: true }] };
        expect(fieldKind({ typeName: "union", members: [{ typeName: "record", fields: [] }, { ...shade, selected: true }] } as TypeField))
            .toBe("choice");
    });

    it("declares unions and arrays of declarable types", () => {
        const union = { typeName: "union", members: [address, { typeName: "array", memberType: address }] } as TypeField;
        expect(declaredType(union, {})).toBe("mongodb:ServerAddress|mongodb:ServerAddress[]");
        const list = { typeName: "array", memberType: { typeName: "union", members: [{ typeName: "int" }, { typeName: "()" }] } } as TypeField;
        expect(declaredType(list, {})).toBe("(int|())[]");
    });

    it("checks an expression for a field whose nil the form hides against a type that still takes nil", () => {
        const timeout = normalizeNil({ typeName: "union", defaultable: true, members: [{ typeName: "int" }, { typeName: "()" }] } as TypeField);
        expect(timeout.members!.map((member) => member.typeName)).toEqual(["int"]);
        expect(declaredType(timeout, {})).toBe("int|()");
        expect(declaredType({ ...timeout }, {})).toBe("int|()");
        expect(JSON.stringify(timeout)).not.toContain("nil");
    });

    it("declares nothing for a type it can't name", () => {
        const union = { typeName: "union", members: [address, { typeName: "record" }] } as TypeField;
        expect(declaredType(union, {})).toBeUndefined();
    });
});

describe("over the captured record configs", () => {
    it("has fixtures to run", () => {
        expect(fixtures.length).toBeGreaterThan(0);
    });

    describe.each(fixtures.map(({ name, data }) => [name, data] as [string, RecordConfigFixture]))(
        "%s",
        (_name, fixture) => {
            const fields = fieldsOf(normalizeIntersections(fixture.recordConfig));

            it("every simple-typed field is edited as a literal, an optional one (string?) too", () => {
                const simple = (field: TypeField) => isPrimitiveTypeName(field.typeName)
                    || (field.typeName === "union" && !field.value
                        && isPrimitiveTypeName(resolveUnion(field).typeName));
                const misplaced = fields
                    .filter(([, field]) => simple(field) && fieldKind(field) !== "primitive")
                    .map(([path]) => path);
                expect(misplaced).toEqual([]);
            });

            it("every choice offers at least one name, and only names the type has", () => {
                fields
                    .filter(([, field]) => fieldKind(field) === "choice")
                    .forEach(([path, field]) => {
                        const options = choiceOptions(field);
                        expect({ path, empty: options.length === 0 }).toEqual({ path, empty: false });
                        expect(options).toEqual((field.members ?? []).map((m) => m.typeName));
                    });
            });

            it("a value the form reads as a literal writes back unchanged", () => {
                fields
                    .filter(([, field]) => isPrimitiveTypeName(field.typeName) && typeof field.value === "string")
                    .forEach(([path, field]) => {
                        const typeName = field.typeName as PrimitiveTypeName;
                        const text = literalText(field.value, typeName);
                        if (text !== undefined && text !== "") {
                            expect({ path, source: literalSource(text, typeName) })
                                .toEqual({ path, source: field.value.trim() });
                        }
                    });
            });
        }
    );
});

describe("nil", () => {
    const basic = (): TypeField => ({ typeName: "record", name: "ProbeBasic", fields: [], typeInfo: { name: "ProbeBasic", orgName: "test", moduleName: "probe" } });
    const nil = (selected?: boolean): TypeField => ({ typeName: "()", selected });
    const union = (extra: Partial<TypeField>, members: TypeField[] = [basic(), nil()]): TypeField =>
        ({ typeName: "union", name: "proxy", members, ...extra });
    const picked = (field: TypeField) => field.members!.map((member) => !!member.selected);

    it("offers no None for a field that is nil when left out", () => {
        expect(normalizeNil(union({ defaultable: true })).members!.map((m) => m.typeName)).toEqual(["record"]);
        expect(normalizeNil(union({ optional: true })).members!.map((m) => m.typeName)).toEqual(["record"]);
        const record = normalizeIntersections({ typeName: "record", name: "Config", fields: [union({ optional: true })] });
        expect(record.fields![0].members).toHaveLength(1);
    });

    it("keeps None picked where source holds nil, which a default that is not nil would replace", () => {
        const field = normalizeNil(union({ defaultable: true, selected: true, value: "()" }));
        expect(picked(field)).toEqual([false, true]);
        expect(field.value).toBe("");
    });

    it("reads () from source as None picked, shown in the value's own editor", () => {
        const field = normalizeNil(union({ selected: true, value: "()" }, [{ typeName: "int" }, nil()]));
        expect(field.value).toBe("");
        expect(isNil(resolveUnion(field))).toBe(true);
        expect(fieldKind(field)).toBe("primitive");
        expect(valueMember(field).typeName).toBe("int");
    });

    it("leaves a union that takes no nil as it is", () => {
        const field = union({ defaultable: true }, [basic(), { typeName: "string" }]);
        expect(normalizeNil(field)).toBe(field);
    });

    it("names a union's type without nil", () => {
        expect(typeLabel(union({}))).toBe("ProbeBasic");
    });

    it("picks nil for an emptied value and the value's member for a typed one", () => {
        const field = union({ selected: true }, [{ typeName: "int" }, nil()]);
        pickValueMember(field, true);
        expect(picked(field)).toEqual([false, true]);
        pickValueMember(field, false);
        expect(picked(field)).toEqual([true, false]);
    });

    it("shows nil picked beside a named set of constants as that choice", () => {
        const color: TypeField = { typeName: "union", typeInfo: { name: "ProbeColor", orgName: "test", moduleName: "probe" },
            members: [{ typeName: "RED" }, { typeName: "GREEN" }] };
        const field = union({ selected: true }, [color, nil(true)]);
        expect(fieldKind(field)).toBe("choice");
        expect(valueMember(field)).toBe(color);
    });
});

describe("the order of a record's fields", () => {
    // time:Civil as the language server lists it: its own optional fields before those of the records it includes.
    const civil = (): TypeField => ({
        typeName: "record", name: "Civil", selected: true,
        fields: [
            { typeName: "record", name: "utcOffset", optional: true, selected: true, fields: [{ typeName: "int", name: "hours", selected: true }] },
            { typeName: "string", name: "timeAbbrev", optional: true, selected: true },
            { typeName: "int", name: "year", selected: true },
            { typeName: "int", name: "month", selected: true },
            { typeName: "decimal", name: "second", defaultable: true, selected: true },
        ],
    } as TypeField);

    it("is required first, with sections after the other fields so no field seems to be in one", () => {
        expect(shownFields(civil()).map((field) => field.name)).toEqual(["year", "month", "second", "timeAbbrev", "utcOffset"]);
    });
});
