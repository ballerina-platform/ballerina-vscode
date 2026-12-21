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
import { PortWidget } from "@projectstorm/react-diagrams-core";
import { CDAutomation, CDService, CDWorkflow, CDWorkflowEvent, CDWorkflowHumanTask, resolveBrandIcon, toIconDescriptor, toThemedSvgDataUri, toDisplayPath } from "@wso2/ballerina-core";
import { Item, Menu, MenuItem, Popover, ImageWithFallback, Icon } from "@wso2/ui-toolkit";
import { A2aIcon, DurableAgentIcon } from "@wso2/bi-diagram";
import { useDiagramContext } from "../../../DiagramContext";
import { useDeleteConfirm } from "../../../DeleteConfirm/useDeleteConfirm";
import { HttpIcon, TaskIcon } from "../../../../resources";
import { MoreVertIcon } from "../../../../resources/icons/nodes/MoreVertIcon";
import { getEntryNodeFunctionPortName, getWorkflowEventPortName } from "../../../../utils/diagram";
import { PREVIEW_COUNT, SHOW_ALL_THRESHOLD } from "../../../Diagram";
import { VIEW_ALL_RESOURCES_PORT_NAME, BaseNodeWidgetProps, EntryNodeModel } from "../EntryNodeModel";
import { useClickWithDragTolerance } from "../../../../hooks/useClickWithDragTolerance";
import {
    Node,
    Box,
    ServiceBox,
    Header,
    Title,
    Description,
    IconWrapper,
    MenuButton,
    ViewAllButton,
    ViewAllButtonWrapper,
    FunctionBoxWrapper,
    StyledServiceBox,
    ResourceAccessor,
    EventTypeText,
    RowIconWrapper,
    PlayButtonCircle,
    PlayButtonPortWrapper,
    colors
} from "./styles";

const getNodeTitle = (model: EntryNodeModel) => {
    if (model.type === "workflow") {
        return (model.node as CDWorkflow).symbol || "";
    }
    const serviceOrAutomation = model.node as CDService | CDAutomation;
    if (serviceOrAutomation.displayName) {
        return serviceOrAutomation.displayName;
    }
    if ((model.node as CDService).absolutePath) {
        return toDisplayPath((model.node as CDService).absolutePath);
    }
    return "";
};

const isDurableAgentWorkflow = (model: EntryNodeModel) =>
    model.type === "workflow" && (model.node as CDWorkflow).kind === "DURABLE_AGENT";

const getNodeDescription = (model: EntryNodeModel) => {
    if (model.type === "automation") {
        return "Automation";
    }
    if (model.type === "workflow") {
        return isDurableAgentWorkflow(model) ? "Durable Agentic Workflow" : "Durable Workflow";
    }
    // Service
    if ((model.node as CDService).type) {
        return (model.node as CDService).type.replace(":Listener", ":Service");
    }
    return "Service";
};

export function getColorByMethod(method: string) {
    switch (method.toUpperCase()) {
        case "GET":
            return colors.GET;
        case "PUT":
            return colors.PUT;
        case "POST":
            return colors.POST;
        case "DELETE":
            return colors.DELETE;
        case "PATCH":
            return colors.PATCH;
        case "OPTIONS":
            return colors.OPTIONS;
        case "HEAD":
            return colors.HEAD;
        default:
            return '#876036'; // Default color
    }
}

const HTTP_SERVICE_TYPE = "http:Service";
const A2A_SERVICE_TYPE = "a2a:Service";

/**
 * The last-resort icon once a service's descriptor images are missing or fail to load: the bundled
 * HTTP glyph for any `http:` service type, the module's brand glyph (e.g. `grpc`) when it has one,
 * else a generic globe.
 */
function getServiceFallbackIcon(service: CDService) {
    const moduleName = service.type?.split(":")[0];
    if (moduleName === "http") {
        return <HttpIcon />;
    }
    if (moduleName === "a2a") {
        return <A2aIcon size={24} />;
    }
    const brand = resolveBrandIcon(moduleName);
    return (
        <Icon
            name={brand?.glyph ?? "bi-globe"}
            sx={{ fontSize: 24, width: 24, height: 24, ...(brand?.color ? { color: brand.color } : {}) }}
        />
    );
}

/**
 * Renders a service's icon following the descriptor's representation order: the theme-specific SVG
 * pair first, then the single `url` image, then {@link getServiceFallbackIcon}. Each step falls
 * through on a load failure, so a connector shipping an SVG the browser refuses still gets its `url`
 * image rather than an empty icon slot.
 *
 * HTTP is drawn with the diagram's own bundled glyph rather than the descriptor, the way `ai` and
 * `graphql` get their own widgets in {@link EntryNodeWidget}: it's the diagram's most common node
 * and the one the canvas already has an icon designed for, so it should not depend on a remote
 * package image that the theme can't follow and the webview may not be able to reach.
 */
