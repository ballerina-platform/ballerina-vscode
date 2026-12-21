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
import React, { ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import styled from "@emotion/styled";
import { DiagramEngine, PortWidget } from "@projectstorm/react-diagrams-core";
import { AgentNodeModel } from "./AgentNodeModel";
import {
    ADD_TILE_LABEL_COLOR,
    AGENT_NODE_TOOL_GAP,
    AGENT_NODE_USAGE_GAP,
    AGENT_NODE_TOOL_SECTION_GAP,
    DRAFT_NODE_BORDER_WIDTH,
    LABEL_HEIGHT,
    LABEL_WIDTH,
    NODE_BG_HOVER_COLOR,
    NODE_BORDER_COLOR,
    NODE_BORDER_ERROR_COLOR,
    NODE_BORDER_SELECTED_COLOR,
    NODE_GAP_X,
    NODE_HOVER_GLOW,
    NODE_HEIGHT,
    NODE_PADDING,
    NODE_WIDTH,
    NodeTypes,
} from "../../../resources/constants";
import { Button, Icon, ImageWithFallback, Item, Menu, MenuItem, Popover, ThemeColors } from "@wso2/ui-toolkit";
import { MoreVertIcon } from "../../../resources/icons";
import { FlowNode, ToolData } from "../../../utils/types";
import NodeIcon, { A2aIcon, A2aLogoIcon, ThemeListener } from "../../NodeIcon";
import { AIModelIcon } from "../../AIModelIcon";
import ConnectorIcon from "../../ConnectorIcon";
import { DiagnosticsPopUp } from "../../DiagnosticsPopUp";
import { nodeHasError } from "../../../utils/node";
import { css, Keyframes, keyframes } from "@emotion/react";
import { BreakpointMenu } from "../../BreakNodeMenu/BreakNodeMenu";
import {
    AgentSkillData,
    AgentToolTarget,
    canOpenAgentSkill,
    AgentUsage,
    agentUsageKey,
    getModelProviderDisplayName,
    isDefaultModelProviderExpr,
    NodeMetadata,
    isVoiceAgentService,
    resolveBrandIcon,
    resolveEntryTypeGlyph,
    resolveKindDefaultIcon,
    resolveModuleFromIconUrl,
    toIconDescriptor,
    toThemedSvgDataUri,
    triggerScopeNoun,
    VisualizerLocation,
    VOICE_AGENT_MODULE,
    ChoreoIcon,
} from "@wso2/ballerina-core";

import { flowDashAnimation, isToolTraceActive, releaseBoxHover, sanitizeAgentData, sanitizeId, toolEntryMatchesTools, usageRowFadeIn, usageRowOpacityIn } from "../agentNodeUtils";
import { MarkdownWithTooltip } from "../AgentMarkdownTooltip";
import {
    AGENT_USAGE_COLUMN_WIDTH,
    AGENT_USAGE_ROW_PITCH,
    AgentWidgetType,
    getAgentNodeContainerHeight,
    getAgentNodeLayoutHeight,
    getAgentNodeUsages,
    canRemoveAgentSkill,
    getAgentSkillLabel,
    getAgentAddToolRowTop,
    getAgentSkillRowTops,
    getVisibleAgentUsages,
    showsAddTriggerTile,
} from "../AgentWidget/agentNodeLayout";
import { useAgentNodeController } from "../AgentWidget/useAgentNodeController";
import { getAgentTraceState, matchesCallingAgent, matchesUsageEntrypoint } from "../AgentWidget/agentTraceAnimation";
import { ApprovalBadge } from "../AgentWidget/ApprovalBadge";

// No fallback: VS Code only ever sets contrastActiveBorder for HC themes, so this drops entirely elsewhere.
// The spinner on a skill that is being added, until the refreshed model has it.
const skillAddingSpin = keyframes`
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
`;

const HIGH_CONTRAST_HOVER_OUTLINE = css`
    outline: 1px dashed var(--vscode-contrastActiveBorder);
    outline-offset: 2px;
`;

// Circles can't use outline (it boxes the bounding rect, not the round shape), so their HC hover ring is a sibling <circle> instead.
const HIGH_CONTRAST_HOVER_RING_STROKE = css`
    stroke: var(--vscode-contrastActiveBorder);
    stroke-dasharray: 3 2;
`;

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
    const AGENT_NODE_BORDER_WIDTH = 1.5;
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
        border: ${(props: NodeStyleProp) => (props.disabled ? DRAFT_NODE_BORDER_WIDTH : AGENT_NODE_BORDER_WIDTH)}px;
        border-style: ${(props: NodeStyleProp) => (props.disabled ? "dashed" : "solid")};
        border-color: ${(props: NodeStyleProp) =>
            props.hasError
                ? NODE_BORDER_ERROR_COLOR
                : props.isSelected && !props.disabled
                    ? NODE_BORDER_SELECTED_COLOR
                    : props.hovered && !props.disabled && !props.readOnly
                        ? NODE_BORDER_SELECTED_COLOR
                        : NODE_BORDER_COLOR};
        ${(props: NodeStyleProp) =>
            !props.hasError && !props.disabled && (props.isSelected || (props.hovered && !props.readOnly))
                ? HIGH_CONTRAST_HOVER_OUTLINE
                : ""}
        border-radius: 10px;
        background-color: ${(props: NodeStyleProp) =>
            props?.isActiveBreakpoint
                ? ThemeColors.DEBUGGER_BREAKPOINT_BACKGROUND
                : props.hovered && !props.disabled && !props.readOnly
                    ? NODE_BG_HOVER_COLOR
                    : ThemeColors.SURFACE_DIM};
        box-shadow: ${(props: NodeStyleProp) => (props.hovered && !props.disabled && !props.readOnly ? NODE_HOVER_GLOW : "none")};
        color: ${ThemeColors.ON_SURFACE};
        transition: border-color 0.4s ease-out, background-color 0.4s ease-out, box-shadow 0.4s ease-out;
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
            fill: ${ThemeColors.ON_SURFACE};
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

    export const PackageBadge = styled.div`
        position: absolute;
        right: -7px;
        bottom: -7px;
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
        color: ${ThemeColors.ON_SURFACE};
        opacity: 0.7;
        margin-top: -2px;
    `;

    const MarkdownContent = styled.div`
        font-size: 12px;
        line-height: 1.4;
        width: 100%;

        p { margin: 0 0 0.3em 0; padding: 0; }
        p:last-child { margin-bottom: 0; }
        h1, h2, h3, h4, h5, h6 { margin: 0.4em 0 0.2em 0; padding: 0; font-weight: 600; }
        h1:first-child, h2:first-child, h3:first-child, h4:first-child, h5:first-child, h6:first-child { margin-top: 0; }
        h1, h2, h3, h4, h5, h6 { font-size: 12px; }
        ul, ol { margin: 0.3em 0; padding-left: 1.2em; }
        ul:first-child, ol:first-child { margin-top: 0; }
        ul:last-child, ol:last-child { margin-bottom: 0; }
        li { margin: 0 0 0.1em 0; }
        li:last-child { margin-bottom: 0; }
        code { background-color: rgba(127, 127, 127, 0.1); padding: 1px 3px; border-radius: 2px; font-size: 11px; }
        pre { margin: 0.3em 0; padding: 4px; background-color: rgba(127, 127, 127, 0.1); border-radius: 2px; overflow-x: auto; }
        pre:first-child { margin-top: 0; }
        pre:last-child { margin-bottom: 0; }
        pre code { background-color: transparent; padding: 0; }
        blockquote { margin: 0.3em 0; padding-left: 8px; border-left: 2px solid ${ThemeColors.OUTLINE_VARIANT}; }
        blockquote:first-child { margin-top: 0; }
        blockquote:last-child { margin-bottom: 0; }
        strong { font-weight: 600; }
        em { font-style: italic; }
        a { color: ${ThemeColors.PRIMARY}; text-decoration: none; }
        a:hover { text-decoration: underline; }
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

        p { display: inline; margin: 0; }
    `;

    export const RolePlaceholder = styled(Role)`
        color: ${ThemeColors.ON_SURFACE};
        opacity: 0.5;
        font-style: italic;
    `;

    export const Instructions = styled(MarkdownContent)`
        color: ${ThemeColors.ON_SURFACE};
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

    // Full role/instructions/description text shown in the hover tooltip, wrapped and
    // scrollable since it is not subject to the node box's fixed height.
    export const TooltipMarkdown = styled(MarkdownContent)`
        max-width: 280px;
        max-height: 320px;
        overflow-y: auto;
        white-space: normal;
        line-height: 1.5;
    `;

    export const DescriptionBlock = styled.div<{ readOnly: boolean }>`
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: 8px;
        width: 100%;
        min-height: 0;
        overflow: hidden;
        padding: 4px 0 12px;
        cursor: ${(props: { readOnly: boolean }) => (props.readOnly ? "default" : "pointer")};
        z-index: 2;
    `;

    export const AgentDescription = styled(Instructions)`
        padding: 0 4px;
    `;

    export const Divider = styled.div`
        width: 100%;
        border-top: 1px dashed ${ThemeColors.OUTLINE_VARIANT};
    `;

    export const InstructionsRow = styled.div<{ readOnly: boolean }>`
        flex: 1;
        overflow: hidden;
        align-items: flex-start;
        margin-bottom: 6px;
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

    export const MemoryStoreButton = styled(Button)`
        margin-right: 4px;
        & > vscode-button::part(control) {
            padding: 4px;
            border-radius: 4px;
            border: 1px solid transparent;
            transition: border-color 0.4s ease-out;
        }
        & > vscode-button:hover::part(control) {
            background: transparent;
            border-color: ${NODE_BORDER_SELECTED_COLOR};
            ${HIGH_CONTRAST_HOVER_OUTLINE}
        }
    `;

    export const MemoryButton = styled.div<{ readOnly: boolean }>`
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        margin: 8px 0;
        padding: 8px 0;
        border: 1px solid ${NODE_BORDER_COLOR};
        border-radius: 4px;
        background-color: transparent;
        color: ${ThemeColors.ON_SURFACE_VARIANT};
        font-size: 14px;
        font-family: "GilmerRegular";
        cursor: ${(props: { readOnly: boolean }) => (props.readOnly ? "default" : "pointer")};
        transition: border-color 0.4s ease-out;
        &:hover {
            background-color: ${ThemeColors.SURFACE_BRIGHT};
            border-color: ${(props: { readOnly: boolean }) =>
            props.readOnly ? NODE_BORDER_COLOR : NODE_BORDER_SELECTED_COLOR};
            ${(props: { readOnly: boolean }) => (props.readOnly ? "" : HIGH_CONTRAST_HOVER_OUTLINE)}
        }
    `;

    export const MemoryCard = styled.div<{ readOnly: boolean }>`
        width: 100%;
        padding: 8px 6px 8px 12px;
        border: 1px solid ${NODE_BORDER_COLOR};
        border-radius: 4px;
        background-color: transparent;
        color: ${ThemeColors.ON_SURFACE};
        cursor: ${(props: { readOnly: boolean }) => (props.readOnly ? "default" : "pointer")};
        transition: border-color 0.4s ease-out;
        &:hover:not(:has(vscode-button:hover)) {
            border-color: ${(props: { readOnly: boolean }) =>
            props.readOnly ? NODE_BORDER_COLOR : NODE_BORDER_SELECTED_COLOR};
            ${(props: { readOnly: boolean }) => (props.readOnly ? "" : HIGH_CONTRAST_HOVER_OUTLINE)}
        }
    `;

    export const MemoryContainer = styled.div`
        width: 100%;
        border-bottom: 1px dashed ${ThemeColors.OUTLINE_VARIANT};
        padding-bottom: 8px;
        z-index: 2;
    `;

    export const MemoryTitle = styled.div`
        font-size: 14px;
        font-family: "GilmerMedium";
        font-weight: bold;
        margin-bottom: 4px;
    `;

    export const MemoryMeta = styled.div`
        font-size: 12px;
        font-family: monospace;
        color: ${ThemeColors.ON_SURFACE};
        opacity: 0.7;
    `;

    export const AgentIdBadge = styled.div`
        margin-left: 2px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        cursor: default;
        position: relative;
        overflow: visible;
        z-index: 10;

        &:hover {
            opacity: 0.8;
        }
    `;

    export const AgentIdTooltip = styled.div`
        position: absolute;
        left: 50%;
        top: calc(100% + 8px);
        transform: translateX(-50%);
        padding: 6px 10px;
        background: ${ThemeColors.SURFACE_DIM};
        color: ${ThemeColors.ON_SURFACE};
        border: 1px solid ${ThemeColors.OUTLINE_VARIANT};
        border-radius: 6px;
        font-size: 11px;
        font-family: "GilmerRegular";
        white-space: nowrap;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
        pointer-events: none;
        z-index: 1000;

        &::before {
            content: "";
            position: absolute;
            bottom: 100%;
            left: 50%;
            transform: translateX(-50%);
            border: 5px solid transparent;
            border-bottom-color: ${ThemeColors.OUTLINE_VARIANT};
        }
    `;
}

