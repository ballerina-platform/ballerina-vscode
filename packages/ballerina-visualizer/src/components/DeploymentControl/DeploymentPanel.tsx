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

import React, { ReactNode, useCallback, useState } from "react";
import styled from "@emotion/styled";
import { useQuery } from "@tanstack/react-query";
import {
    ProjectStructure,
    ProjectStructureResponse,
    isSamePath,
    BI_COMMANDS,
    BuildMode,
    ProductMode,
    hasWorkflowArtifacts,
    DIRECTORY_MAP,
    isMcpModule,
} from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import type { AgentManagerStatus } from "@wso2/ballerina-core";
import { Typography, Codicon, ProgressRing, Button, Divider, CheckBox, ThemeColors } from "@wso2/ui-toolkit";
import { VSCodeLink } from "@vscode/webview-ui-toolkit/react";
import { IOpenInConsoleCmdParams, WICommandIds } from "@wso2/wso2-platform-core";
import { useCloudName, usePlatformExtContext } from "../../providers/platform-ext-ctx-provider";
import { DeploymentControlState, WorkspaceIcpState, useWorkspaceIcp } from "../../hooks/useDeploymentControl";
import { getWorkspaceDeploymentState } from "../../views/BI/PackageOverview/utils";
import { AgentManagerSection, agentManagerTag, useAgentManagerStatus } from "./AgentManagerSection";
import { McpPublishSection, mcpPublishTag, useMcpPublishStatus } from "./McpPublishSection";
import { FoundrySection } from "./FoundrySection";
import { AgentCoreSection } from "./AgentCoreSection";
import { useProductMode } from "../../hooks/useProductMode";
import { WorkflowRuntime, WorkflowSection, useWorkflowRuntime } from "./WorkflowSection";
import { DeployTargetCard, deployTag } from "./DeployFlow/DeployTargetCard";
import { DeployTarget, useDeployStatus } from "./DeployFlow/deployBackend";
import { BatchDeployCard, batchPackages, batchTag, useBatchStatuses } from "./DeployFlow/BatchDeployWizard";

const Title = styled(Typography)`
    margin: 8px 0;
`;

const WSO2_CLOUD_DOCS = "https://choreolabs.com/integration-platform/docs/deploy/cloud/push-from-ide/";
const ICP_DOCS = "https://choreolabs.com/integrator/integration-control-plane/";
const NOT_DEPLOYABLE = "No deployable integration found";
// The module of `azure:FoundryListener`; a service on it runs as a Microsoft Foundry hosted agent.
const FOUNDRY_MODULE = "ai.azure";
// The module of `agentcore:Listener`; a service on it runs on Amazon Bedrock AgentCore Runtime.
const AGENTCORE_MODULE = "ai.aws.bedrock.agentcore";

const ButtonContainer = styled.div`
    display: flex;
    align-items: flex-end;
    gap: 8px;
`;

const StackedButtons = styled.div`
    display: flex;
    flex-direction: column;
    gap: 8px;
    & > div { width: 100%; }
    & vscode-button { width: 100%; }
`;

const ConsoleRow = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    & > :first-of-type { flex: 1; }
`;

export const SidePanel = styled.div<{ collapsed?: boolean }>`
    flex: 0 0 ${(props: { collapsed?: boolean }) => (props.collapsed ? "0" : "320px")};
    width: ${(props: { collapsed?: boolean }) => (props.collapsed ? "0" : "320px")};
    margin-left: ${(props: { collapsed?: boolean }) => (props.collapsed ? "0" : "16px")};
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    opacity: ${(props: { collapsed?: boolean }) => (props.collapsed ? 0 : 1)};
    // visibility (not display) keeps the collapsed panel out of the tab order while still animating.
    visibility: ${(props: { collapsed?: boolean }) => (props.collapsed ? "hidden" : "visible")};
    transition: opacity 180ms ease, flex-basis 220ms ease, width 220ms ease, margin-left 220ms ease, visibility 220ms;
