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

import { useMemo } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AgentManagerAction } from "@wso2/ballerina-core";
import { useRpcContext, type BallerinaRpcClient } from "@wso2/ballerina-rpc-client";
import { agentManagerBackend } from "./agentManagerBackend";
import { cloudBackend, openCloudConsole } from "./cloudBackend";

/** Where a deploy goes: WSO2 Cloud through the Integration Platform, or a self-hosted Agent Manager. */
export type DeployTarget = "cloudIntegration" | "selfHosted";

export interface PrepItem {
    id: string;
    label: string;
    detail: string;
    done: boolean;
    /** An item the user may switch off, such as tracing. */
    optional?: boolean;
    /** In a deploy of several packages, the ones that need it. */
    for?: string[];
}

export interface DeploySource {
    repository?: string;
    branches: string[];
    branch: string;
    commit?: string;
    prepItems: PrepItem[];
    /** Agents only: the HTTP services requests can go to, when there are several, and the one in use. */
    entryPoints?: string[];
    entryPoint?: string;
    changedFiles: number;
    /** Changed files elsewhere in the repository, which this deploy doesn't include. */
    otherChanges?: string[];
    /** Changed `Config.toml` files below the package root, which a commit includes. */
    changedConfigs?: string[];
    /** Untracked local-only files Commit and Push adds to `.gitignore`. */
    keptOut?: string[];
    /** Tracked local-only files Commit and Push removes from Git and adds to `.gitignore`. */
    removedFromGit?: string[];
    unpushedCommits: number;
    /** What keeps the source from being pushed to GitHub at all, with the action that resolves it. */
    blocker?: { message: string; actionLabel?: string };
    /** The package folder isn't in the commit the branch has on GitHub, so it must be pushed before a deploy. */
    missingOnRemote?: boolean;
    /** What the Prepare step added isn't in that commit either, so a deploy would build without it. */
    prepUnpushed?: boolean;
}

export interface DeployField {
    id: string;
    label: string;
    required: boolean;
    secret: boolean;
    value?: string;
}

export interface DeployRemote {
    name: string;
    repository: string;
    branches: string[];
    defaultBranch: string;
    /** Private repositories need a saved Git secret or a new token for the platform to clone them. */
    isPrivate: boolean;
    /** Why the branches couldn't be read; `branches` then holds only the branch the folder tracks. */
    error?: string;
}

export interface DeployForm {
    name: string;
    projects: { name: string; displayName: string }[];
    environment: string;
    remotes: DeployRemote[];
    /** Agent Manager only: where the agent sits in the repository. The Integration Platform derives it from the git root. */
    appPath?: string;
    /** Agent Manager only: saved Git secrets offered for private repositories. */
    gitSecrets?: string[];
    /** Agent Manager only: configurables become environment variables or a mounted file. */
    fields: DeployField[];
    /** Agent Manager only: what the platform sets up without asking. */
    included?: { label: string; value: string }[];
    /** WSO2 Cloud only: the integration types the package can be deployed as, and the one picked by default. */
    integrationTypes?: { value: string; label: string }[];
    integrationType?: string;
    /** WSO2 Cloud only: shown when an automation is deployed from a package that also has a listener. */
    typeWarning?: string;
    /** WSO2 Cloud only: the project the workspace is linked to, which deploys go to unless another is picked. */
    linkedProject?: string;
    /** WSO2 Cloud only: the new project the workspace's local context names, prefilled when nothing is linked. */
    suggestedProject?: string;
}

/** WSO2 Integrator's verdict on the repository, as its deploy form shows it above the Deploy button. */
export interface SourceReadiness {
    message?: string;
    action?: string;
    actionLabel?: string;
    tone: "error" | "warning" | "info" | "neutral";
    blocking: boolean;
}

export interface SourceCheck {
    remotes: DeployRemote[];
    remote: string;
    branch: string;
    readiness: SourceReadiness;
}

export interface DeployInput {
    name: string;
    project: string;
    newProject?: string;
    remote: string;
    branch: string;
    appPath?: string;
    gitSecret?: string;
    newToken?: string;
    integrationType?: string;
    values: Record<string, string>;
}