interface AgentNodeWidgetProps {
    model: AgentNodeModel;
    engine: DiagramEngine;
    onClick?: (node: FlowNode) => void;
    variant?: "agent" | "typedAgent";
}

type AgentNodePresentation = {
    isTypeDefinition: boolean;
    agentWidgetType: AgentWidgetType;
    showMemory: boolean;
    showModelCircle: boolean;
    toolsReadOnly: boolean;
};

const USAGE_TEXT_RIGHT_X = 238;
// Keeps a truncated service line and the row menu before it inside the usage column.
export const USAGE_SERVICE_LABEL_MAX = 25;
const USAGE_MENU_SIZE = 24;
const USAGE_TEXT_CENTER_Y = 21;
const USAGE_LINE_GAP = 19;
const USAGE_ROW_HIT_RIGHT_X = 291;
const USAGE_ROW_HIT_HEIGHT = 48;
const USAGE_TILE_CENTER_Y = 24;
const USAGE_TIGHT_LINE_GAP = 17;
const TRY_IT_LABEL = "Try-It";
const USAGE_TRY_IT_WIDTH = 120;
const USAGE_TRY_IT_HEIGHT = 18;

// Three lines use a tighter pitch so they stay within the trigger tile's height.
function usageLineYs(lineCount: number): number[] {
    const tight = lineCount > 2;
    const center = tight ? USAGE_TILE_CENTER_Y : USAGE_TEXT_CENTER_Y;
    const gap = tight ? USAGE_TIGHT_LINE_GAP : USAGE_LINE_GAP;
    return Array.from({ length: lineCount }, (_, i) => center + (i - (lineCount - 1) / 2) * gap);
}
const TOOL_LABEL_X = 110;
const TOOL_ROW_RIGHT_X = 300;
const TOOL_MENU_SIZE = 24;
const TOOL_MENU_GAP = 6;
const NODE_EDGE_LEFT_X = 300;
const USAGE_COLUMN_RIGHT_X = 348;
const NODE_EDGE_RIGHT_X = 0;
const EDGE_ADD_DOT_R = 3;
const EDGE_ADD_LINE_END = 22;
const EDGE_ADD_PLUS_CX = 31;
const EDGE_ADD_PLUS_R = 9;
const EDGE_ADD_LABEL_GAP = 8;
const EDGE_ADD_HIT_WIDTH = 170;

// A trigger added while the diagram is open slides in; the ones already there stay still.
export const usageEnter = css`
    animation: ${usageRowFadeIn} 200ms cubic-bezier(0.23, 1, 0.32, 1) both;
    @media (prefers-reduced-motion: reduce) {
        animation-name: ${usageRowOpacityIn};
    }
`;

function ToolTargetLink({ target, openView }: { target: AgentToolTarget; openView?: (location: VisualizerLocation) => void }) {
    return (
        <span
            className="tool-target"
            title={`Open ${target.name}`}
            onClick={(event) => {
                event.stopPropagation();
                openView?.({ documentUri: target.documentUri, position: target.position });
            }}
            css={css`
                min-width: 0;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                font-family: var(--vscode-editor-font-family, monospace);
                font-size: 12px;
                color: ${ThemeColors.ON_SURFACE_VARIANT};
                cursor: pointer;
                pointer-events: all;
                &:hover {
                    color: ${ThemeColors.PRIMARY};
                    text-decoration: underline;
                }
            `}
        >
            ↗ {target.name}
        </span>
    );
}

function ToolLabel({ tool, openView, isToolActive, aiColor }: {
    tool: ToolData;
    openView?: (location: VisualizerLocation) => void;
    isToolActive?: boolean;
    aiColor?: string;
}) {
    const label = tool.label || tool.name;
    return (
        <div css={css`display: flex; flex-direction: column; min-width: 0;`}>
            <span
                className="tool-label"
                title={label === tool.name ? tool.name : `${label} (${tool.name})`}
                css={css`
                    min-width: 0;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                    color: ${isToolActive ? aiColor : ThemeColors.ON_SURFACE};
                    transition: color 0.4s ease-out;
                `}
            >
                {label}
            </span>
            {tool.targetAgent && <ToolTargetLink target={tool.targetAgent} openView={openView} />}
        </div>
    );
}

function usageDash(usage: AgentUsage): string | undefined {
    return usage.parentAgent ? "6 5" : undefined;
}

export function UsageIcon(props: { usage: AgentUsage; codedata?: FlowNode["codedata"] }) {
    const { usage, codedata } = props;
    if (usage.parentAgent) {
        return <Icon name="bi-ai-agent" sx={{ fontSize: 24, width: 24, height: 24 }} />;
    }
    const icon = toIconDescriptor(usage.icon);
    // A voice service's type carries its import alias, so it is matched on the module instead.
    const modulePart = isVoiceAgentService(usage.type, icon?.url)
        ? VOICE_AGENT_MODULE
        : usage.type?.includes(":") ? usage.type.split(":")[0] : usage.type;

    if (modulePart === "a2a") {
        return <A2aIcon size={24} />;
    }

    const typeGlyph = resolveEntryTypeGlyph(modulePart);
    if (typeGlyph) {
        return (
            <Icon
                name={typeGlyph.glyph}
                isCodicon={typeGlyph.isCodicon}
                sx={{ fontSize: 22, width: 22, height: 22 }}
                iconSx={{ fontSize: "22px" }}
            />
        );
    }

    // A themed SVG the connector ships in its trigger UI metadata wins over the brand glyph and the
    // Central package image, as it does in the artifact tree; those remain its fallback.
    const svgDataUri = toThemedSvgDataUri(icon);
    if (svgDataUri) {
        const fallback = <div><UsageIcon usage={{ ...usage, icon: icon?.url }} codedata={codedata} /></div>;
        return <ImageWithFallback imageUrl={svgDataUri} fallbackEl={fallback} size={24} />;
    }

    const brand = resolveBrandIcon(modulePart);
    if (brand) {
        return <Icon name={brand.glyph} sx={{ fontSize: 24, width: 24, height: 24, ...(brand.color ? { color: brand.color } : {}) }} />;
    }
    if (icon?.url) {
        return (
            <ConnectorIcon
                url={icon.url}
                style={{ width: 24, height: 24, fontSize: 24 }}
                fallbackIcon={
                    <Icon name={resolveKindDefaultIcon(modulePart).glyph} sx={{ fontSize: 24, width: 24, height: 24 }} />
                }
                codedata={codedata}
            />
        );
    }
    return <Icon name={resolveKindDefaultIcon(modulePart).glyph} sx={{ fontSize: 24, width: 24, height: 24 }} />;
}

const EDGE_ADD_ICON_SIZE = 16;

export function EdgeAddButton(props: {
    anchorX: number; y: number; side: "left" | "right"; label: string; title: string; testId: string;
    onClick: () => void; readOnly?: boolean;
    icon?: React.ReactNode;
}) {
    const { anchorX, y, side, label, title, testId, onClick, readOnly, icon } = props;
    const dir = side === "right" ? 1 : -1;
    const plusCx = dir * EDGE_ADD_PLUS_CX;
    const iconX = dir * (EDGE_ADD_PLUS_CX + EDGE_ADD_PLUS_R + EDGE_ADD_LABEL_GAP);
    const labelX = icon ? iconX + dir * (EDGE_ADD_ICON_SIZE + EDGE_ADD_LABEL_GAP / 2) : iconX;
    const strokeColor = readOnly ? ThemeColors.OUTLINE_VARIANT : ThemeColors.ON_SURFACE;
    const labelColor = readOnly ? ThemeColors.ON_SURFACE_VARIANT : ADD_TILE_LABEL_COLOR;
    return (
        <g
            data-testid={testId}
            transform={`translate(${anchorX}, ${y})`}
            onClick={onClick}
            css={css`
                cursor: ${readOnly ? "not-allowed" : "pointer"};
                ${readOnly ? "" : css`
                    &:hover .edge-add-stroke {
                        stroke: ${NODE_BORDER_SELECTED_COLOR};
                    }
                    &:hover text {
                        fill: ${NODE_BORDER_SELECTED_COLOR};
                        ${HIGH_CONTRAST_HOVER_OUTLINE}
                    }
                `}
            `}
        >
            <g>
                <rect
                    x={side === "right" ? -EDGE_ADD_DOT_R : EDGE_ADD_DOT_R - EDGE_ADD_HIT_WIDTH}
                    y={-15}
                    width={EDGE_ADD_HIT_WIDTH}
                    height="30"
                    fill="transparent"
                    style={{ pointerEvents: "all" }}
                />
                <circle
                    className="edge-add-stroke"
                    cx="0"
                    cy="0"
                    r={EDGE_ADD_DOT_R}
                    fill={ThemeColors.SURFACE_DIM}
                    stroke={strokeColor}
                    strokeWidth={1.5}
                />
                <line
                    className="edge-add-stroke"
                    x1={dir * (EDGE_ADD_DOT_R + 1)}
                    y1="0"
                    x2={dir * EDGE_ADD_LINE_END}
                    y2="0"
                    stroke={strokeColor}
                    strokeWidth={1.5}
                />
                <circle
                    className="edge-add-stroke"
                    cx={plusCx}
                    cy="0"
                    r={EDGE_ADD_PLUS_R}
                    fill={ThemeColors.SURFACE_DIM}
                    stroke={strokeColor}
                    strokeWidth={1.5}
                />
                <line className="edge-add-stroke" x1={plusCx - 4} y1="0" x2={plusCx + 4} y2="0"
                    stroke={strokeColor} strokeWidth={1.5} strokeLinecap="round" />
                <line className="edge-add-stroke" x1={plusCx} y1="-4" x2={plusCx} y2="4"
                    stroke={strokeColor} strokeWidth={1.5} strokeLinecap="round" />
                {icon && (
                    <foreignObject
                        x={side === "right" ? iconX : iconX - EDGE_ADD_ICON_SIZE}
                        y={-EDGE_ADD_ICON_SIZE / 2}
                        width={EDGE_ADD_ICON_SIZE}
                        height={EDGE_ADD_ICON_SIZE}
                        style={{ pointerEvents: "none", color: labelColor }}
                    >
                        {icon}
                    </foreignObject>
                )}
                <text
                    x={labelX}
                    y="0"
                    textAnchor={side === "right" ? "start" : "end"}
                    fill={labelColor}
                    fontSize="13px"
                    fontFamily="GilmerMedium"
                    dominantBaseline="middle"
                >
                    {label}
                    <title>{title}</title>
                </text>
            </g>
        </g>
    );
}