export function getServiceIcon(service: CDService) {
    if (service.type === HTTP_SERVICE_TYPE) {
        return <HttpIcon />;
    }
    if (service.type === A2A_SERVICE_TYPE) {
        return <A2aIcon size={24} />;
    }
    const descriptor = toIconDescriptor(service.icon);
    const svgDataUri = toThemedSvgDataUri(descriptor);
    const urlIcon = <ImageWithFallback imageUrl={descriptor?.url ?? ""} fallbackEl={getServiceFallbackIcon(service)} />;
    if (svgDataUri) {
        return <ImageWithFallback imageUrl={svgDataUri} fallbackEl={urlIcon} />;
    }
    return urlIcon;
}

export function FunctionBox(props: { func: any; model: EntryNodeModel; engine: any; readonly?: boolean }) {
    const { func, model, engine, readonly } = props;
    const [isHovered, setIsHovered] = useState(false);
    const { onFunctionSelect } = useDiagramContext();

    const handleOnClick = () => {
        onFunctionSelect(func);
    };

    return (
        <FunctionBoxWrapper>
            <StyledServiceBox
                hovered={isHovered}
                onClick={() => !readonly ? handleOnClick() : undefined}
                onMouseEnter={() => !readonly && setIsHovered(true)}
                onMouseLeave={() => !readonly && setIsHovered(false)}
                readonly={readonly}
            >
                {func.accessor && (
                    <ResourceAccessor color={getColorByMethod(func.accessor)}>
                        {func.accessor}
                    </ResourceAccessor>
                )}
                {func.path && (
                    <Title hovered={isHovered}>
                        {`/${toDisplayPath(func.path)}`}
                    </Title>
                )}
                {func.name && <Title hovered={isHovered}>{func.name}</Title>}
            </StyledServiceBox>
            <PortWidget port={model.getPort(getEntryNodeFunctionPortName(func))!} engine={engine} />
        </FunctionBoxWrapper>
    );
}

function WorkflowEventBox(props: { event: CDWorkflowEvent; model: EntryNodeModel; engine: any }) {
    const { event, model, engine } = props;

    return (
        <FunctionBoxWrapper>
            <PortWidget port={model.getPort(getWorkflowEventPortName(event))!} engine={engine} />
            <StyledServiceBox hovered={false} readonly={true} title={event.type}>
                <RowIconWrapper>
                    <Icon name="bi-import" sx={{ fontSize: 16, width: 16, height: 16 }} />
                </RowIconWrapper>
                <Title hovered={false}>{event.name}</Title>
                <EventTypeText>Data Event</EventTypeText>
            </StyledServiceBox>
        </FunctionBoxWrapper>
    );
}

function WorkflowHumanTaskBox(props: { humanTask: CDWorkflowHumanTask }) {
    const { humanTask } = props;

    return (
        <FunctionBoxWrapper>
            <StyledServiceBox hovered={false} readonly={true}>
                <RowIconWrapper>
                    <Icon name="bi-user" sx={{ fontSize: 16, width: 16, height: 16 }} />
                </RowIconWrapper>
                <Title hovered={false}>{humanTask.name}</Title>
                <EventTypeText>Human Task</EventTypeText>
            </StyledServiceBox>
        </FunctionBoxWrapper>
    );
}

