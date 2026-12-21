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

// A host that saves an edit and reloads the saved value into the same form hands the form fields holding the value
// the user typed. Once the form has submitted that value, it must then read as unedited: the extension asks before
// leaving a form it was told holds unsaved changes, so a form still reporting the edit as unsaved blocked opening the
// saved HTTP service from the project explorer (wso2/product-integrator#3164). An edit the user has not saved still
// counts as unsaved, and still reaches the host as edited, across a refresh (wso2/product-integrator#938).

import React from "react";
import { act, fireEvent, render } from "@testing-library/react";
import type { FormField } from "../components/Form/types";

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("./rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

import { TestRpcContext } from "./rpcHarness";
import { Form } from "../components/Form";

const basePath = (value: string): FormField =>
    ({
        key: "basePath",
        label: "Base Path",
        type: "SERVICE_PATH",
        value,
        optional: false,
        editable: true,
        enabled: true,
        hidden: false,
        documentation: "",
        types: [{ fieldType: "SERVICE_PATH", selected: true }],
    } as unknown as FormField);

describe("Form — a host reloading what it saved", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const settle = async () => {
        await act(async () => {
            jest.advanceTimersByTime(300);
        });
    };

    function setUp(onSubmit: jest.Mock = jest.fn()) {
        const formDirtyDidChange = jest.fn();
        const rpcClient = { getBIDiagramRpcClient: () => ({ formDirtyDidChange }) };
        const props = {
            submitText: "Save",
            onSubmit,
            targetLineRange: { startLine: { line: 0, offset: 0 }, endLine: { line: 0, offset: 0 } },
            fileName: "main.bal",
        };
        const view = (fields: FormField[]) => (
            <TestRpcContext.Provider value={{ rpcClient }}>
                <Form formFields={fields} {...props} />
            </TestRpcContext.Provider>
        );
        const rendered = render(view([basePath("/sample")]));
        const input = () => rendered.container.querySelector("vscode-text-field") as HTMLInputElement;
        // The web component's own input event, with the value the user typed
        const type = async (value: string) => {
            Object.defineProperty(input(), "value", { value, writable: true, configurable: true });
            await act(async () => {
                fireEvent.input(input());
            });
        };
        const lastReportedDirty = () => formDirtyDidChange.mock.calls.at(-1)?.[0]?.isDirty;
        return { ...rendered, view, input, type, lastReportedDirty };
    }

    const clickSave = async (container: HTMLElement) => {
        const save = Array.from(container.querySelectorAll("vscode-button"))
            .find((button) => button.textContent?.trim() === "Save") as HTMLElement;
        await act(async () => {
            fireEvent.click(save);
        });
        await settle();
    };

    it("INVARIANT: keeps an unsaved edit unsaved across a refresh", async () => {
        const { rerender, view, type, lastReportedDirty } = setUp();
        await settle();
        await type("/editedSample1");
        await settle();
        expect(lastReportedDirty()).toBe(true);

        // A diagnostics answer hands the form fields holding the value the user typed
        rerender(view([basePath("/editedSample1")]));
        await settle();
        expect(lastReportedDirty()).toBe(true);
    });

    it("INVARIANT: reads as unedited once the host reloads what the form submitted", async () => {
        const { rerender, view, type, input, container, lastReportedDirty } = setUp();
        await settle();
        await type("/editedSample1");
        await settle();
        await clickSave(container);

        // The host saved the edit and hands the form the saved service
        rerender(view([basePath("/editedSample1")]));
        await settle();
        expect(input().value).toBe("/editedSample1");
        expect(lastReportedDirty()).toBe(false);
    });

    it("INVARIANT: hands an unsaved edit to the host as edited after a refresh", async () => {
        const onSubmit = jest.fn();
        const { rerender, view, type, container } = setUp(onSubmit);
        await settle();
        await type("/editedSample1");
        await settle();

        // A diagnostics answer hands the form fields holding the value the user typed
        rerender(view([basePath("/editedSample1")]));
        await settle();
        // The field's own change event as Save is clicked, carrying the same value
        await type("/editedSample1");
        await settle();

        await clickSave(container);
        expect(onSubmit).toHaveBeenCalledTimes(1);
        const [data, dirtyFields] = onSubmit.mock.calls[0];
        expect(data.basePath).toBe("/editedSample1");
        expect(dirtyFields).toHaveProperty("basePath", true);
    });
});
