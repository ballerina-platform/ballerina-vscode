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
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import React, { useRef, useState } from "react";
import { Confirm, ConfirmProps } from "@wso2/ui-toolkit";
import { CDService, LineRange } from "@wso2/ballerina-core";
import { CDComponent, useDiagramContext } from "../DiagramContext";
import { DeleteCheck, getDeleteConfirmMessage } from "./deleteConfirmMessage";

type Anchor = HTMLElement | SVGSVGElement;

type Origin = NonNullable<ConfirmProps["anchorOrigin"]>;

/** Room a confirm needs below its anchor before it opens above instead. */
const CONFIRM_HEIGHT = 200;

/** How long a usage check may take before the confirm stops waiting and asks plainly. */
export const USAGE_CHECK_TIMEOUT_MS = 10000;

/** Greys out the confirm button and lets no click through while usages are being checked. */
const CHECKING_SX = {
    '& [data-testid="dm-save-popover-continue-btn"]': { opacity: 0.5, cursor: "not-allowed", pointerEvents: "none" },
};

/** A service declares no name, so nothing can refer to it and there are no usages to check. */
const isService = (component: CDComponent): component is CDService => "attachedListeners" in component;

/**
 * Puts a confirmation in front of deleting a component, the way the type diagram does: it opens at once while the
 * language server looks for usages, then either asks plainly or warns that the component is still in use. A check
 * that fails, or takes longer than {@link USAGE_CHECK_TIMEOUT_MS}, asks plainly, as for an unused component. A service
 * is never checked, since nothing can refer to it. The confirm button stays disabled while the check runs.
 *
 * @param component the component the node renders
 * @param label     the name the node shows, used in the message
 * @param nodeType  passed through to {@code onDeleteComponent}
 * @returns {@code requestDelete}, to call from the node's Delete menu item with the menu button, and the confirm
 *          element to render in the node
 */
export function useDeleteConfirm(component: CDComponent, label: string, nodeType?: string) {
    const { onDeleteComponent, verifyComponentDelete } = useDiagramContext();
    const [anchorEl, setAnchorEl] = useState<Anchor | null>(null);
    const [check, setCheck] = useState<DeleteCheck>({ status: "verifying" });
    const [anchorOrigin, setAnchorOrigin] = useState<Origin>({ vertical: "bottom", horizontal: "left" });
    const [transformOrigin, setTransformOrigin] = useState<Origin>({ vertical: "top", horizontal: "right" });
    // Only the latest check may settle the message: an earlier one can answer after a cancel and a fresh Delete.
    const checkId = useRef(0);

    const requestDelete = (anchor: Anchor) => {
        const rect = anchor.getBoundingClientRect();
        const opensAbove = window.innerHeight - rect.bottom < CONFIRM_HEIGHT && rect.top > CONFIRM_HEIGHT;
        setAnchorOrigin({ vertical: opensAbove ? "top" : "bottom", horizontal: "left" });
        setTransformOrigin({ vertical: opensAbove ? "bottom" : "top", horizontal: "right" });
        setAnchorEl(anchor);

        if (!verifyComponentDelete || isService(component)) {
            setCheck({ status: "verified", usages: [] });
            return;
        }
        const id = ++checkId.current;
        setCheck({ status: "verifying" });
        // Settles the confirm once: a check answering after the time limit, or after a newer check, is ignored.
        const settle = (usages: LineRange[]) => {
            clearTimeout(timer);
            if (id === checkId.current) {
                checkId.current++;
                setCheck({ status: "verified", usages });
            }
        };
        const timer = setTimeout(() => {
            console.error(`Usage check for '${label}' timed out before delete`);
            settle([]);
        }, USAGE_CHECK_TIMEOUT_MS);
        verifyComponentDelete(component)
            .then(settle)
            .catch((error) => {
                console.error(`Failed to check usages of '${label}' before delete`, error);
                settle([]);
            });
    };

    const handleConfirm = (confirmed: boolean) => {
        if (confirmed && check.status === "verifying") {
            return;
        }
        setAnchorEl(null);
        if (confirmed) {
            onDeleteComponent(component, nodeType);
        }
    };

    const deleteConfirm = anchorEl ? (
        <Confirm
            isOpen={true}
            anchorEl={anchorEl}
            anchorOrigin={anchorOrigin}
            transformOrigin={transformOrigin}
            message={getDeleteConfirmMessage(label, check)}
            confirmText={check.status === "verifying" ? "Checking..." : "Delete"}
            sx={check.status === "verifying" ? CHECKING_SX : undefined}
            onConfirm={handleConfirm}
        />
    ) : null;

    return { requestDelete, deleteConfirm };
}
