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

import React, { CSSProperties, ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface PopupAnchor {
    top: number;
    bottom: number;
    left: number;
}

interface Size {
    width: number;
    height: number;
}

export function getPopupAnchor(el: HTMLElement): PopupAnchor {
    const rect = el.getBoundingClientRect();
    return { top: rect.top, bottom: rect.bottom, left: rect.left };
}

// Opens below the anchor; opens above it when there is no room below, and is clamped to the window
// when there is room on neither side.
export function placePopup(anchor: PopupAnchor, popup: Size, viewport: Size): { top: number; left: number } {
    let top = anchor.bottom;
    if (top + popup.height > viewport.height) {
        const above = anchor.top - popup.height;
        top = above >= 0 ? above : Math.max(0, viewport.height - popup.height);
    }
    const left = Math.max(0, Math.min(anchor.left, viewport.width - popup.width));
    return { top, left };
}

// Open popups, most recent last: Escape closes only the top one (e.g. a menu opened inside a note)
const openPopups: object[] = [];

// While open, Escape calls onClose and gives focus back to the element that opened the popup
// (e.g. the node's menu button), so a keyboard user is never stuck in it
export function useCloseOnEscape(open: boolean, onClose?: () => void) {
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        if (!open) return;
        const popup = {};
        openPopups.push(popup);
        const opener = document.activeElement as HTMLElement | null;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== "Escape" || !onCloseRef.current || openPopups[openPopups.length - 1] !== popup) return;
            onCloseRef.current();
            opener?.focus();
        };
        document.addEventListener("keydown", handleKeyDown);
        return () => {
            document.removeEventListener("keydown", handleKeyDown);
            openPopups.splice(openPopups.indexOf(popup), 1);
        };
    }, [open]);
}

interface ViewportPopupProps {
    anchor: PopupAnchor;
    style?: CSSProperties;
    onMouseDown?: (event: React.MouseEvent<HTMLDivElement>) => void;
    // Called when Escape is pressed
    onClose?: () => void;
    children: ReactNode;
}

export function ViewportPopup({ anchor, style, onMouseDown, onClose, children }: ViewportPopupProps) {
    const ref = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState({ top: anchor.bottom, left: anchor.left });

    useCloseOnEscape(true, onClose);

    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const place = () => {
            // Measured at left 0: a fixed box without a set width shrinks to the space on its right,
            // so at the anchor's left it would wrap and read narrower and taller than it is.
            const left = el.style.left;
            el.style.left = "0px";
            const size = { width: el.offsetWidth, height: el.offsetHeight };
            el.style.left = left;
            setPos(placePopup(anchor, size, { width: window.innerWidth, height: window.innerHeight }));
        };
        place();
        // Placed again when the content changes size (e.g. more diagnostics) or the window is resized.
        const observer = new ResizeObserver(place);
        observer.observe(el);
        window.addEventListener("resize", place);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", place);
        };
    }, [anchor.top, anchor.bottom, anchor.left]);

    return (
        <div ref={ref} style={{ ...style, position: "fixed", top: pos.top, left: pos.left }} onMouseDown={onMouseDown}>
            {children}
        </div>
    );
}
