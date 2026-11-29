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
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    ActionButtons: ({ primaryButton }: any) => <button data-testid="save" onClick={primaryButton.onClick}>{primaryButton.text}</button>,
    TextField: ({ label, value, onChange }: any) => <input aria-label={label} value={value ?? ""} onChange={onChange} />,
    Divider: (): null => null,
    ProgressIndicator: (): null => null,
    SidePanelBody: ({ children }: any) => <div>{children}</div>,
    Typography: ({ children }: any) => <div>{children}</div>,
}));
jest.mock("../../../../../../views/BI/ServiceDesigner/Forms/FunctionForm/Parameters/Parameters", () => ({ Parameters: (): null => null }));
jest.mock("../../../../../../views/BI/ServiceDesigner/components/ReadonlyField", () => ({ ReadonlyField: (): null => null }));
jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/form-property-utils"));
jest.mock("../../../../../../views/BI/Forms/form-assist/PartsFormAssist", () => ({
    __esModule: true,
    PartsFormAssist: (): null => null,
    AssistedField: ({ children }: any) => <>{children}</>,
    useEndOfFileLocation: (): undefined => undefined,
}));
jest.mock("@wso2/ballerina-side-panel", () => ({ useAssistSource: jest.fn() }));

import { FunctionForm } from "../../../../../../views/BI/ServiceDesigner/Forms/FunctionForm/index";

const property = (value: string) => ({ value, editable: true, enabled: true, types: [{ fieldType: "TYPE", selected: true }] });
const model = { name: property("greeting"), returnType: property("string"), parameters: [] } as any;

describe("FunctionForm", () => {
    let container: HTMLDivElement;
    let root: Root;
    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });
    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it("keeps a typed return type, spaces included, and saves it trimmed", () => {
        const onSave = jest.fn();
        act(() => root.render(<FunctionForm model={model} filePath="main.bal" onSave={onSave} onClose={jest.fn()} />));
        const input = container.querySelector<HTMLInputElement>("input[aria-label='Return Type']")!;
        const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        act(() => {
            setValue.call(input, "record {| int id; |} ");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(input.value).toBe("record {| int id; |} ");
        act(() => container.querySelector<HTMLButtonElement>("[data-testid='save']")!.click());
        expect(onSave.mock.calls[0][0].returnType.value).toBe("record {| int id; |}");
    });
});
