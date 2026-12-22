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

// L2: the record editor's form view. It shows each field checked in the tree, one per row, and writes
// what is typed into the record model as source — the model the modal turns into the record's value.
// The expression editor is injected by the modal, so here it is a stand-in that records what it was given.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

import type { TypeField } from "@wso2/ballerina-core";
import { loadFixtures } from "@wso2/test-config/fixtures";

jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    keywords: [] as string[],
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/optionality-utils"),
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/ai-utils"),
}));

// Stubbed so the assertions read plain inputs and selects, not toolkit web components.
jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    Codicon: (): null => null,
    ThemeColors: new Proxy({}, { get: () => "#000" }),
    TextField: ({ id, value, onTextChange, errorMsg, placeholder, "aria-label": ariaLabel }: any) => (
        <>
            <input id={id} data-testid={id} aria-label={ariaLabel} value={value} placeholder={placeholder}
                onChange={(e) => onTextChange(e.target.value)} />
            {errorMsg && <span role="alert">{errorMsg}</span>}
        </>
    ),
    Dropdown: ({ id, value, items, onValueChange }: any) => (
        <select id={id} data-testid={id} value={value} onChange={(e) => onValueChange(e.target.value)}>
            {items.map((item: any) => <option key={item.value} value={item.value}>{item.content}</option>)}
        </select>
    ),
}));

jest.mock("@wso2/ballerina-side-panel", () => ({
    __esModule: true,
    ...jest.requireActual("../../../../../../../../ballerina-side-panel/src/utils/formatMethodName.ts"),
    // The real config pulls in CodeMirror's ES modules; text mode needs only whether a value is a literal or a template.
    StringTemplateEditorConfig: class {
        getIsValueCompatible(value: string) {
            return !value || /^("(?:[^"\\]|\\.)*"|string `[^`]*`)$/.test(value.trim());
        }
    },
    TypeChip: ({ label }: any) => <span data-testid="type-chip">{label}</span>,
    // The model provider picker lists the project's connections; here it is the value and a way to pick another.
    NodeReferenceSelectEditor: ({ value, field, onChange }: any) => (
        <select data-testid={`model-select-${field.key}`} value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="">-</option><option value="supportModel">supportModel</option><option value="otherModel">otherModel</option>
        </select>
    ),
    ModeToggle: ({ primaryLabel, secondaryLabel, secondary, onChange, testId }: any) => (
        <span data-testid={testId} data-secondary={String(secondary)}>
            <button type="button" data-testid={`${testId}-primary`} onClick={() => onChange(false)}>{primaryLabel}</button>
            <button type="button" data-testid={`${testId}-secondary`} onClick={() => onChange(true)}>{secondaryLabel}</button>
        </span>
    ),
}));

import { RecordFormView, ExpressionEditorArgs, ShownFields } from "../../../../../../views/BI/HelperPaneNew/Components/RecordFormView";
import { revealField } from "../../../../../../views/BI/HelperPaneNew/Components/RecordFormView/model";
import { PromptFieldEditorContext } from "../../../../../../views/BI/HelperPaneNew/Components/RecordConstructView/PromptFieldEditorContext";
import { normalizeIntersections } from "../../../../../../views/BI/HelperPaneNew/Components/RecordConstructView/utils/intersection";

