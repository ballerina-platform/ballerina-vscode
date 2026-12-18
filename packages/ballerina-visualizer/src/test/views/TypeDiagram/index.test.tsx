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

// L2: TypeDiagram model-fetch behaviour. The type model is fetched asynchronously and
// re-fetched whenever the visualizer location changes, so two fetches can be in flight at
// once. `getComponentModel` must ignore an older response that lands after a newer one,
// and must always clear the loading state - including when there is nothing to fetch.
// Both failure modes (a stale model flashing in, a progress ring that never goes away)
// are easy to miss by hand, so they are pinned here.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

// The core barrel pulls in ESM-only LS transport modules that jest cannot load; only two
// enum-like values are used here.
jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    EVENT_TYPE: { OPEN_VIEW: "OPEN_VIEW", UPDATE_PROJECT_LOCATION: "UPDATE_PROJECT_LOCATION" },
    MACHINE_VIEW: { BIServiceClassDesigner: "BIServiceClassDesigner" },
}));

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

// Heavy children are irrelevant to fetch ordering; stub them so the test stays in jsdom
// with no diagram canvas, no type editor and no VSCode.
// The stub also hands the method-open callback to the test, which drives it the way a click on a class method would.
// It also hands over the type-edit callback, which a node's Edit menu item calls.
let capturedOnFunctionOpen: ((node: any, func: any) => Promise<void>) | undefined;
let capturedOnTypeEdit: ((typeId: string) => Promise<void>) | undefined;
jest.mock("@wso2/type-diagram", () => ({
    __esModule: true,
    TypeDiagram: ({ typeModel, onTypeDelete, onFunctionOpen, onTypeEdit }: any) => {
        capturedOnFunctionOpen = onFunctionOpen;
        capturedOnTypeEdit = onTypeEdit;
        return (
            <div data-testid="type-model" onClick={() => onTypeDelete(typeModel[0].name)}>
                {(typeModel ?? []).map((t: any) => t.name).join(",")}
            </div>
        );
    },
}));
// Keep the refresh debounce out of the test's way unless a test is about it.
let mockDebounceMs = 0;
jest.mock("../../../views/BI/diagramRefreshDebounce", () => ({
    __esModule: true,
    get DIAGRAM_REFRESH_DEBOUNCE_MS() { return mockDebounceMs; },
}));

jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    Button: ({ children, ...rest }: any) => <button {...rest}>{children}</button>,
    Codicon: (): null => null,
    ProgressRing: () => <div data-testid="progress-ring" />,
    ThemeColors: { PRIMARY: "#000", ON_SURFACE: "#000" },
    View: ({ children }: any) => <div>{children}</div>,
    ViewContent: ({ children }: any) => <div>{children}</div>,
}));
// The stub exposes whether the type creator panel is shown and its title, and hands its close callback to the test.
let capturedOnPanelClose: (() => void) | undefined;
jest.mock("@wso2/ballerina-side-panel", () => ({
    __esModule: true,
    PanelContainer: ({ children, show, onClose, title }: any) => {
        capturedOnPanelClose = onClose;
        return <div data-testid="type-creator-panel" data-show={String(!!show)} data-title={title}>{children}</div>;
    },
}));
jest.mock("@wso2/type-editor", () => {
    const react = require("react");
    return { __esModule: true, EditorContext: react.createContext({}) };
});
jest.mock("../../../components/TopNavigationBar", () => ({ __esModule: true, TopNavigationBar: (): null => null }));
jest.mock("../../../components/TitleBar", () => ({ __esModule: true, TitleBar: (): null => null }));
// A nested inline type form renders in a modal; the stub marks each one, with its title, so the test can count them.
jest.mock("../../../components/Modal", () => ({
    __esModule: true,
    default: ({ children, title }: any) => <div data-testid="nested-type-modal" data-title={title}>{children}</div>,
}));
// The stub hands the main form's callback for creating an inline type to the test, which nests a form with it. The
// main form also shows a number per mount, so the test can tell a fresh form from one that kept its draft. An inline
// form shows the name of the type it was given, and the newest form's callback nests a form from inside it.
let capturedGetNewTypeCreateForm: ((fieldIndex?: number, typeName?: string) => void) | undefined;
let capturedNewestGetNewTypeCreateForm: ((fieldIndex?: number, typeName?: string) => void) | undefined;
let formMounts = 0;
jest.mock("../../../views/BI/TypeEditor", () => {
    const react = require("react");
    return {
        __esModule: true,
        FormTypeEditor: ({ type, isPopupTypeForm, getNewTypeCreateForm }: any) => {
            const [mount] = react.useState(() => ++formMounts);
            capturedNewestGetNewTypeCreateForm = getNewTypeCreateForm;
            if (isPopupTypeForm) {
                return <div data-testid="nested-type-form" data-name={type?.name ?? ""} />;
            }
            capturedGetNewTypeCreateForm = getNewTypeCreateForm;
            return <div data-testid="main-type-form" data-mount={mount} />;
        },
    };
});
jest.mock("../../../views/TypeDiagram/NodeSelectorView/NodeSelector", () => ({ __esModule: true, NodeSelector: (): null => null }));
jest.mock("../../../views/BI/Forms/FlowNodeForm", () => ({
    __esModule: true,
    BreadcrumbContainer: ({ children }: any) => <div>{children}</div>,
    BreadcrumbItem: ({ children }: any) => <span data-testid="crumb">{children}</span>,
    BreadcrumbSeparator: ({ children }: any) => <span>{children}</span>,
}));

