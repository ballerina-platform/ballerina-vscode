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

jest.mock("@wso2/ui-toolkit", () => ({ ThemeColors: {} }));
jest.mock("@wso2/type-editor", () => require("../../typeEditorProbe").typeEditorModule);
jest.mock("../../../views/BI/TypeEditor", () => require("../../typeEditorProbe"));
jest.mock("../../../views/BI/Forms/FlowNodeForm", () => ({
    BreadcrumbContainer: ({ children }: any) => children,
    BreadcrumbItem: ({ children }: any) => children,
    BreadcrumbSeparator: ({ children }: any) => children,
}));
jest.mock("../../../components/Modal", () => ({
    __esModule: true,
    default: ({ openState, children }: any) => (openState ? children : null),
    MODAL_BACKDROP: "",
}));

import { EntryPointTypeCreator } from "../../../components/EntryPointTypeCreator";
import { level, record, resetProbe } from "../../typeEditorProbe";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let onTypeCreate: jest.Mock;
let onClose: jest.Mock;

beforeEach(() => {
    resetProbe();
    onTypeCreate = jest.fn();
    onClose = jest.fn();
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
        root.render(
            <EntryPointTypeCreator isOpen onClose={onClose} onTypeCreate={onTypeCreate} initialTypeName="Payload" modalTitle="Define Payload" />
        );
    });
});

afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
});

function openNested(from: number, name: string) {
    act(() => level(from).props.getNewTypeCreateForm(0, name));
}

async function save(index: number, type: any) {
    await act(async () => {
        await level(index).props.onTypeChange(type);
        level(index).props.onSaveType(type);
    });
}

describe("EntryPointTypeCreator type popups", () => {
    it("opens a nested popup with the name typed in the field", () => {
        openNested(0, "Line");
        expect(level(1).props.type.name).toBe("Line");
    });

    it("keeps each nested popup on its own type, two levels deep", () => {
        openNested(0, "Line");
        openNested(1, "Part");
        act(() => level(2).context.replaceTop({ type: record("Part", "int"), isDirty: true }));
        expect(level(1).props.type.name).toBe("Line");
        expect(level(2).props.type.name).toBe("Part");
        expect(level(2).props.type.members[0].type).toBe("int");
    });

    it("reloads the types of the popup that holds the new type's field", async () => {
        openNested(0, "Line");
        expect(level(0).props.refetchTypes).toBe(false);
        await save(1, record("Line", "string"));
        expect(level(1)).toBeUndefined();
        expect(level(0).props.refetchTypes).toBe(true);
        expect(onTypeCreate).not.toHaveBeenCalled();
    });

    it("keeps the payload popup open when a nested type is renamed", async () => {
        openNested(0, "Line");
        await act(async () => {
            await level(1).props.onTypeChange(record("Line2", "string"), true);
        });
        expect(level(0)).toBeDefined();
        expect(level(1)).toBeDefined();
    });

    it("hands the outermost type to the host and closes", () => {
        const payload = record("Payload", "string");
        act(() => level(0).props.onSaveType(payload));
        expect(onTypeCreate).toHaveBeenCalledWith(payload, undefined);
        expect(onClose).toHaveBeenCalled();
    });
});
