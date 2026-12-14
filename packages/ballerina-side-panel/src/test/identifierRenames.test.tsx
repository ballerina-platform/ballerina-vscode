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

// In-place renames move the identifiers after them on the same line, while the form keeps the
// ranges it read at load. Renaming a data mapper and then one of its inputs sent the input's
// rename to its load-time column, where the LS found nothing to rename: the save then wrote the
// new name into the signature and left every usage under the old one.

import React from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { LineRange } from "@wso2/ballerina-core";
import type { FormField } from "../components/Form/types";
import { IdentifierEditor } from "../components/editors/IdentifierEditor";
import { IdentifierRenameLog, renameEditsFromTextEdits, sameFile, shiftRangeForRenames } from "../components/editors/identifierRenames";
import { loadFixtures } from "@wso2/test-config/fixtures";
import { renderWithForm } from "./formHarness";
import { TestRpcContext } from "./rpcHarness";

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("./rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext };
});

// `function transformPerson(Person person, Address address) returns Employee => ...` on line 4.
const range = (offset: number, name: string, line = 4): LineRange => ({
    fileName: "data_mappings.bal",
    startLine: { line, offset },
    endLine: { line, offset: offset + name.length },
});
const nameRange = () => range(9, "transformPerson");
const personRange = () => range(32, "person");
const addressRange = () => range(48, "address");

describe("shiftRangeForRenames", () => {
    const renameFunction = { fileName: "data_mappings.bal", line: 4, offset: 9, delta: -10 };

    it("moves what follows a rename on its line by the change in length", () => {
        expect(shiftRangeForRenames(personRange(), [[renameFunction]])).toEqual(range(22, "person"));
    });

    it("leaves the renamed identifier's start in place and moves its end", () => {
        expect(shiftRangeForRenames(nameRange(), [[renameFunction]])).toEqual(range(9, "toEmp"));
    });

    it("leaves what precedes a rename, or sits on another line or in another file, in place", () => {
        const before = range(2, "fn");
        const nextLine = range(32, "person", 5);
        const otherFile = { ...personRange(), fileName: "main.bal" };
        for (const unmoved of [before, nextLine, otherFile]) {
            expect(shiftRangeForRenames(unmoved, [[renameFunction]])).toBe(unmoved);
        }
    });

    it("applies renames in order, each in the coordinates the previous one left", () => {
        const renamePerson = { fileName: "data_mappings.bal", line: 4, offset: 22, delta: -5 };
        expect(shiftRangeForRenames(addressRange(), [[renameFunction], [renamePerson]])).toEqual(range(33, "address"));
    });

    // `function f(int a, int b = a, string c)` renaming `a` -> `abc` edits both `a`s (offsets 15
    // and 26), so `c` moves from 36 to 40. With the LS's edits the log sees the reference too.
    it("moves what follows a reference to the renamed identifier on the same line", () => {
        const renameA = [
            { fileName: "data_mappings.bal", line: 4, offset: 15, endOffset: 16, delta: 2 },
            { fileName: "data_mappings.bal", line: 4, offset: 26, endOffset: 27, delta: 2 },
        ];
        expect(shiftRangeForRenames(range(36, "c"), [renameA])).toEqual(range(40, "c"));
        // Between the two edits only the first applies; both are in the coordinates before the rename.
        expect(shiftRangeForRenames(range(22, "b"), [renameA])).toEqual(range(24, "b"));
    });

    // Only the edit at the identifier is known (an LS that sends no edits): the reference is missed.
    it("falls back to the edit at the identifier alone", () => {
        const renameA = { fileName: "data_mappings.bal", line: 4, offset: 15, delta: 2 };
        expect(shiftRangeForRenames(range(36, "c"), [[renameA]])).toEqual(range(38, "c"));
    });

    // A node's range starts before its name and ends after it: only the end moves (#2830).
    it("moves only the end of a range that encloses the rename", () => {
        const node = { fileName: "connections.bal", startLine: { line: 2, offset: 0 }, endLine: { line: 2, offset: 59 } };
        const renameClient = [{ fileName: "connections.bal", line: 2, offset: 18, endOffset: 28, delta: 8 }];
        expect(shiftRangeForRenames(node, [renameClient])).toEqual({ ...node, endLine: { line: 2, offset: 67 } });
    });
});

