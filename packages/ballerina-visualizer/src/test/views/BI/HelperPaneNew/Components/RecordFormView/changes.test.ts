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

// L1: what a Copilot value changed in a record, field by field, and putting one field back.

import type { TypeField } from "@wso2/ballerina-core";

jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    keywords: [] as string[],
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/optionality-utils"),
}));
jest.mock("@wso2/ballerina-side-panel", () => ({
    __esModule: true,
    ...jest.requireActual("../../../../../../../../ballerina-side-panel/src/utils/formatMethodName.ts"),
}));
jest.mock("@wso2/ui-toolkit", () => ({ __esModule: true }));

import { RECORD_TYPE, recordChanges, restoreFields, typeTitle } from "../../../../../../views/BI/HelperPaneNew/Components/RecordFormView/changes";
import { declaredType, normalizeNil } from "../../../../../../views/BI/HelperPaneNew/Components/RecordFormView/model";

const text = (name: string, value?: string, selected = value !== undefined): TypeField =>
    ({ name, typeName: "string", value: value === undefined ? "" : JSON.stringify(value), selected, optional: true } as TypeField);

const record = (name: string, fields: TypeField[], selected = true): TypeField =>
    ({ name, typeName: "record", fields, selected } as TypeField);

const union = (name: string, members: TypeField[], selected = true): TypeField =>
    ({ name, typeName: "union", members, selected } as TypeField);

describe("recordChanges", () => {
    it("is one change when the record becomes another type, naming the fields that went", () => {
        const before = record("OAuth2PasswordGrantConfig", [text("tokenUrl", ""), text("username", ""), text("clientId")]);
        const after = record("BearerTokenConfig", [text("token", "")]);
        expect(recordChanges(before, after)).toEqual([
            { path: RECORD_TYPE, label: "Type", before: "OAuth2PasswordGrantConfig", after: "BearerTokenConfig", removed: ["Token URL", "Username"], restores: [] },
        ]);
    });

    it("names a type in words, a built-in type as written, and nil None", () => {
        expect(typeTitle({ typeName: "record", name: "ConnectionParams", typeInfo: { name: "ConnectionParams" } as any })).toBe("Connection Params");
        expect(typeTitle({ typeName: "string" })).toBe("string");
        expect(typeTitle({ typeName: "()" })).toBe("None");
    });

    it("names nil None in a change", () => {
        const level = (picked: string) => union("level", ["LOW", "()"].map((name) => ({ typeName: name, selected: name === picked }) as TypeField));
        expect(recordChanges(record("Config", [level("LOW")]), record("Config", [level("()")]))).toEqual([
            { path: "level", label: "Level", before: "LOW", after: "None", removed: [], restores: [["level"]] },
        ]);
    });

    it("gives an edited value as the form shows it, before and after", () => {
        const before = record("Config", [text("username", "admin")]);
        const after = record("Config", [text("username", "svc")]);
        expect(recordChanges(before, after)).toEqual([
            { path: "username", label: "Username", before: "admin", after: "svc", removed: [], restores: [["username"]] },
        ]);
    });

    it("gives a field the value now shows in the form as new, with nothing before", () => {
        const before = record("Config", [text("tokenUrl"), text("scope", "")]);
        const after = record("Config", [text("tokenUrl", "https://auth"), text("scope", "read")]);
        expect(recordChanges(before, after).map(({ path, before: was, after: now }) => ({ path, was, now }))).toEqual([
            { path: "tokenUrl", was: "", now: "https://auth" },
            { path: "scope", was: "", now: "read" },
        ]);
    });

    it("puts the fields a value left out on the record as a whole", () => {
        const before = record("Config", [text("clientId", "a"), text("clientSecret", "b"), text("username", "u")]);
        const after = record("Config", [text("clientId"), text("clientSecret"), text("username", "u")]);
        expect(recordChanges(before, after)).toEqual([
            { path: "", label: "", before: "Client ID, Client Secret", after: "", removed: ["Client ID", "Client Secret"], restores: [["clientId"], ["clientSecret"]] },
        ]);
    });

    it("finds a change inside a nested record by its path", () => {
        const before = record("Config", [record("auth", [text("username", "admin")])]);
        const after = record("Config", [record("auth", [text("username", "svc")])]);
        expect(recordChanges(before, after).map((change) => change.path)).toEqual(["auth.username"]);
    });

    it("puts a field left out of a nested record on that record's section", () => {
        const before = record("Config", [record("auth", [text("username", "admin"), text("database", "db")])]);
        const after = record("Config", [record("auth", [text("username", "admin"), text("database")])]);
        expect(recordChanges(before, after)).toEqual([
            { path: "auth", label: "Auth", before: "Database", after: "", removed: ["Database"], restores: [["auth", "database"]] },
        ]);
    });

    it("is one change when a nested union takes another type, with the fields that went", () => {
        const member = (name: string, fields: TypeField[]) => (selected: boolean) => ({ ...record(name, fields, selected), typeInfo: { name } } as TypeField);
        const basic = member("BasicAuthCredential", [text("username", "u"), text("password", "p")]);
        const x509 = member("X509Credential", [text("username", "u")]);
        const before = record("Config", [union("auth", [basic(true), x509(false)])]);
        const after = record("Config", [union("auth", [basic(false), x509(true)])]);
        expect(recordChanges(before, after)).toEqual([
            { path: "auth", label: "Auth", before: "Basic Auth Credential", after: "X509 Credential", removed: ["Username", "Password"], restores: [["auth"]] },
        ]);
    });

    it("finds nothing in a value read from source that spans lines, which keeps the line break after it", () => {
        const before = record("Config", [record("auth", [{ ...text("token"), value: '"token"\n', selected: true } as TypeField])]);
        const after = record("Config", [record("auth", [text("token", "token")])]);
        expect(recordChanges(before, after)).toEqual([]);
    });

    it("finds nothing when the value is the same", () => {
        const value = () => record("Config", [text("username", "admin"), record("auth", [text("token", "t")])]);
        expect(recordChanges(value(), value())).toEqual([]);
    });

    it("gives each field an added section fills as its own change", () => {
        const before = record("Config", [record("retryConfig", [text("count"), text("interval"), text("backOffFactor")], false)]);
        const after = record("Config", [record("retryConfig", [text("count", "3"), text("interval", "2"), text("backOffFactor")])]);
        expect(recordChanges(before, after).map(({ path, before: was, after: now }) => ({ path, was, now }))).toEqual([
            { path: "retryConfig.count", was: "", now: "3" },
            { path: "retryConfig.interval", was: "", now: "2" },
        ]);
    });

    it("is one change when an added section fills no field", () => {
        const before = record("Config", [record("retryConfig", [text("count")], false)]);
        const after = record("Config", [record("retryConfig", [text("count")])]);
        expect(recordChanges(before, after).map((change) => change.path)).toEqual(["retryConfig"]);
    });

    it("is one change when an added union section takes a type the form did not show", () => {
        const member = (name: string, fields: TypeField[]) => (selected: boolean) => ({ ...record(name, fields, selected), typeInfo: { name } } as TypeField);
        const before = record("Config", [union("auth", [member("CredentialsConfig", [text("username")])(true), member("BearerTokenConfig", [text("token")])(false)], false)]);
        const after = record("Config", [union("auth", [member("CredentialsConfig", [text("username")])(false), member("BearerTokenConfig", [text("token", "t")])(true)])]);
        expect(recordChanges(before, after).map((change) => change.path)).toEqual(["auth"]);
    });

    it("gives every field a new record shows as new when there was no value before", () => {
        const after = record("Config", [text("username", "admin"), text("clientId")]);
        expect(recordChanges(undefined, after).map((change) => change.path)).toEqual(["username"]);
    });
});

