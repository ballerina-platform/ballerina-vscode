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

/** @jsxImportSource @emotion/react */
import { isCapabilityApprovalGated } from "./capabilityApproval";
import React, { ReactNode, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import styled from "@emotion/styled";
import { css } from "@emotion/react";
import { DiagramEngine, PortWidget } from "@projectstorm/react-diagrams-core";
import { DurableAgentRunNodeModel } from "./DurableAgentRunNodeModel";
import {
    AGENT_BOX_BOTTOM_AFFORDANCE_GAP,
    AGENT_NODE_TOOL_GAP,
    AGENT_NODE_TOOL_SECTION_GAP,
    DRAFT_NODE_BORDER_WIDTH,
    NODE_BG_BREAKPOINT_COLOR,
    NODE_BORDER_ERROR_COLOR,
    LABEL_HEIGHT,
    LABEL_WIDTH,
    LINK_COLOR,
    CANVAS_BG_COLOR,
    NODE_BG_COLOR,
    NODE_BG_HOVER_COLOR,
    NODE_HOVER_GLOW,
    NODE_BORDER_COLOR,
    NODE_BORDER_SELECTED_COLOR,
    NODE_BORDER_WIDTH,
    NODE_GAP_X,
    NODE_HEIGHT,
    NODE_PADDING,
    NODE_TEXT_COLOR,
    NODE_WIDTH,
} from "../../../resources/constants";
import { Button, Icon, Item, Menu, MenuItem, Popover, ThemeColors, DefaultLlmIcon } from "@wso2/ui-toolkit";
import { AIModelIcon } from "../../AIModelIcon";
import { MoreVertIcon } from "../../../resources/icons";
import { AgentData, FlowNode, ToolData } from "../../../utils/types";
import NodeIcon, { DurableAgentIcon } from "../../NodeIcon";
import { ApprovalBadge } from "../AgentWidget/ApprovalBadge";
import ConnectorIcon from "../../ConnectorIcon";
import { useDiagramContext } from "../../DiagramContext";
import { DiagnosticsPopUp } from "../../DiagnosticsPopUp";
import { getResultVariableName, nodeHasError } from "../../../utils/node";
import { BreakpointMenu } from "../../BreakNodeMenu/BreakNodeMenu";
import { AgentUsage, agentUsageKey, getModelProviderDisplayName, NodeMetadata, triggerScopeNoun } from "@wso2/ballerina-core";
import { MarkdownWithTooltip } from "../AgentMarkdownTooltip";
import { AgentReferenceRow } from "../AgentWidget/AgentReferenceRow";
import { EdgeAddButton, MenuBeforeLabels, menuOrigin, USAGE_SERVICE_LABEL_MAX, UsageIcon, usageEnter } from "../AgentNode/AgentNodeWidget";
import {
    AGENT_USAGE_ROW_LIMIT,
    AGENT_USAGE_ROW_PITCH,
    DURABLE_SENDER_COLUMN_WIDTH,
    DurableBoxRows,
    DurableUsageColumn,
    durableAgentBoxHeight,
    durableBottomTileY,
    durableChannelSenders,
    durableHasSenders,
    durableLeftCircleTop,
    durableLeftSenders,
    durableRunUsages,
    durableSlotCircleOffset,
    durableUsageColumn,
    getDurableAgentUsages,
} from "../AgentWidget/agentNodeLayout";

export namespace NodeStyles {
    export const Node = styled.div<{ readOnly: boolean }>`
        display: flex;
        flex-direction: row;
        align-items: flex-start;
        cursor: ${(props: { readOnly: boolean }) => (props.readOnly ? "default" : "pointer")};
    `;

    export type NodeStyleProp = {
        disabled: boolean;
        hovered: boolean;
        hasError: boolean;
        readOnly: boolean;
        isActiveBreakpoint: boolean;
        isSelected?: boolean;
    };
    export const Box = styled.div<NodeStyleProp>`
        position: relative;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        width: ${NODE_WIDTH}px;
        min-height: ${NODE_HEIGHT}px;
        padding: 0 ${NODE_PADDING}px;
        opacity: ${(props: NodeStyleProp) => (props.disabled ? 0.7 : 1)};
        border: ${(props: NodeStyleProp) => (props.disabled ? DRAFT_NODE_BORDER_WIDTH : NODE_BORDER_WIDTH)}px;
        border-style: ${(props: NodeStyleProp) => (props.disabled ? "dashed" : "solid")};
        border-color: ${(props: NodeStyleProp) =>
            props.hasError
                ? NODE_BORDER_ERROR_COLOR
                : props.isSelected && !props.disabled
                    ? NODE_BORDER_SELECTED_COLOR
                    : props.hovered && !props.disabled && !props.readOnly
                        ? NODE_BORDER_SELECTED_COLOR
                        : NODE_BORDER_COLOR};
        border-radius: 10px;
        background-color: ${(props: NodeStyleProp) =>
            props?.isActiveBreakpoint ? NODE_BG_BREAKPOINT_COLOR : props.hovered && !props.disabled && !props.readOnly ? NODE_BG_HOVER_COLOR : NODE_BG_COLOR};
        color: ${NODE_TEXT_COLOR};
        box-shadow: ${(props: NodeStyleProp) => props.hovered && !props.disabled && !props.readOnly ? NODE_HOVER_GLOW : 'none'};
        transition: box-shadow 0.1s ease, background-color 0.1s ease, border-color 0.1s ease;
    `;

    export const Header = styled.div<{}>`
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: flex-start;
        gap: 2px;
        width: 100%;
        padding: 8px;
        margin-top: 2px;
    `;

    export const TopPortWidget = styled(PortWidget)`
        margin-top: -3px;
        z-index: 2;
    `;

    export const BottomPortWidget = styled(PortWidget)`
        margin-bottom: -2px;
        z-index: 2;
    `;

    export const StyledText = styled.div`
        font-size: 14px;
    `;

    export const Icon = styled.div`
        padding: 4px;
        svg {
            fill: ${NODE_TEXT_COLOR};
        }
    `;

    export const IconBox = styled.div`
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 4px;
        margin-right: 4px;
    `;

    export const RunBadge = styled.div`
        position: absolute;
        bottom: -5px;
        right: -5px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 50%;
    `;

    export const Title = styled(StyledText)`
        height: 18px !important;
        max-width: ${NODE_WIDTH - 80}px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        font-family: "GilmerMedium";
    `;

    export const Description = styled(StyledText)`
        font-size: 12px;
        max-width: ${NODE_WIDTH - 80}px;
        overflow: hidden;
        text-overflow: ellipsis;
        font-family: monospace;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        color: ${NODE_TEXT_COLOR};
        opacity: 0.7;
        margin-top: -2px;
    `;

    const MarkdownContent = styled.div`
        font-size: 12px;
        line-height: 1.4;
        width: 100%;

        p {
            margin: 0 0 0.3em 0;
            padding: 0;
        }

        p:last-child {
            margin-bottom: 0;
        }

        h1, h2, h3, h4, h5, h6 {
            margin: 0.4em 0 0.2em 0;
            padding: 0;
            font-weight: 600;
            font-size: 12px;
        }

        ul, ol {
            margin: 0.3em 0;
            padding-left: 1.2em;
        }

        li {
            margin: 0 0 0.1em 0;
        }

        code {
            background-color: rgba(127, 127, 127, 0.1);
            padding: 1px 3px;
            border-radius: 2px;
            font-size: 11px;
        }

        blockquote {
            margin: 0.3em 0;
            padding-left: 8px;
            border-left: 2px solid ${NODE_BORDER_COLOR};
        }

        strong {
            font-weight: 600;
        }

        em {
            font-style: italic;
        }

        a {
            color: ${LINK_COLOR};
            text-decoration: none;
        }
    `;

    export const Role = styled(MarkdownContent)`
        color: ${ThemeColors.PRIMARY};
        font-family: "GilmerMedium";
        font-weight: bold;
        padding: 0 4px;
        overflow: hidden;
        display: -webkit-box;
        -webkit-line-clamp: 1;
        -webkit-box-orient: vertical;

        /* Override paragraph margins for single line display */
        p {
            display: inline;
            margin: 0;
        }
    `;

    export const Divider = styled.div`
        width: 100%;
        border-top: 1px dashed ${ThemeColors.OUTLINE_VARIANT};
    `;

    export const RolePlaceholder = styled(Role)`
        color: ${NODE_TEXT_COLOR};
        opacity: 0.5;
        font-style: italic;
    `;

    export const Instructions = styled(MarkdownContent)`
        color: ${NODE_TEXT_COLOR};
        opacity: 0.7;
        overflow: hidden;
        height: 100%;
        max-height: calc(100% - 5px);
        padding: 0 4px 4px;
        -webkit-mask-image: linear-gradient(to bottom, black 60%, transparent 100%);
        mask-image: linear-gradient(to bottom, black 60%, transparent 100%);
    `;

    export const InstructionsPlaceholder = styled(Instructions)`
        opacity: 0.5;
        font-style: italic;
    `;

    // Full role/instructions text shown in the hover tooltip, wrapped and scrollable since it
    // is not subject to the node box's fixed height.
    export const TooltipMarkdown = styled(MarkdownContent)`
        max-width: 280px;
        max-height: 320px;
        overflow-y: auto;
        white-space: normal;
        line-height: 1.5;
    `;

    export const InstructionsRow = styled.div<{ readOnly: boolean }>`
        flex: 1;
        overflow: hidden;
        align-items: flex-start;
        margin-bottom: ${AGENT_BOX_BOTTOM_AFFORDANCE_GAP}px;
        cursor: ${(props: { readOnly: boolean }) => (props.readOnly ? "default" : "pointer")};
        z-index: 2;
    `;

    export const Row = styled.div<{ readOnly: boolean }>`
        display: flex;
        flex-direction: row;
        justify-content: space-between;
        align-items: center;
        width: 100%;
        cursor: ${(props: { readOnly: boolean }) => (props.readOnly ? "default" : "pointer")};
        z-index: 2;
    `;

    export const Column = styled.div`
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        align-items: flex-start;
        gap: 8px;
        width: 100%;
        height: 100%;
        overflow: hidden;
    `;

    export const ActionButtonGroup = styled.div`
        display: flex;
        flex-direction: row;
        justify-content: flex-end;
        align-items: center;
        gap: 2px;
    `;

    export const MenuButton = styled(Button)`
        border-radius: 5px;
    `;

    export type AffordanceAnchorName = "topRight";

    const anchorPosition: Record<AffordanceAnchorName, string> = {
        topRight: "top: -14px; right: -14px;",
    };

    // A capability add-affordance pinned to a fixed anchor of the agent box.
    export const AffordanceButton = styled.div<{ anchor: AffordanceAnchorName }>`
        position: absolute;
        ${(props: { anchor: AffordanceAnchorName }) => anchorPosition[props.anchor]}
        width: 28px;
        height: 28px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        background-color: ${NODE_BG_COLOR};
        border: 1.5px dashed ${NODE_BORDER_SELECTED_COLOR};
        color: ${NODE_TEXT_COLOR};
        cursor: pointer;
        z-index: 4;
        &:hover {
            border-style: solid;
            background-color: ${NODE_BG_HOVER_COLOR};
        }
    `;

    // Small "+" badge on the corner of an affordance button.
    export const AffordanceBadge = styled.div`
        position: absolute;
        top: -6px;
        right: -6px;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 11px;
        line-height: 1;
        background-color: ${NODE_BORDER_SELECTED_COLOR};
        color: ${NODE_BG_COLOR};
        pointer-events: none;
    `;
}

interface DurableAgentRunNodeWidgetProps {
    model: DurableAgentRunNodeModel;
    engine: DiagramEngine;
    onClick?: (node: FlowNode) => void;
}

export interface NodeWidgetProps extends Omit<DurableAgentRunNodeWidgetProps, "children"> { }

type DurableAgentNodeMetadata = NodeMetadata & {
    // The durable agent box still carries flat agent/tools metadata from the LS;
    // upstream's NodeMetadata moved the AI-agent equivalents under agentInfo.
    agent?: AgentData;
    tools?: ToolData[];
    activities?: ToolData[];
    humanTasks?: ToolData[];
    events?: ToolData[];
    peers?: ToolData[];
    agentName?: string;
    agentBox?: boolean;
    usages?: AgentUsage[];
    enteringUsages?: string[];
};

const LEFT_SVG_WIDTH = 300;
const LEFT_CIRCLE_EDGE_X = 198;
const USAGE_SQUARE_X = 246;
const USAGE_TEXT_RIGHT_X = 238;
const USAGE_TEXT_CENTER_Y = 21;
const USAGE_LINE_GAP = 19;

function enteringUsagesOf(metadata: { enteringUsages?: string[] } | undefined): Set<string> {
    return new Set(metadata?.enteringUsages);
}

function usageDash(usage: AgentUsage): string | undefined {
    if (usage.parentAgent) {
        return "6 5";
    }
    return usage.channel ? "2 4" : undefined;
}

const ROW_MENU_SIZE = 24;

type RowMenuOpener = (event: React.MouseEvent<HTMLElement | SVGSVGElement>) => void;

const rowMenuReveal = css`
    &:hover .row-menu-button {
        opacity: 1;
        visibility: visible;
    }
`;

function RowMenuButton({ onOpen }: { onOpen: RowMenuOpener }) {
    return (
        <NodeStyles.MenuButton
            appearance="icon"
            className="row-menu-button"
            onClick={onOpen}
            css={css`
                flex-shrink: 0;
                padding: 2px;
                height: ${ROW_MENU_SIZE}px;
                width: ${ROW_MENU_SIZE}px;
                min-width: ${ROW_MENU_SIZE}px;
                opacity: 0;
                visibility: hidden;
                transition: opacity 0.2s ease-in-out;
                pointer-events: all;
            `}
        >
            <MoreVertIcon />
        </NodeStyles.MenuButton>
    );
}

interface UsageRowProps {
    usage: AgentUsage;
    index: number;
    boxEdgeX: number;
    codedata: FlowNode["codedata"];
    markerId: string;
    targetY?: number;
    entering?: boolean;
    onOpen: (usage: AgentUsage) => void;
    onMenu?: (usage: AgentUsage) => RowMenuOpener;
}

function UsageRow({ usage, index, boxEdgeX, codedata, markerId, targetY = 25, entering, onOpen, onMenu }: UsageRowProps) {
    const title = [usage.serviceLabel ?? usage.typeLabel, usage.label].filter(Boolean).join(" — ");
    return (
        <g
            data-testid="durable-agent-usage-row"
            transform={`translate(0, ${index * AGENT_USAGE_ROW_PITCH})`}
            onClick={(event) => {
                // A double-click's second click belongs to whatever was here first, e.g. a deleted trigger.
                if (event.detail <= 1) {
                    onOpen(usage);
                }
            }}
            css={css`
                cursor: pointer;
                > g {
                    ${entering ? usageEnter : ""}
                }
                &:hover .usage-square {
                    stroke: ${NODE_BORDER_SELECTED_COLOR};
                }
                &:hover text {
                    fill: ${NODE_BORDER_SELECTED_COLOR};
                }
                ${rowMenuReveal}
            `}
        >
            <g>
                <rect x="0" y="0" width={USAGE_SQUARE_X + 45} height="48" fill="transparent" style={{ pointerEvents: "all" }} />
                <rect className="usage-square" x={USAGE_SQUARE_X} y="2" width="44" height="44" rx="10" fill={NODE_BG_COLOR} stroke={NODE_BORDER_COLOR} strokeWidth={1.5} />
                <foreignObject x={USAGE_SQUARE_X + 10} y="12" width="44" height="44" fill={NODE_TEXT_COLOR} style={{ pointerEvents: "none" }}>
                    <div className="connector-icon"><UsageIcon usage={usage} codedata={codedata} /></div>
                </foreignObject>
                {usage.serviceLabel && (
                    <text x={USAGE_TEXT_RIGHT_X} y={USAGE_TEXT_CENTER_Y - USAGE_LINE_GAP / 2} textAnchor="end" fill={NODE_TEXT_COLOR} opacity={0.7} fontSize="12px" fontFamily="monospace" dominantBaseline="middle">
                        {usage.serviceLabel.length > USAGE_SERVICE_LABEL_MAX ? `${usage.serviceLabel.slice(0, USAGE_SERVICE_LABEL_MAX)}...` : usage.serviceLabel}
                    </text>
                )}
                <text x={USAGE_TEXT_RIGHT_X} y={usage.serviceLabel ? USAGE_TEXT_CENTER_Y + USAGE_LINE_GAP / 2 : USAGE_TEXT_CENTER_Y} textAnchor="end" fill={NODE_TEXT_COLOR} fontSize="14px" fontFamily="GilmerRegular" dominantBaseline="middle">
                    {usage.label.length > 20 ? `${usage.label.slice(0, 20)}...` : usage.label}
                    <title>{title}</title>
                </text>
                <path d={`M ${USAGE_SQUARE_X + 45} 25 H ${USAGE_SQUARE_X + 57} V ${targetY} H ${boxEdgeX}`} fill="none" style={{ stroke: NODE_TEXT_COLOR, strokeWidth: 1.5, strokeDasharray: usageDash(usage), markerEnd: `url(#${markerId})` }} />
                {onMenu && (
                    <MenuBeforeLabels y={12} size={ROW_MENU_SIZE}>
                        <RowMenuButton onOpen={onMenu(usage)} />
                    </MenuBeforeLabels>
                )}
            </g>
        </g>
    );
}

interface UsageRowsProps {
    column: DurableUsageColumn;
    boxEdgeX: number;
    codedata: FlowNode["codedata"];
    markerId: string;
    readOnly: boolean;
    entering: Set<string>;
    onOpen: (usage: AgentUsage) => void;
    onAddTrigger: () => void;
    onMenu?: (usage: AgentUsage) => RowMenuOpener;
}

function durableTriggerHost(
    agentNode: { onAddTrigger?: (node: FlowNode) => void } | undefined,
    isAgentReference: boolean,
    readOnly: boolean,
    node: FlowNode
): { canAddTrigger: boolean; onAddTrigger: () => void } {
    const onAddTrigger = agentNode?.onAddTrigger;
    const offered = onAddTrigger !== undefined && !isAgentReference;
    return {
        canAddTrigger: offered,
        onAddTrigger: () => {
            if (offered && !readOnly) {
                onAddTrigger(node);
            }
        },
    };
}

function durableEventTriggerHost(
    agentNode: { onAddEventTrigger?: (node: FlowNode, event: ToolData) => void } | undefined,
    isAgentReference: boolean,
    readOnly: boolean,
    node: FlowNode
): { offered: boolean; addFor: (item: CapabilityItem) => (() => void) | undefined } {
    const onAddEventTrigger = agentNode?.onAddEventTrigger;
    const offered = onAddEventTrigger !== undefined && !isAgentReference;
    const add = (item: CapabilityItem) => () => {
        if (!readOnly) {
            onAddEventTrigger(node, item.data);
        }
    };
    return { offered, addFor: (item) => (offered ? add(item) : undefined) };
}

function UsageRows({ column, boxEdgeX, codedata, markerId, readOnly, entering, onOpen, onAddTrigger, onMenu }: UsageRowsProps) {
    return (
        <>
            {column.visible.map((usage: AgentUsage, index: number) => (
                <UsageRow
                    key={`${usage.documentUri}-${usage.label}-${usage.serviceLabel ?? ""}-${index}`}
                    usage={usage}
                    index={index}
                    boxEdgeX={boxEdgeX}
                    codedata={codedata}
                    markerId={markerId}
                    entering={entering.has(agentUsageKey(usage))}
                    onOpen={onOpen}
                    onMenu={!readOnly && (usage.trigger || usage.type === "automation") ? onMenu : undefined}
                />
            ))}
            {column.hidden > 0 && (
                <text x={USAGE_SQUARE_X + 44} y={column.visible.length * AGENT_USAGE_ROW_PITCH + 24} textAnchor="end" fill={NODE_TEXT_COLOR} opacity={0.7} fontSize="12px" fontFamily="GilmerRegular" dominantBaseline="middle">
                    {`+${column.hidden} more`}
                </text>
            )}
            {column.canAddTrigger && (
                <EdgeAddButton
                    testId="durable-agent-add-trigger"
                    anchorX={boxEdgeX}
                    y={column.rows * AGENT_USAGE_ROW_PITCH + 24}
                    side="left"
                    label="Add Trigger"
                    title="Connect this agent to a chat channel or event source that will run it"
                    onClick={onAddTrigger}
                    readOnly={readOnly}
                />
            )}
        </>
    );
}

interface ChannelSendersProps {
    channel: string;
    senders: AgentUsage[];
    circleOffset: number;
    circleEdgeX: number;
    codedata: FlowNode["codedata"];
    markerId: string;
    entering: Set<string>;
    readOnly: boolean;
    onOpen: (usage: AgentUsage) => void;
    onAddTrigger?: () => void;
    onMenu?: (usage: AgentUsage) => RowMenuOpener;
}

const capabilityHitStyle = (clickable: boolean) => css`
    cursor: ${clickable ? "pointer" : "default"};
    .capability-circle {
        transition: stroke 0.4s ease-out;
    }
    ${clickable
        ? css`
              &:hover .capability-circle {
                  stroke: ${NODE_BORDER_SELECTED_COLOR};
              }
              &:hover .capability-label {
                  fill: ${NODE_BORDER_SELECTED_COLOR};
                  color: ${NODE_BORDER_SELECTED_COLOR};
              }
          `
        : ""}
`;

const CapabilityLabel = styled.div`
    display: flex;
    align-items: center;
    gap: 6px;
    height: 44px;
    color: ${NODE_TEXT_COLOR};
    font-family: "GilmerRegular";
    font-size: 14px;
    white-space: nowrap;
`;

const SENDER_TRUNK_X = USAGE_SQUARE_X + 57;
const SENDER_TILE_CENTER_Y = 11;

function ChannelSenders({ channel, senders, circleOffset, circleEdgeX, codedata, markerId, entering, readOnly, onOpen, onAddTrigger, onMenu }: ChannelSendersProps) {
    const visible = senders.slice(0, AGENT_USAGE_ROW_LIMIT);
    const hidden = senders.length - visible.length;
    const rows = visible.length + (hidden > 0 ? 1 : 0);
    const tileY = rows * AGENT_USAGE_ROW_PITCH + (rows > 0 ? SENDER_TILE_CENTER_Y : 24);
    return (
        <>
            {visible.map((usage: AgentUsage, index: number) => (
                <UsageRow
                    key={`${usage.documentUri}-${usage.label}-${index}`}
                    usage={usage}
                    index={index}
                    boxEdgeX={circleEdgeX}
                    targetY={circleOffset + 24 - index * AGENT_USAGE_ROW_PITCH}
                    codedata={codedata}
                    markerId={markerId}
                    entering={entering.has(agentUsageKey(usage))}
                    onOpen={onOpen}
                    onMenu={!readOnly && usage.trigger ? onMenu : undefined}
                />
            ))}
            {hidden > 0 && (
                <text x={USAGE_SQUARE_X + 44} y={visible.length * AGENT_USAGE_ROW_PITCH + 24} textAnchor="end" fill={NODE_TEXT_COLOR} opacity={0.7} fontSize="12px" fontFamily="GilmerRegular" dominantBaseline="middle">
                    {`+${hidden} more`}
                </text>
            )}
            {onAddTrigger && rows > 0 && (
                <path
                    d={`M ${SENDER_TRUNK_X} ${tileY} V ${circleOffset + 24}`}
                    fill="none"
                    style={{ stroke: NODE_TEXT_COLOR, strokeWidth: 1.5, strokeDasharray: "2 4" }}
                />
            )}
            {onAddTrigger && (
                <EdgeAddButton
                    testId={`durable-agent-add-event-trigger-${sanitizeId(channel)}`}
                    anchorX={rows > 0 ? SENDER_TRUNK_X : circleEdgeX}
                    y={tileY}
                    side="left"
                    label="Add Trigger"
                    title={`Add an endpoint that sends data on ${channel} to a running instance`}
                    onClick={onAddTrigger}
                    readOnly={readOnly}
                />
            )}
        </>
    );
}

type AgentCapability = ToolData & {
    lineRange?: any;
    values?: Record<string, string>;
};

type CapabilityItem = {
    data: AgentCapability;
    kind: "tool" | "activity" | "humanTask" | "event" | "peer";
};

// Capabilities addable from the agent box's "+" affordances, each pinned to a fixed anchor.
type AddableCapability = "humanTask" | "event" | "activity" | "model";

const ADD_AFFORDANCES: {
    kind: AddableCapability;
    label: string;
    title: string;
    icon: string;
}[] = [
    { kind: "humanTask", label: "Add Human Task", title: "Add a task a person decides while the agent waits", icon: "bi-user" },
    { kind: "event", label: "Add Data Event", title: "Add a channel the agent waits on for data sent from outside", icon: "bi-import" },
    { kind: "activity", label: "Add Tool/Activity", title: "Add an activity, tool or MCP server for this agent to call", icon: "bi-task" },
    { kind: "model", label: "Configure Model", title: "Configure Model", icon: "bi-ai-model" },
];

const MODEL_AFFORDANCE_ANCHOR: NodeStyles.AffordanceAnchorName = "topRight";

function showsModelAffordance(readOnly: boolean, nodeMetadata: DurableAgentNodeMetadata | undefined): boolean {
    return !readOnly && !nodeMetadata?.model;
}

function durableBoxRows(triggerRows: number, leftSenders: number[], rightItems: number, showsTiles: boolean): DurableBoxRows {
    const tile = showsTiles ? 1 : 0;
    return { triggerRows, leftSenders, leftTiles: tile * 2, rightRows: rightItems + 1 + tile };
}

function addAffordance(kind: AddableCapability) {
    return ADD_AFFORDANCES.find((affordance) => affordance.kind === kind);
}

function affordanceIcon(kind: AddableCapability): ReactNode {
    return <Icon name={addAffordance(kind).icon} sx={{ width: 16, height: 16, fontSize: 16 }} />;
}

interface CapabilityAddTileProps {
    kind: AddableCapability;
    anchorX: number;
    y: number;
    side: "left" | "right";
    show: boolean;
    readOnly: boolean;
    onAdd: (kind: AddableCapability) => void;
}

function CapabilityAddTile({ kind, anchorX, y, side, show, readOnly, onAdd }: CapabilityAddTileProps) {
    if (!show) {
        return null;
    }
    const affordance = addAffordance(kind);
    return (
        <EdgeAddButton
            testId={`durable-agent-add-${kind}`}
            anchorX={anchorX}
            y={y}
            side={side}
            label={affordance.label}
            title={affordance.title}
            icon={affordanceIcon(kind)}
            onClick={() => onAdd(kind)}
            readOnly={readOnly}
        />
    );
}

// One menu for every capability and trigger row: rows hand it their items, and it opens upward near the bottom edge.
function useRowMenu() {
    const [rowMenu, setRowMenu] = useState<{ anchor: HTMLElement | SVGSVGElement; items: Item[] } | null>(null);
    const origin = useMemo(() => menuOrigin(rowMenu?.anchor ?? null, rowMenu?.items.length ?? 0), [rowMenu]);
    const close = () => setRowMenu(null);
    const openWith = (items: Item[]): RowMenuOpener => (event) => {
        event.stopPropagation();
        setRowMenu({ anchor: event.currentTarget, items: items.map((item) => ({ ...item, onClick: () => { close(); item.onClick(); } })) });
    };
    const popover = (
        <Popover
            open={rowMenu !== null}
            anchorEl={rowMenu?.anchor}
            anchorOrigin={origin}
            transformOrigin={origin}
            handleClose={close}
            sx={{ padding: 0, borderRadius: 0 }}
        >
            <Menu>
                {rowMenu?.items.map((item) => <MenuItem key={item.id} item={item} />)}
            </Menu>
        </Popover>
    );
    return { openWith, popover };
}

function ModelProviderLabel({ name, readOnly, onClick }: { name?: string; readOnly: boolean; onClick: () => void }) {
    const fullName = getModelProviderDisplayName(name);
    if (!fullName) {
        return null;
    }
    return (
        <text
            x="110"
            y="28"
            textAnchor="start"
            fill={NODE_TEXT_COLOR}
            fontSize="14px"
            fontFamily="GilmerRegular"
            dominantBaseline="middle"
            onClick={onClick}
            css={css`
                cursor: ${readOnly ? "default" : "pointer"};
                transition: fill 0.4s ease-out;
                &:hover {
                    fill: ${readOnly ? NODE_TEXT_COLOR : NODE_BORDER_SELECTED_COLOR};
                }
            `}
        >
            {fullName.length > 20 ? `${fullName.slice(0, 20)}...` : fullName}
            <title>{fullName}</title>
        </text>
    );
}

// The agent box stands for the agent whichever call draws it (`run` or `runWithId`), so it always
// takes the agent's icon rather than the colour the call's own kind has in the palette.
const AGENT_BOX_ICON_KIND = "DURABLE_AGENT_RUN";

export function DurableAgentRunNodeWidget(props: DurableAgentRunNodeWidgetProps) {
    const { model, engine, onClick } = props;
    const { onNodeSelect, goToSource, onDeleteNode, removeBreakpoint, addBreakpoint, agentNode, readOnly, selectedNodeId, openView } =
        useDiagramContext();

    const isSelected = selectedNodeId === model.node.id;

    // Reference mode: the box renders at a run() call site. The agent's configuration is
    // owned by its declaration, so editing affordances are hidden and clicks navigate to
    // the agent's own model instead of opening the configuration form.
    const isAgentReference = agentNode?.durableAgentReference === true;

    const [isBoxHovered, setIsBoxHovered] = useState(false);
    const [isOpenAgentHovered, setIsOpenAgentHovered] = useState(false);
    const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
    const [menuButtonElement, setMenuButtonElement] = useState<HTMLElement | null>(null);

    const isMenuOpen = menuPos !== null;
    const { openWith: openRowMenu, popover: rowMenuPopover } = useRowMenu();

    const getMenuPos = (el: HTMLElement): { top: number; left: number } => {
        const rect = el.getBoundingClientRect();
        return { top: rect.bottom, left: rect.left };
    };

    useEffect(() => {
        if (!isMenuOpen || !menuButtonElement) return;
        const handle = engine.getModel().registerListener({
            offsetUpdated: () => setMenuPos(getMenuPos(menuButtonElement)),
            zoomUpdated: () => setMenuPos(getMenuPos(menuButtonElement)),
        });
        return () => handle.deregister();
    }, [isMenuOpen, menuButtonElement]);

    useEffect(() => {
        if (!isMenuOpen) return;
        const handleClickOutside = () => setMenuPos(null);
        const timer = setTimeout(() => document.addEventListener("mousedown", handleClickOutside), 0);
        return () => {
            clearTimeout(timer);
            document.removeEventListener("mousedown", handleClickOutside);
        };
    }, [isMenuOpen]);

    const hasBreakpoint = model.hasBreakpoint();
    const isActiveBreakpoint = model.isActiveBreakpoint();

    useEffect(() => {
        if (model.node.suggested) {
            model.setAroundLinksDisabled(model.node.suggested === true);
        }
    }, [model.node.suggested]);

    const handleOnClick = (event: React.MouseEvent<HTMLDivElement>) => {
        if (readOnly) {
            return;
        }
        if (event.metaKey) {
            onGoToSource();
            return;
        }
        // In a caller's flow the box is the run statement, so clicking it opens that statement's
        // form — the way every other node behaves. Jumping to the agent's own diagram stays on the
        // "Open agent" affordance, which is the only one that says it navigates.
        onNodeClick();
    };

    const handleOpenAgent = (event: React.SyntheticEvent) => {
        event.stopPropagation();
        agentNode?.onGoToAgent?.(model.node);
    };

    const onNodeClick = () => {
        onClick && onClick(model.node);
        onNodeSelect && onNodeSelect(model.node);
        setMenuPos(null);
    };

    const onGoToSource = () => {
        goToSource && goToSource(model.node);
        setMenuPos(null);
    };

    const deleteNode = () => {
        onDeleteNode && onDeleteNode(model.node);
        setMenuPos(null);
    };

    const onAddBreakpoint = () => {
        addBreakpoint && addBreakpoint(model.node);
        setMenuPos(null);
    };

    const onRemoveBreakpoint = () => {
        removeBreakpoint && removeBreakpoint(model.node);
        setMenuPos(null);
    };

    // Only reachable from the owner-mode box below — reference mode returns its own
    // simplified box before any of these handlers can be wired up.
    const onModelEditClick = () => {
        if (readOnly) {
            return;
        }
        agentNode?.onModelSelect?.(model.node);
        setMenuPos(null);
    };

    // Whether a capability is gated by a review before the agent may run it. 0.10 declares a policy
    // where 0.9 carried a flag, so the predicate reads the policy and falls back to the flag.
    const isApprovalGated = (item: CapabilityItem) =>
        isCapabilityApprovalGated((item.data as any)?.values);

    const isPending = (item: CapabilityItem) => Boolean((item.data as any)?.pending);

    const editCapability = (item: CapabilityItem) => agentNode?.onEditCapability?.(model.node, { ...item.data, type: item.kind });

    const onCapabilityClick = (item: CapabilityItem) => (event: React.MouseEvent<SVGGElement>) => {
        // A double-click's second click belongs to whatever was here first, e.g. a removed capability.
        if (readOnly || isPending(item) || event.detail > 1) {
            return;
        }
        editCapability(item);
    };

    const flowOpener = (item: CapabilityItem): (() => void) | undefined => {
        if (readOnly || !agentNode?.goToTool || (item.kind !== "tool" && item.kind !== "activity")) {
            return undefined;
        }
        const functionName = item.data.values?.[item.kind] ?? item.data.name;
        return () => agentNode.goToTool({ name: functionName } as ToolData, model.node);
    };

    const capabilityMenu = (item: CapabilityItem): RowMenuOpener => {
        const openFlow = flowOpener(item);
        return openRowMenu([
            ...(item.kind !== "tool" ? [{ id: "edit", label: "Edit", onClick: () => editCapability(item) }] : []),
            ...(openFlow ? [{ id: "view", label: "View", onClick: openFlow }] : []),
            ...(agentNode?.onDeleteCapability ? [{
                id: "delete",
                label: "Delete",
                onClick: () => agentNode.onDeleteCapability(model.node, { ...item.data, type: item.kind }),
            }] : []),
        ]);
    };

    const triggerMenu = (usage: AgentUsage): RowMenuOpener => openRowMenu([{
        id: "deleteTrigger",
        label: `Delete ${triggerScopeNoun(usage.trigger?.scope)}`,
        onClick: () => agentNode.onDeleteTrigger(usage, model.node),
    }]);
    const rowTriggerMenu = agentNode?.onDeleteTrigger && !isAgentReference ? triggerMenu : undefined;

    const startAdding = (kind: AddableCapability) => {
        if (readOnly) {
            return;
        }
        switch (kind) {
            case "humanTask":
                agentNode?.onAddHumanTask?.(model.node);
                break;
            case "event":
                agentNode?.onAddEvent?.(model.node);
                break;
            case "activity":
                agentNode?.onAddActivity?.(model.node);
                break;
            case "model":
                agentNode?.onModelSelect?.(model.node);
                break;
        }
    };

    const handleOnMenuClick = (event: React.MouseEvent<HTMLElement | SVGSVGElement>) => {
        if (readOnly) {
            return;
        }
        event.stopPropagation();
        const target = menuButtonElement || (event.currentTarget as HTMLElement);
        setMenuPos(getMenuPos(target));
    };

    const handleOnContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
        event.preventDefault();
        const target = menuButtonElement || event.currentTarget;
        setMenuPos(getMenuPos(target as HTMLElement));
    };

    const disabled = model.node.suggested;
    const isDraft = model.node.metadata?.draft === true;
    const nodeMetadata = model?.node?.metadata?.data as DurableAgentNodeMetadata | undefined;
    const enteringUsages = enteringUsagesOf(nodeMetadata);
    // The big agent visualization is rendered only for the synthetic agent-box node
    // (metadata.data.agentBox) or the draft placeholder; the in-chain buildAndRun
    // statement renders as a compact node like the other register statements.
    const isAgentBox = nodeMetadata?.agentBox === true;

    const menuItems: Item[] = [
        {
            id: "edit",
            label: "Edit",
            onClick: () => onNodeClick(),
        },
        { id: "goToSource", label: "Source", onClick: () => onGoToSource() },
        { id: "delete", label: "Delete", onClick: () => deleteNode() },
        ...(isAgentBox && isAgentReference && agentNode?.onGoToAgent ? [{
            id: "goToAgent",
            label: "Open Agent",
            onClick: () => { agentNode.onGoToAgent!(model.node); setMenuPos(null); },
        }] : []),
    ];
    const nodeTitle = nodeMetadata?.agentName || model.node.metadata?.label || "Durable Agentic Workflow";
    const hasError = nodeHasError(model.node);
    const nodeModelIconUrl = nodeMetadata?.model?.path;

    const sanitizedAgent = nodeMetadata?.agent ? sanitizeAgentData(nodeMetadata.agent) : undefined;

    // Capability circles rendered on the right side: AI tools and activities (below the model circle).
    const rightItems: CapabilityItem[] = [
        ...(nodeMetadata?.tools || []).map((tool: ToolData): CapabilityItem => ({ data: tool, kind: "tool" })),
        ...(nodeMetadata?.activities || []).map((activity: AgentCapability): CapabilityItem => ({ data: activity, kind: "activity" })),
        // A peer is another agentic workflow this one delegates to, so it hangs off the same side
        // as everything else the model can invoke.
        ...(nodeMetadata?.peers || []).map((peer: AgentCapability): CapabilityItem => ({ data: peer, kind: "peer" })),
    ];

    const declaredHumanTasks: AgentCapability[] = nodeMetadata?.humanTasks || [];
    const declaredEvents: AgentCapability[] = nodeMetadata?.events || [];
    const leftItems: CapabilityItem[] = [
        ...declaredHumanTasks.map((humanTask: AgentCapability): CapabilityItem => ({ data: humanTask, kind: "humanTask" })),
        ...declaredEvents.map((event: AgentCapability): CapabilityItem => ({ data: event, kind: "event" })),
    ];

    const triggerHost = durableTriggerHost(agentNode, isAgentReference, readOnly, model.node);
    const usages = getDurableAgentUsages(model.node);
    const usageColumn = durableUsageColumn(durableRunUsages(usages), triggerHost.canAddTrigger);
    const sendersOf = (item: CapabilityItem): AgentUsage[] => (item.kind === "event" ? durableChannelSenders(usages, item.data.name) : []);
    const eventTriggerHost = durableEventTriggerHost(agentNode, isAgentReference, readOnly, model.node);
    const leftSenders = durableLeftSenders(declaredHumanTasks.length, declaredEvents, usages, eventTriggerHost.offered);
    const senderShift = durableHasSenders(declaredEvents, usages) ? DURABLE_SENDER_COLUMN_WIDTH : 0;
    const columnShift = usageColumn.shift + senderShift;
    const leftSvgWidth = LEFT_SVG_WIDTH + columnShift;
    const rows = durableBoxRows(usageColumn.triggerRows, leftSenders, rightItems.length, !isAgentReference);
    const showsLeftColumn = rows.triggerRows + rows.leftSenders.length + rows.leftTiles > 0;

    const containerHeight = durableAgentBoxHeight(rows);
    const footerTileY = (indexFromBottom: number) => durableBottomTileY(containerHeight, indexFromBottom);

    // Vertical offset of a capability row; row 0 aligns with the model circle.
    const rowOffsetY = (row: number) =>
        row === 0 ? 0 : row * (NODE_HEIGHT + AGENT_NODE_TOOL_GAP) + AGENT_NODE_TOOL_SECTION_GAP;

    const sideSvgWidth = NODE_GAP_X + NODE_HEIGHT + LABEL_HEIGHT + LABEL_WIDTH + 10;
    const openUsage = (usage: AgentUsage) => openView?.({ documentUri: usage.documentUri, position: usage.position });

    const renderCapabilityIcon = (item: CapabilityItem) => {
        if (item.kind === "peer") {
            return <NodeIcon type="DURABLE_AGENT_RUN" size={24} />;
        }
        // The three declared capability kinds are the same things the node palette lists, so they are
        // drawn through NodeIcon: one source for both the glyph and its colour, which is what keeps a
        // registered activity, human task or data event reading the same here as in the palette.
        if (item.kind === "activity") {
            return <NodeIcon type="ACTIVITY_CALL" size={24} />;
        }
        if (item.kind === "humanTask") {
            // The clock badge marks a configured deadline: the task times out and the agent
            // is told, so reviewers can spot time-bound tasks at a glance.
            const hasDeadline = !!(item.data as any)?.values?.timeout;
            return (
                <div style={{ position: "relative", display: "flex" }}>
                    <NodeIcon type="HUMAN_TASK" size={24} />
                    {hasDeadline && (
                        <Icon
                            name="bi-clock"
                            sx={{ fontSize: "11px", position: "absolute", right: "-4px", bottom: "-2px" }}
                        />
                    )}
                </div>
            );
        }
        if (item.kind === "event") {
            // Receiver icon: data arriving from outside. (The clock badge is reserved for
            // capabilities with a configured deadline.)
            return <NodeIcon type="WAIT_DATA" size={24} />;
        }
        if ((item.data as any).mcp) {
            return <Icon name="bi-mcp" sx={{ width: 24, height: 24, fontSize: 24 }} />;
        }
        if (item.data.path) {
            return (
                <ConnectorIcon
                    url={item.data.path}
                    style={{ width: 24, height: 24, fontSize: 24 }}
                    fallbackIcon={<Icon name="bi-function" sx={{ fontSize: "24px" }} />}
                    codedata={model.node?.codedata}
                />
            );
        }
        return <Icon name="bi-function" sx={{ fontSize: "24px" }} />;
    };

    const menuPortal = isMenuOpen && menuPos && createPortal(
        <div
            style={{
                position: "fixed",
                top: menuPos.top,
                left: menuPos.left,
                zIndex: 1300,
                boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
                borderRadius: 0,
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
        >
            <Menu>
                <>
                    {menuItems.map((item) => (
                        <MenuItem key={item.id} item={item} />
                    ))}
                    <BreakpointMenu
                        hasBreakpoint={hasBreakpoint}
                        onAddBreakpoint={onAddBreakpoint}
                        onRemoveBreakpoint={onRemoveBreakpoint}
                    />
                </>
            </Menu>
        </div>,
        document.body
    );

    // Draft placeholder: the enclosing function has no buildAndRun statement yet. Render a
    // dashed empty-state box (no model/capability circles) whose click routes through the
    // normal onClick/onNodeSelect path — the node's codedata already carries isNew and the
    // insertion line range, so the default edit path opens the buildAndRun creation form.
    if (isDraft) {
        return (
            <NodeStyles.Node data-testid="durable-agent-run-draft-node" readOnly={readOnly}>
                <NodeStyles.Box
                    disabled={true}
                    hovered={isBoxHovered}
                    hasError={hasError}
                    readOnly={readOnly}
                    isActiveBreakpoint={isActiveBreakpoint}
                    isSelected={isSelected}
                    onMouseEnter={() => setIsBoxHovered(true)}
                    onMouseLeave={() => setIsBoxHovered(false)}
                    onClick={handleOnClick}
                    title={model.node.metadata?.label || "Define Durable Agentic Workflow"}
                >
                    <NodeStyles.TopPortWidget port={model.getPort("in")!} engine={engine} />
                    <NodeStyles.Column style={{ height: `${model.node.viewState?.ch}px` }}>
                        <NodeStyles.Row readOnly={readOnly}>
                            <NodeStyles.Icon>
                                <NodeIcon type={model.node.codedata.node} size={24} />
                            </NodeStyles.Icon>
                            <NodeStyles.Header>
                                <NodeStyles.Title>
                                    {model.node.metadata?.label || "Define Durable Agentic Workflow"}
                                </NodeStyles.Title>
                            </NodeStyles.Header>
                        </NodeStyles.Row>
                        {model.node.metadata?.description && (
                            <NodeStyles.InstructionsRow readOnly={readOnly}>
                                <NodeStyles.InstructionsPlaceholder>
                                    {model.node.metadata.description}
                                </NodeStyles.InstructionsPlaceholder>
                            </NodeStyles.InstructionsRow>
                        )}
                    </NodeStyles.Column>
                    <NodeStyles.BottomPortWidget port={model.getPort("out")!} engine={engine} />
                </NodeStyles.Box>
            </NodeStyles.Node>
        );
    }

    // In-chain buildAndRun statement ("Build Agent"): compact node styled like the other
    // register statements — title from the label, the agent identifier as the second line.
    if (!isAgentBox) {
        return (
            <NodeStyles.Node data-testid="durable-agent-run-compact-node" readOnly={readOnly}>
                <NodeStyles.Box
                    disabled={disabled}
                    hovered={isBoxHovered}
                    hasError={hasError}
                    readOnly={readOnly}
                    isActiveBreakpoint={isActiveBreakpoint}
                    isSelected={isSelected}
                    onMouseEnter={() => setIsBoxHovered(true)}
                    onMouseLeave={() => setIsBoxHovered(false)}
                    onContextMenu={!readOnly ? handleOnContextMenu : undefined}
                >
                    {hasBreakpoint && (
                        <div
                            data-testid={isActiveBreakpoint ? "breakpoint-indicator-diagram-active" : "breakpoint-indicator-diagram"}
                            style={{
                                position: "absolute",
                                left: -5,
                                width: 15,
                                height: 15,
                                borderRadius: "50%",
                                backgroundColor: "red",
                                zIndex: 2,
                            }}
                        />
                    )}
                    <NodeStyles.TopPortWidget port={model.getPort("in")!} engine={engine} />
                    <NodeStyles.Row readOnly={readOnly}>
                        <NodeStyles.Icon onClick={handleOnClick}>
                            <NodeIcon type={model.node.codedata.node} size={24} />
                        </NodeStyles.Icon>
                        <NodeStyles.Row readOnly={readOnly}>
                            <NodeStyles.Header onClick={handleOnClick}>
                                <NodeStyles.Title>{model.node.metadata?.label || "Build Agent"}</NodeStyles.Title>
                                <NodeStyles.Description>
                                    {(nodeMetadata?.agentName || model.node.metadata?.description) as ReactNode}
                                </NodeStyles.Description>
                            </NodeStyles.Header>
                            <NodeStyles.ActionButtonGroup>
                                {hasError && <DiagnosticsPopUp node={model.node} engine={engine} />}
                                <NodeStyles.MenuButton
                                    ref={setMenuButtonElement}
                                    buttonSx={readOnly ? { cursor: "not-allowed" } : {}}
                                    appearance="icon"
                                    onClick={handleOnMenuClick}
                                >
                                    <MoreVertIcon />
                                </NodeStyles.MenuButton>
                            </NodeStyles.ActionButtonGroup>
                        </NodeStyles.Row>
                        {menuPortal}
                    </NodeStyles.Row>
                    <NodeStyles.BottomPortWidget port={model.getPort("out")!} engine={engine} />
                </NodeStyles.Box>
            </NodeStyles.Node>
        );
    }

    // Reference mode: capability circles and role/instructions here only ever re-did the single
    // "go to agent" navigation (same over-inflated pattern AgentCallNode had), so the box collapses
    // to a title/description plus one reference row. The full capability detail lives in the
    // property panel that Edit opens.
    if (isAgentReference) {
        return (
            <NodeStyles.Node data-testid="durable-agent-run-node" readOnly={readOnly}>
                <NodeStyles.Box
                    disabled={disabled}
                    hovered={isBoxHovered && !isOpenAgentHovered}
                    hasError={hasError}
                    readOnly={readOnly}
                    isActiveBreakpoint={isActiveBreakpoint}
                    isSelected={isSelected}
                    onMouseEnter={() => setIsBoxHovered(true)}
                    onMouseLeave={() => setIsBoxHovered(false)}
                    onClick={!readOnly ? handleOnClick : undefined}
                    onContextMenu={!readOnly ? handleOnContextMenu : undefined}
                    title="Configure Run"
                >
                    {hasBreakpoint && (
                        <div
                            data-testid={isActiveBreakpoint ? "breakpoint-indicator-diagram-active" : "breakpoint-indicator-diagram"}
                            style={{
                                position: "absolute",
                                left: -5,
                                width: 15,
                                height: 15,
                                borderRadius: "50%",
                                backgroundColor: "red",
                                zIndex: 2,
                            }}
                        />
                    )}
                    <NodeStyles.TopPortWidget port={model.getPort("in")!} engine={engine} />
                    <NodeStyles.Column style={{ height: "auto", paddingBottom: "12px" }}>
                        <NodeStyles.Row readOnly={readOnly}>
                            <NodeStyles.IconBox onClick={handleOnClick}>
                                <NodeIcon type={AGENT_BOX_ICON_KIND} size={24} />
                                <NodeStyles.RunBadge>
                                    <Icon name="bi-play" iconSx={{ fontSize: "20px" }} sx={{ color: "var(--vscode-charts-green)", display: "flex", justifyContent: "center", alignItems: "center" }} />
                                </NodeStyles.RunBadge>
                            </NodeStyles.IconBox>
                            <NodeStyles.Row readOnly={readOnly}>
                                <NodeStyles.Header onClick={handleOnClick}>
                                    {/* `run` or `runWithId`: both are drawn as this box. The title names the method
                                        from the node kind, since a run box's symbol is the LS's internal
                                        `buildAndRunAgent`. */}
                                    <NodeStyles.Title>
                                        durable agent : {model.node.codedata.node === "DURABLE_AGENT_RUN_WITH_ID" ? "runWithId" : "run"}
                                    </NodeStyles.Title>
                                    <NodeStyles.Description>
                                        {getResultVariableName(model.node)}
                                    </NodeStyles.Description>
                                </NodeStyles.Header>
                                <NodeStyles.ActionButtonGroup>
                                    {hasError && <DiagnosticsPopUp node={model.node} engine={engine} />}
                                    <NodeStyles.MenuButton
                                        ref={setMenuButtonElement}
                                        buttonSx={readOnly ? { cursor: "not-allowed" } : {}}
                                        appearance="icon"
                                        onClick={handleOnMenuClick}
                                    >
                                        <MoreVertIcon />
                                    </NodeStyles.MenuButton>
                                </NodeStyles.ActionButtonGroup>
                            </NodeStyles.Row>
                            {menuPortal}
                        </NodeStyles.Row>

                        <AgentReferenceRow
                            label={nodeTitle}
                            clickable={Boolean(agentNode?.onGoToAgent)}
                            onOpen={handleOpenAgent}
                            onButtonHoverChange={setIsOpenAgentHovered}
                        />
                    </NodeStyles.Column>
                    <NodeStyles.BottomPortWidget port={model.getPort("out")!} engine={engine} />
                </NodeStyles.Box>
            </NodeStyles.Node>
        );
    }

    return (
        <NodeStyles.Node data-testid="durable-agent-run-node" readOnly={readOnly}>
            {showsLeftColumn && (
                <svg
                    width={sideSvgWidth + columnShift}
                    height={model.node.viewState?.ch}
                    viewBox={`0 0 ${leftSvgWidth} ${containerHeight}`}
                    style={{ marginRight: "-10px", position: "relative", zIndex: 1 }}
                >
                    <g transform={`translate(${senderShift}, 0)`}>
                        <UsageRows
                            column={usageColumn}
                            boxEdgeX={LEFT_SVG_WIDTH + usageColumn.shift}
                            codedata={model.node.codedata}
                            markerId={`${model.node.id}-arrow-head-usage`}
                            readOnly={readOnly}
                            entering={enteringUsages}
                            onOpen={openUsage}
                            onAddTrigger={triggerHost.onAddTrigger}
                            onMenu={rowTriggerMenu}
                        />
                    </g>
                    {leftItems.map((item: CapabilityItem, index: number) => {
                        if (rows.leftSenders[index] === 0) {
                            return null;
                        }
                        return (
                            <g key={`senders-${item.data.name}`} transform={`translate(0, ${durableLeftCircleTop(rows, index, containerHeight)})`}>
                                <ChannelSenders
                                    channel={item.data.name}
                                    senders={sendersOf(item)}
                                    circleOffset={durableSlotCircleOffset(rows.leftSenders[index])}
                                    circleEdgeX={columnShift + LEFT_CIRCLE_EDGE_X}
                                    codedata={model.node.codedata}
                                    markerId={`${model.node.id}-arrow-head-usage`}
                                    entering={enteringUsages}
                                    readOnly={readOnly}
                                    onOpen={openUsage}
                                    onAddTrigger={eventTriggerHost.addFor(item)}
                                    onMenu={rowTriggerMenu}
                                />
                            </g>
                        );
                    })}
                    <CapabilityAddTile kind="humanTask" anchorX={leftSvgWidth} y={footerTileY(1)} side="left" show={!isAgentReference} readOnly={readOnly} onAdd={startAdding} />
                    <CapabilityAddTile kind="event" anchorX={leftSvgWidth} y={footerTileY(0)} side="left" show={!isAgentReference} readOnly={readOnly} onAdd={startAdding} />
                    {/* circles for human tasks and events under the triggers — dotted arrows point into the agent box */}
                    {leftItems.map((item: CapabilityItem, index: number) => {
                        const itemName = item.data.name;
                        const hasSenders = rows.leftSenders[index] > 0;
                        const top = durableLeftCircleTop(rows, index, containerHeight) + durableSlotCircleOffset(rows.leftSenders[index]);
                        const hasMenu = !readOnly && !isPending(item);
                        const hitX = hasSenders ? 196 : 0;
                        return (
                            <g key={`${item.kind}-${itemName}-${index}`} transform={`translate(${columnShift}, ${top})`} opacity={isPending(item) ? 0.55 : undefined}>
                                {/* The circle and its label are one target; a captioned circle's target reaches down to the caption. */}
                                <g onClick={readOnly ? undefined : onCapabilityClick(item)} css={[capabilityHitStyle(!readOnly && !isPending(item)), rowMenuReveal]}>
                                    <rect x={hitX} y="2" width={243 - hitX} height={hasSenders ? 64 : 44} fill="transparent" style={{ pointerEvents: "all" }} />
                                    <circle
                                        data-testid={`durable-agent-capability-${item.kind}-${sanitizeId(itemName)}`}
                                        className="capability-circle"
                                        cx="220"
                                        cy="24"
                                        r="22"
                                        fill={NODE_BG_COLOR}
                                        stroke={NODE_BORDER_COLOR}
                                        strokeWidth={1.5}
                                        strokeDasharray={disabled ? "5 5" : "none"}
                                        opacity={disabled ? 0.7 : 1}
                                    >
                                        <title>{itemName}</title>
                                    </circle>

                                    <foreignObject
                                        x="208"
                                        y="12"
                                        width="44"
                                        height="44"
                                        fill={NODE_TEXT_COLOR}
                                        style={{ pointerEvents: "none" }}
                                    >
                                        <div className="connector-icon">{renderCapabilityIcon(item)}</div>
                                    </foreignObject>

                                    {/* Senders occupy the circle's left, so a channel they feed carries its name underneath. */}
                                    <text
                                        className="capability-label"
                                        x={hasSenders ? 220 : 190}
                                        y={hasSenders ? 58 : 28}
                                        textAnchor={hasSenders ? "middle" : "end"}
                                        fill={NODE_TEXT_COLOR}
                                        fontSize={hasSenders ? "12px" : "14px"}
                                        fontFamily="GilmerRegular"
                                        dominantBaseline="middle"
                                        style={hasSenders ? { paintOrder: "stroke", stroke: CANVAS_BG_COLOR, strokeWidth: 6, strokeLinejoin: "round" } : undefined}
                                    >
                                        {itemName.length > 20 ? `${itemName.slice(0, 20)}...` : itemName}
                                        <title>{itemName}</title>
                                    </text>
                                    {/* A captioned circle has its menu at the top-right; otherwise it sits before the label. */}
                                    {hasMenu && hasSenders && (
                                        <foreignObject x={232} y={-8} width={ROW_MENU_SIZE} height={ROW_MENU_SIZE}>
                                            <RowMenuButton onOpen={capabilityMenu(item)} />
                                        </foreignObject>
                                    )}
                                    {hasMenu && !hasSenders && (
                                        <MenuBeforeLabels y={12} size={ROW_MENU_SIZE}>
                                            <RowMenuButton onOpen={capabilityMenu(item)} />
                                        </MenuBeforeLabels>
                                    )}
                                </g>

                                <line
                                    x1="243"
                                    y1="25"
                                    x2={LEFT_SVG_WIDTH}
                                    y2="25"
                                    style={{
                                        stroke: NODE_TEXT_COLOR,
                                        strokeWidth: 1.5,
                                        markerEnd: `url(#${model.node.id}-arrow-head-left-item-${item.kind}-${sanitizeId(itemName)})`,
                                        strokeDasharray: "6 6",
                                    }}
                                />
                            </g>
                        );
                    })}

                    <defs>
                        <marker id={`${model.node.id}-arrow-head-usage`} markerWidth="4" markerHeight="4" refX="3" refY="2" viewBox="0 0 4 4" orient="auto">
                            <polygon points="0,4 0,0 4,2" fill={NODE_TEXT_COLOR}></polygon>
                        </marker>
                        {leftItems.map((item: CapabilityItem, index: number) => (
                            <marker
                                key={`${item.kind}-${item.data.name}-${index}`}
                                id={`${model.node.id}-arrow-head-left-item-${item.kind}-${sanitizeId(item.data.name)}`}
                                markerWidth="4"
                                markerHeight="4"
                                refX="3"
                                refY="2"
                                viewBox="0 0 4 4"
                                orient="auto"
                            >
                                <polygon points="0,4 0,0 4,2" fill={NODE_TEXT_COLOR}></polygon>
                            </marker>
                        ))}
                    </defs>
                </svg>
            )}
            <NodeStyles.Box
                disabled={disabled}
                hovered={isBoxHovered}
                hasError={hasError}
                readOnly={readOnly}
                isActiveBreakpoint={isActiveBreakpoint}
                isSelected={isSelected}
                onMouseEnter={() => setIsBoxHovered(true)}
                onMouseLeave={() => setIsBoxHovered(false)}
                onClick={!readOnly ? handleOnClick : undefined}
                onContextMenu={!readOnly ? handleOnContextMenu : undefined}
                title="Configure Agent"
                style={{ cursor: readOnly ? "default" : "pointer" }}
            >
                {hasBreakpoint && (
                    <div
                        data-testid={isActiveBreakpoint ? "breakpoint-indicator-diagram-active" : "breakpoint-indicator-diagram"}
                        style={{
                            position: "absolute",
                            left: -5,
                            width: 15,
                            height: 15,
                            borderRadius: "50%",
                            backgroundColor: "red",
                            zIndex: 2,
                        }}
                    />
                )}
                <NodeStyles.TopPortWidget port={model.getPort("in")!} engine={engine} />
                <NodeStyles.Column style={{ height: `${model.node.viewState?.ch}px` }}>
                    <NodeStyles.Row readOnly={readOnly}>
                        <NodeStyles.Icon>
                            <DurableAgentIcon size={24} />
                        </NodeStyles.Icon>
                        <NodeStyles.Row readOnly={readOnly}>
                            <NodeStyles.Header>
                                <NodeStyles.Title>Durable Agent</NodeStyles.Title>
                                <NodeStyles.Description>{nodeTitle}</NodeStyles.Description>
                            </NodeStyles.Header>
                            <NodeStyles.ActionButtonGroup onClick={(event: React.MouseEvent) => event.stopPropagation()}>
                                {hasError && <DiagnosticsPopUp node={model.node} engine={engine} />}
                                <NodeStyles.MenuButton
                                    ref={setMenuButtonElement}
                                    buttonSx={readOnly ? { cursor: "not-allowed" } : {}}
                                    appearance="icon"
                                    onClick={handleOnMenuClick}
                                >
                                    <MoreVertIcon />
                                </NodeStyles.MenuButton>
                            </NodeStyles.ActionButtonGroup>
                        </NodeStyles.Row>
                        {menuPortal}
                    </NodeStyles.Row>
                    <NodeStyles.Divider />

                    {
                        sanitizedAgent?.role ? (
                            <NodeStyles.Row readOnly={readOnly}>
                                <MarkdownWithTooltip
                                    text={sanitizedAgent.role}
                                    Styled={NodeStyles.Role}
                                    TooltipStyled={NodeStyles.TooltipMarkdown}
                                    containerSx={{ display: "block", width: "100%" }}
                                />
                            </NodeStyles.Row>
                        ) : (
                            <NodeStyles.Row readOnly={readOnly}>
                                <NodeStyles.RolePlaceholder>Define agent's role</NodeStyles.RolePlaceholder>
                            </NodeStyles.Row>
                        )
                    }

                    {
                        sanitizedAgent?.instructions ? (
                            <NodeStyles.InstructionsRow readOnly={readOnly}>
                                <MarkdownWithTooltip
                                    text={sanitizedAgent.instructions}
                                    Styled={NodeStyles.Instructions}
                                    TooltipStyled={NodeStyles.TooltipMarkdown}
                                    containerSx={{ display: "block", width: "100%", height: "100%" }}
                                />
                            </NodeStyles.InstructionsRow>
                        ) : (
                            <NodeStyles.InstructionsRow readOnly={readOnly}>
                                <NodeStyles.InstructionsPlaceholder>
                                    Provide specific instructions on how the agent should behave.
                                </NodeStyles.InstructionsPlaceholder>
                            </NodeStyles.InstructionsRow>
                        )
                    }
                </NodeStyles.Column>
                <NodeStyles.BottomPortWidget port={model.getPort("out")!} engine={engine} />

                {showsModelAffordance(readOnly, nodeMetadata) && (
                    <NodeStyles.AffordanceButton
                        data-testid="durable-agent-affordance-model"
                        anchor={MODEL_AFFORDANCE_ANCHOR}
                        title={addAffordance("model").label}
                        onClick={(event: React.MouseEvent<HTMLElement>) => {
                            event.stopPropagation();
                            startAdding("model");
                        }}
                    >
                        {affordanceIcon("model")}
                        <NodeStyles.AffordanceBadge>+</NodeStyles.AffordanceBadge>
                    </NodeStyles.AffordanceButton>
                )}
            </NodeStyles.Box>

            <svg
                width={sideSvgWidth}
                height={model.node.viewState?.ch}
                viewBox={`0 0 300 ${containerHeight}`}
                style={{ marginLeft: "-10px", position: "relative", zIndex: 1 }}
            >
                {/* durable agent model circle */}
                <g>
                    <circle
                        cx="80"
                        cy="24"
                        r="22"
                        fill={NODE_BG_COLOR}
                        stroke={NODE_BORDER_COLOR}
                        strokeWidth={1.5}
                        strokeDasharray={disabled ? "5 5" : "none"}
                        opacity={disabled ? 0.7 : 1}
                        onClick={onModelEditClick}
                        css={css`
                            cursor: ${readOnly ? "default" : "pointer"};
                            transition: stroke 0.4s ease-out;
                            &:hover {
                                stroke: ${readOnly ? NODE_BORDER_COLOR : NODE_BORDER_SELECTED_COLOR};
                            }
                        `}
                    >
                        <title>{"Configure Model Provider"}</title>
                    </circle>

                    <foreignObject
                        x="68"
                        y="12"
                        width="44"
                        height="44"
                        fill={NODE_TEXT_COLOR}
                        style={{ pointerEvents: "none" }}
                    >
                        <AIModelIcon
                            type={nodeMetadata?.model?.type}
                            iconUrl={nodeModelIconUrl}
                            fallback={<Icon name="bi-ai-model" sx={{ fontSize: 24, width: 24, height: 24 }} />}
                        />
                    </foreignObject>

                    <ModelProviderLabel name={nodeMetadata?.model?.name} readOnly={readOnly} onClick={onModelEditClick} />

                    <line
                        x1="0"
                        y1="25"
                        x2="57"
                        y2="25"
                        style={{
                            stroke: NODE_TEXT_COLOR,
                            strokeWidth: 1.5,
                            markerEnd: `url(#${model.node.id}-arrow-head)`,
                            markerStart: `url(#${model.node.id}-diamond-start)`,
                        }}
                    />
                </g>

                <CapabilityAddTile kind="activity" anchorX={0} y={footerTileY(0)} side="right" show={!isAgentReference} readOnly={readOnly} onAdd={startAdding} />
                {/* circles for tools and activities */}
                {rightItems.map((item: CapabilityItem, index: number) => {
                    const itemName = item.data.name;
                    const clickable = !readOnly && item.kind !== "tool" && !isPending(item);
                    return (
                        <g
                            key={`${item.kind}-${itemName}-${index}`}
                            transform={`translate(0, ${rowOffsetY(index + 1)})`}
                            opacity={isPending(item) ? 0.55 : undefined}
                        >
                            {/* The circle, its badge and its label are one target: the label is the easier thing to aim at. */}
                            <g onClick={clickable ? onCapabilityClick(item) : undefined} css={[capabilityHitStyle(clickable), rowMenuReveal]}>
                                <rect x="58" y="2" width={sideSvgWidth - 58} height="44" fill="transparent" style={{ pointerEvents: "all" }} />
                                <circle
                                    data-testid={`durable-agent-capability-${item.kind}-${sanitizeId(itemName)}`}
                                    className="capability-circle"
                                    cx="80"
                                    cy="24"
                                    r="22"
                                    fill={NODE_BG_COLOR}
                                    stroke={NODE_BORDER_COLOR}
                                    strokeWidth={1.5}
                                    strokeDasharray={disabled ? "5 5" : "none"}
                                    opacity={disabled ? 0.7 : 1}
                                >
                                    <title>{itemName}</title>
                                </circle>

                                <foreignObject
                                    x="68"
                                    y="12"
                                    width="44"
                                    height="44"
                                    fill={NODE_TEXT_COLOR}
                                    style={{ pointerEvents: "none" }}
                                >
                                    <div className="connector-icon">{renderCapabilityIcon(item)}</div>
                                </foreignObject>

                                {/* The same shield the chat agent puts on a gated tool, in the same
                                    bottom-right corner it now uses — which is also the only one free
                                    here, since the remove button owns the top-right. Keyed on the
                                    declared approval policy rather than the capability kind, because a
                                    registered tool carries it too and used to render as ungated. The
                                    click mirrors the circle underneath, which a tool does not have --
                                    and neither does a read-only canvas, where the handler would be a
                                    no-op the badge still advertised with a pointer cursor. */}
                                {isApprovalGated(item) && (
                                    <ApprovalBadge
                                        background={NODE_BG_COLOR}
                                        onClick={
                                            readOnly || item.kind === "tool"
                                                ? undefined
                                                : () => onCapabilityClick(item)
                                        }
                                    />
                                )}

                                {/* HTML for the label so the menu button can sit right after text of any width. */}
                                <foreignObject x="110" y="2" width={sideSvgWidth - 110} height="44" style={{ pointerEvents: "none" }}>
                                    <CapabilityLabel>
                                        <span className="capability-label" title={itemName}>
                                            {itemName.length > 20 ? `${itemName.slice(0, 20)}...` : itemName}
                                        </span>
                                        {!readOnly && !isPending(item) && <RowMenuButton onOpen={capabilityMenu(item)} />}
                                    </CapabilityLabel>
                                </foreignObject>
                            </g>

                            <line
                                x1="0"
                                y1="25"
                                x2="57"
                                y2="25"
                                style={{
                                    stroke: NODE_TEXT_COLOR,
                                    strokeWidth: 1.5,
                                    markerEnd: `url(#${model.node.id}-arrow-head-item-${item.kind}-${sanitizeId(itemName)})`,
                                    strokeDasharray: "6 6",
                                }}
                            />
                        </g>
                    );
                })}

                <defs>
                    <marker
                        id={`${model.node.id}-arrow-head`}
                        markerWidth="4"
                        markerHeight="4"
                        refX="3"
                        refY="2"
                        viewBox="0 0 4 4"
                        orient="auto"
                    >
                        <polygon points="0,4 0,0 4,2" fill={NODE_TEXT_COLOR}></polygon>
                    </marker>

                    <marker
                        id={`${model.node.id}-diamond-start`}
                        markerWidth="8"
                        markerHeight="8"
                        refX="4.5"
                        refY="4"
                        viewBox="0 0 8 8"
                        orient="auto"
                    >
                        <circle
                            cx="4"
                            cy="4"
                            r="3"
                            fill={NODE_BG_COLOR}
                            stroke={NODE_TEXT_COLOR}
                            strokeWidth="1"
                        />
                    </marker>
                    {rightItems.map((item: CapabilityItem, index: number) => (
                        <marker
                            key={`${item.kind}-${item.data.name}-${index}`}
                            id={`${model.node.id}-arrow-head-item-${item.kind}-${sanitizeId(item.data.name)}`}
                            markerWidth="4"
                            markerHeight="4"
                            refX="3"
                            refY="2"
                            viewBox="0 0 4 4"
                            orient="auto"
                        >
                            <polygon points="0,4 0,0 4,2" fill={NODE_TEXT_COLOR}></polygon>
                        </marker>
                    ))}
                </defs>
            </svg>
            {rowMenuPopover}
        </NodeStyles.Node>
    );
}

// sanitize a string for use as an SVG/HTML id attribute
function sanitizeId(name: string): string {
    return name.replace(/[^A-Za-z0-9_-]/g, "_");
}

// sanitize agent instructions and role
// remove leading and trailing quotes
// remove suffix "string `" and prefix "`"
function stripWrappingQuotes(str: string): string {
    // Handle `string \`...\`` template format — backticks are the definitive wrapper, no further stripping needed
    if (str.startsWith('string `') && str.endsWith('`')) {
        return str.slice('string `'.length, -1);
    }
    // Only strip quotes if wrapped in a single matching pair (not multiple like """...""")
    if (
        ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'")))
        && !(str.startsWith('""') || str.startsWith("''"))
    ) {
        return str.slice(1, -1);
    }
    return str;
}

function sanitizeAgentData(data: AgentData): AgentData {
    return {
        ...data,
        role: data.role ? stripWrappingQuotes(data.role) : data.role,
        instructions: data.instructions ? stripWrappingQuotes(data.instructions) : data.instructions,
    };
}
