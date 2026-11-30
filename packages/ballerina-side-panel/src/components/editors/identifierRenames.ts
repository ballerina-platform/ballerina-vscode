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

import { getPrimaryInputType, InputType, LinePosition, LineRange, TextEdit } from "@wso2/ballerina-core";
import { FormField } from "../Form/types";

/**
 * Whether a field is renamed in place through the LS, i.e. rendered by IdentifierEditor: a
 * read-only identifier with a source range. EditorFactory routes on this and a cancelled parameter
 * edit keeps such a field's value, so both must agree.
 */
export function isRenamedInPlace(field: FormField, inputType: InputType | undefined = getPrimaryInputType(field?.types)): boolean {
    return inputType?.fieldType === "IDENTIFIER" && !field.editable && !!field.lineRange;
}

/**
 * One edit of a rename, in the coordinates of the source before it: the text from `line`:`offset` to
 * `endLine`:`endOffset` was replaced. On one line, `delta` is the change in length. An edit that adds or
 * removes line breaks (the formatting after a rename can) also gives `newLines`, the line breaks in the new
 * text, and `lastLineLength`, the length of the new text after its last one. Without `endLine` the edit
 * stays on `line`; without `endOffset` it ends just after `offset`.
 */
export interface AppliedRename {
    fileName?: string;
    line: number;
    offset: number;
    endLine?: number;
    endOffset?: number;
    delta: number;
    newLines?: number;
    lastLineLength?: number;
}

/**
 * A rename's edits, all in the coordinates of the source before it: what it changed in the file (the
 * identifier, its references, and the formatting after), or the one edit at the identifier.
 */
export type AppliedRenameEdits = AppliedRename[];

const asEdits = (rename: AppliedRename | AppliedRename[]): AppliedRenameEdits => (Array.isArray(rename) ? rename : [rename]);

const isAbsolutePath = (file: string): boolean => file.startsWith("/") || /^[A-Za-z]:\//.test(file);

/**
 * Whether two file names name the same file. A node's range can carry its file relative to the project
 * (`connections.bal`, as the LS sends it) or absolute (a host that resolved it, e.g. the MCP toolkit form),
 * so an absolute name is the same file as a relative one it ends with. Two relative names must be equal,
 * or files of the same name in different modules would be taken for one. A missing name matches any.
 */