import { TestRpcContext } from "../../rpcHarness";
import issue1496 from "./fixtures/issue-1496.json";
import { expectInlineFormsFollowRequests, inlineTypeFormSequences, settle } from "../BI/TypeEditor/inlineTypeForms";
import { TypeDiagram } from "../../../views/TypeDiagram/index";

(global as any).IS_REACT_ACT_ENVIRONMENT = true;

function makeRpc(recordFilePath: string | null = "/p/types.bal") {
    const pending: Array<{ resolve: (names: string[]) => void; reject: (error: Error) => void }> = [];
    const listeners: Array<(state: boolean) => void> = [];
    const getTypes = jest.fn(
        () =>
            new Promise((resolve, reject) => {
                pending.push({
                    resolve: (names) => resolve({ types: names.map((name) => ({ name })) }),
                    reject,
                });
            })
    );

    const deleteType = jest.fn(async () => ({}));

    const rpcClient = {
        getVisualizerLocation: jest.fn(async () => ({ metadata: recordFilePath ? { recordFilePath } : {} })),
        getBIDiagramRpcClient: () => ({ getTypes, deleteType }),
        getCommonRpcClient: () => ({ executeCommand: jest.fn(), showErrorMessage: jest.fn() }),
        onProjectContentUpdated: jest.fn((cb: (state: boolean) => void) => {
            listeners.push(cb);
            return (): void => undefined;
        }),
    };

    return { rpcClient, getTypes, deleteType, pending, listeners };
}

