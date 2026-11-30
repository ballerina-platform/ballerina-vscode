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

import * as path from "path";

/**
 * The file a rename starts in. A node's line range names it relative to the project (`main.bal`), while the language
 * server reports some locations, such as where a connection's configurable is declared, as absolute paths; joining
 * one of those to the project would name a file that doesn't exist, and the rename would find nothing to rename.
 *
 * @param projectPath the project's root
 * @param fileName    the file, relative to the project or absolute
 */
export function renameFilePath(projectPath: string, fileName: string): string {
    return path.isAbsolute(fileName) ? fileName : path.join(projectPath, fileName);
}

/** A text edit as the LS sends it: the range it replaces, in the source before the edit, and the new text. */
export interface RenameTextEdit {
    range: { start: { line: number; character: number }; end: { line: number; character: number } };
    newText: string;
}

/**
 * The edits a rename's WorkspaceEdit makes to `filePath`, or none. The LS keys `changes` by URI and may encode it
 * differently from `Uri.file()` (escaped characters, a drive letter's case), so the keys are compared as paths.
 *
 * @param changes  the rename's `WorkspaceEdit.changes`
 * @param filePath the renamed file, absolute
 * @param toPath   the file-system path a URI stands for (`Uri.parse(uri).fsPath` in the extension host)
 */
export function renamedFileEdits(
    changes: { [uri: string]: RenameTextEdit[] } | undefined,
    filePath: string,
    toPath: (uri: string) => string
): RenameTextEdit[] {
    if (!changes) {
        return [];
    }
    const target = path.normalize(filePath);
    const key = Object.keys(changes).find((uri) => path.normalize(toPath(uri)) === target);
    return key ? changes[key] ?? [] : [];
}

/** Above this many cells, a line's change is described as one replacement instead of a token diff. */
const MAX_LINE_DIFF_CELLS = 250_000;

/** A line as tokens: a word, a run of whitespace, or one other character. Renames and formatting change whole tokens. */
const tokenize = (text: string): string[] => text.match(/[\p{L}\p{N}_$\\']+|\s+|[^\p{L}\p{N}_$\\'\s]/gu) ?? [];

/**
 * The edits that turn one line into another, each in the line's old coordinates: the tokens the two have in common
 * (a longest common subsequence) stay, and each run of tokens between them is one edit.
 */
function lineEdits(line: number, before: string, after: string): RenameTextEdit[] {
    const oldTokens = tokenize(before);
    const newTokens = tokenize(after);
    // Old column of each token's start, and of the line's end.
    const starts: number[] = [];
    oldTokens.reduce((column, token) => {
        starts.push(column);
        return column + token.length;
    }, 0);
    starts.push(before.length);
    // The tokens the two lines share at their start and end are not part of any edit. Leaving them out keeps the
    // diff small, and keeps even the one-replacement fallback below to the changed middle of a long line, so what
    // precedes the change and what follows it on the line stay where they are.
    let head = 0;
    while (head < oldTokens.length && head < newTokens.length && oldTokens[head] === newTokens[head]) {
        head++;
    }
    let tail = 0;
    while (tail < oldTokens.length - head && tail < newTokens.length - head
        && oldTokens[oldTokens.length - 1 - tail] === newTokens[newTokens.length - 1 - tail]) {
        tail++;
    }
    const a = oldTokens.slice(head, oldTokens.length - tail);
    const b = newTokens.slice(head, newTokens.length - tail);
    const edit = (from: number, to: number, newText: string): RenameTextEdit => ({
        range: { start: { line, character: starts[head + from] }, end: { line, character: starts[head + to] } },
        newText,
    });
    if (a.length === 0 && b.length === 0) {
        return [];
    }
    if ((a.length + 1) * (b.length + 1) > MAX_LINE_DIFF_CELLS) {
        return [edit(0, a.length, b.join(""))];
    }
    // lcs[i][j]: the longest common subsequence of a[i..] and b[j..].
    const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
            lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
        }
    }
    const edits: RenameTextEdit[] = [];
    let i = 0;
    let j = 0;
    let runStart = -1;
    let runText = "";
    const closeRun = () => {
        if (runStart >= 0) {
            edits.push(edit(runStart, i, runText));
            runStart = -1;
            runText = "";
        }
    };
    while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) {
            closeRun();
            i++;
            j++;
        } else {
            if (runStart < 0) {
                runStart = i;
            }
            if (j < b.length && (i === a.length || lcs[i][j + 1] >= lcs[i + 1][j])) {
                runText += b[j++];
            } else {
                i++;
            }
        }
    }
    closeRun();
    return edits;
}

/** Above this many cells, a file's change is not diffed by lines; the LS's rename edits stand in. */
const MAX_FILE_DIFF_CELLS = 1_000_000;

/** The length of a line without the line break, for edits that remove whole lines at the end of the file. */
const lineEnd = (lines: string[], index: number) => ({ line: index, character: lines[index].length });

