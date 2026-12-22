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

import type { ContextItemEnriched, DirectoryIntegration, Environment, PlatformSession } from "@wso2/wso2-cloud-client";
import type {
    ComponentKind as LegacyComponentKind,
    ContextItemEnriched as LegacyContextItemEnriched,
    Environment as LegacyEnvironment,
    UserInfo as LegacyUserInfo,
} from "@wso2/wso2-platform-core";
// The browser-safe entry: this module reaches the webviews, and the package root pulls in Node modules.
import { PLATFORM_EXTENSION_API_VERSION } from "@wso2/wso2-cloud-client/contract";
import {
    ConnectionConfigurations,
    ConnectionDetailed,
    ConnectionListItem,
    CreateComponentConnectionReq,
    MarketplaceItem,
    MarketplaceServiceTypes,
} from "@wso2/wso2-platform-core";
import { AvailableNode } from "../../interfaces/bi";
import { ModuleVarDecl } from "@wso2/syntax-tree/lib/syntax-tree-interfaces";

/** The platform extension contract this extension was written against; an older or newer WSO2 Integrator disables cloud features. */
export const SUPPORTED_PLATFORM_API_VERSION: number = PLATFORM_EXTENSION_API_VERSION;

/** The marketplace item property saying why a service can't be connected to now; absent when it can. */
export const MARKETPLACE_ITEM_UNAVAILABLE = "unavailable";

export interface GenerateCustomConnectorFromOASReq {
    connectionName: string;
    marketplaceItem: MarketplaceItem;
    securityType?: "" | "oauth" | "apikey";
}

export interface GenerateCustomConnectorFromOASResp {
    connectionNode?: AvailableNode;
}

/**
 * A service connection to create. A connection inside the project is the
 * platform filling one of the integration's configurables with the
 * endpoint's address, so it names that configurable.
 */
export interface CreateInternalConnectionReq extends CreateComponentConnectionReq {
    /** The configurable the endpoint's URL fills, in the package's root module. */
    configurableName?: string;
    /** For a service of another project whose API takes an API key: the configurable the key fills, in the root module. */
    apiKeyConfigurableName?: string;
}

export interface InitializeDevantOASConnectionReq {
    name: string;
    visibility: string;
    securityType: "" | "oauth" | "apikey";
    marketplaceItem: MarketplaceItem;
    configurations: ConnectionConfigurations;
    devantConfigs: DevantTempConfig[];
}

export interface InitializeDevantOASConnectionResp {
    connectionName?: string;
}

/** Kept for the third-party flows, which WSO2 Cloud does not offer yet; the request is refused with a clear message. */
export interface RegisterDevantMarketplaceServiceReq {
    name: string;
    /** "OpenAPI", "TCP", or another IDL kind the service names. */
    idlType: string;
    serviceType: MarketplaceServiceTypes;
    idlFilePath?: string;

    configs: DevantTempConfig[];
}

export interface AddDevantTempConfigReq {
    name: string;
    newLine?: boolean;
}

export interface AddDevantTempConfigResp {
    configNode: ModuleVarDecl;
}

export interface DeleteDevantTempConfigReq {
    nodes: ModuleVarDecl[];
}

export interface ReplaceDevantTempConfigValuesReq {
    createdConnection: ConnectionDetailed;
    configs: DevantTempConfig[];
}

export interface PlatformExtConnectionState {
    loading?: boolean;
    /**
     * The integration's environment-variable groups in the selected environment,
     * in the connection vocabulary the connection screens were written against.
     */
    list?: ConnectionListItem[];
    connectedToDevant?: boolean;
}

/**
 * Where this extension stands with the WSO2 Cloud sign-in WSO2 Integrator holds.
 * VS Code lets another extension use that sign-in only once the person allows it
 * (the WSO2 Integrator product allows it up front; stock VS Code asks), so being
 * signed in to WSO2 Integrator is not enough:
 * - `signed-out`: nobody is signed in to WSO2 Cloud in WSO2 Integrator;
 * - `no-access`: signed in, but this extension has not been allowed to use the sign-in yet;
 * - `declined`: signed in, and the person declined this extension's request in this window;
 * - `connected`: this extension can use WSO2 Cloud.
 */
