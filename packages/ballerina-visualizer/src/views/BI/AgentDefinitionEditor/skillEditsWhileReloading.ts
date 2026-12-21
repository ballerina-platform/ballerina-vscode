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

import { AgentSkillData } from "@wso2/ballerina-core";
import { useCallback, useMemo, useRef, useState } from "react";
import { withSkillEdits } from "../AIChatAgent/agentSkillsEdit";

/**
 * Reloads where a newer one makes an older one give up, as the Definition page's are: it reloads 300 ms after any
 * file change, so a skill edit usually starts a second reload while the first runs. Each reload takes a number from
 * `start`; the one still newest when it ends calls `landed`.
 */
export interface ReloadTracker {
    start(): number;
    isNewest(reload: number): boolean;
    landed(reload: number): void;
    /** Resolves once the newest reload started so far, or a newer one, has landed. */
    upToDate(): Promise<void>;
}

export function createReloadTracker(): ReloadTracker {
    let started = 0;
    let landedUpTo = 0;
    let waiters: { reload: number; resolve: () => void }[] = [];
    return {
        start: () => ++started,
        isNewest: (reload) => reload === started,
        landed: (reload) => {
            if (reload <= landedUpTo) {
                return;
            }
            landedUpTo = reload;
            const ready = waiters.filter((waiter) => waiter.reload <= reload);
            waiters = waiters.filter((waiter) => waiter.reload > reload);
            ready.forEach((waiter) => waiter.resolve());
        },
        upToDate: () => (started <= landedUpTo
            ? Promise.resolve()
            : new Promise<void>((resolve) => waiters.push({ reload: started, resolve }))),
    };
}

/**
 * The agent's skills with the saved edits a reload hasn't brought in yet: an added skill shows pending and a removed
 * one is hidden from the moment it's saved, until a reload that began after it lands. Waiting for that reload, not the
 * one the edit started, keeps a reload that gives up from bringing the old list back for a moment.
 */
export function useSkillEditsWhileReloading(
    skills: AgentSkillData[] | undefined,
    reload: () => void,
    tracker: ReloadTracker
) {
    const [removing, setRemoving] = useState<AgentSkillData[]>([]);
    const [adding, setAdding] = useState<AgentSkillData[]>([]);
    const reloadRef = useRef(reload);
    reloadRef.current = reload;

    const shown = useMemo(() => skills && withSkillEdits(skills, removing, adding), [skills, removing, adding]);

    const reloaded = useCallback(() => {
        reloadRef.current();
        return tracker.upToDate();
    }, [tracker]);

    /** The forms saved these entries: shown at once, pending, until the reload has them. */
    const added = useCallback((skills: AgentSkillData[]) => {
        if (skills.length === 0) {
            void reloaded();
            return;
        }
        setAdding((current) => [...current, ...skills]);
        void reloaded().then(() => setAdding((current) => current.filter((skill) => !skills.includes(skill))));
    }, [reloaded]);

    /** Hides the skill while `remove` saves and the page reloads; shows it again if the removal fails. */
    const removed = useCallback((skill: AgentSkillData, remove: () => Promise<unknown>) => {
        setRemoving((current) => [...current, skill]);
        const settle = () => setRemoving((current) => current.filter((item) => item !== skill));
        return remove()
            .then(() => reloaded().then(settle))
            .catch((error: unknown) => {
                settle();
                throw error;
            });
    }, [reloaded]);

    return { shown, added, removed };
}