`;

const DEPLOY_PANEL_COLLAPSED_KEY = "ballerina.agentBuilderOverview.deployPanelCollapsed";

// Unlike the integrator overview, the drawer starts collapsed here until the user opens it once.
// Storage may be unavailable/quota-restricted in the webview — fall back to that same default.
function loadDeployCollapsed(): boolean {
    try {
        return localStorage.getItem(DEPLOY_PANEL_COLLAPSED_KEY) !== "false";
    } catch {
        return true;
    }
}

function storeDeployCollapsed(collapsed: boolean): void {
    try {
        localStorage.setItem(DEPLOY_PANEL_COLLAPSED_KEY, String(collapsed));
    } catch {
        return;
    }
}

/** Collapsed state of the Agent Builder Deploy drawer, shared by the project and integration pages. */
export function useDeployPanelCollapsed(): [boolean, () => void] {
    const [collapsed, setCollapsed] = useState<boolean>(loadDeployCollapsed);
    const toggle = useCallback(() => {
        setCollapsed((prev) => {
            storeDeployCollapsed(!prev);
            return !prev;
        });
    }, []);
    return [collapsed, toggle];
}

interface DeploymentOptionContainerProps {
    isExpanded: boolean;
}

export const DeploymentOptionContainer = styled.div<DeploymentOptionContainerProps>`
    cursor: pointer;
    border: ${(props: DeploymentOptionContainerProps) => props.isExpanded ? '1px solid var(--vscode-welcomePage-tileBorder)' : 'none'};
    background: ${(props: DeploymentOptionContainerProps) => props.isExpanded ? 'var(--vscode-welcomePage-tileBackground)' : 'transparent'};
    border-radius: 6px;
    display: flex;
    overflow: hidden;
    width: 100%;
    padding: 10px;
    flex-direction: column;
    margin-bottom: 8px;

    &:hover {
        background: var(--vscode-welcomePage-tileHoverBackground);
    }
`;

export const DeploymentHeader = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    h3 {
        font-size: 13px;
        font-weight: 600;
        margin: 0;
        width: 100%;
    }
`;

interface DeploymentBodyProps {
    isExpanded: boolean;
}

export const DeploymentBody = styled.div<DeploymentBodyProps>`
    max-height: ${(props: DeploymentBodyProps) => props.isExpanded ? '200px' : '0'};
    overflow: hidden;
    transition: max-height 0.3s ease-in-out;
    margin-top: ${(props: DeploymentBodyProps) => props.isExpanded ? '8px' : '0'};
`;

export interface DeploymentOptionProps {
    title: ReactNode;
    description: string;
    buttonText: string;
    isExpanded: boolean;
    onToggle: () => void;
    onDeploy: () => void;
    learnMoreLink?: string;
    hasDeployableIntegration?: boolean;
    disabledTooltip?: string;
    secondaryAction?: {
        description: string;
        buttonText: string;
        onClick: () => void;
    };
}

export function DeploymentOption({
    title,
    description,
    buttonText,
    isExpanded,
    onToggle,
    onDeploy,
    learnMoreLink,
    secondaryAction,
    hasDeployableIntegration,
    disabledTooltip,
}: DeploymentOptionProps) {
    const { rpcClient } = useRpcContext();

    const openLearnMoreURL = () => {
        rpcClient.getCommonRpcClient().openExternalUrl({
            url: learnMoreLink
        })
    };

    return (
        <DeploymentOptionContainer
            isExpanded={isExpanded}
            onClick={onToggle}
        >
            <DeploymentHeader>
                {isExpanded ? (
                    <Codicon
                        name={'triangle-down'}
                        sx={{ color: 'var(--vscode-textLink-foreground)' }}
                    />
                ) : (
                    <Codicon
                        name={'triangle-right'}
                        sx={{ color: 'inherit' }}
                    />
                )}
                <h3>{title}</h3>
            </DeploymentHeader>
            <DeploymentBody isExpanded={isExpanded}>
                <p style={{ marginTop: 8 }}>
                    {description}
                    {learnMoreLink && (
                        <VSCodeLink onClick={openLearnMoreURL} style={{ marginLeft: '4px' }}>Learn more</VSCodeLink>
                    )}
                </p>
                <Button
                    appearance="secondary"
                    onClick={(e) => {
                        e.stopPropagation();
                        onDeploy();
                    }}
                    disabled={!hasDeployableIntegration}
                    tooltip={hasDeployableIntegration ? "" : (disabledTooltip ?? "No deployable integration found")}
                >
                    {buttonText}
                </Button>
                {secondaryAction && (
                    <>
                        <p>{secondaryAction.description}</p>
                        <Button appearance="primary" onClick={(e) => {
                            e.stopPropagation();
                            secondaryAction.onClick()
                        }} sx={{ marginTop: 8 }}>
                            {secondaryAction.buttonText}
                        </Button>
                    </>
                )}
            </DeploymentBody>
        </DeploymentOptionContainer>
    );
}

const SectionLead = styled.p`
    margin: -4px 0 8px;
    color: var(--vscode-descriptionForeground);
`;

const ItemContainer = styled.div<{ isExpanded: boolean }>`
    border: 1px solid ${(props: { isExpanded: boolean }) => (props.isExpanded ? "var(--vscode-welcomePage-tileBorder)" : "transparent")};
    background: ${(props: { isExpanded: boolean }) => (props.isExpanded ? "var(--vscode-welcomePage-tileBackground)" : "transparent")};
    border-radius: 6px;
    margin-bottom: 4px;
`;

