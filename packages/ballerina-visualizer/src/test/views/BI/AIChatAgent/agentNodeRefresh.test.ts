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

// L1: a panel writes its whole copy of the agent back, so before it writes, the copy takes the agent's current tools
// and skills. A tool edit made in a panel opened before a skill was removed must not bring that skill back.

import type { FlowNode, Property } from "@wso2/ballerina-core";
import { copyLatestAgentLists } from "../../../../views/BI/AIChatAgent/agentNodeRefresh";

const LEAVE = '{resourcePath: "hr/hrAgent/skills/leave"}';
const TONE = '{path: "./skills/tone"}';

const agent = (tools: unknown, skills?: unknown, line = 1): FlowNode => ({
    id: "a",
    codedata: { node: "AGENT", lineRange: { fileName: "agents.bal", startLine: { line, offset: 0 }, endLine: { line: line + 3, offset: 1 } } },
    properties: {
        variable: { value: "hrAgent" },
        tools: { value: tools },
        ...(skills === undefined ? {} : { skills: { value: skills } }),
    },
} as unknown as FlowNode);

const skillsOf = (node: FlowNode): Property | undefined => (node.properties as Record<string, Property>).skills;

describe("bringing a panel's agent up to date", () => {
    it("takes the current skills, so a skill removed since the panel opened stays removed", () => {
        const stale = agent("[searchTool]", `[${LEAVE}, ${TONE}]`);
        const latest = agent("[]", `[${TONE}]`, 5);

        expect(copyLatestAgentLists(stale, latest)).toBe(true);
        expect(skillsOf(stale)!.value).toBe(`[${TONE}]`);
        expect(stale.properties.tools.value).toBe("[]");
        expect(stale.codedata.lineRange.startLine.line).toBe(5);
    });

    it("takes the current skills in the form's list shape too, as a copy", () => {
        const current = [{ value: TONE }];
        const stale = agent([], [{ value: LEAVE }, { value: TONE }]);
        copyLatestAgentLists(stale, agent([], current));
        expect(skillsOf(stale)!.value).toEqual(current);
        expect(skillsOf(stale)!.value).not.toBe(current);
    });

    it("takes an added skill and keeps spreads as the source has them", () => {
        const stale = agent([], "[]");
        copyLatestAgentLists(stale, agent([], `[${LEAVE}, ...more]`));
        expect(skillsOf(stale)!.value).toBe(`[${LEAVE}, ...more]`);
    });

    it("leaves an agent from an ai module without skills as it is", () => {
        const stale = agent([], undefined);
        expect(copyLatestAgentLists(stale, agent(["t"], undefined))).toBe(true);
        expect(skillsOf(stale)).toBeUndefined();
        expect(stale.properties.tools.value).toEqual(["t"]);
    });

    it.each([
        ["no current agent", undefined],
        ["a node that isn't an agent", { ...agent([], "[]"), codedata: { node: "NEW_CONNECTION" } } as unknown as FlowNode],
    ])("changes nothing with %s", (_name, latest) => {
        const stale = agent("[searchTool]", `[${LEAVE}]`);
        expect(copyLatestAgentLists(stale, latest)).toBe(false);
        expect(skillsOf(stale)!.value).toBe(`[${LEAVE}]`);
        expect(stale.properties.tools.value).toBe("[searchTool]");
    });
});
