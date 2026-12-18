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

import React, { useEffect, useState } from "react";
import styled from "@emotion/styled";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { Button, ContextMenu, ProgressRing } from "@wso2/ui-toolkit";
import { VSCodeLink } from "@vscode/webview-ui-toolkit/react";
import { Actions, DeployIcon, Dot, MarkBox, PlayLabel, Row, Spinner, Stack } from "../shared";
import { ErrorText, Muted } from "../AgentManagerConfigFields";
import { timeAgo } from "../AgentManagerSection";
import { BuiltNotDeployed, ConfigureInConsole, DeployBuildButton, DeployWizard, UnsetConfigsNotice } from "./DeployWizard";
import {
    DeployBackend, DeployCandidate, DeployedApp, DeployRun, DeployStatus, DeployTarget, deployLabels, isAgentTarget, isRunning, openDeployLink, runStepLabel, undeployedCommit,
    useDeployBackend, useDeployStatus, useRefreshDeployStatus,
} from "./deployBackend";

const Header = styled(Row)`
    justify-content: space-between;
    font-size: 14px;
    font-weight: 600;
`;

const ProgressTrack = styled.div`
    height: 4px;
    border-radius: 2px;
    background: var(--vscode-editorWidget-border);
    overflow: hidden;
`;

const ProgressFill = styled.div<{ percent: number }>`
    height: 100%;
    width: ${(props: { percent: number }) => props.percent}%;
    background: var(--vscode-progressBar-background);
    transition: width 0.3s ease;
`;

const Footnote = styled(Muted)`
    font-size: 12px;
    border-top: 1px solid var(--vscode-welcomePage-tileBorder);
    padding-top: 10px;
`;

const STEP_WEIGHT = 25;

const CandidateList = styled.div`
    display: flex;
    flex-direction: column;
    border: 1px solid var(--vscode-welcomePage-tileBorder);
    border-radius: 4px;
    overflow: hidden;
`;

const Candidate = styled.button<{ selected: boolean }>`
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 12px;
    border: none;
    background: ${({ selected }: { selected: boolean }) => (selected ? "var(--vscode-list-activeSelectionBackground)" : "transparent")};
    color: ${({ selected }: { selected: boolean }) => (selected ? "var(--vscode-list-activeSelectionForeground)" : "var(--vscode-foreground)")};
    font: inherit;
    text-align: start;
    cursor: pointer;
    &:hover {
        background: ${({ selected }: { selected: boolean }) => (selected ? "var(--vscode-list-activeSelectionBackground)" : "var(--vscode-list-hoverBackground)")};
    }
`;

interface LinkOrDeployProps {
    candidates: DeployCandidate[];
    deployLabel: string;
    disabledReason?: string;
    busy: boolean;
    onLink: (candidate: DeployCandidate) => void;
    onDeploy: () => void;
}

// Linking comes first because most developers join an agent someone already set up for this repository.
function LinkOrDeploy({ candidates, deployLabel, disabledReason, busy, onLink, onDeploy }: LinkOrDeployProps) {
    const [selected, setSelected] = useState(0);
    const current = Math.min(selected, candidates.length - 1);
    return (
        <>
            {candidates.length > 0 && (
                <Stack style={{ gap: 8 }}>
                    <Muted style={{ fontSize: 12 }}>Existing agents for this repository</Muted>
                    <CandidateList>
                        {candidates.map((candidate, index) => (
                            <Candidate key={`${candidate.project}/${candidate.name}`} type="button" selected={index === current}
                                aria-pressed={index === current} onClick={() => setSelected(index)}>
                                <span>{candidate.name}</span>
                                <Muted style={{ fontSize: 12 }}>{candidate.project} · {candidate.branch}</Muted>
                            </Candidate>
                        ))}
                    </CandidateList>
                </Stack>
            )}
            <Actions>
                {candidates.length > 0 && (
                    <Button appearance="primary" disabled={busy} onClick={() => onLink(candidates[current])}>{busy ? "Linking…" : "Link Agent"}</Button>
                )}
                <Button appearance={candidates.length > 0 ? "secondary" : "primary"} disabled={busy || !!disabledReason} tooltip={disabledReason ?? ""}
                    onClick={onDeploy}>{deployLabel}</Button>
            </Actions>
        </>
    );
}

