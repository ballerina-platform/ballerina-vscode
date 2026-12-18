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

import { AgentNodeInfo, AgentSkillData } from "@wso2/ballerina-core";
import { AGENT_NODE_TOOL_GAP, NODE_HEIGHT, NodeTypes } from "../resources/constants";
import {
    canAddAgentSkill,
    canRemoveAgentSkill,
    getAgentAddToolRowTop,
    getAgentNodeLayoutHeight,
    getAgentSkillLabel,
    getAgentSkillRowTops,
} from "../components/nodes/AgentWidget/agentNodeLayout";
import { FlowNode } from "../utils/types";

const PITCH = NODE_HEIGHT + AGENT_NODE_TOOL_GAP;

const skill = (path: string): AgentSkillData => ({ kind: "PACKAGED_SKILL_SOURCE", path });

const node = (agentInfo: AgentNodeInfo): FlowNode =>
    ({ id: "agent", codedata: { node: "AGENT" }, metadata: { label: "AI Agent", data: { agentInfo } } } as unknown as FlowNode);

const prompt = (lines: number) => ({ role: "Assistant", instructions: Array(lines).fill("x".repeat(40)).join("\n") });

// Agents with 0..3 tools, 0..3 skills (or an ai module with no skills), with and without a long prompt.
const corpus: AgentNodeInfo[] = [];
for (const toolCount of [0, 1, 3]) {
    for (const skills of [undefined, [], [skill("a/b/skills/one")], [skill("a/b/skills/one"), skill("a/b/skills/two"), skill("x")]]) {
        for (const systemPrompt of [undefined, prompt(9)]) {
            for (const skillsReadOnly of [undefined, true]) {
                corpus.push({
                    tools: Array.from({ length: toolCount }, (_v, i) => ({ name: `tool${i}` })),
                    skills,
                    systemPrompt,
                    skillsReadOnly,
                });
            }
        }
    }
}

describe("the agent node's skill rows", () => {
    it.each(corpus.map((info) => [info]))("lay out after Add Tool, one pitch apart, inside the node: %#", (info) => {
        const tops = getAgentSkillRowTops(NodeTypes.AGENT_NODE, info);
        const rows = [getAgentAddToolRowTop(info), ...tops.skills, ...(tops.addSkill !== undefined ? [tops.addSkill] : [])];

        rows.slice(1).forEach((top, index) => expect(top - rows[index]).toBe(PITCH));
        const lastRowBottom = rows[rows.length - 1] + NODE_HEIGHT;
        expect(getAgentNodeLayoutHeight(node(info), NodeTypes.AGENT_NODE)).toBeGreaterThanOrEqual(lastRowBottom);
    });

    it.each(corpus.map((info) => [info]))(
        "offer Add Skill exactly when the ai module has a skills field written as a list: %#",
        (info) => {
            const expected = info.skills !== undefined && !info.skillsReadOnly;
            expect(getAgentSkillRowTops(NodeTypes.AGENT_NODE, info).addSkill !== undefined).toBe(expected);
            expect(canAddAgentSkill(NodeTypes.AGENT_NODE, info)).toBe(expected);
            expect(canAddAgentSkill(NodeTypes.TYPED_AGENT_NODE, info)).toBe(false);
        }
    );

    it.each(corpus.map((info) => [info]))("leave the node as it was when the ai module has no skills field: %#", (info) => {
        const withoutSkills = { ...info, skills: undefined };
        const height = getAgentNodeLayoutHeight(node(info), NodeTypes.AGENT_NODE);
        const before = getAgentNodeLayoutHeight(node(withoutSkills), NodeTypes.AGENT_NODE);
        const rows = info.skills ? info.skills.length + (info.skillsReadOnly ? 0 : 1) : 0;
        expect(height - before).toBe(rows * PITCH);
    });

    it.each(corpus.map((info) => [info]))("continue a read-only agent's tool rows, with no Add Skill: %#", (info) => {
        const tops = getAgentSkillRowTops(NodeTypes.TYPED_AGENT_NODE, info);
        const toolCount = info.tools?.length ?? 0;
        expect(tops.addSkill).toBeUndefined();
        tops.skills.forEach((top, index) => expect(top).toBe((toolCount + index + 1) * PITCH + 120));
        if (tops.skills.length > 0) {
            const typed = { ...node(info), codedata: { node: "TYPED_AGENT" } } as unknown as FlowNode;
            expect(getAgentNodeLayoutHeight(typed, NodeTypes.TYPED_AGENT_NODE))
                .toBeGreaterThanOrEqual(tops.skills[tops.skills.length - 1] + NODE_HEIGHT);
        }
    });
});

describe("a skill row's label", () => {
    it.each([
        [skill("hr/agent/skills/leave-policy"), "leave-policy"],
        [skill("hr/agent/skills/leave-policy/"), "leave-policy"],
        [{ kind: "LOCAL_SKILL_SOURCE", path: "./skills" } as AgentSkillData, "skills"],
        [{ kind: "LOCAL_SKILL_SOURCE", path: "C:\\skills\\tone" } as AgentSkillData, "tone"],
        [{ kind: "INLINE_SKILL", name: "tone" } as AgentSkillData, "tone"],
        [{ kind: "LOCAL_SKILL_SOURCE", name: "sharedSkills" } as AgentSkillData, "sharedSkills"],
        [{ kind: "EXPRESSION", name: "...more", source: "...more", readOnly: true } as AgentSkillData, "...more"],
        [{ kind: "EXPRESSION", name: "loadSkills()", path: "./x/y", readOnly: true } as AgentSkillData, "loadSkills()"],
        [{ kind: "EXPRESSION", source: "check loadSkills()" } as AgentSkillData, "check loadSkills()"],
    ])("names %j as %s", (entry, label) => {
        expect(getAgentSkillLabel(entry)).toBe(label);
    });
});

describe("which skill entries the designer may remove", () => {
    const kinds: AgentSkillData["kind"][] = ["PACKAGED_SKILL_SOURCE", "LOCAL_SKILL_SOURCE", "INLINE_SKILL", "EXPRESSION"];
    const entries = kinds.flatMap((kind) => [undefined, false, true].map((readOnly) => ({ kind, readOnly, name: "s" })));

    it.each(entries.map((entry) => [entry]))("never a read-only entry or an expression: %j", (entry) => {
        expect(canRemoveAgentSkill(entry)).toBe(!entry.readOnly && entry.kind !== "EXPRESSION");
    });
});