describe("restoreFields", () => {
    it("puts a nested field back as it was, leaving the others as they are", () => {
        const before = record("Config", [record("auth", [text("username", "admin"), text("password", "old")])]);
        const now = record("Config", [record("auth", [text("username", "svc"), text("password", "new")])]);
        restoreFields(now, before, [["auth", "username"]]);
        expect(now.fields[0].fields.map((field) => field.value)).toEqual(['"admin"', '"new"']);
    });

    it("puts back a field whose name holds a dot, not the field its dotted path also spells", () => {
        const before = record("Config", [text("'a\\.b", "old"), record("a", [text("b", "inner")])]);
        const now = record("Config", [text("'a\\.b", "new"), record("a", [text("b", "changed")])]);
        const [change] = recordChanges(before, now).filter((each) => each.label !== "B");
        restoreFields(now, before, change.restores);
        expect(now.fields.map((field) => field.value ?? field.fields?.[0].value)).toEqual(['"old"', '"changed"']);
    });

    it("puts back a copy, so a later edit leaves the earlier record alone", () => {
        const before = record("Config", [text("username", "admin")]);
        const now = record("Config", [text("username", "svc")]);
        restoreFields(now, before, [["username"]]);
        now.fields[0].value = '"edited"';
        expect(before.fields[0].value).toBe('"admin"');
    });

    it("takes out an added section once its last filled field is put back", () => {
        const before = record("Config", [record("retryConfig", [text("count"), text("interval")], false)]);
        const now = record("Config", [record("retryConfig", [text("count", "3"), text("interval", "2")])]);
        restoreFields(now, before, [["retryConfig", "count"]]);
        expect(now.fields[0].selected).toBe(true);
        restoreFields(now, before, [["retryConfig", "interval"]]);
        expect(now.fields[0].selected).toBe(false);
    });

    it("keeps a section the earlier record held when its field is put back", () => {
        const before = record("Config", [record("auth", [text("username"), text("token", "t")])]);
        const now = record("Config", [record("auth", [text("username", "u"), text("token", "t")])]);
        restoreFields(now, before, [["auth", "username"]]);
        expect(now.fields[0].selected).toBe(true);
    });

    it("puts back an optional nilable field still checked as nilable", () => {
        const count = (value: string) => normalizeNil({
            ...union("count", [{ typeName: "int", selected: true } as TypeField, { typeName: "()" } as TypeField]), optional: true, value,
        });
        const now = record("Config", [count("5")]);
        restoreFields(now, record("Config", [count("")]), [["count"]]);
        expect(declaredType(now.fields[0], {})).toBe("int|()");
    });

    it("leaves alone a path either record lacks", () => {
        const before = record("Config", [text("username", "admin")]);
        const now = record("Config", [text("token", "t")]);
        restoreFields(now, before, [["username"], ["missing", "field"]]);
        expect(now.fields.map((field) => field.name)).toEqual(["token"]);
    });
});