// The MCP toolkit form resolves its node's file to an absolute path, while the name field's range keeps
// the LS's relative one: the rename's edits (tagged with the field's file) must still move the node.
describe("sameFile", () => {
    it("takes an absolute name and the relative one it ends with for the same file", () => {
        expect(sameFile("/work/app/agents.bal", "agents.bal")).toBe(true);
        expect(sameFile("modules/db/db.bal", "/work/app/modules/db/db.bal")).toBe(true);
        expect(sameFile("C:\\work\\app\\agents.bal", "agents.bal")).toBe(true);
    });

    it("INVARIANT: keeps two relative names apart unless they are equal (same name, other module)", () => {
        expect(sameFile("main.bal", "main.bal")).toBe(true);
        expect(sameFile("modules/db/main.bal", "main.bal")).toBe(false);
    });

    it("keeps different files apart", () => {
        expect(sameFile("/work/app/agents.bal", "connections.bal")).toBe(false);
        expect(sameFile("/work/app/xagents.bal", "agents.bal")).toBe(false);
        expect(sameFile("/work/app/agents.bal", "/other/agents.bal")).toBe(false);
    });

    it("moves a host range named absolute by a rename tagged with the relative name", () => {
        const log = new IdentifierRenameLog();
        const node = { fileName: "/work/app/agents.bal", startLine: { line: 3, offset: 0 }, endLine: { line: 3, offset: 60 } };
        log.trackHostRange(node);
        log.record([{ fileName: "agents.bal", line: 3, offset: 22, endOffset: 30, delta: 6 }]);
        expect(log.current(node)).toEqual({ ...node, endLine: { line: 3, offset: 66 } });
    });
});

describe("renameEditsFromTextEdits", () => {
    const edit = (line: number, start: number, end: number, newText: string, endLine = line) =>
        ({ newText, range: { start: { line, character: start }, end: { line: endLine, character: end } } });

    it("turns each one-line LS edit into a change in length at its place", () => {
        expect(renameEditsFromTextEdits("main.bal", [edit(4, 15, 16, "abc"), edit(7, 3, 9, "x")])).toEqual([
            { fileName: "main.bal", line: 4, offset: 15, endLine: 4, endOffset: 16, delta: 2, newLines: 0, lastLineLength: 3 },
            { fileName: "main.bal", line: 7, offset: 3, endLine: 7, endOffset: 9, delta: -5, newLines: 0, lastLineLength: 1 },
        ]);
    });

    // The formatting after a rename can add or remove lines; those edits are kept with what they do to lines.
    it("keeps an edit that adds or removes lines, with the line breaks it writes", () => {
        expect(renameEditsFromTextEdits("main.bal", [edit(4, 0, 0, "\n", 4), edit(6, 0, 0, "", 8)])).toEqual([
            { fileName: "main.bal", line: 4, offset: 0, endLine: 4, endOffset: 0, delta: 1, newLines: 1, lastLineLength: 0 },
            { fileName: "main.bal", line: 6, offset: 0, endLine: 8, endOffset: 0, delta: 0, newLines: 0, lastLineLength: 0 },
        ]);
        expect(renameEditsFromTextEdits("main.bal", undefined)).toEqual([]);
    });

    // The host's diff counts a lone CR as a line break too; so must the log, or what follows it stays on its old line.
    it("counts every line break the host's diff does: LF, CRLF and a lone CR", () => {
        const insert = (newText: string) => renameEditsFromTextEdits("main.bal",
            [{ newText, range: { start: { line: 0, character: 1 }, end: { line: 0, character: 2 } } }])[0];
        for (const newText of ["\nxy", "\r\nxy", "\rxy"]) {
            expect(insert(newText)).toMatchObject({ newLines: 1, lastLineLength: 2 });
        }
        const b: LineRange = { fileName: "main.bal", startLine: { line: 0, offset: 2 }, endLine: { line: 0, offset: 3 } };
        expect(shiftRangeForRenames(b, [[insert("\r")]]))
            .toEqual({ ...b, startLine: { line: 1, offset: 0 }, endLine: { line: 1, offset: 1 } });
    });
});

// Corpus: fixtures/renames/issue-*.json. Each case is a source file, the text of a form's node in it, and what
// happens while the form is open: renames made in the form, renames the log does not see, and the host passing
// its range again (rebuilt from what it read, re-read from the source, or refreshed while a rename is in flight).
type RenameStep =
    | { rename: [string, string] }
    | { renameOutside: [string, string] }
    | { rebuild: true }
    | { reread: true }
    | { refreshInFlight: [string, string] };
interface RenameScenario {
    name: string;
    file: string;
    hostFile?: string;
    source: string;
    node: string;
    steps: RenameStep[];
    expect: string;
}
const scenarios: RenameScenario[] = loadFixtures<{ cases: RenameScenario[] }>(__dirname, "fixtures", "renames")
    .flatMap((fixture) => fixture.data.cases);

/** The LS's edits for renaming every whole-word `from` in `text` to `to`. */
const renameEdits = (text: string, from: string, to: string) => {
    const lines = text.split("\n");
    const pattern = new RegExp(`(?<![\\w$])${from.replace(/[$]/g, "\\$")}(?![\\w$])`, "g");
    return lines.flatMap((line, index) => [...line.matchAll(pattern)].map((m) => ({
        newText: to,
        range: { start: { line: index, character: m.index! }, end: { line: index, character: m.index! + from.length } },
    })));
};
const applyRename = (text: string, from: string, to: string) =>
    text.split("\n").map((line) => line.replace(new RegExp(`(?<![\\w$])${from}(?![\\w$])`, "g"), to)).join("\n");