const TOOL_ICON_SX = { width: "24px", height: "24px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "20px" };

function getAgentNodePresentation(variant: "agent" | "typedAgent", agentInfo?: NodeMetadata["agentInfo"]): AgentNodePresentation {
    const isTypeDefinition = variant === "typedAgent";
    const agentWidgetType = isTypeDefinition ? NodeTypes.TYPED_AGENT_NODE : NodeTypes.AGENT_NODE;
    return {
        isTypeDefinition,
        agentWidgetType,
        showMemory: !isTypeDefinition || Boolean(agentInfo?.memory?.propertyKey),
        showModelCircle: !isTypeDefinition || Boolean(agentInfo?.modelProvider?.propertyKey),
        toolsReadOnly: isTypeDefinition,
    };
}

function MemoryStoreButton({ store, readOnly, onClick }: {
    store?: ToolData;
    readOnly: boolean;
    onClick: (event: React.MouseEvent) => void;
}) {
    if (!store?.name) {
        return null;
    }
    return (
        <NodeStyles.MemoryStoreButton
            appearance="icon"
            buttonSx={readOnly ? { cursor: "not-allowed" } : {}}
            tooltip={`Memory store: ${store.name}`}
            onClick={onClick}
        >
            <AIModelIcon
                type={store.type}
                codedata={{ module: store.type, node: "SHORT_TERM_MEMORY_STORE" }}
                iconUrl={store.path}
                size={18}
            />
        </NodeStyles.MemoryStoreButton>
    );
}

function TraceAccentPulse({ isActive, aiColor, syncPulseAnimation }: {
    isActive: boolean;
    aiColor: string;
    syncPulseAnimation: Keyframes;
}) {
    return (
        <circle
            cx="80"
            cy="24"
            r="22"
            fill="none"
            stroke={aiColor}
            strokeWidth={2.5}
            css={css`
                pointer-events: none;
                opacity: ${isActive ? 1 : 0};
                transition: opacity 0.4s ease-out;
                transform-origin: 80px 24px;
                transform: scale(1.03);
                animation: ${syncPulseAnimation} 1.5s ease-in-out infinite alternate;
                animation-play-state: ${isActive ? "running" : "paused"};
            `}
        />
    );
}

function TraceAccentLine({ isActive, aiColor, baseStroke, baseDashArray, markerId, markerStartId }: {
    isActive: boolean;
    aiColor: string;
    baseStroke: string;
    baseDashArray?: string;
    markerId: string;
    markerStartId?: string;
}) {
    return (
        <>
            <line
                x1="0"
                y1="25"
                x2="57"
                y2="25"
                style={{
                    stroke: baseStroke,
                    strokeWidth: 1.5,
                    markerEnd: `url(#${markerId})`,
                    ...(markerStartId ? { markerStart: `url(#${markerStartId})` } : {}),
                    ...(baseDashArray ? { strokeDasharray: baseDashArray } : {}),
                    opacity: isActive ? 0 : 1,
                    transition: "stroke 0.4s ease-out, opacity 0.4s ease-out",
                }}
            />
            <line
                x1="0"
                y1="25"
                x2="57"
                y2="25"
                style={{
                    stroke: aiColor,
                    strokeWidth: 2.5,
                    markerEnd: `url(#${markerId}-active)`,
                    strokeDasharray: "6 6",
                }}
                css={css`
                    pointer-events: none;
                    opacity: ${isActive ? 1 : 0};
                    transition: opacity 0.4s ease-out;
                    animation: ${flowDashAnimation} 1s linear infinite;
                    animation-play-state: ${isActive ? "running" : "paused"};
                `}
            />
        </>
    );
}

const ROW_MENU_GAP = 8;

type MenuBeforeLabelsProps = { y: number; size: number; children: ReactNode }
    & Omit<React.SVGProps<SVGForeignObjectElement>, "x" | "y" | "width" | "height" | "ref">;

// Sits a fixed gap before the leftmost label of its row; SVG text has no layout, so its rendered width is measured.
export function MenuBeforeLabels({ y, size, children, ...rest }: MenuBeforeLabelsProps) {
    const ref = useRef<SVGForeignObjectElement>(null);
    const [x, setX] = useState(0);
    useLayoutEffect(() => {
        const labels = [...(ref.current?.parentElement?.children ?? [])]
            .filter((el): el is SVGTextElement => el.tagName === "text" && typeof (el as SVGTextElement).getBBox === "function")
            .map((el) => el.getBBox())
            .filter((box) => box.width > 0);
        if (labels.length > 0) {
            setX(Math.max(0, Math.min(...labels.map((box) => box.x)) - size - ROW_MENU_GAP));
        }
    });
    return (
        <foreignObject ref={ref} x={x} y={y} width={size} height={size} {...rest}>
            {children}
        </foreignObject>
    );
}

const MENU_ITEM_HEIGHT = 32;

// The toolkit Popover never keeps a menu inside the window, so one that would run past the bottom opens upward.
export function menuOrigin(anchor: Element | null, itemCount: number): { vertical: "top" | "bottom"; horizontal: "left" } {
    const rect = anchor?.getBoundingClientRect();
    const height = itemCount * MENU_ITEM_HEIGHT + 16;
    const opensUp = rect !== undefined && rect.top + height > window.innerHeight && rect.bottom - height >= 0;
    return { vertical: opensUp ? "bottom" : "top", horizontal: "left" };
}

export function AgentNodeWidget(props: AgentNodeWidgetProps) {
    const { model, engine, onClick, variant = model.getType() === NodeTypes.TYPED_AGENT_NODE ? "typedAgent" : "agent" } = props;
    const controller = useAgentNodeController(model);
    const {
        onNodeSelect, goToSource, onDeleteNode, removeBreakpoint, addBreakpoint, agentNode, readOnly,
        goToAgentDefinition, getAgentDefinitionLocation, openView,
    } = controller.context;
    const { traceAnimation, isSelected, isBoxHovered, setIsBoxHovered, agentIdHovered, setAgentIdHovered, anchorEl,
        setAnchorEl, menuButtonElement, setMenuButtonElement, isMenuOpen, aiColor, syncPulseAnimation,
        boxSyncPulseAnimation, handleThemeChange } = controller;

    const [canViewDefinition, setCanViewDefinition] = useState(false);
    const [toolAnchorEl, setToolAnchorEl] = useState<HTMLElement | SVGSVGElement>(null);
    const [selectedTool, setSelectedTool] = useState<ToolData | null>(null);
    const [skillAnchorEl, setSkillAnchorEl] = useState<HTMLElement | SVGSVGElement | null>(null);
    const [selectedSkill, setSelectedSkill] = useState<AgentSkillData | null>(null);
    const [memoryMenuAnchorEl, setMemoryMenuAnchorEl] = useState<HTMLElement | SVGSVGElement>(null);
    const [memoryMenuButtonElement, setMemoryMenuButtonElement] = useState<HTMLElement | null>(null);
    const [usageAnchorEl, setUsageAnchorEl] = useState<HTMLElement | SVGSVGElement>(null);
    const [selectedUsage, setSelectedUsage] = useState<AgentUsage | null>(null);
    const isToolMenuOpen = Boolean(toolAnchorEl);
    const isMemoryMenuOpen = Boolean(memoryMenuAnchorEl);
    const isUsageMenuOpen = Boolean(usageAnchorEl);
    useEffect(() => {
        let active = true;
        if (variant !== "typedAgent" || !getAgentDefinitionLocation || !model.node.codedata?.object) {
            setCanViewDefinition(false);
            return () => { active = false; };
        }
        getAgentDefinitionLocation(model.node)
            .then((location) => active && setCanViewDefinition(Boolean(location)))
            .catch(() => active && setCanViewDefinition(false));
        return () => { active = false; };
    }, [getAgentDefinitionLocation, model, model.node.codedata?.object, variant]);

    const handleOnClick = (event: React.MouseEvent<HTMLDivElement>) => {
        if (readOnly) {
            return;
        }
        event.stopPropagation();
        if (event.metaKey) {
            onGoToSource();
        } else {
            onNodeClick();
        }
    };

    const onNodeClick = (event?: React.MouseEvent<HTMLElement | SVGSVGElement>) => {
        event?.stopPropagation();
        onClick && onClick(model.node);
        onNodeSelect && onNodeSelect(model.node);
        setAnchorEl(null);
    };

    const onViewDefinition = () => {
        goToAgentDefinition?.(model.node);
        setAnchorEl(null);
    };

    const onModelEditClick = () => {
        if (readOnly) {
            return;
        }
        agentNode?.onModelSelect && agentNode.onModelSelect(model.node);
        setAnchorEl(null);
    };

    const onMemoryManagerClick = (event?: React.MouseEvent) => {
        event?.stopPropagation();
        if (readOnly) {
            return;
        }
        agentNode?.onSelectMemoryManager && agentNode.onSelectMemoryManager(model.node);
        setMemoryMenuAnchorEl(null);
    };

    const onMemoryStoreClick = (event: React.MouseEvent) => {
        event.stopPropagation();
        if (readOnly) {
            return;
        }
        agentNode?.onSelectMemoryStore?.(model.node);
    };

    const onMemoryManagerDeleteClick = () => {
        if (readOnly) {
            return;
        }
        agentNode?.onDeleteMemoryManager && agentNode.onDeleteMemoryManager(model.node);
        setMemoryMenuAnchorEl(null);
    };

    const onToolClick = (tool: ToolData) => {
        if (readOnly) {
            return;
        }
        const toolType = tool.type ?? "";
        if (toolType === "MCP Server") {
            agentNode?.onSelectMcpToolkit && agentNode.onSelectMcpToolkit(tool, model.node);
            setAnchorEl(null);
        } else if (toolType === "A2A Agent") {
            agentNode?.onSelectA2aToolkit && agentNode.onSelectA2aToolkit(tool, model.node);
            setAnchorEl(null);
        } else {
            agentNode?.onSelectTool && agentNode.onSelectTool(tool, model.node);
            setAnchorEl(null);
        }
    };

    const onAddToolClick = () => {
        if (readOnly) {
            return;
        }
        agentNode?.onAddTool && agentNode.onAddTool(model.node);
        setAnchorEl(null);
    };

    const onGoToSource = () => {
        goToSource && goToSource(model.node);
        setAnchorEl(null);
    };

    const deleteNode = () => {
        onDeleteNode && onDeleteNode(model.node);
        setAnchorEl(null);
    };

    const handleOnMenuClick = (event: React.MouseEvent<HTMLElement | SVGSVGElement>) => {
        if (readOnly) {
            return;
        }
        event.stopPropagation();
        setAnchorEl(event.currentTarget);
    };

    const handleOnContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
        event.preventDefault();
        setAnchorEl(menuButtonElement || event.currentTarget);
    };

    const handleOnMenuClose = () => {
        setAnchorEl(null);
        setIsBoxHovered(false);
    };

    const handleToolMenuClick = (event: React.MouseEvent<HTMLElement | SVGSVGElement>, tool: ToolData) => {
        if (readOnly) {
            return;
        }
        event.stopPropagation();
        setToolAnchorEl(event.currentTarget);
        setSelectedTool(tool);
    };

    const handleToolMenuClose = () => {
        setToolAnchorEl(null);
        setSelectedTool(null);
    };

    const handleSkillMenuClick = (event: React.MouseEvent<HTMLElement | SVGSVGElement>, skill: AgentSkillData) => {
        if (readOnly) {
            return;
        }
        event.stopPropagation();
        setSkillAnchorEl(event.currentTarget);
        setSelectedSkill(skill);
    };

    const handleSkillMenuClose = () => {
        setSkillAnchorEl(null);
        setSelectedSkill(null);
    };

    const onOpenSkill = (skill: AgentSkillData) => {
        agentNode?.onOpenSkill?.(skill, model.node);
        handleSkillMenuClose();
    };

    const onRemoveSkill = (skill: AgentSkillData) => {
        agentNode?.onRemoveSkill?.(skill, model.node);
        handleSkillMenuClose();
    };

    const onImplementTool = (tool: ToolData) => {
        if (readOnly || agentNode?.canOpenTool?.(tool) === false) {
            return;
        }
        agentNode?.goToTool && agentNode.goToTool(tool, model.node);
        handleToolMenuClose();
    };

    const onDeleteTool = (tool: ToolData) => {
        agentNode?.onDeleteTool && agentNode.onDeleteTool(tool, model.node);
        handleToolMenuClose();
    };

    const handleUsageMenuClick = (event: React.MouseEvent<HTMLElement | SVGSVGElement>, usage: AgentUsage) => {
        if (readOnly) {
            return;
        }
        event.stopPropagation();
        setUsageAnchorEl(event.currentTarget);
        setSelectedUsage(usage);
    };

    const handleUsageMenuClose = () => {
        setUsageAnchorEl(null);
        setSelectedUsage(null);
    };

    const onDeleteTrigger = (usage: AgentUsage) => {
        agentNode?.onDeleteTrigger?.(usage, model.node);
        handleUsageMenuClose();
    };

    const onEditTrigger = (usage: AgentUsage) => {
        agentNode?.onEditTrigger?.(usage, model.node);
        handleUsageMenuClose();
    };

    const onTryTrigger = (usage: AgentUsage) => {
        agentNode?.onTryTrigger?.(usage, model.node);
        handleUsageMenuClose();
    };

    const onAddBreakpoint = () => {
        addBreakpoint && addBreakpoint(model.node);
        setAnchorEl(null);
    };

    const onRemoveBreakpoint = () => {
        removeBreakpoint && removeBreakpoint(model.node);
        setAnchorEl(null);
    };

    const handleOnMemoryMenuClick = (event: React.MouseEvent<HTMLElement | SVGSVGElement>) => {
        if (readOnly) {
            return;
        }
        event.stopPropagation();
        setMemoryMenuAnchorEl(event.currentTarget);
    };

    const handleMemoryContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.stopPropagation();
        setMemoryMenuAnchorEl(memoryMenuButtonElement || event.currentTarget);
    };

    const handleMemoryMenuClose = () => {
        setMemoryMenuAnchorEl(null);
    };

    const onChatWithAgent = () => {
        agentNode?.onChatWithAgent?.(model.node);
        setAnchorEl(null);
    };

    const nodeMetadata = model?.node.metadata.data as NodeMetadata;
    const agentInfo = nodeMetadata?.agentInfo;
    const presentation = getAgentNodePresentation(variant, agentInfo);
    const { isTypeDefinition, agentWidgetType, showMemory, showModelCircle, toolsReadOnly } = presentation;
    const hasBreakpoint = !isTypeDefinition && model.hasBreakpoint();
    const isActiveBreakpoint = !isTypeDefinition && model.isActiveBreakpoint();

    const menuItems: Item[] = [
        ...(agentNode?.onChatWithAgent ? [{
            id: "chat",
            label: "Chat",
            onClick: () => onChatWithAgent(),
        }] : []),
        {
            id: "edit",
            label: "Edit",
            onClick: () => onNodeClick(),
        },
        ...(isTypeDefinition && canViewDefinition ? [{
            id: "viewDefinition",
            label: "View Agent Definition",
            onClick: () => onViewDefinition(),
        }] : []),
        { id: "goToSource", label: "Source", onClick: () => onGoToSource() },
        ...(!isTypeDefinition ? [{ id: "delete", label: "Delete", onClick: () => deleteNode() }] : []),
    ];

    const toolMenuItems = (tool: ToolData): Item[] => {
        const canOpen = agentNode?.canOpenTool?.(tool) ?? true;
        return [
            ...(canOpen && (agentNode?.onSelectTool || agentNode?.onSelectMcpToolkit || agentNode?.onSelectA2aToolkit) ? [{
                id: "edit",
                label: "Edit",
                onClick: () => onToolClick(tool),
            }] : []),
            ...(canOpen && agentNode?.goToTool ? [{
                id: "view",
                label: "View",
                onClick: () => onImplementTool(tool),
            }] : []),
            ...(agentNode?.onDeleteTool ? [{
                id: "delete",
                label: "Delete",
                onClick: () => onDeleteTool(tool),
            }] : []),
        ];
    };
    const toolMenuItemCount = selectedTool ? toolMenuItems(selectedTool).length : 0;

    // Only an entry whose folder is known has a SKILL.md to open: not an inline skill, nor one held in a variable.
    const canOpenSkill = (skill: AgentSkillData) => Boolean(agentNode?.onOpenSkill) && canOpenAgentSkill(skill);
    // A read-only entry or an expression (...moreSkills, check loadSkills()) is edited in code, never by the designer.
    const skillMenuItems = (skill: AgentSkillData): Item[] => [
        ...(canOpenSkill(skill) ? [{ id: "view", label: "View", onClick: () => onOpenSkill(skill) }] : []),
        ...(agentNode?.onRemoveSkill && canRemoveAgentSkill(skill)
            ? [{ id: "remove", label: "Remove", onClick: () => onRemoveSkill(skill) }]
            : []),
    ];
    const skillMenuItemCount = selectedSkill ? skillMenuItems(selectedSkill).length : 0;
    const skillMenuOrigin = useMemo(() => menuOrigin(skillAnchorEl, skillMenuItemCount), [skillAnchorEl, skillMenuItemCount]);
    // Memoized: the Popover repositions whenever the origin object changes.
    const toolMenuOrigin = useMemo(() => menuOrigin(toolAnchorEl, toolMenuItemCount), [toolAnchorEl, toolMenuItemCount]);

    const memoryMenuItems: Item[] = [
        {
            id: "edit",
            label: "Edit",
            onClick: () => onMemoryManagerClick(),
        },
        { id: "delete", label: "Delete", onClick: () => onMemoryManagerDeleteClick() },
    ];

    const disabled = !isTypeDefinition && model.node.suggested;
    const nodeTitle = "AI Agent";
    const hasError = nodeHasError(model.node);
    const modelProvider = agentInfo?.modelProvider?.presentation;
    const memory = agentInfo?.memory?.presentation;
    const nodeModelIconUrl = modelProvider?.path;
    const modelProviderName = getModelProviderDisplayName(modelProvider?.name);
    const modelProviderLabel = (modelProviderName?.length ?? 0) > 20
        ? `${modelProviderName!.slice(0, 20)}...`
        : modelProviderName;
    const tools = agentInfo?.tools || [];
    const skills = agentInfo?.skills || [];
    const skillRowTops = getAgentSkillRowTops(agentWidgetType, agentInfo);

    const enteringUsages = new Set(agentInfo?.enteringUsages);
    const allUsages = getAgentNodeUsages(model.node);
    const usages = getVisibleAgentUsages(model.node);
    const hiddenUsageCount = allUsages.length - usages.length;

    const onUsageClick = (usage: AgentUsage) => {
        openView?.({ documentUri: usage.documentUri, position: usage.position });
    };

    const canDeleteTrigger = (usage: AgentUsage) =>
        (Boolean(usage.trigger) || usage.type === "automation") && Boolean(agentNode?.onDeleteTrigger);

    const canTryTrigger = (usage: AgentUsage) =>
        Boolean(usage.tryIt) && Boolean(agentNode?.onTryTrigger);

    const canEditTrigger = (usage: AgentUsage) =>
        Boolean(usage.editLabel) && Boolean(agentNode?.onEditTrigger);

    const hasUsageMenu = (usage: AgentUsage) => canEditTrigger(usage) || canDeleteTrigger(usage);

    const deleteTriggerLabel = (usage: AgentUsage) =>
        `Delete ${triggerScopeNoun(usage.trigger?.scope)}`;

    const agentUsageOptions = { canAddTrigger: Boolean(agentNode?.onAddTrigger) };
    const showsAddTile = showsAddTriggerTile(agentWidgetType, agentUsageOptions);
    const addTileRow = usages.length + (hiddenUsageCount > 0 ? 1 : 0);
    const addTileY = addTileRow * AGENT_USAGE_ROW_PITCH
        - (addTileRow > 0 ? AGENT_NODE_USAGE_GAP - AGENT_NODE_TOOL_GAP : 0);
    const onAddTriggerClick = () => {
        if (readOnly) {
            return;
        }
        agentNode?.onAddTrigger?.(model.node);
    };

    const sanitizedAgent = agentInfo?.systemPrompt ? sanitizeAgentData(agentInfo.systemPrompt) : undefined;
    const hasPrompt = Boolean(sanitizedAgent?.role && sanitizedAgent?.instructions);
    const description = agentInfo?.description;
    const isPrebuilt = isTypeDefinition && Boolean(model.node.codedata?.org);
    const modelPropertyKey = agentInfo?.modelProvider?.propertyKey ?? "model";

    const { isModelActive, activeToolNames, activeToolKitNames, isAgentNodeActive, activeEntrypoint } = getAgentTraceState({
        traceAnimation,
        tools,
        systemPrompt: agentInfo?.systemPrompt,
        enabled: !isTypeDefinition,
        requireEntrypointMatch: false,
    });
    const isUsageActive = (usage: AgentUsage) => isAgentNodeActive && (usage.parentAgent
        ? matchesCallingAgent(traceAnimation, usage)
        : matchesUsageEntrypoint(usage, activeEntrypoint));

    const toolSectionHeight = getAgentNodeLayoutHeight(model.node, agentWidgetType);
    let containerHeight = getAgentNodeContainerHeight(model.node, agentWidgetType, agentUsageOptions);
    if (isTypeDefinition) {
        containerHeight = model.node.viewState?.ch || containerHeight;
    }

    return (
        <NodeStyles.Node data-testid={isTypeDefinition ? "typed-agent-node" : "agent-node"} readOnly={readOnly}>
            {(usages.length > 0 || showsAddTile) && <svg
                data-testid="agent-usage-column"
                width={AGENT_USAGE_COLUMN_WIDTH + 10}
                height={model.node.viewState?.ch}
                viewBox={`0 0 ${USAGE_COLUMN_RIGHT_X} ${containerHeight}`}
                style={{ marginRight: "-10px", position: "relative", zIndex: 1 }}
            >
                {usages.map((usage: AgentUsage, index: number) => {
                    const isRowActive = isUsageActive(usage);
                    const showTryIt = canTryTrigger(usage);
                    const lineYs = usageLineYs(Number(Boolean(usage.serviceLabel)) + 1 + Number(showTryIt));
                    const labelLine = usage.serviceLabel ? 1 : 0;
                    return (
                    <g
                        key={`${usage.documentUri}-${usage.label}-${index}`}
                        data-testid="agent-usage-row"
                        transform={`translate(0, ${index * AGENT_USAGE_ROW_PITCH})`}
                        onClick={() => onUsageClick(usage)}
                        onContextMenu={(event) => {
                            if (hasUsageMenu(usage)) {
                                event.preventDefault();
                                handleUsageMenuClick(event as any, usage);
                            }
                        }}
                        css={css`
                            cursor: pointer;
                            > g {
                                ${enteringUsages.has(agentUsageKey(usage)) ? usageEnter : ""}
                            }
                            &:hover:not(:has(.usage-try-it:hover)) .usage-square {
                                stroke: ${NODE_BORDER_SELECTED_COLOR};
                                ${HIGH_CONTRAST_HOVER_OUTLINE}
                            }
                            &:hover:not(:has(.usage-try-it:hover)) text {
                                fill: ${NODE_BORDER_SELECTED_COLOR};
                                ${HIGH_CONTRAST_HOVER_OUTLINE}
                            }
                            &:hover .usage-menu-button {
                                opacity: 1;
                                visibility: visible;
                            }
                        `}
                    >
                        <g>
                            <rect
                                x="0"
                                y="0"
                                width={USAGE_ROW_HIT_RIGHT_X}
                                height={USAGE_ROW_HIT_HEIGHT}
                                fill="transparent"
                                style={{ pointerEvents: "all" }}
                            />
                            {/* Square marks an inbound caller; tools and the model stay circles. */}
                            <rect
                                className="usage-square"
                                x="246"
                                y="2"
                                width="44"
                                height="44"
                                rx="10"
                                fill={ThemeColors.SURFACE_DIM}
                                stroke={NODE_BORDER_COLOR}
                                strokeWidth={1.5}
                                css={css`
                                transition: stroke 0.4s ease-out;
                            `}
                            />
                            <rect
                                x="246"
                                y="2"
                                width="44"
                                height="44"
                                rx="10"
                                fill="none"
                                stroke={aiColor}
                                strokeWidth={2.5}
                                css={css`
                                    pointer-events: none;
                                    opacity: ${isRowActive ? 1 : 0};
                                    transition: opacity 0.4s ease-out;
                                    transform-origin: 268px 24px;
                                    transform: scale(1.03);
                                    animation: ${syncPulseAnimation} 1.5s ease-in-out infinite alternate;
                                    animation-play-state: ${isRowActive ? "running" : "paused"};
                                `}
                            />
                            <foreignObject
                                x="256"
                                y="12"
                                width="44"
                                height="44"
                                fill={ThemeColors.ON_SURFACE}
                                style={{ pointerEvents: "none" }}
                            >
                                <UsageIcon usage={usage} codedata={model.node?.codedata} />
                            </foreignObject>

                            {usage.serviceLabel && (
                                <text
                                    x={USAGE_TEXT_RIGHT_X}
                                    y={lineYs[0]}
                                    textAnchor="end"
                                    fill={ThemeColors.ON_SURFACE_VARIANT}
                                    fontSize="12px"
                                    fontFamily="monospace"
                                    dominantBaseline="middle"
                                >
                                    {usage.serviceLabel.length > USAGE_SERVICE_LABEL_MAX
                                        ? `${usage.serviceLabel.slice(0, USAGE_SERVICE_LABEL_MAX)}...`
                                        : usage.serviceLabel}
                                </text>
                            )}
                            <text
                                x={USAGE_TEXT_RIGHT_X}
                                y={lineYs[labelLine]}
                                textAnchor="end"
                                fill={ThemeColors.ON_SURFACE}
                                fontSize="14px"
                                fontFamily="GilmerRegular"
                                dominantBaseline="middle"
                            >
                                {usage.label.length > 20 ? `${usage.label.slice(0, 20)}...` : usage.label}
                                <title>{[usage.serviceLabel ?? usage.typeLabel, usage.label].filter(Boolean).join(" — ")}</title>
                            </text>
                            {showTryIt && (
                                <foreignObject
                                    x={USAGE_TEXT_RIGHT_X - USAGE_TRY_IT_WIDTH}
                                    y={lineYs[labelLine + 1] - USAGE_TRY_IT_HEIGHT / 2}
                                    width={USAGE_TRY_IT_WIDTH}
                                    height={USAGE_TRY_IT_HEIGHT}
                                    style={{ pointerEvents: "none" }}
                                >
                                    <div css={css`display: flex; justify-content: flex-end; height: 100%;`}>
                                        <button
                                            type="button"
                                            className="usage-try-it"
                                            data-testid="agent-usage-try-it"
                                            disabled={readOnly}
                                            onClick={(event) => {
                                                event.stopPropagation();
                                                onTryTrigger(usage);
                                            }}
                                            css={css`
                                                display: inline-flex;
                                                align-items: center;
                                                gap: 1px;
                                                padding: 0;
                                                border: none;
                                                background: none;
                                                color: ${ThemeColors.PRIMARY};
                                                font: 13px GilmerRegular;
                                                cursor: pointer;
                                                pointer-events: all;
                                                &:hover:enabled > span {
                                                    text-decoration: underline;
                                                }
                                                &:disabled {
                                                    cursor: not-allowed;
                                                }
                                                &:focus-visible {
                                                    outline: 1px solid ${ThemeColors.PRIMARY};
                                                    outline-offset: 1px;
                                                }
                                            `}
                                        >
                                            {/* The glyph sits above its em box centre; nudge it onto the cap-height centre. */}
                                            <Icon name="bi-play" sx={{ width: 16, height: 16, fontSize: 16 }} iconSx={{ fontSize: "16px", position: "relative", top: "1.5px" }} />
                                            <span>{TRY_IT_LABEL}</span>
                                        </button>
                                    </div>
                                </foreignObject>
                            )}

                            <line
                                x1="291"
                                y1="25"
                                x2={USAGE_COLUMN_RIGHT_X}
                                y2="25"
                                style={{
                                    stroke: ThemeColors.ON_SURFACE,
                                    strokeWidth: 1.5,
                                    strokeDasharray: usageDash(usage),
                                    markerEnd: `url(#${model.node.id}-arrow-head-usage)`,
                                    opacity: isRowActive ? 0 : 1,
                                    transition: "opacity 0.4s ease-out",
                                }}
                            />
                            <line
                                x1="291"
                                y1="25"
                                x2={USAGE_COLUMN_RIGHT_X}
                                y2="25"
                                style={{
                                    stroke: aiColor,
                                    strokeWidth: 2.5,
                                    markerEnd: `url(#${model.node.id}-arrow-head-usage-active)`,
                                    strokeDasharray: "6 6",
                                }}
                                css={css`
                                    pointer-events: none;
                                    opacity: ${isRowActive ? 1 : 0};
                                    transition: opacity 0.4s ease-out;
                                    animation: ${flowDashAnimation} 1s linear infinite;
                                    animation-play-state: ${isRowActive ? "running" : "paused"};
                                `}
                            />

                            {hasUsageMenu(usage) && (
                                <MenuBeforeLabels
                                    y={12}
                                    size={USAGE_MENU_SIZE}
                                    className="usage-menu-button"
                                    data-testid="agent-usage-menu"
                                    css={css`
                                    opacity: 0;
                                    visibility: hidden;
                                    transition: opacity 0.2s ease-in-out;
                                    pointer-events: all;
                                `}
                                >
                                    <NodeStyles.MenuButton
                                        appearance="icon"
                                        onClick={(e) => handleUsageMenuClick(e, usage)}
                                        buttonSx={readOnly ? { cursor: "not-allowed" } : {}}
                                        css={css`
                                        padding: 2px;
                                        height: ${USAGE_MENU_SIZE}px;
                                        width: ${USAGE_MENU_SIZE}px;
                                        min-width: ${USAGE_MENU_SIZE}px;
                                    `}
                                    >
                                        <MoreVertIcon />
                                    </NodeStyles.MenuButton>
                                </MenuBeforeLabels>
                            )}
                        </g>
                    </g>
                    );
                })}

                {hiddenUsageCount > 0 && (
                    <text
                        x="290"
                        y={usages.length * AGENT_USAGE_ROW_PITCH + 24}
                        textAnchor="end"
                        fill={ThemeColors.ON_SURFACE_VARIANT}
                        fontSize="12px"
                        fontFamily="GilmerRegular"
                        dominantBaseline="middle"
                    >
                        {`+${hiddenUsageCount} more`}
                    </text>
                )}

                <Popover
                    open={isUsageMenuOpen}
                    anchorEl={usageAnchorEl}
                    handleClose={handleUsageMenuClose}
                    sx={{ padding: 0, borderRadius: 0 }}
                >
                    <Menu>
                        {selectedUsage && canEditTrigger(selectedUsage) && (
                            <MenuItem
                                key="edit-trigger"
                                item={{
                                    id: "editTrigger",
                                    label: selectedUsage.editLabel,
                                    onClick: () => onEditTrigger(selectedUsage),
                                }}
                            />
                        )}
                        {selectedUsage && canDeleteTrigger(selectedUsage) && (
                            <MenuItem
                                key="delete-trigger"
                                item={{
                                    id: "deleteTrigger",
                                    label: deleteTriggerLabel(selectedUsage),
                                    onClick: () => onDeleteTrigger(selectedUsage),
                                }}
                            />
                        )}
                    </Menu>
                </Popover>

                {showsAddTile && (
                    <EdgeAddButton
                        key={addTileRow}
                        testId="agent-add-trigger"
                        anchorX={USAGE_COLUMN_RIGHT_X}
                        y={addTileY + 24}
                        side="left"
                        label="Add Trigger"
                        title="Connect this agent to a chat channel or event source that will call it"
                        onClick={onAddTriggerClick}
                        readOnly={readOnly}
                    />
                )}

                <defs>
                    <marker
                        id={`${model.node.id}-arrow-head-usage`}
                        markerWidth="4"
                        markerHeight="4"
                        refX="3"
                        refY="2"
                        viewBox="0 0 4 4"
                        orient="auto"
                    >
                        <polygon points="0,4 0,0 4,2" fill={ThemeColors.ON_SURFACE}></polygon>
                    </marker>

                    <marker
                        id={`${model.node.id}-arrow-head-usage-active`}
                        markerWidth="4"
                        markerHeight="4"
                        refX="3"
                        refY="2"
                        viewBox="0 0 4 4"
                        orient="auto"
                    >
                        <polygon points="0,4 0,0 4,2" fill={aiColor}></polygon>
                    </marker>
                </defs>
            </svg>}

            <NodeStyles.Box
                disabled={disabled}
                hovered={isBoxHovered}
                hasError={hasError}
                readOnly={readOnly}
                isActiveBreakpoint={isActiveBreakpoint}
                isSelected={isSelected}
                onMouseEnter={() => setIsBoxHovered(true)}
                onMouseLeave={() => setIsBoxHovered(false)}
                onClick={!readOnly ? (isTypeDefinition ? onNodeClick : handleOnClick) : undefined}
                onContextMenu={!readOnly ? handleOnContextMenu : undefined}
                title="Configure Agent"
            >
                <div
                    css={css`
                        position: absolute;
                        top: -1px; left: -1px; right: -1px; bottom: -1px;
                        border-radius: 10px;
                        border: 2px solid ${aiColor};
                        opacity: ${isAgentNodeActive ? 1 : 0};
                        transition: opacity 0.4s ease-out;
                        animation: ${boxSyncPulseAnimation} 1.5s ease-in-out infinite alternate;
                        animation-play-state: ${isAgentNodeActive ? "running" : "paused"};
                        pointer-events: none;
                        z-index: 1;
                    `}
                />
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
                        {isPrebuilt ? (
                            <NodeStyles.IconBox onClick={onNodeClick}>
                                <NodeIcon type={model.node.codedata.node} size={24} />
                                <NodeStyles.PackageBadge>
                                    <Icon name="package" isCodicon={true} iconSx={{ fontSize: "12px" }} sx={{ color: "orange" }} />
                                </NodeStyles.PackageBadge>
                            </NodeStyles.IconBox>
                        ) : (
                            <NodeStyles.Icon onClick={isTypeDefinition ? onNodeClick : handleOnClick}>
                                <NodeIcon type={model.node.codedata.node} size={24} />
                            </NodeStyles.Icon>
                        )}
                        <NodeStyles.Row readOnly={readOnly}>
                            <NodeStyles.Header onClick={isTypeDefinition ? onNodeClick : handleOnClick}>
                                <div style={{ display: "flex", alignItems: "center", gap: "6px", lineHeight: 1, maxWidth: `${NODE_WIDTH - 80}px` }}>
                                    <NodeStyles.Title>{nodeTitle}</NodeStyles.Title>
                                    {!isTypeDefinition && model.node.properties?.credential?.value && (
                                        <NodeStyles.AgentIdBadge
                                            title=""
                                            onMouseEnter={() => setAgentIdHovered(true)}
                                            onMouseLeave={() => setAgentIdHovered(false)}
                                        >
                                            <Icon name="workspace-trusted" isCodicon={true} iconSx={{ fontSize: "14px" }} sx={{ color: "#0e8a6e" }} />
                                            {agentIdHovered && (
                                                <NodeStyles.AgentIdTooltip>
                                                    Agent ID Enabled
                                                </NodeStyles.AgentIdTooltip>
                                            )}
                                        </NodeStyles.AgentIdBadge>
                                    )}
                                </div>
                                <NodeStyles.Description>
                                    {model.node.properties.variable?.value as ReactNode}
                                </NodeStyles.Description>
                            </NodeStyles.Header>
                            <NodeStyles.ActionButtonGroup>
                                {hasError && <DiagnosticsPopUp node={model.node} />}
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
                        {isMenuOpen && (
                            <Popover
                                open={isMenuOpen}
                                anchorEl={anchorEl}
                                handleClose={handleOnMenuClose}
                                sx={{
                                    padding: 0,
                                    borderRadius: 0,
                                }}
                            >
                                <Menu>
                                    <>
                                        {menuItems.map((item) => (
                                            <MenuItem key={item.id} item={item} />
                                        ))}
                                        {!isTypeDefinition && addBreakpoint && <BreakpointMenu
                                            hasBreakpoint={hasBreakpoint}
                                            onAddBreakpoint={onAddBreakpoint}
                                            onRemoveBreakpoint={onRemoveBreakpoint}
                                        />}
                                    </>
                                </Menu>
                            </Popover>
                        )}
                    </NodeStyles.Row>

                    {showMemory && <NodeStyles.MemoryContainer>
                        <NodeStyles.Row readOnly={readOnly}>
                            {memory ? (
                                <NodeStyles.MemoryCard
                                    readOnly={readOnly}
                                    onClick={onMemoryManagerClick}
                                    title="Configure Memory"
                                    onContextMenu={!readOnly ? handleMemoryContextMenu : undefined}
                                    {...releaseBoxHover(setIsBoxHovered)}
                                >
                                    <NodeStyles.Row readOnly={readOnly}>
                                        <div style={{ flex: 1 }}>
                                            <NodeStyles.MemoryTitle>Memory</NodeStyles.MemoryTitle>
                                            <NodeStyles.MemoryMeta>
                                                {(memory.type || "MessageWindowChatMemory").replace(/^ai:/, "")}
                                            </NodeStyles.MemoryMeta>
                                        </div>
                                        <MemoryStoreButton
                                            store={memory.store}
                                            readOnly={readOnly}
                                            onClick={onMemoryStoreClick}
                                        />
                                        <NodeStyles.MenuButton
                                            ref={setMemoryMenuButtonElement}
                                            buttonSx={readOnly ? { cursor: "not-allowed" } : {}}
                                            appearance="icon"
                                            onClick={handleOnMemoryMenuClick}
                                        >
                                            <MoreVertIcon />
                                        </NodeStyles.MenuButton>
                                    </NodeStyles.Row>
                                </NodeStyles.MemoryCard>
                            ) : (
                                <NodeStyles.MemoryButton readOnly={readOnly} onClick={onMemoryManagerClick} title="Add Memory" {...releaseBoxHover(setIsBoxHovered)}>
                                    <Icon name="bi-plus" sx={{ fontSize: "16px", marginRight: "4px" }} />
                                    Add Memory
                                </NodeStyles.MemoryButton>
                            )}
                        </NodeStyles.Row>
                        <Popover
                            open={isMemoryMenuOpen}
                            anchorEl={memoryMenuAnchorEl}
                            handleClose={handleMemoryMenuClose}
                            sx={{
                                padding: 0,
                                borderRadius: 0,
                            }}
                        >
                            <Menu>
                                <>
                                    {memoryMenuItems.map((item) => (
                                        <MenuItem key={item.id} item={item} />
                                    ))}
                                </>
                            </Menu>
                        </Popover>
                    </NodeStyles.MemoryContainer>}

                    {isTypeDefinition ? (
                        (hasPrompt || description) && (
                            <>
                                {!showMemory && <NodeStyles.Divider />}
                                <NodeStyles.DescriptionBlock readOnly={readOnly} onClick={onNodeClick}>
                                    {hasPrompt ? (
                                        <>
                                            <MarkdownWithTooltip
                                                text={sanitizedAgent?.role}
                                                Styled={NodeStyles.Role}
                                                TooltipStyled={NodeStyles.TooltipMarkdown}
                                                containerSx={{ display: "block", width: "100%" }}
                                            />
                                            <MarkdownWithTooltip
                                                text={sanitizedAgent?.instructions}
                                                Styled={NodeStyles.Instructions}
                                                TooltipStyled={NodeStyles.TooltipMarkdown}
                                                containerSx={{ display: "block", width: "100%", height: "100%" }}
                                            />
                                        </>
                                    ) : (
                                        <MarkdownWithTooltip
                                            text={description}
                                            Styled={NodeStyles.AgentDescription}
                                            TooltipStyled={NodeStyles.TooltipMarkdown}
                                            containerSx={{ display: "block", width: "100%", height: "100%" }}
                                        />
                                    )}
                                </NodeStyles.DescriptionBlock>
                            </>
                        )
                    ) : (
                        sanitizedAgent?.role ? (
                            <NodeStyles.Row readOnly={readOnly} onClick={handleOnClick}>
                                <MarkdownWithTooltip
                                    text={sanitizedAgent.role}
                                    Styled={NodeStyles.Role}
                                    TooltipStyled={NodeStyles.TooltipMarkdown}
                                    containerSx={{ display: "block", width: "100%" }}
                                />
                            </NodeStyles.Row>
                        ) : (
                            <NodeStyles.Row readOnly={readOnly} onClick={handleOnClick}>
                                <NodeStyles.RolePlaceholder>Define the agent's role</NodeStyles.RolePlaceholder>
                            </NodeStyles.Row>
                        )
                    )}

                    {!isTypeDefinition && (
                        sanitizedAgent?.instructions ? (
                            <NodeStyles.InstructionsRow readOnly={readOnly} onClick={handleOnClick}>
                                <MarkdownWithTooltip
                                    text={sanitizedAgent.instructions}
                                    Styled={NodeStyles.Instructions}
                                    TooltipStyled={NodeStyles.TooltipMarkdown}
                                    containerSx={{ display: "block", width: "100%", height: "100%" }}
                                />
                            </NodeStyles.InstructionsRow>
                        ) : (
                            <NodeStyles.InstructionsRow readOnly={readOnly} onClick={handleOnClick}>
                                <NodeStyles.InstructionsPlaceholder>
                                    Provide specific instructions on how the agent should behave.
                                </NodeStyles.InstructionsPlaceholder>
                            </NodeStyles.InstructionsRow>
                        )
                    )}
                </NodeStyles.Column>
                <NodeStyles.BottomPortWidget port={model.getPort("out")!} engine={engine} />
            </NodeStyles.Box>

            {(!isTypeDefinition || showModelCircle || tools.length > 0 || skills.length > 0) && <svg
                width={NODE_GAP_X + NODE_HEIGHT + LABEL_HEIGHT + LABEL_WIDTH + 10}
                height={model.node.viewState?.ch}
                viewBox={`0 0 300 ${containerHeight}`}
                style={{ marginLeft: "-10px", position: "relative", zIndex: 1 }}
            >
                {showModelCircle && <g
                    css={css`
                        cursor: ${readOnly ? "default" : "pointer"};
                        &:hover .model-provider-circle {
                            stroke: ${readOnly ? ThemeColors.ON_SURFACE : NODE_BORDER_SELECTED_COLOR};
                        }
                        &:hover .model-provider-label {
                            fill: ${readOnly ? ThemeColors.ON_SURFACE : NODE_BORDER_SELECTED_COLOR};
                            ${readOnly ? "" : HIGH_CONTRAST_HOVER_OUTLINE}
                        }
                        ${readOnly ? "" : css`
                            &:hover .model-provider-hc-ring {
                                ${HIGH_CONTRAST_HOVER_RING_STROKE}
                            }
                        `}
                    `}
                >
                    <circle
                        className="model-provider-circle"
                        cx="80"
                        cy="24"
                        r="22"
                        fill={ThemeColors.SURFACE_DIM}
                        stroke={NODE_BORDER_COLOR}
                        strokeWidth={1.5}
                        strokeDasharray={disabled ? "5 5" : "none"}
                        opacity={disabled ? 0.7 : 1}
                        onClick={onModelEditClick}
                        css={css`
                            transition: stroke 0.4s ease-out;
                        `}
                    >
                        <title>{"Configure Model Provider"}</title>
                    </circle>
                    <circle
                        className="model-provider-hc-ring"
                        cx="80"
                        cy="24"
                        r="24"
                        fill="none"
                        stroke="none"
                        strokeWidth={1.5}
                        style={{ pointerEvents: "none" }}
                    />
                    <TraceAccentPulse isActive={isModelActive} aiColor={aiColor} syncPulseAnimation={syncPulseAnimation} />
                    <foreignObject
                        x="68"
                        y="12"
                        width="44"
                        height="44"
                        fill={ThemeColors.ON_SURFACE}
                        style={{ pointerEvents: "none" }}
                    >
                        {isDefaultModelProviderExpr(model.node.properties?.[modelPropertyKey]?.value)
                            ? <ChoreoIcon size={24} />
                            : <AIModelIcon type={modelProvider?.type} iconUrl={nodeModelIconUrl} />}
                    </foreignObject>

                    {modelProvider?.name && (
                        <text
                            className="model-provider-label"
                            x="110"
                            y="28"
                            textAnchor="start"
                            fill={ThemeColors.ON_SURFACE}
                            fontSize="14px"
                            fontFamily="GilmerRegular"
                            dominantBaseline="middle"
                            onClick={onModelEditClick}
                            css={css`
                                transition: fill 0.4s ease-out;
                            `}
                        >
                            {modelProviderLabel}
                            <title>{modelProviderLabel}</title>
                        </text>
                    )}

                    <TraceAccentLine
                        isActive={isModelActive}
                        aiColor={aiColor}
                        baseStroke={ThemeColors.ON_SURFACE}
                        markerId={`${model.node.id}-arrow-head`}
                        markerStartId={`${model.node.id}-diamond-start`}
                    />
                </g>}

                {tools.map((tool: ToolData, index: number) => {
                    const toolLocked = toolsReadOnly || Boolean(tool.pending);
                    const isToolActive = isToolTraceActive(tool, activeToolNames, activeToolKitNames);
                    return (
                        <g
                            key={index}
                            data-testid={`agent-tool-${tool.name}`}
                            transform={`translate(0, ${(index + 1) * (NODE_HEIGHT + AGENT_NODE_TOOL_GAP) + AGENT_NODE_TOOL_SECTION_GAP
                                })`}
                            opacity={toolLocked ? 0.55 : undefined}
                            onClick={toolLocked ? undefined : (event) => {
                                // A double-click's second click belongs to whatever was here first, e.g. a deleted tool's menu.
                                if (event.detail > 1) {
                                    return;
                                }
                                tool.type == "MCP Server" || tool.type == "A2A Agent" ? onToolClick(tool) : onImplementTool(tool);
                            }}
                            onContextMenu={(e) => {
                                if (!readOnly && !toolLocked) {
                                    e.preventDefault();
                                    handleToolMenuClick(e as any, tool);
                                }
                            }}
                            css={toolLocked ? css`
                                cursor: ${tool.pending ? "progress" : "not-allowed"};
                            ` : css`
                            cursor: ${readOnly || agentNode?.canOpenTool?.(tool) === false ? "default" : "pointer"};
                            transition: opacity 0.4s ease-out;
                            &:hover:not(:has(.tool-target:hover)) circle:first-of-type {
                                stroke: ${NODE_BORDER_SELECTED_COLOR};
                            }
                            &:hover:not(:has(.tool-target:hover)) .tool-hc-ring {
                                ${HIGH_CONTRAST_HOVER_RING_STROKE}
                            }
                            &:hover:not(:has(.tool-target:hover)) foreignObject .connector-icon path {
                                fill: ${NODE_BORDER_SELECTED_COLOR};
                            }
                            &:hover:not(:has(.tool-target:hover)) .tool-label {
                                color: ${NODE_BORDER_SELECTED_COLOR};
                                ${HIGH_CONTRAST_HOVER_OUTLINE}
                            }
                            &:hover:not(:has(.tool-target:hover)) .tool-tooltip {
                                opacity: 1;
                                visibility: visible;
                            }
                            &:hover .tool-menu-button {
                                opacity: 1;
                                visibility: visible;
                            }
                        `}
                        >
                            {toolLocked && <title>{tool.pending ? "Saving the tool..." : "This tool is packaged with the agent and cannot be edited"}</title>}
                            <circle
                                cx="80"
                                cy="24"
                                r="22"
                                fill={ThemeColors.SURFACE_DIM}
                                stroke={NODE_BORDER_COLOR}
                                strokeWidth={1.5}
                                strokeDasharray={disabled ? "5 5" : "none"}
                                opacity={disabled ? 0.7 : 1}
                                css={css`
                                    transition: stroke 0.4s ease-out;
                                `}
                            />
                            <circle
                                className="tool-hc-ring"
                                cx="80"
                                cy="24"
                                r="24"
                                fill="none"
                                stroke="none"
                                strokeWidth={1.5}
                                style={{ pointerEvents: "none" }}
                            />
                            <TraceAccentPulse isActive={isToolActive} aiColor={aiColor} syncPulseAnimation={syncPulseAnimation} />
                            <foreignObject
                                x="68"
                                y="12"
                                width="44"
                                height="44"
                                fill={ThemeColors.ON_SURFACE}
                                style={{ pointerEvents: "none" }}
                            >
                                <div className="connector-icon">
                                    {tool.type === "A2A Agent" ? (
                                        <A2aLogoIcon size={24} />
                                    ) : tool.type === "Agent" ? (
                                        <Icon name="bi-ai-agent" sx={{ fontSize: "24px" }} />
                                    ) : tool.type === "MCP Server" && !tool.path ? (
                                        // No icon URL until saved; ConnectorIcon draws this glyph once there is one.
                                        <Icon name="bi-mcp" sx={{ width: 24, height: 24, fontSize: 24 }} />
                                    ) : resolveModuleFromIconUrl(tool.path) === VOICE_AGENT_MODULE ? (
                                        // A Choreo Cloud knowledge base: the themed mark, since Central's PNG stays dark on dark themes.
                                        <ChoreoIcon size={24} />
                                    ) : tool.path ? (
                                        <ConnectorIcon
                                            url={tool.path}
                                            style={{ width: 24, height: 24, fontSize: 24 }}
                                            fallbackIcon={<Icon name="bi-wrench" sx={TOOL_ICON_SX} iconSx={{ display: "flex" }} />}
                                            codedata={model.node?.codedata}
                                        />
                                    ) : (
                                        <Icon name="bi-wrench" sx={TOOL_ICON_SX} iconSx={{ display: "flex" }} />
                                    )}
                                </div>
                            </foreignObject>

                            {!readOnly && !toolLocked && (
                                <foreignObject
                                    x="60"
                                    y="0"
                                    width="220"
                                    height="48"
                                    css={css`
                                        pointer-events: all;
                                    `}
                                >
                                    <div style={{ width: "100%", height: "100%" }} />
                                </foreignObject>
                            )}

                            <foreignObject
                                x={TOOL_LABEL_X}
                                y="4"
                                width={TOOL_ROW_RIGHT_X - TOOL_LABEL_X}
                                height="48"
                            >
                                <div
                                    css={css`
                                        display: flex;
                                        align-items: center;
                                        gap: ${TOOL_MENU_GAP}px;
                                        height: 100%;
                                        font-family: "GilmerRegular";
                                        font-size: 14px;
                                    `}
                                >
                                    <ToolLabel tool={tool} openView={openView} isToolActive={isToolActive} aiColor={aiColor} />
                                    {!readOnly && !toolLocked && (
                                        <NodeStyles.MenuButton
                                            appearance="icon"
                                            className="tool-menu-button"
                                            onClick={(e) => handleToolMenuClick(e, tool)}
                                            css={css`
                                                flex-shrink: 0;
                                                padding: 2px;
                                                height: ${TOOL_MENU_SIZE}px;
                                                width: ${TOOL_MENU_SIZE}px;
                                                min-width: ${TOOL_MENU_SIZE}px;
                                                opacity: 0;
                                                visibility: hidden;
                                                transition: opacity 0.2s ease-in-out;
                                                pointer-events: all;
                                            `}
                                        >
                                            <MoreVertIcon />
                                        </NodeStyles.MenuButton>
                                    )}
                                </div>
                            </foreignObject>

                            {/* Rendered after the hover-detection overlay above (it spans the same corner
                                with pointer-events: all) so the badge paints on top and still gets hover. */}
                            {tool.requiresApproval && <ApprovalBadge background={ThemeColors.SURFACE_DIM} />}

                            <TraceAccentLine
                                isActive={isToolActive}
                                aiColor={aiColor}
                                baseStroke={ThemeColors.ON_SURFACE}
                                baseDashArray="6 6"
                                markerId={`${model.node.id}-arrow-head-tool-${sanitizeId(tool.name)}`}
                            />

                            {!toolLocked && <foreignObject
                                x="110"
                                y="-10"
                                width="150"
                                height="30"
                                className="tool-tooltip"
                                style={{ pointerEvents: "none" }}
                            >
                                <div
                                    css={css`
                                    background-color: ${ThemeColors.SURFACE_BRIGHT};
                                    color: ${ThemeColors.ON_SURFACE};
                                    padding: 4px 8px;
                                    border-radius: 4px;
                                    font-size: 12px;
                                    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
                                    opacity: 0;
                                    visibility: hidden;
                                    transition: opacity 0.2s ease-in-out;
                                    pointer-events: none;
                                    white-space: nowrap;
                                    font-family: "GilmerRegular";
                                `}
                                >
                                    Click to view {tool.label || tool.name}
                                </div>
                            </foreignObject>}
                        </g>
                    );
                })}

                {skills.map((skill: AgentSkillData, index: number) => {
                    const label = getAgentSkillLabel(skill);
                    const skillLocked = toolsReadOnly || Boolean(skill.pending);
                    const canOpen = !skillLocked && canOpenSkill(skill);
                    const hasMenu = !readOnly && !skillLocked && skillMenuItems(skill).length > 0;
                    // A skill the agent can't load (error) or may not get (warning) says so, in its icon and title.
                    const problem = skill.pending ? undefined : skill.problem;
                    const problemColor = problem?.severity === "error"
                        ? ThemeColors.ERROR : problem ? "var(--vscode-editorWarning-foreground)" : undefined;
                    return (
                        <g
                            key={`skill-${index}`}
                            data-testid={`agent-skill-${label}`}
                            transform={`translate(0, ${skillRowTops.skills[index]})`}
                            // A skill being added is drawn in full, with a spinner, so it reads as added; only a
                            // read-only one is dimmed.
                            opacity={toolsReadOnly ? 0.55 : undefined}
                            data-pending={skill.pending ? "true" : undefined}
                            onClick={canOpen ? (event) => {
                                if (event.detail > 1) {
                                    return;
                                }
                                onOpenSkill(skill);
                            } : undefined}
                            onContextMenu={(e) => {
                                if (hasMenu) {
                                    e.preventDefault();
                                    handleSkillMenuClick(e as any, skill);
                                }
                            }}
                            css={skillLocked ? css`
                                cursor: ${skill.pending ? "progress" : "not-allowed"};
                            ` : css`
                                cursor: ${readOnly || !canOpen ? "default" : "pointer"};
                                transition: opacity 0.4s ease-out;
                                ${canOpen && !readOnly ? css`
                                    &:hover circle:first-of-type {
                                        stroke: ${NODE_BORDER_SELECTED_COLOR};
                                    }
                                    &:hover .tool-hc-ring {
                                        ${HIGH_CONTRAST_HOVER_RING_STROKE}
                                    }
                                    &:hover .skill-icon {
                                        color: ${NODE_BORDER_SELECTED_COLOR};
                                    }
                                    &:hover .tool-label {
                                        color: ${NODE_BORDER_SELECTED_COLOR};
                                        ${HIGH_CONTRAST_HOVER_OUTLINE}
                                    }
                                ` : ""}
                                &:hover .tool-menu-button {
                                    opacity: 1;
                                    visibility: visible;
                                }
                            `}
                        >
                            <title>
                                {problem ? `${problem.severity === "error" ? "Can't load" : "Warning"}: ${problem.message}\n` : ""}
                                {skill.pending
                                    ? "Adding the skill to the agent..."
                                    : toolsReadOnly
                                        ? "This skill is packaged with the agent and cannot be edited"
                                        : !canRemoveAgentSkill(skill)
                                            ? `Set in code: ${skill.source ?? label}`
                                            : skill.path
                                                ? `Skill: ${skill.path}`
                                                : `Inline skill: ${label}`}
                            </title>
                            <circle
                                cx="80"
                                cy="24"
                                r="22"
                                fill={ThemeColors.SURFACE_DIM}
                                stroke={problemColor ?? NODE_BORDER_COLOR}
                                strokeWidth={1.5}
                                strokeDasharray={disabled ? "5 5" : "none"}
                                opacity={disabled ? 0.7 : 1}
                                css={css`
                                    transition: stroke 0.4s ease-out;
                                `}
                            />
                            <circle
                                className="tool-hc-ring"
                                cx="80"
                                cy="24"
                                r="24"
                                fill="none"
                                stroke="none"
                                strokeWidth={1.5}
                                style={{ pointerEvents: "none" }}
                            />
                            <foreignObject x="68" y="12" width="24" height="24" style={{ pointerEvents: "none" }}>
                                <div
                                    className="skill-icon"
                                    data-problem={problem?.severity}
                                    css={css`
                                        color: ${problemColor ?? ThemeColors.ON_SURFACE};
                                        transition: color 0.4s ease-out;
                                        ${skill.pending ? css`
                                            display: flex;
                                            animation: ${skillAddingSpin} 1s linear infinite;
                                        ` : ""}
                                    `}
                                >
                                    <Icon
                                        name={skill.pending ? "loading"
                                            : problem ? (problem.severity === "error" ? "error" : "warning") : "book"}
                                        isCodicon={true}
                                        sx={TOOL_ICON_SX}
                                        iconSx={{ fontSize: "20px", display: "flex" }}
                                    />
                                </div>
                            </foreignObject>

                            {hasMenu && (
                                <foreignObject x="60" y="0" width="220" height="48" css={css`pointer-events: all;`}>
                                    <div style={{ width: "100%", height: "100%" }} />
                                </foreignObject>
                            )}

                            <foreignObject x={TOOL_LABEL_X} y="4" width={TOOL_ROW_RIGHT_X - TOOL_LABEL_X} height="48">
                                <div
                                    css={css`
                                        display: flex;
                                        align-items: center;
                                        gap: ${TOOL_MENU_GAP}px;
                                        height: 100%;
                                        font-family: "GilmerRegular";
                                        font-size: 14px;
                                    `}
                                >
                                    <span
                                        className="tool-label"
                                        css={css`
                                            min-width: 0;
                                            overflow: hidden;
                                            text-overflow: ellipsis;
                                            white-space: nowrap;
                                            color: ${ThemeColors.ON_SURFACE};
                                            transition: color 0.4s ease-out;
                                        `}
                                    >
                                        {label}
                                    </span>
                                    {skill.pending && (
                                        <span
                                            data-testid={`agent-skill-adding-${label}`}
                                            css={css`
                                                flex-shrink: 0;
                                                font-size: 12px;
                                                color: ${ThemeColors.ON_SURFACE_VARIANT};
                                            `}
                                        >
                                            Adding…
                                        </span>
                                    )}
                                    {hasMenu && (
                                        <NodeStyles.MenuButton
                                            appearance="icon"
                                            className="tool-menu-button"
                                            aria-label={`Actions for skill ${label}`}
                                            onClick={(e) => handleSkillMenuClick(e, skill)}
                                            css={css`
                                                flex-shrink: 0;
                                                padding: 2px;
                                                height: ${TOOL_MENU_SIZE}px;
                                                width: ${TOOL_MENU_SIZE}px;
                                                min-width: ${TOOL_MENU_SIZE}px;
                                                opacity: 0;
                                                visibility: hidden;
                                                transition: opacity 0.2s ease-in-out;
                                                pointer-events: all;
                                            `}
                                        >
                                            <MoreVertIcon />
                                        </NodeStyles.MenuButton>
                                    )}
                                </div>
                            </foreignObject>

                            <TraceAccentLine
                                isActive={false}
                                aiColor={aiColor}
                                baseStroke={ThemeColors.ON_SURFACE}
                                baseDashArray="6 6"
                                markerId={`${model.node.id}-arrow-head`}
                            />
                        </g>
                    );
                })}

                {!toolsReadOnly && skills.length > 0 && <Popover
                    open={Boolean(skillAnchorEl)}
                    anchorEl={skillAnchorEl}
                    anchorOrigin={skillMenuOrigin}
                    transformOrigin={skillMenuOrigin}
                    handleClose={handleSkillMenuClose}
                    sx={{ padding: 0, borderRadius: 0 }}
                >
                    <Menu>
                        {selectedSkill && skillMenuItems(selectedSkill).map((item) => <MenuItem key={item.id} item={item} />)}
                    </Menu>
                </Popover>}

                {!toolsReadOnly && agentNode?.onAddSkill && skillRowTops.addSkill !== undefined && (
                    <EdgeAddButton
                        testId="agent-add-skill"
                        anchorX={NODE_EDGE_RIGHT_X}
                        y={skillRowTops.addSkill + 24}
                        side="right"
                        label="Add Skill"
                        title="Add a skill (a SKILL.md folder) the agent loads when a task needs it"
                        onClick={() => !readOnly && agentNode?.onAddSkill?.(model.node)}
                        readOnly={readOnly}
                    />
                )}

                {!toolsReadOnly && <Popover
                    open={isToolMenuOpen}
                    anchorEl={toolAnchorEl}
                    anchorOrigin={toolMenuOrigin}
                    transformOrigin={toolMenuOrigin}
                    handleClose={handleToolMenuClose}
                    sx={{
                        padding: 0,
                        borderRadius: 0,
                    }}
                >
                    <Menu>
                        {selectedTool &&
                            toolMenuItems(selectedTool).map((item) => <MenuItem key={item.id} item={item} />)}
                    </Menu>
                </Popover>}

                {!toolsReadOnly && agentNode?.onAddTool && (
                    <EdgeAddButton
                        testId="agent-add-tool"
                        anchorX={NODE_EDGE_RIGHT_X}
                        y={getAgentAddToolRowTop(agentInfo) + 24}
                        side="right"
                        label="Add Tool"
                        title="Add a tool or MCP server for this agent to call"
                        onClick={onAddToolClick}
                        readOnly={readOnly}
                    />
                )}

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
                        <polygon points="0,4 0,0 4,2" fill={ThemeColors.ON_SURFACE}></polygon>
                    </marker>

                    <marker
                        id={`${model.node.id}-arrow-head-active`}
                        markerWidth="4"
                        markerHeight="4"
                        refX="3"
                        refY="2"
                        viewBox="0 0 4 4"
                        orient="auto"
                    >
                        <polygon points="0,4 0,0 4,2" fill={aiColor}></polygon>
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
                            fill={ThemeColors.SURFACE_DIM}
                            stroke={ThemeColors.ON_SURFACE}
                            strokeWidth="1"
                        />
                    </marker>
                    {tools.map((tool: ToolData) => (
                        <React.Fragment key={tool.name}>
                            <marker
                                id={`${model.node.id}-arrow-head-tool-${sanitizeId(tool.name)}`}
                                markerWidth="4"
                                markerHeight="4"
                                refX="3"
                                refY="2"
                                viewBox="0 0 4 4"
                                orient="auto"
                            >
                                <polygon points="0,4 0,0 4,2" fill={ThemeColors.ON_SURFACE}></polygon>
                            </marker>

                            <marker
                                id={`${model.node.id}-arrow-head-tool-${sanitizeId(tool.name)}-active`}
                                markerWidth="4"
                                markerHeight="4"
                                refX="3"
                                refY="2"
                                viewBox="0 0 4 4"
                                orient="auto"
                            >
                                <polygon points="0,4 0,0 4,2" fill={aiColor}></polygon>
                            </marker>
                        </React.Fragment>
                    ))}
                </defs>
            </svg>}
            <ThemeListener onThemeChange={handleThemeChange} />
        </NodeStyles.Node>
    );
}
