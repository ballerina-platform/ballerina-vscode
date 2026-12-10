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

// L2: inline type forms opened from a type form's field. When a field's type names a type that does not exist, its
// helper offers "Add Type: <name>" and asks the host for an inline form through `FormTypeEditor`'s
// `getNewTypeCreateForm(fieldIndex, typeName)`, the contract this file pins (hence its place beside `FormTypeEditor`).
// The rule, checked in the Types view, the GraphQL designer and the entry point type creator after every request in the
// fixture (FlowNodeForm and ArtifactForm seed the name too, through `getDefaultValue` and `defaultType`, but are too
// heavy to render here):
//   - the newest inline form opens with the name the field asked for, or the host's own default when none was asked
//     (an empty name counts as none: the helper sends one for text that is not a type name)
//   - its breadcrumb names every inline form open so far, in order, as "NewType" when a form has no name yet

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

// The core barrel pulls in ESM-only LS transport modules that jest cannot load; only these values are used.
jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    EVENT_TYPE: { OPEN_VIEW: "OPEN_VIEW", UPDATE_PROJECT_LOCATION: "UPDATE_PROJECT_LOCATION" },
    MACHINE_VIEW: { BIServiceClassDesigner: "BIServiceClassDesigner", BIServiceConfigView: "BIServiceConfigView" },
    toDisplayPath: (path: string) => path,
}));

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

// The diagram canvas hands over its type-edit callback, which opens a type's form in the GraphQL designer.
let capturedOnTypeEdit: ((typeId: string) => Promise<void>) | undefined;
jest.mock("@wso2/type-diagram", () => ({
    __esModule: true,
    TypeDiagram: ({ onTypeEdit }: any): null => {
        capturedOnTypeEdit = onTypeEdit;
        return null;
    },
}));
jest.mock("../../../../views/BI/diagramRefreshDebounce", () => ({ __esModule: true, DIAGRAM_REFRESH_DEBOUNCE_MS: 0 }));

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
jest.mock("../../../../components/TopNavigationBar", () => ({ __esModule: true, TopNavigationBar: (): null => null }));
jest.mock("../../../../components/TitleBar", () => ({ __esModule: true, TitleBar: (): null => null }));
jest.mock("../../../../views/TypeDiagram/NodeSelectorView/NodeSelector", () => ({
    __esModule: true,
    NodeSelector: (): null => null,
}));
// A modal shows its title, so the test can tell an inline form's modal from the host's own.
jest.mock("../../../../components/Modal", () => ({
    __esModule: true,
    default: ({ children, title, openState }: any) =>
        openState ? <div data-testid="modal" data-title={title}>{children}</div> : null,
}));
jest.mock("../../../../views/BI/Forms/FlowNodeForm", () => ({
    __esModule: true,
    BreadcrumbContainer: ({ children }: any) => <div>{children}</div>,
    BreadcrumbItem: ({ children }: any) => <span data-testid="crumb">{children}</span>,
    BreadcrumbSeparator: ({ children }: any) => <span>{children}</span>,
}));
// Every type form shows the name of the type it was given, and hands over the host's callback for nesting a form.
let capturedGetNewTypeCreateForm: ((fieldIndex?: number, typeName?: string) => void) | undefined;
jest.mock("../../../../views/BI/TypeEditor", () => ({
    __esModule: true,
    FormTypeEditor: ({ type, getNewTypeCreateForm }: any) => {
        capturedGetNewTypeCreateForm = getNewTypeCreateForm;
        return <div data-testid="type-form" data-name={type?.name ?? ""} />;
    },
}));

// The GraphQL designer reads its model through react-query; the test hands it one record type to open.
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
jest.mock("../../../../views/GraphQLDiagram/GraphqlServiceEditor", () => ({ __esModule: true, GraphqlServiceEditor: (): null => null }));
jest.mock("../../../../views/GraphQLDiagram/ObjectViewer", () => ({ __esModule: true, GraphqlObjectViewer: (): null => null }));
jest.mock("../../../../views/GraphQLDiagram/RequestContext/RequestContextPanel", () => ({
    __esModule: true,
    RequestContextPanel: (): null => null,
}));
jest.mock("../../../../views/GraphQLDiagram/RequestContext/useGraphqlContext", () => ({
    __esModule: true,
    GRAPHQL_CONTEXT_QUERY_KEY: "graphqlContext",
    useGraphqlContext: (): Record<string, unknown> => ({ data: undefined, isLoading: false, isPlaceholderData: false }),
}));