const ItemHeader = styled.button`
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px;
    background: transparent;
    border: 0;
    border-radius: 6px;
    color: inherit;
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
    &:hover {
        background: var(--vscode-welcomePage-tileHoverBackground);
    }
`;

const ItemBody = styled.div`
    padding: 0 10px 12px 32px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    p {
        margin: 0;
    }
`;

const Tag = styled.span`
    font-size: 11px;
    font-weight: 400;
    line-height: 18px;
    padding: 0 6px;
    border-radius: 9px;
    background: var(--vscode-badge-background);
    color: var(--vscode-badge-foreground);
`;

interface DrawerItemProps {
    title: string;
    tag?: string;
    isExpanded: boolean;
    onToggle: () => void;
    children: ReactNode;
}

function DrawerItem({ title, tag, isExpanded, onToggle, children }: DrawerItemProps) {
    return (
        <ItemContainer isExpanded={isExpanded}>
            <ItemHeader type="button" aria-expanded={isExpanded} onClick={onToggle}>
                {/* The codicon glyph would otherwise lead the button's accessible name. */}
                <span aria-hidden="true" style={{ display: "contents" }}>
                    <Codicon
                        name={isExpanded ? "triangle-down" : "triangle-right"}
                        sx={{ color: isExpanded ? "var(--vscode-textLink-foreground)" : "inherit" }}
                    />
                </span>
                <span>{title}</span>
                {tag && !isExpanded && <Tag>{tag}</Tag>}
            </ItemHeader>
            {isExpanded && <ItemBody>{children}</ItemBody>}
        </ItemContainer>
    );
}

function LearnMore({ url }: { url: string }) {
    const { rpcClient } = useRpcContext();
    return (
        <VSCodeLink onClick={() => rpcClient.getCommonRpcClient().openExternalUrl({ url })} style={{ marginLeft: 4 }}>
            Learn More
        </VSCodeLink>
    );
}

function useWso2Cloud(projectPath: string, enabled = true) {
    const { rpcClient } = useRpcContext();
    const { platformExtState } = usePlatformExtContext();
    const [isRefreshing, setIsRefreshing] = useState(false);
    const { data, isLoading, refetch } = useQuery({
        queryKey: ["project-devant-metadata", projectPath],
        queryFn: () => rpcClient.getBIDiagramRpcClient().getWorkspaceDevantMetadata(),
        enabled: enabled && platformExtState.isExtInstalled,
        refetchInterval: 5000,
    });
    const projectMeta = data?.projectsMetadata?.find((meta) => isSamePath(meta.projectPath, projectPath));

    const refresh = async () => {
        setIsRefreshing(true);
        try {
            await rpcClient.getCommonRpcClient().executeCommand({ commands: [WICommandIds.RefreshDirectoryContext] });
            await refetch();
        } finally {
            setIsRefreshing(false);
        }
    };

    return {
        data,
        available: platformExtState.isExtInstalled && !isLoading,
        isDeployed: !!data?.isLoggedIn && !!projectMeta?.hasComponent,
        hasLocalChanges: !!projectMeta?.hasLocalChanges,
        isRefreshing,
        refresh,
    };
}

interface Wso2CloudBodyProps {
    cloud: Pick<ReturnType<typeof useWso2Cloud>, "isDeployed" | "hasLocalChanges" | "isRefreshing" | "refresh">;
    summary: string;
    deployLabel?: string;
    canDeploy: boolean;
    handleDeploy: () => Promise<void>;
    goToDevant: () => void;
}

function Wso2CloudBody({ cloud, summary, deployLabel, canDeploy, handleDeploy, goToDevant }: Wso2CloudBodyProps) {
    const { rpcClient } = useRpcContext();
    const hasLocalChanges = cloud.isDeployed && cloud.hasLocalChanges;
    return (
        <>
            <p>{summary}<LearnMore url={WSO2_CLOUD_DOCS} /></p>
            {hasLocalChanges && <p>Commit and push your changes to redeploy.</p>}
            <StackedButtons>
                {hasLocalChanges && (
                    <Button appearance="primary" onClick={() => rpcClient.getCommonRpcClient().executeCommand({ commands: ["workbench.scm.focus"] })}>
                        Open Source Control
                    </Button>
                )}
                {deployLabel && (
                    <Button appearance="secondary" onClick={handleDeploy} disabled={!canDeploy} tooltip={canDeploy ? "" : NOT_DEPLOYABLE}>
                        {deployLabel}
                    </Button>
                )}
                {cloud.isDeployed && (
                    <ConsoleRow>
                        <Button appearance="secondary" onClick={goToDevant} disabled={cloud.isRefreshing}>Open in Console</Button>
                        {cloud.isRefreshing
                            ? <ProgressRing sx={{ width: 16, height: 16 }} />
                            : <Button appearance="icon" tooltip="Refresh Deployment Status" onClick={cloud.refresh}><Codicon name="refresh" /></Button>}
                    </ConsoleRow>
                )}
            </StackedButtons>
        </>
    );
}

