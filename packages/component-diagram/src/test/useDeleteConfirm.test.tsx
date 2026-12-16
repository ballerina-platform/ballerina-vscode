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
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { CDConnection, CDService, LineRange } from "@wso2/ballerina-core";
import { CDComponent, DiagramContext, DiagramContextState } from "../components/DiagramContext";
import { USAGE_CHECK_TIMEOUT_MS, useDeleteConfirm } from "../components/DeleteConfirm/useDeleteConfirm";

const connection: CDConnection = {
    symbol: "weatherClient",
    location: { filePath: "connections.bal", startLine: { line: 2, offset: 0 }, endLine: { line: 2, offset: 70 } },
    scope: "GLOBAL",
    uuid: "weatherClient",
    enableFlowModel: true,
    sortText: "weatherClient",
};

const service: CDService = {
    location: { filePath: "main.bal", startLine: { line: 4, offset: 0 }, endLine: { line: 8, offset: 1 } },
    attachedListeners: ["usedListener"],
    connections: [],
    functions: [],
    remoteFunctions: [],
    resourceFunctions: [],
    absolutePath: "/api",
    type: "http",
    icon: "",
    uuid: "api",
    enableFlowModel: true,
    sortText: "api",
};

const usage: LineRange = { fileName: "functions.bal", startLine: { line: 1, offset: 11 }, endLine: { line: 1, offset: 24 } };

function DeletableNode({ component, label }: { component: CDComponent; label: string }) {
    const { requestDelete, deleteConfirm } = useDeleteConfirm(component, label, "connection-node");
    return (
        <>
            <button onClick={(event) => requestDelete(event.currentTarget)}>menu delete</button>
            {deleteConfirm}
        </>
    );
}

function renderNode(
    verifyComponentDelete?: (component: CDComponent) => Promise<LineRange[]>,
    component: CDComponent = connection,
    label = connection.symbol
) {
    const onDeleteComponent = jest.fn();
    const context = {
        project: { connections: [connection], listeners: [], services: [] },
        expandedNodes: new Set<string>(),
        onDeleteComponent,
        verifyComponentDelete,
    } as unknown as DiagramContextState;
    render(
        <DiagramContext.Provider value={context}>
            <DeletableNode component={component} label={label} />
        </DiagramContext.Provider>
    );
    return { onDeleteComponent };
}

const openConfirm = () => fireEvent.click(screen.getByText("menu delete"));
const confirmButton = () => screen.getByTestId("dm-save-popover-continue-btn");
const cancelButton = () => screen.getByTestId("dm-save-popover-cancel-btn");

