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

// L2: the configurable value box only stages edits; the view writes them to Config.toml on Save
// (product-integrator#2011). The ui-toolkit text area reports both the input and the change event
// through onTextChange, so leaving the box repeats the last value; that repeat must not be staged again.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

jest.mock("@wso2/ballerina-core", () => ({ __esModule: true, getPrimaryInputType: (types?: any[]): any => types?.[0] }));

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

// The text area hands its handlers to the test, which fires them in the order the real one does.
let textArea: { onTextChange: (text: string) => void; onBlur: () => void };
jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    AutoResizeTextArea: (props: any) => {
        textArea = props;
        return <textarea value={props.value} readOnly />;
    },
    Button: ({ children, onClick, tooltip }: any) => <button title={tooltip} onClick={onClick}>{children}</button>,
    Codicon: (): null => null,
}));

jest.mock("react-markdown", () => ({ __esModule: true, default: ({ children }: any) => <>{children}</> }));
jest.mock("remark-breaks", () => ({ __esModule: true, default: (): null => null }));
// The Edit form records the variable it is given.
let editFormVariable: any;
jest.mock("../../../../../views/BI/Configurables/EditConfigurableVariables", () => ({
    __esModule: true,
    default: (props: any): null => { editFormVariable = props.variable; return null; },
}));
// The record editor records the value it is given and counts the times it is mounted.
let recordEditorValue: unknown;
let recordEditorOnChange: (value: string) => void;
let recordEditorMounts = 0;
jest.mock("../../../../../views/BI/Configurables/ConfigurableItem/ConfigObjectEditor", () => ({
    __esModule: true,
    default: (props: any): null => {
        recordEditorValue = props.configValue;
        recordEditorOnChange = props.onChange;
        require("react").useEffect(() => { recordEditorMounts++; }, []);
        return null;
    },
}));

import { TestRpcContext } from "../../../../rpcHarness";
import { ConfigurableItem } from "../../../../../views/BI/Configurables/ConfigurableItem/index";

