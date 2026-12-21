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

// What is wrong with each skill an agent already has, read from its files, so the canvas and the Definition page show
// it where the skill is drawn rather than only when the agent runs.

import { AgentSkillData, agentSkillProblem, Flow, FlowNode, NodeMetadata } from "@wso2/ballerina-core";
import { BallerinaRpcClient } from "@wso2/ballerina-rpc-client";
import { isEqual } from "lodash";
import { useEffect, useState } from "react";
import { agentNameOf } from "./agentSkillsEdit";

export type SkillProblem = AgentSkillData["problem"];

/** An agent's problems, one per skill in order, for the skills they were read for. */
export interface AgentSkillProblems {
    key: string;
    problems: SkillProblem[];
}

/** By agent node id. */
export type SkillProblems = Record<string, AgentSkillProblems>;

const allNodes = (nodes: FlowNode[] = []): FlowNode[] =>
    nodes.flatMap((node) => [node, ...(node.branches ?? []).flatMap((branch) => allNodes(branch.children))]);

const skillsOf = (node: FlowNode): AgentSkillData[] =>
    ((node.metadata?.data as NodeMetadata | undefined)?.agentInfo?.skills ?? []).filter((skill) => !skill.pending);

/** The skills the problems were read for: a different list (added, removed, reordered) needs reading again. */
export const skillsKey = (skills: AgentSkillData[]): string =>
    JSON.stringify(skills.map((skill) => [skill.kind, skill.path ?? null, skill.name ?? null, skill.source ?? null]));

/** The agents of the flow whose skills the designer edits, with at least one skill. */
const agentsWithSkills = (flow: Flow | undefined): FlowNode[] =>
    allNodes(flow?.nodes).filter((node) => node.codedata?.node === "AGENT" && skillsOf(node).length > 0);

/** Which agents' skills a flow draws, so the problems are read again only when one of them changes. */
export const flowSkillsKey = (flow: Flow | undefined): string =>
    agentsWithSkills(flow).map((node) => `${node.id}:${node.codedata?.lineRange?.fileName}:${skillsKey(skillsOf(node))}`).join("|");

/** Reads the problems of every agent's skills in the flow; an agent that can't be read has none. */
export async function readSkillProblems(flow: Flow | undefined, rpcClient: BallerinaRpcClient): Promise<SkillProblems> {
    const result: SkillProblems = {};
    await Promise.all(agentsWithSkills(flow).map(async (node) => {
        const fileName = node.codedata?.lineRange?.fileName;
        if (!fileName) {
            return;
        }
        const skills = skillsOf(node);
        try {
            const { filePath } = await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [fileName] });
            const resolved = await rpcClient.getAIAgentRpcClient().resolveAgentSkills({ filePath, agentName: agentNameOf(node), skills });
            result[node.id] = {
                key: skillsKey(skills),
                problems: skills.map((_skill, index) => agentSkillProblem(resolved.skills?.[index])),
            };
        } catch (error) {
            console.error("Failed to read the agent's skills", error);
        }
    }));
    return result;
}

/** The skills with the problems read for them; the same array when there are none, or they were read for others. */
export const withSkillProblems = (skills: AgentSkillData[], read: AgentSkillProblems | undefined): AgentSkillData[] => {
    const shown = skills.filter((skill) => !skill.pending);
    if (!read || read.key !== skillsKey(shown) || !read.problems.some(Boolean)) {
        return skills;
    }
    let index = 0;
    return skills.map((skill) => {
        if (skill.pending) {
            return skill;
        }
        const problem = read.problems[index++];
        return problem ? { ...skill, problem } : skill;
    });
};

/**
 * The flow with each agent's skill problems on its skills; the same flow when no skill has one, since a new flow
 * object rebuilds the canvas and closes any open menu.
 */