/**
 * The edits that turn a file's text before a rename into its text after the rename was saved, which also formats
 * the whole document. Each edit is in the coordinates before the rename. Lines are matched first (a longest common
 * subsequence of whole lines), so lines the formatter added or removed are edits of their own and the lines around
 * them keep their place; a changed line is then diffed by tokens, so its edits keep to what changed on it.
 * Undefined when the changed part of the file is too large to diff.
 */
export function textEditsBetween(before: string, after: string): RenameTextEdit[] | undefined {
    const oldLines = before.split(/\r?\n/);
    const newLines = after.split(/\r?\n/);
    let head = 0;
    while (head < oldLines.length && head < newLines.length && oldLines[head] === newLines[head]) {
        head++;
    }
    let tail = 0;
    while (tail < oldLines.length - head && tail < newLines.length - head
        && oldLines[oldLines.length - 1 - tail] === newLines[newLines.length - 1 - tail]) {
        tail++;
    }
    const n = oldLines.length - head - tail;
    const m = newLines.length - head - tail;
    if ((n + 1) * (m + 1) > MAX_FILE_DIFF_CELLS) {
        return undefined;
    }
    // lcs[i * (m + 1) + j]: the longest common subsequence of the changed old lines from i and new lines from j.
    const lcs = new Uint32Array((n + 1) * (m + 1));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            lcs[i * (m + 1) + j] = oldLines[head + i] === newLines[head + j]
                ? lcs[(i + 1) * (m + 1) + j + 1] + 1
                : Math.max(lcs[(i + 1) * (m + 1) + j], lcs[i * (m + 1) + j + 1]);
        }
    }
    const edits: RenameTextEdit[] = [];
    /** New lines inserted before old line `at` (the end of the file when `at` is past it). */
    const insertLines = (at: number, lines: string[]) => {
        edits.push(at < oldLines.length
            ? { range: { start: { line: at, character: 0 }, end: { line: at, character: 0 } }, newText: lines.join("\n") + "\n" }
            : { range: { start: lineEnd(oldLines, at - 1), end: lineEnd(oldLines, at - 1) }, newText: "\n" + lines.join("\n") });
    };
    /** Old lines [from, to) removed. */
    const removeLines = (from: number, to: number) => {
        edits.push(to < oldLines.length
            ? { range: { start: { line: from, character: 0 }, end: { line: to, character: 0 } }, newText: "" }
            : { range: { start: from > 0 ? lineEnd(oldLines, from - 1) : { line: 0, character: 0 }, end: lineEnd(oldLines, to - 1) }, newText: "" });
    };
    /**
     * A run of old lines [oldFrom, oldTo) replaced by new lines [newFrom, newTo), absolute line numbers. Blank lines
     * pair with blank lines and the others with the others (a longest common subsequence of the two kinds), so a
     * blank line the formatter added or removed is a line of its own, and a changed line is diffed against the line
     * it became; what is left over is inserted or removed.
     */
    const emitRun = (oldFrom: number, oldTo: number, newFrom: number, newTo: number) => {
        const kind = (line: string) => (line.trim() === "" ? 0 : 1);
        const p = oldTo - oldFrom;
        const q = newTo - newFrom;
        const pairs = Array.from({ length: p + 1 }, () => new Array<number>(q + 1).fill(0));
        for (let x = p - 1; x >= 0; x--) {
            for (let y = q - 1; y >= 0; y--) {
                pairs[x][y] = kind(oldLines[oldFrom + x]) === kind(newLines[newFrom + y])
                    ? pairs[x + 1][y + 1] + 1
                    : Math.max(pairs[x + 1][y], pairs[x][y + 1]);
            }
        }
        let x = 0;
        let y = 0;
        let removedFrom = -1;
        let inserted: string[] = [];
        const flush = () => {
            if (removedFrom >= 0) {
                removeLines(oldFrom + removedFrom, oldFrom + x);
                removedFrom = -1;
            }
            if (inserted.length > 0) {
                insertLines(oldFrom + x, inserted);
                inserted = [];
            }
        };
        while (x < p || y < q) {
            if (x < p && y < q && kind(oldLines[oldFrom + x]) === kind(newLines[newFrom + y])) {
                flush();
                edits.push(...lineEdits(oldFrom + x, oldLines[oldFrom + x], newLines[newFrom + y]));
                x++;
                y++;
            } else if (y < q && (x === p || pairs[x][y + 1] >= pairs[x + 1][y])) {
                inserted.push(newLines[newFrom + y]);
                y++;
            } else {
                if (inserted.length > 0) {
                    flush();
                }
                if (removedFrom < 0) {
                    removedFrom = x;
                }
                x++;
            }
        }
        flush();
    };
    let i = 0;
    let j = 0;
    let runOld = 0;
    let runNew = 0;
    while (i < n || j < m) {
        if (i < n && j < m && oldLines[head + i] === newLines[head + j]) {
            emitRun(head + runOld, head + i, head + runNew, head + j);
            i++;
            j++;
            runOld = i;
            runNew = j;
        } else if (j < m && (i === n || lcs[i * (m + 1) + j + 1] >= lcs[(i + 1) * (m + 1) + j])) {
            j++;
        } else {
            i++;
        }
    }
    emitRun(head + runOld, head + n, head + runNew, head + m);
    return edits;
}
