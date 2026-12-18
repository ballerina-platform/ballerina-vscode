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

// L1: writing a type the LS sent as a structure back as source. The type is the editor's state, so writing it must
// not change it: a field re-renders many times with the same type and must show the same source each time.
// Also the default name the editor gives a new field or function: it must not be a name a sibling already has, or the
// type is saved with a duplicate field and fails to compile.
// Also the check for a name the user types that a sibling already has (wso2/product-integrator#3139): the editor must
// flag every such name, or Save writes a type that does not compile.

// The core barrel pulls in ESM-only LS transport modules that jest cannot load; the name helpers live in a
// self-contained module, so it is loaded as is.
jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/source-name-utils"),
}));

import type { Member, Type, TypeFunctionModel } from "@wso2/ballerina-core";
import {
    duplicateFunctionMessage,
    duplicateNameErrorProps,
    duplicateNameMessage,
    findDuplicateNames,
    functionKey,
    identifierKey,
    indexAfterDelete,
    nextAvailableName,
    typeToSource,
    withoutIndex
} from "../../TypeEditor/TypeUtil";
import issue356 from "../fixtures/default-member-name/issue-356.json";
import issue3139 from "../fixtures/duplicate-member-name/issue-3139.json";

const typeOf = (node: string, members: Member[] = [], name = ""): Type => ({
    name,
    editable: true,
    metadata: { label: name, description: "" },
    codedata: { node } as Type["codedata"],
    properties: {},
    members,
});

const member = (type: string | Type): Member => ({ kind: "TYPE", refs: [], type });

// The LS sends a union's members last to first.
const CORPUS: [string, Type][] = [
    ["string|int", typeOf("UNION", [member("int"), member("string")])],
    ["string?", typeOf("UNION", [member("()"), member("string")])],
    ["A | B | C", typeOf("UNION", [member("C"), member("B"), member("A")])],
    ["(string|int)[]", typeOf("ARRAY", [member(typeOf("UNION", [member("int"), member("string")]))])],
];

describe("typeToSource", () => {
    // INVARIANT: writing a type leaves it as it was, so writing it again gives the same source.
    it.each(CORPUS)("INVARIANT: %s is written the same way every time", (_name, type) => {
        const before = JSON.stringify(type);
        const first = typeToSource(type);
        expect(JSON.stringify(type)).toBe(before);
        expect(typeToSource(type)).toBe(first);
    });

    it.each([
        [typeOf("UNION", [member("int"), member("string")]), "string | int"],
        [typeOf("UNION", [member("()"), member("string")]), "string?"],
    ])("writes a union in the order it was written", (type, expected) => {
        expect(typeToSource(type)).toBe(expected);
    });
});

type Step = { add?: boolean; delete?: number };
type EditCase = { name: string; start: string[]; steps: Step[] };

const EDIT_CASES: EditCase[] = [...issue356.cases];

// Names as they are before the user adds a field: empty, in order, with gaps, renamed, quoted and unnamed.
const NAME_CORPUS: (string | undefined)[][] = [
    [],
    ["name1"],
    ["name1", "name2"],
    ["name3"],
    ["name3", "name2"],
    ["name1", "name3"],
    ["id", "name2"],
    ["'name2"],
    [undefined, "name2"],
    ["", "name2"],
];

