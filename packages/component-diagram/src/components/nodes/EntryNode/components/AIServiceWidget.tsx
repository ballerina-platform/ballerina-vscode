/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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

import React, { useState } from "react";
import styled from "@emotion/styled";
import { PortWidget } from "@projectstorm/react-diagrams-core";
import { AI_CHAT_RESOURCE_NAME, AI_DECISION_RESOURCE_NAME, CDService, toDisplayPath } from "@wso2/ballerina-core";
import { Item, Menu, MenuItem, Popover, Icon, ThemeColors } from "@wso2/ui-toolkit";
import { useDiagramContext } from "../../../DiagramContext";
import { useDeleteConfirm } from "../../../DeleteConfirm/useDeleteConfirm";
import { MoreVertIcon } from "../../../../resources/icons/nodes/MoreVertIcon";
import { NODE_BORDER_COLOR } from "../../../../resources/constants";
import { BaseNodeWidgetProps, EntryNodeModel } from "../EntryNodeModel";
import { useClickWithDragTolerance } from "../../../../hooks/useClickWithDragTolerance";
import { FunctionBox } from "./GeneralWidget";
import {
    Node,
    Box,
    ServiceBox,
    Header,
    Title,
    Description,
    IconWrapper,
    MenuButton,
} from "./styles";

type NodeStyleProp = { hovered: boolean };

const DashedBox = styled.div<NodeStyleProp>`
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    align-items: center;
    gap: 8px;
    width: 100%;
    border: 2.5px dashed
        ${(props: NodeStyleProp) => (props.hovered ? ThemeColors.HIGHLIGHT : NODE_BORDER_COLOR)};
    border-radius: 8px;
    background-color: ${ThemeColors.SURFACE_DIM};
    padding: 8px;
`;

const IconWithBadge = styled.div`
    position: relative;
    padding: 4px;
    max-width: 32px;
    svg {
        fill: ${ThemeColors.ON_SURFACE};
    }
    > div:first-child {
        width: 24px;
        height: 24px;
        font-size: 24px;
    }
`;

const BeakerBadge = styled.span`
    position: absolute;
    bottom: -2px;
    right: -8px;
    font-size: 8px;
    color: var(--vscode-editorWarning-foreground, #cca700);
`;

const isTestService = (model: EntryNodeModel): boolean => {
    const filePath = (model.node as CDService)?.location?.filePath || '';
    return filePath.endsWith('_agent_chat.bal');
};

// Utility functions specific to AI Service
const getNodeTitle = (model: EntryNodeModel) => {
    const serviceName = (model.node as any)?.serviceName ||
        (model.node as any)?.name ||
        "AI Agent Service";
    return serviceName.replace(/^\//, '');
};

const getNodeDescription = (model: EntryNodeModel) => {
    if ((model.node as CDService).absolutePath) {
        return toDisplayPath((model.node as CDService).absolutePath);
    }
    return (model.node as any)?.serviceName ||
        (model.node as any)?.name ||
        "";
};

export function AIServiceWidget({ model, engine }: BaseNodeWidgetProps) {
    const [isHovered, setIsHovered] = useState(false);
    const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | SVGSVGElement>(null);

    const { onServiceSelect, readonly } = useDiagramContext();
    const isMenuOpen = Boolean(menuAnchorEl);
    const { requestDelete, deleteConfirm } = useDeleteConfirm(model.node, getNodeTitle(model));

    const resourceFunctions = (model.node as CDService).resourceFunctions ?? [];
    const chatFunction = resourceFunctions.find(fn => fn.path === AI_CHAT_RESOURCE_NAME);
    const decisionFunction = resourceFunctions.find(fn => fn.path === AI_DECISION_RESOURCE_NAME);

    // The outer box always opens the service's resource listing, exactly as a REST service node
    // does. Deliberately independent of whether HITL is wired: a node whose click target silently
    // changed once a `decision` resource appeared would be unpredictable.
    const handleOnClick = () => {
        onServiceSelect(model.node as CDService);
    };

    const { handleMouseDown, handleMouseUp } = useClickWithDragTolerance(handleOnClick);

    const handleOnMenuClick = (event: React.MouseEvent<HTMLElement | SVGSVGElement>) => {
        event.stopPropagation();
        setMenuAnchorEl(event.currentTarget);
    };

    const handleOnMenuClose = () => {
        setMenuAnchorEl(null);
    };

    const handleMenuMouseDown = (event: React.MouseEvent) => {
        event.stopPropagation();
    };

    const handleMenuMouseUp = (event: React.MouseEvent) => {
        event.stopPropagation();
    };

    const handleDelete = () => {
        requestDelete(menuAnchorEl);
        handleOnMenuClose();
    };

    const menuItems: Item[] = [
        { id: "edit", label: "Edit", onClick: () => handleOnClick() },
        { id: "delete", label: "Delete", onClick: () => handleDelete() },
    ];

    const isTest = isTestService(model);
    const BoxComponent = isTest ? DashedBox : Box;

    return (
        <Node>
            {/* PortWidget itself renders a bare, zero-height div - see GeneralWidget.tsx's "in"
                port for the full anchor-alignment rationale. */}
            <PortWidget port={model.getPort("in")!} engine={engine} />
            <BoxComponent hovered={isHovered}>
                <ServiceBox
                    onMouseEnter={() => !readonly && setIsHovered(true)}
                    onMouseLeave={() => !readonly && setIsHovered(false)}
                    onMouseDown={!readonly ? handleMouseDown : undefined}
                    onMouseUp={!readonly ? handleMouseUp : undefined}
                    readonly={readonly}
                >
                    {isTest ? (
                        <IconWithBadge>
                            <Icon name="bi-ai-agent" />
                            <BeakerBadge className="codicon codicon-beaker" />
                        </IconWithBadge>
                    ) : (
                        <IconWrapper><Icon name="bi-ai-agent" /></IconWrapper>
                    )}
                    <Header hovered={isHovered} inactive={readonly}>
                        <Title hovered={isHovered}>{getNodeTitle(model)}</Title>
                        <Description>{getNodeDescription(model)}</Description>
                    </Header>
                    <MenuButton
                        appearance="icon"
                        onClick={!readonly ? handleOnMenuClick : undefined}
                        onMouseDown={!readonly ? handleMenuMouseDown : undefined}
                        onMouseUp={!readonly ? handleMenuMouseUp : undefined}
                        disabled={readonly}
                    >
                        <MoreVertIcon />
                    </MenuButton>
                </ServiceBox>
                {chatFunction && (
                    <FunctionBox func={chatFunction} model={model} engine={engine} readonly={readonly} />
                )}
                {decisionFunction && (
                    <FunctionBox func={decisionFunction} model={model} engine={engine} readonly={readonly} />
                )}
            </BoxComponent>

            <Popover
                open={isMenuOpen}
                anchorEl={menuAnchorEl}
                handleClose={handleOnMenuClose}
                sx={{
                    padding: 0,
                    borderRadius: 0,
                }}
            >
                <Menu>
                    {menuItems.map((item) => (
                        <MenuItem key={item.id} item={item} />
                    ))}
                </Menu>
            </Popover>

            <PortWidget port={model.getPort("out")!} engine={engine} />
            {/* Every resource now has a visible row carrying its own inline PortWidget, so there is
                no anonymous chat port here — registering the same port twice would conflict. */}
            {deleteConfirm}
        </Node>
    );
}
