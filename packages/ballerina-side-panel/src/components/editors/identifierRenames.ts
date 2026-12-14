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

/** Which end of a range a position is: text inserted right at it belongs outside the range either way. */
type Side = "start" | "end";

/** A range moved through renames, and whether that can be relied on. */
interface MappedRange {
    range: LineRange;
    /** False when an edit replaced text across one of its ends, or left its end before its start. */
    certain: boolean;
}

/** A position moved through edits; `certain` is false when an edit replaced the text around it. */
interface MappedPosition {
    position: LinePosition;
    certain: boolean;
}

const isBefore = (a: LinePosition, b: LinePosition): boolean =>
    a.line < b.line || (a.line === b.line && a.offset < b.offset);

/**
 * Where a position is after one edit. One before the edit stays and one after it follows the new text: on the edit's
 * last line it keeps its distance from the edit's end, and on a later line it moves by the lines the edit added or
 * removed. Text inserted right at a position goes before a range's start and after its end, outside the range. A
 * position inside the text the edit replaced has no counterpart in the new text: a start goes to the edit's start
 * and an end to the end of the new text, and the result is not certain.
 */
const mapThroughEdit = ({ position, certain }: MappedPosition, edit: AppliedRename, side: Side): MappedPosition => {
    const start = { line: edit.line, offset: edit.offset };
    const end = { line: edit.endLine ?? edit.line, offset: edit.endOffset ?? edit.offset + 1 };
    const isInsertion = !isBefore(start, end);
    const atStart = position.line === start.line && position.offset === start.offset;
    // Before the edit; or at the start of text it replaces, which the position's range begins or ends at; or at
    // text inserted after a range's end.
    if (isBefore(position, start) || (atStart && (!isInsertion || side === "end"))) {
        return { position, certain };
    }
    const newLines = edit.newLines ?? 0;
    // The length of the new text's last line; for a one-line edit, the replaced length plus the change.
    const lastLineLength = edit.lastLineLength ?? (end.offset - start.offset) + edit.delta;
    const newEnd = { line: start.line + newLines, offset: (newLines === 0 ? start.offset : 0) + lastLineLength };
    if (isBefore(position, end)) {
        return { position: { ...position, ...(side === "start" ? start : newEnd) }, certain: false };
    }
    if (position.line > end.line) {
        const lines = newLines - (end.line - start.line);
        return lines === 0 ? { position, certain } : { position: { ...position, line: position.line + lines }, certain };
    }
    const offset = newEnd.offset + (position.offset - end.offset);
    return newEnd.line === position.line && offset === position.offset
        ? { position, certain }
        : { position: { ...position, line: newEnd.line, offset }, certain };
};

/**
 * Where a position is after a rename's edits, all in the coordinates before it. They are applied from the end
 * of the file back, so each edit's coordinates still hold when it is applied.
 */
const shiftPosition = (position: LinePosition, edits: AppliedRename[], side: Side): MappedPosition => {
    if (!position) {
        return { position, certain: true };
    }
    return [...edits]
        // At one start, the edit that reaches further first: a replacement there, then text inserted before it.
        .sort((a, b) => b.line - a.line || b.offset - a.offset
            || (b.endLine ?? b.line) - (a.endLine ?? a.line) || (b.endOffset ?? b.offset + 1) - (a.endOffset ?? a.offset + 1))
        .reduce<MappedPosition>((mapped, edit) => mapThroughEdit(mapped, edit, side), { position, certain: true });
};

/** shiftRangeForRenames, saying also whether the range it gives can be relied on. */
function mapRangeForRenames(range: LineRange, renames: AppliedRenameEdits[]): MappedRange {
    return renames.reduce<MappedRange>(({ range: current, certain }, rename) => {
        const edits = rename.filter((edit) => sameFile(current.fileName, edit.fileName));
        if (edits.length === 0) {
            return { range: current, certain };
        }
        const startLine = shiftPosition(current.startLine, edits, "start");
        const endLine = shiftPosition(current.endLine, edits, "end");
        const inOrder = !startLine.position || !endLine.position || !isBefore(endLine.position, startLine.position);
        return {
            range: startLine.position === current.startLine && endLine.position === current.endLine
                ? current
                : { ...current, startLine: startLine.position, endLine: endLine.position },
            certain: certain && startLine.certain && endLine.certain && inOrder,
        };
    }, { range, certain: true });
}

/**
 * Moves a range through renames applied after it was read, in the order they were applied. Renaming a
 * function moves its parameters, renaming a parameter moves the ones after it, a reference on the same line
 * (a default such as `f(int a, int b = a, string c)`) moves what follows it too, and lines the formatting
 * joined, split, added or removed move what comes after them. Each rename's edits are in the coordinates the
 * previous rename left.
 */
export function shiftRangeForRenames(range: LineRange, renames: AppliedRenameEdits[]): LineRange {
    return mapRangeForRenames(range, renames).range;
}

