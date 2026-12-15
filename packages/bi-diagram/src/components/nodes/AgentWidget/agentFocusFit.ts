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

import { flushSync } from "react-dom";
import { DiagramEngine, DiagramModel, NodeModel } from "@projectstorm/react-diagrams";
import { NodeTypes } from "../../../resources/constants";
import { BaseAgentNodeModel } from "../BaseAgentNodeModel";

export const AGENT_FOCUS_MIN_ZOOM = 25;
export const AGENT_FOCUS_READABLE_ZOOM = 65;
export const AGENT_FOCUS_FIT_PADDING = 5;
export const AGENT_FOCUS_FIT_PADDING_Y = 80;
export const AGENT_FOCUS_FIT_ANIMATION_MS = 300;
const MIN_FITTABLE_CANVAS = 50;

function isAgentFocusType(node: NodeModel): boolean {
    const type = node.getType();
    return type === NodeTypes.AGENT_NODE || type === NodeTypes.AGENT_CALL_NODE || type === NodeTypes.TYPED_AGENT_NODE
        || type === NodeTypes.DURABLE_AGENT_RUN_NODE;
}

export function findAgentFocusNode(nodes: NodeModel[]): BaseAgentNodeModel | undefined {
    return nodes.find(isAgentFocusType) as BaseAgentNodeModel | undefined;
}

export function positionAgentFocusNode(node: BaseAgentNodeModel): void {
    const { lw, y } = node.node.viewState;
    node.setPosition(-lw, y);
}

/** The horizontal span the node actually paints — the reserved box is wider and not symmetric. */
function measureAgentNodeInkX(nodeElement: Element): { left: number; right: number } | null {
    const row = nodeElement.querySelector("[data-testid='agent-node'],[data-testid='typed-agent-node'],[data-testid='durable-agent-run-node']") ?? nodeElement;
    let left = Infinity;
    let right = -Infinity;
    for (const child of Array.from(row.children)) {
        const rect = child.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            continue;
        }
        if (child instanceof SVGSVGElement) {
            try {
                const bbox = child.getBBox();
                const viewBox = child.viewBox.baseVal;
                if (bbox.width > 0 && viewBox && viewBox.width > 0) {
                    const scale = rect.width / viewBox.width;
                    const inkLeft = rect.left + (bbox.x - viewBox.x) * scale;
                    left = Math.min(left, inkLeft);
                    right = Math.max(right, inkLeft + bbox.width * scale);
                    continue;
                }
            } catch {
                // fall back to the layout box
            }
        }
        left = Math.min(left, rect.left);
        right = Math.max(right, rect.right);
    }
    return left === Infinity ? null : { left, right };
}

export interface AgentFocusFitTarget {
    targetZoomPct: number;
    targetOffsetX: number;
    targetOffsetY: number;
}

export interface AgentFocusFitInput {
    canvasWidth: number;
    canvasHeight: number;
    contentWidth: number;
    contentHeight: number;
    contentLeft: number;
    contentTop: number;
    embedded: boolean;
    zoomPct?: number;
}

export function fitAgentFocus(input: AgentFocusFitInput): AgentFocusFitTarget {
    const { canvasWidth, canvasHeight, contentWidth, contentHeight, contentLeft, contentTop, embedded, zoomPct } = input;
    const fitWidthPct = ((canvasWidth - AGENT_FOCUS_FIT_PADDING * 2) / contentWidth) * 100;
    const fitHeightPct = ((canvasHeight - AGENT_FOCUS_FIT_PADDING_Y * 2) / contentHeight) * 100;
    const wanted = Math.min(fitWidthPct, Math.max(fitHeightPct, AGENT_FOCUS_READABLE_ZOOM));
    const targetZoomPct = zoomPct ?? Math.min(100, Math.max(AGENT_FOCUS_MIN_ZOOM, wanted));
    const zoom = targetZoomPct / 100;
    const targetOffsetX = canvasWidth / 2 - (contentLeft + contentWidth / 2) * zoom;
    const verticalBias = embedded ? 0 : 40;
    const fromTop = AGENT_FOCUS_FIT_PADDING_Y - contentTop * zoom;
    const centred = canvasHeight / 2 - verticalBias - (contentTop + contentHeight / 2) * zoom;
    const targetOffsetY = Math.max(centred, fromTop);
    return { targetZoomPct, targetOffsetX, targetOffsetY };
}

function measureNodesY(diagramEngine: DiagramEngine, nodes: NodeModel[]): { top: number; bottom: number } {
    let top = Infinity;
    let bottom = -Infinity;
    nodes.forEach((node) => {
        try {
            const rect = diagramEngine.getNodeElement(node).getBoundingClientRect();
            top = Math.min(top, rect.top);
            bottom = Math.max(bottom, rect.bottom);
        } catch {
        }
    });
    return { top, bottom };
}

