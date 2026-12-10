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

// L2: the configurable value box saves each edit once. The ui-toolkit text area reports both the input and
// the change event through onTextChange, so leaving the box repeats the last value; that repeat must not
// write Config.toml a second time.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

jest.mock("@wso2/ballerina-core", () => ({ __esModule: true, getPrimaryInputType: (): undefined => undefined }));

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
    Button: ({ children }: any) => <button>{children}</button>,
    Codicon: (): null => null,
}));

jest.mock("react-markdown", () => ({ __esModule: true, default: ({ children }: any) => <>{children}</> }));
jest.mock("remark-breaks", () => ({ __esModule: true, default: (): null => null }));
jest.mock("../../../../../views/BI/Configurables/EditConfigurableVariables", () => ({ __esModule: true, default: (): null => null }));
jest.mock("../../../../../views/BI/Configurables/ConfigurableItem/ConfigObjectEditor", () => ({ __esModule: true, default: (): null => null }));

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

    beforeEach(async () => {
        jest.useFakeTimers();
        updateConfigVariablesV2 = jest.fn().mockResolvedValue({});
        const rpcClient = { getBIDiagramRpcClient: () => ({ updateConfigVariablesV2 }) };
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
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
                        onFormSubmit={() => undefined}
                        updateErrorMessage={() => undefined}
                    />
                </TestRpcContext.Provider>
            );
        });
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        jest.useRealTimers();
    });

    const sentValues = () => updateConfigVariablesV2.mock.calls.map(([request]) => request.configVariable.properties.configValue.value);

    it("saves an edit once when the box loses focus after the debounced save", async () => {
        await act(async () => textArea.onTextChange("hello"));
        await act(async () => { jest.advanceTimersByTime(1000); });
        expect(sentValues()).toEqual(['"hello"']);

        // Leaving the box: the change event repeats the value, then blur.
        await act(async () => textArea.onTextChange("hello"));
        await act(async () => textArea.onBlur());
        await act(async () => { jest.advanceTimersByTime(1000); });
        expect(sentValues()).toEqual(['"hello"']);
    });

    it("saves an edit once when the box loses focus before the debounced save", async () => {
        await act(async () => textArea.onTextChange("hello"));
        await act(async () => textArea.onTextChange("hello"));
        await act(async () => textArea.onBlur());
        await act(async () => { jest.advanceTimersByTime(1000); });
        expect(sentValues()).toEqual(['"hello"']);
    });

    it("still saves a new edit", async () => {
        await act(async () => textArea.onTextChange("hello"));
        await act(async () => { jest.advanceTimersByTime(1000); });
        await act(async () => textArea.onTextChange("hello world"));
        await act(async () => { jest.advanceTimersByTime(1000); });
        expect(sentValues()).toEqual(['"hello"', '"hello world"']);
    });
});
