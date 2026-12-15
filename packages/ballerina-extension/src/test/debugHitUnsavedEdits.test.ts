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
// user chose to keep. While there are such edits the view stays, and the session is told why once.

import { unsavedChangesGuard } from "../utils/unsaved-changes-guard";
import { holdViewForUnsavedEdits } from "../features/debugger/debug-hit-unsaved-edits";

describe("a breakpoint hit while the view holds unsaved edits", () => {
    const ask = jest.fn();

    beforeEach(() => {
        unsavedChangesGuard.configure({ isViewOpen: () => true, reveal: jest.fn(), ask });
    });

    afterEach(() => {
        unsavedChangesGuard.setUnsavedChanges(false);
    });

    it("follows the breakpoint when nothing is unsaved", () => {
        expect(holdViewForUnsavedEdits("session-1")).toEqual({ hold: false, inform: false });
    });

    it("INVARIANT: stays without asking, and tells each session why only once", () => {
        unsavedChangesGuard.setUnsavedChanges(true);
        expect(holdViewForUnsavedEdits("session-2")).toEqual({ hold: true, inform: true });
        expect(holdViewForUnsavedEdits("session-2")).toEqual({ hold: true, inform: false });
        expect(holdViewForUnsavedEdits("session-3")).toEqual({ hold: true, inform: true });
        expect(ask).not.toHaveBeenCalled();
    });
});