function BuildOption({ description, label, enabled, onBuild }: { description: string; label: string; enabled: boolean; onBuild: () => void }) {
    return (
        <>
            <p>{description}</p>
            <ButtonContainer>
                <Button appearance="secondary" onClick={onBuild} disabled={!enabled} tooltip={enabled ? "" : NOT_DEPLOYABLE}>{label}</Button>
            </ButtonContainer>
        </>
    );
}

const LocalICPBody = styled.div<DeploymentBodyProps>`
    max-height: ${(props: DeploymentBodyProps) => props.isExpanded ? '400px' : '0'};
    visibility: ${(props: DeploymentBodyProps) => props.isExpanded ? 'visible' : 'hidden'};
    overflow: hidden;
    transition: max-height 0.3s ease-in-out,
        visibility 0s linear ${(props: DeploymentBodyProps) => props.isExpanded ? '0s' : '0.3s'};
    margin-top: ${(props: DeploymentBodyProps) => props.isExpanded ? '8px' : '0'};
`;

function LocalICPDeployment() {
    const { rpcClient } = useRpcContext();
    const [isExpanded, setIsExpanded] = useState(false);
    const [serverRunning, setServerRunning] = useState(false);
    const [serverBusy, setServerBusy] = useState(false);

    const refreshStatus = React.useCallback(async () => {
        try {
            const res = await rpcClient.getICPRpcClient().isICPServerRunning({ projectPath: '' });
            setServerRunning(!!res.enabled);
        } catch (err) {
            console.error('[ICP] Failed to refresh ICP server status:', err);
        }
    }, [rpcClient]);

    React.useEffect(() => {
        refreshStatus();
        const interval = setInterval(refreshStatus, 3000);
        return () => clearInterval(interval);
    }, [refreshStatus]);

    React.useEffect(() => {
        if (serverRunning) {
            setIsExpanded(true);
        }
    }, [serverRunning]);

    const handleServerToggle = async (e: React.MouseEvent) => {
        e.stopPropagation();
        setServerBusy(true);
        try {
            await rpcClient.getCommonRpcClient().executeCommand({
                commands: [serverRunning ? 'ballerina.icp.stop' : 'ballerina.icp.start']
            });
            await refreshStatus();
        } catch (err) {
            console.error('[ICP] Failed to toggle ICP server:', err);
        } finally {
            setServerBusy(false);
        }
    };

    const handleViewInICP = (e: React.MouseEvent) => {
        e.stopPropagation();
        rpcClient.getICPRpcClient().viewInICP({ projectPath: '' }).catch((err) => {
            console.error('[ICP] Failed to open ICP dashboard:', err);
        });
    };

    const toggleExpanded = () => setIsExpanded(prev => !prev);

    const handleHeaderKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            toggleExpanded();
        }
    };

    return (
        <DeploymentOptionContainer
            isExpanded={isExpanded}
            onClick={toggleExpanded}
            onKeyDown={handleHeaderKeyDown}
            role="button"
            tabIndex={0}
            aria-expanded={isExpanded}
        >
            <DeploymentHeader>
                {isExpanded ? (
                    <Codicon name={'triangle-down'} sx={{ color: 'var(--vscode-textLink-foreground)' }} />
                ) : (
                    <Codicon name={'triangle-right'} sx={{ color: 'inherit' }} />
                )}
                <h3>Publish to Local ICP</h3>
            </DeploymentHeader>
            <LocalICPBody isExpanded={isExpanded}>
                <p style={{ marginTop: 8 }}>Publish to a local ICP server to try it out.</p>
                <ol style={{ marginTop: 0, paddingLeft: 20 }}>
                    <li>Start the ICP server</li>
                    <li>Enable ICP for the integration</li>
                    <li>Run the integration — traces will be published to the local ICP server</li>
                </ol>
                <ButtonContainer>
                    <Button
                        appearance="secondary"
                        onClick={handleServerToggle}
                        disabled={serverBusy}
                    >
                        <Codicon
                            name={serverRunning ? "debug-stop" : "play"}
                            sx={{ marginRight: 8 }}
                        />
                        {serverRunning ? "Stop ICP Server" : "Start ICP Server"}
                    </Button>
                    {serverRunning && (
                        <Button appearance="secondary" onClick={handleViewInICP}>
                            <Codicon name="link-external" sx={{ marginRight: 8 }} />
                            View in ICP
                        </Button>
                    )}
                </ButtonContainer>
            </LocalICPBody>
        </DeploymentOptionContainer>
    );
}