export function deployTag(status?: DeployStatus): string | undefined {
    if (isRunning(status)) {
        return "Deploying";
    }
    return status?.deployed ? "Deployed" : undefined;
}

interface DeployTargetCardProps {
    target: DeployTarget;
    projectPath: string;
    projectTitle: string;
    /** "agent", "MCP server" or "integration", as the copy names what is deployed. */
    noun: string;
    active: boolean;
    /** Why the project can't be deployed, which disables Deploy. */
    deployDisabledReason?: string;
}

interface RunProgressProps {
    target: DeployTarget;
    run: DeployRun;
    unsetConfigs?: DeployStatus["unsetConfigs"];
    onShow: () => void;
    onConfigure: () => void;
}

function RunProgress({ target, run, unsetConfigs, onShow, onConfigure }: RunProgressProps) {
    const index = run.steps.findIndex((step) => step.state === "running");
    const current = run.steps[Math.max(index, 0)];
    const percent = Math.min(100, Math.max(index, 0) * STEP_WEIGHT + ((current.percent ?? 0) * STEP_WEIGHT) / 100);
    return (
        <Stack style={{ gap: 6 }}>
            <Row>
                <Spinner size={12} />
                <span>{runStepLabel(target, current.id, run.environment ?? "")}</span>
                <Muted style={{ marginLeft: "auto" }}>{index + 1} of {run.steps.length}</Muted>
            </Row>
            <ProgressTrack><ProgressFill percent={percent} /></ProgressTrack>
            {unsetConfigs && <UnsetConfigsNotice configs={unsetConfigs} starting />}
            {unsetConfigs && <Actions><ConfigureInConsole onClick={onConfigure} /></Actions>}
            <VSCodeLink onClick={onShow}>Show Progress</VSCodeLink>
        </Stack>
    );
}

// A push builds a linked WSO2 Cloud integration only when the platform's webhook takes it, so the card can also start the build.
interface PushToRedeployProps {
    pendingChanges?: boolean;
    busy: boolean;
    onCommitAndPush: () => void;
    onSourceControl: () => void;
    onRebuild?: () => void;
    /** Another action on the card comes first, such as setting required configurations. */
    secondary?: boolean;
}

function PushToRedeploy({ pendingChanges, busy, onCommitAndPush, onSourceControl, onRebuild, secondary }: PushToRedeployProps) {
    const appearance = secondary ? "secondary" : "primary";
    return (
        <Stack style={{ gap: 8 }}>
            <Muted style={{ fontSize: 12 }}>{pendingChanges ? "Commit and push your changes to redeploy." : "Push a commit to build and deploy it."}</Muted>
            {pendingChanges && (
                <Actions style={{ columnGap: 12 }}>
                    <Button key={appearance} appearance={appearance} disabled={busy} onClick={onCommitAndPush}>Commit and Push</Button>
                    <VSCodeLink onClick={onSourceControl}>Open Source Control</VSCodeLink>
                </Actions>
            )}
            {!pendingChanges && onRebuild && <BuildAndDeploy busy={busy} onClick={onRebuild} secondary={secondary} />}
        </Stack>
    );
}

// vscode-button keeps the appearance it mounted with, so a change of appearance mounts a new one.
const BuildAndDeploy = ({ busy, onClick, secondary }: { busy: boolean; onClick: () => void; secondary?: boolean }) => (
    <Actions>
        <Button key={String(!!secondary)} appearance={secondary ? "secondary" : "primary"} disabled={busy} onClick={onClick}>{busy ? "Starting…" : "Build and Deploy"}</Button>
    </Actions>
);

interface ReadyBuildProps {
    commit: string;
    unsetConfigs?: DeployStatus["unsetConfigs"];
    busy: boolean;
    onDeploy: () => void;
    onConfigure: () => void;
}

function ReadyBuild({ commit, unsetConfigs, busy, onDeploy, onConfigure }: ReadyBuildProps) {
    return (
        <Stack style={{ gap: 8 }}>
            <Muted style={{ fontSize: 12 }}>Build {commit} is ready to deploy.</Muted>
            {unsetConfigs && <UnsetConfigsNotice configs={unsetConfigs} />}
            <Actions>
                {unsetConfigs && <ConfigureInConsole onClick={onConfigure} />}
                <DeployBuildButton secondary={!!unsetConfigs} busy={busy} label={busy ? "Deploying…" : "Deploy Build"} onClick={onDeploy} />
            </Actions>
        </Stack>
    );
}

