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
import type { PropertyModel } from "@wso2/ballerina-core";

const getExpressionDiagnostics = jest.fn();
const getExpressionCompletions = jest.fn();
// The form context the field last provided, so a test can drive its expression editor.
type RetrieveCompletions = (...args: unknown[]) => Promise<unknown>;
const provided: {
    context?: {
        expressionEditor: {
            completions: { label: string }[];
            retrieveCompletions: RetrieveCompletions;
            getHelperPane: (...args: unknown[]) => unknown;
        };
    };
    // What the field handed the helper pane when it last opened it.
    helperPane?: { handleRetrieveCompletions: RetrieveCompletions };
} = {};

jest.mock("@wso2/ballerina-core", () => ({ TRIGGER_CHARACTERS: [] as string[] }));
jest.mock("@wso2/ballerina-rpc-client", () => ({
    useRpcContext: () => ({
        rpcClient: { getBIDiagramRpcClient: () => ({ getExpressionDiagnostics, getExpressionCompletions }) },
    }),
}));
jest.mock("@wso2/ballerina-side-panel", () => {
    const { createContext } = require("react");
    // One store and one field entry for every render, as the real store keeps them.
    const storeField = { ls: [] as unknown[] };
    const store = { getField: () => storeField };
    return {
        DiagnosticsStoreContext: createContext(undefined),
        FieldFactory: () => <div />,
        Provider: (props: { children?: React.ReactNode }) => {
            provided.context = props as typeof provided.context;
            return <div>{props.children}</div>;
        },
        evaluateClientRules: (): unknown[] => [],
        getPropertyFromFormField: (field: { metadata: unknown; types: unknown }) => ({
            metadata: field.metadata,
            types: field.types,
        }),
        getRecordTypeFields: (): unknown[] => [],
        useDiagnosticsStoreState: () => store,
    };
});
jest.mock("../../../../../../views/BI/HelperPaneNew", () => ({
    getHelperPaneNew: (props: typeof provided.helperPane): null => {
        provided.helperPane = props;
        return null;
    },
}));
jest.mock("../../../../../../views/BI/HelperPaneNew/Views/RecordConfigModal", () => ({ ConfigureRecordPage: (): null => null }));
jest.mock("../../../../../../components/Modal", () => (): null => null);
jest.mock("../../../../../../utils/bi", () => ({
    calculateExpressionOffsets: () => ({}),
    convertBalCompletion: (item: unknown) => item,
    removeDuplicateDiagnostics: (diagnostics: unknown) => diagnostics,
    updateLineRange: (lineRange: unknown) => lineRange,
}));

import {
    AnnotationExpressionField,
    AnnotationExpressionFieldHandle,
} from "../../../../../../views/BI/ServiceDesigner/Forms/TriggerHandlerForm/AnnotationExpressionField";

// The field's JSX compiles to React.createElement without importing React.
(globalThis as unknown as { React: typeof React }).React = React;
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const property: PropertyModel = {
    metadata: { label: "Expression", description: "" },
    types: [{ fieldType: "EXPRESSION", ballerinaType: "anydata|readonly|isolated object {}", selected: true }],
    optional: false,
    editable: true,
};

