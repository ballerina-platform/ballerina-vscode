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

/**
 * The edits that turn a file's text before a rename into its text after the rename was saved, which also formats
 * the whole document. Each edit is in the coordinates before the rename and stays on its line. Undefined when the
 * two differ in their number of lines: such a change (the formatter joining or splitting lines) moves positions
 * from one line to another, which these one-line edits cannot describe.
 */
export function textEditsBetween(before: string, after: string): RenameTextEdit[] | undefined {
    const oldLines = before.split(/\r?\n/);
    const newLines = after.split(/\r?\n/);
    if (oldLines.length !== newLines.length) {
        return undefined;
    }
    return oldLines.flatMap((line, index) => (line === newLines[index] ? [] : lineEdits(index, line, newLines[index])));
}