interface DeployedStateProps {
    status: DeployStatus;
    deployed: DeployedApp;
    isAgent: boolean;
    busy: boolean;
    on: Record<"deployBuild" | "commitAndPush" | "sourceControl" | "tryIt" | "copyEndpoint" | "console" | "configure", () => void> & { rebuild?: () => void };
}

// The names come from the local source, so they are the running deployment's only when it runs that source; then Try It can't work.
const deploymentLacksValues = (status: DeployStatus, isAgent: boolean) =>
    isAgent && !!status.unsetConfigs && !status.pendingChanges && !status.built && !undeployedCommit(status);

function DeployedState({ status, deployed, isAgent, busy, on }: DeployedStateProps) {
    const newBuild = !status.pendingChanges && status.built;
    const newCommit = !status.pendingChanges && !newBuild && on.rebuild ? undeployedCommit(status) : undefined;
    const unsetConfigs = !newBuild ? status.unsetConfigs : undefined;
    // The card keeps one primary action: setting values, pushing changes or deploying a newer build comes before the deployment's own.
    const mainAction = status.pendingChanges || newBuild || newCommit || unsetConfigs ? "secondary" : "primary";
    return (
        <>
            <Stack style={{ gap: 4 }}>
                <Row>
                    <MarkBox size={12}><Dot color="var(--vscode-testing-iconPassed)" /></MarkBox>
                    <span>Deployed</span>
                    <Muted style={{ marginLeft: "auto", fontSize: 12 }}>{timeAgo(new Date(deployed.deployedAt).toISOString())}</Muted>
                </Row>
                {!status.pendingChanges && !newBuild && !newCommit && <Muted style={{ fontSize: 12 }}>Up to date with {deployed.branch}</Muted>}
            </Stack>
            {unsetConfigs && (
                <Stack style={{ gap: 8 }}>
                    <UnsetConfigsNotice configs={unsetConfigs} />
                    <Actions><ConfigureInConsole onClick={on.configure} /></Actions>
                </Stack>
            )}
            {status.pendingChanges && (
                <PushToRedeploy pendingChanges secondary={!!unsetConfigs} busy={busy} onCommitAndPush={on.commitAndPush} onSourceControl={on.sourceControl} />
            )}
            {newBuild && (
                <ReadyBuild commit={newBuild.commit} unsetConfigs={status.unsetConfigs} busy={busy} onDeploy={on.deployBuild} onConfigure={on.configure} />
            )}
            {newCommit && (
                <Stack style={{ gap: 8 }}>
                    <Muted style={{ fontSize: 12 }}>Commit {newCommit} on {deployed.branch} is not deployed.</Muted>
                    <BuildAndDeploy busy={busy} onClick={on.rebuild!} secondary={!!unsetConfigs} />
                </Stack>
            )}
            {!deploymentLacksValues(status, isAgent) && (
                <Actions>
                    {/* vscode-button keeps the appearance it mounted with, so a change of appearance mounts a new one. */}
                    {isAgent ? (
                        <Button key={mainAction} appearance={mainAction} onClick={on.tryIt}>
                            <PlayLabel>Try It</PlayLabel>
                        </Button>
                    ) : (
                        <Button key={mainAction} appearance={mainAction} onClick={on.copyEndpoint}>Copy Endpoint URL</Button>
                    )}
                    <Button appearance="secondary" onClick={on.console}>View in Console</Button>
                </Actions>
            )}
        </>
    );
}

function SourceHint({ status, onFix }: { status: DeployStatus; onFix: () => void }) {
    const hint = status.hint;
    if (!hint || isRunning(status)) {
        return null;
    }
    return (
        <Muted style={{ fontSize: 12 }}>
            {hint.message}
            {hint.actionLabel && <> <VSCodeLink onClick={onFix}>{hint.actionLabel}</VSCodeLink></>}
        </Muted>
    );
}

