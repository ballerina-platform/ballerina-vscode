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

// L2: the record value editor builds a configurable's value from its fields. The view saves the last value it
// delivered, so the editor has to say when that is not what its fields show: a field holds an invalid value,
// which is never delivered, or the value could not be built. A value that finishes building after the editor
// is gone, e.g. discarded, must not come back. An editor that goes away with an invalid field (a module switch
// hides its row) leaves its error with the view, so Save cannot write the last valid value in its place.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import type { Property } from "@wso2/ballerina-core";

jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    getPrimaryInputType: () => ({ typeMembers: [{ type: "Server", packageInfo: "", packageName: "" }] }),
}));

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

// The webview toolkit is ESM-only; plain inputs stand in for it. Like vscode-text-field, a text field fires
// onInput as it is typed in and onChange only once it loses focus.
jest.mock("@vscode/webview-ui-toolkit/react", () => ({
    __esModule: true,
    VSCodeTextField: ({ value, onInput, onChange, disabled }: any) => (
        <input value={value} disabled={disabled} onChange={e => onInput?.(e)} onBlur={e => onChange?.(e)} />
    ),
    VSCodeButton: ({ children, onClick }: any) => <button onClick={onClick}>{children}</button>,
    VSCodeCheckbox: ({ checked, onChange }: any) => <input type="checkbox" checked={checked} onChange={onChange} />,
}));

jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    Codicon: (): null => null,
    Typography: ({ children }: any) => <span>{children}</span>,
}));

import { TestRpcContext } from "../../../../rpcHarness";
import ConfigObjectEditor, {
    INVALID_RECORD_FIELD_ERROR,
    LEFT_UNBUILT_RECORD_VALUE_ERROR,
    LEFT_INVALID_RECORD_FIELD_ERROR,
    RECORD_VALUE_GENERATION_ERROR,
    UNREADABLE_RECORD_VALUE_ERROR,
} from "../../../../../views/BI/Configurables/ConfigurableItem/ConfigObjectEditor";