export type CloudAccess = "signed-out" | "no-access" | "declined" | "connected";

/** `PlatformExtState.platform` while WSO2 Integrator works against Devant. */
export const DEVANT_PLATFORM = "devant";

/** The cloud's name as the people on `platform` know it: Devant's as WSO2 Cloud, as in 6.0.1; otherwise Choreo Cloud. */
export function cloudName(platform?: string): string {
    return platform === DEVANT_PLATFORM ? "WSO2 Cloud" : "Choreo Cloud";
}

/** What the visualizer sees of WSO2 Integrator's cloud state. */
export interface PlatformExtState {
    isExtInstalled?: boolean;
    /** The `apiVersion` WSO2 Integrator exports; cloud features are on only when it is the supported one. */
    platformApiVersion?: number;
    /** False when WSO2 Integrator is installed but speaks another contract version. */
    isCompatible?: boolean;
    /** True only when this extension can use the WSO2 Cloud sign-in; `cloudAccess` tells why it cannot. */
    isLoggedIn: boolean;
    cloudAccess?: CloudAccess;
    session: PlatformSession | null;
    hasPossibleComponent?: boolean;
    hasLocalChanges?: boolean;
    /** The integrations found in the open directory. */
    integrations: DirectoryIntegration[];
    selectedIntegration?: DirectoryIntegration;
    selectedContext?: ContextItemEnriched;
    /** The project's environments, in promotion order. */
    envs?: Environment[];
    selectedEnv?: Environment;
    /** Why the project's environments could not be read, or that it has none; unset while they load and once they have. */
    envsError?: string;
    devantConns?: PlatformExtConnectionState;
    /** The platform WSO2 Integrator works against when it is not WSO2 Cloud, such as `devant`. */
    platform?: string;
    /** On Devant, what the screens written for it read, in the shapes WSO2 Integrator 5.1 answered with. */
    devant?: DevantPlatformExtState;
}

/** The Devant screens' state: the person, the open directory's components, the project and its environments. */
export interface DevantPlatformExtState {
    userInfo: LegacyUserInfo | null;
    components: LegacyComponentKind[];
    selectedComponent?: LegacyComponentKind;
    selectedContext?: LegacyContextItemEnriched;
    envs?: LegacyEnvironment[];
    selectedEnv?: LegacyEnvironment;
}

export interface DevantTempConfig {
    /** The id matching the key in devant side */
    id: string;
    /** The unique identifier in ballerina code */
    name: string;
    value: string;
    isSecret: boolean;
    node?: ModuleVarDecl;
    description?: string;
    type?: "string" | "int";
}

export interface CloudDeploySource {
    repository?: string;
    branch?: string;
    commit?: string;
    changedFiles: number;
    /** Changed files elsewhere in the repository, which this package's deploy doesn't include. */
    otherChanges?: string[];
    /** Changed `Config.toml` files below the package root, which a commit includes. */
    changedConfigs?: string[];
    /** Untracked local-only files Commit and Push adds to `.gitignore`. */
    keptOut?: string[];
    /** Tracked local-only files Commit and Push removes from Git and adds to `.gitignore`. */
    removedFromGit?: string[];
    unpushedCommits: number;
    /** What keeps the source from being pushed to GitHub at all, such as a folder with no repository. */
    blocker?: { id: string; message: string; actionLabel?: string };
    /** The package folder isn't in the commit the branch has on GitHub. */
    missingOnRemote?: boolean;
    /** `commit` is on the integration's branch and descends from the commit the deployment runs. */
    aheadOfDeployment?: boolean;
}

export interface CloudDeployStatus {
    signedIn: boolean;
    account?: string;
    source?: CloudDeploySource;
    /** What preparing an agent would still add, and whether what it added is missing from GitHub; false means it is in place. */
    preparation?: { openApiSpec: boolean; gitignore: boolean; ampImport: boolean; unpushed: boolean };
    /** The integration this folder is linked to on WSO2 Cloud; `agent` marks an AI agent, which WSO2 Cloud runs in Agent Manager. */
    integration?: { name: string; displayName: string; project: string; branch?: string; agent?: boolean };
    /** The integration was created here and WSO2 Integrator has not matched it to the folder yet, so its first build may still be queued. */
    pending?: boolean;
    build?: { name: string; status: string; commit?: string; cloned?: boolean };
    deployment?: { environment: string; status: string; endpointUrl?: string; deployedAt?: string; commit?: string };
    /** Required configurations a deploy of the latest build still needs, by name, in the environment it deploys to. */
    unsetConfigs?: { environment: string; names: string[] };
    error?: string;
}