declare global {
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

interface RecordConfigFixture {
    recordConfig: TypeField;
}

const fixtures = loadFixtures<RecordConfigFixture>(
    __dirname, "..", "RecordConstructView", "utils", "fixtures", "recordConfigs");

/** A connection config: a required bearer token, an optional URL and timeout, a choice, a boolean, a list. */
function connectionConfig(): TypeField {
    return {
        typeName: "record",
        name: "ConnectionConfig",
        selected: true,
        fields: [
            {
                typeName: "record", name: "auth", selected: true, typeInfo: { orgName: "ballerina", moduleName: "http", name: "BearerTokenConfig" },
                fields: [{ typeName: "string", name: "token", selected: true, value: "\"abc\"" }],
            },
            { typeName: "string", name: "baseUrl", selected: true, optional: true, documentation: "Base URL." },
            { typeName: "decimal", name: "timeout", selected: true, defaultable: true, value: "30" },
            { typeName: "string", name: "forwarded", selected: false, defaultable: true },
            {
                typeName: "union", name: "httpVersion", selected: true, defaultable: true,
                members: [{ typeName: "HTTP_1_1" }, { typeName: "HTTP_2_0", selected: true }],
            },
            { typeName: "boolean", name: "validation", selected: true, defaultable: true, value: "true" },
            {
                typeName: "array", name: "tags", selected: true, defaultable: true,
                memberType: { typeName: "string" }, elements: [],
            },
        ],
    };
}

describe("RecordFormView", () => {
    let container: HTMLDivElement;
    let root: Root;
    let onValueChange: jest.Mock;
    let onStructureChange: jest.Mock;
    let expressionEditors: ExpressionEditorArgs[];
    let openPromptEditor: jest.Mock | undefined;

    beforeEach(() => {
        openPromptEditor = undefined;
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        onValueChange = jest.fn();
        onStructureChange = jest.fn();
        expressionEditors = [];
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const render = (record: TypeField) => {
        act(() => {
            root.render(
                <PromptFieldEditorContext.Provider value={openPromptEditor && { openPromptEditor }}>
                    <RecordFormView
                        record={record}
                        onValueChange={onValueChange}
                        onStructureChange={onStructureChange}
                        renderExpressionEditor={(args) => {
                            expressionEditors.push(args);
                            return <textarea data-testid={`expression-${args.id}`} defaultValue={args.value} />;
                        }}
                    />
                </PromptFieldEditorContext.Provider>
            );
        });
    };

    const byTestId = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

    /** Types into a React-controlled input or select the way a user does. */
    const typeInto = (element: HTMLElement, value: string) => {
        const prototype = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
        act(() => {
            element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
        });
    };

    const click = (element: HTMLElement) => act(() => { element.click(); });

    /** The editor last drawn for a field, and a value typed into it. */
    const editorFor = (id: string) => expressionEditors.filter((args) => args.id === id).pop();
    const typeInEditor = (id: string, value: string) => act(() => { editorFor(id)!.onChange(value); });

    describe("over the captured record configs", () => {
        it.each(fixtures.map(({ name, data }) => [name, data] as [string, RecordConfigFixture]))(
            "%s shows every checked field once, and no unchecked one",
            (_name, fixture) => {
                const record = normalizeIntersections(fixture.recordConfig);
                (record.fields ?? []).forEach((field, index) => { field.selected = index % 2 === 0; });
                render(record);
                (record.fields ?? []).forEach((field) => {
                    const shown = container.querySelectorAll(
                        `[data-testid="record-form-field-${field.name}"], [data-testid="record-form-section-${field.name}"]`);
                    expect({ field: field.name, count: shown.length }).toEqual({ field: field.name, count: field.selected ? 1 : 0 });
                });
            });
    });

    it("gives every field and section a place for its review card, inside it and named by its path, and the record one under the form", () => {
        act(() => {
            root.render(
                <RecordFormView
                    record={connectionConfig()}
                    onValueChange={onValueChange}
                    onStructureChange={onStructureChange}
                    renderExpressionEditor={() => null}
                    renderChangeMark={(path) => <i data-mark={path} />}
                />
            );
        });
        const markIn = (testId: string) => byTestId(testId)?.querySelector(":scope > [data-mark]")?.getAttribute("data-mark");
        expect(markIn("record-form-section-auth")).toBe("auth");
        expect(markIn("record-form-field-auth.token")).toBe("auth.token");
        expect(markIn("record-form-field-timeout")).toBe("timeout");
        expect(markIn("record-form-field-httpVersion")).toBe("httpVersion");
        expect(markIn("record-form-section-tags")).toBe("tags");
        expect(markIn("record-form-changes")).toBe("");
    });

    describe("a field shown for the first time", () => {
        // Drawn as the dialog draws it: a new form for each new model, keeping which fields were shown.
        const shown: ShownFields = { ready: false, paths: new Set() };
        let revision = 0;
        const draw = (record: TypeField) => act(() => {
            root.render(
                <RecordFormView
                    key={++revision}
                    record={record}
                    shown={shown}
                    onValueChange={onValueChange}
                    onStructureChange={onStructureChange}
                    renderExpressionEditor={() => null}
                />
            );
        });
        const entering = () => [...container.querySelectorAll("[data-testid=record-form-entering] > *")]
            .map((element) => (element.matches("[data-testid]") ? element : element.querySelector("[data-testid^=record-form-]"))?.getAttribute("data-testid"));
        const withForwarded = () => {
            const record = connectionConfig();
            record.fields!.find((field) => field.name === "forwarded")!.selected = true;
            return record;
        };

        beforeEach(() => {
            shown.ready = false;
            shown.paths.clear();
        });

        it("eases in when a new form adds it, while the fields already shown stay put", () => {
            draw(connectionConfig());
            expect(entering()).toEqual([]);
            draw(withForwarded());
            expect(entering()).toEqual(["record-form-field-forwarded"]);
        });

        it("comes into view where it lands, once for a section and not for fields already shown", () => {
            const scrolled: Element[] = [];
            const original = HTMLElement.prototype.scrollIntoView;
            HTMLElement.prototype.scrollIntoView = function (this: Element, options?: ScrollIntoViewOptions | boolean) {
                expect(options).toMatchObject({ block: "nearest" });
                scrolled.push(this);
            };
            try {
                const record = connectionConfig();
                record.fields!.find((field) => field.name === "auth")!.selected = false;
                draw(record);
                expect(scrolled).toHaveLength(0);
                draw(connectionConfig());
                expect(scrolled.map((element) => element.getAttribute("data-testid"))).toEqual(["record-form-entering"]);
                expect(scrolled[0].querySelector("[data-testid=record-form-section-auth]")).not.toBeNull();
            } finally {
                HTMLElement.prototype.scrollIntoView = original;
            }
        });

        it("eases in as one section with its fields, not each of them", () => {
            const record = connectionConfig();
            record.fields!.find((field) => field.name === "auth")!.selected = false;
            draw(record);
            draw(connectionConfig());
            expect(entering()).toEqual(["record-form-section-auth"]);
        });

        it("shows at once when the form opens again, e.g. back from the code view", () => {
            draw(connectionConfig());
            act(() => root.render(<></>));
            draw(withForwarded());
            expect(entering()).toEqual([]);
        });
    });

    it("labels a field as the side panel does, with its name as the tooltip", () => {
        render(connectionConfig());
        const label = container.querySelector("[title='baseUrl']");
        expect(label?.textContent).toContain("Base URL");
        expect(container.querySelector("[title='auth']")?.textContent).toContain("Auth");
    });

    it("asks for fields when none is checked", () => {
        render({ typeName: "record", name: "Empty", fields: [{ typeName: "string", name: "a", selected: false }] });
        expect(byTestId("record-form-empty")).not.toBeNull();
    });

    it("shows a nested record as a section with its own fields, and no Record | Expression switch", () => {
        render(connectionConfig());
        expect(byTestId("record-form-section-auth")).not.toBeNull();
        expect(byTestId("record-form-field-auth.token")).not.toBeNull();
        expect(byTestId("record-form-mode-auth")).toBeNull();
    });

    it("collapses a section to its heading, and opens it again when a field is ticked under it", () => {
        const record = connectionConfig();
        render(record);
        click(container.querySelector("[aria-label='Collapse Auth']") as HTMLElement);
        expect(byTestId("record-form-section-auth")).not.toBeNull();
        expect(byTestId("record-form-field-auth.token")).toBeNull();
        click(container.querySelector("[aria-label='Expand Auth']") as HTMLElement);
        expect(byTestId("record-form-field-auth.token")).not.toBeNull();

        click(container.querySelector("[aria-label='Collapse Auth']") as HTMLElement);
        record.fields![0].fields!.push({ typeName: "string", name: "scope", selected: true });
        render(record);
        expect(byTestId("record-form-field-auth.scope")).not.toBeNull();
    });

    it("scrolls to a field named in the tree, and leaves the form where it is for one under a collapsed section", () => {
        const scrolled: Element[] = [];
        const original = HTMLElement.prototype.scrollIntoView;
        HTMLElement.prototype.scrollIntoView = function (this: Element, options?: ScrollIntoViewOptions | boolean) {
            expect(options).toMatchObject({ block: "start" });
            scrolled.push(this);
        };
        try {
            const record = connectionConfig();
            const token = record.fields![0].fields![0];
            render(record);
            act(() => revealField(token));
            expect(scrolled.map((element) => element.firstElementChild?.getAttribute("data-testid"))).toEqual(["record-form-field-auth.token"]);

            click(container.querySelector("[aria-label='Collapse Auth']") as HTMLElement);
            act(() => revealField(token));
            expect(scrolled).toHaveLength(1);
        } finally {
            HTMLElement.prototype.scrollIntoView = original;
        }
    });

    it("names a section by its field, not its record type, while its fields keep their types", () => {
        render(connectionConfig());
        const chips = Array.from(container.querySelectorAll('[data-testid="type-chip"]')).map((chip) => chip.textContent);
        expect(chips).not.toContain("BearerTokenConfig");
        expect(chips).toContain("string");
        expect(chips).toContain("string[]");
    });

    it("types text in the text editor, which writes what it holds", () => {
        const record = connectionConfig();
        render(record);
        expect(editorFor("baseUrl")?.text).toBe(true);
        typeInEditor("baseUrl", "string `https://api.example.com/v1`");
        expect(record.fields![1].value).toBe("string `https://api.example.com/v1`");
        expect(onValueChange).toHaveBeenCalled();
    });

    it("opens a string literal or a string template as text", () => {
        const record = connectionConfig();
        record.fields![1].value = "string `${host}/v1`";
        render(record);
        expect(editorFor("auth.token")).toMatchObject({ text: true, value: "\"abc\"" });
        expect(editorFor("baseUrl")).toMatchObject({ text: true, value: "string `${host}/v1`" });
    });

    it("does not write a number that does not parse, and says why", () => {
        const record = connectionConfig();
        render(record);
        typeInto(byTestId("record-form-timeout")!, "thirty");
        expect(record.fields![2].value).toBe("30");
        expect(container.querySelector("[role=alert]")?.textContent).toBe("Enter a number");
    });

    it("offers a boolean as a true/false dropdown", () => {
        const record = connectionConfig();
        render(record);
        const select = byTestId("record-form-validation") as HTMLSelectElement;
        expect(select.tagName).toBe("SELECT");
        typeInto(select, "false");
        expect(record.fields![5].value).toBe("false");
    });

    it("hands a field switched to Expression to the expression editor, with its value", () => {
        render(connectionConfig());
        click(byTestId("record-form-mode-timeout-secondary")!);
        expect(byTestId("expression-timeout")).not.toBeNull();
        expect(expressionEditors.find((args) => args.id === "timeout")?.value).toBe("30");
    });

    it("opens a value that is no literal in the expression editor", () => {
        const record = connectionConfig();
        record.fields![1].value = "config.url";
        render(record);
        expect(byTestId("expression-baseUrl")).not.toBeNull();
    });

    it("clears an expression a literal input can't show when switched back", () => {
        const record = connectionConfig();
        record.fields![1].value = "config.url";
        render(record);
        click(byTestId("record-form-mode-baseUrl-primary")!);
        expect(record.fields![1].value).toBe("");
        expect(editorFor("baseUrl")).toMatchObject({ text: true, value: "" });
    });

    it("selects one name of a choice", () => {
        const record = connectionConfig();
        render(record);
        typeInto(byTestId("record-form-httpVersion")!, "HTTP_1_1");
        expect(record.fields![4].members!.map((member) => !!member.selected)).toEqual([true, false]);
        expect(onStructureChange).toHaveBeenCalled();
    });

    it("writes a choice switched to Expression as an escaped string literal", () => {
        const record = connectionConfig();
        const httpVersion = record.fields![4];
        httpVersion.members = [{ typeName: "say \"hi\"\\", selected: true }, { typeName: "HTTP_2_0" }];
        render(record);
        click(byTestId("record-form-mode-httpVersion-secondary")!);
        expect(httpVersion.value).toBe("\"say \\\"hi\\\"\\\\\"");
    });

    it("selects the member a union of records shows, once drawn and not while drawing", () => {
        const proxy: TypeField = {
            typeName: "union", name: "proxy", selected: true,
            members: [
                { typeName: "record", name: "ProxyConfig", fields: [{ typeName: "string", name: "host", selected: true }] },
                { typeName: "()" },
            ],
        };
        const record: TypeField = { typeName: "record", name: "Config", selected: true, fields: [proxy] };
        render(record);
        expect(byTestId("record-form-section-proxy")).not.toBeNull();
        expect(proxy.members!.map((member) => !!member.selected)).toEqual([true, false]);
    });

    it("shows a union of records holding an expression of its own as that expression", () => {
        const proxy: TypeField = {
            typeName: "union", name: "proxy", selected: true, value: "defaultProxy",
            members: [
                { typeName: "record", name: "ProxyConfig", fields: [{ typeName: "string", name: "host", selected: true }] },
                { typeName: "()" },
            ],
        };
        render({ typeName: "record", name: "Config", selected: true, fields: [proxy] });
        expect(byTestId("record-form-section-proxy")).toBeNull();
        expect(expressionEditors.find((args) => args.id === "proxy")?.value).toBe("defaultProxy");
        expect(proxy.members!.some((member) => member.selected)).toBe(false);
    });

    it("shows a record holding an expression of its own as that expression", () => {
        const address: TypeField = {
            typeName: "record", name: "address", selected: true, value: "homeAddress",
            fields: [{ typeName: "string", name: "street" }],
        };
        render({ typeName: "record", name: "Config", selected: true, fields: [address] });
        expect(byTestId("record-form-section-address")).toBeNull();
        expect(expressionEditors.find((args) => args.id === "address")?.value).toBe("homeAddress");
    });

    it("edits a union of a value and a list with the editor of the type picked for it", () => {
        const scopes: TypeField = {
            typeName: "union", name: "scopes", selected: true,
            members: [
                { typeName: "string" },
                { typeName: "array", memberType: { typeName: "string" }, selected: true,
                    elements: [{ typeName: "string", value: "\"a\"", selected: true }] },
            ],
        };
        const record: TypeField = { typeName: "record", name: "Config", selected: true, fields: [scopes] };
        render(record);
        const picker = byTestId("record-form-member-scopes") as HTMLSelectElement;
        expect(Array.from(picker.options).map((option) => option.text)).toEqual(["string", "string[]"]);
        expect(byTestId("record-form-item-scopes[0]")).not.toBeNull();
        typeInto(picker, "string");
        render(record);
        expect(scopes.members!.map((member) => !!member.selected)).toEqual([true, false]);
        expect(byTestId("record-form-section-scopes")).toBeNull();
        expect(byTestId("record-form-field-scopes")).not.toBeNull();
    });

    it("tells two list types of a union apart", () => {
        const lists: TypeField = {
            typeName: "union", name: "lists", selected: true,
            members: [
                { typeName: "array", memberType: { typeName: "int" }, selected: true, elements: [] },
                { typeName: "array", memberType: { typeName: "string" } },
            ],
        };
        render({ typeName: "record", name: "Config", selected: true, fields: [lists] });
        typeInto(byTestId("record-form-member-lists")!, "string[]");
        expect(lists.members!.map((member) => !!member.selected)).toEqual([false, true]);
    });

    it("shows () picked for an optional record as its type picker, with nothing to fill in", () => {
        const keepAlive: TypeField = {
            typeName: "union", name: "keepAlive", selected: true,
            members: [
                { typeName: "()", selected: true },
                { typeName: "record", name: "KeepAliveConfig", fields: [{ typeName: "int", name: "idle", selected: true }] },
            ],
        };
        render({ typeName: "record", name: "Options", selected: true, fields: [keepAlive] });
        expect((byTestId("record-form-member-keepAlive") as HTMLSelectElement).value).toBe("()");
        expect(byTestId("record-form-field-keepAlive.idle")).toBeNull();
        expect(container.textContent).not.toContain("Select its fields");
    });

    it("shows () picked for a nilable value as an empty input that reads None", () => {
        const host: TypeField = { typeName: "union", name: "host", selected: true, members: [{ typeName: "string" }, { typeName: "()", selected: true }] };
        render({ typeName: "record", name: "Config", selected: true, fields: [host] });
        expect(editorFor("host")).toMatchObject({ value: "", text: true, placeholder: "None" });
    });

    it("picks None when a nilable number is emptied, and the number when one is typed", () => {
        const count: TypeField = { typeName: "union", name: "count", selected: true, value: "", members: [{ typeName: "int" }, { typeName: "()", selected: true }] };
        render({ typeName: "record", name: "Config", selected: true, fields: [count] });
        const input = byTestId("record-form-count") as HTMLInputElement;
        expect(input.placeholder).toBe("None");
        typeInto(input, "5");
        expect(count.value).toBe("5");
        expect(count.members!.map((member) => !!member.selected)).toEqual([true, false]);
        typeInto(input, "");
        expect(count.members!.map((member) => !!member.selected)).toEqual([false, true]);
    });

    it("offers None after the names of a nilable set of constants", () => {
        const color: TypeField = { typeName: "union", typeInfo: { name: "ProbeColor", orgName: "test", moduleName: "probe" }, members: [{ typeName: "RED" }, { typeName: "GREEN" }] };
        const field: TypeField = { typeName: "union", name: "color", selected: true, members: [color, { typeName: "()", selected: true }] };
        render({ typeName: "record", name: "Config", selected: true, fields: [field] });
        const select = byTestId("record-form-color") as HTMLSelectElement;
        expect(Array.from(select.options).map((option) => option.textContent)).toEqual(["RED", "GREEN", "None"]);
        expect(select.value).toBe("()");
        typeInto(select, "GREEN");
        expect(field.members!.map((member) => !!member.selected)).toEqual([true, false]);
        expect(color.members!.map((member) => !!member.selected)).toEqual([false, true]);
    });

    it("names nil None in a nilable boolean and in a record's type picker", () => {
        const flag: TypeField = { typeName: "union", name: "flag", selected: true, members: [{ typeName: "boolean" }, { typeName: "()", selected: true }] };
        const proxy: TypeField = { typeName: "union", name: "proxy", selected: true, members: [
            { typeName: "record", name: "ProxyConfig", typeInfo: { name: "ProxyConfig", orgName: "ballerina", moduleName: "http" }, fields: [] }, { typeName: "()", selected: true }] };
        render({ typeName: "record", name: "Config", selected: true, fields: [flag, proxy] });
        expect((byTestId("record-form-flag") as HTMLSelectElement).options[0].textContent).toBe("None");
        expect(Array.from((byTestId("record-form-member-proxy") as HTMLSelectElement).options).map((o) => o.textContent))
            .toEqual(["Proxy Config", "None"]);
    });

    it("offers no type to pick for a value that may be left out", () => {
        const host: TypeField = { typeName: "union", name: "host", selected: true, members: [{ typeName: "string" }, { typeName: "()" }] };
        render({ typeName: "record", name: "Config", selected: true, fields: [host] });
        expect(byTestId("record-form-field-host")).not.toBeNull();
        expect(byTestId("record-form-member-host")).toBeNull();
    });

    const aiField = (name: string, type: string, value?: string): TypeField => ({
        typeName: "object", name, selected: true, optional: true, value,
        typeInfo: { orgName: "ballerina", moduleName: "ai", name: type } as any,
    });

    it("edits an ai:Prompt as a prompt, with the Prompt Editor a click away", () => {
        openPromptEditor = jest.fn();
        const prompt = aiField("prompt", "Prompt", "`Summarize the chat.`");
        render({ typeName: "record", name: "Overflow", selected: true, fields: [prompt] });
        expect(editorFor("prompt")).toMatchObject({ prompt: true, value: "`Summarize the chat.`" });

        click(Array.from(container.querySelectorAll("button")).find((b) => b.textContent?.includes("Open in Prompt Editor"))!);
        expect(openPromptEditor).toHaveBeenCalledWith(prompt, expect.any(Function));
        // The Prompt Editor writes the field, then says so: the record is written again and the field shows the edit.
        prompt.value = "`Summarize it briefly.`";
        act(() => openPromptEditor!.mock.calls[0][1]());
        expect(onValueChange).toHaveBeenCalled();
        expect(editorFor("prompt")?.value).toBe("`Summarize it briefly.`");
    });

    it("writes an ai:Prompt that is no raw template as an expression", () => {
        render({ typeName: "record", name: "Overflow", selected: true, fields: [aiField("prompt", "Prompt", "defaultPrompt")] });
        expect(editorFor("prompt")?.prompt).toBe(false);
        expect(container.textContent).not.toContain("Open in Prompt Editor");
    });

    it("picks an ai:ModelProvider from the project's model providers, or writes it as an expression", () => {
        const model = aiField("model", "ModelProvider", "supportModel");
        render({ typeName: "record", name: "Overflow", selected: true, fields: [model] });
        typeInto(byTestId("model-select-model")!, "otherModel");
        expect(model.value).toBe("otherModel");

        click(byTestId("record-form-mode-model-secondary")!);
        render({ typeName: "record", name: "Overflow", selected: true, fields: [model] });
        expect(byTestId("model-select-model")).toBeNull();
        expect(editorFor("model")?.value).toBe("otherModel");
    });

    it("opens an ai:ModelProvider on the default model provider as a pick, not an expression", () => {
        render({ typeName: "record", name: "Overflow", selected: true,
            fields: [aiField("model", "ModelProvider", "check ai:getDefaultModelProvider()")] });
        expect(byTestId("model-select-model")).not.toBeNull();
        expect(editorFor("model")).toBeUndefined();
    });

    it("adds and removes values of a list", () => {
        const record = connectionConfig();
        render(record);
        const tags = record.fields![6];
        click(byTestId("record-form-add-tags")!);
        expect(tags.elements).toHaveLength(1);
        expect(onStructureChange).toHaveBeenCalledTimes(1);
        render(record);
        typeInEditor("tags[0]", "string `gift`");
        expect(tags.elements![0].value).toBe("string `gift`");
        click(container.querySelector("[aria-label='Remove value 1']") as HTMLElement);
        expect(tags.elements).toHaveLength(0);
    });

    it("opens a list's value that is no literal in the expression editor", () => {
        const ports: TypeField = {
            typeName: "array", name: "ports", selected: true, memberType: { typeName: "int" },
            elements: [{ typeName: "int", value: "8080" }, { typeName: "int", value: "port" }],
        };
        render({ typeName: "record", name: "Config", selected: true, fields: [ports] });
        expect((byTestId("record-form-ports[0]") as HTMLInputElement).value).toBe("8080");
        expect(byTestId("record-form-ports[0]")?.getAttribute("aria-label")).toBe("ports, value 1");
        expect(expressionEditors.find((args) => args.id === "ports[1]")?.value).toBe("port");
    });

    it("drops a draft that never parsed with the value it was typed for", () => {
        const ports: TypeField = {
            typeName: "array", name: "ports", selected: true, memberType: { typeName: "int" }, elements: [],
        };
        const record: TypeField = { typeName: "record", name: "Config", selected: true, fields: [ports] };
        render(record);
        click(byTestId("record-form-add-ports")!);
        render(record);
        click(byTestId("record-form-add-ports")!);
        render(record);
        typeInto(byTestId("record-form-ports[0]")!, "1");
        typeInto(byTestId("record-form-ports[1]")!, "1");
        typeInto(byTestId("record-form-ports[0]")!, "-");
        expect((byTestId("record-form-ports[0]") as HTMLInputElement).value).toBe("-");
        expect(ports.elements!.map((element) => element.value)).toEqual(["1", "1"]);
        click(container.querySelector("[aria-label='Remove value 1']") as HTMLElement);
        render(record);
        expect((byTestId("record-form-ports[0]") as HTMLInputElement).value).toBe("1");
    });

    it("keeps a list's values when switched to Expression and back before any expression is typed", () => {
        const record = connectionConfig();
        render(record);
        const tags = record.fields![6];
        click(byTestId("record-form-add-tags")!);
        render(record);
        typeInEditor("tags[0]", "string `gift`");
        click(byTestId("record-form-mode-tags-secondary")!);
        expect(byTestId("expression-tags")).not.toBeNull();
        click(byTestId("record-form-mode-tags-primary")!);
        expect(tags.elements!.map((element) => element.value)).toEqual(["string `gift`"]);
        expect(editorFor("tags[0]")).toMatchObject({ text: true, value: "string `gift`" });
    });

    it("writes the expression typed for a list rather than an empty list of items", () => {
        const record = connectionConfig();
        render(record);
        const tags = record.fields![6];
        click(byTestId("record-form-mode-tags-secondary")!);
        typeInEditor("tags", "otherTags");
        expect(tags.elements).toBeUndefined();
        expect(tags.value).toBe("otherTags");
    });

    it("writes a list item of a nilable number as a number", () => {
        const counts: TypeField = {
            typeName: "array", name: "counts", selected: true, elements: [],
            memberType: { typeName: "union", members: [{ typeName: "int", selected: true }, { typeName: "()" }] },
        };
        const record: TypeField = { typeName: "record", name: "Config", selected: true, fields: [counts] };
        render(record);
        click(byTestId("record-form-add-counts")!);
        render(record);
        typeInto(byTestId("record-form-counts[0]")!, "5");
        expect(counts.elements![0].value).toBe("5");
    });

    /** `(MetadataFilters|MetadataFilter)[]`: the LS sends the recursive `MetadataFilters` as a bare reference. */
    const metadataFilters = (elements: TypeField[]): TypeField => ({
        typeName: "array", name: "filters", selected: true, elements,
        memberType: {
            typeName: "union",
            members: [
                { name: "MetadataFilters", typeInfo: { orgName: "ballerina", moduleName: "ai", name: "MetadataFilters" } } as TypeField,
                metadataFilter(),
            ],
        },
    });
    const metadataFilter = (key?: string): TypeField => ({
        typeName: "record", name: "MetadataFilter", typeInfo: { orgName: "ballerina", moduleName: "ai", name: "MetadataFilter" },
        fields: [{ typeName: "string", name: "key", selected: true, value: key }],
    });

    it("edits each item of a list of a union with the editor of the item's own type", () => {
        const filters = metadataFilters([
            { ...metadataFilter("\"tag\""), selected: true },
            { name: "MetadataFilters", value: "{filters: []}", selected: true } as TypeField,
        ]);
        render({ typeName: "record", name: "MetadataFilters", selected: true, fields: [filters] });
        expect(editorFor("filters[0].key")?.value).toBe("\"tag\"");
        expect(editorFor("filters[0]")).toBeUndefined();
        expect(editorFor("filters[1]")?.value).toBe("{filters: []}");
    });

    it("adds an item of the type picked beside Add, the pick itself no edit", () => {
        const filters = metadataFilters([]);
        render({ typeName: "record", name: "MetadataFilters", selected: true, fields: [filters] });
        const picker = byTestId("record-form-member-filters-item") as HTMLSelectElement;
        expect(Array.from(picker.options).map((option) => option.text)).toEqual(["Metadata Filters", "Metadata Filter"]);
        typeInto(picker, "MetadataFilter");
        expect(onStructureChange).not.toHaveBeenCalled();
        click(byTestId("record-form-add-filters")!);
        expect(filters.elements!.map((element) => element.name)).toEqual(["MetadataFilter"]);
        expect(filters.memberType!.members!.some((member) => member.selected)).toBe(false);
    });

    it("offers no type to pick beside Add for a list of constants", () => {
        const colors: TypeField = {
            typeName: "array", name: "colors", selected: true, elements: [],
            memberType: { typeName: "union", members: [{ typeName: "\"RED\"" }, { typeName: "\"BLUE\"" }] },
        };
        render({ typeName: "record", name: "Config", selected: true, fields: [colors] });
        expect(byTestId("record-form-member-colors-item")).toBeNull();
        expect(byTestId("record-form-add-colors")!.textContent).toContain("Add value");
    });

    it("edits the items of a nested list as a list of their own", () => {
        const nested: TypeField = {
            typeName: "array", name: "nested", selected: true, memberType: { typeName: "array", memberType: { typeName: "string" } },
            elements: [{ typeName: "array", memberType: { typeName: "string" }, selected: true,
                elements: [{ typeName: "string", value: "\"a\"", selected: true }] }],
        };
        render({ typeName: "record", name: "Config", selected: true, fields: [nested] });
        expect(editorFor("nested[0][0]")?.value).toBe("\"a\"");
    });

    it("picks a () item's type in its card, and adds an item of an optional record as that record", () => {
        const basic = (): TypeField => ({ typeName: "record", name: "Basic", fields: [{ typeName: "string", name: "name" }] });
        const list: TypeField = {
            typeName: "array", name: "list", selected: true, memberType: { typeName: "union", members: [basic(), { typeName: "()" }] },
            elements: [{ typeName: "union", value: "()", selected: true, members: [basic(), { typeName: "()", selected: true }] }],
        };
        render({ typeName: "record", name: "Config", selected: true, fields: [list] });
        expect((byTestId("record-form-member-list[0]") as HTMLSelectElement).value).toBe("()");
        click(byTestId("record-form-add-list")!);
        render({ typeName: "record", name: "Config", selected: true, fields: [list] });
        expect(byTestId("record-form-field-list[1].name")).not.toBeNull();
    });

    it("picks an enum list's items from a dropdown", () => {
        const levels: TypeField = {
            typeName: "array", name: "levels", selected: true,
            memberType: { typeName: "enum", members: [{ typeName: "LOW" }, { typeName: "HIGH" }] },
            elements: [{ typeName: "enum", selected: true, members: [{ typeName: "LOW", selected: true }, { typeName: "HIGH" }] }],
        };
        render({ typeName: "record", name: "Config", selected: true, fields: [levels] });
        typeInto(byTestId("record-form-levels[0]")!, "HIGH");
        expect(levels.elements![0].members!.map((member) => !!member.selected)).toEqual([false, true]);
    });

    it("lets an enum take an expression, starting from the name it held", () => {
        const level: TypeField = { typeName: "enum", name: "level", selected: true, members: [{ typeName: "LOW" }, { typeName: "HIGH", selected: true }] };
        render({ typeName: "record", name: "Config", selected: true, fields: [level] });
        click(byTestId("record-form-mode-level-secondary")!);
        expect(level.value).toBe("\"HIGH\"");
        expect(level.members!.some((member) => member.selected)).toBe(false);
    });

    describe("a union whose picked member is a set of constants", () => {
        const colorOf = (picked: string) => ({
            typeName: "union", typeInfo: { name: "ProbeColor", orgName: "test", moduleName: "probe" },
            members: [{ typeName: "RED", selected: picked === "RED" }, { typeName: "BLUE", selected: picked === "BLUE" }],
        } as TypeField);

        it("picks the name it held again after a round trip through Expression", () => {
            const color = colorOf("BLUE");
            const field: TypeField = { typeName: "union", name: "color", selected: true, members: [{ ...color, selected: true }, { typeName: "int" }] };
            render({ typeName: "record", name: "Config", selected: true, fields: [field] });
            click(byTestId("record-form-mode-color-secondary")!);
            expect(field.value).toBe("\"BLUE\"");
            click(byTestId("record-form-mode-color-primary")!);
            expect(field.members![0].members!.map((member) => !!member.selected)).toEqual([false, true]);
            expect(field.value).toBe("");
        });

        it("keeps None through a round trip through Expression, whatever name was picked before", () => {
            const field: TypeField = { typeName: "union", name: "color", selected: true, members: [colorOf("RED"), { typeName: "()", selected: true }] };
            render({ typeName: "record", name: "Config", selected: true, fields: [field] });
            click(byTestId("record-form-mode-color-secondary")!);
            expect(field.value).toBe("()");
            click(byTestId("record-form-mode-color-primary")!);
            expect(field.members!.map((member) => !!member.selected)).toEqual([false, true]);
            expect((byTestId("record-form-color") as HTMLSelectElement).value).toBe("()");
        });
    });

    it("shows the value that moves up when an earlier one is removed", () => {
        const record = connectionConfig();
        render(record);
        const tags = record.fields![6];
        click(byTestId("record-form-add-tags")!);
        render(record);
        click(byTestId("record-form-add-tags")!);
        render(record);
        typeInEditor("tags[0]", "\"a\"");
        typeInEditor("tags[1]", "\"b\"");
        click(container.querySelector("[aria-label='Remove value 1']") as HTMLElement);
        render(record);
        expect(tags.elements!.map((element) => element.value)).toEqual(["\"b\""]);
        expect(editorFor("tags[0]")?.value).toBe("\"b\"");
    });
});
