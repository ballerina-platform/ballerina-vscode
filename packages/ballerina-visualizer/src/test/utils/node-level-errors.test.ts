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

// L1: saving a flow node with a node-level error and finding it again to reopen its form
// (wso2/product-integrator#282).

import type { DiagnosticMessage, FlowNode } from "@wso2/ballerina-core";
import {
    findSavedNode,
    hasNodeLevelErrors,
    isSavableNodeError,
    isTemplateFor,
    nodeLevelErrors,
    saveVerdict,
} from "../../utils/node-level-errors";

const CHECK_ERROR: DiagnosticMessage = {
    severity: "ERROR",
    message: "invalid usage of the 'check' expression operator: no matching error return type(s) in the enclosing invokable",
};

// A node-level error the form can fix: one spanning a whole list argument (see 47846e85aa).
const LIST_ERROR: DiagnosticMessage = {
    severity: "ERROR",
    message: "incompatible types: expected 'string[]', found '[int,int]'",
};

interface NodeSpec {
    id?: string;
    kind?: string;
    line: number;
    offset?: number;
    variable?: string;
    isNew?: boolean;
    symbol?: string;
    diagnostics?: DiagnosticMessage[];
    hasDiagnostics?: boolean;
    children?: FlowNode[];
}

function node(spec: NodeSpec): FlowNode {
    const startLine = { line: spec.line, offset: spec.offset ?? 4 };
    return {
        id: spec.id ?? `${spec.kind ?? "FUNCTION_CALL"}-${spec.line}`,
        metadata: { label: spec.symbol ?? "loadSettings" },
        codedata: {
            node: spec.kind ?? "FUNCTION_CALL",
            org: "anjanash",
            module: "test_project",
            symbol: spec.symbol ?? "loadSettings",
            isNew: spec.isNew,
            lineRange: { fileName: "functions.bal", startLine, endLine: startLine },
        },
        properties: spec.variable === undefined ? {} : {
            variable: { metadata: { label: "Result", description: "" }, value: spec.variable, optional: false, editable: true },
        },
        diagnostics: spec.diagnostics || spec.hasDiagnostics
            ? { hasDiagnostics: spec.hasDiagnostics ?? true, diagnostics: spec.diagnostics ?? [] }
            : undefined,
        branches: spec.children ? [{ label: "Body", kind: "BLOCK", codedata: { node: "BODY" }, repeatable: "ONE", children: spec.children }] : [],
        returning: false,
        flags: 0,
    } as unknown as FlowNode;
}

describe("nodeLevelErrors", () => {
    it("keeps only errors that carry a message", () => {
        const checked = node({
            line: 4,
            diagnostics: [
                CHECK_ERROR,
                { severity: "ERROR", message: "   " },
                { severity: "WARNING", message: "unused variable 'jsonResult'" },
            ],
        });
        expect(nodeLevelErrors(checked)).toEqual([CHECK_ERROR]);
        expect(hasNodeLevelErrors(checked)).toBe(true);
    });

    it("finds none on a node flagged without messages, or with no diagnostics", () => {
        expect(hasNodeLevelErrors(node({ line: 4, hasDiagnostics: true }))).toBe(false);
        expect(hasNodeLevelErrors(node({ line: 4 }))).toBe(false);
        expect(hasNodeLevelErrors(undefined)).toBe(false);
    });
});

describe("isSavableNodeError", () => {
    it("takes a check or fail whose error the enclosing function cannot return", () => {
        expect(isSavableNodeError(CHECK_ERROR)).toBe(true);
        expect(isSavableNodeError({
            severity: "ERROR",
            message: "invalid usage of the 'fail' expression: no matching error return type(s) in the enclosing invokable",
        })).toBe(true);
    });

    it("leaves errors the form can fix", () => {
        expect(isSavableNodeError(LIST_ERROR)).toBe(false);
        expect(isSavableNodeError({ severity: "ERROR", message: "undefined symbol 'settings'" })).toBe(false);
    });
});

describe("saveVerdict", () => {
    const withNodeError = node({ line: 4, diagnostics: [CHECK_ERROR] });
    const clean = node({ line: 4 });
    const flaggedOnly = node({ line: 4, hasDiagnostics: true });

    // Invariant: a field error always blocks Save, whatever the host and the node's own errors.
    it.each([
        ["a node-level error, host saves them", withNodeError, true],
        ["a node-level error, host does not", withNodeError, false],
        ["no node-level error", flaggedOnly, true],
    ])("blocks Save on a field error (%s)", (_case, checked, saveWithNodeErrors) => {
        expect(saveVerdict(checked, true, saveWithNodeErrors)).toEqual({ save: false, nodeErrors: [] });
    });

    it("saves a node-level error, with its errors, when the host reopens saved nodes", () => {
        expect(saveVerdict(withNodeError, false, true)).toEqual({ save: true, nodeErrors: [CHECK_ERROR] });
    });

    it("blocks a node-level error in a host that does not reopen saved nodes", () => {
        expect(saveVerdict(withNodeError, false, false)).toEqual({ save: false, nodeErrors: [] });
    });

    // Invariant: a node-level error the form can fix blocks Save in every host, alone or beside a savable one.
    it.each([
        ["alone", [LIST_ERROR]],
        ["beside a check error", [CHECK_ERROR, LIST_ERROR]],
    ])("blocks a node-level error the form can fix (%s)", (_case, diagnostics) => {
        for (const saveWithNodeErrors of [true, false]) {
            expect(saveVerdict(node({ line: 4, diagnostics }), false, saveWithNodeErrors))
                .toEqual({ save: false, nodeErrors: [] });
        }
    });

    // Invariant: a node with nothing to act on saves without errors, whatever the host.
    it.each([
        ["no diagnostics", clean],
        ["a flag without messages", flaggedOnly],
        ["no language server verdict", null],
    ])("saves a node with %s and stamps no errors", (_case, checked) => {
        for (const saveWithNodeErrors of [true, false]) {
            expect(saveVerdict(checked, false, saveWithNodeErrors)).toEqual({ save: true, nodeErrors: [] });
        }
    });
});