// In Ballerina, 'name2 and name2 are the same identifier.
const plain = (names: (string | undefined)[]) => names.map((name) => (name ?? "").replace(/^'/, ""));

describe("nextAvailableName", () => {
    // INVARIANT: the new name is a default name that no existing name uses.
    it.each(NAME_CORPUS.map((names) => [JSON.stringify(names), names] as const))(
        "INVARIANT: the name for %s is not taken",
        (_label, names) => {
            const name = nextAvailableName(names);
            expect(name).toMatch(/^name\d+$/);
            expect(plain(names)).not.toContain(name);
        }
    );

    // INVARIANT: when nothing is in the way, a new field is numbered after the fields there are, as before.
    it.each([
        [[], "name1"],
        [["name1"], "name2"],
        [["name1", "name2"], "name3"],
        [["id", "age"], "name3"],
    ])("keeps the numbering for %j", (names, expected) => {
        expect(nextAvailableName(names)).toBe(expected);
    });

    // INVARIANT: the new name is numbered after every default name there is, so the numbers never go back down.
    it.each(NAME_CORPUS.map((names) => [JSON.stringify(names), names] as const))(
        "INVARIANT: the name for %s is numbered after the highest default name",
        (_label, names) => {
            const suffix = (name: string) => Number(/^name(\d+)$/.exec(name)?.[1] ?? 0);
            const highest = Math.max(0, ...plain(names).map(suffix));
            expect(suffix(nextAvailableName(names))).toBeGreaterThan(highest);
        }
    );

    // The issue's video: a record left with name3 gets name4, then name5 (not name2, which reads out of order).
    it.each([
        [["name3"], "name4"],
        [["name3", "name4"], "name5"],
        [["'name2"], "name3"],
        // Fewer default names than fields: the count still wins, as before.
        [["id", "age", "name1"], "name4"],
    ])("numbers after the highest default name for %j", (names, expected) => {
        expect(nextAvailableName(names)).toBe(expected);
    });

    // INVARIANT: no edit leaves two fields with the same name.
    it.each(EDIT_CASES.map((c) => [c.name, c] as const))("INVARIANT: %s leaves every name unique", (_name, c) => {
        let names = [...c.start];
        for (const step of c.steps) {
            if (step.add) {
                names = [...names, nextAvailableName(names)];
            } else if (step.delete !== undefined) {
                names = names.filter((_, i) => i !== step.delete);
            }
            expect(new Set(plain(names)).size).toBe(names.length);
        }
    });
});

describe("findDuplicateNames", () => {
    // Ballerina reads a leading ' and a backslash escape as part of the source form only.
    const sameIdentifier = (a: string | undefined, b: string | undefined) => {
        const plainName = (name: string | undefined) => (name ?? "").trim().replace(/^'/, "").replace(/\\/g, "");
        return plainName(a) !== "" && plainName(a) === plainName(b);
    };

    const DUPLICATE_CORPUS: (string | undefined)[][] = [
        [],
        ["name1"],
        ["name1", "name2"],
        ["name1", "name1"],
        ["name1", "'name1"],
        ["issue\\-number", "issue-number"],
        ["id", "Id", "ID"],
        ["", "", undefined],
        ["a", "b", "a", "c", "b", "a"],
        [" name1", "name1 "],
        ["'type", "type", "'type"],
        ...issue3139.cases.map((c) => c.names),
    ];

    // INVARIANT: a position is flagged exactly when another position holds the same identifier.
    it.each(DUPLICATE_CORPUS.map((names) => [JSON.stringify(names), names] as const))(
        "INVARIANT: %s flags exactly the names another name repeats",
        (_label, names) => {
            const expected = names
                .map((name, i) => (names.some((other, j) => j !== i && sameIdentifier(name, other)) ? i : -1))
                .filter((i) => i >= 0);
            expect([...findDuplicateNames(names)].sort((a, b) => a - b)).toEqual(expected);
        }
    );

    // The issue's cases, with the positions each one flags.
    it.each(issue3139.cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
        expect([...findDuplicateNames(c.names)].sort((a, b) => a - b)).toEqual(c.clashes);
    });

    // INVARIANT: a default name never clashes, whatever the user typed before.
    it.each(DUPLICATE_CORPUS.map((names) => [JSON.stringify(names), names] as const))(
        "INVARIANT: the default name added to %s clashes with nothing",
        (_label, names) => {
            const added = [...names, nextAvailableName(names)];
            expect(findDuplicateNames(added).has(added.length - 1)).toBe(false);
        }
    );

    // The row being edited shows the message under it; the other rows of a clash only outline it and show it on hover.
    it.each([
        ["the row being edited", "clash", true, { errorMsg: "clash" }],
        ["another row of the clash", "clash", false, { errorHint: "clash" }],
        ["a row outside any clash", undefined, false, { errorHint: undefined }],
        ["the row being edited, outside any clash", undefined, true, { errorMsg: undefined }],
    ])("%s", (_label, message, isActive, expected) => {
        expect(duplicateNameErrorProps(message, isActive)).toEqual(expected);
    });

    it("names the identifier in its plain form", () => {
        expect(duplicateNameMessage("Field", "'name1", "record")).toBe("Field 'name1' is already used in this record.");
    });
});

describe("functionKey", () => {
    const fn = (kind: TypeFunctionModel["kind"], accessor: string, name?: string): TypeFunctionModel =>
        ({ kind, accessor, name, qualifiers: [], parameters: [], refs: [] });

    // Resource methods clash on accessor and name; other methods on name alone.
    it.each([
        ["get users / get users", true, fn("RESOURCE", "get", "users"), fn("RESOURCE", "get", "users")],
        ["get users / get 'users", true, fn("RESOURCE", "get", "users"), fn("RESOURCE", "get", "'users")],
        ["get users / post users", false, fn("RESOURCE", "get", "users"), fn("RESOURCE", "post", "users")],
        ["remote send / function send", true, fn("REMOTE", "", "send"), fn("FUNCTION", "", "send")],
        ["get send / remote send", false, fn("RESOURCE", "get", "send"), fn("REMOTE", "", "send")],
        ["unnamed / unnamed", false, fn("RESOURCE", "get"), fn("RESOURCE", "get")],
    ])("%s clash: %s", (_label, clash, a, b) => {
        const keyA = functionKey(a);
        expect(keyA !== "" && keyA === functionKey(b)).toBe(clash);
    });

    // The message names the method by its kind, and a resource method with the accessor it clashes on.
    it.each([
        [fn("RESOURCE", "get", "users"), "Resource method 'get users' is already used in this type."],
        [fn("RESOURCE", "get", "'users"), "Resource method 'get users' is already used in this type."],
        [fn("RESOURCE", "", "users"), "Resource method 'users' is already used in this type."],
        [fn("REMOTE", "", "send"), "Remote method 'send' is already used in this type."],
        [fn("FUNCTION", "", "send"), "Method 'send' is already used in this type."],
    ])("names %j as %s", (func, expected) => {
        expect(duplicateFunctionMessage(func, "type")).toBe(expected);
    });
});

describe("indexAfterDelete", () => {
    // INVARIANT: after a delete, the pointer names the same row it named before, or none if that row was deleted.
    it.each([undefined, 0, 1, 2, 3].flatMap((active) => [0, 1, 2, 3].map((deleted) => [active, deleted] as const)))(
        "INVARIANT: row %s still points at its row after row %i is deleted",
        (active, deleted) => {
            const rows = ["r0", "r1", "r2", "r3"];
            const after = indexAfterDelete(active, deleted);
            const expected = active === undefined || active === deleted ? undefined : rows[active];
            expect(after === undefined ? undefined : withoutIndex(rows, deleted)[after]).toBe(expected);
        }
    );
});

describe("withoutIndex", () => {
    // INVARIANT: every entry after the removed one moves up by one and keeps its value, also past rows never reported.
    it.each([0, 1, 2, 3])("INVARIANT: removing %i keeps the other rows' entries in order", (index) => {
        const entries: boolean[] = [];
        entries[1] = true;
        entries[3] = false;
        const expected = [0, 1, 2, 3].filter((i) => i !== index).map((i) => entries[i]);
        const result = withoutIndex(entries, index);
        expect(result).toHaveLength(3);
        expect([0, 1, 2].map((i) => result[i])).toEqual(expected);
    });
});