// A linked WSO2 Cloud integration builds its branch again on request.
const linkedRebuild = (status: DeployStatus, backend: DeployBackend, rebuild: () => void) => (status.linked && backend.rebuild ? rebuild : undefined);

// The menu holds only what the card's body doesn't already show as a button.
function cardMenu(status: DeployStatus, isAgent: boolean, canDeployBuild: boolean, on: Record<"redeploy" | "copyEndpoint" | "console" | "signOut", () => void> & { rebuild?: () => void }) {
    const builtCard = !!status.built && canDeployBuild && !(status.deployed && status.built.state === "built");
    // Where Configure in Console takes the body's console button, View in Console moves here.
    const consoleButtonShown = !isRunning(status) && (builtCard ? !status.unsetConfigs : !!status.deployed && !deploymentLacksValues(status, isAgent));
    // A linked integration redeploys by building its branch again; the wizard would create another one.
    const redeploy = status.linked ? (!isRunning(status) && on.rebuild) : on.redeploy;
    return [
        ...(redeploy ? [{ id: "redeploy", label: "Redeploy", onClick: redeploy }] : []),
        ...(status.deployed && isAgent ? [{ id: "copyEndpoint", label: "Copy Endpoint URL", onClick: on.copyEndpoint }] : []),
        ...(consoleButtonShown ? [] : [{ id: "console", label: "View in Console", onClick: on.console }]),
        { id: "signOut", label: "Sign Out", onClick: on.signOut },
    ];
}

// An action's error belongs to the state it was tried in; a deploy started elsewhere, or a new build, replaces it.
const phaseOf = (status?: DeployStatus) => status && (isRunning(status) ? "running" : `${status.deployed?.commit}:${status.built?.commit}:${status.built?.state}`);