describe("findSavedNode", () => {
    it("finds an edited node at its own start line", () => {
        const a = node({ id: "a", line: 4, variable: "first" });
        const b = node({ id: "b", line: 6, variable: "second" });
        expect(findSavedNode([a, b], node({ line: 6, variable: "second", isNew: false }))?.id).toBe("b");
    });

    // An import added by the save moves every node down: the edited node's old start line then holds the node that
    // was above it, which the variable name rules out.
    it("finds an edited node by its variable when an added import moved the nodes", () => {
        const movedA = node({ id: "a", line: 6, variable: "first" });
        const movedB = node({ id: "b", line: 8, variable: "second" });
        expect(findSavedNode([movedA, movedB], node({ line: 6, variable: "second", isNew: false }))?.id).toBe("b");
    });

    it("finds a new node by its variable, at or after the line it was inserted at", () => {
        const before = node({ id: "before", line: 2, variable: "jsonResult" });
        const other = node({ id: "other", line: 4, variable: "settings" });
        const added = node({ id: "added", line: 5, variable: "jsonResult" });
        expect(findSavedNode([before, other, added], node({ line: 4, variable: "jsonResult", isNew: true }))?.id)
            .toBe("added");
    });

    it("finds a node without a variable as the nearest of its kind at or after the insertion line", () => {
        const before = node({ id: "before", line: 2 });
        const added = node({ id: "added", line: 5 });
        const after = node({ id: "after", line: 9 });
        expect(findSavedNode([after, before, added], node({ line: 4, isNew: true }))?.id).toBe("added");
    });

    it("looks inside branches and ignores nodes of other kinds", () => {
        const nested = node({ id: "nested", line: 7, variable: "jsonResult" });
        const block = node({ id: "if", kind: "IF", line: 5, variable: "jsonResult", children: [nested] });
        expect(findSavedNode([block], node({ line: 6, variable: "jsonResult", isNew: true }))?.id).toBe("nested");
    });

    // The flow's Start node spans the function body, so it moves only by the lines the save added above the function.
    const start = (line: number) => node({ id: `start-${line}`, kind: "EVENT_START", line, offset: 25 });

    it("finds a new node without a variable when an added import moved the step above it", () => {
        const before = [start(1), node({ id: "old-prev", line: 3 })];
        const after = [start(3), node({ id: "prev", line: 5 }), node({ id: "added", line: 6 })];
        expect(findSavedNode(after, node({ line: 4, isNew: true }), before)?.id).toBe("added");
    });

    it("finds a new node without a variable when the moved step above it ends on the insertion line", () => {
        const before = [start(1), node({ id: "old-prev", line: 4 })];
        const after = [start(3), node({ id: "prev", line: 6 }), node({ id: "added", line: 7 })];
        expect(findSavedNode(after, node({ line: 4, isNew: true }), before)?.id).toBe("added");
    });

    it("finds an edited node without a variable when an added import moved the step above onto its line", () => {
        const before = [start(1), node({ id: "old-above", line: 4 }), node({ id: "old-edited", line: 5 })];
        const after = [start(2), node({ id: "above", line: 5 }), node({ id: "edited", line: 6 })];
        expect(findSavedNode(after, node({ line: 5, isNew: false }), before)?.id).toBe("edited");
    });

    it("prefers a node making the same call, even without the flow before the save", () => {
        const prev = node({ id: "prev", line: 5, symbol: "localFn" });
        const added = node({ id: "added", line: 6, symbol: "fileWriteString" });
        expect(findSavedNode([prev, added], node({ line: 4, isNew: true, symbol: "fileWriteString" }))?.id)
            .toBe("added");
    });

    it("finds nothing when no node of the kind is at or after the insertion line", () => {
        expect(findSavedNode([node({ line: 2, variable: "jsonResult" })],
            node({ line: 4, variable: "jsonResult", isNew: true }))).toBeUndefined();
    });
});

describe("isTemplateFor", () => {
    const saved = node({ line: 4, variable: "jsonResult" });

    it("fits a node of the same kind and function", () => {
        expect(isTemplateFor(node({ line: 0 }), saved)).toBe(true);
    });

    it("does not fit another function, another kind, or no template", () => {
        expect(isTemplateFor(node({ line: 0, symbol: "fileReadJson" }), saved)).toBe(false);
        expect(isTemplateFor(node({ line: 0, kind: "REMOTE_ACTION_CALL" }), saved)).toBe(false);
        expect(isTemplateFor(undefined, saved)).toBe(false);
    });
});