describe("AnnotationExpressionField", () => {
    let root: Root;
    let container: HTMLDivElement;

    beforeEach(() => {
        getExpressionDiagnostics.mockReset();
        getExpressionCompletions.mockReset();
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it("checks the value against the field's expected type when revalidated", async () => {
        getExpressionDiagnostics.mockResolvedValue({ diagnostics: [{ message: "incompatible types", severity: 1 }] });
        const handle = React.createRef<AnnotationExpressionFieldHandle>();
        act(() => {
            root.render(<AnnotationExpressionField ref={handle} value="request" property={property}
                filePath="/project/functions.bal" onChange={jest.fn()} />);
        });

        let diagnostics: Awaited<ReturnType<AnnotationExpressionFieldHandle["revalidate"]>> = [];
        await act(async () => {
            diagnostics = await handle.current.revalidate();
        });

        expect(getExpressionDiagnostics).toHaveBeenCalledTimes(1);
        expect(getExpressionDiagnostics.mock.calls[0][0].context.property.types).toEqual(property.types);
        expect(diagnostics.some((diagnostic) => diagnostic.severity === 1)).toBe(true);
    });

    it("INVARIANT: a completion response for an earlier edit is never published once a later edit asked", async () => {
        // `kaf.`'s request is in flight when `kafka:` is typed. The debouncer holds `kafka:`'s request until
        // `kaf.`'s answer is in, so that answer lands while `kafka:` is waiting, and must not be shown for it.
        const responses: Array<(items: unknown[]) => void> = [];
        getExpressionCompletions.mockImplementation(() => new Promise((resolve) => responses.push(resolve)));
        const item = (label: string) => ({ label, detail: "kafka", sortText: "A", kind: "variable" });
        act(() => {
            root.render(<AnnotationExpressionField value="" property={property}
                filePath="/project/functions.bal" onChange={jest.fn()} />);
        });
        const shown = () => provided.context!.expressionEditor.completions.map((c) => c.label);
        const retrieve = (...args: unknown[]) => provided.context!.expressionEditor.retrieveCompletions(...args);

        let forKaf: Promise<unknown>;
        let forKafkaColon: Promise<unknown>;
        await act(async () => {
            forKaf = retrieve("kaf.", {}, 4, ".");
        });
        await act(async () => {
            forKafkaColon = retrieve("kafka:", {}, 6, ":");
        });

        await act(async () => {
            responses[0]([item("kafkaStale")]);
            await forKaf;
        });
        expect(shown()).toEqual([]);

        await act(async () => {
            responses[1]([item("DEFAULT_URL")]);
            await forKafkaColon;
        });
        expect(getExpressionCompletions.mock.calls.map((call) => call[0].context.expression)).toEqual(["kaf.", "kafka:"]);
        expect(shown()).toEqual(["DEFAULT_URL"]);
    });

    it("INVARIANT: a superseded request's failure never clears a later request's completions", async () => {
        // A typed `kaf.` is in flight when the helper pane asks for `kafka:` directly and gets its answer.
        // `kaf.`'s request then fails: the lists must keep `kafka:`'s completions.
        let failKaf: (error: Error) => void = () => undefined;
        getExpressionCompletions
            .mockImplementationOnce(() => new Promise((_resolve, reject) => { failKaf = reject; }))
            .mockResolvedValueOnce([{ label: "DEFAULT_URL", detail: "kafka", sortText: "A", kind: "variable" }]);
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
        act(() => {
            root.render(<AnnotationExpressionField value="" property={property}
                filePath="/project/functions.bal" onChange={jest.fn()} />);
        });
        const shown = () => provided.context!.expressionEditor.completions.map((c) => c.label);

        let forKaf: Promise<unknown>;
        await act(async () => {
            forKaf = provided.context!.expressionEditor.retrieveCompletions("kaf.", {}, 4, ".");
        });
        act(() => {
            provided.context!.expressionEditor.getHelperPane("expression", undefined, undefined, "", "", jest.fn(), jest.fn(), 300);
        });
        await act(async () => {
            await provided.helperPane!.handleRetrieveCompletions("kafka:", {}, 6, ":");
        });
        expect(shown()).toEqual(["DEFAULT_URL"]);

        await act(async () => {
            failKaf(new Error("completion request failed"));
            await forKaf;
        });
        expect(shown()).toEqual(["DEFAULT_URL"]);
        consoleError.mockRestore();
    });

    it("clears the lists when the latest request fails", async () => {
        getExpressionCompletions
            .mockResolvedValueOnce([{ label: "DEFAULT_URL", detail: "kafka", sortText: "A", kind: "variable" }])
            .mockRejectedValueOnce(new Error("completion request failed"));
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
        act(() => {
            root.render(<AnnotationExpressionField value="" property={property}
                filePath="/project/functions.bal" onChange={jest.fn()} />);
        });
        act(() => {
            provided.context!.expressionEditor.getHelperPane("expression", undefined, undefined, "", "", jest.fn(), jest.fn(), 300);
        });
        const shown = () => provided.context!.expressionEditor.completions.map((c) => c.label);
        await act(async () => {
            await provided.helperPane!.handleRetrieveCompletions("kafka:", {}, 6, ":");
        });
        expect(shown()).toEqual(["DEFAULT_URL"]);

        await act(async () => {
            await expect(provided.helperPane!.handleRetrieveCompletions("crypto:", {}, 7, ":"))
                .rejects.toThrow("completion request failed");
        });
        expect(shown()).toEqual([]);
        consoleError.mockRestore();
    });
});
