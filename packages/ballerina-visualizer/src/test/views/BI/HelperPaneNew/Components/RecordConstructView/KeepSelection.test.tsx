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

// A model read from an existing value must keep an absent required field absent, so editing another field does not
// write it with an empty value; a model built for a new record still starts with its required fields selected.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

import { TypeField } from "@wso2/ballerina-core";

jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    keywords: [] as string[],
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/optionality-utils"),
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/source-name-utils"),
}));

jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    Button: ({ children, onClick }: any) => <button onClick={onClick}>{children}</button>,
    Codicon: (): null => null,
    Dropdown: (): null => null,
    Tooltip: ({ children }: any) => <>{children}</>,
    Typography: ({ children, className }: any) => <span className={className}>{children}</span>,
    ThemeColors: new Proxy({}, { get: () => "#000" }),
}));

jest.mock("@vscode/webview-ui-toolkit/react", () => ({
    __esModule: true,
    VSCodeCheckbox: ({ checked, disabled, onClick }: any) => (
        <input type="checkbox" readOnly checked={!!checked} disabled={!!disabled} onClick={onClick} />
    ),
}));

import { ParameterBranch } from "../../../../../../views/BI/HelperPaneNew/Components/RecordConstructView/ParameterBranch";
import { KeepSelectionContext } from "../../../../../../views/BI/HelperPaneNew/Components/RecordConstructView/KeepSelectionContext";

declare global {
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// `Pet` opened on `{photoUrls: ["a"]}`: `name` is required but absent.
function petFields(): TypeField[] {
    return [
        { name: "photoUrls", typeName: "string", optional: false, defaultable: false, selected: true,
            value: "[\"a\"]" } as TypeField,
        { name: "name", typeName: "string", optional: false, defaultable: false, selected: false } as TypeField,
    ];
}

describe("Required fields in the record construct view", () => {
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

    function render(fields: TypeField[], keepSelection: boolean, onChange: () => void = () => undefined) {
        act(() => {
            root.render(
                <KeepSelectionContext.Provider value={keepSelection}>
                    <ParameterBranch parameters={fields} depth={1} onChange={onChange} />
                </KeepSelectionContext.Provider>
            );
        });
    }

    function checkboxes(): HTMLInputElement[] {
        return Array.from(container.querySelectorAll("input[type=checkbox]"));
    }

    it("keeps an absent required field absent when the model was read from a value", () => {
        const fields = petFields();
        render(fields, true);

        expect(fields[1].selected).toBe(false);
        const [photoUrls, name] = checkboxes();
        expect(photoUrls.checked).toBe(true);
        expect(photoUrls.disabled).toBe(true);
        expect(name.checked).toBe(false);
        expect(name.disabled).toBe(false);
    });

    it("lets the user add an absent required field, which then stays", () => {
        const fields = petFields();
        const onChange = jest.fn();
        render(fields, true, onChange);

        act(() => checkboxes()[1].click());
        expect(fields[1].selected).toBe(true);
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(checkboxes()[1].disabled).toBe(true);
    });

    it("still selects every required field for a new record", () => {
        const fields = petFields();
        render(fields, false);

        expect(fields[1].selected).toBe(true);
        expect(checkboxes()[1].checked).toBe(true);
        expect(checkboxes()[1].disabled).toBe(true);
    });
});
