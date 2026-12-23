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

// L2: the Edit form tells the view a variable's new name only when the rename was applied, so the view moves
// that variable's unsaved value to it, and hands on what went wrong, as it closes either way. The language server can apply a rename and still report a problem,
// e.g. a syntax error elsewhere in Config.toml: that is a rename all the same.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

jest.mock("@wso2/ballerina-core", () => ({ __esModule: true, EVENT_TYPE: {}, MACHINE_VIEW: {} }));

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

jest.mock("@wso2/ballerina-side-panel", () => ({
    __esModule: true,
    PanelContainer: ({ children }: any) => <>{children}</>,
}));

// The form hands its submit handler to the test.
let submit: (data: any) => Promise<void>;
jest.mock("../../../../../views/BI/Forms/FlowNodeForm", () => ({
    __esModule: true,
    default: (props: any): null => { submit = props.onSubmit; return null; },
}));

// The form's JSX relies on a global React, which the webview build provides.
(globalThis as any).React = React;

import { TestRpcContext } from "../../../../rpcHarness";
import { EditForm } from "../../../../../views/BI/Configurables/EditConfigurableVariables";

declare global {
    // eslint-disable-next-line no-var
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const variable: any = { properties: { variable: { value: "apiKey" } }, codedata: {} };
const renamed: any = { properties: { variable: { value: "token", modified: true } } };

describe("EditForm rename", () => {
    let container: HTMLDivElement;
    let root: Root;

    const submitWith = async (response: unknown) => {
        const onSubmit = jest.fn();
        const rpcClient = { getBIDiagramRpcClient: () => ({ updateConfigVariablesV2: () => Promise.resolve(response) }) };
        act(() => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient } as any}>
                    <EditForm isOpen variable={variable} title="Edit" filename="config.bal" packageName="p" moduleName=""
                        onClose={() => undefined} onSubmit={onSubmit} />
                </TestRpcContext.Provider>
            );
        });
        await act(async () => { await submit(renamed); });
        return onSubmit;
    };

    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it("reports the new name when the rename was applied", async () => {
        const onSubmit = await submitWith({ textEdits: { "main.bal": [{}] } });
        expect(onSubmit).toHaveBeenCalledWith("token", {});
    });

    it("reports the new name when the rename was applied with a warning", async () => {
        const onSubmit = await submitWith({ textEdits: { "main.bal": [{}] }, errorMsg: "Config.toml has errors" });
        expect(onSubmit).toHaveBeenCalledWith("token", { error: "Config.toml has errors" });
    });

    it("reports no name when the update was refused", async () => {
        const onSubmit = await submitWith({ textEdits: {}, errorMsg: "Could not update" });
        expect(onSubmit).toHaveBeenCalledWith(undefined, { error: "Could not update" });
    });

    it("INVARIANT: hands on an update that reached Config.toml in the editor but not the disk, with its files", async () => {
        const onSubmit = await submitWith({
            textEdits: { "main.bal": [{}], "/ws/Config.toml": [{}] },
            saveErrorMsg: "Config.toml could not be saved.",
        });
        expect(onSubmit).toHaveBeenCalledWith("token", {
            error: "Config.toml could not be saved.",
            unsavedTomlPaths: ["/ws/Config.toml"],
        });
    });
});