/** Jumps finite animations (e.g. a row sliding in) to their end so a measurement sees where they land; returns the undo. */
function settleAnimations(element: Element): () => void {
    const restores = element.getAnimations({ subtree: true })
        .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
        .map((animation) => {
            const time = animation.currentTime;
            animation.currentTime = animation.effect.getComputedTiming().endTime;
            return () => {
                animation.currentTime = time;
            };
        });
    return () => restores.forEach((restore) => restore());
}

export function computeAgentFocusFit(
    canvas: HTMLElement,
    diagramEngine: DiagramEngine,
    nodes: NodeModel[],
    embedded: boolean,
    keepZoom = false
): AgentFocusFitTarget | null {
    const agentNode = findAgentFocusNode(nodes);
    if (!agentNode) {
        return null;
    }
    let nodeElement: Element;
    try {
        nodeElement = diagramEngine.getNodeElement(agentNode);
    } catch {
        return null;
    }

    const model = diagramEngine.getModel();
    const currentZoom = model.getZoomLevel() / 100;
    const restoreAnimations = settleAnimations(nodeElement);
    const nodeRect = nodeElement.getBoundingClientRect();
    const span = measureNodesY(diagramEngine, nodes);
    const topLeft = diagramEngine.getRelativeMousePoint({ clientX: nodeRect.left, clientY: span.top });
    const contentHeight = (span.bottom - span.top) / currentZoom;

    const ink = measureAgentNodeInkX(nodeElement);
    const contentWidth = (ink ? ink.right - ink.left : nodeRect.width) / currentZoom;
    const contentLeft = ink
        ? diagramEngine.getRelativeMousePoint({ clientX: ink.left, clientY: nodeRect.top }).x
        : topLeft.x;
    restoreAnimations();

    const { width: canvasWidth, height: canvasHeight } = canvas.getBoundingClientRect();

    if (canvasWidth < MIN_FITTABLE_CANVAS || canvasHeight < MIN_FITTABLE_CANVAS) {
        return null;
    }

    return fitAgentFocus({
        canvasWidth, canvasHeight, contentWidth, contentHeight, contentLeft, contentTop: topLeft.y, embedded,
        zoomPct: keepZoom ? model.getZoomLevel() : undefined,
    });
}

/** CSS-transform animation instead of per-frame setZoomLevel/setOffset, which desyncs link routing. */
export function animateAgentFocusFit(
    canvas: HTMLElement,
    model: DiagramModel,
    diagramEngine: DiagramEngine,
    target: AgentFocusFitTarget
): (() => void) | undefined {
    const { targetZoomPct, targetOffsetX, targetOffsetY } = target;
    const startZoomPct = model.getZoomLevel();
    const startOffsetX = model.getOffsetX();
    const startOffsetY = model.getOffsetY();
    const scale = targetZoomPct / startZoomPct;
    // transform-origin 0 0: translate(A) scale(s) maps p -> s*p + A, so A = target - s*start.
    const translateX = targetOffsetX - scale * startOffsetX;
    const translateY = targetOffsetY - scale * startOffsetY;

    if (Math.abs(scale - 1) < 0.001 && Math.abs(translateX) < 0.5 && Math.abs(translateY) < 0.5) {
        return undefined;
    }

    canvas.style.transformOrigin = "0 0";
    canvas.style.transition = "none";
    canvas.style.transform = "translate(0px, 0px) scale(1)";
    void canvas.offsetWidth;
    canvas.style.transition = `transform ${AGENT_FOCUS_FIT_ANIMATION_MS}ms ease-in-out`;
    canvas.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;

    const finalize = () => {
        canvas.removeEventListener("transitionend", finalize);
        clearTimeout(fallback);
        canvas.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
        flushSync(() => {
            model.setZoomLevel(targetZoomPct);
            model.setOffset(targetOffsetX, targetOffsetY);
            diagramEngine.repaintCanvas();
        });
        canvas.style.transition = "none";
        canvas.style.transform = "translate(0px, 0px) scale(1)";
    };
    canvas.addEventListener("transitionend", finalize, { once: true });
    const fallback = setTimeout(finalize, AGENT_FOCUS_FIT_ANIMATION_MS + 100);

    return () => {
        canvas.removeEventListener("transitionend", finalize);
        clearTimeout(fallback);
        canvas.style.transition = "none";
        canvas.style.transform = "translate(0px, 0px) scale(1)";
        void canvas.offsetWidth;
    };
}