export const showSkillProblems = (flow: Flow | undefined, problems: SkillProblems): Flow | undefined => {
    if (!flow || Object.keys(problems).length === 0) {
        return flow;
    }
    let changed = false;
    const mark = (node: FlowNode): FlowNode => {
        const data = node.metadata?.data as NodeMetadata | undefined;
        const skills = data?.agentInfo?.skills;
        const marked = skills && problems[node.id] ? withSkillProblems(skills, problems[node.id]) : skills;
        changed = changed || marked !== skills;
        const updated = marked !== skills
            ? { ...node, metadata: { ...node.metadata, data: { ...data, agentInfo: { ...data.agentInfo, skills: marked } } } } as FlowNode
            : node;
        return updated.branches?.length
            ? { ...updated, branches: updated.branches.map((branch) => ({ ...branch, children: branch.children?.map(mark) })) }
            : updated;
    };
    const nodes = flow.nodes?.map(mark);
    return changed ? { ...flow, nodes } : flow;
};

/**
 * Counts the times the designer comes back into view or focus. A SKILL.md is fixed in an editor tab, not here, so the
 * problems are read again on return rather than only when the skills list changes.
 */
export function useReturnCount(): number {
    const [count, setCount] = useState(0);
    useEffect(() => {
        const bump = () => setCount((value) => value + 1);
        const onVisible = () => document.visibilityState === "visible" && bump();
        window.addEventListener("focus", bump);
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            window.removeEventListener("focus", bump);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, []);
    return count;
}

/** The problems of the flow's agents' skills, read again when the skills it draws change or the designer returns. */
export function useSkillProblems(flow: Flow | undefined, rpcClient: BallerinaRpcClient): SkillProblems {
    const [problems, setProblems] = useState<SkillProblems>({});
    const key = flowSkillsKey(flow);
    const returns = useReturnCount();
    useEffect(() => {
        if (!key) {
            setProblems((previous) => (Object.keys(previous).length === 0 ? previous : {}));
            return;
        }
        let current = true;
        // Read again on every return to the designer: the same problems keep the same state, so nothing redraws.
        void readSkillProblems(flow, rpcClient)
            .then((read) => current && setProblems((previous) => (isEqual(previous, read) ? previous : read)));
        return () => { current = false; };
        // The flow is read when its skills change, not on every new flow object.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, returns, rpcClient]);
    return problems;
}

/**
 * One agent's skills with their problems, for the Definition page. `agentName` names the agent's skills folder, the
 * class's name for an agent defined in a class. Undefined when the agent's ai module has no skills.
 */
export function useAgentSkillsWithProblems(
    agentNode: FlowNode | undefined, agentName: string | undefined, rpcClient: BallerinaRpcClient
): AgentSkillData[] | undefined {
    const skills = (agentNode?.metadata?.data as NodeMetadata | undefined)?.agentInfo?.skills;
    const [read, setRead] = useState<AgentSkillProblems>();
    const fileName = agentNode?.codedata?.lineRange?.fileName;
    const key = skills ? skillsKey(skills.filter((skill) => !skill.pending)) : "";
    const returns = useReturnCount();
    useEffect(() => {
        const shown = (skills ?? []).filter((skill) => !skill.pending);
        if (!fileName || shown.length === 0) {
            setRead(undefined);
            return;
        }
        let current = true;
        rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [fileName] })
            .then(({ filePath }) => rpcClient.getAIAgentRpcClient().resolveAgentSkills({
                filePath, agentName: agentName ?? agentNameOf(agentNode), skills: shown,
            }))
            .then((resolved) => {
                const next = {
                    key: skillsKey(shown), problems: shown.map((_skill, index) => agentSkillProblem(resolved.skills?.[index])),
                };
                return current && setRead((previous) => (isEqual(previous, next) ? previous : next));
            })
            .catch((error) => console.error("Failed to read the agent's skills", error));
        return () => { current = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, fileName, agentName, returns, rpcClient]);
    return skills && withSkillProblems(skills, read);
}
