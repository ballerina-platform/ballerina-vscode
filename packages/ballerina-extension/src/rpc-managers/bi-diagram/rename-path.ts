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

/**
 * Above this many tokens inserted or deleted, a file's change is not diffed; the LS's rename edits stand in. Each
 * reference costs two (the old name deleted, the new one inserted), plus any spacing the formatting changes, so a name
 * used a few hundred times fits, while the diff's memory grows with the limit's square. Past it the edits are not
 * exact, and the forms block Save at a range they may have moved rather than save at a wrong one.
 */
const MAX_EDIT_DISTANCE = 2000;

/**
 * Source as tokens: a line break, a run of other whitespace, a word, or one other character. Renames and formatting
 * change whole tokens, and a line break is a token like any other, so a change that joins or splits lines is diffed
 * like one on a line.
 */
const tokenize = (text: string): string[] =>
    text.match(/\r\n|\r|\n|[^\S\r\n]+|[\p{L}\p{N}_$\\']+|[^\p{L}\p{N}_$\\'\s]/gu) ?? [];

const isLineBreak = (token: string) => token === "\n" || token === "\r\n" || token === "\r";

const isWhitespace = (token: string) => /^\s+$/.test(token);

/**
 * The pairs of tokens of `a` and `b` that a shortest edit script keeps (Myers' O(ND) diff), in order, as
 * [index in a, index in b]; undefined when more than `limit` tokens would be inserted or deleted.
 */
function commonTokens(a: string[], b: string[], limit: number): Array<[number, number]> | undefined {
    const n = a.length;
    const m = b.length;
    const off = limit + 1;
    // v[off + k]: the furthest x reached on diagonal k (x - y = k).
    const v = new Int32Array(2 * limit + 3);
    // trace[d]: v over diagonals -d - 1..d + 1 as step d found it, to walk back the path.
    const trace: Int32Array[] = [];
    let found = -1;
    search: for (let d = 0; d <= limit; d++) {
        trace.push(v.slice(off - d - 1, off + d + 2));
        for (let k = -d; k <= d; k += 2) {
            let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
            let y = x - k;
            while (x < n && y < m && a[x] === b[y]) {
                x++;
                y++;
            }
            v[off + k] = x;
            if (x >= n && y >= m) {
                found = d;
                break search;
            }
        }
    }
    if (found < 0) {
        return undefined;
    }
    const pairs: Array<[number, number]> = [];
    let x = n;
    let y = m;
    for (let d = found; d > 0; d--) {
        const before = trace[d];
        const at = (k: number) => before[k + d + 1];
        const k = x - y;
        const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
        const prevX = at(prevK);
        const prevY = prevX - prevK;
        while (x > prevX && y > prevY) {
            pairs.push([--x, --y]);
        }
        x = prevX;
        y = prevY;
    }
    while (x > 0 && y > 0) {
        pairs.push([--x, --y]);
    }
    return pairs.reverse();
}

/**
 * The edits that turn a file's text before a rename into its text after the rename was saved, which also formats
 * the whole document. Each edit is in the coordinates before the rename. The two texts are diffed as tokens, line
 * breaks included (a shortest edit script keeps the most tokens in common), and each run of tokens between kept ones
 * is one edit, with the whitespace at either end of the run split off into edits of its own. So the formatter joining
 * a declaration's lines is one edit of the whitespace between them, and the statement after it, renamed reference and
 * all, keeps its place. Undefined when the change is too large to diff.
 */
export function textEditsBetween(before: string, after: string): RenameTextEdit[] | undefined {
    const oldTokens = tokenize(before);
    const newTokens = tokenize(after);
    // Where each old token starts, and where the text ends.
    const positions: Array<{ line: number; character: number }> = [];
    let line = 0;
    let character = 0;
    for (const token of oldTokens) {
        positions.push({ line, character });
        if (isLineBreak(token)) {
            line++;
            character = 0;
        } else {
            character += token.length;
        }
    }
    positions.push({ line, character });
    // The tokens the two share at their start and end are not part of any edit, and need not be diffed.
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
    const kept = commonTokens(a, b, MAX_EDIT_DISTANCE);
    if (!kept) {
        return undefined;
    }
    const edits: RenameTextEdit[] = [];
    const push = (fromI: number, toI: number, fromJ: number, toJ: number) => {
        if (fromI < toI || fromJ < toJ) {
            edits.push({
                range: { start: positions[head + fromI], end: positions[head + toI] },
                newText: b.slice(fromJ, toJ).join(""),
            });
        }
    };
    let i = 0;
    let j = 0;
    for (const [keptI, keptJ] of [...kept, [a.length, b.length] as [number, number]]) {
        // Whitespace at either end of a run is an edit of its own, so the spacing the formatter adds or removes next
        // to a renamed name is not taken as part of the name: `a=` to `bb =` is `a` to `bb` and a space inserted after.
        let coreI = i;
        let coreJ = j;
        while (coreI < keptI && isWhitespace(a[coreI])) { coreI++; }
        while (coreJ < keptJ && isWhitespace(b[coreJ])) { coreJ++; }
        let coreEndI = keptI;
        let coreEndJ = keptJ;
        while (coreEndI > coreI && isWhitespace(a[coreEndI - 1])) { coreEndI--; }
        while (coreEndJ > coreJ && isWhitespace(b[coreEndJ - 1])) { coreEndJ--; }
        if (coreI === coreEndI && coreJ === coreEndJ) {
            push(i, keptI, j, keptJ);
        } else {
            push(i, coreI, j, coreJ);
            push(coreI, coreEndI, coreJ, coreEndJ);
            push(coreEndI, keptI, coreEndJ, keptJ);
        }
        i = keptI + 1;
        j = keptJ + 1;
    }
    return edits;
}