describe("TypeDiagram model fetching", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        mockDebounceMs = 0;
    });

    const renderDiagram = async (projectPath: string, rpcClient: any) => {
        await act(async () => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient }}>
                    <TypeDiagram projectPath={projectPath} />
                </TestRpcContext.Provider>
            );
        });
    };

    const settle = async () => {
        for (let i = 0; i < 5; i++) {
            await act(async () => undefined);
        }
    };

    // Poll the observable condition rather than sleeping for a fixed interval: the refresh
    // is debounced, so any fixed wait is either flaky or slower than it needs to be.
    const waitFor = async (condition: () => boolean, description: string) => {
        for (let i = 0; i < 50; i++) {
            if (condition()) {
                return;
            }
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 0));
            });
        }
        throw new Error(`Timed out waiting for ${description}`);
    };

    const renderedModel = () => container.querySelector('[data-testid="type-model"]');
    const progressRing = () => container.querySelector('[data-testid="progress-ring"]');

    it("ignores a stale response that resolves after a newer request completed", async () => {
        const { rpcClient, getTypes, pending } = makeRpc();

        await renderDiagram("/a", rpcClient);
        await settle();
        expect(getTypes).toHaveBeenCalledTimes(1);

        // A second fetch starts (the location changed) while the first is still in flight.
        await renderDiagram("/b", rpcClient);
        await settle();
        expect(getTypes).toHaveBeenCalledTimes(2);

        // The newer request completes first, then the older one comes back late.
        await act(async () => pending[1].resolve(["Newer"]));
        await act(async () => pending[0].resolve(["Stale"]));
        await settle();

        expect(renderedModel()?.textContent).toBe("Newer");
    });

    it("refreshes against the current location when the project content changes", async () => {
        const { rpcClient, getTypes, pending, listeners } = makeRpc();

        await renderDiagram("/a", rpcClient);
        await settle();
        await act(async () => pending[0].resolve(["First"]));
        await settle();
        expect(getTypes).toHaveBeenCalledTimes(1);

        // The debounced refresh must run the CURRENT getComponentModel. A closure captured
        // on the first render still sees `visualizerLocation` as undefined and silently
        // bails out, so a second fetch never happens.
        await act(async () => listeners.forEach((cb) => cb(true)));
        await waitFor(() => getTypes.mock.calls.length === 2, "the debounced refresh to re-fetch");

        expect(getTypes).toHaveBeenCalledTimes(2);
    });

    it("clears the loading state when the location has no types file", async () => {
        const { rpcClient, getTypes } = makeRpc(null);

        await renderDiagram("/a", rpcClient);
        await settle();

        // Nothing can be fetched, but the diagram must still leave the progress ring.
        expect(getTypes).not.toHaveBeenCalled();
        expect(progressRing()).toBeNull();
        expect(renderedModel()).not.toBeNull();
    });

    it("clears the loading state when the fetch fails", async () => {
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const { rpcClient, pending } = makeRpc();

        await renderDiagram("/a", rpcClient);
        await settle();
        expect(progressRing()).not.toBeNull();

        await act(async () => pending[0].reject(new Error("getTypes failed")));
        await settle();

        // A rejected fetch must leave the progress ring too, not hang on it forever.
        expect(progressRing()).toBeNull();
        consoleError.mockRestore();
    });

    it("keeps the current diagram on screen while a refresh is in flight", async () => {
        const { rpcClient, pending, listeners } = makeRpc();

        await renderDiagram("/a", rpcClient);
        await settle();
        await act(async () => pending[0].resolve(["First"]));
        await settle();

        await act(async () => listeners.forEach((cb) => cb(true)));
        await waitFor(() => pending.length === 2, "the refresh to start");

        expect(progressRing()).toBeNull();
        expect(renderedModel()?.textContent).toBe("First");
    });

    it("re-fetches as soon as its own delete is applied, without waiting for the refresh debounce", async () => {
        mockDebounceMs = 60_000;
        const { rpcClient, getTypes, deleteType, pending, listeners } = makeRpc();

        await renderDiagram("/a", rpcClient);
        await settle();
        await act(async () => pending[0].resolve(["First"]));
        await settle();

        await act(async () => {
            renderedModel()!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
            listeners.forEach((cb) => cb(true));
        });
        await settle();

        expect(deleteType).toHaveBeenCalledTimes(1);
        expect(getTypes).toHaveBeenCalledTimes(2);
    });
});

