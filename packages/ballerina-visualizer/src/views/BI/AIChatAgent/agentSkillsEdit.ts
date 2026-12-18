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

/**
 * What the designer reads of an agent's skills. The list itself is edited by the language server
 * (agentManager/editAgentSkills), which keeps the comments and formatting around the entries.
 */

import { AgentSkillData, Flow, FlowNode, NodeMetadata, agentSkillLabel, canRemoveAgentSkill } from "@wso2/ballerina-core";

/** The agent's skill entries, as the language server reads them; undefined when its ai module has no skills. */
export const agentSkillsOf = (node?: FlowNode): AgentSkillData[] | undefined =>
    (node?.metadata?.data as NodeMetadata | undefined)?.agentInfo?.skills;

/** Whether the designer may remove the entry; the rule the canvas applies too (ballerina-core). */
export const isSkillEntryRemovable = canRemoveAgentSkill;

/** A skill's short name, as the canvas row shows it (ballerina-core). */
export const skillLabel = agentSkillLabel;

/**
 * A skill entry saved to an agent whose flow model hasn't caught up yet. The model is fetched again after every edit,
 * which can take seconds, so the canvas draws the change at once over the model it has.
 */
export type SkillEdit = { agentName: string; skill: AgentSkillData };

// Entries are told apart by the folder they name; one set in code, by its source.
const sameSkill = (a: AgentSkillData, b: AgentSkillData) =>
    a.kind === b.kind && (a.path !== undefined || b.path !== undefined ? a.path === b.path : a.source === b.source);

/** The skills drawn while edits save: removed ones hidden, added ones shown pending. The same array when none apply. */
export const withSkillEdits = (
    skills: AgentSkillData[], removing: AgentSkillData[], adding: AgentSkillData[]
): AgentSkillData[] => {
    const kept = removing.length > 0 ? skills.filter((skill) => !removing.some((removed) => sameSkill(removed, skill))) : skills;
    const missing = adding
        .filter((added) => !kept.some((skill) => sameSkill(added, skill)))
        .map((added) => ({ ...added, pending: true }));
    return kept.length === skills.length && missing.length === 0 ? skills : [...kept, ...missing];
};

/** The flow with each agent's skill edits drawn over it; the same flow when none apply, so the canvas isn't rebuilt. */
export const drawSkillEdits = (flow: Flow | undefined, removing: SkillEdit[], adding: SkillEdit[]): Flow | undefined => {
    if (!flow || (removing.length === 0 && adding.length === 0)) {
        return flow;
    }
    let changed = false;
    const draw = (node: FlowNode): FlowNode => {
        const data = node.metadata?.data as NodeMetadata | undefined;
        const skills = data?.agentInfo?.skills;
        let drawn = node;
        if (skills && node.codedata?.node === "AGENT") {
            const name = agentNameOf(node);
            const of = (edits: SkillEdit[]) => edits.filter((e) => e.agentName === name).map((e) => e.skill);
            const shown = withSkillEdits(skills, of(removing), of(adding));
            if (shown !== skills) {
                changed = true;
                drawn = {
                    ...node,
                    metadata: { ...node.metadata, data: { ...data, agentInfo: { ...data.agentInfo, skills: shown } } },
                } as FlowNode;
            }
        }
        return drawn.branches?.length
            ? { ...drawn, branches: drawn.branches.map((branch) => ({ ...branch, children: branch.children?.map(draw) })) }
            : drawn;
    };
    const nodes = flow.nodes?.map(draw);
    return changed ? { ...flow, nodes } : flow;
};

/** The name the agent's skill folders go under: resources/<package>/<agent>/skills. */
export const agentNameOf = (node: FlowNode): string => {
    const name = node.properties?.variable?.value;
    return typeof name === "string" && name.trim() ? name.trim() : "agent";
};
