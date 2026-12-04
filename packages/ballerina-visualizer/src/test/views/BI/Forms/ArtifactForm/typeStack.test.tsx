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
    const h = require("../../../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});
jest.mock("@wso2/ballerina-core", () => ({
    EVENT_TYPE: {},
    TRIGGER_CHARACTERS: [] as string[],
    getPrimaryInputType: (types: any[]) => types?.[0],
}));
let mockFormProps: any;
jest.mock("@wso2/ballerina-side-panel", () => ({
    Form: (props: any): null => {
        mockFormProps = props;
        return null;
    },
    getTypeCompletionSearchText: (value: string) => value,
    isNodeTypeField: () => false,
}));
jest.mock("@wso2/ui-toolkit", () => ({ Overlay: (): null => null, ThemeColors: {} }));
jest.mock("@wso2/type-editor", () => ({ EditorContext: require("react").createContext(undefined) }));
jest.mock("../../../../../views/BI/DataBrowser", () => ({
    DataBrowserScope: ({ children }: any) => children,
    takesExpressions: () => false,
    takesPrompts: () => false,
}));
jest.mock("../../../../../utils/bi", () => ({
    getImportsForFormFields: () => ({}),
    mergeFormImports: (current: any) => current,
    injectHighlightTheme: (): void => undefined,
    updateLineRange: (range: any) => range,
}));
jest.mock("../../../../../utils/type-constraint", () => ({ isTypedescField: () => false }));
let mockTypeHelperProps: any;
jest.mock("../../../../../views/BI/TypeHelper", () => ({
    getTypeHelper: (props: any): null => {
        mockTypeHelperProps = props;
        return null;
    },
}));
// Records what each popup level was given; levels mount in stack order, so the mount order is the level.
const mockLevels = new Map<number, { props: any; context: any }>();
let mockNextLevel = 0;
jest.mock("../../../../../views/BI/TypeEditor", () => {
    const { useContext, useEffect, useRef } = require("react");
    const { EditorContext } = require("@wso2/type-editor");
    return {
        FormTypeEditor: (props: any): null => {
            const ref: { current?: number } = useRef();
            ref.current ??= mockNextLevel++;
            const level = ref.current;
            mockLevels.set(level, { props, context: useContext(EditorContext) });
            useEffect(() => () => { mockLevels.delete(level); }, []);
            return null;
        },
    };
});
jest.mock("../../../../../constants", () => ({ EXPRESSION_EXTRACTION_REGEX: /$^/, TypeHelperContext: {} }));
jest.mock("../../../../../views/BI/HelperPaneNew", () => ({ getHelperPaneNew: (): null => null }));
jest.mock("../../../../../views/BI/HelperPaneNew/Views/RecordConfigModal", () => ({ ConfigureRecordPage: (): null => null }));
jest.mock("../../../../../components/EntryPointTypeCreator", () => ({ EntryPointTypeCreator: (): null => null }));
jest.mock("../../../../../views/BI/Forms/FlowNodeForm", () => ({
    BreadcrumbContainer: ({ children }: any) => children,
    BreadcrumbItem: ({ children }: any) => children,
    BreadcrumbSeparator: ({ children }: any) => children,
}));
jest.mock("../../../../../components/Modal", () => ({
    __esModule: true,
    default: ({ openState, children }: any) => (openState ? children : null),
    MODAL_BACKDROP: "",
}));
jest.mock("../../../../../Context", () => ({
    useModalStack: () => ({ addModal: jest.fn(), closeModal: jest.fn(), popModal: jest.fn() }),
}));
jest.mock("../../../../../views/BI/Forms/form-utils", () => ({}));
jest.mock("../../../../../views/BI/AIChatAgent/agentScope", () => ({ useAssistTarget: () => ({}) }));

import { TestRpcContext } from "../../../../rpcHarness";
import ArtifactForm from "../../../../../views/BI/Forms/ArtifactForm";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const resolved = () => Promise.resolve({});
const rpcClient = {
    onThemeChanged: jest.fn(),
    getVisualizerRpcClient: () => ({ getThemeKind: resolved }),
    getBIDiagramRpcClient: () => ({ formDidOpen: resolved, formDidClose: resolved, getVisibleTypes: () => Promise.resolve([]) }),
};
const LINE_RANGE = { fileName: "tools.bal", startLine: { line: 0, offset: 0 }, endLine: { line: 0, offset: 0 } };

const RETURN_TYPE = { key: "returnType", label: "Return Type", type: "TYPE", types: [{ fieldType: "TYPE" }], value: "" };

const record = (name: string, memberType: string) => ({
    name,
    editable: true,
    metadata: { label: "", description: "" },
    codedata: { node: "RECORD" },
    properties: {},
    members: [{ kind: "FIELD", name: "room", type: memberType, refs: [] as string[] }],
    includes: [] as string[],
});

let root: Root;
let fieldWriter: jest.Mock;

beforeEach(() => {
    mockLevels.clear();
    mockNextLevel = 0;
    fieldWriter = jest.fn();
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
        root.render(
            <TestRpcContext.Provider value={{ rpcClient }}>
                <ArtifactForm fileName="tools.bal" targetLineRange={LINE_RANGE} fields={[RETURN_TYPE] as any} onSubmit={jest.fn()} />
            </TestRpcContext.Provider>
        );
    });
    // The Return Type field's picker offers Create Type, which opens the first popup.
    act(() => {
        mockFormProps.expressionEditor.getTypeHelper(
            "returnType", RETURN_TYPE.types, { current: null }, "", 0, true, fieldWriter, jest.fn(), "default", jest.fn(),
            { current: null }
        );
    });
    act(() => mockTypeHelperProps.onTypeCreate("Booking"));
});

afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = "";
});

const level = (index: number) => mockLevels.get(index);

// The root popup's editor writes its draft on every edit, as the type creator tab does.
function editRoot(memberType: string) {
    act(() => level(0).context.replaceTop({ type: record("Booking", memberType), isDirty: true }));
}

function openNested(name: string) {
    act(() => level(0).props.getNewTypeCreateForm(0, name));
}

describe("ArtifactForm type popups", () => {
    it("opens the first popup with the name typed in the field", () => {
        expect(level(0).props.type.name).toBe("Booking");
    });

    it("opens a nested popup with the type created from a field, and keeps it there while the parent edits", () => {
        editRoot("Room");
        openNested("Room");
        editRoot("Room");
        expect(level(1).props.type.name).toBe("Room");
        expect(level(1).props.type.members).toEqual([]);
        expect(level(0).props.type.name).toBe("Booking");
    });

    it("writes a nested popup's edits to that popup only", () => {
        editRoot("Room");
        openNested("Room");
        act(() => level(1).context.replaceTop({ type: record("Room", "int"), isDirty: true }));
        expect(level(1).props.type.members[0].type).toBe("int");
        expect(level(0).props.type.members[0].type).toBe("Room");
    });

    it("gives a nested type to the parent's field, not to the form's field, and reloads the parent's types", async () => {
        editRoot("Room");
        openNested("Room");
        // Renamed in its popup, so the field takes the saved name, not the one typed in it.
        const suite = record("Suite", "int");
        act(() => level(1).context.replaceTop({ type: suite, isDirty: true }));
        await act(async () => {
            await level(1).props.onTypeChange(suite);
            level(1).props.onSaveType(suite);
        });
        expect(fieldWriter).not.toHaveBeenCalled();
        expect(level(1)).toBeUndefined();
        expect(level(0).props.type.members[0].type).toBe("Suite");
        expect(level(0).props.refetchTypes).toBe(true);
    });

    it("writes the outermost type to the form's field", async () => {
        const booking = record("Booking", "string");
        await act(async () => {
            await level(0).props.onTypeChange(booking);
            level(0).props.onSaveType(booking);
        });
        expect(fieldWriter).toHaveBeenCalledWith("Booking", "Booking".length);
    });
});