// L2: opening a class method from the type diagram. The type model has no method ranges, so the method is looked up
// in the class model: a found method opens its flow diagram, a missing one falls back to the class designer, and an
// LS error or a rejected call is reported instead of being mistaken for "not found" or escaping as a rejection.
describe("TypeDiagram class method open", () => {
    let container: HTMLDivElement;
    let root: Root;

    const range = (start: number, end: number) => ({
        fileName: "conn.bal",
        startLine: { line: start, offset: 0 },
        endLine: { line: end, offset: 1 },
    });
    const serviceClass = { name: "TcpEchoService", codedata: { node: "CLASS", lineRange: range(10, 30) } };
    const onBytes = { name: "onBytes", kind: "REMOTE", qualifiers: ["REMOTE"] };

    function makeMethodRpc(getServiceClassModel: jest.Mock) {
        const openView = jest.fn(async (): Promise<void> => undefined);
        const rpcClient = {
            getVisualizerLocation: jest.fn(async () => ({ metadata: { recordFilePath: "/p/types.bal" } })),
            getBIDiagramRpcClient: () => ({
                getTypes: jest.fn(async () => ({ types: [serviceClass] })),
                getServiceClassModel,
            }),
            getVisualizerRpcClient: () => ({
                openView,
                joinProjectPath: jest.fn(async ({ segments }: any) => ({ filePath: `/p/${segments[0]}` })),
            }),
            getCommonRpcClient: () => ({ executeCommand: jest.fn(), showErrorMessage: jest.fn() }),
            onProjectContentUpdated: jest.fn(() => (): void => undefined),
        };
        return { rpcClient, openView };
    }

    beforeEach(() => {
        capturedOnFunctionOpen = undefined;
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const renderAndOpen = async (rpcClient: any, node: any = serviceClass) => {
        await act(async () => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient }}>
                    <TypeDiagram projectPath="/p" />
                </TestRpcContext.Provider>
            );
        });
        for (let i = 0; i < 5; i++) {
            await act(async () => undefined);
        }
        expect(capturedOnFunctionOpen).toBeDefined();
        await act(async () => capturedOnFunctionOpen(node, onBytes));
    };

    it("opens the flow diagram of a method found in the class model", async () => {
        const { rpcClient, openView } = makeMethodRpc(jest.fn(async () => ({
            model: { functions: [{ name: { value: "onBytes" }, codedata: { lineRange: range(14, 18) } }] },
        })));

        await renderAndOpen(rpcClient);

        expect(openView).toHaveBeenCalledTimes(1);
        expect(openView).toHaveBeenCalledWith(expect.objectContaining({
            location: expect.objectContaining({
                identifier: "onBytes",
                documentUri: "/p/conn.bal",
                position: { startLine: 14, startColumn: 0, endLine: 18, endColumn: 1 },
            }),
        }));
    });

    it("falls back to the class designer when the method is not in the class model", async () => {
        const { rpcClient, openView } = makeMethodRpc(jest.fn(async () => ({ model: { functions: [] as unknown[] } })));

        await renderAndOpen(rpcClient);

        expect(openView).toHaveBeenCalledTimes(1);
        expect(openView).toHaveBeenCalledWith(expect.objectContaining({
            location: expect.objectContaining({ view: "BIServiceClassDesigner" }),
        }));
    });

    it("reports an LS error instead of falling back", async () => {
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const { rpcClient, openView } = makeMethodRpc(jest.fn(async () => ({ errorMsg: "class not found" })));

        await renderAndOpen(rpcClient);

        expect(openView).not.toHaveBeenCalled();
        expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("class not found"));
        consoleError.mockRestore();
    });

    it("reports a rejected call rather than letting it escape", async () => {
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const { rpcClient, openView } = makeMethodRpc(jest.fn(async () => {
            throw new Error("LS unavailable");
        }));

        await renderAndOpen(rpcClient);

        expect(openView).not.toHaveBeenCalled();
        expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("onBytes"), expect.any(Error));
        consoleError.mockRestore();
    });

    it("does nothing for a class without a source range", async () => {
        const getServiceClassModel = jest.fn();
        const { rpcClient, openView } = makeMethodRpc(getServiceClassModel);

        await renderAndOpen(rpcClient, { ...serviceClass, codedata: { node: "CLASS" } });

        expect(getServiceClassModel).not.toHaveBeenCalled();
        expect(openView).not.toHaveBeenCalled();
    });
});

// L2: opening the type creator on request. A request arrives as `addType` with a request id. Closing the creator does
// not clear `addType` in the extension, and a re-render can carry a request that was already handled, so the view must
// act on each request once. The rule, checked after every step of every sequence in the fixtures:
//   - a render that carries a request (`addType`) whose id the view has not seen opens a fresh New Type form, in place
//     of a type being edited, a New Type draft or a nested inline type form. An id the view has seen, as on Back to an earlier entry,
//     is not a new request.
//   - any other render leaves the panel as it was
//   - closing the panel closes it, editing a type opens that type's edit form, and nesting adds an inline type form
type RequestStep =
    | { render: { addType?: boolean; addTypeRequestId?: number } }
    | { close: boolean }
    | { editType: string }
    | { nestType: boolean };

