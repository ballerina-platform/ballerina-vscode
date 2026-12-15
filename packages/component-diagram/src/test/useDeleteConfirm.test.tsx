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
import { CDConnection, LineRange } from "@wso2/ballerina-core";
import { CDComponent, DiagramContext, DiagramContextState } from "../components/DiagramContext";
import { useDeleteConfirm } from "../components/DeleteConfirm/useDeleteConfirm";

const connection: CDConnection = {
    symbol: "weatherClient",
    location: { filePath: "connections.bal", startLine: { line: 2, offset: 0 }, endLine: { line: 2, offset: 70 } },
    scope: "GLOBAL",
    uuid: "weatherClient",
    enableFlowModel: true,
    sortText: "weatherClient",
};

const usage: LineRange = { fileName: "functions.bal", startLine: { line: 1, offset: 11 }, endLine: { line: 1, offset: 24 } };

function DeletableNode() {
    const { requestDelete, deleteConfirm } = useDeleteConfirm(connection, connection.symbol, "connection-node");
    return (
        <>
            <button onClick={(event) => requestDelete(event.currentTarget)}>menu delete</button>
            {deleteConfirm}
        </>
    );
}

function renderNode(verifyComponentDelete?: (component: CDComponent) => Promise<LineRange[]>) {
    const onDeleteComponent = jest.fn();
    const context = {
        project: { connections: [connection], listeners: [], services: [] },
        expandedNodes: new Set<string>(),
        onDeleteComponent,
        verifyComponentDelete,
    } as unknown as DiagramContextState;
    render(
        <DiagramContext.Provider value={context}>
            <DeletableNode />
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

    test("warns where a referenced component is used, and deletes once the person confirms", async () => {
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

    test("still lets the person delete after warning that the check failed", async () => {
        const { onDeleteComponent } = renderNode(() => Promise.reject(new Error("LS down")));

        openConfirm();
        await waitFor(() => expect(screen.getByText(/Could not check whether 'weatherClient' is in use/)).toBeInTheDocument());
        fireEvent.click(confirmButton());

        expect(onDeleteComponent).toHaveBeenCalledWith(connection, "connection-node");
    });

    test("asks plainly when the diagram has no way to check usages", () => {
        const { onDeleteComponent } = renderNode(undefined);

        openConfirm();
        expect(screen.getByText("Are you sure you want to delete 'weatherClient'?")).toBeInTheDocument();
        fireEvent.click(confirmButton());

        expect(onDeleteComponent).toHaveBeenCalledWith(connection, "connection-node");
    });
});
