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

// The extension only ever sees the line ending of the machine it runs on, so the CRLF path cannot be
// reached from a Linux or macOS run. split-provider reads isWindows() once, at import, so pinning the
// platform here is enough to exercise that path anywhere. The LS is replaced by canned answers: what
// this covers is where the splitter puts the edit, not what the LS says about the literal.
jest.mock("../../utils", () => ({ isWindows: () => true }));
// updateDocument only runs when `this` is a BallerinaExtension, and the real class pulls in the whole
// extension.
jest.mock("../../core", () => ({ BallerinaExtension: class {} }));
// traversNode walks a real syntax tree; the node this test needs is the one handed to the visitor,
// so the walk is replaced by a single visit of that node.
jest.mock("@wso2/syntax-tree", () => ({
    traversNode: (node: unknown, visitor: { beginVisitStringLiteral(n: unknown, p?: unknown): void }) =>
        visitor.beginVisitStringLiteral(node, undefined),
}));
jest.mock("../../features/telemetry", () => ({
    sendTelemetryEvent: () => undefined,
    CMP_STRING_SPLIT: "",
    TM_EVENT_STRING_SPLIT: "",
}));

import { Position, Range, window } from "vscode";
import type { TextDocumentChangeEvent } from "vscode";
import { BallerinaExtension } from "../../core";
import { StringSplitter, newLine } from "../../features/editor-support/split-provider";

type Edit = { start: number; end: number; text: string };

const fileName = "/tmp/string-split/main.bal";
const original = 'string st = "saample giga string";';

function offsetOf(text: string, pos: { line: number; character: number }): number {
    const lines = text.split(newLine);
    let offset = 0;
    for (let i = 0; i < pos.line; i++) {
        offset += lines[i].length + newLine.length;
    }
    return offset + pos.character;
}

// Applies edits the way VS Code does: all positions refer to the text before the edit.
function applyEdits(text: string, edits: Edit[]): string {
    const sorted = [...edits].sort((a, b) => b.start - a.start || (b.end - b.start) - (a.end - a.start));
    return sorted.reduce((acc, e) => acc.slice(0, e.start) + e.text + acc.slice(e.end), text);
}

describe("string splitter on a CRLF document", () => {
    afterEach(() => {
        (window as unknown as { activeTextEditor: unknown }).activeTextEditor = undefined;
    });

    it("keeps the character after the split when Enter is pressed inside a string literal", async () => {
        expect(newLine).toBe("\r\n");
        const at = new Position(0, original.indexOf(" giga"));
        const offset = offsetOf(original, at);
        const afterEnter = original.slice(0, offset) + newLine + original.slice(offset);
        const edits: Edit[] = [];

        (window as unknown as { activeTextEditor: unknown }).activeTextEditor = {
            document: { fileName, uri: { toString: () => "file:///tmp/string-split/main.bal" } },
            selection: { active: at },
            edit: (build: (builder: unknown) => void) => {
                build({
                    insert: (pos: Position, text: string) => {
                        const start = offsetOf(afterEnter, pos);
                        edits.push({ start, end: start, text });
                    },
                    delete: (range: Range) => {
                        edits.push({
                            start: offsetOf(afterEnter, range.start),
                            end: offsetOf(afterEnter, range.end),
                            text: "",
                        });
                    },
                });
                return Promise.resolve(true);
            },
        };

        // The syntax tree and the node at the cursor, as the LS answers them after the Enter.
        const extension = Object.assign(Object.create(BallerinaExtension.prototype), {
            getDocumentContext: () => ({ didEditorChange: () => undefined }),
            langClient: {
                getSyntaxTree: async () => ({
                    syntaxTree: {
                        kind: "STRING_LITERAL",
                        position: { startLine: 0, startColumn: 13, endLine: 0, endColumn: at.character },
                        source: '"saample giga string"',
                        children: [],
                    },
                }),
                getSyntaxTreeNode: async () => ({ kind: "WHITESPACE_MINUTIAE" }),
            },
        });
        const event = {
            document: { fileName },
            contentChanges: [{ text: newLine, range: new Range(at, at) }],
        } as unknown as TextDocumentChangeEvent;

        await StringSplitter.prototype.updateDocument.call(extension, event);
        await new Promise((resolve) => setImmediate(resolve));

        expect(applyEdits(afterEnter, edits)).toBe(`string st = "saample" +${newLine}" giga string";`);
    });
});
