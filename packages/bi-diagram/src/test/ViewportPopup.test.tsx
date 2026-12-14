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
import { act, render, screen } from "@testing-library/react";
import { placePopup, PopupAnchor, ViewportPopup } from "../components/ViewportPopup";

const VIEWPORT = { width: 1024, height: 720 };
const BUTTON = 24;

const anchorAt = (top: number, left = 100): PopupAnchor => ({ top, bottom: top + BUTTON, left });

describe("placePopup", () => {
    const popups = [
        { width: 180, height: 120 },
        { width: 180, height: 300 },
        { width: 300, height: 700 },
    ];
    const tops = Array.from({ length: (VIEWPORT.height - BUTTON) / 8 + 1 }, (_, i) => i * 8);
    const lefts = [0, 400, 900, VIEWPORT.width - BUTTON];

    it("keeps every popup that fits the window fully inside it", () => {
        for (const popup of popups) {
            for (const top of tops) {
                for (const left of lefts) {
                    const pos = placePopup(anchorAt(top, left), popup, VIEWPORT);
                    expect(pos.top).toBeGreaterThanOrEqual(0);
                    expect(pos.top + popup.height).toBeLessThanOrEqual(VIEWPORT.height);
                    expect(pos.left).toBeGreaterThanOrEqual(0);
                    expect(pos.left + popup.width).toBeLessThanOrEqual(VIEWPORT.width);
                }
            }
        }
    });

    it("does not cover its anchor when there is room above or below", () => {
        for (const popup of popups) {
            for (const top of tops) {
                const anchor = anchorAt(top);
                const roomBelow = VIEWPORT.height - anchor.bottom >= popup.height;
                const roomAbove = anchor.top >= popup.height;
                if (!roomBelow && !roomAbove) continue;
                const pos = placePopup(anchor, popup, VIEWPORT);
                const coversAnchor = pos.top < anchor.bottom && pos.top + popup.height > anchor.top;
                expect(coversAnchor).toBe(false);
            }
        }
    });

    it("opens below the anchor whenever there is room below", () => {
        const popup = popups[0];
        for (const top of tops) {
            const anchor = anchorAt(top);
            if (VIEWPORT.height - anchor.bottom < popup.height) continue;
            expect(placePopup(anchor, popup, VIEWPORT).top).toBe(anchor.bottom);
        }
    });
});

describe("ViewportPopup", () => {
    const POPUP = { width: 180, height: 200 };
    let restore: () => void;

    beforeEach(() => {
        const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
        const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
        const { innerWidth, innerHeight } = window;
        Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => POPUP.height });
        Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => POPUP.width });
        Object.assign(window, { innerWidth: VIEWPORT.width, innerHeight: VIEWPORT.height });
        restore = () => {
            Object.defineProperty(HTMLElement.prototype, "offsetHeight", height!);
            Object.defineProperty(HTMLElement.prototype, "offsetWidth", width!);
            Object.assign(window, { innerWidth, innerHeight });
        };
    });

    afterEach(() => restore());

    const renderAt = (anchor: PopupAnchor) =>
        render(
            <ViewportPopup anchor={anchor} style={{ zIndex: 1300 }}>
                <span>Add Breakpoint</span>
            </ViewportPopup>
        ).container.firstChild as HTMLElement;

    it("opens below a button near the top of the window", () => {
        const anchor = anchorAt(100);
        const popup = renderAt(anchor);
        expect(popup.style.position).toBe("fixed");
        expect(popup.style.top).toBe(`${anchor.bottom}px`);
        expect(popup.style.zIndex).toBe("1300");
    });

    it("opens above a button near the bottom of the window", () => {
        const anchor = anchorAt(650);
        const popup = renderAt(anchor);
        expect(popup.style.top).toBe(`${anchor.top - POPUP.height}px`);
        expect(screen.getByText("Add Breakpoint")).toBeInTheDocument();
    });

    it("measures its natural width, not the width it shrinks to near the right edge", () => {
        const natural = 280;
        // Like a fixed box with no set width: it shrinks to the space right of its left edge.
        Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
            configurable: true,
            get(this: HTMLElement) {
                return Math.min(natural, VIEWPORT.width - (parseFloat(this.style.left) || 0));
            },
        });
        const popup = renderAt(anchorAt(100, VIEWPORT.width - 200));
        expect(parseFloat(popup.style.left) + natural).toBeLessThanOrEqual(VIEWPORT.width);
    });

    it("is placed again when the window gets shorter", () => {
        const anchor = anchorAt(100);
        const popup = renderAt(anchor);
        expect(popup.style.top).toBe(`${anchor.bottom}px`);
        act(() => {
            Object.assign(window, { innerHeight: 250 });
            window.dispatchEvent(new Event("resize"));
        });
        expect(parseFloat(popup.style.top) + POPUP.height).toBeLessThanOrEqual(250);
    });
});
