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

// L2 (P0): ReadonlyField render behaviour (docs/TEST_BACKLOG.md L2-05). Renders the real
// editor via formHarness: shows the label and the (non-editable) value.

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("./rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

import React from "react";
import { act, renderHook } from "@testing-library/react";
import type { FormField } from "../components/Form/types";
import { TestRpcContext } from "./rpcHarness";
import { highlightRuns, useExpressionHighlights } from "../components/editors/MultiModeExpressionEditor/ChipExpressionEditor/expressionHighlights";
import { renderWithForm } from "./formHarness";
import { ReadonlyField } from "../components/editors/ReadonlyField";

const field = (value: any): FormField =>
    ({
        key: "connection",
        label: "connection",
        type: "IDENTIFIER",
        value,
        optional: false,
        editable: false,
        enabled: true,
        documentation: "",
    } as unknown as FormField);

describe("ReadonlyField", () => {
    it("renders the label and the value", () => {
        const { container } = renderWithForm(<ReadonlyField field={field("mysqlClient")} />, {
            defaultValues: { connection: "mysqlClient" },
        });
        const text = container.textContent ?? "";
        expect(text).toContain("Connection"); // label is capitalized
        expect(text).toContain("mysqlClient");
    });

    it("coerces a non-string value to text without crashing", () => {
        const { container } = renderWithForm(<ReadonlyField field={field(42)} />, {
            defaultValues: { connection: 42 },
        });
        expect(container.textContent).toContain("42");
    });

    it("draws a type in the editor's colours, as the editable Type field does", async () => {
        const type = "Result|error";
        const getExpressionHighlights = jest.fn(async () => ({
            highlights: [{ start: 0, end: 6, color: "#4EC9B0" }, { start: 7, end: 12, color: "#569CD6" }],
        }));
        const rpcClient = { getBIDiagramRpcClient: () => ({ getExpressionHighlights }) };
        const typeField = { ...field(type), key: "type", type: "TYPE", types: [{ fieldType: "TYPE", selected: true }] } as FormField;
        let container: HTMLElement;
        await act(async () => {
            ({ container } = renderWithForm(
                <TestRpcContext.Provider value={{ rpcClient }}><ReadonlyField field={typeField} /></TestRpcContext.Provider>,
                { defaultValues: { type } }
            ));
        });

        expect(getExpressionHighlights).toHaveBeenCalledWith({ expression: type, kind: "type" });
        const spans = Array.from(container!.querySelectorAll("[title='Result|error'] span"));
        expect(spans.map((s) => [s.textContent, (s as HTMLElement).style.color])).toEqual([
            ["Result", "rgb(78, 201, 176)"], ["|", ""], ["error", "rgb(86, 156, 214)"],
        ]);
    });
});

describe("highlightRuns", () => {
    it("keeps the text between highlights and drops highlights past the end", () => {
        const runs = highlightRuns("a|bc", [{ start: 0, end: 1, color: "#1" }, { start: 2, end: 4, color: "#2" }, { start: 4, end: 9, color: "#3" }]);
        expect(runs.map((r) => [r.text, r.highlight?.color])).toEqual([["a", "#1"], ["|", undefined], ["bc", "#2"]]);
    });
});

describe("useExpressionHighlights", () => {
    const render = (getExpressionHighlights: jest.Mock, text: string) => {
        const rpcClient = { getBIDiagramRpcClient: () => ({ getExpressionHighlights }) };
        const wrapper = ({ children }: { children: React.ReactNode }) =>
            <TestRpcContext.Provider value={{ rpcClient }}>{children}</TestRpcContext.Provider>;
        return renderHook((props: { text: string }) => useExpressionHighlights(props.text, "type"),
            { wrapper, initialProps: { text } });
    };

    it("drops the previous text's highlights when the new text's request fails", async () => {
        const getExpressionHighlights = jest.fn()
            .mockResolvedValueOnce({ highlights: [{ start: 0, end: 6, color: "#1" }] })
            .mockRejectedValueOnce(new Error("closed"));
        const hook = render(getExpressionHighlights, "Result|error");
        await act(async () => undefined);
        expect(hook.result.current).toHaveLength(1);

        await act(async () => hook.rerender({ text: "int|Customer" }));
        expect(hook.result.current).toEqual([]);
    });

    it("asks again for the same text when the theme changes", async () => {
        const getExpressionHighlights = jest.fn()
            .mockResolvedValueOnce({ highlights: [{ start: 0, end: 6, color: "#DARK" }] })
            .mockResolvedValueOnce({ highlights: [{ start: 0, end: 6, color: "#LIGHT" }] });
        const hook = render(getExpressionHighlights, "Result");
        await act(async () => undefined);

        await act(async () => document.body.setAttribute("data-vscode-theme-id", "Light Modern"));
        expect(getExpressionHighlights).toHaveBeenLastCalledWith({ expression: "Result", kind: "type", themeId: "Light Modern" });
        expect(hook.result.current[0].color).toBe("#LIGHT");
    });
});
