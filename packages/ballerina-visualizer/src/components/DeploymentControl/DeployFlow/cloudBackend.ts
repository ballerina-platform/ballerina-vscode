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

import type { CloudDeployAction, CloudDeployResponse, CloudDeploySourceCheck, CloudDeployStatus } from "@wso2/ballerina-core";
import type { BallerinaRpcClient } from "@wso2/ballerina-rpc-client";
import { includedConnections, prepItems } from "./agentManagerBackend";
import type { DeployBackend, DeployLink, DeployRun, DeployStatus, RunStepState, SourceCheck } from "./deployBackend";

const SOURCE_ACTION_LABELS: Record<string, string> = {
    sourceControl: "Open Source Control",
    pushChanges: "Push Changes",
    grantAccess: "Grant Access",
    authorize: "Authorize",
    manageCredentials: "Manage Credentials",
};

const stepState = (done: boolean, running: boolean): RunStepState => (done ? "done" : running ? "running" : "pending");

function ensure(result: CloudDeployResponse, fallback: string): void {
    if (!result.success) {
        throw new Error(result.message ?? fallback);
    }
}

function toRun({ integration, build, deployment, pending, error }: CloudDeployStatus): DeployRun | undefined {
    const queued = !!pending && !build && !deployment;
    const building = !!build && /pending|running/i.test(build.status);
    const live = deployment?.status === "ACTIVE" && !building;
    const starting = !building && deployment?.status === "IN_PROGRESS";
    if (!integration || error || !(queued || building || starting || live)) {
        return undefined;
    }
    const cloned = !queued && (!building || !!build?.cloned);
    return {
        live,
        steps: [
            { id: "register", state: "done" },
            { id: "clone", state: stepState(cloned, queued || building) },
            { id: "build", state: stepState(!building && !queued, cloned && building) },
            { id: "deploy", state: stepState(live, starting) },
        ],
    };
}

// A deployment runs some other commit than the latest build, such as after a push that WSO2 Cloud built but does not auto deploy.
const runsOtherCommit = ({ build, deployment }: CloudDeployStatus) => !!build?.commit && !!deployment?.commit && build.commit !== deployment.commit;

function builtOf(status: CloudDeployStatus): DeployStatus["built"] {
    const { integration, build, deployment } = status;
    const buildFailed = /fail/i.test(build?.status ?? "");
    const deployFailed = deployment?.status === "ERROR";
    const notRunning = !deployment || deployFailed || runsOtherCommit(status);
    if (!integration || !build || !(buildFailed || (build.status === "Succeeded" && notRunning))) {
        return undefined;
    }
    const state = buildFailed ? "buildFailed" : deployFailed ? "deployFailed" : "built";
    return { branch: integration.branch ?? "", commit: build.commit ?? "", state, unsetConfigs: status.unsetConfigs };
}

function toStatus(status: CloudDeployStatus): DeployStatus {
    if (!status.signedIn) {
        return { signedIn: false };
    }
    const run = toRun(status);
    const { integration, deployment, source } = status;
    return {
        signedIn: true,
        account: status.account,
        run: run && { ...run, environment: deployment?.environment },
        deployed: run?.live && integration && deployment ? {
            name: integration.displayName,
            branch: integration.branch ?? "",
            commit: deployment.commit ?? status.build?.commit ?? "",
            environment: deployment.environment,
            endpointUrl: deployment.endpointUrl ?? "",
            deployedAt: deployment.deployedAt ? new Date(deployment.deployedAt).getTime() : Date.now(),
        } : undefined,
        built: builtOf(status),
        linked: !!integration,
        pendingChanges: !!integration && (source?.changedFiles ?? 0) + (source?.unpushedCommits ?? 0) > 0,
        source,
        agent: integration?.agent,
        error: status.error,
    };
}

const repositoryOf = (url: string) => url.replace(/^.*github\.com[:/]/, "").replace(/\.git$/, "");

function toSourceCheck(check: CloudDeploySourceCheck): SourceCheck {
    const { readiness } = check;
    return {
        remotes: check.remotes.map((url) => ({ name: url, repository: repositoryOf(url), branches: url === check.gitRemote ? check.branches : [], defaultBranch: "", isPrivate: false })),
        remote: check.gitRemote ?? "",
        branch: check.branch ?? "",
        // The Push to GitHub step owns uncommitted changes, so the repository-wide notice isn't repeated here.
        readiness: readiness.refresh === "dirtyRepo"
            ? { tone: readiness.tone, blocking: readiness.blocking }
            : { ...readiness, actionLabel: readiness.action && SOURCE_ACTION_LABELS[readiness.action] },
    };
}

