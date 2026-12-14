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

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DiagramEngine, DiagramModel, NodeModel } from "@projectstorm/react-diagrams";
import { animateAgentFocusFit, computeAgentFocusFit, findAgentFocusNode, positionAgentFocusNode } from "./agentFocusFit";

/** Owns the agent-focus-view's center-and-fit behavior: initial placement, manual fit-to-screen, and resize. */
export function useAgentFocusFit(
    diagramEngine: DiagramEngine,
    isAgentFocusView: boolean,
    embedded: boolean,
    diagramModel: DiagramModel | null
) {
    const [canvasVisible, setCanvasVisible] = useState(!isAgentFocusView);
    const cancelAnimationRef = useRef<() => void>();
    const fittedAgentRef = useRef<string>();
    const recentreRef = useRef(false);

    const fitToContainer = useCallback(
        (animate: boolean, keepZoom = false) => {
            const canvas = diagramEngine.getCanvas();
            if (!canvas) {
                return false;
            }
            cancelAnimationRef.current?.();
            cancelAnimationRef.current = undefined;
            const target = computeAgentFocusFit(
                canvas, diagramEngine, diagramEngine.getModel().getNodes(), embedded, keepZoom
            );
            if (!target) {
                return false;
            }
            if (animate) {
                cancelAnimationRef.current = animateAgentFocusFit(
                    canvas, diagramEngine.getModel(), diagramEngine, target
                );
            } else {
                // Clears the canvas widget's click flag, which would otherwise ease this move over 0.5s.
                canvas.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
                diagramEngine.getModel().setZoomLevel(target.targetZoomPct);
                diagramEngine.getModel().setOffset(target.targetOffsetX, target.targetOffsetY);
                diagramEngine.repaintCanvas();
            }
            return true;
        },
        [diagramEngine, embedded]
    );

    useEffect(() => () => {
        cancelAnimationRef.current?.();
    }, []);

    const positionAndFit = useCallback(
        (nodes: NodeModel[]) => {
            const agentNode = findAgentFocusNode(nodes);
            if (!isAgentFocusView || !agentNode) {
                return;
            }
            if (nodes.length === 1) {
                positionAgentFocusNode(agentNode);
            }
            const agentKey = String(agentNode.node?.properties?.variable?.value ?? agentNode.getID());
            const firstPlacement = fittedAgentRef.current !== agentKey;
            fittedAgentRef.current = agentKey;
            if (!firstPlacement) {
                recentreRef.current = true;
                return;
            }
            requestAnimationFrame(() => requestAnimationFrame(() => {
                fitToContainer(false);
                diagramEngine.repaintCanvas();
                setCanvasVisible(true);
            }));
        },
        [isAgentFocusView, fitToContainer, diagramEngine]
    );

    // Re-centres before the refreshed model paints, at the current zoom so an edit never rescales the view.
    useLayoutEffect(() => {
        if (recentreRef.current) {
            recentreRef.current = false;
            fitToContainer(false, true);
        }
    }, [diagramModel, fitToContainer]);

    // Re-fits when its container is resized (e.g. Copilot panel opening).
    useEffect(() => {
        if (!isAgentFocusView) {
            return;
        }
        let observer: ResizeObserver | undefined;
        let debounceTimer: ReturnType<typeof setTimeout> | undefined;
        let rafId: number | undefined;
        let cancelled = false;
        let lastFitSize: { width: number; height: number } | undefined;

        const trySetup = () => {
            if (cancelled) {
                return;
            }
            const canvas = diagramEngine.getCanvas();
            if (!canvas) {
                rafId = requestAnimationFrame(trySetup);
                return;
            }
            // Seed so the observer's own first report (fires on observe() with no resize) is a no-op.
            const initialRect = canvas.getBoundingClientRect();
            lastFitSize = { width: initialRect.width, height: initialRect.height };
            observer = new ResizeObserver((entries) => {
                const { width, height } = entries[0].contentRect;
                if (
                    lastFitSize &&
                    Math.abs(lastFitSize.width - width) < 1 &&
                    Math.abs(lastFitSize.height - height) < 1
                ) {
                    return;
                }
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => {
                    lastFitSize = { width, height };
                    // Animate only while the user is watching; the panel also resizes on blur.
                    fitToContainer(document.hasFocus());
                }, 120);
            });
            observer.observe(canvas);
        };
        trySetup();

        return () => {
            cancelled = true;
            if (rafId !== undefined) {
                cancelAnimationFrame(rafId);
            }
            clearTimeout(debounceTimer);
            observer?.disconnect();
        };
    }, [diagramEngine, isAgentFocusView, fitToContainer]);

    return { canvasVisible, fitToContainer, positionAndFit };
}