describe("useDeleteConfirm", () => {
    test("does not delete before the person confirms, even while usages are being checked", async () => {
        let resolve: (usages: LineRange[]) => void = () => undefined;
        const verify = jest.fn(() => new Promise<LineRange[]>((r) => { resolve = r; }));
        const { onDeleteComponent } = renderNode(verify);

        openConfirm();
        expect(verify).toHaveBeenCalledWith(connection);
        expect(screen.getByText("Checking usages of 'weatherClient'...")).toBeInTheDocument();
        fireEvent.click(confirmButton());
        expect(onDeleteComponent).not.toHaveBeenCalled();

        await act(async () => resolve([]));
        expect(screen.getByText("Are you sure you want to delete 'weatherClient'?")).toBeInTheDocument();
    });

    test("shows the confirm button disabled while usages are being checked, and enabled once they are", async () => {
        let resolve: (usages: LineRange[]) => void = () => undefined;
        renderNode(() => new Promise<LineRange[]>((r) => { resolve = r; }));

        openConfirm();
        expect(confirmButton()).toHaveTextContent("Checking...");
        expect(confirmButton()).toHaveStyle({ pointerEvents: "none", cursor: "not-allowed" });

        await act(async () => resolve([]));
        expect(confirmButton()).toHaveTextContent("Delete");
        expect(confirmButton()).not.toHaveStyle({ pointerEvents: "none" });
    });

    test("asks plainly about a service without checking usages, since nothing can refer to it", () => {
        const verify = jest.fn(() => Promise.resolve([usage]));
        const { onDeleteComponent } = renderNode(verify, service, "/api");

        openConfirm();
        expect(verify).not.toHaveBeenCalled();
        expect(screen.getByText("Are you sure you want to delete '/api'?")).toBeInTheDocument();
        fireEvent.click(confirmButton());

        expect(onDeleteComponent).toHaveBeenCalledWith(service, "connection-node");
    });

    test("warns that a referenced component is in use, and deletes once the person confirms", async () => {
        const { onDeleteComponent } = renderNode(() => Promise.resolve([usage]));

        openConfirm();
        await waitFor(() => expect(screen.getByText(/'weatherClient' is currently in use/)).toBeInTheDocument());
        fireEvent.click(confirmButton());

        expect(onDeleteComponent).toHaveBeenCalledWith(connection, "connection-node");
        expect(screen.queryByTestId("dm-save-popover-continue-btn")).not.toBeInTheDocument();
    });

    test("keeps the component when the person cancels the warning", async () => {
        const { onDeleteComponent } = renderNode(() => Promise.resolve([usage]));

        openConfirm();
        await waitFor(() => expect(screen.getByText(/is currently in use/)).toBeInTheDocument());
        fireEvent.click(cancelButton());

        expect(onDeleteComponent).not.toHaveBeenCalled();
        expect(screen.queryByTestId("dm-save-popover-continue-btn")).not.toBeInTheDocument();
    });

    test("asks plainly, as for an unused one, when the usage check fails", async () => {
        const logged = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const error = new Error("LS down");
        const { onDeleteComponent } = renderNode(() => Promise.reject(error));

        openConfirm();
        await waitFor(() => expect(screen.getByText("Are you sure you want to delete 'weatherClient'?")).toBeInTheDocument());
        // The plain prompt hides the failure, so it must at least be logged for anyone debugging a broken check.
        expect(logged).toHaveBeenCalledWith(expect.stringContaining("weatherClient"), error);
        fireEvent.click(confirmButton());

        expect(onDeleteComponent).toHaveBeenCalledWith(connection, "connection-node");
        logged.mockRestore();
    });

    test("ignores a check that answers after the person cancelled and asked again", async () => {
        const resolvers: Array<(usages: LineRange[]) => void> = [];
        const verify = jest.fn(() => new Promise<LineRange[]>((r) => { resolvers.push(r); }));
        renderNode(verify);

        openConfirm();
        fireEvent.click(cancelButton());
        openConfirm();
        await act(async () => resolvers[1]([]));
        await act(async () => resolvers[0]([usage]));

        expect(screen.getByText("Are you sure you want to delete 'weatherClient'?")).toBeInTheDocument();
        expect(screen.queryByText(/is currently in use/)).not.toBeInTheDocument();
    });

    describe("when the usage check never answers", () => {
        beforeEach(() => jest.useFakeTimers());
        afterEach(() => jest.useRealTimers());

        test("stops waiting after the time limit, asks plainly and ignores a late answer", async () => {
            const logged = jest.spyOn(console, "error").mockImplementation(() => undefined);
            let resolve: (usages: LineRange[]) => void = () => undefined;
            const { onDeleteComponent } = renderNode(() => new Promise<LineRange[]>((r) => { resolve = r; }));

            openConfirm();
            act(() => { jest.advanceTimersByTime(USAGE_CHECK_TIMEOUT_MS - 1); });
            expect(screen.getByText("Checking usages of 'weatherClient'...")).toBeInTheDocument();

            act(() => { jest.advanceTimersByTime(1); });
            expect(screen.getByText("Are you sure you want to delete 'weatherClient'?")).toBeInTheDocument();
            expect(logged).toHaveBeenCalledWith(expect.stringContaining("timed out"));
            logged.mockRestore();

            await act(async () => resolve([usage]));
            expect(screen.queryByText(/is currently in use/)).not.toBeInTheDocument();

            fireEvent.click(confirmButton());
            expect(onDeleteComponent).toHaveBeenCalledWith(connection, "connection-node");
        });
    });

    test("asks plainly when the diagram has no way to check usages", () => {
        const { onDeleteComponent } = renderNode(undefined);

        openConfirm();
        expect(screen.getByText("Are you sure you want to delete 'weatherClient'?")).toBeInTheDocument();
        fireEvent.click(confirmButton());

        expect(onDeleteComponent).toHaveBeenCalledWith(connection, "connection-node");
    });
});
