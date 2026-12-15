/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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


// L2: an editor dialog (one that minimizes back to its form) closes on Escape, as an expanded editor does.

import React from "react";
import { Root, createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

jest.mock("../../../Context", () => ({ useVisualizerContext: () => ({ setShowOverlay: jest.fn() }) }));
jest.mock("@wso2/ui-toolkit", () => {
    const React = require("react");
    return {
        Icon: (): null => null, Divider: (): null => null, Tooltip: ({ children }: any) => children,
        ThemeColors: new Proxy({}, { get: () => "#000" }),
        Typography: ({ children }: any) => React.createElement("span", null, children),
        Button: ({ children, onClick }: any) => React.createElement("button", { onClick }, children),
    };
});
jest.mock("@wso2/ballerina-side-panel/lib/components/editors/MultiModeExpressionEditor/ChipExpressionEditor/components/FloatingButtonIcons",
    () => ({ MinimizeIcon: (): null => null }));
jest.mock("@wso2/ballerina-side-panel", () => {
    const React = require("react");
    return { HeaderButton: ({ children, onClick, ...rest }: any) => React.createElement("button", { onClick, "aria-label": rest["aria-label"] }, children) };
});

import DynamicModal from "../../../components/Modal";

describe("DynamicModal", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement("div");
        container.id = "visualizer-container";
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const escape = (target: EventTarget = document.body, used = false) => act(() => {
        const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
        if (used) {
            event.preventDefault();
        }
        target.dispatchEvent(event);
    });

    const dialog = (title: string, setOpenState: (open: boolean) => void, editor = true, children?: React.ReactNode) => (
        <DynamicModal title={title} anchorRef={undefined} openState={true} setOpenState={setOpenState}
            closeButtonIcon={editor ? "minimize" : "close"}>
            <div data-testid={`${title}-body`} tabIndex={-1}>{children}</div>
        </DynamicModal>
    );

    it("minimizes an editor dialog on Escape", () => {
        const setOpenState = jest.fn();
        act(() => root.render(dialog("Config", setOpenState)));
        escape();
        expect(setOpenState).toHaveBeenCalledWith(false);
    });

    it("leaves an Escape a control inside already used, and a dialog that is no editor", () => {
        const editor = jest.fn();
        const plain = jest.fn();
        act(() => root.render(<>{dialog("Config", editor)}{dialog("Create Type", plain, false)}</>));
        escape(document.body, true);
        expect(editor).not.toHaveBeenCalled();
        escape(container.querySelector("[data-testid='Create Type-body']")!);
        expect(plain).not.toHaveBeenCalled();
    });

    it("minimizes only the editor dialog on top", () => {
        const outer = jest.fn();
        const inner = jest.fn();
        act(() => root.render(dialog("Config", outer)));
        act(() => root.render(dialog("Config", outer, true, dialog("Auth", inner))));
        escape(container.querySelector("[data-testid='Auth-body']")!);
        expect(inner).toHaveBeenCalledWith(false);
        expect(outer).not.toHaveBeenCalled();
    });
});