declare global {
    // eslint-disable-next-line no-var
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const variable: any = {
    properties: {
        variable: { value: "greeting" },
        type: { value: "string" },
        configValue: { value: "" },
    },
};

describe("ConfigurableItem value box", () => {
    let container: HTMLDivElement;
    let root: Root;
    let updateConfigVariablesV2: jest.Mock;
    let onValueChange: jest.Mock;

    const render = async (props: Record<string, unknown> = {}) => {
        const rpcClient = { getBIDiagramRpcClient: () => ({ updateConfigVariablesV2 }) };
        await act(async () => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient }}>
                    <ConfigurableItem
                        variable={variable}
                        integrationCategory="wso2/sample"
                        packageName="wso2/sample"
                        moduleName=""
                        index={0}
                        fileName="config.bal"
                        onValueChange={onValueChange}
                        onFormSubmit={() => undefined}
                        {...props}
                    />
                </TestRpcContext.Provider>
            );
        });
    };

    beforeEach(async () => {
        jest.useFakeTimers();
        updateConfigVariablesV2 = jest.fn().mockResolvedValue({});
        onValueChange = jest.fn();
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        await render();
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        jest.useRealTimers();
    });

    const stagedValues = () => onValueChange.mock.calls.map(([, value]) => value);

    it("never writes Config.toml itself, however long the user waits", async () => {
        await act(async () => textArea.onTextChange("hello"));
        await act(async () => textArea.onBlur?.());
        await act(async () => { jest.advanceTimersByTime(5000); });
        expect(updateConfigVariablesV2).not.toHaveBeenCalled();
        expect(stagedValues()).toEqual(['"hello"']);
    });

    it("tells the view a typed value is text, so it can be checked again when the type changes", async () => {
        await act(async () => textArea.onTextChange("hello"));
        expect(onValueChange.mock.calls[0][3]).toBe(true);
    });

    it("stages an edit once when the box repeats it on leaving", async () => {
        await render({ pendingValue: '"hello"' });
        await act(async () => textArea.onTextChange("hello"));
        expect(onValueChange).not.toHaveBeenCalled();
    });

    it("shows the pending edit over the stored value", async () => {
        await render({ pendingValue: '"hello"' });
        expect(container.querySelector("textarea").value).toBe("hello");
    });

    it("clears the edit when the stored value is typed back", async () => {
        const stored = { properties: { ...variable.properties, configValue: { value: '"hi"' } } };
        await render({ variable: stored, pendingValue: '"hello"' });
        await act(async () => textArea.onTextChange("hi"));
        expect(stagedValues()).toEqual([undefined]);
    });

    it("clears the edit when a variable with no stored value is emptied again, though its text reads as \"\"", async () => {
        await render({ pendingValue: '"na"' });
        await act(async () => textArea.onTextChange(""));
        expect(stagedValues()).toEqual([undefined]);

        await render({ pendingValue: undefined });
        await act(async () => textArea.onTextChange(""));
        expect(stagedValues()).toEqual([undefined]); // the repeat on leaving stages nothing
    });

    it("INVARIANT: a variable with no default is marked Required whatever its value, warned only while empty", async () => {
        const required = () => container.querySelector("[data-testid='configurable-required']");
        const missing = () => container.querySelector("[data-testid='configurable-required-missing']");
        const stored = { properties: { ...variable.properties, configValue: { value: '"hi"' } } };
        const cases: [string, Record<string, unknown>, boolean][] = [
            ["no value", {}, true],
            ["a typed value", { pendingValue: '"na"' }, false],
            ["a saved value", { variable: stored }, false],
            ["a saved value typed away", { variable: stored, pendingValue: "" }, true],
        ];
        for (const [name, props, isEmpty] of cases) {
            await render({ variable, pendingValue: undefined, ...props });
            expect([name, Boolean(required() || missing())]).toEqual([name, true]);
            expect([name, Boolean(missing())]).toEqual([name, isEmpty]);
        }

        const defaulted = { properties: { ...variable.properties, defaultValue: { value: '"hello"' } } };
        await render({ variable: defaulted, pendingValue: undefined });
        expect(required() || missing()).toBeNull();
    });

    it("opens the Edit form on the stored value, so a rename never writes the unsaved one", async () => {
        const stored = { properties: { ...variable.properties, configValue: { value: '"hi"' } } };
        await render({ variable: stored, pendingValue: '"hello"' });
        await act(async () => {
            container.querySelector("button[title='Edit Configurable Variable']")
                .dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
        expect(editFormVariable.properties.configValue.value).toBe('"hi"');
    });

    it("gives the record editor the value of the environment shown, with its pending edit", async () => {
        const recordType = { types: [{ typeMembers: [{ type: "Profile", kind: "RECORD_TYPE" }] }], value: "Profile" };
        const record = {
            properties: {
                ...variable.properties,
                type: recordType,
                configValue: { value: '{name = "app"}' },
                testConfigValue: { value: '{name = "test"}' },
            },
        };
        await render({ variable: record, isTestsContext: true });
        expect(recordEditorValue).toBe('{name = "test"}');

        await render({ variable: record, isTestsContext: true, pendingValue: '{name = "edited"}' });
        expect(recordEditorValue).toBe('{name = "edited"}');
    });

    it("INVARIANT: drops a record edit once its fields are put back the way Config.toml holds them", async () => {
        const recordType = { types: [{ typeMembers: [{ type: "Profile", kind: "RECORD_TYPE" }] }], value: "Profile" };
        const record = {
            properties: { ...variable.properties, type: recordType, configValue: { value: '{name = "app", id = 1}' } },
        };
        await render({ variable: record, pendingValue: '{name:"edited",id:1}' });
        await act(async () => recordEditorOnChange('{name:"app",id:1}'));
        expect(onValueChange).toHaveBeenLastCalledWith(expect.anything(), undefined, "", false);

        onValueChange.mockClear();
        await render({ variable: record });
        await act(async () => recordEditorOnChange('{name:"app",id:1}')); // the stored value, as the editor writes it
        expect(onValueChange).not.toHaveBeenCalled();
        await act(async () => recordEditorOnChange('{name:"other",id:1}'));
        expect(onValueChange).toHaveBeenLastCalledWith(expect.anything(), '{name:"other",id:1}', "", false);
    });

    it("INVARIANT: drops a record edit with no field filled when Config.toml holds no value", async () => {
        const recordType = { types: [{ typeMembers: [{ type: "Profile", kind: "RECORD_TYPE" }] }], value: "Profile" };
        const record = { properties: { ...variable.properties, type: recordType, configValue: { value: "" } } };
        await render({ variable: record, pendingValue: '{name:"x"}' });
        await act(async () => recordEditorOnChange("{}"));
        expect(onValueChange).toHaveBeenLastCalledWith(expect.anything(), undefined, "", false);
    });

    it("gives the record editor a fresh start when the environment changes, as it reads its value only once", async () => {
        const recordType = { types: [{ typeMembers: [{ type: "Profile", kind: "RECORD_TYPE" }] }], value: "Profile" };
        const record = {
            properties: {
                ...variable.properties,
                type: recordType,
                configValue: { value: '{name = "app"}' },
                testConfigValue: { value: '{name = "test"}' },
            },
        };
        await render({ variable: record, isTestsContext: true });
        const mounts = recordEditorMounts;
        await render({ variable: record, isTestsContext: true, pendingValue: '{name = "edited"}' });
        expect(recordEditorMounts).toBe(mounts); // an edit keeps the editor

        await render({ variable: record, isTestsContext: false });
        expect(recordEditorMounts).toBe(mounts + 1);
        expect(recordEditorValue).toBe('{name = "app"}');
    });

    it("reports the validation error with the edit", async () => {
        await render({ variable: { properties: { ...variable.properties, type: { value: "int" } } } });
        await act(async () => textArea.onTextChange("abc"));
        expect(onValueChange.mock.calls[0][2]).toBe("Enter a valid integer value for int.");
    });
});
