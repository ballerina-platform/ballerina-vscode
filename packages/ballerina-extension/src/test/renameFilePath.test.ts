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

/**
 * @jest-environment node
 *
 * renameIdentifier takes the file a rename starts in relative to the project (a node's line range) or absolute (where
 * the language server says a connection's configurable is declared). Joining an absolute path to the project named a
 * file that doesn't exist, so renaming a connection's configurable found nothing to rename.
 */

import * as path from "path";
import { renamedFileEdits, renameFilePath, RenameTextEdit, textEditsBetween } from "../rpc-managers/bi-diagram/rename-path";

const PROJECT = path.resolve("/work/kafka_app");

describe("renameFilePath", () => {
    it("resolves a file named relative to the project inside it", () => {
        expect(renameFilePath(PROJECT, "main.bal")).toBe(path.join(PROJECT, "main.bal"));
        expect(renameFilePath(PROJECT, path.join("modules", "db", "db.bal")))
            .toBe(path.join(PROJECT, "modules", "db", "db.bal"));
    });

    it("INVARIANT: keeps an absolute path as it is, rather than nesting it in the project", () => {
        const declaredIn = path.join(PROJECT, "config.bal");
        expect(renameFilePath(PROJECT, declaredIn)).toBe(declaredIn);
    });
});

// renameIdentifier returns what a rename changed in its file, so a form can move the ranges it read before it.
describe("renamedFileEdits", () => {
    const edit = (character: number, newText: string): RenameTextEdit =>
        ({ newText, range: { start: { line: 2, character }, end: { line: 2, character: character + 1 } } });
    const file = path.join(PROJECT, "my app", "connections.bal");
    // The extension host turns a URI into a path with Uri.parse(uri).fsPath; decoding stands in for it here.
    const toPath = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, ""));

    it("picks the renamed file's edits, leaving the other files'", () => {
        const changes = {
            [`file://${file}`]: [edit(18, "pc")],
            [`file://${path.join(PROJECT, "main.bal")}`]: [edit(4, "pc")],
        };
        expect(renamedFileEdits(changes, file, toPath)).toEqual([edit(18, "pc")]);
    });

    it("INVARIANT: matches a URI the LS encodes differently from Uri.file() (an escaped space)", () => {
        const changes = { [`file://${file.replace(/ /g, "%20")}`]: [edit(18, "pc")] };
        expect(renamedFileEdits(changes, file, toPath)).toEqual([edit(18, "pc")]);
    });

    it("returns none when the rename did not edit the file", () => {
        expect(renamedFileEdits({ "file:///elsewhere.bal": [edit(1, "x")] }, file, toPath)).toEqual([]);
        expect(renamedFileEdits(undefined, file, toPath)).toEqual([]);
    });
});

// Saving a rename also formats the document, so its edits are read off the file before and after.
describe("textEditsBetween", () => {
    /** Applies one-line edits, given in the old coordinates, to the old text. */
    const apply = (before: string, edits: RenameTextEdit[]): string => {
        const lines = before.split("\n");
        const byLine = new Map<number, RenameTextEdit[]>();
        edits.forEach((e) => byLine.set(e.range.start.line, [...(byLine.get(e.range.start.line) ?? []), e]));
        byLine.forEach((lineEdits, line) => {
            let text = lines[line];
            [...lineEdits].sort((a, b) => b.range.start.character - a.range.start.character).forEach((e) => {
                text = text.slice(0, e.range.start.character) + e.newText + text.slice(e.range.end.character);
            });
            lines[line] = text;
        });
        return lines.join("\n");
    };

    it("describes a rename as one edit at the identifier", () => {
        const before = 'import ballerina/http;\n\nfinal http:Client httpClient = check new ("u"); // keep';
        const after = 'import ballerina/http;\n\nfinal http:Client pc = check new ("u"); // keep';
        const edits = textEditsBetween(before, after)!;
        expect(edits).toEqual([{ range: { start: { line: 2, character: 18 }, end: { line: 2, character: 28 } }, newText: "pc" }]);
        expect(apply(before, edits)).toBe(after);
    });

    // An unformatted line: the formatter also tightens the spaces after the renamed name, on the same line.
    it("INVARIANT: also describes what the formatting changed on the line", () => {
        const before = "final http:Client httpClient   =   check new (\"u\");\nint x = 1;";
        const after = "final http:Client pc = check new (\"u\");\nint x = 1;";
        const edits = textEditsBetween(before, after)!;
        expect(apply(before, edits)).toBe(after);
        const delta = edits.reduce((sum, e) => sum + e.newText.length - (e.range.end.character - e.range.start.character), 0);
        expect(delta).toBe(after.split("\n")[0].length - before.split("\n")[0].length);
        expect(edits.every((e) => e.range.start.line === 0 && e.range.end.line === 0)).toBe(true);
    });

    // A declaration with a long comment after it on the same line: the change is only the name, so the edit
    // must cover only the name, or the declaration's end (before the comment) would not move.
    it("INVARIANT: keeps a rename on a long line to the renamed name", () => {
        const comment = "// " + Array.from({ length: 300 }, (_, i) => `word${i}`).join(" ");
        const before = `final http:Client httpClient = check new ("u"); ${comment}`;
        const after = `final http:Client pc = check new ("u"); ${comment}`;
        expect(textEditsBetween(before, after)).toEqual([
            { range: { start: { line: 0, character: 18 }, end: { line: 0, character: 28 } }, newText: "pc" },
        ]);
    });

    // Too many changed tokens to diff: the one replacement still leaves out what the lines share at both ends.
    it("keeps the one-replacement fallback to the changed middle of the line", () => {
        const middle = (tag: string) => Array.from({ length: 600 }, (_, i) => `${tag}${i}`).join(" ");
        const before = `final x = [${middle("a")}]; // end`;
        const after = `final x = [${middle("b")}]; // end`;
        const edits = textEditsBetween(before, after)!;
        expect(edits).toHaveLength(1);
        expect(edits[0].range.start.character).toBe("final x = [".length);
        expect(edits[0].range.end.character).toBe(before.length - "]; // end".length);
        expect(apply(before, edits)).toBe(after);
    });

    it("returns no edits for an unchanged file", () => {
        expect(textEditsBetween("a\nb", "a\nb")).toEqual([]);
    });

    it("returns undefined when the formatting changed the number of lines", () => {
        expect(textEditsBetween("int x = 1; int y = 2;", "int x = 1;\nint y = 2;")).toBeUndefined();
    });
});
