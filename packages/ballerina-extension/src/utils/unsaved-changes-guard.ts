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

import type { ConfirmUnsavedChangesResponse, UnsavedChangesAction } from "@wso2/ballerina-core";

/** How the guard reaches the visualizer; wired up by RPCLayer, which owns the messenger. */
export interface UnsavedChangesGuardDeps {
    /** Whether the visualizer panel is open, so there is a view to ask. */
    isViewOpen: () => boolean;
    /** Brings the panel forward, so the user sees the question. */
    reveal: () => void;
    /** Asks the view; it shows Save / Discard / Cancel and answers with the user's choice. */
    ask: (action: UnsavedChangesAction) => Promise<ConfirmUnsavedChangesResponse>;
}

/**
 * Keeps navigating away, running and debugging from silently leaving a view's unsaved edits behind.
 *
 * The view reports whether it holds unsaved edits. Before such an action the extension calls {@link confirm},
 * which, while there are edits, asks the view and resolves to whether the action may go ahead. Without edits,
 * or without a view to ask, it resolves to true at once, so every other navigation is untouched.
 */
export class UnsavedChangesGuard {
    private deps: UnsavedChangesGuardDeps | undefined;
    private hasUnsavedChanges = false;
    // The question being asked. One at a time: an action that arrives meanwhile is dropped, as the user
    // is still deciding about the first.
    private settlePending: ((proceed: boolean) => void) | undefined;

    configure(deps: UnsavedChangesGuardDeps): void {
        this.deps = deps;
    }

    setUnsavedChanges(hasUnsavedChanges: boolean): void {
        this.hasUnsavedChanges = hasUnsavedChanges;
    }

    /**
     * The panel closed, or its app was rendered afresh: its edits are gone, and a question it can no longer answer
     * lets the action go ahead.
     */
    viewClosed(): void {
        this.hasUnsavedChanges = false;
        this.settlePending?.(true);
    }

    confirm(action: UnsavedChangesAction): Promise<boolean> {
        const deps = this.deps;
        if (!this.hasUnsavedChanges || !deps || !deps.isViewOpen()) {
            return Promise.resolve(true);
        }
        if (this.settlePending) {
            // Brought forward, so the open question is seen and answered first
            deps.reveal();
            return Promise.resolve(false);
        }
        return new Promise<boolean>((resolve) => {
            const settle = (proceed: boolean) => {
                if (this.settlePending !== settle) {
                    return;
                }
                this.settlePending = undefined;
                resolve(proceed);
            };
            this.settlePending = settle;
            deps.reveal();
            deps.ask(action).then(
                (response) => {
                    this.hasUnsavedChanges = !!response?.hasUnsavedChanges;
                    settle(!!response?.proceed);
                },
                () => {
                    // A view that cannot answer (reloaded, not listening) holds nothing to protect.
                    this.hasUnsavedChanges = false;
                    settle(true);
                }
            );
        });
    }

    /**
     * Runs `run` at once, synchronously, when there is nothing to ask, so navigation without unsaved edits
     * behaves exactly as before; otherwise only once the user agreed to leave the edits.
     *
     * @returns whether `run` ran, for a caller that acts on the result: settled only once the user answered
     */
    runWhenConfirmed(action: UnsavedChangesAction, run: () => void): Promise<boolean> {
        if (!this.wouldAsk()) {
            run();
            return Promise.resolve(true);
        }
        return this.confirm(action).then((proceed) => {
            if (proceed) {
                run();
            }
            return proceed;
        });
    }

    /** Whether {@link confirm} would ask the view. */
    wouldAsk(): boolean {
        return this.hasUnsavedChanges && !!this.deps?.isViewOpen();
    }
}

export const unsavedChangesGuard = new UnsavedChangesGuard();