// Every step but the read-only status runs in WSO2 Integrator, which owns WSO2 Cloud deploys; agents are prepared by Agent Manager's own code first.
export function cloudBackend(rpcClient: BallerinaRpcClient): DeployBackend {
    const cloud = rpcClient.getPlatformRpcClient();
    const agentManager = rpcClient.getAgentManagerRpcClient();
    const action = async (projectPath: string, name: CloudDeployAction, options?: { gitRemote?: string; message?: string }) =>
        ensure(await cloud.runCloudDeployAction({ projectPath, action: name, ...options }), "Couldn't reach Choreo Cloud.");
    return {
        getStatus: async (_target, projectPath) => toStatus(await cloud.getCloudDeployStatus({ projectPath })),
        signIn: () => action("", "signIn"),
        signOut: () => action("", "signOut"),
        async getSource(_target, projectPath) {
            // The wizard opens on the push step, so the MCP endpoint is written before the source is committed.
            await action(projectPath, "prepareMcpEndpoint");
            const { source, preparation } = await cloud.getCloudDeployStatus({ projectPath, preparation: true });
            return {
                repository: source?.repository,
                branches: source?.branch ? [source.branch] : [],
                branch: source?.branch ?? "",
                commit: source?.commit,
                prepItems: prepItems(preparation),
                entryPoints: preparation?.entryPoints,
                entryPoint: preparation?.entryPoint,
                changedFiles: source?.changedFiles ?? 0,
                otherChanges: source?.otherChanges,
                changedConfigs: source?.changedConfigs,
                keptOut: source?.keptOut,
                removedFromGit: source?.removedFromGit,
                unpushedCommits: source?.unpushedCommits ?? 0,
                blocker: source?.blocker,
                missingOnRemote: source?.missingOnRemote,
                prepUnpushed: preparation?.unpushed,
            };
        },
        async prepare(_target, projectPath, skip, entryPoint) {
            const result = await agentManager.runAgentManagerAction({ projectPath, action: "prepare", autoInstrumentation: !skip.includes("tracing"), entryPoint });
            ensure(result, "Couldn't prepare the project.");
        },
        async commitAndPush(projectPath, message, ask) {
            if (ask) {
                return action(projectPath, "commitAndPush", { message });
            }
            ensure(await agentManager.runAgentManagerAction({ projectPath, action: "commitAndPush", message, quiet: true }), "Couldn't push to GitHub.");
            await action(projectPath, "syncAgentConfigs");
        },
        async getForm(_target, projectPath) {
            const form = await cloud.getCloudDeployForm({ projectPath });
            if (form.error) {
                throw new Error(form.error);
            }
            return { ...form, remotes: [], fields: [], included: includedConnections(form.llmProviders, form.mcpServers, form.entryPoint) };
        },
        inspectSource: async (projectPath, remote, branch) =>
            toSourceCheck(await cloud.inspectCloudDeploySource({ projectPath, gitRemote: remote || undefined, branch: branch || undefined })),
        sourceAction: (projectPath, name, remote) => action(projectPath, name as CloudDeployAction, { gitRemote: remote || undefined }),
        deployBuild: (projectPath) => action(projectPath, "deployBuild"),
        rebuild: (projectPath) => action(projectPath, "rebuild"),
        refresh: () => action("", "refresh"),
        async deploy(_target, projectPath, input) {
            const result = await cloud.startCloudDeploy({
                projectPath, name: input.name, integrationType: input.integrationType ?? "", project: input.newProject ? undefined : input.project,
                newProject: input.newProject, gitRemote: input.remote, branch: input.branch,
            });
            ensure(result, "Couldn't deploy to Choreo Cloud.");
        },
        link: async () => {
            throw new Error("Choreo Cloud links an existing integration when you deploy.");
        },
    };
}

export const openCloudConsole = (rpcClient: BallerinaRpcClient, projectPath: string, action: DeployLink = "openInConsole") =>
    rpcClient.getPlatformRpcClient().runCloudDeployAction({ projectPath, action });
