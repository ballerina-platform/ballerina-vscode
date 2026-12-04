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
jest.mock("@wso2/ballerina-core", () => ({ EVENT_TYPE: {}, MACHINE_VIEW: {}, toDisplayPath: (path: string) => path }));
let mockDiagramProps: any;
jest.mock("@wso2/type-diagram", () => ({
    TypeDiagram: (props: any): null => {
        mockDiagramProps = props;
        return null;
    },
}));
jest.mock("@wso2/ui-toolkit", () => {
    const passThrough = ({ children }: any) => children ?? null;
    return {
        Button: passThrough, ProgressRing: passThrough, View: passThrough, ViewContent: passThrough,
        Typography: passThrough, Icon: passThrough, ThemeColors: {},
    };
});
jest.mock("@wso2/ballerina-side-panel", () => ({ PanelContainer: ({ show, children }: any) => (show ? children : null) }));
const BOOK = {
    name: "Book",
    editable: true,
    metadata: { label: "", description: "" },
    codedata: { node: "RECORD" },
    properties: {},
    members: [] as unknown[],
    includes: [] as string[],
};
jest.mock("@tanstack/react-query", () => ({
    keepPreviousData: undefined as unknown,
    useQueryClient: () => ({ invalidateQueries: jest.fn() }),
    useQuery: (): Record<string, unknown> => ({
        data: { type: { name: "/graphql" }, refs: [BOOK] },
        isLoading: false,
        isPlaceholderData: false,
        isFetching: false,
        error: null,
    }),
}));
jest.mock("@wso2/type-editor", () => require("../../typeEditorProbe").typeEditorModule);
jest.mock("../../../views/BI/TypeEditor", () => require("../../typeEditorProbe"));
jest.mock("../../../components/TopNavigationBar", () => ({ TopNavigationBar: (): null => null }));
jest.mock("../../../components/TitleBar", () => ({ TitleBar: (): null => null }));
jest.mock("../../../views/GraphQLDiagram/GraphqlServiceEditor", () => ({ GraphqlServiceEditor: (): null => null }));
jest.mock("../../../views/GraphQLDiagram/ObjectViewer", () => ({ GraphqlObjectViewer: (): null => null }));
jest.mock("../../../views/GraphQLDiagram/RequestContext/RequestContextPanel", () => ({ RequestContextPanel: (): null => null }));
jest.mock("../../../views/GraphQLDiagram/RequestContext/useGraphqlContext", () => ({
    GRAPHQL_CONTEXT_QUERY_KEY: "context",
    useGraphqlContext: (): Record<string, unknown> => ({ data: undefined, isLoading: false, isPlaceholderData: false }),
}));
jest.mock("../../../views/BI/PackageOverview/utils", () => ({ useProjectContentRefresh: (): void => undefined }));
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
import { GraphQLDiagram } from "../../../views/GraphQLDiagram";
import { level, record, resetProbe } from "../../typeEditorProbe";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;

beforeEach(async () => {
    resetProbe();
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => {
        root.render(
            <TestRpcContext.Provider value={{ rpcClient: {} }}>
                <GraphQLDiagram projectPath="/project" filePath="main.bal" position={{ startLine: 8, startColumn: 0, endLine: 20, endColumn: 1 }} serviceIdentifier="/graphql" />
            </TestRpcContext.Provider>
        );
    });
    // Clicking the Book node opens its editor in the side panel.
    await act(async () => {
        await mockDiagramProps.onTypeEdit("Book");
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

function openNested(from: number, fieldIndex: number, name: string) {
    act(() => level(from).props.getNewTypeCreateForm(fieldIndex, name));
}

async function save(index: number, type: any) {
    await act(async () => {
        await level(index).props.onTypeChange(type);
        level(index).props.onSaveType(type);
    });
}

describe("GraphQLDiagram type popups", () => {
    it("opens a nested popup with the name typed in the field", () => {
        openNested(0, 0, "Author");
        expect(level(1).props.type.name).toBe("Author");
    });

    it("keeps each nested popup on its own type, two levels deep", () => {
        editRoot(record("Book", "Author"));
        openNested(0, 0, "Author");
        act(() => level(1).context.replaceTop({ type: record("Author", "Address"), isDirty: true }));
        openNested(1, 0, "Address");
        expect(level(1).props.type.name).toBe("Author");
        expect(level(2).props.type.name).toBe("Address");
    });

    it("keeps the type's editor open and gives it the nested type when the nested popup saves", async () => {
        const book = record("Book", "Author");
        editRoot(book);
        openNested(0, 0, "Author");
        expect(level(0).props.refetchTypes).toBe(false);
        // Renamed in its popup, so the field takes the saved name, not the one typed in it.
        const writer = record("Writer", "string");
        act(() => level(1).context.replaceTop({ type: writer, isDirty: true }));
        await save(1, writer);
        expect(level(1)).toBeUndefined();
        expect(level(0)).toBeDefined();
        expect(book.members[0].type).toBe("Writer");
        expect(level(0).props.refetchTypes).toBe(true);
    });

    it("reloads the types of the popup below when a popup two levels deep saves", async () => {
        editRoot(record("Book", "Author"));
        openNested(0, 0, "Author");
        act(() => level(1).context.replaceTop({ type: record("Author", "Address"), isDirty: true }));
        openNested(1, 0, "Address");
        expect(level(1).props.refetchTypes).toBe(false);
        await save(2, record("Address", "string"));
        expect(level(2)).toBeUndefined();
        expect(level(1).props.refetchTypes).toBe(true);
    });

    it("closes the type's editor when the type itself saves", async () => {
        await save(0, record("Book", "string"));
        expect(level(0)).toBeUndefined();
    });
});
