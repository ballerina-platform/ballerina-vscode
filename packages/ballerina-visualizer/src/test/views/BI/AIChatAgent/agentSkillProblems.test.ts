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

// L1: the problems of an agent's skills, read from their files, reach the skills the canvas draws. Review: the
// extension found missing folders, SKILL.md errors and layout warnings, but the designer showed none of them.

import type { AgentSkillData, Flow, FlowNode, ResolvedAgentSkill } from "@wso2/ballerina-core";

// Only the skill rules from ballerina-core: its barrel loads the LS client, which jest can't parse.
jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/agent-skill-utils"));
jest.mock("@wso2/ballerina-rpc-client", () => ({}));

import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react-dom/test-utils";
import {
    flowSkillsKey,
    readSkillProblems,
    showSkillProblems,
    skillsKey,
    useSkillProblems,
    withSkillProblems,
} from "../../../../views/BI/AIChatAgent/agentSkillProblems";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const LEAVE: AgentSkillData = { kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/leave", source: '{resourcePath: "hr/hrAgent/skills/leave"}' };
const TONE: AgentSkillData = { kind: "LOCAL_SKILL_SOURCE", path: "./inbox/tone", source: '{path: "./inbox/tone"}' };
const MISSING = { severity: "error" as const, message: "resources/hr/hrAgent/skills/leave does not exist" };

const agentNode = (id: string, skills: AgentSkillData[], node = "AGENT"): FlowNode => ({
    id,
    codedata: { node, lineRange: { fileName: "agents.bal", startLine: { line: 1, offset: 0 }, endLine: { line: 2, offset: 0 } } },
    properties: { variable: { value: id } },
    metadata: { label: id, data: { agentInfo: { skills } } },
} as unknown as FlowNode);

const flowOf = (...nodes: FlowNode[]): Flow => ({ fileName: "agents.bal", nodes, connections: [] } as unknown as Flow);
const skillsDrawn = (flow: Flow | undefined, index = 0): AgentSkillData[] =>
    (flow?.nodes?.[index]?.metadata?.data as { agentInfo: { skills: AgentSkillData[] } }).agentInfo.skills;

const fakeRpc = (resolve: (skills: AgentSkillData[]) => ResolvedAgentSkill[]) => {
    const resolveAgentSkills = jest.fn(async ({ skills }: { skills: AgentSkillData[] }) => ({ skills: resolve(skills) }));
    return {
        resolveAgentSkills,
        rpc: {
            getVisualizerRpcClient: () => ({ joinProjectPath: async ({ segments }: { segments: string[] }) => ({ filePath: `/pkg/${segments[0]}` }) }),
            getAIAgentRpcClient: () => ({ resolveAgentSkills }),
        } as never,
    };
};

const clean = (entry: AgentSkillData): ResolvedAgentSkill => ({ entry, folders: [], packaged: true });

describe("reading the problems of an agent's skills", () => {
    it("reads each agent's skills, by its variable, and keeps one problem per skill in order", async () => {
        const { rpc, resolveAgentSkills } = fakeRpc((skills) => skills.map((entry) =>
            entry === LEAVE || entry.path === LEAVE.path ? { ...clean(entry), issue: MISSING } : clean(entry)));
        const problems = await readSkillProblems(flowOf(agentNode("hrAgent", [TONE, LEAVE])), rpc);
        expect(resolveAgentSkills).toHaveBeenCalledWith({ filePath: "/pkg/agents.bal", agentName: "hrAgent", skills: [TONE, LEAVE] });
        expect(problems.hrAgent.problems).toEqual([undefined, MISSING]);
    });

    it("reads no agent without skills, nor a class instance's, whose skills aren't the designer's", async () => {
        const { rpc, resolveAgentSkills } = fakeRpc((skills) => skills.map(clean));
        await readSkillProblems(flowOf(agentNode("a", []), agentNode("b", [LEAVE], "AGENT_CALL")), rpc);
        expect(resolveAgentSkills).not.toHaveBeenCalled();
    });

    it("leaves out an agent whose skills can't be read", async () => {
        const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const { rpc } = fakeRpc(() => { throw new Error("extension gone"); });
        expect(await readSkillProblems(flowOf(agentNode("hrAgent", [LEAVE])), rpc)).toEqual({});
        error.mockRestore();
    });

    it("are read again only when the skills a flow draws change", () => {
        const flow = flowOf(agentNode("hrAgent", [LEAVE]));
        expect(flowSkillsKey(flowOf(agentNode("hrAgent", [LEAVE])))).toBe(flowSkillsKey(flow));
        expect(flowSkillsKey(flowOf(agentNode("hrAgent", [LEAVE, TONE])))).not.toBe(flowSkillsKey(flow));
        expect(flowSkillsKey(flowOf(agentNode("hrAgent", [])))).toBe("");
    });
});

describe("drawing the problems", () => {
    const read = { key: skillsKey([LEAVE, TONE]), problems: [MISSING, undefined] };

    it("puts each problem on its skill, and leaves the rest as they are", () => {
        const flow = flowOf(agentNode("hrAgent", [LEAVE, TONE]));
        const shown = showSkillProblems(flow, { hrAgent: read });
        expect(skillsDrawn(shown)).toEqual([{ ...LEAVE, problem: MISSING }, TONE]);
        expect(skillsDrawn(flow)).toEqual([LEAVE, TONE]);
    });

    it("draws none read for other skills, so a stale read never lands on the wrong row", () => {
        const flow = flowOf(agentNode("hrAgent", [TONE, LEAVE]));
        expect(skillsDrawn(showSkillProblems(flow, { hrAgent: read }))).toEqual([TONE, LEAVE]);
    });

    it("skips a skill still being saved, which wasn't read", () => {
        const pending = { ...TONE, path: "./inbox/new", pending: true };
        expect(withSkillProblems([LEAVE, pending, TONE], read)).toEqual([{ ...LEAVE, problem: MISSING }, pending, TONE]);
    });

    it("keeps the same flow and skills when there is nothing to draw", () => {
        const flow = flowOf(agentNode("hrAgent", [LEAVE, TONE]));
        expect(showSkillProblems(flow, {})).toBe(flow);
        expect(showSkillProblems(flow, { hrAgent: { key: skillsKey([LEAVE, TONE]), problems: [undefined, undefined] } })).toBe(flow);
        const skills = [LEAVE, TONE];
        expect(withSkillProblems(skills, { key: skillsKey(skills), problems: [undefined, undefined] })).toBe(skills);
    });
});

// Review: problems were read only when the skills list changed, so fixing a SKILL.md left its error showing.
describe("problems shown while the designer is open", () => {
    it("are read again when the designer gets focus back", async () => {
        let broken = true;
        const { rpc, resolveAgentSkills } = fakeRpc((skills) => skills.map((entry) => (broken ? { ...clean(entry), issue: MISSING } : clean(entry))));
        const flow = flowOf(agentNode("hrAgent", [LEAVE]));
        let shown: AgentSkillData[] = [];
        const Probe = (): null => {
            shown = skillsDrawn(showSkillProblems(flow, useSkillProblems(flow, rpc)));
            return null;
        };
        const container = document.createElement("div");
        const root = createRoot(container);
        const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
        act(() => root.render(React.createElement(Probe)));
        await settle();
        expect(shown[0].problem).toEqual(MISSING);

        broken = false;
        act(() => { window.dispatchEvent(new Event("focus")); });
        await settle();
        expect(resolveAgentSkills).toHaveBeenCalledTimes(2);
        expect(shown[0].problem).toBeUndefined();
        act(() => root.unmount());
    });
});

// Review: every return to the designer stored a new result, so the canvas got a new flow and was rebuilt.
describe("returning to the designer with the same problems", () => {
    it.each([
        ["a skill with a problem", true],
        ["skills without problems", false],
    ])("keeps the same flow object for %s", async (_case, broken) => {
        const { rpc, resolveAgentSkills } = fakeRpc((skills) => skills.map((entry) => (broken ? { ...clean(entry), issue: MISSING } : clean(entry))));
        const flow = flowOf(agentNode("hrAgent", [LEAVE]));
        const drawn: (Flow | undefined)[] = [];
        // As FlowDiagram and FocusFlowDiagram draw it: memoized on the problems.
        const Probe = (): null => {
            const problems = useSkillProblems(flow, rpc);
            drawn.push(React.useMemo(() => showSkillProblems(flow, problems), [problems]));
            return null;
        };
        const container = document.createElement("div");
        const root = createRoot(container);
        const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
        act(() => root.render(React.createElement(Probe)));
        await settle();
        const before = drawn[drawn.length - 1];

        act(() => { window.dispatchEvent(new Event("focus")); });
        await settle();
        expect(resolveAgentSkills).toHaveBeenCalledTimes(2);
        expect(drawn[drawn.length - 1]).toBe(before);
        expect(before === flow).toBe(!broken);
        act(() => root.unmount());
    });
});
