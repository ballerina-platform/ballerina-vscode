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
import { Confirm } from "@wso2/ui-toolkit";
import { CDComponent, useDiagramContext } from "../DiagramContext";
import { DeleteCheck, getDeleteConfirmMessage } from "./deleteConfirmMessage";

type Anchor = HTMLElement | SVGSVGElement;

interface Origin {
    vertical: "top" | "center" | "bottom";
    horizontal: "left" | "center" | "right";
}

/** Room a confirm needs below its anchor before it opens above instead. */
const CONFIRM_HEIGHT = 200;

/**
 * Puts a confirmation in front of deleting a component, the way the type diagram does: it opens at once while the
 * language server looks for usages, then either asks plainly or warns that the component is still in use. A failed
 * check asks plainly, as for an unused component.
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

    const requestDelete = (anchor: Anchor | null) => {
        if (!anchor) {
            onDeleteComponent(component, nodeType);
            return;
        }
        const rect = anchor.getBoundingClientRect();
        const opensAbove = window.innerHeight - rect.bottom < CONFIRM_HEIGHT && rect.top > CONFIRM_HEIGHT;
        setAnchorOrigin({ vertical: opensAbove ? "top" : "bottom", horizontal: "left" });
        setTransformOrigin({ vertical: opensAbove ? "bottom" : "top", horizontal: "right" });
        setAnchorEl(anchor);

        if (!verifyComponentDelete) {
            setCheck({ status: "verified", usages: [] });
            return;
        }
        const id = ++checkId.current;
        setCheck({ status: "verifying" });
        verifyComponentDelete(component)
            .then((usages) => id === checkId.current && setCheck({ status: "verified", usages }))
            .catch(() => id === checkId.current && setCheck({ status: "verified", usages: [] }));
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
            onConfirm={handleConfirm}
        />
    ) : null;

    return { requestDelete, deleteConfirm };
}
