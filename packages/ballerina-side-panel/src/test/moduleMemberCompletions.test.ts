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

import type { CompletionItem } from "@wso2/ui-toolkit";
import { loadFixture } from "@wso2/test-config/fixtures";
import {
    endsWithModulePrefix,
    filterCompletions,
} from "../components/editors/MultiModeExpressionEditor/ChipExpressionEditor/utils";
import { ChipExpressionEditorDefaultConfiguration } from "../components/editors/MultiModeExpressionEditor/ChipExpressionEditor/ChipExpressionDefaultConfig";
import * as Configurations from "../components/editors/MultiModeExpressionEditor/Configurations";
import { getEditorConfiguration } from "../components/editors/ExpressionField";
import { InputMode } from "../components/editors/MultiModeExpressionEditor/ChipExpressionEditor/types";

const item = (label: string, kind: string): CompletionItem =>
    ({ label, value: label, kind, description: "", sortText: "A" } as unknown as CompletionItem);

// One member of every kind the LS returns for `kafka:` (fixtures/completions/issue-357.json).
const KAFKA_MODULE_MEMBERS = loadFixture<{ items: CompletionItem[] }>(
    __dirname, "fixtures", "completions", "issue-357.json"
).items;

const ACCESS_MEMBERS: CompletionItem[] = [
    item("toString", "function"),
    item("name", "field"),
    item("MAX", "variable"),
    item("cloneWithType", "method"),
    item("age", "field"),
];

const PLAIN_TYPING_ITEMS: CompletionItem[] = [
    item("from", "keyword"),
    item("string", "type-parameter"),
    item("start", "snippet"),
    item("fromJson", "function"),
    item("frequency", "variable"),
    item("first", "field"),
    item("FREE", "enum-member"),
];

describe("filterCompletions in a member context (after `.` or `module:`)", () => {
    it("INVARIANT: every kind the LS returns survives an empty prefix", () => {
        const shown = filterCompletions(KAFKA_MODULE_MEMBERS, "", true);
        expect(shown.map((c) => c.label).sort()).toEqual(KAFKA_MODULE_MEMBERS.map((c) => c.label).sort());
    });

    it("INVARIANT: with a prefix, every kind whose label starts with it is kept", () => {
        for (const member of KAFKA_MODULE_MEMBERS) {
            const prefix = member.label.slice(0, 2).toLowerCase();
            expect(filterCompletions(KAFKA_MODULE_MEMBERS, prefix, true)).toContain(member);
        }
    });

    it("drops labels that do not start with the prefix", () => {
        expect(filterCompletions(KAFKA_MODULE_MEMBERS, "Pro", true).map((c) => c.label))
            .toEqual(["ProducerConfiguration", "Producer"]);
    });

    it("orders fields, then functions/methods, then the rest when there is no prefix", () => {
        expect(filterCompletions(ACCESS_MEMBERS, "", true).map((c) => c.kind))
            .toEqual(["field", "field", "function", "method", "variable"]);
    });

    it("does not reorder the caller's array", () => {
        const input = [...ACCESS_MEMBERS];
        filterCompletions(input, "", true);
        expect(input).toEqual(ACCESS_MEMBERS);
    });
});

describe("filterCompletions while typing a plain word", () => {
    it("INVARIANT: only functions, variables, fields and enum members are offered", () => {
        expect(filterCompletions(PLAIN_TYPING_ITEMS, "f", false).map((c) => c.kind))
            .toEqual(["function", "variable", "field", "enum-member"]);
    });

    it("drops keywords, types and snippets that match the prefix", () => {
        const labels = filterCompletions(PLAIN_TYPING_ITEMS, "st", false).map((c) => c.label);
        expect(labels).toEqual([]);
    });
});