/** WSO2 Integrator's verdict on the repository, as its deploy form shows it. */
export interface CloudDeployReadiness {
    message?: string;
    action?: CloudDeploySourceAction;
    /** What WSO2 Integrator rechecks for this verdict, e.g. `configDrift` for uncommitted component.yaml. */
    refresh?: string;
    tone: "error" | "warning" | "info" | "neutral";
    blocking: boolean;
}

export interface CloudDeploySourceCheck {
    remotes: string[];
    gitRemote: string | null;
    branches: string[];
    branch: string | null;
    readiness: CloudDeployReadiness;
}

export interface CloudDeployForm {
    name: string;
    projects: { name: string; displayName: string }[];
    /** The project the workspace is linked to, which deploys go to unless another is picked. */
    linkedProject?: string;
    /** The name of the project the workspace's local context describes; it is created by the first deploy. */
    suggestedProject?: string;
    environment: string;
    integrationTypes: { value: string; label: string }[];
    integrationType?: string;
    /** Shown when an automation is picked for a package that also has a listener. */
    typeWarning?: string;
    /** For an AI agent: the LLM providers and MCP servers Agent Manager attaches on create. */
    llmProviders?: string[];
    mcpServers?: string[];
    error?: string;
}

export interface CloudDeployRequest {
    projectPath: string;
    name: string;
    integrationType: string;
    project?: string;
    newProject?: string;
    gitRemote: string;
    branch: string;
}

export type CloudDeploySourceAction = "sourceControl" | "pushChanges" | "grantAccess" | "authorize" | "manageCredentials";
export type CloudDeployAction = "signIn" | "signOut" | "openInConsole" | "openBuildLogs" | "openTryIt" | "openDeploymentSettings" | "openProjectInConsole" | "deployBuild" | "rebuild" | "prepareMcpEndpoint"
    | "prepare" | "refresh" | "syncAgentConfigs" | "commitAndPush" | CloudDeploySourceAction;

export interface CloudDeployActionRequest {
    projectPath: string;
    action: CloudDeployAction;
    /** For Grant Access and Authorize: the remote picked in the deploy form, whose GitHub owner they act on. */
    gitRemote?: string;
    /** For `commitAndPush`: the commit message the input box opens with. */
    message?: string;
    /** For `prepare`: whether to add the tracing import; false records that the user opted out. */
    autoInstrumentation?: boolean;
}

export interface CloudDeployResponse {
    success: boolean;
    message?: string;
}
export interface CloudIntegrationStatusReq {
    /** The integration's directory. */
    projectPath: string;
}

/** Where the latest build of an integration is: pending and running are still going. */
export type CloudBuildState = "pending" | "running" | "succeeded" | "failed" | "unknown";

/**
 * What runs in an environment: nothing, a rollout under way, the running
 * release, a failed rollout, or a stopped one; `unavailable` when it could
 * not be read.
 */
export type CloudDeploymentState = "not-deployed" | "in-progress" | "active" | "error" | "suspended" | "unknown" | "unavailable";

export interface CloudBuildStatus {
    state: CloudBuildState;
    /** The platform's own word, shown when the state is unknown. */
    status?: string;
    /** The commit built. */
    commit?: string;
    startedAt?: string;
    completedAt?: string;
}

export interface CloudEnvironmentStatus {
    environment: string;
    state: CloudDeploymentState;
    /** The commit of the release running there. */
    commit?: string;
}

/** What WSO2 Cloud is doing with an integration: its latest build and what runs in each environment. */
export interface CloudIntegrationStatus {
    integrationName: string;
    projectName: string;
    build?: CloudBuildStatus;
    /** In the project's deployment pipeline order. */
    environments: CloudEnvironmentStatus[];
    /** Set when part of the status could not be read; what could be read is still there. */
    error?: string;
}
