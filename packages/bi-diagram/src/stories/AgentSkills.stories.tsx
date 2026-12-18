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

import React from "react";
import { Story, Meta } from "@storybook/react/types-6-0";
import { AgentNodeInfo } from "@wso2/ballerina-core";
import { Diagram, DiagramProps } from "../components/Diagram";
import { Flow } from "../utils/types";

// The agent declaration canvas of the Agent Builder, with an agent's tools and Agent Skills (SKILL.md folders).

const lineRange = { fileName: "agents.bal", startLine: { line: 4, offset: 0 }, endLine: { line: 20, offset: 1 } };

const agentInfo = (skills: AgentNodeInfo["skills"]): AgentNodeInfo => ({
    systemPrompt: {
        role: "HR Assistant",
        instructions: "Answer employee questions about leave, benefits and onboarding. Use the skills for policy details.",
    },
    modelProvider: { propertyKey: "model", presentation: { name: "Default Model Provider (WSO2)" } },
    memory: undefined,
    tools: [
        { name: "getLeaveBalance", type: "Function" },
        { name: "applyLeave", type: "Function" },
        { name: "searchEmployees", type: "Function" },
    ],
    skills,
});

const agentFlow = (node: "AGENT" | "TYPED_AGENT", info: AgentNodeInfo): Flow => ({
    fileName: "agents.bal",
    nodes: [{
        id: `${node}-1`,
        codedata: node === "AGENT"
            ? { node, lineRange }
            : { node, lineRange, org: "amilasw", module: "hrassistant", symbol: "HrAssistantAgent" },
        returning: true,
        properties: { variable: { value: "hrAssistantAgent" } },
        metadata: { label: "AI Agent", data: { agentInfo: info } },
    }],
    connections: [],
} as unknown as Flow);

const SKILLS: AgentNodeInfo["skills"] = [
    { kind: "PACKAGED_SKILL_SOURCE", path: "hrassistant/hrAssistantAgent/skills/leave-policy" },
    { kind: "PACKAGED_SKILL_SOURCE", path: "hrassistant/hrAssistantAgent/skills/benefits-enrollment-and-eligibility-rules" },
    { kind: "LOCAL_SKILL_SOURCE", path: "/opt/shared/skills/onboarding" },
    { kind: "INLINE_SKILL", name: "tone" },
];

const noop = () => undefined;
const actions: DiagramProps["agentNode"] = {
    onModelSelect: noop,
    onAddTool: noop,
    onSelectTool: noop,
    goToTool: noop,
    onDeleteTool: noop,
    onSelectMemoryManager: noop,
    onAddSkill: noop,
    onOpenSkill: noop,
    onRemoveSkill: noop,
};

export default {
    title: "BI/Agent Skills",
    component: Diagram,
} as Meta;

const Template: Story<DiagramProps> = (args: JSX.IntrinsicAttributes & DiagramProps) => (
    <div style={{ width: "100vw", height: "100vh" }}>
        <Diagram {...args} />
    </div>
);

const handlers = {
    onAddNode: noop, onDeleteNode: noop, onNodeSelect: noop, onAddComment: noop, goToSource: noop, openView: noop,
} as unknown as Partial<DiagramProps>;

export const AgentWithSkills = Template.bind({});
AgentWithSkills.args = { ...handlers, model: agentFlow("AGENT", agentInfo(SKILLS)), agentNode: actions };

export const AgentWithNoSkillsYet = Template.bind({});
AgentWithNoSkillsYet.args = { ...handlers, model: agentFlow("AGENT", agentInfo([])), agentNode: actions };

// The agent's ai module has no `skills` field, so the language server sends no skills and Add Skill is not offered.
export const AgentOnOlderAiModule = Template.bind({});
AgentOnOlderAiModule.args = { ...handlers, model: agentFlow("AGENT", agentInfo(undefined)), agentNode: actions };

export const TypedAgentWithSkills = Template.bind({});
TypedAgentWithSkills.args = {
    ...handlers,
    model: agentFlow("TYPED_AGENT", { ...agentInfo(SKILLS.slice(0, 2)), memory: undefined }),
    agentNode: actions,
};