import { TestRpcContext } from "../../../rpcHarness";
import issue494 from "./fixtures/issue-494.json";
import { TypeDiagram } from "../../../../views/TypeDiagram/index";
import { GraphQLDiagram } from "../../../../views/GraphQLDiagram/index";
import { EntryPointTypeCreator } from "../../../../components/EntryPointTypeCreator/index";

(global as any).IS_REACT_ACT_ENVIRONMENT = true;

type NestRequest = { fieldIndex: number; typeName?: string };
const sequences: Array<{ name: string; requests: NestRequest[] }> = issue494.sequences;

const INLINE_FORM_TITLE = "Create New Type";

const rpcClient = {
    getVisualizerLocation: jest.fn(async () => ({ metadata: { recordFilePath: "/p/types.bal" } })),
    getBIDiagramRpcClient: () => ({ getTypes: jest.fn(async () => ({ types: [] as unknown[] })) }),
    getCommonRpcClient: () => ({ executeCommand: jest.fn(), showErrorMessage: jest.fn() }),
    onProjectContentUpdated: jest.fn(() => (): void => undefined),
};

const settle = async () => {
    for (let i = 0; i < 5; i++) {
        await act(async () => undefined);
    }
};

// Each host renders with the type form that nests inline forms already open. `defaultName` is the name a host gives an
// inline form when the field asked for none.
const hosts: Array<{ name: string; defaultName: string; open: (root: Root) => Promise<void> }> = [
    {
        name: "Types view",
        defaultName: "",
        open: async (root) => {
            await act(async () => {
                root.render(
                    <TestRpcContext.Provider value={{ rpcClient }}>
                        <TypeDiagram projectPath="/p" addType={true} addTypeRequestId={1} />
                    </TestRpcContext.Provider>
                );
            });
            await settle();
        },
    },
    {
        name: "GraphQL designer",
        defaultName: "",
        open: async (root) => {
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
            expect(capturedOnTypeEdit).toBeDefined();
            await act(async () => capturedOnTypeEdit("Book"));
            await settle();
        },
    },
    {
        name: "entry point type creator",
        defaultName: "NewType",
        open: async (root) => {
            await act(async () => {
                root.render(
                    <TestRpcContext.Provider value={{ rpcClient }}>
                        <EntryPointTypeCreator
                            isOpen={true}
                            onClose={jest.fn()}
                            onTypeCreate={jest.fn()}
                            modalTitle="Define Payload"
                            initialTypeName="Payload"
                        />
                    </TestRpcContext.Provider>
                );
            });
            await settle();
        },
    },
];

describe.each(hosts)("inline type forms in the $name (issue-494)", ({ defaultName, open }) => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        capturedOnTypeEdit = undefined;
        capturedGetNewTypeCreateForm = undefined;
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const inlineForms = () => [...container.querySelectorAll(`[data-testid="modal"][data-title="${INLINE_FORM_TITLE}"]`)];

    it.each(sequences)("seeds each inline form with the requested name: $name", async ({ requests }) => {
        await open(root);
        expect(inlineForms()).toHaveLength(0);

        const expectedNames: string[] = [];
        for (const [index, request] of requests.entries()) {
            const at = `request ${index + 1} (${JSON.stringify(request)})`;
            expect(capturedGetNewTypeCreateForm).toBeDefined();
            await act(async () => capturedGetNewTypeCreateForm(request.fieldIndex, request.typeName));
            await settle();
            expectedNames.push(request.typeName || defaultName);

            const forms = inlineForms();
            const newest = forms[forms.length - 1];
            expect({
                at,
                open: forms.length,
                name: newest?.querySelector('[data-testid="type-form"]')?.getAttribute("data-name"),
                breadcrumb: [...(newest?.querySelectorAll('[data-testid="crumb"]') ?? [])].map((crumb) => crumb.textContent),
            }).toEqual({
                at,
                open: index + 1,
                name: expectedNames[index],
                breadcrumb: expectedNames.map((name) => name || "NewType"),
            });
        }
    });
});