interface DevantDashboardProps {
    projectStructure: ProjectStructure;
    handleDeploy: () => void;
    goToDevant: () => void;
}

function DevantDashboard({ projectStructure, handleDeploy, goToDevant }: DevantDashboardProps) {
    const { rpcClient } = useRpcContext();
    const { platformExtState } = usePlatformExtContext();
    const cloud = useCloudName();

    const handleSaveAndDeployToDevant = () => {
        handleDeploy();
    }

    const handlePushChanges = () => {
        rpcClient.getCommonRpcClient().executeCommand({ commands: [BI_COMMANDS.DEVANT_PUSH_TO_CLOUD] });
    }

    // Anything that can be deployed: an automation, a service, or a workflow (a durable agent included).
    const hasDeployableArtifact = (projectStructure?.directoryMap && (
        (projectStructure.directoryMap.AUTOMATION && projectStructure.directoryMap.AUTOMATION.length > 0) ||
        (projectStructure.directoryMap.SERVICE && projectStructure.directoryMap.SERVICE.length > 0)
    )) || hasWorkflowArtifacts(projectStructure);

    return (
        <React.Fragment>
            {platformExtState?.selectedIntegration ? <Title variant="h3">Deployed in {cloud}</Title> : <Title variant="h3">Deploy to {cloud}</Title>}
            {!hasDeployableArtifact ? (
                <Typography sx={{ color: "var(--vscode-descriptionForeground)" }}>
                    Before you can deploy your integration to {cloud}, please add an artifact (such as a Service or Automation) to your integration.
                </Typography>
            ) : (
                <>
                    {platformExtState?.selectedIntegration ? (
                        <>
                            <Typography sx={{ color: "var(--vscode-descriptionForeground)" }}>
                                This integration is deployed in {cloud}.
                            </Typography>
                            <Button
                                appearance="secondary"
                                disabled={!platformExtState?.hasLocalChanges}
                                onClick={handlePushChanges}
                                sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    marginTop: "10px",
                                    mx: "auto"
                                }}
                            >
                                <Codicon name="save" sx={{ marginRight: 8 }} /> Push Changes to {cloud}
                            </Button>
                            <Button
                                appearance="icon"
                                onClick={goToDevant}
                                sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    marginTop: "10px",
                                    mx: "auto"
                                }}
                            >
                                <Codicon name="link" sx={{ marginRight: 8 }} /> Open in Console
                            </Button>
                        </>
                    ) : (
                        <React.Fragment>
                            <Typography sx={{ color: "var(--vscode-descriptionForeground)" }}>
                                Deploy your integration in {cloud}.
                            </Typography>
                            <Button
                                appearance="primary"
                                onClick={handleSaveAndDeployToDevant}
                                sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    marginTop: "10px",
                                    mx: "auto"
                                }}
                            >
                                <Codicon name="save" sx={{ marginRight: 8 }} /> Save and Deploy
                            </Button>
                        </React.Fragment>
                    )}
                </>
            )}
        </React.Fragment>
    );
}

export interface DeploymentPanelProps extends DeploymentControlState {
    projectPath: string;
    projectStructure: ProjectStructure;
    isInDevant: boolean;
    isICPSupported?: boolean;
    hasWorkflows: boolean;
    hasAgents: boolean;
    hasDeployableIntegration: boolean;
    // A collapsed drawer stays mounted, so its status polling is paused instead.
    isOpen?: boolean;
}

type ItemFactory = (id: string, title: string, tag: string | undefined, body: ReactNode) => ReactNode;
type DrawerSection = "deploy" | "monitor";

function useDrawerItems(initiallyOpen: Partial<Record<DrawerSection, string>>) {
    const [open, setOpen] = useState(initiallyOpen);
    return (section: DrawerSection): ItemFactory => (id, title, tag, body) => {
        const isExpanded = open[section] === id;
        return (
            <DrawerItem key={id} title={title} tag={tag} isExpanded={isExpanded} onToggle={() => setOpen({ ...open, [section]: isExpanded ? undefined : id })}>
                {body}
            </DrawerItem>
        );
    };
}

function DrawerSections({ lead, deploy, monitor }: { lead: string; deploy: ReactNode[]; monitor: ReactNode[] }) {
    return (
        <>
            <Title variant="h3">Deploy</Title>
            <SectionLead>{lead}</SectionLead>
            {deploy}
            {monitor.length > 0 && (
                <>
                    <Divider sx={{ margin: "16px 0" }} />
                    <Title variant="h3">Management</Title>
                    <SectionLead>Monitor and manage your deployments.</SectionLead>
                    {monitor}
                </>
            )}
        </>
    );
}

