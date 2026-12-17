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

import { CompletionContext } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { CompletionItem } from "@wso2/ui-toolkit";
import { loadFixtures } from "@wso2/test-config/fixtures";
import {
    buildCompletionSource,
    CompletionSourceOptions,
    createCompletionsGate,
} from "../components/editors/MultiModeExpressionEditor/ChipExpressionEditor/CodeUtils";
import { endsWithModulePrefix } from "../components/editors/MultiModeExpressionEditor/ChipExpressionEditor/utils";

const crossModuleItem = {
    label: "utcFromString",
    value: "utcFromString(${1:timestamp})",
    kind: "function",
    description: "ballerina/time",
    additionalTextEdits: [{ newText: "import ballerina/time;\n", range: {} }],
} as unknown as CompletionItem;

const localItem = {
    label: "utcNow",
    value: "utcNow()",
    kind: "function",
    description: "local",
} as unknown as CompletionItem;

// The context CodeMirror hands a completion source with the cursor at the end of `doc`:
// explicit for Ctrl+Space, implicit while typing.
const contextFor = (doc: string, explicit = true) =>
    new CompletionContext(EditorState.create({ doc }), doc.length, explicit);

const optionsFor = async (
    items: CompletionItem[],
    onAccept?: (docValue: string, item: CompletionItem) => void
) => {
    const source = buildCompletionSource(async () => items, onAccept, { isModulePrefix: endsWithModulePrefix });
    const result = await source(contextFor("utc"));
    return result?.options ?? [];
};

describe("buildCompletionSource", () => {
    it("inserts the snippet-stripped text and places the cursor after it", async () => {
        const [option] = await optionsFor([crossModuleItem]);
        expect(typeof option.apply).toBe("function");

        const view = new EditorView({ state: EditorState.create({ doc: "utc" }), parent: document.body });
        (option.apply as any)(view, option, 0, 3);

        expect(view.state.doc.toString()).toBe("utcFromString(timestamp)");
        expect(view.state.selection.main.head).toBe("utcFromString(timestamp)".length);
        view.destroy();
    });

    it("INVARIANT: the accepted item reaches onAccept with additionalTextEdits intact", async () => {
        const onAccept = jest.fn();
        const [option] = await optionsFor([crossModuleItem], onAccept);

        const view = new EditorView({ state: EditorState.create({ doc: "utc" }), parent: document.body });
        (option.apply as any)(view, option, 0, 3);

        expect(onAccept).toHaveBeenCalledTimes(1);
        const [docValue, item] = onAccept.mock.calls[0];
        expect(docValue).toBe("utcFromString(timestamp)");
        expect(item).toBe(crossModuleItem);
        expect(item.additionalTextEdits[0].newText).toBe("import ballerina/time;\n");
        view.destroy();
    });

    it("still reports items carrying no import - the caller decides what to skip", async () => {
        const onAccept = jest.fn();
        const [option] = await optionsFor([localItem], onAccept);

        const view = new EditorView({ state: EditorState.create({ doc: "utc" }), parent: document.body });
        (option.apply as any)(view, option, 0, 3);

        expect(view.state.doc.toString()).toBe("utcNow()");
        expect(onAccept).toHaveBeenCalledWith("utcNow()", localItem);
        view.destroy();
    });

    it("omitting onAccept does not throw", async () => {
        const [option] = await optionsFor([crossModuleItem]);
        const view = new EditorView({ state: EditorState.create({ doc: "utc" }), parent: document.body });
        expect(() => (option.apply as any)(view, option, 0, 3)).not.toThrow();
        view.destroy();
    });
});

const item = (label: string, kind: string): CompletionItem =>
    ({ label, value: label, kind, description: "", sortText: "A" } as unknown as CompletionItem);

type ModuleMembersFixture = { issue: string; text: string; items: CompletionItem[] };

// Hand-curated samples of what the LS returns right after a module prefix, in the shape the hosts
// pass to the editor; each must reach the popup unfiltered.
const moduleMemberFixtures = loadFixtures<ModuleMembersFixture>(__dirname, "fixtures", "completions");
const KAFKA_MODULE_MEMBERS = moduleMemberFixtures.find((f) => f.name === "issue-357")!.data.items;

// What a plain word can also return: keywords, types and snippets next to the values.
const PLAIN_TYPING_ITEMS: CompletionItem[] = [
    item("from", "keyword"),
    item("string", "type-parameter"),
    item("fromJson", "function"),
    item("frequency", "variable"),
];

const ACCESS_MEMBERS: CompletionItem[] = [
    item("toString", "function"),
    item("name", "field"),
    item("MAX", "variable"),
];

const labelsShownWhileTyping = async (
    doc: string,
    items: CompletionItem[],
    options: Partial<CompletionSourceOptions> = {}
) => {
    const result = await buildCompletionSource(
        async () => items, undefined, { isModulePrefix: endsWithModulePrefix, ...options }
    )(contextFor(doc, false));
    return result?.options.map((option) => option.label) ?? null;
};

