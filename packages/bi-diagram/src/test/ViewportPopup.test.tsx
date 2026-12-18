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
import { act, fireEvent, render, screen } from "@testing-library/react";
import { placePopup, PopupAnchor, useCloseOnEscape, ViewportPopup } from "../components/ViewportPopup";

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

describe("closing on Escape", () => {
    // A menu button that opens a popup, as on a node; the popup may open another one inside it
    function MenuWithPopup({ onClose, nested }: { onClose: jest.Mock; nested?: jest.Mock }) {
        const [open, setOpen] = React.useState(false);
        const [innerOpen, setInnerOpen] = React.useState(false);
        return (
            <>
                <button onClick={() => setOpen(true)}>Node actions</button>
                {open && (
                    <ViewportPopup anchor={anchorAt(100)} onClose={() => { onClose(); setOpen(false); }}>
                        <button onClick={() => setInnerOpen(true)}>Note actions</button>
                        {innerOpen && nested && (
                            <ViewportPopup anchor={anchorAt(200)} onClose={() => { nested(); setInnerOpen(false); }}>
                                <span>Delete</span>
                            </ViewportPopup>
                        )}
                    </ViewportPopup>
                )}
            </>
        );
    }

    const openWithKeyboard = (name: string) => {
        const button = screen.getByText(name);
        button.focus();
        fireEvent.click(button);
        return button;
    };

    it("closes the popup and gives focus back to the button that opened it", () => {
        const onClose = jest.fn();
        render(<MenuWithPopup onClose={onClose} />);
        const opener = openWithKeyboard("Node actions");
        expect(screen.getByText("Note actions")).toBeInTheDocument();

        fireEvent.keyDown(document, { key: "Escape" });

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Note actions")).not.toBeInTheDocument();
        expect(document.activeElement).toBe(opener);
    });

    it("ignores other keys", () => {
        const onClose = jest.fn();
        render(<MenuWithPopup onClose={onClose} />);
        openWithKeyboard("Node actions");
        fireEvent.keyDown(document, { key: "Enter" });
        fireEvent.keyDown(document, { key: "Tab" });
        expect(onClose).not.toHaveBeenCalled();
    });

    it("closes only the most recently opened popup, then the one under it", () => {
        const onClose = jest.fn();
        const nested = jest.fn();
        render(<MenuWithPopup onClose={onClose} nested={nested} />);
        openWithKeyboard("Node actions");
        const innerOpener = openWithKeyboard("Note actions");
        expect(screen.getByText("Delete")).toBeInTheDocument();

        fireEvent.keyDown(document, { key: "Escape" });
        expect(nested).toHaveBeenCalledTimes(1);
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.queryByText("Delete")).not.toBeInTheDocument();
        expect(document.activeElement).toBe(innerOpener);

        fireEvent.keyDown(document, { key: "Escape" });
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(screen.queryByText("Note actions")).not.toBeInTheDocument();
    });

    it("does nothing while closed", () => {
        const onClose = jest.fn();
        function Closed() {
            useCloseOnEscape(false, onClose);
            return null;
        }
        render(<Closed />);
        fireEvent.keyDown(document, { key: "Escape" });
        expect(onClose).not.toHaveBeenCalled();
    });
});