/** Where `snippet` is in `text`: its first occurrence, on one line. */
const locate = (text: string, snippet: string, fileName: string): LineRange => {
    const lines = text.split("\n");
    const line = lines.findIndex((l) => l.includes(snippet));
    if (line < 0) {
        throw new Error(`"${snippet}" is not in the source:\n${text}`);
    }
    const offset = lines[line].indexOf(snippet);
    return { fileName, startLine: { line, offset }, endLine: { line, offset: offset + snippet.length } };
};

describe("IdentifierRenameLog over the rename corpus", () => {
    it("has scenarios", () => {
        expect(scenarios.length).toBeGreaterThan(0);
    });

    it.each(scenarios.map((s) => [s.name, s] as const))(
        "INVARIANT: the host's range covers the node where the source now has it: %s",
        (_name, s) => {
            const hostFile = s.hostFile ?? s.file;
            const log = new IdentifierRenameLog();
            let text = s.source;
            let nodeText = s.node;
            const read = locate(text, nodeText, hostFile);
            let host = log.trackHostRange(read)!;
            const renameInForm = ([from, to]: [string, string], refresh: boolean) => {
                const slot = log.begin();
                const edits = renameEdits(text, from, to);
                text = applyRename(text, from, to);
                nodeText = applyRename(nodeText, from, to);
                if (refresh) {
                    host = log.trackHostRange(locate(text, nodeText, hostFile))!;
                }
                log.complete(slot, renameEditsFromTextEdits(s.file, edits));
            };
            for (const step of s.steps) {
                if ("rename" in step) {
                    renameInForm(step.rename, false);
                } else if ("refreshInFlight" in step) {
                    renameInForm(step.refreshInFlight, true);
                } else if ("renameOutside" in step) {
                    const [from, to] = step.renameOutside;
                    text = applyRename(text, from, to);
                    nodeText = applyRename(nodeText, from, to);
                } else if ("rebuild" in step) {
                    host = log.trackHostRange({ ...read, startLine: { ...read.startLine }, endLine: { ...read.endLine } })!;
                } else {
                    host = log.trackHostRange(locate(text, nodeText, hostFile), true)!;
                }
            }
            expect(nodeText).toBe(s.expect);
            expect(log.current(host)).toEqual(locate(text, nodeText, hostFile));
        }
    );
});

// Saving a rename formats the document too, which can join, split, add or remove lines. The extension reads the
// edits off the file before and after (textEditsBetween); the corpus holds what it gives for each case, and the
// extension's tests check it still gives exactly those.
// Corpus: fixtures/formatted-renames/issue-*.json.
interface FormattedRenameCase {
    name: string;
    before: string;
    after: string;
    edits: { range: { start: { line: number; character: number }; end: { line: number; character: number } }; newText: string }[];
    nodes: { before: string; after: string }[];
}
const formattedRenames: FormattedRenameCase[] = loadFixtures<{ cases: FormattedRenameCase[] }>(
    __dirname, "fixtures", "formatted-renames"
).flatMap((fixture) => fixture.data.cases);

/** Where `snippet` is in `text`, across lines: its first occurrence. */
const locateAcrossLines = (text: string, snippet: string, fileName: string): LineRange => {
    const from = text.indexOf(snippet);
    if (from < 0) {
        throw new Error(`"${snippet}" is not in the source:\n${text}`);
    }
    const at = (index: number) => {
        const lines = text.slice(0, index).split("\n");
        return { line: lines.length - 1, offset: lines[lines.length - 1].length };
    };
    return { fileName, startLine: at(from), endLine: at(from + snippet.length) };
};

describe("IdentifierRenameLog over the formatted-rename corpus", () => {
    it("has cases", () => {
        expect(formattedRenames.length).toBeGreaterThan(0);
    });

    it.each(formattedRenames.flatMap((c) => c.nodes.map((node) => [c.name, node.after, c, node] as const)))(
        "INVARIANT: the host's range covers the node where the source now has it, and is trusted: %s (%s)",
        (_name, _node, c, node) => {
            const log = new IdentifierRenameLog();
            const host = log.trackHostRange(locateAcrossLines(c.before, node.before, "main.bal"))!;
            log.complete(log.begin(), renameEditsFromTextEdits("main.bal", c.edits));
            expect(log.current(host)).toEqual(locateAcrossLines(c.after, node.after, "main.bal"));
            expect(log.isTrusted(host)).toBe(true);
        }
    );
});

