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

// L1: how a type label holding inline records is shortened for a node row, and laid out for its tooltip. The short
// label keeps everything written around each inline record; the tooltip shows the whole type, a field per line.

import { abbreviateInlineRecords, formatInlineRecords, hasInlineRecord } from "../../utils/utils";

// Signatures as the language server writes them.
const NESTED = "record {|string 'type; record {|string MessageGuid; record {|int Type; string Id;|}[] Assets;|} data;|}[]";

describe("hasInlineRecord", () => {
    it.each([
        ["a list of inline records", NESTED],
        ["a nilable inline record", "record {|int a;|}?"],
        ["a union of inline records", "record {|int code;|}|record {|string message;|}"],
        ["a map of inline records", "map<record {|int a;|}>"],
        ["the fallback label of an older LS", "record {int id, string[] tags?}"],
        ["a readonly inline record", "readonly & record {|int a;|}"],
    ])("finds one in %s", (_case, label) => {
        expect(hasInlineRecord(label)).toBe(true);
    });

    it.each([
        ["a named record", "Address"],
        ["a list of named records", "Address[]"],
        ["a qualified name", "http:Request"],
        ["a name ending in record", "myrecord"],
        ["a quoted identifier", "'record"],
        ["a string singleton holding the keyword", "\"record {\""],
        ["an empty label", ""],
    ])("finds none in %s", (_case, label) => {
        expect(hasInlineRecord(label)).toBe(false);
    });
});

describe("abbreviateInlineRecords", () => {
    it.each([
        ["a list of nested inline records", NESTED, "record {…}[]"],
        ["a nilable inline record", "record {|int a;|}?", "record {…}?"],
        ["a union of inline records", "record {|int code;|}|record {|string message;|}", "record {…}|record {…}"],
        ["a map of inline records", "map<record {|int a;|}>", "map<record {…}>"],
        ["a readonly inline record", "readonly & record {|int a;|}", "readonly & record {…}"],
        ["the fallback label of an older LS", "record {int id, string[] tags?}", "record {…}"],
        ["an inline record holding a string singleton with a brace", "record {|\"}\" kind;|}[]", "record {…}[]"],
        ["a named record", "Address[]", "Address[]"],
    ])("shortens %s", (_case, label, expected) => {
        expect(abbreviateInlineRecords(label)).toBe(expected);
    });
});

describe("formatInlineRecords", () => {
    it("puts each field of each inline record on its own line, indented by nesting", () => {
        expect(formatInlineRecords(NESTED)).toBe([
            "record {|",
            "    string 'type;",
            "    record {|",
            "        string MessageGuid;",
            "        record {|",
            "            int Type;",
            "            string Id;",
            "        |}[] Assets;",
            "    |} data;",
            "|}[]",
        ].join("\n"));
    });

    it("leaves separators inside other brackets on their line", () => {
        expect(formatInlineRecords("record {|map<int> counts; [string, int] pair; anydata...;|}")).toBe([
            "record {|",
            "    map<int> counts;",
            "    [string, int] pair;",
            "    anydata...;",
            "|}",
        ].join("\n"));
    });

    it("lays out each member of a union of inline records", () => {
        expect(formatInlineRecords("record {|int code;|}|record {|string message;|}")).toBe([
            "record {|",
            "    int code;",
            "|}|record {|",
            "    string message;",
            "|}",
        ].join("\n"));
    });

    it("lays out the comma separated fallback label of an older LS", () => {
        expect(formatInlineRecords("record {int id, string[] tags?}")).toBe([
            "record {",
            "    int id,",
            "    string[] tags?",
            "}",
        ].join("\n"));
    });

    it("leaves a label without an inline record as it is", () => {
        expect(formatInlineRecords("map<[string, int]>")).toBe("map<[string, int]>");
    });
});