const requestSequences: Array<{ name: string; steps: RequestStep[] }> = issue1496.sequences;

describe("TypeDiagram add type request (issue-1496)", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        capturedOnPanelClose = undefined;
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

    const panel = () => container.querySelector('[data-testid="type-creator-panel"]');
    // A closed panel keeps its last title and form here, so they only count while the panel is shown. In the app a
    // closed panel unmounts its form.
    const panelState = () => {
        const shown = panel()?.getAttribute("data-show") === "true";
        return {
            shown,
            title: shown ? panel()?.getAttribute("data-title") : undefined,
            nested: container.querySelectorAll('[data-testid="nested-type-modal"]').length,
            formMount: shown ? container.querySelector('[data-testid="main-type-form"]')?.getAttribute("data-mount") : undefined,
        };
    };

    const settle = async () => {
        for (let i = 0; i < 5; i++) {
            await act(async () => undefined);
        }
    };

    it.each(requestSequences)("follows the request rule for $name", async ({ steps }) => {
        const { rpcClient, pending } = makeRpc();
        let resolved = 0;
        let lastRequest: string | undefined;
        const seenRequestIds = new Set<number>();

        for (const [index, step] of steps.entries()) {
            const before = panelState();
            const at = `step ${index + 1} (${JSON.stringify(step)})`;

            if ("render" in step) {
                const { addType, addTypeRequestId } = step.render;
                await act(async () => {
                    root.render(
                        <TestRpcContext.Provider value={{ rpcClient }}>
                            <TypeDiagram projectPath="/p" addType={addType} addTypeRequestId={addTypeRequestId} />
                        </TestRpcContext.Provider>
                    );
                });
                await settle();
                // The type model the diagram fetched, so that a later step can edit a type in it
                while (resolved < pending.length) {
                    await act(async () => pending[resolved++].resolve(["Customer"]));
                }
                await settle();

                // A request without an id is new when it differs from the last render, as on the view's first render
                const request = JSON.stringify([addType, addTypeRequestId]);
                const isNewRequest = addType && (addTypeRequestId === undefined
                    ? request !== lastRequest
                    : !seenRequestIds.has(addTypeRequestId));
                lastRequest = request;
                if (addType && addTypeRequestId !== undefined) {
                    seenRequestIds.add(addTypeRequestId);
                }
                if (isNewRequest) {
                    const { formMount, ...state } = panelState();
                    expect({ at, ...state }).toEqual({ at, shown: true, title: "New Type", nested: 0 });
                    expect({ at, freshForm: formMount !== before.formMount }).toEqual({ at, freshForm: true });
                } else {
                    expect({ at, ...panelState() }).toEqual({ at, ...before });
                }
            } else if ("close" in step) {
                expect(capturedOnPanelClose).toBeDefined();
                await act(async () => capturedOnPanelClose());
                expect({ at, shown: panelState().shown }).toEqual({ at, shown: false });
            } else if ("nestType" in step) {
                expect(capturedGetNewTypeCreateForm).toBeDefined();
                await act(async () => capturedGetNewTypeCreateForm(0));
                expect({ at, shown: panelState().shown, nested: panelState().nested })
                    .toEqual({ at, shown: true, nested: before.nested + 1 });
            } else {
                expect(capturedOnTypeEdit).toBeDefined();
                await act(async () => capturedOnTypeEdit(step.editType));
                await settle();
                expect({ at, shown: panelState().shown }).toEqual({ at, shown: true });
                expect(panelState().title).toMatch(/^Edit Type/);
            }
        }
    });
});

// The rule and corpus live beside FormTypeEditor, whose `getNewTypeCreateForm` contract they pin; see inlineTypeForms.ts.
describe("TypeDiagram inline type forms (issue-494)", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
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
        const { rpcClient } = makeRpc();
        await act(async () => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient }}>
                    <TypeDiagram projectPath="/p" addType={true} addTypeRequestId={1} />
                </TestRpcContext.Provider>
            );
        });
        await settle();

        await expectInlineFormsFollowRequests(container, requests, "", () => capturedNewestGetNewTypeCreateForm);
    });
});
