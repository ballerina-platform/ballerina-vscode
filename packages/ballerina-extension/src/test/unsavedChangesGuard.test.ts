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

// L1: the guard that keeps navigating away, running and debugging from silently leaving a view's unsaved
// edits behind (product-integrator#2011). Without edits it must never ask, so every other navigation is
// untouched; with edits it asks the view once and goes ahead only on the user's say-so.

import type { ConfirmUnsavedChangesResponse, UnsavedChangesAction } from "@wso2/ballerina-core";
import { UnsavedChangesGuard } from "../utils/unsaved-changes-guard";

describe("UnsavedChangesGuard", () => {
    let guard: UnsavedChangesGuard;
    let viewOpen: boolean;
    let reveal: jest.Mock;
    let ask: jest.Mock<Promise<ConfirmUnsavedChangesResponse>, [UnsavedChangesAction]>;
    // The answer the view will give, settled by the test.
    let answer: (response: ConfirmUnsavedChangesResponse) => void;
    let fail: () => void;

    beforeEach(() => {
        guard = new UnsavedChangesGuard();
        viewOpen = true;
        reveal = jest.fn();
        ask = jest.fn((_action: UnsavedChangesAction) => new Promise<ConfirmUnsavedChangesResponse>((resolve, reject) => {
            answer = resolve;
            fail = () => reject(new Error("no handler"));
        }));
        guard.configure({ isViewOpen: () => viewOpen, reveal, ask });
    });

    it("runs at once, without asking, when there are no unsaved edits", async () => {
        const run = jest.fn();
        const ran = guard.runWhenConfirmed("navigate", run);
        expect(run).toHaveBeenCalledTimes(1); // synchronously, as before the guard
        expect(ask).not.toHaveBeenCalled();
        await expect(ran).resolves.toBe(true);
    });

    it("does not ask when the panel is closed", async () => {
        guard.setUnsavedChanges(true);
        viewOpen = false;
        await expect(guard.confirm("run")).resolves.toBe(true);
        expect(ask).not.toHaveBeenCalled();
    });

    it("asks the view, shown, and goes ahead when the user agrees", async () => {
        guard.setUnsavedChanges(true);
        const run = jest.fn();
        const ran = guard.runWhenConfirmed("navigate", run);
        expect(ask).toHaveBeenCalledWith("navigate");
        expect(reveal).toHaveBeenCalled();
        expect(run).not.toHaveBeenCalled();

        answer({ proceed: true, hasUnsavedChanges: false });
        await expect(ran).resolves.toBe(true); // a caller acting after the navigation waits for this
        expect(run).toHaveBeenCalledTimes(1);
        expect(guard.wouldAsk()).toBe(false);
    });

    it("stays put on Cancel, and asks again next time", async () => {
        guard.setUnsavedChanges(true);
        const run = jest.fn();
        const ran = guard.runWhenConfirmed("navigate", run);
        answer({ proceed: false, hasUnsavedChanges: true });
        await expect(ran).resolves.toBe(false);
        expect(run).not.toHaveBeenCalled();
        expect(guard.wouldAsk()).toBe(true);
    });

    it("keeps asking after a run without saving, as the edits are still there", async () => {
        guard.setUnsavedChanges(true);
        const proceed = guard.confirm("run");
        answer({ proceed: true, hasUnsavedChanges: true });
        await expect(proceed).resolves.toBe(true);
        expect(guard.wouldAsk()).toBe(true);
    });

    it("asks one question at a time and drops an action that arrives meanwhile", async () => {
        guard.setUnsavedChanges(true);
        const first = guard.confirm("navigate");
        reveal.mockClear();
        await expect(guard.confirm("run")).resolves.toBe(false);
        expect(ask).toHaveBeenCalledTimes(1);
        expect(reveal).toHaveBeenCalledTimes(1); // the panel comes forward with the open question

        answer({ proceed: true, hasUnsavedChanges: false });
        await expect(first).resolves.toBe(true);
    });

    it("goes ahead when the panel closes before the user answers", async () => {
        guard.setUnsavedChanges(true);
        const proceed = guard.confirm("navigate");
        guard.viewClosed();
        await expect(proceed).resolves.toBe(true);
        expect(guard.wouldAsk()).toBe(false);
    });

    it("goes ahead when the view cannot answer", async () => {
        guard.setUnsavedChanges(true);
        const proceed = guard.confirm("navigate");
        fail();
        await expect(proceed).resolves.toBe(true);
        expect(guard.wouldAsk()).toBe(false);
    });
});
