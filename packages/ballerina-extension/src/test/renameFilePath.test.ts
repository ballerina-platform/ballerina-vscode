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
import { loadFixtures } from "@wso2/test-config/fixtures";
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
// Corpus: fixtures/rename-edits/issue-*.json, files before a rename and after it was saved.
interface RenameEditsCase { name: string; before: string; after: string; keep: string[]; }
const corpus: RenameEditsCase[] = loadFixtures<{ cases: RenameEditsCase[] }>(__dirname, "fixtures", "rename-edits")
    .flatMap((fixture) => fixture.data.cases);

/**
 * The character offset of a position in `text`, with LF, CRLF and a lone CR as line breaks (as textEditsBetween
 * counts them); a position past the end of its line, inside a CRLF, or past the text, is an error.
 */
const offsetOf = (text: string, line: number, character: number): number => {
    const lines = text.split(/\r\n|\r|\n/);
    const breaks = text.match(/\r\n|\r|\n/g) ?? [];
    if (!Number.isInteger(line) || line < 0 || line >= lines.length
        || !Number.isInteger(character) || character < 0 || character > lines[line].length) {
        throw new Error(`Position ${line}:${character} is outside the text (${lines.length} lines)`);
    }
    return lines.slice(0, line).reduce((sum, l, i) => sum + l.length + breaks[i].length, 0) + character;
};

/** Applies edits, given in the coordinates of `text`, to it. */
const apply = (text: string, edits: RenameTextEdit[]): string =>
    edits
        .map((e) => ({ from: offsetOf(text, e.range.start.line, e.range.start.character),
            to: offsetOf(text, e.range.end.line, e.range.end.character), newText: e.newText }))
        .sort((a, b) => b.from - a.from || b.to - a.to)
        .reduce((result, e) => result.slice(0, e.from) + e.newText + result.slice(e.to), text);

describe("textEditsBetween", () => {
    it("has a corpus", () => {
        expect(corpus.length).toBeGreaterThan(0);
    });

    describe.each(corpus.map((c) => [c.name, c] as const))("INVARIANT over the corpus: %s", (_name, c) => {
        const edits = textEditsBetween(c.before, c.after)!;

        it("gives edits that turn the file before into the file after", () => {
            expect(edits).toBeDefined();
            expect(apply(c.before, edits)).toBe(c.after);
        });

        it("leaves the text the two share untouched", () => {
            for (const kept of c.keep) {
                const from = c.before.indexOf(kept);
                expect(from).toBeGreaterThanOrEqual(0);
                const to = from + kept.length;
                for (const e of edits) {
                    const start = offsetOf(c.before, e.range.start.line, e.range.start.character);
                    const end = offsetOf(c.before, e.range.end.line, e.range.end.character);
                    // An edit may sit at either end of the kept text, but not inside it.
                    expect(end <= from || start >= to).toBe(true);
                }
            }
        });
    });

    it("rejects, in this test's own oracle, a position past the end of its line", () => {
        expect(() => offsetOf("ab\ncd", 0, 3)).toThrow();
        expect(() => offsetOf("ab\ncd", 2, 0)).toThrow();
        expect(offsetOf("ab\ncd", 1, 2)).toBe(5);
    });

    it("counts, in this test's own oracle, CRLF and a lone CR as line breaks", () => {
        expect(() => offsetOf("ab\r\ncd", 0, 3)).toThrow();
        expect(offsetOf("ab\r\ncd", 0, 2)).toBe(2);
        expect(offsetOf("ab\r\ncd", 1, 1)).toBe(5);
        expect(offsetOf("ab\rcd", 1, 0)).toBe(3);
        expect(offsetOf("a\r\nb\rc\nd", 3, 1)).toBe(8);
    });

    it("returns no edits for an unchanged file", () => {
        expect(textEditsBetween("a\nb", "a\nb")).toEqual([]);
    });

    it("diffs a large file whose rename changes little of it", () => {
        const file = (name: string) => Array.from({ length: 20000 }, (_, i) => `int v${i} = ${i % 50 === 0 ? name : "1"};`).join("\n");
        const edits = textEditsBetween(file("httpClient"), file("pc"))!;
        expect(edits).toHaveLength(400);
        expect(apply(file("httpClient"), edits)).toBe(file("pc"));
    });

    it("returns undefined when the change is too large to diff", () => {
        const lines = (tag: string) => Array.from({ length: 1001 }, (_, i) => `${tag}${i}`).join("\n");
        expect(textEditsBetween(lines("a"), lines("b"))).toBeUndefined();
    });
});

// The side panel's rename log moves a form's ranges through these edits; its corpus holds them as textEditsBetween
// gives them, with the nodes they must keep covering. Pinning them here keeps the two corpora one.
// Corpus: ballerina-side-panel/src/test/fixtures/formatted-renames/issue-*.json.
interface FormattedRenameCase { name: string; before: string; after: string; edits: RenameTextEdit[]; }
const formattedRenames: FormattedRenameCase[] = loadFixtures<{ cases: FormattedRenameCase[] }>(
    path.resolve(__dirname, "../../../ballerina-side-panel/src/test"), "fixtures", "formatted-renames"
).flatMap((fixture) => fixture.data.cases);

describe("textEditsBetween over the side panel's formatted-rename corpus", () => {
    it("has cases", () => {
        expect(formattedRenames.length).toBeGreaterThan(0);
    });

    it.each(formattedRenames.map((c) => [c.name, c] as const))(
        "INVARIANT: gives the edits the side panel's log is tested with, and they turn the file before into the file after: %s",
        (_name, c) => {
            expect(textEditsBetween(c.before, c.after)).toEqual(c.edits);
            expect(apply(c.before, c.edits)).toBe(c.after);
        }
    );
});
