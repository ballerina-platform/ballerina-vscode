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

// How the name field shows an error: a message under it, or an outline with the message on hover
// (wso2/product-integrator#3139).

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Type } from "@wso2/ballerina-core";

jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/source-name-utils"),
    getGraphqlNameError: (): undefined => undefined,
}));

// No language server: the field's own (debounced) check never comes back, so only the errors a test passes are shown.
jest.mock("@wso2/ballerina-rpc-client", () => ({
    useRpcContext: () => ({ rpcClient: { getVisualizerLocation: () => new Promise(() => undefined) } }),
}));

// The toolkit's field and tooltip, reduced to what the name field hands them.
jest.mock("@wso2/ui-toolkit/lib/components/TextField/TextField", () => {
    const mockReact = jest.requireActual("react");
    return {
        TextField: mockReact.forwardRef((props: any, _ref: unknown) =>
            mockReact.createElement(
                "div",
                null,
                mockReact.createElement("input", {
                    "data-testid": props["data-testid"],
                    value: props.value,
                    onChange: props.onChange,
                    onFocus: props.onFocus,
                    style: props.textFieldSx,
                }),
                props.errorMsg ? mockReact.createElement("span", { "data-testid": "banner" }, props.errorMsg) : null
            )),
    };
});
jest.mock("@wso2/ui-toolkit/lib/components/Tooltip/Tooltip", () => {
    const mockReact = jest.requireActual("react");
    return {
        Tooltip: ({ content, children }: { content?: string; children: React.ReactNode }) =>
            mockReact.createElement("div", { "data-testid": "tooltip", "data-content": content ?? "" }, children),
    };
});

import { IdentifierField } from "../../TypeEditor/IdentifierField";

const rootType = { name: "T" } as Type;
const ERROR_BORDER = "var(--vscode-inputValidation-errorBorder)";

const input = () => screen.getByTestId("identifier-field") as HTMLInputElement;
const border = () => input().style.getPropertyValue("--dropdown-border");
const focusBorder = () => input().style.getPropertyValue("--focus-border");
const banner = () => screen.queryByTestId("banner")?.textContent ?? null;
const tooltip = () => screen.getByTestId("tooltip").getAttribute("data-content");

describe("IdentifierField", () => {
    it("has no outline, message or tooltip without an error", () => {
        render(<IdentifierField value="name1" onChange={jest.fn()} rootType={rootType} />);
        expect(border()).toBe("");
        expect(banner()).toBeNull();
        expect(tooltip()).toBe("");
    });

    it("outlines the field and shows a hint only on hover", () => {
        render(<IdentifierField value="name1" onChange={jest.fn()} rootType={rootType} errorHint="clash" />);
        expect(border()).toBe(ERROR_BORDER);
        // Focused, the field stays red rather than taking the focus colour.
        expect(focusBorder()).toBe(ERROR_BORDER);
        expect(banner()).toBeNull();
        expect(tooltip()).toBe("clash");
    });

    it("outlines the field and shows a message under it, with no tooltip repeating it", () => {
        render(<IdentifierField value="name1" onChange={jest.fn()} rootType={rootType} errorMsg="clash" />);
        expect(border()).toBe(ERROR_BORDER);
        expect(banner()).toBe("clash");
        expect(tooltip()).toBe("");
    });

    it("keeps the same field when its error moves between hint and message, so it keeps focus", () => {
        const { rerender } = render(<IdentifierField value="name1" onChange={jest.fn()} rootType={rootType} errorHint="clash" />);
        const before = input();
        rerender(<IdentifierField value="name1" onChange={jest.fn()} rootType={rootType} errorMsg="clash" />);
        expect(input()).toBe(before);
        rerender(<IdentifierField value="name1" onChange={jest.fn()} rootType={rootType} />);
        expect(input()).toBe(before);
        expect(border()).toBe("");
    });

    it("tells the parent when it takes focus", () => {
        const onFocus = jest.fn();
        render(<IdentifierField value="name1" onChange={jest.fn()} rootType={rootType} onFocus={onFocus} />);
        fireEvent.focus(input());
        expect(onFocus).toHaveBeenCalledTimes(1);
    });
});
