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

// L2: a connector search that fails in the language server (it answers with an errorMsg and no
// categories) or never answers must leave the Add Connection list up and say it could not load, not
// crash the popup into the error screen.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

let mockSearch: jest.Mock;
// The listener the popup registers for project content updates; a test calls it to simulate a file save.
let mockProjectContentUpdated: (state: boolean) => void;

jest.mock("@wso2/ballerina-core", () => ({ __esModule: true }));
jest.mock("@wso2/ballerina-core/lib/rpc-types/platform-ext/interfaces", () => ({ __esModule: true, DEVANT_PLATFORM: "devant" }));
// One client for every render, as the real context provides: the component's effects depend on it.
const mockRpcClient = {
    getBIDiagramRpcClient: () => ({ search: (...args: unknown[]) => mockSearch(...args) }),
    onProjectContentUpdated: (listener: (state: boolean) => void): void => {
        mockProjectContentUpdated = listener;
    },
};
jest.mock("@wso2/ballerina-rpc-client", () => ({
    __esModule: true,
    useRpcContext: () => ({ rpcClient: mockRpcClient }),
}));
jest.mock("@wso2/ui-toolkit", () => {
    const Nothing = (): null => null;
    return {
        __esModule: true,
        ThemeColors: new Proxy({}, { get: () => "#000" }),
        Codicon: Nothing,
        Icon: Nothing,
        ProgressRing: () => <span>loading</span>,
        Typography: ({ children }: any) => <p>{children}</p>,
    };
});
jest.mock("@wso2/bi-diagram", () => ({ __esModule: true, ConnectorIcon: (): null => null }));
jest.mock("@vscode/webview-ui-toolkit/react", () => ({ __esModule: true, VSCodeLink: (): null => null }));
jest.mock("../../../../../components/ButtonCard", () => ({
    __esModule: true,
    default: ({ title }: { title: string }) => <button>{title}</button>,
}));
jest.mock("../../../../../views/BI/Connection/AddConnectionPopup/styles", () => {
    const Box = ({ children }: any) => <div>{children}</div>;
    const StyledSearchBox = ({ value, onChange }: any) => (
        <input aria-label="search" value={value} onChange={(e) => onChange(e.target.value)} />
    );
    return new Proxy({ __esModule: true, StyledSearchBox }, { get: (target: any, key) => (key in target ? target[key] : Box) });
});
jest.mock("../../../../../views/styles", () => ({ __esModule: true, BodyTinyInfo: ({ children }: any) => <p>{children}</p> }));
jest.mock("../../../../../views/BI/Connection/AddConnectionPopup/index", () => ({ __esModule: true }));
jest.mock("../../../../../providers/platform-ext-ctx-provider", () => ({
    __esModule: true,
    usePlatformExtContext: (): Record<string, unknown> => ({ platformExtState: undefined }),
    useCloudName: () => "WSO2 Cloud",
}));
jest.mock("../../../../../providers/cloud-project", () => ({ __esModule: true, hasCloudProject: () => false }));
jest.mock("../../../../../views/BI/Connection/DevantConnections/CloudAccessNotice", () => ({
    __esModule: true,
    CloudAccessNotice: (): null => null,
    isCloudAccessMissing: () => false,
    useCloudAccessRefresh: (): void => undefined,
}));
jest.mock("../../../../../views/BI/Connection/DevantLegacyConnections/DevantSignInIntro", () => ({
    __esModule: true,
    DevantSignInIntro: (): null => null,
}));
jest.mock("../../../../../views/BI/Connection/DevantLegacyConnections/utils", () => ({
    __esModule: true,
    hasDevantProject: () => false,
}));

import { AddConnectionPopupContent } from "../../../../../views/BI/Connection/AddConnectionPopup/AddConnectionPopupContent";
import issue3128 from "./fixtures/issue-3128.json";