export function DeployTargetCard({ target, projectPath, projectTitle, noun, active, deployDisabledReason }: DeployTargetCardProps) {
    const { rpcClient } = useRpcContext();
    const labels = deployLabels(target, noun);
    const deployBackend = useDeployBackend(target);
    const open = (action: Parameters<typeof openDeployLink>[3]) => openDeployLink(rpcClient, target, projectPath, action);
    const { data: status, error: statusError, isLoading, isFetching, refetch } = useDeployStatus(target, projectPath, active);
    const refresh = useRefreshDeployStatus(target, projectPath);
    const [wizardOpen, setWizardOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [actionError, setActionError] = useState<string>();
    useEffect(() => setActionError(undefined), [phaseOf(status)]);

    const act = async (work: () => Promise<unknown>) => {
        setBusy(true);
        setActionError(undefined);
        await work().catch((error: unknown) => setActionError(error instanceof Error ? error.message : String(error))).finally(() => setBusy(false));
        refresh();
    };
    const link = (candidate: DeployCandidate) => act(() => deployBackend.link(target, projectPath, candidate));
    const deployBuild = () => act(async () => deployBackend.deployBuild?.(projectPath));
    const rebuildAgent = () => act(() => deployBackend.rebuild!(projectPath));

    const reload = async () => {
        await deployBackend.refresh?.().catch((): void => undefined);
        await refetch();
    };
    const openSourceControl = () => rpcClient.getCommonRpcClient().executeCommand({ commands: ["workbench.scm.focus"] });
    const commitAndPush = () => act(() => deployBackend.commitAndPush(projectPath, `Update ${noun}`, true));

    const session = (signIn: boolean) => act(() => (signIn ? deployBackend.signIn(target) : deployBackend.signOut(target)));

    if (!status && statusError) {
        return <ErrorText role="alert">{statusError.message}</ErrorText>;
    }
    if (isLoading || !status) {
        return <ProgressRing />;
    }
    if (!status.signedIn) {
        return (
            <Stack>
                <p style={{ margin: 0 }}>{labels.signInText}</p>
                <Actions><Button appearance="primary" disabled={busy} onClick={() => session(true)}>{labels.signIn}</Button></Actions>
                {actionError && <ErrorText role="alert">{actionError}</ErrorText>}
            </Stack>
        );
    }

    const deployed = status.deployed;
    const isAgent = isAgentTarget(target) || !!status.agent;
    const copyEndpoint = (): void => void (deployed && navigator.clipboard.writeText(deployed.endpointUrl));
    const rebuildLinked = linkedRebuild(status, deployBackend, rebuildAgent);
    const menuItems = cardMenu(status, isAgent, !!deployBackend.deployBuild, {
        redeploy: () => setWizardOpen(true),
        rebuild: rebuildLinked,
        copyEndpoint,
        console: () => open("openInConsole"),
        signOut: () => session(false),
    });

    const configure = () => open("openDeploymentSettings");
    const body = () => {
        if (status.error) {
            return <ErrorText role="alert">{status.error}</ErrorText>;
        }
        if (status.registered && status.built && !isRunning(status)) {
            return <BuiltNotDeployed built={status.built} busy={busy} rebuild onDeploy={rebuildAgent} onConsole={() => open("openInConsole")} onConfigure={configure} />;
        }
        if (isRunning(status)) {
            return <RunProgress target={target} run={status.run!} unsetConfigs={status.unsetConfigs} onShow={() => setWizardOpen(true)} onConfigure={configure} />;
        }
        if (status.built && !(deployed && status.built.state === "built") && deployBackend.deployBuild) {
            const retryBuild = status.built.state === "buildFailed" ? rebuildLinked : undefined;
            return (
                <BuiltNotDeployed built={status.built} unsetConfigs={status.unsetConfigs} busy={busy} rebuild={!!retryBuild} onDeploy={retryBuild ?? deployBuild}
                    onConsole={() => open("openInConsole")} onConfigure={configure} />
            );
        }
        if (deployed) {
            return (
                <DeployedState status={status} deployed={deployed} isAgent={isAgent} busy={busy} on={{
                    deployBuild, rebuild: rebuildLinked, commitAndPush, sourceControl: openSourceControl, tryIt: () => open("openTryIt"), copyEndpoint, console: () => open("openInConsole"), configure,
                }} />
            );
        }
        if (status.linked) {
            return (
                <>
                    <Row><MarkBox size={12}><Dot color="var(--vscode-descriptionForeground)" /></MarkBox><span>Not Deployed</span></Row>
                    <PushToRedeploy pendingChanges={status.pendingChanges} busy={busy} onCommitAndPush={commitAndPush} onSourceControl={openSourceControl} onRebuild={rebuildLinked} />
                </>
            );
        }
        return (
            <>
                {status.source?.repository && (
                    <Row><DeployIcon name="bi-github" size={12} /><Muted style={{ fontSize: 12 }}>{status.source.repository} · {status.source.branch}</Muted></Row>
                )}
                <Row><MarkBox size={12}><Dot color="var(--vscode-descriptionForeground)" /></MarkBox><span>Not Deployed</span></Row>
                <LinkOrDeploy candidates={status.candidates ?? []} deployLabel={status.registered ? "Rebuild" : labels.deploy}
                    disabledReason={deployDisabledReason} busy={busy} onLink={link} onDeploy={status.registered ? rebuildAgent : () => setWizardOpen(true)} />
            </>
        );
    };

    const started = !!status.run || !!deployed || !!status.built || !!status.linked;
    return (
        <Stack>
            {started && (
                <Stack style={{ gap: 2 }}>
                    <Header>
                        <span>{deployed?.name ?? projectTitle}</span>
                        <Row>
                            <Button appearance="icon" tooltip="Refresh" disabled={isFetching} onClick={reload}><DeployIcon name="bi-retry" /></Button>
                            <ContextMenu menuItems={menuItems} position="bottom-left" />
                        </Row>
                    </Header>
                    {deployed && <Muted style={{ fontSize: 12 }}>{deployed.branch} · {deployed.commit}</Muted>}
                </Stack>
            )}
            {body()}
            <SourceHint status={status} onFix={() => !busy && act(() => deployBackend.fixSource!(projectPath))} />
            {actionError && <ErrorText role="alert">{actionError}</ErrorText>}
            {!started && (
                <Footnote>{labels.account(status.account)} · <VSCodeLink onClick={() => session(false)}>Sign Out</VSCodeLink></Footnote>
            )}
            {wizardOpen && (
                <DeployWizard target={target} projectPath={projectPath} noun={noun} title={labels.title}
                    subtitle={`${projectTitle} · ${status.account}`} onClose={() => setWizardOpen(false)} />
            )}
        </Stack>
    );
}