describe("buildCompletionSource while typing", () => {
    it("has module-member fixtures to run", () => {
        expect(moduleMemberFixtures.length).toBeGreaterThan(0);
    });

    it.each(moduleMemberFixtures.map((f) => [f.name, f.data] as [string, ModuleMembersFixture]))(
        "INVARIANT: %s -> right after the module prefix every returned member is offered",
        async (_name, fx) => {
            expect(await labelsShownWhileTyping(fx.text, fx.items)).toEqual(fx.items.map((c) => c.label));
        }
    );

    it("narrows module members by the typed prefix, across kinds", async () => {
        expect(await labelsShownWhileTyping("kafka:Pro", KAFKA_MODULE_MEMBERS))
            .toEqual(["ProducerConfiguration", "Producer"]);
    });

    it("offers every kind after `.` too", async () => {
        expect(await labelsShownWhileTyping("person.", ACCESS_MEMBERS)).toEqual(["name", "toString", "MAX"]);
    });

    it("keeps offering only values and functions for a plain typed word", async () => {
        expect(await labelsShownWhileTyping("fr", PLAIN_TYPING_ITEMS)).toEqual(["fromJson", "frequency"]);
    });

    it("stays closed after `word:` when the caller says it is not a module prefix", async () => {
        expect(await labelsShownWhileTyping("Note:", KAFKA_MODULE_MEMBERS, { isModulePrefix: () => false })).toBeNull();
    });

    it.each(["x + ", "x +", "{name:", "cond ? a : "])(
        "stays closed after an operator or separator: %p",
        async (doc) => {
            expect(await labelsShownWhileTyping(doc, KAFKA_MODULE_MEMBERS)).toBeNull();
        }
    );

    describe("onNoModuleMembers", () => {
        it("fires when `module:` has no member to offer (e.g. an unimported module)", async () => {
            const onNoModuleMembers = jest.fn();
            expect(await labelsShownWhileTyping("crypto:", [], { onNoModuleMembers })).toBeNull();
            expect(onNoModuleMembers).toHaveBeenCalledTimes(1);
        });

        it.each([
            ["the module has members", "kafka:", KAFKA_MODULE_MEMBERS],
            ["a member name is being typed", "kafka:Zzz", KAFKA_MODULE_MEMBERS],
            ["the list is empty after `.`", "person.", []],
            ["the list is empty for a plain word", "fr", []],
        ])("does not fire when %s", async (_case, doc, items) => {
            const onNoModuleMembers = jest.fn();
            await labelsShownWhileTyping(doc, items, { onNoModuleMembers });
            expect(onNoModuleMembers).not.toHaveBeenCalled();
        });
    });
});

describe("createCompletionsGate", () => {
    const PENDING = "pending";
    // Settles with PENDING when `promise` has not settled within a few frames.
    const settledOrPending = <T>(promise: Promise<T>) =>
        Promise.race([promise, new Promise<typeof PENDING>((resolve) => setTimeout(() => resolve(PENDING), 50))]);
    const rejected = () => Promise.reject(new Error("completion request failed"));

    it("waits for the latest edit's answer, then hands it over", async () => {
        const gate = createCompletionsGate([]);
        void gate.track(new Promise(() => undefined));
        const waiting = gate.wait();
        expect(await settledOrPending(waiting)).toBe(PENDING);

        gate.publish(KAFKA_MODULE_MEMBERS);
        expect(await waiting).toBe(KAFKA_MODULE_MEMBERS);
    });

    it("INVARIANT: a failed request for the latest edit releases the wait with no completions", async () => {
        const gate = createCompletionsGate(ACCESS_MEMBERS);
        const tracked = gate.track(rejected());
        const waiting = gate.wait();

        await expect(tracked).rejects.toThrow("completion request failed");
        expect(await waiting).toEqual([]);
    });

    it("keeps waiting when an older edit's request fails after a newer edit", async () => {
        const gate = createCompletionsGate([]);
        const older = gate.track(rejected());
        void gate.track(new Promise(() => undefined));

        await expect(older).rejects.toThrow();
        const waiting = gate.wait();
        expect(await settledOrPending(waiting)).toBe(PENDING);
        gate.publish(KAFKA_MODULE_MEMBERS);
        expect(await waiting).toBe(KAFKA_MODULE_MEMBERS);
    });

    it("does not drop an answer that arrived before the request settled as failed", async () => {
        const gate = createCompletionsGate([]);
        let fail!: (error: Error) => void;
        const tracked = gate.track(new Promise((_resolve, reject) => { fail = reject; }));
        gate.publish(KAFKA_MODULE_MEMBERS);
        fail(new Error("late failure"));

        await expect(tracked).rejects.toThrow("late failure");
        expect(await gate.wait()).toBe(KAFKA_MODULE_MEMBERS);
    });

    it("lets `module:` fall back to the helper pane when the request fails", async () => {
        const gate = createCompletionsGate(KAFKA_MODULE_MEMBERS);
        const onNoModuleMembers = jest.fn();
        const tracked = gate.track(rejected());
        tracked.catch(() => undefined);

        const source = buildCompletionSource(gate.wait, undefined, {
            isModulePrefix: endsWithModulePrefix,
            onNoModuleMembers,
        });
        expect(await source(contextFor("crypto:", false))).toBeNull();
        expect(onNoModuleMembers).toHaveBeenCalledTimes(1);
    });
});