const enabledTag = (enabled: boolean) => (enabled ? "Enabled" : undefined);

interface MonitorItemsOptions extends DeploymentPanelProps {
    item: ItemFactory;
    noun: string;
    agentMode: boolean;
    linkMode?: "internal" | "external";
    tracingBody: ReactNode;
    showWorkflow: boolean;
    workflowRuntime: WorkflowRuntime;
}

function monitorItems(options: MonitorItemsOptions): ReactNode[] {
    const { item, noun, linkMode } = options;
    const tracing = options.hasAgents && linkMode !== "internal" && item("agentManagerTracing", "Agent Manager Observability",
        enabledTag(linkMode === "external" && options.ampTracingEnabled), options.tracingBody);
    const icp = options.isICPSupported && item("icp", "Integration Control Plane", enabledTag(options.icpEnabled), (
        <>
            <p>Monitor and manage integration deployments from a central console.<LearnMore url={ICP_DOCS} /></p>
            <CheckBox checked={options.icpEnabled} onChange={options.handleICP} label="Enable ICP Monitoring" />
            <LocalICPDeployment />
        </>
    ));
    const workflow = options.showWorkflow && item("workflow", "Workflow Management", enabledTag(options.workflowMgmtEnabled), (
        <WorkflowSection runtime={options.workflowRuntime} noun={noun} managementEnabled={options.workflowMgmtEnabled}
            handleWorkflowManagement={options.handleWorkflowManagement} />
    ));
    return (options.agentMode ? [tracing, icp, workflow] : [icp, tracing, workflow]).filter(Boolean);
}

interface BuilderItemsOptions {
    enabled: boolean;
    projectPath: string;
    projectStructure?: ProjectStructure;
    noun: string;
    hasAgents: boolean;
    hasDeployableIntegration: boolean;
    isOpen: boolean;
}

// Agent Builder routes WSO2 Cloud deploys by what the project holds: agents go to Agent Manager, the rest to the Integration Platform.
function useBuilderDeployItems(options: BuilderItemsOptions) {
    const { enabled, projectPath, noun, hasAgents, isOpen } = options;
    const { platformExtState } = usePlatformExtContext();
    const cloudTarget: DeployTarget = "cloudIntegration";
    const { data: cloud } = useDeployStatus(cloudTarget, projectPath, enabled && isOpen);
    const { data: selfHosted } = useDeployStatus("selfHosted", projectPath, enabled && hasAgents && isOpen);
    const projectTitle = options.projectStructure?.projectTitle || options.projectStructure?.projectName || "";
    const card = (target: DeployTarget) => (
        <DeployTargetCard target={target} projectPath={projectPath} projectTitle={projectTitle} noun={noun} active={isOpen}
            deployDisabledReason={options.hasDeployableIntegration ? undefined : NOT_DEPLOYABLE} />
    );
    return (item: ItemFactory): ReactNode[] => {
        const selfHostedItem = hasAgents && item("agentManager", "Self-Hosted Agent Manager", deployTag(selfHosted), card("selfHosted"));
        // WSO2 Integrator runs integration deploys, so without it the card is left out, as before.
        const cloudItem = (hasAgents || platformExtState.isExtInstalled) && item("cloud", "Choreo Cloud", deployTag(cloud), card(cloudTarget));
        return [cloudItem, selfHostedItem];
    };
}

