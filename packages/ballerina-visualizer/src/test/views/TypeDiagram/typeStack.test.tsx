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

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});
jest.mock("@wso2/ballerina-core", () => ({ EVENT_TYPE: {}, MACHINE_VIEW: {} }));
jest.mock("@wso2/type-diagram", () => ({ TypeDiagram: (): null => null }));
jest.mock("@wso2/ui-toolkit", () => {
    const passThrough = ({ children }: any) => children ?? null;
    return { Button: passThrough, Codicon: passThrough, ProgressRing: passThrough, View: passThrough, ViewContent: passThrough, ThemeColors: {} };
});
jest.mock("@wso2/ballerina-side-panel", () => ({ PanelContainer: ({ show, children }: any) => (show ? children : null) }));
jest.mock("@wso2/type-editor", () => require("../../typeEditorProbe").typeEditorModule);
jest.mock("../../../views/BI/TypeEditor", () => require("../../typeEditorProbe"));
jest.mock("../../../components/TopNavigationBar", () => ({ TopNavigationBar: (): null => null }));
jest.mock("../../../components/TitleBar", () => ({ TitleBar: (): null => null }));
jest.mock("../../../views/TypeDiagram/NodeSelectorView/NodeSelector", () => ({ NodeSelector: (): null => null }));
jest.mock("../../../views/BI/Forms/FlowNodeForm", () => ({
    BreadcrumbContainer: ({ children }: any) => children,
    BreadcrumbItem: ({ children }: any) => children,
    BreadcrumbSeparator: ({ children }: any) => children,
}));
jest.mock("../../../components/Modal", () => ({
    __esModule: true,
    default: ({ openState, children }: any) => (openState ? children : null),
}));

import { TestRpcContext } from "../../rpcHarness";
import { TypeDiagram } from "../../../views/TypeDiagram";
import { level, record, resetProbe } from "../../typeEditorProbe";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rpcClient = {
    getCommonRpcClient: () => ({ executeCommand: jest.fn() }),
    getVisualizerLocation: () => Promise.resolve({ metadata: { recordFilePath: "types.bal" } }),
    onProjectContentUpdated: () => (): void => undefined,
    getBIDiagramRpcClient: () => ({ getTypes: () => Promise.resolve({ types: [] as unknown[] }) }),
};

let root: Root;

beforeEach(async () => {
    resetProbe();
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
        root.render(
            <TestRpcContext.Provider value={{ rpcClient }}>
                <TypeDiagram addType projectPath="/project" />
            </TestRpcContext.Provider>
        );
    });
});

afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
});

// The side panel's editor writes its draft on every edit, as the type creator tab does.
function editRoot(type: any) {
    act(() => level(0).context.replaceTop({ type, isDirty: true }));
}

function openNested(from: number, name: string) {
    act(() => level(from).props.getNewTypeCreateForm(0, name));
}

async function save(index: number, type: any) {
    await act(async () => {
        await level(index).props.onTypeChange(type);
        level(index).props.onSaveType(type);
    });
}

describe("TypeDiagram type popups", () => {
    it("opens a nested popup with the name typed in the field", () => {
        editRoot(record("Shelf", "Box"));
        openNested(0, "Box");
        expect(level(1).props.type.name).toBe("Box");
        expect(level(1).props.type.members).toEqual([]);
    });

    it("keeps the nested popup on its own type while the side panel writes its draft", () => {
        const shelf = record("Shelf", "Box");
        editRoot(shelf);
        openNested(0, "Box");
        editRoot(shelf);
        expect(level(1).props.type.name).toBe("Box");
        expect(level(1).props.type.members).toEqual([]);
    });

    it("keeps each nested popup on its own type, two levels deep", () => {
        editRoot(record("Shelf", "Box"));
        openNested(0, "Box");
        act(() => level(1).context.replaceTop({ type: record("Box", "Lid"), isDirty: true }));
        openNested(1, "Lid");
        expect(level(1).props.type.name).toBe("Box");
        expect(level(2).props.type.name).toBe("Lid");
    });

    it("gives a nested type to the side panel's field and reloads the panel's types", async () => {
        const shelf = record("Shelf", "Box");
        editRoot(shelf);
        openNested(0, "Box");
        expect(level(0).props.refetchTypes).toBe(false);
        // Renamed in its popup, so the field takes the saved name, not the one typed in it.
        const crate = record("Crate", "int");
        act(() => level(1).context.replaceTop({ type: crate, isDirty: true }));
        await save(1, crate);
        expect(level(1)).toBeUndefined();
        expect(level(0)).toBeDefined();
        expect(shelf.members[0].type).toBe("Crate");
        expect(level(0).props.refetchTypes).toBe(true);
    });

    it("reloads the types of the popup below when a popup two levels deep saves", async () => {
        editRoot(record("Shelf", "Box"));
        openNested(0, "Box");
        act(() => level(1).context.replaceTop({ type: record("Box", "Lid"), isDirty: true }));
        openNested(1, "Lid");
        expect(level(1).props.refetchTypes).toBe(false);
        await save(2, record("Lid", "int"));
        expect(level(2)).toBeUndefined();
        expect(level(1).props.refetchTypes).toBe(true);
    });

    it("keeps the side panel on its type when a nested type is renamed", async () => {
        editRoot(record("Shelf", "Box"));
        openNested(0, "Box");
        await act(async () => {
            await level(1).props.onTypeChange(record("Box2", "int"), true);
        });
        expect(level(0)).toBeDefined();
        expect(level(1)).toBeDefined();
    });

    it("loads the side panel's types when it opens", () => {
        expect(level(0).props.refetchTypes).toBe(true);
    });
});
