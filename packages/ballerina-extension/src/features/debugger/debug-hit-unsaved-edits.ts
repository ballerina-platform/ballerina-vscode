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

import { unsavedChangesGuard } from "../../utils/unsaved-changes-guard";

export const DEBUG_HIT_UNSAVED_EDITS_MESSAGE =
    "The diagram does not follow breakpoints while configurable values are unsaved. Save or discard them to follow the debug session.";

// How long a "Debug Without Saving" choice waits for its session to start, e.g. while a package is picked.
const DEBUG_WITHOUT_SAVING_CLAIM_MS = 60_000;
// When the user last chose "Debug Without Saving", until the session it started claims it.
let debugWithoutSavingChosenAt: number | undefined;
// The sessions started through "Debug Without Saving".
const sessionsWithoutSaving = new Set<string>();
// The sessions already told why the diagram stays, so a session is told once, not at every breakpoint.
const informedSessions = new Set<string>();

/** Records that the user chose "Debug Without Saving": the next Ballerina debug session to start is that one. */
export function markDebugWithoutSaving(now = Date.now()): void {
    debugWithoutSavingChosenAt = now;
}

/** A Ballerina debug session is starting: it was started through "Debug Without Saving" if that was just chosen. */
export function claimDebugWithoutSaving(sessionId: string, now = Date.now()): void {
    if (debugWithoutSavingChosenAt !== undefined && now - debugWithoutSavingChosenAt <= DEBUG_WITHOUT_SAVING_CLAIM_MS) {
        sessionsWithoutSaving.add(sessionId);
    }
    debugWithoutSavingChosenAt = undefined;
}

/** A debug session ended. */
export function forgetDebugSession(sessionId: string): void {
    sessionsWithoutSaving.delete(sessionId);
    informedSessions.delete(sessionId);
}

/**
 * Whether a breakpoint hit leaves the view where it is. Only a session started through "Debug Without Saving" is
 * held, and only while the view still holds unsaved edits: the user chose to keep them, following the breakpoint
 * would ask about them again at every hit, and Discard there would drop what they kept. Any other session, e.g.
 * one started with F5 or from the Run and Debug view, follows breakpoints as before, which asks about the edits.
 *
 * @param sessionId the debug session that hit the breakpoint
 * @returns whether to stay, and whether to tell the user why, which is once per session
 */
export function holdViewForUnsavedEdits(sessionId: string): { hold: boolean; inform: boolean } {
    if (!sessionsWithoutSaving.has(sessionId) || !unsavedChangesGuard.wouldAsk()) {
        return { hold: false, inform: false };
    }
    const inform = !informedSessions.has(sessionId);
    informedSessions.add(sessionId);
    return { hold: true, inform };
}