declare global {
    // eslint-disable-next-line no-var
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SERVER_TYPE: Property = {
    metadata: { label: "Type", description: "" },
    value: "Server",
    optional: false,
    editable: true,
};

describe("ConfigObjectEditor", () => {
    let container: HTMLDivElement;
    let root: Root;
    let onChange: jest.Mock;
    let onErrorChange: jest.Mock;
    let onGeneratingChange: jest.Mock;
    // Every build started, in order.
    let builds: { resolve: (value: unknown) => void; reject: (error: Error) => void }[];
    // Settles the value being built, as the language server would.
    let build: { resolve: (value: unknown) => void; reject: (error: Error) => void };

    // The record's fields, as the language server describes them
    let recordFields: unknown[];
    // What each build was asked to build
    let buildRequests: any[];

    const mount = async (keptError?: string, configValue = "") => {
        const rpcClient = {
            getBIDiagramRpcClient: () => ({
                getRecordConfig: () => Promise.resolve({
                    recordConfig: { typeName: "record", fields: recordFields },
                }),
                getRecordSource: (request: unknown) => new Promise((resolve, reject) => {
                    buildRequests.push(request);
                    build = { resolve, reject };
                    builds.push(build);
                }),
            }),
        };
        await act(async () => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient } as any}>
                    <ConfigObjectEditor fileName="main.bal" configValue={configValue} typeValue={SERVER_TYPE}
                        onChange={onChange} onErrorChange={onErrorChange} onGeneratingChange={onGeneratingChange}
                        keptError={keptError} />
                </TestRpcContext.Provider>
            );
        });
    };

    const type = async (text: string) => {
        const input = container.querySelector("input") as HTMLInputElement;
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
    };

    const lastError = () => onErrorChange.mock.calls[onErrorChange.mock.calls.length - 1]?.[0];

    beforeEach(async () => {
        onChange = jest.fn();
        recordFields = [{ name: "port", typeName: "int", selected: true }];
        buildRequests = [];
        onErrorChange = jest.fn();
        onGeneratingChange = jest.fn();
        builds = [];
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        await mount();
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it("delivers a valid field's value, with no error", async () => {
        await type("8080");
        await act(async () => build.resolve({ recordValue: "{port: 8080}" }));
        expect(onChange).toHaveBeenLastCalledWith("{port:8080}");
        expect(lastError()).toBe("");
    });

    it("reports an invalid field, which it never delivers, until the field is valid again", async () => {
        await type("abc");
        expect(onChange).not.toHaveBeenCalled();
        expect(lastError()).toBe(INVALID_RECORD_FIELD_ERROR);

        await type("80");
        expect(lastError()).toBe("");
    });

    it("reports and shows a value it could not build, until one builds", async () => {
        await type("8080");
        await act(async () => build.reject(new Error("no language server")));
        expect(lastError()).toBe(RECORD_VALUE_GENERATION_ERROR);
        expect(container.querySelector("[data-testid='record-value-error']")?.textContent).toBe(RECORD_VALUE_GENERATION_ERROR);

        await type("8081");
        await act(async () => build.resolve({ recordValue: "{port: 8081}" }));
        expect(lastError()).toBe("");
        expect(container.querySelector("[data-testid='record-value-error']")).toBeNull();
    });

    it("reports a value the language server answered with an error instead of building it", async () => {
        await type("8080");
        await act(async () => build.resolve({ errorMessage: "Failed to generate the value" }));
        expect(onChange).not.toHaveBeenCalled();
        expect(lastError()).toBe(RECORD_VALUE_GENERATION_ERROR);
        expect(container.querySelector("[data-testid='record-value-error']")?.textContent).toBe(RECORD_VALUE_GENERATION_ERROR);
    });

    it("INVARIANT: drops a value that finishes building after the editor is gone, and leaves an error in its place", async () => {
        // A module switch mid-build: the value staged before (808 for 8080) is not what the field last held.
        await type("8080");
        act(() => root.unmount());
        expect(lastError()).toBe(LEFT_UNBUILT_RECORD_VALUE_ERROR);
        await act(async () => build.resolve({ recordValue: "{port: 8080}" }));
        expect(onChange).not.toHaveBeenCalled();
        root = createRoot(container); // afterEach unmounts again
    });

    it("leaves no error when it goes away with no build running", async () => {
        await type("8080");
        await act(async () => build.resolve({ recordValue: "{port: 8080}" }));
        act(() => root.unmount());
        expect(lastError()).toBe("");
        root = createRoot(container); // afterEach unmounts again
    });

    it("says why a kept error is there when it was left mid-build", async () => {
        act(() => root.unmount());
        root = createRoot(container);
        await mount(LEFT_UNBUILT_RECORD_VALUE_ERROR);
        expect(container.querySelector("[data-testid='record-value-error']").textContent).toBe(LEFT_UNBUILT_RECORD_VALUE_ERROR);
    });

    it("leaves its error with the view when it goes away with an invalid field", async () => {
        await type("abc");
        expect(lastError()).toBe(INVALID_RECORD_FIELD_ERROR);
        act(() => root.unmount());
        expect(lastError()).toBe(INVALID_RECORD_FIELD_ERROR);
        root = createRoot(container); // afterEach unmounts again
    });

    it("INVARIANT: a new editor keeps and shows an error the view kept, until a field holds a valid value", async () => {
        act(() => root.unmount());
        root = createRoot(container);
        onErrorChange.mockClear();
        await mount(INVALID_RECORD_FIELD_ERROR);
        expect(onErrorChange).not.toHaveBeenCalled();
        expect(container.querySelector("[data-testid='record-value-error']")?.textContent)
            .toBe(LEFT_INVALID_RECORD_FIELD_ERROR);

        await type("8080");
        await act(async () => build.resolve({ recordValue: "{port: 8080}" }));
        expect(lastError()).toBe("");
        expect(container.querySelector("[data-testid='record-value-error']")).toBeNull();
    });

    it("keeps a required field marked Required once it holds a value, typed or saved", async () => {
        const isMarked = () => container.textContent.includes("(Required)");
        expect(isMarked()).toBe(true);

        await type("8080");
        await act(async () => build.resolve({ recordValue: "{port: 8080}" }));
        expect(isMarked()).toBe(true);

        act(() => root.unmount()); // reloaded after a save, with the value
        root = createRoot(container);
        await mount(undefined, "{port: 8080}");
        expect((container.querySelector("input") as HTMLInputElement).value).toBe("8080");
        expect(isMarked()).toBe(true);
    });

    it("INVARIANT: hands a field's value on as it is typed, without it losing focus first", async () => {
        // A value handed on only on blur kept Save off while the field was typed in, and the click on Save that
        // blurred the field landed on a button the value being built had just turned off.
        await type("8080");
        expect(builds).toHaveLength(1);
        await act(async () => build.resolve({ recordValue: "{port: 8080}" }));
        expect(onChange).toHaveBeenLastCalledWith("{port:8080}");
    });

    it("INVARIANT: keeps every field enabled while a value is being built", async () => {
        // A field disabled under the user's click dropped its focus, so it took a second click to type in it.
        await type("8080");
        expect(onGeneratingChange).toHaveBeenLastCalledWith(true);
        expect((container.querySelector("input") as HTMLInputElement).disabled).toBe(false);
    });

    it("INVARIANT: hands on only the latest value, whichever build answers last", async () => {
        await type("80");
        await type("8080");
        await act(async () => builds[1].resolve({ recordValue: "{port: 8080}" }));
        await act(async () => builds[0].resolve({ recordValue: "{port: 80}" })); // the earlier keystroke's, late
        expect(onChange.mock.calls).toEqual([["{port:8080}"]]);
        expect(onGeneratingChange.mock.calls.map(([busy]) => busy)).toEqual([true, true, false, false]);
    });

    it("ignores an earlier build's failure once a later value is built", async () => {
        await type("80");
        await type("8080");
        await act(async () => builds[1].resolve({ recordValue: "{port: 8080}" }));
        await act(async () => builds[0].reject(new Error("late")));
        expect(lastError()).toBe("");
        expect(container.querySelector("[data-testid='record-value-error']")).toBeNull();
    });

    it("INVARIANT: asks for the stored strings as string literals, those of nested records too", async () => {
        // Bare nested strings came back as {address:{name1:My address}}, which broke Config.toml when saved.
        act(() => root.unmount());
        root = createRoot(container);
        recordFields = [
            { name: "port", typeName: "int", selected: true },
            { name: "name", typeName: "string", selected: true },
            {
                name: "address", typeName: "record", selected: true,
                fields: [{ name: "name1", typeName: "string", selected: true }, { name: "name2", typeName: "string", selected: true }],
            },
        ];
        await mount(undefined, '{port: 80, name: "Bryan", address: {name1: "My address", name2: "Makandana,Kesbewa1"}}');
        await type("8080");

        const fields = buildRequests[0].type.fields;
        const value = (name: string) => fields.find((f: any) => f.name === name);
        expect(value("name").value).toBe('"Bryan"');
        expect(value("address").fields.map((f: any) => f.value)).toEqual(['"My address"', '"Makandana,Kesbewa1"']);
    });

    it("INVARIANT: shows a stored string field as its text, and hands typed text on as a string literal", async () => {
        // The field showed say \"hi\" for a stored say "hi", and a typed quote ended the literal early.
        act(() => root.unmount());
        root = createRoot(container);
        recordFields = [{ name: "name", typeName: "string", selected: true }];
        await mount(undefined, '{name = "say \\"hi\\" \\\\ bell\\u0007"}');
        const input = container.querySelector("input") as HTMLInputElement;
        expect(input.value).toBe('say "hi" \\ bell\u0007');

        await type('say "bye"');
        expect(buildRequests[0].type.fields[0].value).toBe('"say \\"bye\\""');
    });

    it("INVARIANT: keeps a nested field's invalid value reported while its record is collapsed", async () => {
        act(() => root.unmount());
        root = createRoot(container);
        recordFields = [{
            name: "server", typeName: "record", selected: true,
            fields: [{ name: "port", typeName: "int", selected: true }],
        }];
        await mount();
        await type("80x");
        expect(lastError()).toBe(INVALID_RECORD_FIELD_ERROR);

        const header = Array.from(container.querySelectorAll("span")).find(el => el.textContent === "server");
        await act(async () => { header.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); // collapse
        expect(lastError()).toBe(INVALID_RECORD_FIELD_ERROR);
    });

    it("INVARIANT: offers no fields for a stored value it cannot read, and never logs that value", async () => {
        // Its fields showed empty, and the next edit saved them over the stored value.
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
        try {
            act(() => root.unmount());
            root = createRoot(container);
            await mount(undefined, '{token = s3cr3t-unquoted}');
            expect(container.querySelector("input")).toBeNull();
            expect(container.textContent).toContain(UNREADABLE_RECORD_VALUE_ERROR);
            expect(JSON.stringify(consoleError.mock.calls)).not.toContain("s3cr3t");
        } finally {
            consoleError.mockRestore();
        }
    });

    it("INVARIANT: leaves out a cleared string field Config.toml holds no value for, and keeps a stored one", async () => {
        // Cleared, a field with no stored value became name:"" and was written as name = "".
        act(() => root.unmount());
        root = createRoot(container);
        recordFields = [
            { name: "port", typeName: "int", selected: true },
            { name: "name", typeName: "string", selected: true },
            { name: "host", typeName: "string", selected: true },
        ];
        await mount(undefined, '{port = 80, host = "h"}');
        const [, name, host] = Array.from(container.querySelectorAll("input")) as HTMLInputElement[];
        const typeInto = async (input: HTMLInputElement, text: string) => act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await typeInto(name, "x");
        await typeInto(name, "");
        await typeInto(host, "");
        const sent = buildRequests[buildRequests.length - 1].type.fields.map((f: any) => [f.name, f.value]);
        expect(sent).toEqual([["port", "80"], ["host", '""']]);
    });

    it("ends every build it starts, so overlapping builds of a discarded and a new editor balance out", async () => {
        await type("8080");
        act(() => root.unmount()); // discarded mid-build
        root = createRoot(container);
        await mount();
        await type("8081");
        expect(onGeneratingChange.mock.calls.map(([busy]) => busy)).toEqual([true, true]);

        await act(async () => builds[0].resolve({ recordValue: "{port: 8080}" })); // the old one ends first
        expect(onGeneratingChange.mock.calls.map(([busy]) => busy)).toEqual([true, true, false]);
        expect(onChange).not.toHaveBeenCalled();

        await act(async () => builds[1].resolve({ recordValue: "{port: 8081}" }));
        expect(onGeneratingChange.mock.calls.map(([busy]) => busy)).toEqual([true, true, false, false]);
        expect(onChange).toHaveBeenCalledWith("{port:8081}");
    });
});
