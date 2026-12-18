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

import React, { useState } from "react";
import { act } from "react-dom/test-utils";
import { createRoot } from "react-dom/client";
import type { AgentSkillData } from "@wso2/ballerina-core";
import {
    createReloadTracker,
    ReloadTracker,
    useSkillEditsWhileReloading,
} from "../../../../views/BI/AgentDefinitionEditor/skillEditsWhileReloading";

// Only the skill rules from ballerina-core: its barrel loads the LS client, which jest can't parse.
jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/agent-skill-utils"));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LEAVE: AgentSkillData = { kind: "PACKAGED_SKILL_SOURCE", path: "hr/HrAgent/skills/leave" };
const TONE: AgentSkillData = { kind: "PACKAGED_SKILL_SOURCE", path: "hr/HrAgent/skills/tone" };
const FAQ: AgentSkillData = { kind: "PACKAGED_SKILL_SOURCE", path: "hr/HrAgent/skills/faq" };

const label = (skill: AgentSkillData) => `${skill.path?.split("/").pop()}${skill.pending ? " (saving)" : ""}`;
const flush = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

/**
 * A page that reloads as the Definition page does: each reload reads the source when its gate opens, and gives up
 * if a newer reload started meanwhile. The test opens the gates, standing in for the seconds a reload takes.
 */
function mountPage(initial: AgentSkillData[]) {
    const source = { skills: initial };
    const gates: (() => void)[] = [];
    const tracker: ReloadTracker = createReloadTracker();
    const drawn: string[][] = [];
    const page = {} as { edits: ReturnType<typeof useSkillEditsWhileReloading>; reload: () => void };
    function Page(): null {
        const [skills, setSkills] = useState(initial);
        const reload = () => {
            const reloadNumber = tracker.start();
            void new Promise<void>((resolve) => gates.push(resolve)).then(() => {
                try {
                    if (tracker.isNewest(reloadNumber)) {
                        setSkills(source.skills);
                    }
                } finally {
                    if (tracker.isNewest(reloadNumber)) {
                        tracker.landed(reloadNumber);
                    }
                }
            });
        };
        page.reload = reload;
        page.edits = useSkillEditsWhileReloading(skills, reload, tracker);
        drawn.push((page.edits.shown ?? []).map(label));
        return null;
    }
    act(() => createRoot(document.createElement("div")).render(<Page />));
    const open = async (gate: number) => {
        await act(async () => gates[gate]());
        await flush();
    };
    const shown = () => drawn[drawn.length - 1];
    return { source, page, open, shown, drawn };
}

describe("skill edits on the Definition page while it reloads", () => {
    it("keeps a removed skill hidden when the reload it started gives up to the file-change reload", async () => {
        const { source, page, open, shown, drawn } = mountPage([LEAVE, TONE]);
        act(() => { void page.edits.removed(LEAVE, async () => { source.skills = [TONE]; }); });
        expect(shown()).toEqual(["tone"]);
        // The removal is saved, and the reload it starts is running.
        await flush();

        // The removal's reload is running when the file change starts another, 300 ms later.
        act(() => page.reload());
        const hiddenFrom = drawn.length;
        await open(0);
        expect(shown()).toEqual(["tone"]);
        await open(1);
        expect(shown()).toEqual(["tone"]);
        expect(drawn.slice(hiddenFrom).some((row) => row.includes("leave"))).toBe(false);
    });

    it("keeps an added skill shown when the reload it started gives up to the file-change reload", async () => {
        const { source, page, open, shown, drawn } = mountPage([LEAVE]);
        source.skills = [LEAVE, FAQ];
        act(() => page.edits.added([FAQ]));
        expect(shown()).toEqual(["leave", "faq (saving)"]);

        act(() => page.reload());
        const addedFrom = drawn.length;
        await open(0);
        expect(shown()).toEqual(["leave", "faq (saving)"]);
        await open(1);
        expect(shown()).toEqual(["leave", "faq"]);
        expect(drawn.slice(addedFrom).every((row) => row.some((name) => name.startsWith("faq")))).toBe(true);
    });

    it("shows a skill again when its removal fails, and passes the error on", async () => {
        const { page, shown } = mountPage([LEAVE, TONE]);
        let removal: Promise<unknown> = Promise.resolve();
        act(() => { removal = page.edits.removed(LEAVE, async () => { throw new Error("no skills to remove"); }); });
        await act(async () => { await expect(removal).rejects.toThrow("no skills to remove"); });
        expect(shown()).toEqual(["leave", "tone"]);
    });
});

describe("a reload tracker", () => {
    it("is up to date at once when no reload is running", async () => {
        const tracker = createReloadTracker();
        tracker.landed(tracker.start());
        await expect(tracker.upToDate()).resolves.toBeUndefined();
    });

    it("waits for the newest reload, not for an older one that landed late", async () => {
        const tracker = createReloadTracker();
        const first = tracker.start();
        let upToDate = false;
        void tracker.upToDate().then(() => { upToDate = true; });
        const second = tracker.start();
        void tracker.upToDate();
        // The first gave up to the second, so it never lands; only the second does.
        expect(tracker.isNewest(first)).toBe(false);
        await Promise.resolve();
        expect(upToDate).toBe(false);
        tracker.landed(second);
        await Promise.resolve();
        expect(upToDate).toBe(true);
    });
});