/** A rename's text edits (what it changed in the file) as the log keeps them. */
export function renameEditsFromTextEdits(fileName: string | undefined, textEdits: TextEdit[] | undefined): AppliedRename[] {
    return (textEdits ?? [])
        .filter((edit) => edit?.range?.start && edit.range.end)
        .map((edit) => {
            // Every line break the host's diff counts: LF, CRLF and a lone CR.
            const lines = (edit.newText ?? "").split(/\r\n|\r|\n/);
            const text = edit.newText ?? "";
            return {
                fileName,
                line: edit.range.start.line,
                offset: edit.range.start.character,
                endLine: edit.range.end.line,
                endOffset: edit.range.end.character,
                delta: text.length - (edit.range.end.character - edit.range.start.character),
                newLines: lines.length - 1,
                lastLineLength: lines[lines.length - 1].length,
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
    /** The places of renames whose edits may leave out some of what changed (see complete). */
    private readonly inexact = new Set<number>();
    /** The places of renames begun and not yet completed. */
    private readonly pending = new Set<number>();
    private readonly listeners = new Set<() => void>();
    private readonly trackedFrom = new WeakMap<object, number>();
    /** For a range first seen while renames were in flight: their places. It may have been read before or after them. */
    private readonly seenDuring = new WeakMap<object, number[]>();
    private hostRange: LineRange | undefined;

    /** Starts tracking a range read from the current source; a range already tracked is left as is. */
    track(range: LineRange | undefined) {
        if (range && typeof range === "object" && !this.trackedFrom.has(range)) {
            this.trackedFrom.set(range, this.renames.length);
            if (this.pending.size > 0) {
                this.seenDuring.set(range, [...this.pending]);
            }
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
     * Takes a rename's place in the log before it edits the source. Ranges tracked from now on are taken as read
     * after it, so its edits do not move them; one tracked before it completes may also be a reading from before it,
     * delivered late, so it is trusted only if the rename's edits leave it where it is (see isTrusted). Returns the
     * place to complete once the LS answers; a rename that never completes moves nothing.
     */
    begin(): number {
        this.renames.push([]);
        this.pending.add(this.renames.length - 1);
        this.notify();
        return this.renames.length - 1;
    }

    /**
     * Whether a rename has begun and not completed. Its edits are not known yet, so no range can be moved through it:
     * another rename must not start until it completes, or it would be sent where its identifier was before.
     */
    isRenaming(): boolean {
        return this.pending.size > 0;
    }

    /** Whether the rename begun at `slot` has not completed yet. */
    isPending(slot: number): boolean {
        return this.pending.has(slot);
    }

    /**
     * Gives a rename begun earlier its edits: what it changed, or a single edit at the identifier.
     *
     * `exact`: the edits are everything the rename changed in the file, the formatting after it included. When they
     * are not (the LS's rename edits alone, or the one edit at the identifier), a range read before the rename can
     * no longer be relied on: see isTrusted.
     */
    complete(slot: number, rename: AppliedRename | AppliedRename[], exact = true) {
        if (slot >= 0 && slot < this.renames.length) {
            this.renames[slot] = asEdits(rename);
            this.pending.delete(slot);
            this.setExact(slot, exact);
            this.notify();
        }
    }

    /** Logs one rename made now: what it changed, or a single edit at the identifier (see complete for `exact`). */
    record(rename: AppliedRename | AppliedRename[], exact = true) {
        const edits = asEdits(rename);
        if (edits.length > 0) {
            this.renames.push(edits);
            this.setExact(this.renames.length - 1, exact);
            this.notify();
        }
    }

    /** Where a tracked range is now. An untracked range is returned unchanged. */
    current(range: LineRange | undefined): LineRange | undefined {
        const from = range ? this.trackedFrom.get(range) : undefined;
        return from === undefined ? range : shiftRangeForRenames(range, this.renames.slice(from));
    }

    /**
     * Whether `current` can be relied on for a range: every rename since it was read gave all it changed, and none
     * replaced text across one of the range's ends. A range first seen while a rename was in flight is relied on only
     * once that rename has completed and its edits leave the range where it is, so that a reading from before the
     * rename and one from after it agree. A range that can't is not to be written to, or renamed at, until it is read
     * again; an untracked range is taken as it is.
     */
    isTrusted(range: LineRange | undefined): boolean {
        const from = range ? this.trackedFrom.get(range) : undefined;
        if (from === undefined) {
            return true;
        }
        for (const slot of this.seenDuring.get(range) ?? []) {
            if (this.pending.has(slot) || this.inexact.has(slot)) {
                return false;
            }
            const moved = mapRangeForRenames(range, [this.renames[slot]]);
            if (!moved.certain || !sameRange(moved.range, range)) {
                return false;
            }
        }
        for (let slot = from; slot < this.renames.length; slot++) {
            if (this.inexact.has(slot)) {
                return false;
            }
        }
        return mapRangeForRenames(range, this.renames.slice(from)).certain;
    }

    /** Calls `listener` whenever a rename begins or is logged with its edits; returns the call that stops it. */
    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    private setExact(slot: number, exact: boolean) {
        if (exact) {
            this.inexact.delete(slot);
        } else {
            this.inexact.add(slot);
        }
    }

    private notify() {
        this.listeners.forEach((listener) => listener());
    }
}
