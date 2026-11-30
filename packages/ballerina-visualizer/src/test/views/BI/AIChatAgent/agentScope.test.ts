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

import type { FlowNode } from "@wso2/ballerina-core";

jest.mock("@wso2/ballerina-rpc-client", () => ({}));
jest.mock("@wso2/ballerina-side-panel", () => ({ HandedOffContext: jest.requireActual("react").createContext(undefined) }));
jest.mock("../../../../views/BI/AIChatAgent/utils", () => ({}));
import { agentSummary } from "../../../../views/BI/AIChatAgent/agentScope";

const durableBox = {
    codedata: { node: "DURABLE_AGENT_RUN" },
    metadata: {
        label: "Configure Agent",
        data: {
            agentName: "mathTutor",
            agentBox: true,
            agent: { role: "You are a math tutor.", instructions: "Explain each step." },
            model: { name: "triageModel" },
            activities: [{ name: "fetchProblem", values: { description: "\"Loads the student's problem\"" } }],
            humanTasks: [{ name: "reviewAnswer" }],
            tools: [],
            events: [],
            peers: [],
        },
    },
} as unknown as FlowNode;

const aiAgentCall = {
    codedata: { node: "AGENT_CALL" },
    properties: { connection: { value: "supportAgent" } },
    metadata: {
        label: "AI Agent",
        data: {
            agentInfo: {
                systemPrompt: { role: "Support agent", instructions: "Answer order questions." },
                modelProvider: { presentation: { name: "gpt4o" } },
                tools: [{ name: "lookupOrder", description: "Finds an order" }],
            },
        },
    },
} as unknown as FlowNode;

describe("The agent summary the form Copilot reads", () => {
    it("reads a durable agent from its agent box", () => {
        expect(agentSummary(durableBox, "ACTIVITY")).toBe([
            "Name: Durable Agent mathTutor",
            "Role: You are a math tutor.",
            "Instructions: Explain each step.",
            "Model provider: triageModel",
            "Activities:\n- fetchProblem: Loads the student's problem",
            "Human tasks:\n- reviewAnswer",
        ].join("\n"));
    });

    it("leaves the Role and Instructions out of the agent's own form", () => {
        const summary = agentSummary(durableBox, "AGENT");
        expect(summary).not.toContain("Role:");
        expect(summary).toContain("Model provider: triageModel");
    });

    it("reads an AI agent from its agent info", () => {
        expect(agentSummary(aiAgentCall, "TOOL")).toBe([
            "Name: AI Agent supportAgent",
            "Role: Support agent",
            "Instructions: Answer order questions.",
            "Model provider: gpt4o",
            "Tools:\n- lookupOrder: Finds an order",
        ].join("\n"));
    });
});
