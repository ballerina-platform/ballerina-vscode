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

// L2: the Definition page's Skills section, rendered from props. A skill folder's row opens its SKILL.md, an inline
// skill or an expression has nothing to open. Add Skill and Remove work like the Tools section's, except on what the
// agent's code sets in a way the designer can't change.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import type { AgentSkillData } from "@wso2/ballerina-core";

// Only the skill rules from ballerina-core: its barrel loads the LS client, which jest can't parse.
jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/agent-skill-utils"));
jest.mock("@wso2/ui-toolkit", () => {
    const R = jest.requireActual("react");
    return {
        __esModule: true,
        ThemeColors: new Proxy({}, { get: () => "#000" }),
        Codicon: ({ name }: any) => R.createElement("i", { "data-codicon": name }),
    };
});

jest.mock("@vscode/webview-ui-toolkit/react", () => {
    const R = jest.requireActual("react");
    return {
        __esModule: true,
        VSCodeButton: ({ children, appearance: _appearance, ...rest }: any) => R.createElement("button", rest, children),
    };
});

import { declaredValue } from "../../../cssRules";
import { AgentSkillsSection, SKILL_KIND_LABELS } from "../../../../views/BI/AgentDefinitionEditor/AgentSkillsSection";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as any).React = React;

const LONG = "a-very-long-skill-name-that-would-push-the-badge-out-of-the-card-if-it-did-not-ellipsize";

