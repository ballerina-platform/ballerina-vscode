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

// L1: the skill rules the extension, the visualizer and the canvas share, so they can't drift apart again.

import type { AgentSkillData } from "../interfaces/bi";
import type { AgentSkillFolder, ResolvedAgentSkill } from "../rpc-types/ai-agent/interfaces";
import {
    agentSkillLabel,
    agentSkillProblem,
    canOpenAgentSkill,
    canRemoveAgentSkill,
    isValidSkillName,
} from "../utils/agent-skill-utils";

const KINDS: AgentSkillData["kind"][] = ["PACKAGED_SKILL_SOURCE", "LOCAL_SKILL_SOURCE", "INLINE_SKILL", "EXPRESSION"];

describe("a skill entry", () => {
    it.each(KINDS.flatMap((kind) => [undefined, "./a"].map((path) => [kind, path] as const)))(
        "of kind %s with path %s opens only when it names a folder",
        (kind, path) => {
            expect(canOpenAgentSkill({ kind, path })).toBe(kind !== "INLINE_SKILL" && path !== undefined);
        }
    );

    it("held in a variable has no folder to open", () => {
        expect(canOpenAgentSkill({ kind: "LOCAL_SKILL_SOURCE", name: "sharedSkill", source: "sharedSkill" })).toBe(false);
    });

    it.each(KINDS.flatMap((kind) => [undefined, false, true].map((readOnly) => [kind, readOnly] as const)))(
        "of kind %s, readOnly %s, is removable only when neither an expression nor read-only",
        (kind, readOnly) => {
            expect(canRemoveAgentSkill({ kind, readOnly })).toBe(kind !== "EXPRESSION" && !readOnly);
        }
    );

    it.each([
        [{ kind: "EXPRESSION", name: "...more", source: "...more" }, "...more"],
        [{ kind: "EXPRESSION", source: "check loadSkills()" }, "check loadSkills()"],
        [{ kind: "EXPRESSION", name: "loadSkills()", path: "./a/b" }, "loadSkills()"],
        [{ kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/leave/" }, "leave"],
        [{ kind: "LOCAL_SKILL_SOURCE", path: "C:\\skills\\tone" }, "tone"],
        [{ kind: "LOCAL_SKILL_SOURCE", path: "./" }, "./"],
        [{ kind: "INLINE_SKILL", name: "tone" }, "tone"],
        [{ kind: "INLINE_SKILL" }, "skill"],
    ] as [AgentSkillData, string][])("%j is labelled %s", (skill, label) => {
        expect(agentSkillLabel(skill)).toBe(label);
    });
});

describe("a skill name", () => {
    it.each(["a", "leave-policy", "true", "123", "a".repeat(64)])("%s is valid", (name) => {
        expect(isValidSkillName(name)).toBe(true);
    });

    it.each(["", "Leave", "leave_policy", "-a", "a-", "a--b", "a b", "a".repeat(65)])("%j is not", (name) => {
        expect(isValidSkillName(name)).toBe(false);
    });
});

describe("the problem shown for a skill entry", () => {
    const folder = (name: string, issues: AgentSkillFolder["issues"] = []): AgentSkillFolder =>
        ({ dir: `/p/${name}`, skillMdPath: `/p/${name}/SKILL.md`, name, description: "d", resources: [], issues });
    const resolved = (extra: Partial<ResolvedAgentSkill>): ResolvedAgentSkill =>
        ({ entry: { kind: "PACKAGED_SKILL_SOURCE", path: "p" }, folders: [], packaged: true, ...extra });
    const ERROR = { severity: "error" as const, message: "SKILL.md has no description" };
    const WARNING = { severity: "warning" as const, message: "The name doesn't match the folder" };

    it("is none for a skill that loads cleanly, or one not read", () => {
        expect(agentSkillProblem(resolved({ folders: [folder("a")] }))).toBeUndefined();
        expect(agentSkillProblem(undefined)).toBeUndefined();
    });

    it("is the entry's own error first, such as a missing folder", () => {
        const missing = { severity: "error" as const, message: "resources/p does not exist" };
        expect(agentSkillProblem(resolved({ issue: missing, layoutWarning: "x", folders: [folder("a", [ERROR])] }))).toEqual(missing);
    });

    it("is then a skill's error, named when the entry loads several", () => {
        expect(agentSkillProblem(resolved({ folders: [folder("a", [WARNING, ERROR])] }))).toEqual(ERROR);
        expect(agentSkillProblem(resolved({ folders: [folder("a"), folder("b", [ERROR])] })))
            .toEqual({ severity: "error", message: `b: ${ERROR.message}` });
    });

    it("is then the layout warning, before a skill's warning", () => {
        expect(agentSkillProblem(resolved({ layoutWarning: "Another package may replace it", folders: [folder("a", [WARNING])] })))
            .toEqual({ severity: "warning", message: "Another package may replace it" });
        expect(agentSkillProblem(resolved({ folders: [folder("a", [WARNING])] }))).toEqual(WARNING);
    });
});
