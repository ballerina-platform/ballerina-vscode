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

// Rules over the story corpus for keyboard and screen reader users of the flow canvas:
//   - every control has an accessible name (#603: icon-only buttons were announced as "button" or not at all)
//   - every node menu opened from its ⋮ button closes on Escape (#408: a keyboard user could not leave the menu)

import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { Diagram } from "../components/Diagram";
import { Flow } from "../utils/types";

import model1 from "../stories/1-start.json";
import model2 from "../stories/2-error-handle.json";
import model3 from "../stories/3-suggestions.json";
import model4 from "../stories/4-with-diagnostics.json";
import model5 from "../stories/5-complex-1.json";
import model6 from "../stories/6-ai-agent.json";
import model7 from "../stories/7-all-nodes.json";

const props = {
    onAddNode: jest.fn(),
    onAddNodePrompt: jest.fn(),
    onDeleteNode: jest.fn(),
    onAddComment: jest.fn(),
    onNodeSelect: jest.fn(),
    addBreakpoint: jest.fn(),
    removeBreakpoint: jest.fn(),
    goToSource: jest.fn(),
    openView: jest.fn(),
    project: { org: "test", path: "/tmp" },
};

const MODELS: [string, Flow][] = [
    ["start", model1 as unknown as Flow],
    ["error-handle", model2 as unknown as Flow],
    ["suggestions", model3 as unknown as Flow],
    ["with-diagnostics", model4 as unknown as Flow],
    ["complex", model5 as unknown as Flow],
    ["ai-agent", model6 as unknown as Flow],
    ["all-nodes", model7 as unknown as Flow],
];

async function renderDiagram(model: Flow) {
    const dom = render(<Diagram model={model} {...props} />);
    await waitFor(() => expect(dom.container.querySelector('[data-testid="bi-diagram-canvas"]')).toBeTruthy(), {
        timeout: 10000,
    });
    return dom;
}

// A control is any element React gave a click handler: the canvas draws many of them as plain divs and svgs
function clickHandler(el: Element): unknown {
    const key = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
    return key ? (el as any)[key].onClick : undefined;
}

function accessibleName(el: Element): string {
    return (
        el.getAttribute("aria-label") ||
        el.getAttribute("title") ||
        el.querySelector(":scope > title")?.textContent ||
        el.textContent ||
        ""
    ).trim();
}

function describeControl(el: Element): string {
    return `<${el.tagName.toLowerCase()} data-testid=${el.getAttribute("data-testid")}> ${el.outerHTML.slice(0, 120)}`;
}

describe("flow canvas accessibility", () => {
    describe.each(MODELS)("%s", (_name, model) => {
        it("gives every control an accessible name", async () => {
            const { container } = await renderDiagram(model);
            const controls = Array.from(container.querySelectorAll("*")).filter(
                (el) => clickHandler(el) && !el.closest('[aria-hidden="true"]')
            );
            expect(controls.length).toBeGreaterThan(0);
            expect(controls.filter((el) => !accessibleName(el)).map(describeControl)).toEqual([]);
        }, 20000);

        it("closes every node menu on Escape", async () => {
            const { container } = await renderDiagram(model);
            const menuButtons = Array.from(container.querySelectorAll('[aria-label$=" actions"]'));
            for (const button of menuButtons) {
                // Menus are portalled to the body, so an open menu is one more child of it
                const closed = document.body.childElementCount;
                act(() => {
                    fireEvent.click(button);
                });
                expect(document.body.childElementCount).toBe(closed + 1);
                act(() => {
                    fireEvent.keyDown(document, { key: "Escape" });
                });
                expect(document.body.childElementCount).toBe(closed);
            }
        }, 20000);
    });

    it("finds node menus in the corpus", async () => {
        const { container } = await renderDiagram(model7 as unknown as Flow);
        expect(container.querySelectorAll('[aria-label="Node actions"]').length).toBeGreaterThan(0);
    }, 20000);
});
