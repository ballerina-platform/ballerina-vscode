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

// L1: the skill edits the designer asks of the LS. The list edit itself is the LS's (AgentSkillsEditorTest); here the
// designer must send only folders, refuse what is the user's code, run in the tool-list queue as one undo step, and
// return where the agent is after the edit.

import type { AgentSkillData, EditAgentSkillsRequest, EditAgentSkillsResponse, FlowNode } from "@wso2/ballerina-core";

const mockQueue = jest.fn();
const mockUndoGroup = jest.fn();
// Only the skill rules from ballerina-core: its barrel loads the LS client, which jest can't parse.
jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/agent-skill-utils"));
jest.mock("@wso2/ballerina-rpc-client", () => ({}));
jest.mock("../../../../views/BI/AIChatAgent/utils", () => ({
    __esModule: true,
    serializeAgentToolsEdit: (run: () => Promise<unknown>) => { mockQueue(); return run(); },
    withUndoGroup: (_rpc: unknown, run: () => Promise<unknown>, description: string) => { mockUndoGroup(description); return run(); },
}));

import { addSkillsToAgent, removeSkillFromAgent, skillFolderPath } from "../../../../views/BI/AIChatAgent/agentSkillsActions";

const LEAVE = '{resourcePath: "hr/hrAgent/skills/leave"}';
const LEAVE_SKILL: AgentSkillData = { kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/leave", source: LEAVE };
const AFTER = { fileName: "agents.bal", startLine: { line: 1, offset: 0 }, endLine: { line: 5, offset: 2 } };

const agent = (): FlowNode => ({
    id: "a",
    codedata: { node: "AGENT", lineRange: { fileName: "agents.bal", startLine: { line: 1, offset: 0 }, endLine: { line: 3, offset: 1 } } },
    properties: { variable: { value: "hrAgent" }, tools: { value: [] } },
} as unknown as FlowNode);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const fakeRpc = (
    edit: (request: EditAgentSkillsRequest) => Promise<EditAgentSkillsResponse> = async () => ({ agentRange: AFTER }),
    notify: jest.Mock = jest.fn(async (): Promise<void> => undefined)
) => {
    const editAgentSkills = jest.fn(edit);
    return {
        editAgentSkills,
        notify,
        rpc: {
            getVisualizerRpcClient: () => ({ joinProjectPath: async ({ segments }: { segments: string[] }) => ({ filePath: `/pkg/${segments[0]}` }) }),
            getAIAgentRpcClient: () => ({ editAgentSkills, deleteRemovedSkillFolder: notify }),
        } as never,
    };
};

beforeEach(() => {
    mockQueue.mockReset();
    mockUndoGroup.mockReset();
});

describe("removing a skill from an agent", () => {
    const refused: [string, AgentSkillData][] = [
        ["a spread", { kind: "EXPRESSION", name: "...more", source: "...more", readOnly: true }],
        ["a call", { kind: "EXPRESSION", source: "check loadSkills()" }],
        ["a read-only literal", { kind: "LOCAL_SKILL_SOURCE", path: "./x", source: '{path: "./x"}', readOnly: true }],
        ["an entry with no source", { kind: "LOCAL_SKILL_SOURCE", path: "./x" }],
    ];

    it.each(refused)("refuses %s and asks for no edit", async (_name, skill) => {
        const { rpc, editAgentSkills } = fakeRpc();
        await expect(removeSkillFromAgent(agent(), skill, rpc)).rejects.toThrow(/edit the agent's skills in code/);
        expect(editAgentSkills).not.toHaveBeenCalled();
    });

    it("asks the LS to remove the entry, in the queue, as one undo step, and returns where the agent is after", async () => {
        const { rpc, editAgentSkills } = fakeRpc();
        const position = await removeSkillFromAgent(agent(), LEAVE_SKILL, rpc);
        expect(editAgentSkills).toHaveBeenCalledWith({
            filePath: "/pkg/agents.bal", agentName: "hrAgent", line: 1, remove: LEAVE_SKILL, description: "Remove skill",
        });
        expect(mockQueue).toHaveBeenCalledTimes(1);
        expect(mockUndoGroup).toHaveBeenCalledWith("Remove skill");
        expect(position).toEqual({ startLine: 1, startColumn: 0, endLine: 5, endColumn: 2 });
    });

    it("fails with the LS's reason, such as skills set in code", async () => {
        const { rpc } = fakeRpc(async () => ({ error: "This agent's skills are set in code (skills = mySkills)" }));
        await expect(removeSkillFromAgent(agent(), LEAVE_SKILL, rpc)).rejects.toThrow(/skills = mySkills/);
    });
});

describe("after a skill is removed", () => {
    it("asks the extension about the removed entry's folder, once it is written", async () => {
        const { rpc, notify, editAgentSkills } = fakeRpc();
        await removeSkillFromAgent(agent(), LEAVE_SKILL, rpc);
        await settle();
        expect(editAgentSkills).toHaveBeenCalledTimes(1);
        expect(editAgentSkills.mock.invocationCallOrder[0]).toBeLessThan(notify.mock.invocationCallOrder[0]);
        expect(notify).toHaveBeenCalledWith({ filePath: "/pkg/agents.bal", agentName: "hrAgent", skill: LEAVE_SKILL });
    });

    it("names an agent defined in a class by the name it is given, and edits it by its variable", async () => {
        const { rpc, notify, editAgentSkills } = fakeRpc();
        await removeSkillFromAgent(agent(), LEAVE_SKILL, rpc, "HrAgent");
        await settle();
        expect(editAgentSkills).toHaveBeenCalledWith(expect.objectContaining({ agentName: "hrAgent" }));
        expect(notify).toHaveBeenCalledWith(expect.objectContaining({ agentName: "HrAgent" }));
    });

    it("does not ask when nothing was removed", async () => {
        const { rpc, notify } = fakeRpc(async () => ({ error: "set in code" }));
        await expect(removeSkillFromAgent(agent(), LEAVE_SKILL, rpc)).rejects.toThrow();
        await settle();
        expect(notify).not.toHaveBeenCalled();
    });

    it("still removes the entry when the check fails", async () => {
        const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const { rpc, editAgentSkills } = fakeRpc(undefined, jest.fn(async (): Promise<void> => { throw new Error("extension gone"); }));
        await expect(removeSkillFromAgent(agent(), LEAVE_SKILL, rpc)).resolves.not.toThrow();
        await settle();
        expect(editAgentSkills).toHaveBeenCalledTimes(1);
        expect(error).toHaveBeenCalled();
        error.mockRestore();
    });
});

describe("adding skills to an agent", () => {
    it("sends only each folder's kind and path, in one undo step", async () => {
        const { rpc, editAgentSkills } = fakeRpc();
        const local: AgentSkillData = { kind: "LOCAL_SKILL_SOURCE", path: "./inbox/tone", source: '{path: "./inbox/tone"}' };
        await addSkillsToAgent(agent(), [LEAVE_SKILL, local], rpc);
        expect(editAgentSkills).toHaveBeenCalledWith(expect.objectContaining({
            add: [{ kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/leave" }, { kind: "LOCAL_SKILL_SOURCE", path: "./inbox/tone" }],
            description: "Add 2 skills",
        }));
        expect(mockUndoGroup).toHaveBeenCalledWith("Add 2 skills");
    });

    it.each([
        { kind: "INLINE_SKILL", name: "tone" },
        { kind: "EXPRESSION", source: "check loadSkills()" },
        { kind: "PACKAGED_SKILL_SOURCE" },
    ] as AgentSkillData[])("refuses %j, which is no folder, and asks for no edit", async (skill) => {
        const { rpc, editAgentSkills } = fakeRpc();
        await expect(addSkillsToAgent(agent(), [skill], rpc)).rejects.toThrow(/Only a skill folder/);
        expect(editAgentSkills).not.toHaveBeenCalled();
    });

    it("keeps the agent's last known position when the LS gives none", async () => {
        const { rpc } = fakeRpc(async () => ({}));
        expect(await addSkillsToAgent(agent(), [LEAVE_SKILL], rpc))
            .toEqual({ startLine: 1, startColumn: 0, endLine: 3, endColumn: 1 });
    });
});

// Review: a missing folder given by an absolute path was reported under the package, at a path that doesn't exist.
describe("the folder a skill entry names", () => {
    it.each([
        [{ kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/leave" }, "/pkg/resources/hr/hrAgent/skills/leave"],
        [{ kind: "LOCAL_SKILL_SOURCE", path: "./inbox/tone" }, "/pkg/inbox/tone"],
        [{ kind: "LOCAL_SKILL_SOURCE", path: "inbox/tone" }, "/pkg/inbox/tone"],
        [{ kind: "LOCAL_SKILL_SOURCE", path: "/opt/skills/tone" }, "/opt/skills/tone"],
        [{ kind: "LOCAL_SKILL_SOURCE", path: "C:\\skills\\tone" }, "C:\\skills\\tone"],
        [{ kind: "LOCAL_SKILL_SOURCE", path: "D:/skills/tone" }, "D:/skills/tone"],
        [{ kind: "EXPRESSION", name: "loadSkills()", path: "./shared" }, "/pkg/shared"],
        [{ kind: "INLINE_SKILL", name: "tone" }, undefined],
        [{ kind: "LOCAL_SKILL_SOURCE", name: "sharedSkill" }, undefined],
    ] as [AgentSkillData, string | undefined][])("%j is %s", (skill, expected) => {
        expect(skillFolderPath(skill, "/pkg")).toBe(expected);
    });
});
