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

// L2: the Type field and the type picker it hosts. Typing opens the picker on the field's text and caret; the
// picker takes ArrowUp/Down, Enter, Tab and Escape from its key target before the editor sees them; a pick
// replaces the type and puts the caret where the picker says; a close leaves the text alone. In guided mode
// focusing the field opens the form type editor instead.

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("./rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

import React, { RefObject, useEffect } from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import type { LineRange } from "@wso2/ballerina-core";
import type { CompletionItem, FormExpressionEditorRef } from "@wso2/ui-toolkit";
import type { FormExpressionEditorProps, FormField } from "../components/Form/types";
import { Form } from "../components/Form";
import { TestRpcContext } from "./rpcHarness";

const RANGE: LineRange = { fileName: "main.bal", startLine: { line: 0, offset: 0 }, endLine: { line: 0, offset: 0 } };

const typeField = (extra: Partial<FormField> = {}): FormField => ({
    key: "type",
    label: "Type",
    type: "TYPE",
    value: "",
    optional: true,
    editable: true,
    enabled: true,
    documentation: "",
    types: [{ fieldType: "TYPE", selected: true }],
    ...extra,
});

const stub = <T extends object>(known: T, fallback: () => unknown): T =>
    new Proxy(known, {
        get: (target, key) => (key in target || key === "then" ? Reflect.get(target, key) : fallback()),
    });

interface Opened {
    currentType: string;
    cursor: number;
    onChange: (newType: string, newCursor: number) => void;
    changeState: (isOpen: boolean) => void;
}

interface KeyLog {
    keys: string[];
    caretSeen?: number;
    valueSeen?: string;
}

// Stands in for the visualizer's type picker: it listens for keys on the input it is given, as the real one does.
function FakePicker({ input, currentType, log }: { input?: HTMLElement & { selectionStart?: number; value?: string }; currentType: string; log: KeyLog }) {
    useEffect(() => {
        if (!input) {
            return;
        }
        const onKeyDown = (event: KeyboardEvent) => {
            if (["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(event.key)) {
                log.keys.push(event.key);
                log.caretSeen = input.selectionStart;
                log.valueSeen = input.value;
                event.preventDefault();
                event.stopPropagation();
            }
        };
        input.addEventListener("keydown", onKeyDown, true);
        return () => input.removeEventListener("keydown", onKeyDown, true);
    }, [input]);
    return <div data-testid="type-picker">{currentType}</div>;
}

function renderTypeField(field: FormField, openFormTypeEditor?: jest.Mock, preserveOrder?: boolean) {
    const opened: Opened[] = [];
    const log: KeyLog = { keys: [] };
    const rpcClient = stub(
        { getVisualizerLocation: async () => ({ view: "BI Diagram" }) },
        () => () => stub({}, () => jest.fn(async () => undefined))
    );
    const expressionEditor: FormExpressionEditorProps = {
        types: [] as CompletionItem[],
        referenceTypes: [] as CompletionItem[],
        retrieveVisibleTypes: jest.fn(async () => {}),
        getTypeHelper: (_key, _types, _ref, currentType, cursor, _state, onChange, changeState, _height, _create,
            exprRef?: RefObject<FormExpressionEditorRef>) => {
            opened.push({ currentType, cursor, onChange, changeState });
            return <FakePicker input={exprRef?.current?.inputElement as unknown as HTMLElement} currentType={currentType} log={log} />;
        },
        getHelperPane: () => null,
        rpcManager: { getExpressionTokens: async () => [] },
        helperPaneOrigin: "vertical",
        helperPaneHeight: "default",
    };
    const utils = render(
        <TestRpcContext.Provider value={{ rpcClient }}>
            <Form
                formFields={[field]}
                submitText="Save"
                onSubmit={() => {}}
                targetLineRange={RANGE}
                fileName="main.bal"
                expressionEditor={expressionEditor}
                openFormTypeEditor={openFormTypeEditor}
                preserveOrder={preserveOrder}
            />
        </TestRpcContext.Provider>
    );
    const view = EditorView.findFromDOM(utils.container.querySelector(".cm-editor") as HTMLElement)!;
    // jsdom has no layout, so CodeMirror cannot place the cursor; the listeners need a position they never read.
    jest.spyOn(view, "coordsAtPos").mockReturnValue({ top: 0, bottom: 0, left: 0, right: 0 });
    const latest = () => opened[opened.length - 1];
    const picker = () => utils.container.querySelector("[data-testid=type-picker]");
    const type = async (text: string) => act(async () => {
        view.dispatch({
            changes: { from: view.state.doc.length, insert: text },
            selection: { anchor: view.state.doc.length + text.length },
            userEvent: "input.type",
        });
    });
    const key = async (name: string) => act(async () => {
        fireEvent.keyDown(view.contentDOM, { key: name });
    });
    return { ...utils, view, latest, picker, type, key, log };
}

describe("Type field with the type picker", () => {
    it("opens the picker on the typed text and the caret", async () => {
        const { type, latest, picker } = renderTypeField(typeField());
        await type("Ord");

        expect(picker()).not.toBeNull();
        expect(latest()).toEqual(expect.objectContaining({ currentType: "Ord", cursor: 3 }));
    });

    it("hands the picker its navigation keys before the editor, with the editor's caret and text", async () => {
        const { type, key, log, view } = renderTypeField(typeField());
        await type("Ord");
        for (const name of ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"]) {
            await key(name);
        }

        expect(log.keys).toEqual(["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"]);
        expect(log.caretSeen).toBe(3);
        expect(log.valueSeen).toBe("Ord");
        // Enter reached the picker, not the editor, so no line was added.
        expect(view.state.doc.toString()).toBe("Ord");
    });

    it("replaces the type on a pick and puts the caret where the picker says", async () => {
        const { type, latest, view, picker } = renderTypeField(typeField());
        await type("Order|Inv");
        await act(async () => latest().onChange("Order|Invoice", 13));

        expect(view.state.doc.toString()).toBe("Order|Invoice");
        expect(view.state.selection.main.head).toBe(13);
        expect(picker()).toBeNull();
    });

    it("closes without changing the text", async () => {
        const { type, latest, view, picker } = renderTypeField(typeField());
        await type("Ord");
        await act(async () => latest().changeState(false));

        expect(picker()).toBeNull();
        expect(view.state.doc.toString()).toBe("Ord");
    });
});

describe("Type field in guided mode", () => {
    it("opens the form type editor on focus instead of the picker", async () => {
        const openFormTypeEditor = jest.fn();
        // The main field list forwards the guided-mode props; the form's separate type slot does not.
        const { view, type, picker } = renderTypeField(
            typeField({ key: "inputType", value: "Order", isContextTypeSupported: true }), openFormTypeEditor, true);
        // jsdom does not focus a contenteditable; a browser's focus reaches React as focusin.
        await act(async () => {
            fireEvent.focusIn(view.contentDOM);
        });
        await type("x");

        expect(openFormTypeEditor).toHaveBeenCalledWith(true, "Order", expect.anything());
        expect(picker()).toBeNull();
    });
});