describe("endsWithModulePrefix", () => {
    it.each([
        "kafka:",
        "file:",
        "x + kafka:",
        "foo(kafka:",
        "foo(a, kafka:",
        "[1, kafka:",
        "cond ? kafka:",
        "{a: kafka:",
        "{a: 1, b: foo(x, kafka:",
        "\"a:b\" + kafka:",
        "string `x ${kafka:",
        "`a, ${b}, ` + kafka:",
        // Template text has no escapes: the `\` is a character and the backtick closes it.
        "`a\\` + kafka:",
        // A comment's brackets are not code.
        "// a {\nkafka:",
        "{k:kafka:",
        "{a: 1, k:kafka:",
    ])("treats %p as a module prefix", (text) => {
        expect(endsWithModulePrefix(text)).toBe(true);
    });

    it.each([
        "",
        ":",
        "kafka: ",
        "kafka :",
        "kafka:DEF",
        "x + ",
        "cond ? a :",
        "{name:",
        "{ name:",
        "{a: 1, name:",
        "{a: 1,\n  name:",
        "{a: \"x(\", b:",
        "{a: \"x\\\"(\", b:",
        "{a: `x(`, b:",
        "{a: [1, 2], b:",
        "a.b:",
        "'quoted:",
        "\"Note:",
        "\"a\" + \"Note:",
        "string `Note:",
        "`${a} Note:",
        "x // Note:",
        "x::kafka:",
        "kafka:Foo:",
        // Unspaced, this reads as `c ? mod:name :` as well as `c ? a : kafka:`.
        "c ? a:kafka:",
        "\"{k:kafka:",
    ])("does not treat %p as a module prefix", (text) => {
        expect(endsWithModulePrefix(text)).toBe(false);
    });
});

// The chip editor asks its configuration whether `word:` can be a module prefix, since not every
// call site passes an input mode. Configurations whose text is a template (Text, Template, Prompt,
// SQL), where `Note:` is just text, must say no. So must an expression array item, whose host
// fetches no completions to list.
const configurationClasses = [
    ChipExpressionEditorDefaultConfiguration,
    ...Object.values(Configurations).filter(
        (value): value is new () => ChipExpressionEditorDefaultConfiguration =>
            typeof value === "function" && value.prototype instanceof ChipExpressionEditorDefaultConfiguration
    ),
];

const isTemplateText = (configuration: ChipExpressionEditorDefaultConfiguration) =>
    configuration.getSerializationPrefix().endsWith("`");

describe("supportsModulePrefix", () => {
    it("has configurations to check, template text and code", () => {
        const configurations = configurationClasses.map((Config) => new Config());
        expect(configurations.some(isTemplateText)).toBe(true);
        expect(configurations.some((c) => !isTemplateText(c))).toBe(true);
    });

    it.each(configurationClasses.map((Config) => [Config.name, Config] as const))(
        "INVARIANT: %s supports a module prefix exactly when its text is code with completions to list",
        (_name, Config) => {
            const configuration = new Config();
            const listsCompletions = !(configuration instanceof Configurations.ArrayItemExpressionEditorConfig);
            expect(configuration.supportsModulePrefix()).toBe(!isTemplateText(configuration) && listsCompletions);
        }
    );

    it.each([
        ["inline Text", getEditorConfiguration(InputMode.TEXT)],
        ["Template", getEditorConfiguration(InputMode.TEMPLATE)],
        ["text array item", Configurations.getArrayItemEditorConfiguration(true)],
    ])("INVARIANT: the %s editor treats `Note:` as text", (_name, configuration) => {
        expect(isTemplateText(configuration)).toBe(true);
        expect(configuration.supportsModulePrefix()).toBe(false);
    });

    it("the Expression editor detects `kafka:`", () => {
        expect(getEditorConfiguration(InputMode.EXP).supportsModulePrefix()).toBe(true);
    });

    // Array items fetch no completions (DynamicArrayBuilder's onChange only stores the value), so
    // `kafka:` in an item must keep opening the helper pane rather than wait for a member list.
    it("the expression array item leaves `kafka:` to the helper pane", () => {
        const configuration = Configurations.getArrayItemEditorConfiguration(false);
        expect(isTemplateText(configuration)).toBe(false);
        expect(configuration.supportsModulePrefix()).toBe(false);
    });
});
