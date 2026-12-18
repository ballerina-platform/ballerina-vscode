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

import { AgentSkillData, AgentSkillFolderEntry, FlowNode, LineRange, NodePosition } from "@wso2/ballerina-core";
import { BallerinaRpcClient } from "@wso2/ballerina-rpc-client";
import { agentNameOf, isSkillEntryRemovable } from "./agentSkillsEdit";
import { serializeAgentToolsEdit, withUndoGroup } from "./utils";

/** The agent's .bal file, which names its package for the skill RPCs. */
export const agentFilePath = async (agent: FlowNode, rpcClient: BallerinaRpcClient): Promise<string> => {
    const fileName = agent.codedata?.lineRange?.fileName;
    if (!fileName) {
        throw new Error("The agent's source file is not known");
    }
    return (await rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [fileName] })).filePath;
};

const positionOf = (range: LineRange | undefined): NodePosition | undefined => range ? {
    startLine: range.startLine.line, startColumn: range.startLine.offset,
    endLine: range.endLine.line, endColumn: range.endLine.offset,
} : undefined;

type SkillsChange = { add?: AgentSkillFolderEntry[]; remove?: AgentSkillData };

/**
 * Has the LS edit the agent's skills list, in the queue tool edits use, as one undo step. The LS finds the agent by its
 * variable, so an agent moved by an edit since the panel opened is still found; returns where the agent is after.
 */
const editAgentSkills = (
    agent: FlowNode, rpcClient: BallerinaRpcClient, change: SkillsChange, description: string
): Promise<NodePosition | undefined> =>
    serializeAgentToolsEdit(() => withUndoGroup(rpcClient, async () => {
        const filePath = await agentFilePath(agent, rpcClient);
        const response = await rpcClient.getAIAgentRpcClient().editAgentSkills({
            filePath, agentName: agentNameOf(agent), line: agent.codedata?.lineRange?.startLine?.line, ...change, description,
        });
        if (response.error) {
            throw new Error(response.error);
        }
        return positionOf(response.agentRange) ?? positionOf(agent.codedata?.lineRange);
    }, description));

/** The entry for a skill folder the extension made or found: only its kind and folder go to the LS. */
const folderEntry = (skill: AgentSkillData): AgentSkillFolderEntry => {
    if ((skill.kind !== "PACKAGED_SKILL_SOURCE" && skill.kind !== "LOCAL_SKILL_SOURCE") || !skill.path) {
        throw new Error("Only a skill folder can be added here");
    }
    return { kind: skill.kind, path: skill.path };
};

export const addSkillsToAgent = async (agent: FlowNode, skills: AgentSkillData[], rpcClient: BallerinaRpcClient) =>
    editAgentSkills(agent, rpcClient, { add: skills.map(folderEntry) },
        skills.length === 1 ? "Add skill" : `Add ${skills.length} skills`);

/**
 * Takes the entry out of the agent and keeps its files. When the folder is still in resources/, the extension then says
 * it is still packaged and offers to move it to the trash; that is best effort and never fails the removal.
 */
export const removeSkillFromAgent = async (
    agent: FlowNode, skill: AgentSkillData, rpcClient: BallerinaRpcClient, agentName = agentNameOf(agent)
) => {
    // A read-only entry or an expression (...more, check loadSkills()) is the user's code: never remove or rewrite it.
    if (!skill.source || !isSkillEntryRemovable(skill)) {
        throw new Error("This skill is set in code and can't be removed here; edit the agent's skills in code");
    }
    const position = await editAgentSkills(agent, rpcClient, { remove: skill }, "Remove skill");
    agentFilePath(agent, rpcClient)
        .then((filePath) => rpcClient.getAIAgentRpcClient().notifyAgentSkillRemoved({ filePath, agentName, skill }))
        .catch((error) => console.error("Failed to check the removed skill's folder", error));
    return position;
};

const isAbsolutePath = (value: string) => /^(?:[A-Za-z]:[\\/]|[\\/])/.test(value);

/**
 * The folder a skill entry names, on disk: under resources/ for a packaged one, as written when a local path is
 * absolute, else from the package. Undefined when the entry names no folder.
 */
export const skillFolderPath = (skill: AgentSkillData, packagePath: string | undefined): string | undefined => {
    if (!skill.path || !packagePath || (skill.kind !== "PACKAGED_SKILL_SOURCE" && skill.kind !== "LOCAL_SKILL_SOURCE"
        && skill.kind !== "EXPRESSION")) {
        return undefined;
    }
    if (skill.kind === "PACKAGED_SKILL_SOURCE") {
        return `${packagePath}/resources/${skill.path.replace(/^\/+/, "")}`;
    }
    return isAbsolutePath(skill.path) ? skill.path : `${packagePath}/${skill.path.replace(/^(\.\/)+/, "")}`;
};

/** Opens the skill's SKILL.md, or shows the folder in the Explorer when the entry loads a folder of skills. */
export const openAgentSkill = async (
    agent: FlowNode, skill: AgentSkillData, rpcClient: BallerinaRpcClient, agentName = agentNameOf(agent)
) => {
    const filePath = await agentFilePath(agent, rpcClient);
    const aiAgent = rpcClient.getAIAgentRpcClient();
    const resolved = await aiAgent.resolveAgentSkills({ filePath, agentName, skills: [skill] });
    const entry = resolved.skills[0];
    if (entry?.folders.length === 1) {
        await aiAgent.openAgentSkill({ path: entry.folders[0].skillMdPath });
        return;
    }
    const dir = entry?.folders[0] ? entry.folders[0].dir.replace(/[\\/][^\\/]+$/, "") : undefined;
    const target = dir ?? skillFolderPath(skill, resolved.package?.packagePath);
    if (target) {
        await aiAgent.openAgentSkill({ path: target, reveal: true });
    }
};
