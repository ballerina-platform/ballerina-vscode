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

// L1: after "Debug Without Saving", the configurable edits stay in the view. A breakpoint hit used to move the view
// to the diagram, which asked about those edits again at every hit, mid-debug, and Discard there dropped what the
// user chose to keep. In a session started that way the view stays while there are such edits, and the session is
// told why once. Any other session, e.g. one started with F5, follows breakpoints as before.

import { unsavedChangesGuard } from "../utils/unsaved-changes-guard";
import {
    claimDebugWithoutSaving,
    forgetDebugSession,
    holdViewForUnsavedEdits,
    markDebugWithoutSaving,
} from "../features/debugger/debug-hit-unsaved-edits";

describe("a breakpoint hit while the view holds unsaved edits", () => {
    const ask = jest.fn();
    let sessions = 0;
    // Starts a session, through "Debug Without Saving" or not.
    const start = (withoutSaving: boolean) => {
        const id = `session-${++sessions}`;
        if (withoutSaving) {
            markDebugWithoutSaving();
        }
        claimDebugWithoutSaving(id);
        return id;
    };

    beforeEach(() => {
        unsavedChangesGuard.configure({ isViewOpen: () => true, reveal: jest.fn(), ask });
    });

    afterEach(() => {
        unsavedChangesGuard.setUnsavedChanges(false);
    });

    it("follows the breakpoint when nothing is unsaved", () => {
        const id = start(true);
        expect(holdViewForUnsavedEdits(id)).toEqual({ hold: false, inform: false });
    });

    it("INVARIANT: stays without asking in a Debug Without Saving session, and tells it why only once", () => {
        unsavedChangesGuard.setUnsavedChanges(true);
        const first = start(true);
        expect(holdViewForUnsavedEdits(first)).toEqual({ hold: true, inform: true });
        expect(holdViewForUnsavedEdits(first)).toEqual({ hold: true, inform: false });
        const second = start(true);
        expect(holdViewForUnsavedEdits(second)).toEqual({ hold: true, inform: true });
        expect(ask).not.toHaveBeenCalled();
    });

    it("INVARIANT: follows the breakpoint in a session nobody was asked about, e.g. one started with F5", () => {
        unsavedChangesGuard.setUnsavedChanges(true);
        expect(holdViewForUnsavedEdits(start(false))).toEqual({ hold: false, inform: false });
    });

    it("gives the choice to the next session only, and only while it is fresh", () => {
        unsavedChangesGuard.setUnsavedChanges(true);
        const chosen = start(true);
        expect(holdViewForUnsavedEdits(start(false))).toEqual({ hold: false, inform: false }); // already claimed

        markDebugWithoutSaving(0);
        claimDebugWithoutSaving("late-session", 61_000); // the choice was a minute old
        expect(holdViewForUnsavedEdits("late-session")).toEqual({ hold: false, inform: false });

        forgetDebugSession(chosen);
        expect(holdViewForUnsavedEdits(chosen)).toEqual({ hold: false, inform: false });
    });
});