export function GeneralServiceWidget({ model, engine }: BaseNodeWidgetProps) {
    const [isHovered, setIsHovered] = useState(false);
    const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | SVGSVGElement>(null);
    const { readonly } = useDiagramContext();

    const {
        onServiceSelect,
        onAutomationSelect,
        onWorkflowSelect,
        expandedNodes,
        onToggleNodeExpansion
    } = useDiagramContext();

    const isMenuOpen = Boolean(menuAnchorEl);
    const { requestDelete, deleteConfirm } = useDeleteConfirm(model.node, getNodeTitle(model));

    const handleOnClick = () => {
        if (model.type === "service") {
            onServiceSelect(model.node as CDService);
        } else if (model.type === "workflow") {
            onWorkflowSelect?.(model.node as CDWorkflow);
        } else {
            onAutomationSelect(model.node as CDAutomation);
        }
    };

    const { handleMouseDown, handleMouseUp } = useClickWithDragTolerance(handleOnClick);

    const handleToggleExpansion = (event: React.MouseEvent) => {
        event.stopPropagation();
        onToggleNodeExpansion(model.node.uuid);
    };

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

    const serviceFunctions = [];
    if (model.type !== "workflow") {
        if ((model.node as CDService).remoteFunctions?.length > 0) {
            serviceFunctions.push(...(model.node as CDService).remoteFunctions);
        }
        if ((model.node as CDService).resourceFunctions?.length > 0) {
            serviceFunctions.push(...(model.node as CDService).resourceFunctions);
        }
    }

    const isExpanded = expandedNodes.has(model.node.uuid);
    const hasMoreFunctions = serviceFunctions.length > 3;

    let visibleFunctions;
    if (serviceFunctions.length <= SHOW_ALL_THRESHOLD || isExpanded) {
        visibleFunctions = serviceFunctions;
    } else {
        visibleFunctions = serviceFunctions.slice(0, PREVIEW_COUNT);
    }

    const nodeIcon = (() => {
        switch (model.type) {
            case "workflow":
                return isDurableAgentWorkflow(model)
                    ? <DurableAgentIcon size={24} />
                    : <Icon name="bi-flowchart" sx={{ fontSize: 24, width: 24, height: 24 }} />;
            case "automation":
                return <TaskIcon />;
            case "service":
                return getServiceIcon(model.node as CDService);
            default:
                return <HttpIcon />;
        }
    })();

    return (
        <Node>
            {/* PortWidget itself renders a bare, zero-height div, so its reported link-anchor
                position is exactly wherever the flex row centers it - no margin nudge here, or
                "in"/"out" would sit off that center by different amounts (see getPortAnchorY,
                which assumes dead center for both) and every link's straight leg would render
                with a small, otherwise-unexplained slope. */}
            {model.type !== "workflow" && <PortWidget port={model.getPort("in")!} engine={engine} />}
            <Box hovered={!readonly && isHovered}>
                {model.type === "workflow" && (
                    // Explicit "run workflow" target: workflow:run edges point at this play button
                    <PlayButtonCircle>
                        <Icon isCodicon name="play" sx={{ fontSize: 14, width: 14, height: 14 }} />
                        <PlayButtonPortWrapper>
                            <PortWidget port={model.getPort("in")!} engine={engine} />
                        </PlayButtonPortWrapper>
                    </PlayButtonCircle>
                )}
                <ServiceBox
                    data-testid={`entry-node-${model.type}`}
                    onMouseEnter={() => !readonly && setIsHovered(true)}
                    onMouseLeave={() => !readonly && setIsHovered(false)}
                    onMouseDown={!readonly ? handleMouseDown : undefined}
                    onMouseUp={!readonly ? handleMouseUp : undefined}
                    readonly={readonly}
                >
                    <IconWrapper>{nodeIcon}</IconWrapper>
                    <Header hovered={!readonly && isHovered}>
                        <Title hovered={!readonly && isHovered}>{getNodeTitle(model)}</Title>
                        <Description>{getNodeDescription(model)}</Description>
                    </Header>
                    <MenuButton
                        data-testid={`entry-node-${model.type}-menu`}
                        disabled={readonly}
                        appearance="icon"
                        onClick={!readonly ? handleOnMenuClick : undefined}
                        onMouseDown={!readonly ? handleMenuMouseDown : undefined}
                        onMouseUp={!readonly ? handleMenuMouseUp : undefined}
                    >
                        <MoreVertIcon />
                    </MenuButton>
                </ServiceBox>
                {visibleFunctions.map((serviceFunction) => (
                    <FunctionBox
                        key={getEntryNodeFunctionPortName(serviceFunction)}
                        func={serviceFunction}
                        model={model}
                        engine={engine}
                        readonly={readonly}
                    />
                ))}

                {model.type === "workflow" &&
                    ((model.node as CDWorkflow).events ?? []).map((event) => (
                        <WorkflowEventBox key={getWorkflowEventPortName(event)} event={event} model={model} engine={engine} />
                    ))}

                {model.type === "workflow" &&
                    ((model.node as CDWorkflow).humanTasks ?? []).map((humanTask, index) => (
                        <WorkflowHumanTaskBox key={`${humanTask.name}-${index}`} humanTask={humanTask} />
                    ))}

                {hasMoreFunctions && !isExpanded && (
                    <ViewAllButtonWrapper>
                        <ViewAllButton onClick={handleToggleExpansion}>
                            Show More Resources
                        </ViewAllButton>
                        <PortWidget port={model.getPort(VIEW_ALL_RESOURCES_PORT_NAME)!} engine={engine} />
                    </ViewAllButtonWrapper>
                )}

                {hasMoreFunctions && isExpanded && (
                    <ViewAllButton onClick={handleToggleExpansion}>
                        Show Fewer Resources
                    </ViewAllButton>
                )}
            </Box>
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
            {/* Same bare-div reasoning as the "in" port above. */}
            <PortWidget port={model.getPort("out")!} engine={engine} />
            {deleteConfirm}
        </Node>
    );
}
