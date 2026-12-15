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

// L2: inline type forms in the GraphQL designer's type panel. A type form's field that names a missing type asks the
// designer for an inline form through `getNewTypeCreateForm(fieldIndex, typeName)`; the rule and corpus are shared with
// the other hosts and live beside FormTypeEditor (see ../BI/TypeEditor/inlineTypeForms.ts).

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

// The core barrel pulls in ESM-only LS transport modules that jest cannot load; only these values are used.
jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    EVENT_TYPE: { OPEN_VIEW: "OPEN_VIEW" },
    MACHINE_VIEW: { BIServiceConfigView: "BIServiceConfigView" },
    toDisplayPath: (path: string) => path,
}));

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

// The diagram canvas hands over its type-edit callback, which opens a type's form in the designer's type panel.
let capturedOnTypeEdit: ((typeId: string) => Promise<void>) | undefined;
jest.mock("@wso2/type-diagram", () => ({
    __esModule: true,
    TypeDiagram: ({ onTypeEdit }: any): null => {
        capturedOnTypeEdit = onTypeEdit;
        return null;
    },
}));

jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    Button: ({ children, ...rest }: any) => <button {...rest}>{children}</button>,
    Codicon: (): null => null,
    Icon: (): null => null,
    ProgressRing: (): null => null,
    ThemeColors: { PRIMARY: "#000", ON_SURFACE: "#000" },
    Typography: ({ children }: any) => <span>{children}</span>,
    View: ({ children }: any) => <div>{children}</div>,
    ViewContent: ({ children }: any) => <div>{children}</div>,
}));
jest.mock("@wso2/ballerina-side-panel", () => ({
    __esModule: true,
    PanelContainer: ({ children, show }: any) => (show ? <div>{children}</div> : null),
}));
jest.mock("@wso2/type-editor", () => {
    const react = require("react");
    return { __esModule: true, EditorContext: react.createContext({}) };
});
jest.mock("../../../components/TopNavigationBar", () => ({ __esModule: true, TopNavigationBar: (): null => null }));
jest.mock("../../../components/TitleBar", () => ({ __esModule: true, TitleBar: (): null => null }));
// A modal shows its title, so the test can tell an inline form's modal from any other.
jest.mock("../../../components/Modal", () => ({
    __esModule: true,
    default: ({ children, title, openState }: any) =>
        openState ? <div data-testid="nested-type-modal" data-title={title}>{children}</div> : null,
}));
jest.mock("../../../views/BI/Forms/FlowNodeForm", () => ({
    __esModule: true,
    BreadcrumbContainer: ({ children }: any) => <div>{children}</div>,
    BreadcrumbItem: ({ children }: any) => <span data-testid="crumb">{children}</span>,
    BreadcrumbSeparator: ({ children }: any) => <span>{children}</span>,
}));
// Every type form shows the name of the type it was given; the newest one's callback nests a form from inside it.
let capturedNewestGetNewTypeCreateForm: ((fieldIndex?: number, typeName?: string) => void) | undefined;
jest.mock("../../../views/BI/TypeEditor", () => ({
    __esModule: true,
    FormTypeEditor: ({ type, getNewTypeCreateForm }: any) => {
        capturedNewestGetNewTypeCreateForm = getNewTypeCreateForm;
        return <div data-testid="type-form" data-name={type?.name ?? ""} />;
    },
}));

// The designer reads its model through react-query; the test hands it one record type to open.
const graphqlModel = {
    type: { name: "Query", codedata: { node: "CLASS" } },
    refs: [{ name: "Book", codedata: { node: "RECORD" }, members: [] as unknown[] }],
};
jest.mock("@tanstack/react-query", () => ({
    __esModule: true,
    keepPreviousData: (previous: unknown): unknown => previous,
    useQuery: (): Record<string, unknown> => ({ data: graphqlModel, isLoading: false, isPlaceholderData: false, isFetching: false, error: null }),
    useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
jest.mock("../../../views/GraphQLDiagram/GraphqlServiceEditor", () => ({ __esModule: true, GraphqlServiceEditor: (): null => null }));
jest.mock("../../../views/GraphQLDiagram/ObjectViewer", () => ({ __esModule: true, GraphqlObjectViewer: (): null => null }));
jest.mock("../../../views/GraphQLDiagram/RequestContext/RequestContextPanel", () => ({
    __esModule: true,
    RequestContextPanel: (): null => null,
}));
jest.mock("../../../views/GraphQLDiagram/RequestContext/useGraphqlContext", () => ({
    __esModule: true,
    GRAPHQL_CONTEXT_QUERY_KEY: "graphqlContext",
    useGraphqlContext: (): Record<string, unknown> => ({ data: undefined, isLoading: false, isPlaceholderData: false }),
}));

import { TestRpcContext } from "../../rpcHarness";
import { expectInlineFormsFollowRequests, inlineTypeFormSequences, settle } from "../BI/TypeEditor/inlineTypeForms";
import { GraphQLDiagram } from "../../../views/GraphQLDiagram/index";

(global as any).IS_REACT_ACT_ENVIRONMENT = true;

const rpcClient = {
    getVisualizerLocation: jest.fn(async () => ({ metadata: { recordFilePath: "/p/types.bal" } })),
    getBIDiagramRpcClient: () => ({ getTypes: jest.fn(async () => ({ types: [] as unknown[] })) }),
    getCommonRpcClient: () => ({ executeCommand: jest.fn(), showErrorMessage: jest.fn() }),
    onProjectContentUpdated: jest.fn(() => (): void => undefined),
};

describe("GraphQLDiagram inline type forms (issue-494)", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        capturedOnTypeEdit = undefined;
        capturedNewestGetNewTypeCreateForm = undefined;
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it.each(inlineTypeFormSequences)("seeds each inline form with the requested name: $name", async ({ requests }) => {
        await act(async () => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient }}>
                    <GraphQLDiagram
                        projectPath="/p"
                        filePath="/p/service.bal"
                        position={{ startLine: 0, startColumn: 0, endLine: 10, endColumn: 1 }}
                        serviceIdentifier="/graphql"
                    />
                </TestRpcContext.Provider>
            );
        });
        await settle();
        // Open a type's form in the type panel; its fields are where an inline form is asked for.
        expect(capturedOnTypeEdit).toBeDefined();
        await act(async () => capturedOnTypeEdit("Book"));
        await settle();

        await expectInlineFormsFollowRequests(container, requests, "", () => capturedNewestGetNewTypeCreateForm);
    });
});