export interface DeployCandidate {
    project: string;
    agent: string;
    name: string;
    repository: string;
    branch: string;
}

export type RunStepId = "register" | "clone" | "build" | "deploy";
export type RunStepState = "done" | "running" | "pending";

export interface DeployRun {
    steps: { id: RunStepId; state: RunStepState; seconds?: number; percent?: number }[];
    live: boolean;
    /** The environment being deployed to, once the platform names it. */
    environment?: string;
}

export interface DeployedApp {
    name: string;
    branch: string;
    commit: string;
    environment: string;
    endpointUrl: string;
    deployedAt: number;
}

export interface DeployStatus {
    signedIn: boolean;
    /** The account or instance the card says it is signed in to. */
    account?: string;
    run?: DeployRun;
    deployed?: DeployedApp;
    /** WSO2 Cloud only: the latest build when no environment runs it: built, its deploy failed, or the build failed. */
    built?: {
        branch: string;
        commit: string;
        state: "built" | "deployFailed" | "buildFailed";
        /** Required configurations a deploy of this build still needs, in the environment it deploys to. */
        unsetConfigs?: { environment: string; names: string[] };
    };
    /** WSO2 Cloud only: an integration builds this folder, so pushing a commit redeploys it. */
    linked?: boolean;
    /** WSO2 Cloud only: changes that are not committed or not pushed, so the platform doesn't build them yet. */
    pendingChanges?: boolean;
    /** Agent Manager only: agents in the org that build this repository, offered before registering a new one. */
    candidates?: DeployCandidate[];
    /** Agent Manager only: the folder is linked to a registered agent, so a deploy rebuilds it with the settings it has. */
    registered?: boolean;
    /** The GitHub repository and branch the folder pushes to, and the branch's commit there; `aheadOfDeployment` when the deployment runs an older commit of that branch. */
    source?: { repository?: string; branch?: string; commit?: string; aheadOfDeployment?: boolean };
    /** Agent Manager only: something about the source that doesn't stop a deploy, with the action that fixes it. */
    hint?: { message: string; actionLabel?: string };
    /** WSO2 Cloud only: the integration is an AI agent, which Agent Manager offers Try It for. */
    agent?: boolean;
    /** Why the platform's state couldn't be read. */
    error?: string;
}

export interface DeployBackend {
    getStatus(target: DeployTarget, projectPath: string): Promise<DeployStatus>;
    signIn(target: DeployTarget): Promise<void>;
    signOut(target: DeployTarget): Promise<void>;
    getSource(target: DeployTarget, projectPath: string): Promise<DeploySource>;
    prepare(target: DeployTarget, projectPath: string, skip: string[], entryPoint?: string): Promise<void>;
    /** With `ask`, WSO2 Cloud asks for the message in VS Code first, opening with `message`. */
    commitAndPush(projectPath: string, message: string, ask?: boolean): Promise<void>;
    getForm(target: DeployTarget, projectPath: string): Promise<DeployForm>;
    deploy(target: DeployTarget, projectPath: string, input: DeployInput): Promise<void>;
    link(target: DeployTarget, projectPath: string, candidate: DeployCandidate): Promise<void>;
    /** WSO2 Cloud only: the repository checks for the picked remote and branch. */
    inspectSource?(projectPath: string, remote?: string, branch?: string): Promise<SourceCheck>;
    /** WSO2 Cloud only: the action a repository check offers, such as Source Control or Grant Access, for the picked remote. */
    sourceAction?(projectPath: string, action: string, remote?: string): Promise<void>;
    /** WSO2 Cloud only: deploys the latest successful build. */
    deployBuild?(projectPath: string): Promise<void>;
    /** WSO2 Cloud only: reloads WSO2 Integrator's view of which integration this folder is linked to. */
    refresh?(): Promise<void>;
    /** Builds a registered agent or a linked integration again from its branch. */
    rebuild?(projectPath: string): Promise<void>;
    fixSource?(projectPath: string): Promise<void>;
}

/** The branch's commit on GitHub, when the deployment runs an older one. */
export const undeployedCommit = (status: DeployStatus) => (status.source?.aheadOfDeployment ? status.source.commit : undefined);