export function sameFile(a: string | undefined, b: string | undefined): boolean {
    if (!a || !b) {
        return true;
    }
    const x = a.replace(/\\/g, "/");
    const y = b.replace(/\\/g, "/");
    if (x === y) {
        return true;
    }
    if (isAbsolutePath(x) === isAbsolutePath(y)) {
        return false;
    }
    const [absolute, relative] = isAbsolutePath(x) ? [x, y] : [y, x];
    return absolute.endsWith("/" + relative.replace(/^\.\//, ""));
}

/**
 * Where a position is after one edit. A position before the edit's end (or inside what it replaced) stays.
 * One on the edit's last line, after it, follows the new text; one on a later line moves by the lines the
 * edit added or removed.
 */
const mapThroughEdit = (position: LinePosition, edit: AppliedRename): LinePosition => {
    const endLine = edit.endLine ?? edit.line;
    const endOffset = edit.endOffset ?? edit.offset + 1;
    if (position.line < endLine || (position.line === endLine && position.offset < endOffset)) {
        return position;
    }
    const newLines = edit.newLines ?? 0;
    if (position.line > endLine) {
        const lines = newLines - (endLine - edit.line);
        return lines === 0 ? position : { ...position, line: position.line + lines };
    }
    // The length of the new text's last line; for a one-line edit, the replaced length plus the change.
    const lastLineLength = edit.lastLineLength ?? (endOffset - edit.offset) + edit.delta;
    const line = edit.line + newLines;
    const offset = (newLines === 0 ? edit.offset : 0) + lastLineLength + (position.offset - endOffset);
    return line === position.line && offset === position.offset ? position : { ...position, line, offset };
};

/**
 * Where a position is after a rename's edits, all in the coordinates before it. They are applied from the end
 * of the file back, so each edit's coordinates still hold when it is applied.
 */
const shiftPosition = (position: LinePosition, edits: AppliedRename[]): LinePosition => {
    if (!position) {
        return position;
    }
    return [...edits]
        // At one start, the edit that reaches further first: a replacement there, then a line inserted before it.
        .sort((a, b) => b.line - a.line || b.offset - a.offset
            || (b.endLine ?? b.line) - (a.endLine ?? a.line) || (b.endOffset ?? b.offset + 1) - (a.endOffset ?? a.offset + 1))
        .reduce(mapThroughEdit, position);
};

/**
 * Moves a range through renames applied after it was read, in the order they were applied. Renaming a
 * function moves its parameters, renaming a parameter moves the ones after it, a reference on the same line
 * (a default such as `f(int a, int b = a, string c)`) moves what follows it too, and lines the formatting
 * added or removed move what comes after them. Each rename's edits are in the coordinates the previous
 * rename left.
 */
export function shiftRangeForRenames(range: LineRange, renames: AppliedRenameEdits[]): LineRange {
    return renames.reduce((current, rename) => {
        const edits = rename.filter((edit) => sameFile(current.fileName, edit.fileName));
        if (edits.length === 0) {
            return current;
        }
        const startLine = shiftPosition(current.startLine, edits);
        const endLine = shiftPosition(current.endLine, edits);
        return startLine === current.startLine && endLine === current.endLine
            ? current
            : { ...current, startLine, endLine };
    }, range);
}

/** A rename's text edits (what it changed in the file) as the log keeps them. */
export function renameEditsFromTextEdits(fileName: string | undefined, textEdits: TextEdit[] | undefined): AppliedRename[] {
    return (textEdits ?? [])
        .filter((edit) => edit?.range?.start && edit.range.end)
        .map((edit) => {
            const text = edit.newText ?? "";
            const lastBreak = text.lastIndexOf("\n");
            return {
                fileName,
                line: edit.range.start.line,
                offset: edit.range.start.character,
                endLine: edit.range.end.line,
                endOffset: edit.range.end.character,
                delta: text.length - (edit.range.end.character - edit.range.start.character),
                newLines: text.split("\n").length - 1,
                lastLineLength: lastBreak < 0 ? text.length : text.length - lastBreak - 1,
            };
        });
}

const samePosition = (a: LinePosition | undefined, b: LinePosition | undefined): boolean =>
    a?.line === b?.line && a?.offset === b?.offset;

/** Two ranges over the same span (the file is compared only when both name one). */
const sameRange = (a: LineRange, b: LineRange): boolean =>
    samePosition(a.startLine, b.startLine) && samePosition(a.endLine, b.endLine)
    && sameFile(a.fileName, b.fileName);

/**
 * The in-place renames (IdentifierEditor) a form has applied. The ranges its fields carry are read
 * once, when the form is given them, and go stale as renames move the source underneath; so a rename
 * at such a range would land on the wrong column and the LS would rename nothing. Each range is
 * tracked from when the form first sees it, and only the renames applied after that move it: a range
 * the form is given again keeps its place, while a freshly read one starts from the source as it is.
 *
 * A range is known by its object: a new object counts as read from the source as it is now. So
 *  - a rename takes its place in the log (begin) before it edits the source, and gets its edits
 *    (complete) once the LS answers: a host that reads the source again while the rename is in flight
 *    and passes the fresh range starts after it, and is not moved by it a second time;
 *  - a host that builds its range afresh on every render, from what it read at load, must go through
 *    trackHostRange, which keeps the first object while the value stays the same.
 */
export class IdentifierRenameLog {
    private readonly renames: AppliedRenameEdits[] = [];
    private readonly trackedFrom = new WeakMap<object, number>();
    private hostRange: LineRange | undefined;

    /** Starts tracking a range read from the current source; a range already tracked is left as is. */
    track(range: LineRange | undefined) {
        if (range && typeof range === "object" && !this.trackedFrom.has(range)) {
            this.trackedFrom.set(range, this.renames.length);
        }
    }

    /** Tracks the ranges of a form's fields, including those of the parameters they hold. */
    trackFields(fields: FormField[] | undefined) {
        for (const field of fields ?? []) {
            this.track(field?.lineRange);
            for (const param of field?.paramManagerProps?.paramValues ?? []) {
                this.track(param?.identifierRange);
            }
        }
    }

    /**
     * Tracks the range a host saves its node with, and returns the object to ask `current` about. A new
     * object over the same span as the last one is the same reading (a host that rebuilds its range on
     * every render), so the first object, and its place in the log, is kept. A different span is a new
     * reading of the source and is tracked from now.
     *
     * `reread`: the host read the range from the source again (after a change the log does not see, such
     * as a rename made outside this form). It is tracked from now even over the same span, since renames
     * that cancel out can leave the node where it was read at first.
     */
    trackHostRange(range: LineRange | undefined, reread = false): LineRange | undefined {
        if (!range) {
            return range;
        }
        const isNewReading = reread
            ? range !== this.hostRange
            : !this.hostRange || !sameRange(this.hostRange, range);
        if (isNewReading) {
            this.hostRange = range;
            this.track(range);
        }
        return this.hostRange;
    }

    /**
     * Takes a rename's place in the log before it edits the source. Ranges tracked from now on are read
     * after it, so its edits do not move them. Returns the place to complete once the LS answers; a rename
     * that never completes moves nothing.
     */
    begin(): number {
        this.renames.push([]);
        return this.renames.length - 1;
    }

    /** Gives a rename begun earlier its edits: what it changed, or a single edit at the identifier. */
    complete(slot: number, rename: AppliedRename | AppliedRename[]) {
        if (slot >= 0 && slot < this.renames.length) {
            this.renames[slot] = asEdits(rename);
        }
    }

    /** Logs one rename made now: what it changed, or a single edit at the identifier when that is not known. */
    record(rename: AppliedRename | AppliedRename[]) {
        const edits = asEdits(rename);
        if (edits.length > 0) {
            this.renames.push(edits);
        }
    }

    /** Where a tracked range is now. An untracked range is returned unchanged. */
    current(range: LineRange | undefined): LineRange | undefined {
        const from = range ? this.trackedFrom.get(range) : undefined;
        return from === undefined ? range : shiftRangeForRenames(range, this.renames.slice(from));
    }
}