const SKILLS: AgentSkillData[] = [
    { kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/leave", source: '{resourcePath: "hr/hrAgent/skills/leave"}' },
    { kind: "LOCAL_SKILL_SOURCE", path: `./skills/${LONG}`, source: `{path: "./skills/${LONG}"}` },
    { kind: "INLINE_SKILL", name: "tone", source: '{name: "tone"}' },
    { kind: "EXPRESSION", name: "...more", source: "...more", readOnly: true },
    { kind: "EXPRESSION", name: "loadSkills()", path: "./shared", source: "check loadSkills()", readOnly: true },
];

const LABELS = ["leave", LONG, "tone", "...more", "loadSkills()"];

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

function renderSection(skills: AgentSkillData[] | undefined, options: { readOnly?: boolean; editable?: boolean } = {}) {
    const onOpenSkill = jest.fn();
    const onAddSkill = jest.fn();
    const onRemoveSkill = jest.fn();
    const editable = options.editable ?? true;
    act(() => root.render(
        <AgentSkillsSection
            skills={skills}
            readOnly={options.readOnly}
            onOpenSkill={onOpenSkill}
            onAddSkill={editable ? onAddSkill : undefined}
            onRemoveSkill={editable ? onRemoveSkill : undefined}
        />
    ));
    return Object.assign(onOpenSkill, { onAddSkill, onRemoveSkill });
}

const byTestId = (id: string) => container.querySelector(`[data-testid='${id}']`) as HTMLElement | null;
const removeButton = (label: string) => row(label).querySelector(`[aria-label='Remove skill ${label}']`) as HTMLElement | null;

// Matched by attribute value rather than a selector: jsdom's selector engine is slow on a long attribute value.
const row = (label: string) => Array.from(container.querySelectorAll("[data-testid]"))
    .find((element) => element.getAttribute("data-testid") === `agent-definition-skill-${label}`) as HTMLElement;

describe("the Definition page's Skills section", () => {
    it("is not drawn when the agent's ai module has no skills", () => {
        renderSection(undefined);
        expect(container.innerHTML).toBe("");
    });

    // A dimmed row read as "not added", so users added the skill again: a pending row is drawn in full, as added.
    it("draws a skill being added in full, marked Adding, and offers neither open nor Remove", () => {
        const onOpenSkill = renderSection([{ kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/new", pending: true }]);
        const pending = row("new");
        expect(pending.getAttribute("data-pending")).toBe("true");
        expect(pending.style.opacity).toBe("");
        expect(pending.textContent).toContain("Adding…");
        expect(removeButton("new")).toBeNull();
        act(() => pending.click());
        expect(onOpenSkill).not.toHaveBeenCalled();
    });

    it("is drawn for an agent with no skills yet, so one can be added", () => {
        const { onAddSkill } = renderSection([]);
        expect(byTestId("agent-definition-no-skills")?.textContent).toBe("No skills yet");
        act(() => byTestId("agent-definition-add-skill")!.click());
        expect(onAddSkill).toHaveBeenCalledTimes(1);
    });

    it.each([
        ["its skills are set in code", { readOnly: true }],
        ["the page can't change the agent", { editable: false }],
    ])("offers no Add Skill or Remove when %s", (_case, options) => {
        renderSection(SKILLS, options);
        expect(byTestId("agent-definition-add-skill")).toBeNull();
        LABELS.forEach((label) => expect(removeButton(label)).toBeNull());
    });

    it("says skills set in code are changed there", () => {
        renderSection(SKILLS, { readOnly: true });
        expect(byTestId("agent-definition-skills")?.textContent).toContain("set in the agent's code");
    });

    it.each([["leave", 0], [LONG, 1], ["tone", 2]])("removes the %s entry, without opening it", (label, index) => {
        const handlers = renderSection(SKILLS);
        act(() => removeButton(label)!.click());
        expect(handlers.onRemoveSkill).toHaveBeenCalledWith(SKILLS[index]);
        expect(handlers).not.toHaveBeenCalled();
    });

    it.each(["Enter", " "])("removes from the keyboard (%j), without opening the row", (key) => {
        const handlers = renderSection(SKILLS);
        act(() => { removeButton("leave")!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
        expect(handlers.onRemoveSkill).toHaveBeenCalledWith(SKILLS[0]);
        expect(handlers).not.toHaveBeenCalled();
    });

    it("never offers to remove an expression or an entry set in code", () => {
        const locked: AgentSkillData = { ...SKILLS[0], path: "hr/hrAgent/skills/locked", readOnly: true };
        renderSection([...SKILLS, locked]);
        ["...more", "loadSkills()", "locked"].forEach((label) => expect(removeButton(label)).toBeNull());
    });

    it("draws one row per skill, in order, with its label", () => {
        renderSection(SKILLS);
        const rows = Array.from(container.querySelectorAll('[data-testid^="agent-definition-skill-"]'));
        expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(LABELS.map((label) => `agent-definition-skill-${label}`));
    });

    it("badges every kind, expressions included", () => {
        expect(Object.keys(SKILL_KIND_LABELS).sort())
            .toEqual(["EXPRESSION", "INLINE_SKILL", "LOCAL_SKILL_SOURCE", "PACKAGED_SKILL_SOURCE"]);
        renderSection(SKILLS);
        SKILLS.forEach((skill, index) => expect(row(LABELS[index]).textContent).toContain(SKILL_KIND_LABELS[skill.kind]));
        expect(row("...more").textContent).toContain("In code");
    });

    it("ellipsizes a long name and keeps the whole path in its title", () => {
        renderSection(SKILLS);
        const label = Array.from(row(LONG).querySelectorAll("span")).find((span) => span.textContent === LONG)!;
        expect(label.getAttribute("title")).toBe(`./skills/${LONG}`);
        expect(declaredValue(label, "text-overflow")).toBe("ellipsis");
        expect(declaredValue(label, "white-space")).toBe("nowrap");
        expect(declaredValue(label, "overflow")).toBe("hidden");
        expect(declaredValue(label, "min-width")).toBe("0");
    });

    it("titles an expression with its source", () => {
        renderSection(SKILLS);
        const label = Array.from(row("...more").querySelectorAll("span")).find((span) => span.textContent === "...more")!;
        expect(label.getAttribute("title")).toBe("...more");
    });

    it.each([["leave", 0], [LONG, 1]])("opens the skill folder %s when its row is clicked", (label, index) => {
        const onOpenSkill = renderSection(SKILLS);
        act(() => row(label).click());
        expect(onOpenSkill).toHaveBeenCalledTimes(1);
        expect(onOpenSkill).toHaveBeenCalledWith(SKILLS[index]);
    });

    it.each(["Enter", " "])("opens a skill folder from the keyboard (%j)", (key) => {
        const onOpenSkill = renderSection(SKILLS);
        const target = row("leave");
        expect(target.getAttribute("role")).toBe("button");
        expect(target.tabIndex).toBe(0);
        act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
        expect(onOpenSkill).toHaveBeenCalledWith(SKILLS[0]);
    });

    // The canvas's rule too: an expression opens only when its folder is known, so loadSkills() (./shared) does.
    it("opens an expression's folder when its path is known", () => {
        const onOpenSkill = renderSection(SKILLS);
        act(() => row("loadSkills()").click());
        expect(onOpenSkill).toHaveBeenCalledWith(SKILLS[4]);
    });

    // Review: problems the extension found with a skill's files were never shown.
    it("shows a skill's problem under its name", () => {
        renderSection([
            { ...SKILLS[0], problem: { severity: "error", message: "resources/hr/hrAgent/skills/leave does not exist" } },
            { ...SKILLS[2], problem: { severity: "warning", message: "The name doesn't match the folder" } },
            SKILLS[1],
        ]);
        const problem = (label: string) => container.querySelector(`[data-testid="agent-definition-skill-problem-${label}"]`);
        expect(problem("leave")?.textContent).toBe("Can't load: resources/hr/hrAgent/skills/leave does not exist");
        expect(problem("tone")?.textContent).toBe("The name doesn't match the folder");
        expect(problem(LONG)).toBeNull();
    });

    // Review: an entry held in a variable has no folder the designer knows, so it opens nothing.
    it("does not make a row clickable for an entry held in a variable", () => {
        const onOpenSkill = renderSection([{ kind: "LOCAL_SKILL_SOURCE", name: "sharedSkill", source: "sharedSkill" }]);
        const target = row("sharedSkill");
        act(() => target.click());
        expect(onOpenSkill).not.toHaveBeenCalled();
        expect(target.getAttribute("role")).toBeNull();
    });

    it.each(["tone", "...more"])("does not make the %s row clickable", (label) => {
        const onOpenSkill = renderSection(SKILLS);
        const target = row(label);
        act(() => target.click());
        expect(onOpenSkill).not.toHaveBeenCalled();
        expect(target.getAttribute("role")).toBeNull();
        expect(target.hasAttribute("tabindex")).toBe(false);
        expect(declaredValue(target, "cursor")).toBe("default");
    });
});