export function DeploymentPanel(props: DeploymentPanelProps) {
    const { projectPath, isInDevant, hasAgents, hasDeployableIntegration, ampTracingEnabled, handleAmpTracing, handleDeploy, goToDevant, isOpen = true } = props;
    const productMode = useProductMode();
    const builder = productMode === ProductMode.AGENT_BUILDER;
    const agentMode = hasAgents && builder;
    const noun = agentMode ? "agent" : "integration";
    // Agent Builder doesn't list the WSO2 Integrator cloud or MCP publish items.
    const cloud = useWso2Cloud(projectPath, !builder);
    const { data: agentManager } = useAgentManagerStatus(projectPath, hasAgents && isOpen);
    const services = props.projectStructure?.directoryMap?.[DIRECTORY_MAP.SERVICE];
    const hasMcpService = !!services?.some((service) => isMcpModule(service.moduleName));
    const hasFoundryService = !!services?.some((service) => service.moduleName === FOUNDRY_MODULE);
    const hasAgentCoreService = !!services?.some((service) => service.moduleName === AGENTCORE_MODULE);
    const { data: mcpPublish } = useMcpPublishStatus(projectPath, hasMcpService && isOpen && !builder);
    const deployNoun = builder && !hasAgents && hasMcpService ? "MCP server" : noun;
    const showWorkflow = props.hasWorkflows || props.workflowImported;
    const workflowRuntime = useWorkflowRuntime(projectPath, showWorkflow && isOpen);
    const builderItems = useBuilderDeployItems({
        enabled: builder, projectPath, projectStructure: props.projectStructure, noun: deployNoun, hasAgents, hasDeployableIntegration, isOpen,
    });
    const itemIn = useDrawerItems(
        builder ? { deploy: "cloud" } : hasMcpService ? { deploy: "mcpPublish", monitor: "icp" } : { deploy: "cloud", monitor: "icp" });

    if (isInDevant) {
        return <DevantDashboard projectStructure={props.projectStructure} handleDeploy={handleDeploy} goToDevant={goToDevant} />;
    }

    const item = itemIn("deploy");
    const agentManagerSection = (part: "deploy" | "monitor") => (
        <AgentManagerSection projectPath={projectPath} part={part} active={isOpen} ampTracingEnabled={ampTracingEnabled} handleAmpTracing={handleAmpTracing} />
    );

    const cloudStatus = cloud.isDeployed
        ? { summary: `This ${noun} is deployed on Choreo Cloud.` }
        : { summary: `Build and run this ${noun} on Choreo Cloud, a fully managed platform.`, deployLabel: "Deploy to Choreo Cloud" };
    const agentManagerItem = hasAgents && item("agentManager", "Choreo Agent Manager",
        agentManagerTag(agentManager), agentManagerSection("deploy"));
    const cloudItem = cloud.available && item("cloud", "Choreo Cloud", cloud.isDeployed ? "Deployed" : undefined,
        <Wso2CloudBody cloud={cloud} {...cloudStatus} canDeploy={hasDeployableIntegration && !cloud.isRefreshing}
            handleDeploy={handleDeploy} goToDevant={goToDevant} />);
    const dockerItem = item("docker", "Docker Image", undefined,
        <BuildOption description="Build a container image to deploy on Kubernetes or any container platform."
            label="Build Image" enabled={hasDeployableIntegration} onBuild={props.handleDockerBuild} />);
    const foundryItem = hasFoundryService && item("foundry", "Microsoft Foundry", undefined,
        <FoundrySection projectPath={projectPath} active={isOpen} noun={noun} enabled={hasDeployableIntegration} disabledReason={NOT_DEPLOYABLE} />);
    const agentCoreItem = hasAgentCoreService && item("agentCore", "Amazon Bedrock AgentCore", undefined,
        <AgentCoreSection projectPath={projectPath} active={isOpen} noun={noun} enabled={hasDeployableIntegration} disabledReason={NOT_DEPLOYABLE} />);
    const vmItem = item("vm", "Virtual Machine", undefined,
        <BuildOption description="Build an executable JAR to run on any server with a Java runtime."
            label="Build JAR" enabled={hasDeployableIntegration} onBuild={props.handleJarBuild} />);

    const mcpPublishItem = hasMcpService && item("mcpPublish", "Host on Choreo Cloud and Publish to Agent Manager", mcpPublishTag(mcpPublish),
        <McpPublishSection projectPath={projectPath} active={isOpen} cloud={cloud} goToDevant={goToDevant} />);

    const deployItems = builder
        ? [...builderItems(item), foundryItem, agentCoreItem, dockerItem, vmItem]
        : [mcpPublishItem, cloudItem, agentManagerItem, foundryItem, agentCoreItem, dockerItem, vmItem];
    const monitor = monitorItems({
        ...props, item: itemIn("monitor"), noun, agentMode, linkMode: agentManager?.link?.mode, tracingBody: agentManagerSection("monitor"),
        showWorkflow, workflowRuntime,
    });

    return (
        <DrawerSections
            lead={`Deploy this ${deployNoun} to a managed platform, or package it to run on your own infrastructure.`}
            deploy={deployItems}
            monitor={monitor}
        />
    );
}

function WorkspaceIcpBody({ icp }: { icp: WorkspaceIcpState }) {
    const actions: Record<WorkspaceIcpState["state"], [string, () => Promise<void>]> = {
        none: ["Enable ICP for All Integrations", icp.enableAll],
        partial: ["Enable ICP for Remaining Integrations", icp.enableRemaining],
        all: ["Disable ICP for All Integrations", icp.disableAll],
    };
    const [label, onClick] = actions[icp.state];
    return (
        <>
            <p>Monitor and manage integration deployments from a central console.<LearnMore url={ICP_DOCS} /></p>
            <p>ICP monitoring is enabled for {icp.enabledCount} of {icp.totalCount} integrations.</p>
            <ButtonContainer>
                <Button appearance="secondary" onClick={onClick} disabled={icp.actionLoading !== null}>{label}</Button>
                {icp.actionLoading && <ProgressRing sx={{ width: 16, height: 16 }} />}
            </ButtonContainer>
            <LocalICPDeployment />
        </>
    );
}

