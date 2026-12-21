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
import { fireEvent, render, RenderResult, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { AgentNodeInfo, AgentSkillData } from "@wso2/ballerina-core";
import { Diagram } from "../components/Diagram";
import { Flow } from "../utils/types";

const PACKAGED: AgentSkillData = {
    kind: "PACKAGED_SKILL_SOURCE", path: "hr/agent/skills/leave-policy", source: "{resourcePath: \"hr/agent/skills/leave-policy\"}",
};
const LOCAL: AgentSkillData = { kind: "LOCAL_SKILL_SOURCE", path: "./skills/tone", source: "{path: \"./skills/tone\"}" };
const INLINE: AgentSkillData = { kind: "INLINE_SKILL", name: "greeting", source: "{name: \"greeting\"}" };
const SPREAD: AgentSkillData = { kind: "EXPRESSION", name: "...more", source: "...more", readOnly: true };
const CALL_WITH_PATH: AgentSkillData = {
    kind: "EXPRESSION", name: "loadSkills()", path: "./shared", source: "check loadSkills()", readOnly: true,
};
const LOCKED_LITERAL: AgentSkillData = { ...LOCAL, path: "./skills/locked", source: "{path: \"./skills/locked\"}", readOnly: true };
const PENDING: AgentSkillData = { kind: "LOCAL_SKILL_SOURCE", path: "./skills/new", pending: true };

const agentFlow = (agentInfo: AgentNodeInfo, node = "AGENT"): Flow => ({
    fileName: "agents.bal",
    nodes: [{
        id: "agent-1",
        codedata: {
            node,
            object: node === "TYPED_AGENT" ? "HrAgent" : undefined,
            lineRange: { fileName: "agents.bal", startLine: { line: 4, offset: 0 }, endLine: { line: 8, offset: 1 } },
        },
        returning: true,
        properties: { variable: { value: "hrAgent" } },
        metadata: { label: "AI Agent", data: { agentInfo } },
    }],
    connections: [],
} as unknown as Flow);

const props = {
    onAddNode: jest.fn(), onDeleteNode: jest.fn(), onNodeSelect: jest.fn(),
    onAddComment: jest.fn(), goToSource: jest.fn(), openView: jest.fn(),
};

const skillActions = () => ({ onAddTool: jest.fn(), onAddSkill: jest.fn(), onOpenSkill: jest.fn(), onRemoveSkill: jest.fn() });

async function renderAgent(agentInfo: AgentNodeInfo, node = "AGENT", actions = skillActions()): Promise<RenderResult> {
    const dom = render(<Diagram model={agentFlow(agentInfo, node)} {...props} agentNode={actions} />);
    const nodeTestId = node === "TYPED_AGENT" ? "typed-agent-node" : "agent-node";
    await waitFor(() => expect(dom.container.querySelector(`[data-testid='${nodeTestId}']`)).toBeTruthy(), { timeout: 10000 });
    return dom;
}

const row = (dom: RenderResult, label: string) => dom.container.querySelector(`[data-testid='agent-skill-${label}']`);
const menuButton = (dom: RenderResult, label: string) =>
    dom.container.querySelector(`[aria-label='Actions for skill ${label}']`) as HTMLElement | null;

async function menuLabels(dom: RenderResult, label: string): Promise<string[]> {
    const button = menuButton(dom, label);
    expect(button).not.toBeNull();
    fireEvent.click(button!);
    await waitFor(() => expect(dom.baseElement.textContent).toMatch(/View|Remove/));
    return ["View", "Remove"].filter((item) => dom.queryAllByText(item).length > 0);
}

describe("the agent node's skill rows", () => {
    afterEach(() => jest.clearAllMocks());

    it("draws one row per skill, labelled by its folder, name or expression", async () => {
        const dom = await renderAgent({ skills: [PACKAGED, INLINE, SPREAD] });
        expect(row(dom, "leave-policy")).not.toBeNull();
        expect(row(dom, "greeting")).not.toBeNull();
        expect(row(dom, "...more")).not.toBeNull();
        dom.unmount();
    });

    it("offers View and Remove on a skill folder", async () => {
        const dom = await renderAgent({ skills: [PACKAGED] });
        expect(await menuLabels(dom, "leave-policy")).toEqual(["View", "Remove"]);
        dom.unmount();
    });

    it("offers no View on an inline skill, which has no SKILL.md", async () => {
        const dom = await renderAgent({ skills: [INLINE] });
        expect(await menuLabels(dom, "greeting")).toEqual(["Remove"]);
        dom.unmount();
    });

    it("offers no Remove on a read-only literal, only View", async () => {
        const dom = await renderAgent({ skills: [LOCKED_LITERAL] });
        expect(await menuLabels(dom, "locked")).toEqual(["View"]);
        dom.unmount();
    });

    it("offers View only on an expression with a known path", async () => {
        const dom = await renderAgent({ skills: [CALL_WITH_PATH] });
        expect(await menuLabels(dom, "loadSkills()")).toEqual(["View"]);
        dom.unmount();
    });

    // Review: an entry held in a variable has no folder the designer knows, so View did nothing.
    it("offers no View on an entry held in a variable, only Remove", async () => {
        const dom = await renderAgent({ skills: [{ kind: "LOCAL_SKILL_SOURCE", name: "sharedSkill", source: "sharedSkill" }] });
        expect(await menuLabels(dom, "sharedSkill")).toEqual(["Remove"]);
        dom.unmount();
    });

    it("offers no menu on a read-only entry held in a variable", async () => {
        const dom = await renderAgent({ skills: [{ kind: "PACKAGED_SKILL_SOURCE", name: "faqSkills", source: "faqSkills", readOnly: true }] });
        expect(row(dom, "faqSkills")).not.toBeNull();
        expect(menuButton(dom, "faqSkills")).toBeNull();
        dom.unmount();
    });

    it("offers no menu at all on an expression with no path, and says it is set in code", async () => {
        const dom = await renderAgent({ skills: [SPREAD] });
        expect(menuButton(dom, "...more")).toBeNull();
        expect(row(dom, "...more")?.querySelector("title")?.textContent).toBe("Set in code: ...more");
        dom.unmount();
    });

    // Review: problems the extension found with a skill's files were never shown.
    it.each([
        ["error", "Can't load: resources/hr/x does not exist"],
        ["warning", "Warning: Another package may replace it"],
    ] as const)("marks a skill with a%s problem and says what it is", async (severity, title) => {
        const message = title.slice(title.indexOf(": ") + 2);
        const dom = await renderAgent({ skills: [{ ...PACKAGED, problem: { severity, message } }] });
        expect(row(dom, "leave-policy")?.querySelector("title")?.textContent).toContain(title);
        expect(row(dom, "leave-policy")?.querySelector(".skill-icon")?.getAttribute("data-problem")).toBe(severity);
        dom.unmount();
    });

    it("marks no problem on a skill that loads", async () => {
        const dom = await renderAgent({ skills: [PACKAGED] });
        expect(row(dom, "leave-policy")?.querySelector(".skill-icon")?.hasAttribute("data-problem")).toBe(false);
        dom.unmount();
    });

    it("titles a read-only entry with its source", async () => {
        const dom = await renderAgent({ skills: [CALL_WITH_PATH, LOCKED_LITERAL] });
        expect(row(dom, "loadSkills()")?.querySelector("title")?.textContent).toBe("Set in code: check loadSkills()");
        expect(row(dom, "locked")?.querySelector("title")?.textContent).toBe(`Set in code: ${LOCKED_LITERAL.source}`);
        dom.unmount();
    });

    it("calls onRemoveSkill with the chosen entry", async () => {
        const actions = skillActions();
        const dom = await renderAgent({ skills: [PACKAGED] }, "AGENT", actions);
        await menuLabels(dom, "leave-policy");
        fireEvent.click(dom.getByText("Remove"));
        expect(actions.onRemoveSkill).toHaveBeenCalledWith(PACKAGED, expect.objectContaining({ id: "agent-1" }));
        dom.unmount();
    });

    // A dimmed row read as "not added", so users added the skill again: a pending row is drawn in full, as added.
    it("draws a pending row in full, with a spinner, an Adding label and no menu", async () => {
        const dom = await renderAgent({ skills: [PENDING] });
        expect(menuButton(dom, "new")).toBeNull();
        expect(row(dom, "new")).not.toHaveAttribute("opacity");
        expect(row(dom, "new")).toHaveAttribute("data-pending", "true");
        expect(row(dom, "new")?.querySelector("title")?.textContent).toBe("Adding the skill to the agent...");
        expect(dom.getByTestId("agent-skill-adding-new")).toHaveTextContent("Adding…");
        dom.unmount();
    });

    it("offers no menu on a typed agent's skills, which are packaged with the agent", async () => {
        const dom = await renderAgent({ skills: [PACKAGED, INLINE] }, "TYPED_AGENT");
        expect(row(dom, "leave-policy")).not.toBeNull();
        expect(menuButton(dom, "leave-policy")).toBeNull();
        expect(menuButton(dom, "greeting")).toBeNull();
        expect(dom.container.querySelector("[data-testid='agent-add-skill']")).toBeNull();
        dom.unmount();
    });
});

describe("the agent node's Add Skill button", () => {
    const cases: [string, boolean, AgentNodeInfo][] = [
        ["an ai module with no skills field", false, {}],
        ["an empty skills list", true, { skills: [] }],
        ["a skills list literal", true, { skills: [PACKAGED, SPREAD] }],
        ["skills set from an expression", false, { skills: [SPREAD], skillsReadOnly: true }],
        ["an empty skills expression", false, { skills: [], skillsReadOnly: true }],
    ];

    it.each(cases)("for %s, shown: %s", async (_name, shown, agentInfo) => {
        const dom = await renderAgent(agentInfo);
        expect(dom.container.querySelector("[data-testid='agent-add-skill']") !== null).toBe(shown);
        dom.unmount();
    });

    it("calls onAddSkill when clicked", async () => {
        const actions = skillActions();
        const dom = await renderAgent({ skills: [] }, "AGENT", actions);
        fireEvent.click(dom.container.querySelector("[data-testid='agent-add-skill']")!);
        expect(actions.onAddSkill).toHaveBeenCalledTimes(1);
        dom.unmount();
    });
});

// What the user sees: Add Tool, then each skill, then Add Skill, one row apart and never on top of each other.
// Rendered rather than computed, so the button and the rows can't each use their own idea of where Add Tool is.
describe("the order of an agent's capability rows", () => {
    const translateY = (el: Element | null): number => {
        const match = el?.getAttribute("transform")?.match(/translate\(\s*[-\d.]+\s*,\s*([-\d.]+)\s*\)/);
        if (!match) {
            throw new Error(`no translate on ${el?.outerHTML.slice(0, 80)}`);
        }
        return Number(match[1]);
    };
    const tool = (name: string) => ({ name, type: "Function", path: "" });

    it.each([
        [0, [PACKAGED]],
        [0, [PACKAGED, LOCAL]],
        [1, [PACKAGED]],
        [2, [PACKAGED, LOCAL]],
    ])("with %i tools and %j puts Add Tool above the skills and Add Skill below them", async (toolCount, skills) => {
        const tools = Array.from({ length: toolCount as number }, (_v, i) => tool(`tool${i}`));
        const dom = await renderAgent({ tools, skills } as unknown as AgentNodeInfo);
        const addTool = translateY(dom.container.querySelector("[data-testid='agent-add-tool']"));
        const addSkill = translateY(dom.container.querySelector("[data-testid='agent-add-skill']"));
        // The buttons are drawn 24px into their row; the skill rows at their row's top.
        const rows = [addTool - 24, ...(skills as AgentSkillData[]).map((skill) =>
            translateY(row(dom, skill.path!.split("/").pop()!))), addSkill - 24];
        for (let i = 1; i < rows.length; i++) {
            expect(rows[i] - rows[i - 1]).toBeGreaterThanOrEqual(50);
        }
    });
});