declare global {
    // eslint-disable-next-line no-var
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SEARCH_FAILED = "Couldn't load connectors.";

const httpCategory = {
    metadata: { label: "Network", description: "" },
    items: [{ metadata: { label: "HTTP", description: "" }, codedata: { org: "ballerina", module: "http" } }],
};

describe("AddConnectionPopupContent", () => {
    let container: HTMLDivElement | undefined;
    let root: Root | undefined;

    const unmount = () => {
        if (root) {
            act(() => root.unmount());
            container.remove();
            root = undefined;
        }
    };

    // Opens a fresh popup. Both its initial fetch and its (debounced) empty search ask the language server.
    const shownFor = async (answer: (request?: any) => Promise<unknown>) => {
        unmount();
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        mockSearch = jest.fn(answer);
        await act(async () => {
            root.render(
                <AddConnectionPopupContent
                    fileName="/ws/shop/connections.bal"
                    projectPath="/ws/shop"
                    onNavigateToOverview={() => undefined}
                    handleSelectConnector={() => undefined}
                />
            );
        });
        await act(async () => {
            jest.advanceTimersByTime(1500);
        });
        // Let the debounced search's answer settle.
        await act(async () => {
            await Promise.resolve();
        });
        expect(mockSearch).toHaveBeenCalled();
        return container.textContent;
    };

    beforeEach(() => {
        jest.useFakeTimers();
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "error").mockImplementation(() => undefined);
    });

    afterEach(() => {
        unmount();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it("INVARIANT: a search the language server failed shows a load error instead of crashing", async () => {
        const failures: Array<[string, () => Promise<unknown>]> = [
            ["an errorMsg and no categories (issue-3128)", () => Promise.resolve(issue3128.searchResponse)],
            ["no response", () => Promise.resolve(undefined)],
            ["a rejected request", () => Promise.reject(new Error("connection closed"))],
        ];
        for (const [name, answer] of failures) {
            const text = await shownFor(answer);
            expect({ name, failed: text.includes(SEARCH_FAILED), empty: text.includes("No connectors found.") })
                .toEqual({ name, failed: true, empty: false });
        }
    });

    it("lists the connectors of a successful search", async () => {
        const text = await shownFor(() => Promise.resolve({ categories: [httpCategory] }));
        expect(text).toContain("HTTP");
        expect(text).not.toContain(SEARCH_FAILED);
    });

    it("INVARIANT: a failed repeat search keeps the connectors that already loaded", async () => {
        const failures: Array<[string, () => Promise<unknown>]> = [
            ["an errorMsg and no categories", () => Promise.resolve({ errorMsg: "search timed out" })],
            ["a rejected request", () => Promise.reject(new Error("connection closed"))],
        ];
        for (const [name, fail] of failures) {
            // The initial fetch loads the list; the debounced empty search (it sends a query) then fails.
            const text = await shownFor((request) =>
                request?.queryMap?.q === undefined ? Promise.resolve({ categories: [httpCategory] }) : fail()
            );
            expect(mockSearch.mock.calls.some(([request]) => request?.queryMap?.q !== undefined)).toBe(true);
            expect({ name, listed: text.includes("HTTP"), failed: text.includes(SEARCH_FAILED) })
                .toEqual({ name, listed: true, failed: false });
        }
    });

    it("INVARIANT: an older search answering late does not overwrite a newer search's load error", async () => {
        // The initial fetch is still pending when the newer (delayed) search fails; it then answers with nothing.
        let answerInitialFetch: (response: unknown) => void;
        const initialFetch = new Promise((resolve) => (answerInitialFetch = resolve));
        await shownFor((request) =>
            request?.queryMap?.q === undefined ? initialFetch : Promise.reject(new Error("connection closed"))
        );
        await act(async () => {
            answerInitialFetch({ categories: [] });
            await initialFetch;
        });

        expect({ failed: container.textContent.includes(SEARCH_FAILED), empty: container.textContent.includes("No connectors found.") })
            .toEqual({ failed: true, empty: false });
    });

    it("INVARIANT: an older search finishing does not end the loading of a newer one", async () => {
        // The initial fetch answers only after the delayed empty search (the newest) is sent and still pending.
        let answerInitialFetch: (response: unknown) => void;
        const initialFetch = new Promise((resolve) => (answerInitialFetch = resolve));
        let answerNewestSearch: (response: unknown) => void;
        const newestSearch = new Promise((resolve) => (answerNewestSearch = resolve));
        await shownFor((request) => (request?.queryMap?.q === undefined ? initialFetch : newestSearch));
        await act(async () => {
            answerInitialFetch({ categories: [] });
            await initialFetch;
        });
        expect({ loading: container.textContent.includes("loading"), empty: container.textContent.includes("No connectors found.") })
            .toEqual({ loading: true, empty: false });

        await act(async () => {
            answerNewestSearch({ categories: [httpCategory] });
            await newestSearch;
        });
        expect({ loading: container.textContent.includes("loading"), listed: container.textContent.includes("HTTP") })
            .toEqual({ loading: false, listed: true });
    });

    it("INVARIANT: a failed typed search shows the load error, not the earlier connectors as its matches", async () => {
        // Only the typed search fails; the initial fetch and the delayed empty search load the list.
        await shownFor((request) =>
            request?.queryMap?.q ? Promise.reject(new Error("connection closed")) : Promise.resolve({ categories: [httpCategory] })
        );
        expect(container.textContent).toContain("HTTP");

        const input = container.querySelector("input");
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "kafka");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => {
            jest.advanceTimersByTime(1500);
        });
        await act(async () => {
            await Promise.resolve();
        });

        expect(mockSearch.mock.calls.some(([request]) => request?.queryMap?.q === "kafka")).toBe(true);
        expect({ listed: container.textContent.includes("HTTP"), failed: container.textContent.includes(SEARCH_FAILED) })
            .toEqual({ listed: false, failed: true });
    });

    it("INVARIANT: a project refresh during a typed search keeps that search's matches", async () => {
        // The typed search is still pending when a file save refreshes the list; both then get the kafka matches.
        const kafkaCategory = {
            metadata: { label: "Messaging", description: "" },
            items: [{ metadata: { label: "Kafka", description: "" }, codedata: { org: "ballerinax", module: "kafka" } }],
        };
        let answerKafkaSearch: (response: unknown) => void;
        const kafkaSearch = new Promise((resolve) => (answerKafkaSearch = resolve));
        await shownFor((request) =>
            request?.queryMap?.q === "kafka" ? kafkaSearch : Promise.resolve({ categories: [httpCategory] })
        );
        expect(container.textContent).toContain("HTTP");

        const input = container.querySelector("input");
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "kafka");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => {
            jest.advanceTimersByTime(1500);
        });
        const kafkaSearchesBeforeRefresh = mockSearch.mock.calls.filter(([request]) => request?.queryMap?.q === "kafka").length;
        await act(async () => {
            mockProjectContentUpdated(true);
            await Promise.resolve();
        });
        expect(mockSearch.mock.calls.filter(([request]) => request?.queryMap?.q === "kafka").length)
            .toBe(kafkaSearchesBeforeRefresh + 1);
        await act(async () => {
            answerKafkaSearch({ categories: [kafkaCategory] });
            await kafkaSearch;
        });

        expect({ kafka: container.textContent.includes("Kafka"), http: container.textContent.includes("HTTP") })
            .toEqual({ kafka: true, http: false });
    });
});