export const isPrepared = (source: DeploySource) => source.prepItems.every((item) => item.done || item.optional);
export const isPushed = (source: DeploySource) => !!source.repository && source.changedFiles === 0 && source.unpushedCommits === 0 && !source.missingOnRemote;
/** The platform builds what is on the remote, so local changes that are not committed do not block a deploy. */
export const isOnRemote = (source: DeploySource) => !!source.repository && source.unpushedCommits === 0 && !source.missingOnRemote && !source.prepUnpushed;
export const isAgentTarget = (target: DeployTarget) => target !== "cloudIntegration";
export const isRunning = (status?: DeployStatus) => !!status?.run && !status.run.live;

export function useDeployBackend(target: DeployTarget): DeployBackend {
    const { rpcClient } = useRpcContext();
    return useMemo(() => (isAgentTarget(target) ? agentManagerBackend(rpcClient) : cloudBackend(rpcClient)), [rpcClient, target]);
}

const statusKey = (target: DeployTarget, projectPath: string) => ["deployStatus", target, projectPath];

const statusQuery = (backend: DeployBackend, target: DeployTarget, projectPath: string) => ({
    queryKey: statusKey(target, projectPath),
    queryFn: () => backend.getStatus(target, projectPath),
    // Idle polling stops while the panel is hidden; the focus refetch starts it again on return.
    refetchInterval: ({ state: { data } }: { state: { data?: DeployStatus } }) => (isRunning(data) ? 4000 : !document.hidden && 15000),
    refetchOnWindowFocus: true,
    // A deploy started here keeps reporting while VS Code is in the background, so it is current on return.
    refetchIntervalInBackground: true,
});

export function useDeployStatus(target: DeployTarget, projectPath: string, active = true) {
    const backend = useDeployBackend(target);
    return useQuery({ ...statusQuery(backend, target, projectPath), enabled: active && !!projectPath });
}

export function useDeployStatuses(target: DeployTarget, projectPaths: string[]) {
    const backend = useDeployBackend(target);
    return useQueries({ queries: projectPaths.map((projectPath) => statusQuery(backend, target, projectPath)) });
}

/** Without a project path, refreshes every project's status for the target. */
export function useRefreshDeployStatus(target: DeployTarget, projectPath?: string) {
    const client = useQueryClient();
    return () => client.invalidateQueries({ queryKey: projectPath ? statusKey(target, projectPath) : ["deployStatus", target] });
}

const titleCase = (text: string) => text.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());

export function deployLabels(target: DeployTarget, noun: string) {
    const cloud = target !== "selfHosted";
    return {
        title: cloud ? "Deploy to Choreo Cloud" : "Deploy to Agent Manager",
        builder: target === "cloudIntegration" ? "Choreo Cloud" : "Agent Manager",
        deploy: cloud ? "Deploy to Choreo Cloud" : "Register Agent",
        signIn: cloud ? "Sign In to Choreo Cloud" : "Connect to Agent Manager",
        signInText: cloud
            ? `Build and run this ${noun} on Choreo Cloud, a fully managed platform.`
            : "Deploy this agent on an Agent Manager instance you run. Sign in to it to continue.",
        account: (account?: string) => (cloud ? `Signed in to Choreo Cloud as ${account}` : `Signed in to ${account}`),
        name: `${titleCase(noun)} Name`,
    };
}

export function runStepLabel(target: DeployTarget, step: RunStepId, environment: string): string {
    const labels: Record<RunStepId, string> = {
        register: target === "cloudIntegration" ? "Create Integration" : "Register Agent",
        clone: "Clone Source",
        build: "Build Image",
        deploy: environment ? `Deploy to ${environment}` : "Deploy",
    };
    return labels[step];
}

export type DeployLink = Extract<AgentManagerAction, "openTryIt" | "openInConsole" | "openBuildLogs">;

export function openDeployLink(rpcClient: BallerinaRpcClient, target: DeployTarget, projectPath: string, action: DeployLink): void {
    if (isAgentTarget(target)) {
        void rpcClient.getAgentManagerRpcClient().runAgentManagerAction({ projectPath, action });
    } else {
        void openCloudConsole(rpcClient, projectPath, action);
    }
}
