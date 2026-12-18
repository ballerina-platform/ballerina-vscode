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

import { AgentSkillData, Flow, FlowNode } from "@wso2/ballerina-core";
import {
    drawSkillEdits,
    isSkillEntryRemovable,
    skillLabel,
    withSkillEdits,
} from "../../../../views/BI/AIChatAgent/agentSkillsEdit";

// Only the skill rules from ballerina-core: its barrel loads the LS client, which jest can't parse.
jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/agent-skill-utils"));

describe("a skill entry in the designer", () => {
    const kinds: AgentSkillData["kind"][] = ["PACKAGED_SKILL_SOURCE", "LOCAL_SKILL_SOURCE", "INLINE_SKILL", "EXPRESSION"];

    it.each(kinds.flatMap((kind) => [undefined, false, true].map((readOnly) => [kind, readOnly] as const)))(
        "of kind %s, readOnly %s, is removable only when neither",
        (kind, readOnly) => {
            expect(isSkillEntryRemovable({ kind, readOnly })).toBe(kind !== "EXPRESSION" && !readOnly);
        }
    );

    it.each([
        [{ kind: "EXPRESSION", name: "...more", source: "...more" }, "...more"],
        [{ kind: "EXPRESSION", source: "check loadSkills()" }, "check loadSkills()"],
        [{ kind: "EXPRESSION", name: "loadSkills()", path: "./a/b" }, "loadSkills()"],
        [{ kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/leave" }, "leave"],
        [{ kind: "INLINE_SKILL", name: "tone" }, "tone"],
    ] as [AgentSkillData, string][])("labels %j as %s", (skill, label) => {
        expect(skillLabel(skill)).toBe(label);
    });
});

// Saving a skill takes milliseconds, but the canvas waited seconds for the flow model to be fetched again.
describe("skill edits drawn before the flow model shows them", () => {
    const LEAVE: AgentSkillData = { kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/leave", source: '{resourcePath: "hr/hrAgent/skills/leave"}' };
    const TONE: AgentSkillData = { kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/tone" };
    const LOCAL_TONE: AgentSkillData = { kind: "LOCAL_SKILL_SOURCE", path: "hr/hrAgent/skills/tone" };
    const MORE: AgentSkillData = { kind: "EXPRESSION", name: "...more", source: "...more" };
    const agent = (name: string, skills: AgentSkillData[]): FlowNode => ({
        id: name,
        codedata: { node: "AGENT" },
        properties: { variable: { value: name } },
        metadata: { data: { agentInfo: { skills } } },
    } as unknown as FlowNode);
    const flowOf = (...nodes: FlowNode[]): Flow => ({ nodes } as unknown as Flow);
    const drawn = (flow: Flow | undefined, name: string) =>
        (flow?.nodes?.find((node) => node.id === name)?.metadata?.data as { agentInfo: { skills: AgentSkillData[] } })
            .agentInfo.skills;

    it("shows an added skill at once, pending, after the agent's skills", () => {
        expect(withSkillEdits([LEAVE], [], [TONE])).toEqual([LEAVE, { ...TONE, pending: true }]);
    });

    it("hides a removed skill at once, matched by its folder", () => {
        expect(withSkillEdits([LEAVE, TONE], [{ kind: "PACKAGED_SKILL_SOURCE", path: LEAVE.path }], [])).toEqual([TONE]);
        expect(withSkillEdits([MORE, TONE], [MORE], [])).toEqual([TONE]);
    });

    it("draws an added skill once the model has it, and no other kind of entry for the same path", () => {
        expect(withSkillEdits([LEAVE, TONE], [], [TONE])).toEqual([LEAVE, TONE]);
        expect(withSkillEdits([TONE], [], [LOCAL_TONE])).toEqual([TONE, { ...LOCAL_TONE, pending: true }]);
    });

    it("keeps the same array when no edit changes what's drawn", () => {
        const skills = [LEAVE, TONE];
        expect(withSkillEdits(skills, [], [])).toBe(skills);
        expect(withSkillEdits(skills, [MORE], [LEAVE])).toBe(skills);
    });

    it("draws each edit on its own agent only", () => {
        const flow = flowOf(agent("hrAgent", [LEAVE]), agent("faqAgent", [LEAVE]));
        const shown = drawSkillEdits(flow, [{ agentName: "faqAgent", skill: LEAVE }], [{ agentName: "hrAgent", skill: TONE }]);
        expect(drawn(shown, "hrAgent")).toEqual([LEAVE, { ...TONE, pending: true }]);
        expect(drawn(shown, "faqAgent")).toEqual([]);
    });

    // A new flow object rebuilds the canvas and closes any open menu.
    it("keeps the same flow object when the model already shows every edit", () => {
        const flow = flowOf(agent("hrAgent", [LEAVE, TONE]));
        expect(drawSkillEdits(flow, [], [])).toBe(flow);
        expect(drawSkillEdits(flow, [{ agentName: "hrAgent", skill: MORE }], [{ agentName: "hrAgent", skill: TONE }])).toBe(flow);
        expect(drawSkillEdits(flow, [], [{ agentName: "otherAgent", skill: { kind: "LOCAL_SKILL_SOURCE", path: "./x" } }])).toBe(flow);
    });
});
