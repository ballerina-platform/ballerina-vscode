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
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import type { A2aAgentCardInfo, A2aSkillInfo } from "@wso2/ballerina-core";

// The toolkit's icons render as a tag naming the glyph, so a test can tell a tick from a cross.
jest.mock("@wso2/ui-toolkit", () => ({
    Button: ({ children, onClick }: { children?: React.ReactNode; onClick?: () => void }) =>
        <button onClick={onClick}>{children}</button>,
    Codicon: ({ name }: { name: string }) => <i data-codicon={name} />,
    Icon: ({ name }: { name: string }) => <i data-icon={name} />,
    ThemeColors: new Proxy({}, { get: () => "#000" }),
}));
// The panel's frame comes from the MCP form; plain elements stand in for it.
jest.mock("../../../../../views/BI/AIChatAgent/Mcp/McpToolsSelection", () => {
    const Box = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
    return {
        ToolsContainer: Box, ToolsHeader: Box, ToolsTitle: Box, InfoMessage: Box, ErrorMessage: Box,
        LoadingMessage: Box, InlineSpinner: (): null => null,
    };
});

import { AgentCardView } from "../../../../../views/BI/AIChatAgent/A2a/AgentCardView";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function skill(n: number): A2aSkillInfo {
    return { id: `skill${n}`, name: `Skill ${n}`, description: `Does thing ${n}.`, examples: [] };
}

function card(overrides: Partial<A2aAgentCardInfo> = {}): A2aAgentCardInfo {
    return {
        name: "Currency Agent", description: "Converts money.", version: "1.0.0",
        endpointUrl: "http://localhost:9302", protocolBinding: "HTTP+JSON", protocolVersion: "1.0",
        protocolBindings: ["HTTP+JSON"], legacyCard: false,
        streaming: true, pushNotifications: false, extendedAgentCard: false,
        securitySchemes: [], requiredSchemes: [], anonymousAllowed: false,
        inputModes: ["text/plain", "application/json"], outputModes: ["text/plain"],
        skills: [skill(1)],
        ...overrides,
    };
}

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

function show(info: A2aAgentCardInfo) {
    act(() => {
        root.render(<AgentCardView card={info} loading={false} canFetch={true} onFetch={() => undefined} />);
    });
}

const skillNames = () => Array.from(container.querySelectorAll("div"))
    .filter((div) => /^Skill \d+$/.test(div.textContent ?? "") && div.children.length === 0)
    .map((div) => div.textContent);

const toggle = () => container.querySelector<HTMLButtonElement>("button[aria-expanded]");

describe("AgentCardView", () => {
    it("marks every capability with a tick or a cross, never a strikethrough", () => {
        show(card());
        const items = Array.from(container.querySelectorAll("li[aria-label]"));
        const marks = Object.fromEntries(items.map((item) => [
            item.getAttribute("aria-label"), item.querySelector("i")?.getAttribute("data-codicon"),
        ]));
        expect(marks).toEqual({
            "Streaming: available": "check",
            "Push notifications: not available": "close",
            "Extended card: not available": "close",
        });
        expect(container.innerHTML).not.toContain("line-through");
    });

    it("lists the input and output modes in rows of their own", () => {
        show(card());
        const text = container.textContent ?? "";
        expect(text).toContain("Input modes");
        expect(text).toContain("Output modes");
        const modes = Array.from(container.querySelectorAll("li:not([aria-label])")).map((li) => li.textContent);
        expect(modes).toEqual(["text/plain", "application/json", "text/plain"]);
    });

    it("leaves out a mode row the card has no modes for", () => {
        show(card({ inputModes: [], outputModes: ["text/plain"] }));
        expect(container.textContent).not.toContain("Input modes");
        expect(container.textContent).toContain("Output modes");
    });

    it("shows every skill, with no toggle, when there are two or fewer", () => {
        show(card({ skills: [skill(1), skill(2)] }));
        expect(skillNames()).toEqual(["Skill 1", "Skill 2"]);
        expect(toggle()).toBeNull();
    });

    it("shows the first two skills and collapses the rest until expanded", () => {
        show(card({ skills: [skill(1), skill(2), skill(3), skill(4), skill(5)] }));
        expect(container.textContent).toContain("Skills (5)");
        expect(skillNames()).toEqual(["Skill 1", "Skill 2"]);
        expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
        expect(toggle()?.textContent).toBe("Show 3 more");

        act(() => toggle()!.click());
        expect(skillNames()).toEqual(["Skill 1", "Skill 2", "Skill 3", "Skill 4", "Skill 5"]);
        expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
        expect(toggle()?.textContent).toBe("Show less");

        act(() => toggle()!.click());
        expect(skillNames()).toEqual(["Skill 1", "Skill 2"]);
    });
});