describe("IdentifierRenameLog", () => {
    const rename = { fileName: "data_mappings.bal", line: 4, offset: 9, delta: -10 };

    it("moves a tracked range by the renames applied after it was tracked", () => {
        const log = new IdentifierRenameLog();
        const person = personRange();
        log.track(person);
        log.record(rename);
        expect(log.current(person)).toEqual(range(22, "person"));
    });

    // A form given the same fields again (e.g. after a type is created) keeps their place.
    it("keeps a range's place when it is tracked again", () => {
        const log = new IdentifierRenameLog();
        const person = personRange();
        log.track(person);
        log.record(rename);
        log.track(person);
        expect(log.current(person)).toEqual(range(22, "person"));
    });

    // A range read after the rename already reflects it.
    it("does not move a range first tracked after the rename", () => {
        const log = new IdentifierRenameLog();
        log.record(rename);
        const fresh = range(22, "person");
        log.track(fresh);
        expect(log.current(fresh)).toEqual(fresh);
    });

    it("returns an untracked range unchanged", () => {
        const log = new IdentifierRenameLog();
        log.record(rename);
        const untracked = personRange();
        expect(log.current(untracked)).toBe(untracked);
        expect(log.current(undefined)).toBeUndefined();
    });

    // A rename takes its place before it edits the source: a range read while it is in flight already
    // reflects it, so the rename must not move it again (the host refreshes on the source change, which
    // can reach the form before the rename's answer does).
    it("does not move a range read while the rename is in flight", () => {
        const log = new IdentifierRenameLog();
        const stale = personRange();
        log.track(stale);
        const slot = log.begin();
        const fresh = range(22, "person");
        log.track(fresh);
        log.complete(slot, rename);
        expect(log.current(stale)).toEqual(range(22, "person"));
        expect(log.current(fresh)).toBe(fresh);
    });

    it("moves nothing for a rename that never completes", () => {
        const log = new IdentifierRenameLog();
        const person = personRange();
        log.track(person);
        log.begin();
        expect(log.current(person)).toEqual(person);
    });

    // A host that builds its range on every render (EditConfigurableVariables) passes a new object with
    // the values it read at load: it is the same reading, so the renames since still move it.
    it("keeps a host range rebuilt with the same span as the reading it came from", () => {
        const log = new IdentifierRenameLog();
        const first = log.trackHostRange(personRange());
        log.record(rename);
        const rebuilt = log.trackHostRange(personRange());
        expect(rebuilt).toBe(first);
        expect(log.current(rebuilt)).toEqual(range(22, "person"));
    });

    // A host that reads the source again passes a different span: it already reflects the renames.
    it("starts a host range with a new span afresh", () => {
        const log = new IdentifierRenameLog();
        log.trackHostRange(personRange());
        log.record(rename);
        const reread = range(22, "person");
        expect(log.trackHostRange(reread)).toBe(reread);
        expect(log.current(reread)).toBe(reread);
    });

    // Renames that cancel out (the name +4, then a configurable on the same line -4, renamed outside the
    // form) leave the node where it was first read. The host's re-read over the same span is the truth.
    it("starts a re-read host range afresh even over the same span", () => {
        const log = new IdentifierRenameLog();
        log.trackHostRange(personRange());
        log.record({ fileName: "data_mappings.bal", line: 4, offset: 9, delta: 4 });
        const reread = personRange();
        expect(log.trackHostRange(reread, true)).toBe(reread);
        expect(log.current(reread)).toBe(reread);
        // The same re-read object again, on a later render, keeps its place.
        expect(log.trackHostRange(reread, true)).toBe(reread);
    });

    it("tracks the ranges of the fields and of the parameters they hold", () => {
        const log = new IdentifierRenameLog();
        const name = nameRange();
        const person = personRange();
        log.trackFields([
            { key: "functionName", lineRange: name },
            { key: "parameters", paramManagerProps: { paramValues: [{ identifierRange: person }] } },
        ] as unknown as FormField[]);
        log.record(rename);
        expect(log.current(name)).toEqual(range(9, "toEmp"));
        expect(log.current(person)).toEqual(range(22, "person"));
    });

    // The LS's edits alone leave out the formatting, which may have moved lines: a range read before
    // may then cover something else, and is not to be saved at until it is read again.
    it("does not trust a range moved by a rename whose edits are not exact, until it is read again", () => {
        const log = new IdentifierRenameLog();
        const person = personRange();
        log.track(person);
        log.complete(log.begin(), rename, false);
        expect(log.isTrusted(person)).toBe(false);
        const fresh = range(22, "person");
        log.track(fresh);
        expect(log.isTrusted(fresh)).toBe(true);
        expect(log.isTrusted(undefined)).toBe(true);
    });

    // An edit from the middle of a node into what follows it leaves no place in the new text that is
    // the node's end: the end goes to the end of the new text, and the range is not trusted.
    it("does not trust a range an edit replaced text across, and keeps it from running past the edit", () => {
        const log = new IdentifierRenameLog();
        const node: LineRange = { fileName: "main.bal", startLine: { line: 0, offset: 0 }, endLine: { line: 1, offset: 10 } };
        log.track(node);
        // Old (1, 5) to (2, 3) replaced by "xy".
        log.record({ fileName: "main.bal", line: 1, offset: 5, endLine: 2, endOffset: 3, delta: 0, newLines: 0, lastLineLength: 2 });
        expect(log.current(node)).toEqual({ ...node, endLine: { line: 1, offset: 7 } });
        expect(log.isTrusted(node)).toBe(false);
    });

    // Text inserted right at a range's end (a blank line the formatter adds after the node) or right at its start
    // (indentation) belongs outside it.
    it("keeps text inserted at a range's end after it, and at its start before it", () => {
        const insert = (line: number, offset: number, text: string) =>
            renameEditsFromTextEdits("main.bal", [{ newText: text, range: { start: { line, character: offset }, end: { line, character: offset } } }]);
        const node: LineRange = { fileName: "main.bal", startLine: { line: 2, offset: 0 }, endLine: { line: 2, offset: 10 } };
        expect(shiftRangeForRenames(node, [insert(2, 10, "\n")])).toEqual(node);
        expect(shiftRangeForRenames(node, [insert(2, 0, "    ")]))
            .toEqual({ ...node, startLine: { line: 2, offset: 4 }, endLine: { line: 2, offset: 14 } });
    });

    it("knows a rename is in flight from its beginning until it completes", () => {
        const log = new IdentifierRenameLog();
        expect(log.isRenaming()).toBe(false);
        const slot = log.begin();
        expect(log.isRenaming()).toBe(true);
        expect(log.isPending(slot)).toBe(true);
        log.complete(slot, rename);
        expect(log.isRenaming()).toBe(false);
        expect(log.isPending(slot)).toBe(false);
    });

    // A host learns both that a rename of its own is under way (isRenaming) and when it has its edits.
    it("tells its subscribers when a rename begins and when it gets its edits", () => {
        const log = new IdentifierRenameLog();
        const renaming: boolean[] = [];
        const stop = log.subscribe(() => renaming.push(log.isRenaming()));
        const slot = log.begin();
        log.complete(slot, rename);
        log.record(rename);
        expect(renaming).toEqual([true, false, false]);
        stop();
        log.record(rename);
        expect(renaming).toHaveLength(3);
    });
});

