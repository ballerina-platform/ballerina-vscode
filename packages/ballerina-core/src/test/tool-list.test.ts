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

import { parseToolListSource, toolListForEdit, toolListEditError } from "../utils/tool-list";

describe("reading an agent's tools list", () => {
    it("splits a list on its own commas only", () => {
        expect(parseToolListSource("[a, b ,c]")?.entries).toEqual(["a", "b", "c"]);
        expect(parseToolListSource("[]")?.entries).toEqual([]);
        expect(parseToolListSource("[a, check getTool(a, b), c]")?.entries)
            .toEqual(["a", "check getTool(a, b)", "c"]);
        expect(parseToolListSource('[check new ai:McpToolKit("http://x", permittedTools = ["p", "q"], info = {name: "n, m", version: ""})]')?.entries)
            .toEqual(['check new ai:McpToolKit("http://x", permittedTools = ["p", "q"], info = {name: "n, m", version: ""})']);
        expect(parseToolListSource('[a, "x, \\"y\\"", `t, ${u}`]')?.entries).toEqual(["a", '"x, \\"y\\""', "`t, ${u}`"]);
        expect(parseToolListSource("[a, b,]")?.entries).toEqual(["a", "b"]);
    });

    it("reads the list across lines", () => {
        expect(parseToolListSource("[\n    a,\n    b\n]")?.entries).toEqual(["a", "b"]);
    });

    it("keeps comments out of the entries and reports them", () => {
        const list = parseToolListSource("[\n    a, // first\n    b // note\n]");
        expect(list?.entries).toEqual(["a", "b"]);
        expect(list?.hasComments).toBe(true);
        expect(parseToolListSource("[a, b]")?.hasComments).toBe(false);
        // `//` inside a string is not a comment
        expect(parseToolListSource('["http://x"]')).toEqual({ entries: ['"http://x"'], hasComments: false });
    });

    it("gives nothing for what is not a list literal", () => {
        expect(parseToolListSource("myTools")).toBeUndefined();
        expect(parseToolListSource("")).toBeUndefined();
        expect(parseToolListSource("[a].filter(f)")).toBeUndefined();
        expect(parseToolListSource("[a] + [b]")).toBeUndefined();
        expect(parseToolListSource("[a, b")).toBeUndefined();
        expect(parseToolListSource('[a, "b]')).toBeUndefined();
        expect(parseToolListSource("[a)]")).toBeUndefined();
    });
});

describe("the entries an edit of the tools list starts from", () => {
    it("starts empty from nothing", () => {
        expect(toolListForEdit(undefined)).toEqual([]);
        expect(toolListForEdit("")).toEqual([]);
        expect(toolListForEdit("()")).toEqual([]);
        expect(toolListForEdit("[]")).toEqual([]);
    });

    it("reads a list literal", () => {
        expect(toolListForEdit("[a, check getTool(a, b)]")).toEqual(["a", "check getTool(a, b)"]);
    });

    it("refuses a list held in a variable, which would be replaced", () => {
        expect(() => toolListForEdit("myTools")).toThrow("not written as a list");
    });

    it("refuses a list with comments, which would be commented out", () => {
        expect(() => toolListForEdit("[a, // first\n b // note\n]")).toThrow("has comments");
    });
});

describe("toolListEditError", () => {
    it("is empty for a list the tool forms can edit", () => {
        expect(toolListEditError([{ value: "greet" }])).toBeUndefined();
        expect(toolListEditError("[greet]")).toBeUndefined();
        expect(toolListEditError(undefined)).toBeUndefined();
    });

    it("gives the refusal for a list held in a variable", () => {
        expect(toolListEditError("myTools")).toContain("not written as a list");
    });
});