export function workspaceCloudStatus(deployedCount: number, totalCount: number) {
    if (deployedCount === 0) {
        return {
            summary: "Build and run the integrations in this project on Choreo Cloud, a fully managed platform.",
            deployLabel: "Deploy to Choreo Cloud",
        };
    }
    if (deployedCount < totalCount) {
        return {
            summary: `${deployedCount} of ${totalCount} integrations are deployed on Choreo Cloud.`,
            deployLabel: "Deploy Remaining",
            tag: "Partially Deployed",
        };
    }
    return { summary: "All integrations in this project are deployed on Choreo Cloud.", tag: "Deployed" };
}

export interface WorkspaceDeploymentPanelProps {
    projectCollection: ProjectStructureResponse;
    isInDevant: boolean;
    isICPSupported?: boolean;
}

export function WorkspaceDeploymentPanel({ projectCollection, isInDevant, isICPSupported }: WorkspaceDeploymentPanelProps) {
    const { rpcClient } = useRpcContext();
    const workspacePath = projectCollection.workspacePath ?? "";
    const cloud = useWso2Cloud(workspacePath);
    const icp = useWorkspaceIcp(rpcClient, projectCollection.projects, isICPSupported);
    const itemIn = useDrawerItems({ deploy: "cloud" });
    const item = itemIn("deploy");
    const builder = useProductMode() === ProductMode.AGENT_BUILDER;
    const packages = builder ? batchPackages(projectCollection) : [];
    const batchStatuses = useBatchStatuses(packages);

    const { libraryProjectPaths, deployableProjectPaths, undeployedProjectScopes, hasDeployableIntegration } =
        getWorkspaceDeploymentState(projectCollection, cloud.data);
    const integrations = (cloud.data?.projectsMetadata ?? []).filter((meta) =>
        !libraryProjectPaths.has(meta.projectPath) && (meta.hasComponent || deployableProjectPaths.has(meta.projectPath)));
    const deployed = integrations.filter((meta) => meta.hasComponent);
    const status = workspaceCloudStatus(deployed.length, integrations.length);

    const handleDeploy = async () => {
        await rpcClient.getBIDiagramRpcClient().deployWorkspace({ projectScopes: undeployedProjectScopes, rootDirectory: workspacePath });
    };
    const goToDevant = () => {
        rpcClient.getCommonRpcClient().executeCommand({
            commands: [
                WICommandIds.OpenInConsole,
                { componentFsPath: deployed[0]?.projectPath, newComponentParams: { buildPackLang: "ballerina" } } as IOpenInConsoleCmdParams,
            ],
        });
    };

    const workspaceTitle = projectCollection.workspaceTitle || projectCollection.workspaceName || "";
    // Agent Builder deploys each package through the deploy wizard, so agents are prepared and attached as one package's deploy does.
    const cloudItem = builder
        ? item("cloud", "Choreo Cloud", batchTag(batchStatuses),
            <BatchDeployCard packages={packages} statuses={batchStatuses} workspaceTitle={workspaceTitle} />)
        : cloud.available && item("cloud", "Choreo Cloud", status.tag,
            <Wso2CloudBody
                cloud={{ ...cloud, isDeployed: deployed.length > 0, hasLocalChanges: deployed.some((meta) => meta.hasLocalChanges) }}
                summary={status.summary} deployLabel={status.deployLabel}
                canDeploy={undeployedProjectScopes.length > 0 && !cloud.isRefreshing}
                handleDeploy={handleDeploy} goToDevant={goToDevant} />);
    const dockerItem = item("docker", "Docker Image", undefined,
        <BuildOption description="Build container images to deploy on Kubernetes or any container platform."
            label="Build Images" enabled={hasDeployableIntegration} onBuild={() => rpcClient.getBIDiagramRpcClient().buildProject(BuildMode.DOCKER)} />);
    const vmItem = item("vm", "Virtual Machine", undefined,
        <BuildOption description="Build executable JARs to run on any server with a Java runtime."
            label="Build JARs" enabled={hasDeployableIntegration} onBuild={() => rpcClient.getBIDiagramRpcClient().buildProject(BuildMode.JAR)} />);
    const icpItem = isICPSupported && !isInDevant && itemIn("monitor")("icp", "Integration Control Plane",
        enabledTag(icp.state === "all"), <WorkspaceIcpBody icp={icp} />);

    return (
        <DrawerSections
            lead="Deploy the integrations in this project to a managed platform, or package them to run on your own infrastructure."
            deploy={isInDevant ? [cloudItem] : [cloudItem, dockerItem, vmItem]}
            monitor={icpItem ? [icpItem] : []}
        />
    );
}
