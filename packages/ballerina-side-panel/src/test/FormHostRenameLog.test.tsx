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

// L2: a host (FlowNodeForm) saves its node with the range it read at load. An in-place rename in
// the form moves the end of that node, so the host hands the Form its own rename log and saves with
// the range the log moved (#2830). This drives the real Form and IdentifierEditor.
//
// That FlowNodeForm then saves with the moved range is covered end to end instead
// (ballerina-extension e2e `in-place-rename/in-place-rename.spec.ts`): rendering FlowNodeForm needs most
// of the visualizer (rpc client, LS-backed fields, type helpers, side-panel routing), and its own part is
// a call to `trackHostRange` on render and `current()` where it builds the node to save.

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("./rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { LineRange } from "@wso2/ballerina-core";
import type { FormField } from "../components/Form/types";
import { Form } from "../components/Form";
import { IdentifierRenameLog } from "../components/editors/identifierRenames";
import { UNTRUSTED_RANGE_MESSAGE, useTrustedRange } from "../components/editors/useTrustedRange";
import { TestRpcContext } from "./rpcHarness";

// `final http:Client httpClient = check new ("https://foo.bar/baz");` on line 2 of connections.bal.
const LINE = 'final http:Client httpClient = check new ("https://foo.bar/baz");';
const NAME_AT = LINE.indexOf("httpClient");
const nodeRange = (): LineRange => ({
    fileName: "connections.bal",
    startLine: { line: 2, offset: 0 },
    endLine: { line: 2, offset: LINE.length },
});
const nameField = (): FormField => ({
    key: "variable",
    label: "Connection Name",
    type: "IDENTIFIER",
    value: "httpClient",
    optional: false,
    editable: false,
    enabled: true,
    documentation: "",
    lineRange: {
        fileName: "connections.bal",
        startLine: { line: 2, offset: NAME_AT },
        endLine: { line: 2, offset: NAME_AT + "httpClient".length },
    },
    types: [{ fieldType: "IDENTIFIER", selected: true }],
});

const stub = <T extends object>(known: T, fallback: () => unknown): T =>
    new Proxy(known, {
        get: (target, key) => (key in target || key === "then" ? (target as any)[key] : fallback()),
    });

// A host as FlowNodeForm and KnowledgeBaseForm wire it: Save is disabled while the host's range is not trusted,
// and the form says why.
function Host({ renameLog, range }: { renameLog: IdentifierRenameLog; range: LineRange }) {
    const tracked = renameLog.trackHostRange(range);
    const trusted = useTrustedRange(renameLog, tracked);
    return (
        <Form
            formFields={[nameField()]}
            submitText="Update Connection"
            onSubmit={() => {}}
            targetLineRange={range}
            fileName="connections.bal"
            renameLog={renameLog}
            disableSaveButton={!trusted}
            saveBlockedReason={trusted ? undefined : UNTRUSTED_RANGE_MESSAGE}
        />
    );
}

function renderForm(renameLog: IdentifierRenameLog, { exact = true, host = false } = {}) {
    const renameIdentifier = jest.fn(async ({ newName }: { newName: string }) => ({
        renamed: true,
        exact,
        textEdits: [{
            newText: newName,
            range: { start: { line: 2, character: NAME_AT }, end: { line: 2, character: NAME_AT + "httpClient".length } },
        }],
    }));
    const biDiagram = stub({ renameIdentifier }, () => jest.fn(async () => undefined));
    const rpcClient = stub(
        { getBIDiagramRpcClient: () => biDiagram, getVisualizerLocation: async () => ({ view: "BI Diagram" }) },
        () => () => stub({}, () => jest.fn(async () => undefined))
    );
    render(
        <TestRpcContext.Provider value={{ rpcClient }}>
            {host ? <Host renameLog={renameLog} range={nodeRange()} /> : (
                <Form
                    formFields={[nameField()]}
                    submitText="Update Connection"
                    onSubmit={() => {}}
                    targetLineRange={nodeRange()}
                    fileName="connections.bal"
                    renameLog={renameLog}
                />
            )}
        </TestRpcContext.Provider>
    );
}

const renameTo = async (newName: string) => {
    fireEvent.click(document.querySelector('[title="Rename"]')!);
    const input = await waitFor(() => {
        const editing = document.querySelector("vscode-text-field#variable:not([readonly])");
        expect(editing).not.toBeNull();
        return editing!;
    });
    (input as HTMLInputElement).value = newName;
    fireEvent.input(input);
    await act(async () => {
        fireEvent.click(screen.getByText("Save"));
    });
    await waitFor(() => expect(document.querySelector("vscode-text-field#variable:not([readonly])")).toBeNull());
};

describe("Form with a host rename log", () => {
    it.each([
        ["longer", "petStoreHttpClient"],
        ["shorter", "pc"],
    ])("moves the end of the host's node range by a %s in-place rename", async (_case, newName) => {
        const log = new IdentifierRenameLog();
        const node = nodeRange();
        log.track(node);
        renderForm(log);

        await renameTo(newName);

        const delta = newName.length - "httpClient".length;
        expect(log.current(node)).toEqual({ ...node, endLine: { line: 2, offset: LINE.length + delta } });
    });

    // The flow diagram passes the range of the refreshed node after a rename: it already reflects
    // the rename, so moving it again would overshoot.
    it("leaves a range the host read after the rename where it is", async () => {
        const log = new IdentifierRenameLog();
        log.track(nodeRange());
        renderForm(log);

        await renameTo("petStoreHttpClient");

        const fresh = { ...nodeRange(), endLine: { line: 2, offset: LINE.length + 8 } };
        log.track(fresh);
        expect(log.current(fresh)).toBe(fresh);
    });

    it("disables the host's Save and says why after a rename that left out the formatting", async () => {
        const log = new IdentifierRenameLog();
        renderForm(log, { exact: false, host: true });
        const save = () => screen.getByText("Update Connection").closest("vscode-button");
        expect(screen.queryByText(UNTRUSTED_RANGE_MESSAGE)).toBeNull();
        expect(save()).not.toHaveAttribute("disabled");

        await renameTo("petStoreHttpClient");

        expect(await screen.findByText(UNTRUSTED_RANGE_MESSAGE)).toBeTruthy();
        expect(save()).toHaveAttribute("disabled");
    });

    it("keeps the host's Save enabled, with no message, after an exact rename", async () => {
        const log = new IdentifierRenameLog();
        renderForm(log, { host: true });

        await renameTo("petStoreHttpClient");

        expect(screen.queryByText(UNTRUSTED_RANGE_MESSAGE)).toBeNull();
        await waitFor(() => expect(screen.getByText("Update Connection").closest("vscode-button")).not.toHaveAttribute("disabled"));
    });

    it("leaves the host's range unchanged when nothing is renamed", () => {
        const log = new IdentifierRenameLog();
        const node = nodeRange();
        log.track(node);
        renderForm(log);
        expect(log.current(node)).toBe(node);
    });
});