// L2: the reported flow, through the real editor. The function name and an input are renamed in
// place one after the other, as from the data mapper's configure form and its input editor.
describe("IdentifierEditor in-place renames", () => {
    const identifierField = (key: string, value: string, lineRange: LineRange): FormField => ({
        key,
        label: key,
        type: "IDENTIFIER",
        value,
        optional: false,
        editable: false,
        enabled: true,
        documentation: "",
        lineRange,
        types: [{ fieldType: "IDENTIFIER", selected: true }],
    });

    // The toolkit renders web components, so they are found by their attributes and the edited
    // name is typed through `input`, which is what the toolkit's TextField listens to.
    const renameTo = async (fieldKey: string, fieldIndex: number, newName: string) => {
        fireEvent.click(document.querySelectorAll('[title="Rename"]')[fieldIndex]);
        const input = await waitFor(() => {
            const editing = document.querySelector(`vscode-text-field#${fieldKey}:not([readonly])`);
            expect(editing).not.toBeNull();
            return editing!;
        });
        (input as HTMLInputElement).value = newName;
        fireEvent.input(input);
        await act(async () => {
            fireEvent.click(screen.getByText("Save"));
        });
        await waitFor(() => expect(screen.queryByText("Save")).toBeNull());
    };

    it("renames each identifier where it is now, not where it was read", async () => {
        const renameIdentifier = jest.fn(async () => ({ renamed: true, textEdits: [] }));
        const rpcClient = {
            getBIDiagramRpcClient: () => ({
                renameIdentifier,
                getExpressionDiagnostics: jest.fn(async () => ({ diagnostics: [] })),
            }),
        };
        const fields = [
            identifierField("functionName", "transformPerson", nameRange()),
            identifierField("person", "person", personRange()),
            identifierField("address", "address", addressRange()),
        ];
        const log = new IdentifierRenameLog();
        log.trackFields(fields);

        renderWithForm(
            <TestRpcContext.Provider value={{ rpcClient }}>
                {fields.map((field) => <IdentifierEditor key={field.key} field={field} />)}
            </TestRpcContext.Provider>,
            { defaultValues: { functionName: "transformPerson", person: "person", address: "address" }, renameLog: log }
        );

        await renameTo("functionName", 0, "toEmp");
        await renameTo("person", 1, "p");
        await renameTo("address", 2, "addr");

        const positions = (renameIdentifier.mock.calls as unknown as [{ position: unknown; newName: string }][])
            .map(([request]) => [request.newName, request.position]);
        expect(positions).toEqual([
            ["toEmp", { line: 4, character: 9 }],
            ["p", { line: 4, character: 22 }],
            ["addr", { line: 4, character: 33 }],
        ]);
    });

    // `issue-number` goes into the source as `issue\-number`, one character longer than typed, so the
    // log must shift what follows by the length of the name the source has.
    it("moves what follows a rename by the length of the escaped name the source has", async () => {
        const renameIdentifier = jest.fn(async () => ({ renamed: true, textEdits: [] }));
        const rpcClient = {
            getBIDiagramRpcClient: () => ({
                renameIdentifier,
                getExpressionDiagnostics: jest.fn(async () => ({ diagnostics: [] })),
            }),
        };
        const fields = [
            identifierField("person", "person", personRange()),
            identifierField("address", "address", addressRange()),
        ];
        const log = new IdentifierRenameLog();
        log.trackFields(fields);

        const { getForm } = renderWithForm(
            <TestRpcContext.Provider value={{ rpcClient }}>
                {fields.map((field) => <IdentifierEditor key={field.key} field={field} />)}
            </TestRpcContext.Provider>,
            { defaultValues: { person: "person", address: "address" }, renameLog: log }
        );

        await renameTo("person", 0, "issue-number");
        await renameTo("address", 1, "addr");

        expect(getForm().getValues("person")).toBe("issue\\-number");
        const positions = (renameIdentifier.mock.calls as unknown as [{ position: unknown; newName: string }][])
            .map(([request]) => [request.newName, request.position]);
        expect(positions).toEqual([
            ["issue-number", { line: 4, character: 32 }],
            ["addr", { line: 4, character: 48 + "issue\\-number".length - "person".length }],
        ]);
    });

    // The LS found nothing to rename, or the request failed, so the source keeps the old name:
    // neither the form nor the log may take the new one, or the next rename on the line lands on
    // the wrong column. The editor stays open and says so.
    it.each([
        ["the LS applies no edit", async () => ({ renamed: false, textEdits: [] })],
        ["the rename request fails", async (): Promise<{ renamed: boolean; textEdits: [] }> => { throw new Error("LS unavailable"); }],
    ])("keeps the old name and logs nothing when %s", async (_case, rename) => {
        const renameIdentifier = jest.fn(rename);
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const rpcClient = {
            getBIDiagramRpcClient: () => ({
                renameIdentifier,
                getExpressionDiagnostics: jest.fn(async () => ({ diagnostics: [] })),
            }),
        };
        const field = identifierField("person", "person", personRange());
        const log = new IdentifierRenameLog();
        log.trackFields([field]);
        const address = addressRange();
        log.track(address);

        const { getForm } = renderWithForm(
            <TestRpcContext.Provider value={{ rpcClient }}>
                <IdentifierEditor field={field} />
            </TestRpcContext.Provider>,
            { defaultValues: { person: "person" }, renameLog: log }
        );

        fireEvent.click(document.querySelector('[title="Rename"]')!);
        const input = await waitFor(() => {
            const editing = document.querySelector("vscode-text-field#person:not([readonly])");
            expect(editing).not.toBeNull();
            return editing!;
        });
        (input as HTMLInputElement).value = "p";
        fireEvent.input(input);
        await act(async () => {
            fireEvent.click(screen.getByText("Save"));
        });

        expect(renameIdentifier).toHaveBeenCalledTimes(1);
        expect(screen.getByText("Save")).toBeTruthy();
        expect(getForm().getValues("person")).toBe("person");
        expect(field.value).toBe("person");
        expect(log.current(address)).toEqual(address);
        expect(await screen.findByText(/Could not rename/)).toBeTruthy();
        consoleError.mockRestore();
    });

    // `function f(int a, int b = a, string c)` on line 4: renaming `a` also renames its reference
    // in `b`'s default, on the same line. The LS's edits move `c` past both, so its rename lands on it.
    it("renames the next identifier past a renamed reference on the same line", async () => {
        const edit = (start: number, newText: string) =>
            ({ newText, range: { start: { line: 4, character: start }, end: { line: 4, character: start + 1 } } });
        const renameIdentifier = jest.fn(async ({ newName }: { newName: string }) => (newName === "abc"
            ? { renamed: true, textEdits: [edit(15, "abc"), edit(26, "abc")] }
            : { renamed: true, textEdits: [edit(40, newName)] }));
        const rpcClient = {
            getBIDiagramRpcClient: () => ({
                renameIdentifier,
                getExpressionDiagnostics: jest.fn(async () => ({ diagnostics: [] })),
            }),
        };
        const fields = [
            identifierField("a", "a", range(15, "a")),
            identifierField("c", "c", range(36, "c")),
        ];
        const log = new IdentifierRenameLog();
        log.trackFields(fields);

        renderWithForm(
            <TestRpcContext.Provider value={{ rpcClient }}>
                {fields.map((field) => <IdentifierEditor key={field.key} field={field} />)}
            </TestRpcContext.Provider>,
            { defaultValues: { a: "a", c: "c" }, renameLog: log }
        );

        await renameTo("a", 0, "abc");
        await renameTo("c", 1, "cee");

        const positions = (renameIdentifier.mock.calls as unknown as [{ position: unknown; newName: string }][])
            .map(([request]) => [request.newName, request.position]);
        expect(positions).toEqual([
            ["abc", { line: 4, character: 15 }],
            ["cee", { line: 4, character: 40 }],
        ]);
        expect(log.current(fields[1].lineRange)).toEqual(range(40, "cee"));
        expect(log.isTrusted(fields[1].lineRange)).toBe(true);
    });

    // The extension host tells the views about the rename before it answers. A host that reads its
    // node again then passes a range the rename already moved; the rename must not move it twice.
    it("does not move a range the host read again while the rename was in flight", async () => {
        const log = new IdentifierRenameLog();
        const stale = range(0, "function transformPerson(Person person)");
        log.track(stale);
        const fresh = range(0, "function toEmp(Person person)");
        const renameIdentifier = jest.fn(async () => {
            log.track(fresh);
            return {
                renamed: true,
                textEdits: [{ newText: "toEmp", range: { start: { line: 4, character: 9 }, end: { line: 4, character: 24 } } }],
            };
        });
        const rpcClient = {
            getBIDiagramRpcClient: () => ({
                renameIdentifier,
                getExpressionDiagnostics: jest.fn(async () => ({ diagnostics: [] })),
            }),
        };
        const field = identifierField("functionName", "transformPerson", nameRange());
        log.trackFields([field]);

        renderWithForm(
            <TestRpcContext.Provider value={{ rpcClient }}>
                <IdentifierEditor field={field} />
            </TestRpcContext.Provider>,
            { defaultValues: { functionName: "transformPerson" }, renameLog: log }
        );

        await renameTo("functionName", 0, "toEmp");

        expect(log.current(fresh)).toBe(fresh);
        expect(log.current(stale)).toEqual(fresh);
        // It may also have been read before the rename and delivered late (below): the two readings disagree, so
        // the form is not to save at it until it reads it again. The range read before the rename is still trusted.
        expect(log.isTrusted(fresh)).toBe(false);
        expect(log.isTrusted(stale)).toBe(true);
    });

    // A host's read started before the rename and answered while it was in flight: the range is from before the
    // rename, though the log first sees it after the rename began. The log can't tell it from a reading after the
    // rename, so it trusts it only where both agree: where the rename's edits leave it.
    it("does not trust a range first seen while a rename was in flight, unless the rename leaves it where it is", () => {
        const log = new IdentifierRenameLog();
        const slot = log.begin();
        const lateStale = range(0, "function transformPerson(Person person)");
        const below = range(0, "int x = 1;", 6);
        log.track(lateStale);
        log.track(below);

        expect(log.isTrusted(lateStale)).toBe(false);
        expect(log.isTrusted(below)).toBe(false);

        log.complete(slot, [{ fileName: "data_mappings.bal", line: 4, offset: 9, delta: -10 }]);

        expect(log.isTrusted(lateStale)).toBe(false);
        expect(log.isTrusted(below)).toBe(true);
        expect(log.current(below)).toBe(below);
    });

    it("does not trust a range first seen while a rename was in flight when that rename was not exact", () => {
        const log = new IdentifierRenameLog();
        const slot = log.begin();
        const below = range(0, "int x = 1;", 6);
        log.track(below);
        log.complete(slot, [{ fileName: "data_mappings.bal", line: 4, offset: 9, delta: -10 }], false);

        expect(log.isTrusted(below)).toBe(false);
    });

    // After a rename the log could not follow, the next identifier's range may be on another identifier: renaming
    // there could rename the wrong one, so the form says it can't, and asks the LS for nothing.
    it("does not rename at a range a rename that left out the formatting may have moved", async () => {
        const renameIdentifier = jest.fn(async () => ({
            renamed: true,
            exact: false,
            textEdits: [{ newText: "toEmp", range: { start: { line: 4, character: 9 }, end: { line: 4, character: 24 } } }],
        }));
        const rpcClient = {
            getBIDiagramRpcClient: () => ({
                renameIdentifier,
                getExpressionDiagnostics: jest.fn(async () => ({ diagnostics: [] })),
            }),
        };
        const fields = [
            identifierField("functionName", "transformPerson", nameRange()),
            identifierField("person", "person", personRange()),
        ];
        const log = new IdentifierRenameLog();
        log.trackFields(fields);

        renderWithForm(
            <TestRpcContext.Provider value={{ rpcClient }}>
                {fields.map((field) => <IdentifierEditor key={field.key} field={field} />)}
            </TestRpcContext.Provider>,
            { defaultValues: { functionName: "transformPerson", person: "person" }, renameLog: log }
        );

        await renameTo("functionName", 0, "toEmp");
        fireEvent.click(document.querySelectorAll('[title="Rename"]')[1]);
        const input = await waitFor(() => {
            const editing = document.querySelector("vscode-text-field#person:not([readonly])");
            expect(editing).not.toBeNull();
            return editing!;
        });
        (input as HTMLInputElement).value = "p";
        fireEvent.input(input);
        await act(async () => {
            fireEvent.click(screen.getByText("Save"));
        });

        await waitFor(() => expect(screen.getByText(/Could not rename person\. .*reopen the form/)).toBeTruthy());
        expect(renameIdentifier).toHaveBeenCalledTimes(1);
    });

    // An error after the extension host applied the rename (formatting, a timeout) leaves the source changed in ways
    // the form does not know: its ranges are not trusted, while a rename the LS found nothing for changes nothing.
    it.each([
        ["the rename fails with an error", async () => { throw new Error("formatting timed out"); }, false],
        ["the LS finds nothing to rename", async () => ({ renamed: false, textEdits: [], exact: true }), true],
    ])("completes the rename's place in the log when %s", async (_name, answer, trusted) => {
        const renameIdentifier = jest.fn(answer);
        const rpcClient = {
            getBIDiagramRpcClient: () => ({
                renameIdentifier,
                getExpressionDiagnostics: jest.fn(async () => ({ diagnostics: [] })),
            }),
        };
        const field = identifierField("person", "person", personRange());
        const log = new IdentifierRenameLog();
        log.trackFields([field]);
        renderWithForm(
            <TestRpcContext.Provider value={{ rpcClient }}>
                <IdentifierEditor field={field} />
            </TestRpcContext.Provider>,
            { defaultValues: { person: "person" }, renameLog: log }
        );

        fireEvent.click(document.querySelectorAll('[title="Rename"]')[0]);
        const input = await waitFor(() => {
            const editing = document.querySelector("vscode-text-field#person:not([readonly])");
            expect(editing).not.toBeNull();
            return editing!;
        });
        (input as HTMLInputElement).value = "p";
        fireEvent.input(input);
        await act(async () => {
            fireEvent.click(screen.getByText("Save"));
        });

        await waitFor(() => expect(screen.getByText(/Could not rename person\./)).toBeTruthy());
        expect(log.isRenaming()).toBe(false);
        expect(log.isTrusted(field.lineRange)).toBe(trusted);
    });

    // A rename that comes back with no edits for the file falls back to the one edit at the identifier. The host
    // says such a response is not exact (it could not read what the formatting did), so the form's ranges move by
    // the fallback edit but are no longer trusted.
    it("moves by the one edit at the identifier, untrusted, when an inexact rename returns no edits", async () => {
        const renameIdentifier = jest.fn(async () => ({ renamed: true, textEdits: [], exact: false }));
        const rpcClient = {
            getBIDiagramRpcClient: () => ({
                renameIdentifier,
                getExpressionDiagnostics: jest.fn(async () => ({ diagnostics: [] })),
            }),
        };
        const field = identifierField("functionName", "transformPerson", nameRange());
        const person = personRange();
        const log = new IdentifierRenameLog();
        log.trackFields([field]);
        log.track(person);
        renderWithForm(
            <TestRpcContext.Provider value={{ rpcClient }}>
                <IdentifierEditor field={field} />
            </TestRpcContext.Provider>,
            { defaultValues: { functionName: "transformPerson" }, renameLog: log }
        );

        await renameTo("functionName", 0, "toEmp");

        expect(log.current(person)).toEqual(range(22, "person"));
        expect(log.isTrusted(person)).toBe(false);
        expect(log.isRenaming()).toBe(false);
    });

    // While one identifier's rename is in flight, a sibling's range may be where its identifier was before it:
    // the sibling waits, rather than send that range and rename another identifier across the project.
    it("does not start a rename while another one is in flight", async () => {
        const renameIdentifier = jest.fn(async () => ({ renamed: true, textEdits: [], exact: true }));
        const rpcClient = {
            getBIDiagramRpcClient: () => ({
                renameIdentifier,
                getExpressionDiagnostics: jest.fn(async () => ({ diagnostics: [] })),
            }),
        };
        const field = identifierField("person", "person", personRange());
        const log = new IdentifierRenameLog();
        log.trackFields([field]);
        // A sibling's rename has begun and not completed.
        log.begin();
        renderWithForm(
            <TestRpcContext.Provider value={{ rpcClient }}>
                <IdentifierEditor field={field} />
            </TestRpcContext.Provider>,
            { defaultValues: { person: "person" }, renameLog: log }
        );

        fireEvent.click(document.querySelectorAll('[title="Rename"]')[0]);
        const input = await waitFor(() => {
            const editing = document.querySelector("vscode-text-field#person:not([readonly])");
            expect(editing).not.toBeNull();
            return editing!;
        });
        (input as HTMLInputElement).value = "p";
        fireEvent.input(input);
        await act(async () => {
            fireEvent.click(screen.getByText("Save"));
        });

        await waitFor(() => expect(screen.getByText(/Another rename is still being applied/)).toBeTruthy());
        expect(renameIdentifier).not.toHaveBeenCalled();
    });
});
