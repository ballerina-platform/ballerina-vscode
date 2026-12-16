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

import { createHash, randomBytes } from "crypto";
import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import { parse } from "@iarna/toml";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import {
    AgentManagerAction,
    AgentManagerActionResponse,
    AgentManagerConfigField,
    AgentManagerLink,
    AgentManagerLinkCandidate,
    AgentManagerSource,
    AgentManagerSourceStep,
    AgentManagerStatus,
    DIRECTORY_MAP,
    isSamePath,
    OpenAPISpec,
    ProjectStructureArtifactResponse,
} from "@wso2/ballerina-core";
import { AgentManagerApiError, getSession, isCloudSession, orgDisplayName, signIn, signOut, signOutOfAgentManager } from "./auth";
import { forgetCopilotMcpTokens } from "./copilot";
import { buildConfigFields, configEnvKey } from "./configurables";
import { injectedEnvNames, reconcileAgentConfigs } from "./bindings";
import {
    buildBranch, changesOutside, ensureGitIgnored, git, inspectSource, isExposed, isIgnored, linkCandidates, LOCAL_ONLY_FILES, Preparation, pushBlocker, pushToRemote,
    readFacts, SourceFacts, SourceStepId,
    untrack,
} from "./github";
import {
    api,
    consoleUrl,
    DEFAULT_ENVIRONMENT,
    MAX_RESOURCE_NAME,
    readLink,
    readManifest,
    removeLink,
    updateManifest,
    writeLink,
} from "./client";
import { extension } from "../../BalExtensionContext";
import { StateMachine } from "../../stateMachine";
import { TracerMachine } from "../tracing/tracer-machine";
import { getActiveTracingProvider, updateOrAddSection } from "../tracing/utils";
import { detectEol } from "../ai/utils/eol-utils";
import { getProjectTomlValues } from "../../utils/config";

const EXTERNAL_TOKEN_EXPIRY = "720h";
const OPENAPI_FILE = "openapi.yaml";
const DEV_TRACE_FILE = "trace_enabled.bal";
const AMP_IMPORT_FILE = "agent_manager.bal";
const CACHE_MS = 60_000;

let logChannel: vscode.OutputChannel | undefined;
const outputChannel = () => (logChannel ??= vscode.window.createOutputChannel("Agent Manager"));

class UserCancelled extends Error { }

function required<T>(value: T | undefined): T {
    if (value === undefined) {
        throw new UserCancelled();
    }
    return value;
}

export async function getStatus(projectPath: string, cloud?: boolean, outside?: boolean): Promise<AgentManagerStatus> {
    const session = await getSession();
    if (!session || (cloud !== undefined && isCloudSession(session) !== cloud)) {
        return { signedIn: false };
    }
    const status: AgentManagerStatus = { signedIn: true, instanceUrl: session.instanceUrl, org: session.org, orgDisplayName: orgDisplayName(session) };
    try {
        const link = await readLink(projectPath);
        if (!link) {
            // Listing every project's agents is too heavy for each status poll.
            const [candidates, source] = await Promise.all([
                cached(candidateCache, projectPath, () => linkCandidates(projectPath)), sourceStatus(projectPath, outside),
            ]);
            return { ...status, candidates, source };
        }
        status.link = link;
        Object.assign(status, link.mode === "internal" ? await platformStatus(projectPath, link, outside) : {});
    } catch (error) {
        if (error instanceof AgentManagerApiError && error.status === 401) {
            await signOut();
            return { signedIn: false };
        }
        status.unavailable = true;
        status.error = describeError(error, session.instanceUrl);
    }
    return status;
}

let lastStatusError: string | undefined;

const UNTRUSTED_CA = "isn't trusted by this machine. Add its CA certificate to your system's trust store, then try again.";
const CERTIFICATE_ERRORS: Record<string, string> = {
    SELF_SIGNED_CERT_IN_CHAIN: UNTRUSTED_CA,
    DEPTH_ZERO_SELF_SIGNED_CERT: UNTRUSTED_CA,
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: UNTRUSTED_CA,
    UNABLE_TO_GET_ISSUER_CERT_LOCALLY: UNTRUSTED_CA,
    CERT_HAS_EXPIRED: "has expired. Ask your Agent Manager administrator to renew it.",
    ERR_TLS_CERT_ALTNAME_INVALID: "doesn't match its address.",
};

function describeError(error: unknown, instanceUrl?: string): string {
    const message = error instanceof Error ? error.message : String(error);
    // fetch reports network and TLS failures as a TypeError whose cause carries the code, and for DNS failures the host after any redirect.
    const cause = (error as { cause?: { code?: string; hostname?: string } }).cause;
    const code = cause?.code;
    const host = cause?.hostname ?? (error as { host?: string }).host ?? (instanceUrl ? new URL(instanceUrl).host : "Agent Manager");
    const logged = code ? `${message}: ${code} (${host})` : message;
    if (logged !== lastStatusError) {
        lastStatusError = logged;
        outputChannel().appendLine(logged);
    }
    if (error instanceof AgentManagerApiError && error.status === 401) {
        return "Your Agent Manager session has expired. Sign in again to continue.";
    }
    if (code && CERTIFICATE_ERRORS[code]) {
        return `The certificate of ${host} ${CERTIFICATE_ERRORS[code]}`;
    }
    if (code === "ENOTFOUND" || code === "EAI_AGAIN") {
        // Some systems resolve *.localhost names, as a local Agent Manager uses, only from the hosts file.
        const hostname = host.replace(/:\d+$/, "");
        return `Can't reach ${host}. ${hostname.endsWith(".localhost")
            ? `Add ${hostname} to this machine's hosts file for 127.0.0.1.`
            : "Check the URL and your network or VPN connection."}`;
    }
    return error instanceof TypeError && message === "fetch failed" ? `Can't reach ${host}. Check that it's running and try again.` : message;
}

async function describeActionError(error: unknown): Promise<string> {
    const instanceUrl = (await getSession())?.instanceUrl;
    if (error instanceof AgentManagerApiError && error.status === 401) {
        await signOut();
    }
    return describeError(error, instanceUrl);
}

async function platformStatus(projectPath: string, link: AgentManagerLink, outside?: boolean): Promise<Partial<AgentManagerStatus>> {
    const [agent, build, deployment, source, missingConfig] = await Promise.all([
        api.getAgent(link), api.getLatestBuild(link), api.getDeployment(link), sourceStatus(projectPath, outside),
        missingConfigNames(projectPath, link).catch((): string[] => []),
    ]);
    const repo = agent.provisioning?.repository;
    const deployed = deployment?.imageId?.match(/:v\d+-([0-9a-f]{7,40})$/)?.[1] ?? build?.commitId;
    return {
        displayName: agent.displayName,
        branch: repo?.branch,
        source,
        ...await branchFreshness(projectPath, repo, deployed),
        crashed: looksCrashed(deployment),
        missingConfig,
        build,
        deployment: deployment && {
            environment: link.environment,
            status: deployment.status,
            imageId: deployment.imageId,
            endpointUrl: deployment.endpoints?.[0]?.url,
            lastDeployed: deployment.lastDeployed,
        },
    };
}

// Compares the deployed commit with the tip of the branch the agent builds, not the branch this clone tracks.
async function branchFreshness(projectPath: string, repo?: { url?: string; branch?: string }, deployed?: string): Promise<Partial<AgentManagerStatus>> {
    const target = await buildBranch(projectPath, repo?.url, repo?.branch);
    const newCommit = target?.tip && !(deployed && target.tip.startsWith(deployed)) ? target.tip : undefined;
    return { repository: target?.repository, tracked: !!target?.tip, newCommit, newCommitMessage: newCommit && target?.message };
}

const STUCK_STARTING_MS = 3 * 60 * 1000;

// Agent Manager keeps reporting "in-progress" while a pod crash-loops, so a long start is treated as a crash.
function looksCrashed(deployment?: { status: string; lastDeployed?: string }): boolean {
    const status = deployment?.status ?? "";
    const stuck = /progress|pending|deploying/i.test(status) && !!deployment?.lastDeployed
        && Date.now() - new Date(deployment.lastDeployed).getTime() > STUCK_STARTING_MS;
    return stuck || /fail|error|crash/i.test(status);
}

const ACTIONS: Record<AgentManagerAction, (projectPath: string, autoInstrumentation?: boolean, message?: string, entryPoint?: string) => Promise<string | void>> = {
    signIn: async () => {
        const session = required(await signIn());
        return `Signed in to Agent Manager (${session.org}).`;
    },
    signInCloud: async () => {
        const session = required(await signIn(true));
        return `Signed in to Agent Manager on Choreo Cloud (${session.orgDisplayName || session.org}).`;
    },
    connect: async () => {
        const choice = await vscode.window.showQuickPick([
            { label: "Choreo Cloud", description: "Agent Manager in your Choreo Cloud organization", cloud: true },
            { label: "Self-Hosted", description: "An Agent Manager instance at a console URL", cloud: false },
        ], { title: "Connect to Agent Manager", ignoreFocusOut: true });
        const session = required(choice && await signIn(choice.cloud));
        return `Signed in to Agent Manager${isCloudSession(session) ? " on Choreo Cloud" : ""} (${session.orgDisplayName || session.org}).`;
    },
    prepare: (projectPath, autoInstrumentation, _message, entryPoint) => prepareProject(projectPath, autoInstrumentation, entryPoint),
    commitAndPush,
    signOut: async () => {
        await forgetCopilotMcpTokens();
        await signOutOfAgentManager();
    },
    fixSource,
    fixPushBlocker: async (projectPath) => {
        const blocker = pushBlocker(await readFacts(projectPath));
        return blocker && SOURCE_FIXES[blocker.id as SourceStepId](projectPath);
    },
    setupExternal,
    pushAndRebuild,
    deployLatestBuild,
    regenerateToken,
    openInConsole: async (projectPath) => {
        await vscode.env.openExternal(vscode.Uri.parse(await consoleUrl(await requireLink(projectPath))));
    },
    openTryIt: async (projectPath) => {
        const link = await requireLink(projectPath);
        await vscode.env.openExternal(vscode.Uri.parse(`${await consoleUrl(link)}/environment/${link.environment}/tryOut`));
    },
    openDeploymentSettings: async (projectPath) => {
        const link = await requireLink(projectPath);
        const query = new URLSearchParams({ envId: link.environment, openConfigure: "open" });
        await vscode.env.openExternal(vscode.Uri.parse(`${await consoleUrl(link)}/deployment?${query}`));
    },
    openBuildLogs,
    openRuntimeLogs: async (projectPath) => {
        const link = await requireLink(projectPath);
        await vscode.env.openExternal(vscode.Uri.parse(`${await consoleUrl(link)}/environment/${link.environment}/observability/logs`));
    },
    unlink: async (projectPath) => removeLink(projectPath),
};

export function runAction(
    projectPath: string, action: AgentManagerAction, autoInstrumentation?: boolean, message?: string, quiet?: boolean, entryPoint?: string,
): Promise<AgentManagerActionResponse> {
    return respond(() => ACTIONS[action](projectPath, autoInstrumentation, message, entryPoint), quiet);
}

export async function respond(step: () => Promise<string | void>, quiet?: boolean): Promise<AgentManagerActionResponse> {
    try {
        const message = await step();
        if (message && !quiet) {
            vscode.window.showInformationMessage(message);
        }
        return { success: true, message: message || undefined };
    } catch (error) {
        if (error instanceof UserCancelled) {
            return { success: false };
        }
        const message = await describeActionError(error);
        if (!quiet) {
            vscode.window.showErrorMessage(`Agent Manager: ${message}`);
        }
        return { success: false, message };
    }
}

type Cache<T> = Map<string, { at: number; value: T }>;
const candidateCache: Cache<AgentManagerLinkCandidate[]> = new Map();
const configCache: Cache<string[]> = new Map();

async function cached<T>(cache: Cache<T>, key: string, load: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) {
        return hit.value;
    }
    const value = await load();
    cache.set(key, { at: Date.now(), value });
    return value;
}

async function requireLink(projectPath: string): Promise<AgentManagerLink> {
    const link = await readLink(projectPath);
    if (!link) {
        throw new Error("This integration is not linked to an Agent Manager agent.");
    }
    return link;
}


async function pickProject(): Promise<string> {
    const createNew = "$(add) Create New Project";
    const projects = await api.listProjects();
    const choice = required(await vscode.window.showQuickPick(
        [...projects.map((p) => ({ label: p.name, description: p.displayName })), { label: createNew }],
        { title: "Select Agent Manager Project (1/2)", ignoreFocusOut: true }
    ));
    if (choice.label !== createNew) {
        return choice.label;
    }
    const displayName = required(await vscode.window.showInputBox({
        title: "New Project Name (1/2)",
        validateInput: (value) => (toResourceName(value) ? undefined : "Use at least one letter"),
        ignoreFocusOut: true,
    }));
    const name = toResourceName(displayName);
    await ensureProject(name, displayName);
    return name;
}

// A project left behind by an earlier attempt that failed later on is reused, not reported as a conflict.
export async function ensureProject(name: string, displayName: string): Promise<void> {
    await api.createProject(name, displayName).catch((error) => {
        if (!(error instanceof AgentManagerApiError && error.status === 409)) {
            throw error;
        }
    });
}

async function pickAgentName(projectPath: string, project: string) {
    const agents = await api.listAgents(project);
    const displayName = required(await vscode.window.showInputBox({
        title: "Agent Name (2/2)",
        value: await readPackageTitle(projectPath),
        validateInput: (value) => (toResourceName(value) ? undefined : "Use at least one letter"),
        ignoreFocusOut: true,
    }));
    const name = toResourceName(displayName);
    const existing = agents.find((agent) => agent.name === name);
    if (!existing) {
        return { name, displayName, existing: false };
    }
    if (existing.provisioning.type !== "external") {
        throw new Error(`'${name}' already exists in '${project}' as a ${existing.provisioning.type}ly hosted agent.`);
    }
    const link = "Link to Existing Agent";
    required(await vscode.window.showWarningMessage(`'${name}' already exists in '${project}'.`, { modal: true }, link));
    return { name, displayName, existing: true };
}

async function setupExternal(projectPath: string): Promise<string> {
    const { instanceUrl, org } = await getSession() ?? required(await signIn());
    const project = await pickProject();
    const { name, displayName, existing } = await pickAgentName(projectPath, project);
    const link: AgentManagerLink = { instanceUrl, org, project, agent: name, mode: "external", environment: DEFAULT_ENVIRONMENT };
    if (!existing) {
        await api.createExternalAgent(project, name, displayName);
    }
    await issueExternalToken(projectPath, link);
    if (getActiveTracingProvider(projectPath) !== "amp") {
        TracerMachine.enable(projectPath, true);
    }
    return `Traces from '${link.agent}' now go to Agent Manager (${link.environment}). Run the integration to send them.`;
}

async function regenerateToken(projectPath: string): Promise<string> {
    await issueExternalToken(projectPath, await requireLink(projectPath));
    return "New Agent Manager token written to Config.toml. The previous token stays valid until it expires.";
}

async function issueExternalToken(projectPath: string, link: AgentManagerLink): Promise<void> {
    const [token, gatewayUrl] = await Promise.all([api.generateToken(link, EXTERNAL_TOKEN_EXPIRY), api.getGatewayUrl(link.environment)]);
    await writeAmpConfig(projectPath, `${gatewayUrl}/otel`, token.token);
    writeLink(projectPath, link);
}

async function writeAmpConfig(projectPath: string, otelEndpoint: string, apiKey: string): Promise<void> {
    if (!(await readFacts(projectPath)).root) {
        throw new Error("Initialize Git for this integration first, so Config.toml can be kept out of commits before the API key is written to it.");
    }
    const configPath = path.join(projectPath, "Config.toml");
    const content = fs.existsSync(configPath) ? fs.readFileSync(configPath, "utf-8") : "";
    const updated = updateOrAddSection(content, "ballerinax.amp", { otelEndpoint, apiKey });
    if (await ensureGitIgnored(projectPath, "Config.toml")) {
        vscode.window.showInformationMessage("Added Config.toml to .gitignore.");
    }
    await untrack(projectPath, "Config.toml");
    fs.writeFileSync(configPath, updated.endsWith("\n") ? updated : updated + detectEol(updated));
}

async function pushAndRebuild(projectPath: string): Promise<string> {
    const link = await requireLink(projectPath);
    await requireGitHubSource(projectPath);
    await warnIfDefaultModelProvider(projectPath);
    await reconcileAgentConfigs(projectPath, link);
    await api.triggerBuild(link);
    return "Build started from the latest commit on the agent's branch.";
}

export async function loadConfigFields(projectPath: string, link?: AgentManagerLink): Promise<AgentManagerConfigField[]> {
    const state = link?.mode === "internal" ? await api.getConfigState(link) : { envKeys: [], fileSaved: false };
    return buildConfigFields(projectPath, state.envKeys, state.fileSaved, injectedEnvNames(projectPath));
}

// Names to add in Agent Manager; Ballerina only reads env vars named BAL_CONFIG_VAR_<NAME>. The language server call is too heavy for every poll.
function missingConfigNames(projectPath: string, link: AgentManagerLink): Promise<string[]> {
    return cached(configCache, projectPath, async () => (await loadConfigFields(projectPath, link))
        .filter((f) => f.required && !f.saved)
        .map((f) => (f.target === "env" ? configEnvKey(f.label) : `${f.label} (Config.toml)`)));
}

async function deployLatestBuild(projectPath: string): Promise<string> {
    const link = await requireLink(projectPath);
    const build = await api.getLatestBuild(link);
    if (!build?.imageId) {
        throw new Error("No completed build to deploy.");
    }
    await api.deploy(link, build.imageId);
    return `Deploying ${build.name} to ${link.environment}.`;
}

async function openBuildLogs(projectPath: string): Promise<void> {
    const link = await requireLink(projectPath);
    const build = await api.getLatestBuild(link);
    if (!build) {
        throw new Error("No builds yet.");
    }
    const query = new URLSearchParams({ selectedBuild: build.name, panel: "logs" });
    await vscode.env.openExternal(vscode.Uri.parse(`${await consoleUrl(link)}/build?${query}`));
}

// Auto-instrumentation injects ballerinax.amp config vars; Ballerina exits on unused config vars unless the module is imported.
function ensureAmpInstrumentation(projectPath: string): boolean {
    if (hasAmpImport(projectPath)) {
        return false;
    }
    fs.writeFileSync(path.join(projectPath, AMP_IMPORT_FILE), "import ballerinax/amp as _;\n");
    const tomlPath = path.join(projectPath, "Ballerina.toml");
    const toml = fs.readFileSync(tomlPath, "utf-8");
    if (!/observabilityIncluded\s*=\s*true/.test(toml)) {
        fs.writeFileSync(tomlPath, updateOrAddSection(toml, "build-options", { observabilityIncluded: true }) + detectEol(toml));
    }
    return true;
}

async function sourceStatus(projectPath: string, outside?: boolean): Promise<AgentManagerSource> {
    const facts = await readFacts(projectPath);
    const [prep, otherChanges] = await Promise.all([readPreparation(projectPath, facts), outside ? changesOutside(projectPath, facts) : undefined]);
    return inspectSource(projectPath, facts, prep, otherChanges);
}

async function requireGitHubSource(projectPath: string): Promise<AgentManagerSource> {
    const source = await sourceStatus(projectPath);
    if (source.step?.blocking) {
        throw new Error(`${source.step.message} Resolve it in the Agent Manager panel, then deploy.`);
    }
    return source;
}

export async function readPreparation(projectPath: string, facts?: SourceFacts): Promise<Preparation> {
    const inRepo = !!(facts ?? await readFacts(projectPath)).root;
    const [exposed, ignored] = await Promise.all([
        Promise.all(LOCAL_ONLY_FILES.map((file) => isExposed(projectPath, file, inRepo))),
        Promise.all(LOCAL_ONLY_FILES.map((file) => isIgnored(projectPath, file, inRepo))),
    ]);
    // A chat agent is served Agent Manager's own chat schema, so it needs no openapi.yaml.
    const chat = isChatAgent(projectPath);
    return {
        openApiSpec: !chat && !fs.existsSync(path.join(projectPath, OPENAPI_FILE)),
        ampImport: !hasAmpImport(projectPath) && readManifest(projectPath).autoInstrumentation !== false,
        exposedFiles: LOCAL_ONLY_FILES.filter((_, index) => exposed[index]),
        gitignore: ignored.some((isFileIgnored) => !isFileIgnored),
        buildFiles: [AMP_IMPORT_FILE, OPENAPI_FILE].filter((file) => fs.existsSync(path.join(projectPath, file))),
        specStep: chat ? undefined : await specStep(projectPath),
        ...entryPointChoice(projectPath),
    };
}

const specCache = new Map<string, { key: string; step?: AgentManagerSourceStep; expires?: number }>();
// A failed generation may be the language server restarting, so it is retried after this long even when nothing changed.
const FAILED_SPEC_TTL_MS = 60_000;

// Generating the spec is a language-server call, so it reruns only when a .bal file or the spec changes.
async function specStep(projectPath: string): Promise<AgentManagerSourceStep | undefined> {
    const specPath = path.join(projectPath, OPENAPI_FILE);
    if (!fs.existsSync(specPath)) {
        return undefined;
    }
    const key = [OPENAPI_FILE, ...balFiles(projectPath)].map((file) => `${file}:${fs.statSync(path.join(projectPath, file)).mtimeMs}`)
        .concat(readManifest(projectPath).entryPoint ?? "").join("|");
    const cached = cachedSpecStep(projectPath, key);
    if (cached) {
        return cached.step;
    }
    try {
        requireHttpEntryPoint(projectPath);
    } catch {
        // Still loading, or no HTTP service: cheap to ask again, so not cached.
        return undefined;
    }
    return rememberSpecStep(projectPath, key, await checkSpec(projectPath, fs.readFileSync(specPath, "utf-8")));
}

function cachedSpecStep(projectPath: string, key: string) {
    const cached = specCache.get(projectPath);
    return cached?.key === key && !(cached.expires && Date.now() > cached.expires) ? cached : undefined;
}

function rememberSpecStep(projectPath: string, key: string, step: AgentManagerSourceStep | undefined | null): AgentManagerSourceStep | undefined {
    const failed = step === null;
    specCache.set(projectPath, { key, step: step ?? undefined, expires: failed ? Date.now() + FAILED_SPEC_TTL_MS : undefined });
    return step ?? undefined;
}

const INVALID_SPEC: AgentManagerSourceStep = { id: "openSpec", message: "openapi.yaml isn't valid YAML.", actionLabel: "Open openapi.yaml", blocking: false };

// Null when the service's spec couldn't be generated, such as while it doesn't compile.
async function checkSpec(projectPath: string, text: string): Promise<AgentManagerSourceStep | undefined | null> {
    let written: ReturnType<typeof endpoints>;
    try {
        written = endpoints(parseYaml(text));
    } catch {
        return INVALID_SPEC;
    }
    const generated = await detectInterface(projectPath).then(({ spec }) => endpoints(spec), () => undefined);
    if (!generated) {
        return null;
    }
    const missing = [...generated].filter(([key]) => !written.has(key)).map(([, label]) => label);
    if (missing.length === 0) {
        return undefined;
    }
    const more = missing.length > 1 ? ` and ${missing.length - 1} more` : "";
    return { id: "refreshSpec", message: `openapi.yaml doesn't list ${missing[0]}${more}.`, actionLabel: "Update API Spec", blocking: false };
}

const HTTP_METHODS = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);

// Hand-written security, descriptions and extra endpoints belong to the user; only a service endpoint missing from the spec is stale.
function endpoints(spec: { paths?: Record<string, object | null> } | null | undefined): Map<string, string> {
    return new Map(Object.entries(spec?.paths ?? {}).flatMap(([route, item]) => Object.keys(item ?? {})
        .filter((method) => HTTP_METHODS.has(method))
        .map((method): [string, string] => [`${method} ${route.replace(/\{[^}]*\}/g, "{}")}`, `${method.toUpperCase()} ${route}`])));
}

function writeOpenApiSpec(projectPath: string, spec: object): void {
    fs.writeFileSync(path.join(projectPath, OPENAPI_FILE), stringifyYaml(spec));
    specCache.delete(projectPath);
}

const runCommand = (command: string) => async () => {
    await vscode.commands.executeCommand(command);
};
const reviewAndCommit = runCommand("workbench.view.scm");

/** The plain Git fixes, shared with the MCP server flow so both sources of the same step behave alike. */
export const GIT_FIXES = {
    gitMissing: async () => {
        await vscode.env.openExternal(vscode.Uri.parse("https://git-scm.com/downloads"));
    },
    detached: runCommand("git.checkout"),
    commit: reviewAndCommit,
    publishBranch: runCommand("git.publish"),
    push: runCommand("git.push"),
};

const SOURCE_FIXES: Record<SourceStepId, (projectPath: string, autoInstrumentation?: boolean) => Promise<string | void>> = {
    gitMissing: GIT_FIXES.gitMissing,
    prepare: prepareProject,
    publishRepo: runCommand("github.publish"),
    nonGitHub: async () => undefined,
    detached: GIT_FIXES.detached,
    commitFirst: GIT_FIXES.commit,
    publishBranch: GIT_FIXES.publishBranch,
    commit: GIT_FIXES.commit,
    push: GIT_FIXES.push,
    syncGitHub: async (projectPath) => ((await readFacts(projectPath)).dirty > 0 ? reviewAndCommit() : runCommand("git.push")()),
    refreshSpec: async (projectPath) => {
        const replace = "Replace";
        const choice = await vscode.window.showWarningMessage("Replace openapi.yaml with a spec generated from the service?", {
            modal: true,
            detail: "Security, descriptions, examples and endpoints the service doesn't define are removed from openapi.yaml.",
        }, replace);
        if (choice !== replace) {
            return;
        }
        writeOpenApiSpec(projectPath, (await detectInterface(projectPath)).spec);
        return "Updated openapi.yaml. Commit and push it so Try It shows the current API.";
    },
    openSpec: async (projectPath) => {
        await vscode.window.showTextDocument(vscode.Uri.file(path.join(projectPath, OPENAPI_FILE)));
    },
};

/** Calls `onChange` when a repository's remotes, branch, commit or upstream change; `github.publish` returns before its push ends. */
export function onDidChangeSourceFacts(onChange: () => void): vscode.Disposable {
    const subscriptions: vscode.Disposable[] = [];
    // The Git extension's exports throw until it has activated, which may be after this extension.
    vscode.extensions.getExtension("vscode.git")?.activate().then(
        (exports: any) => watchRepositories(exports?.getAPI?.(1), onChange, subscriptions),
        () => undefined,
    );
    return new vscode.Disposable(() => subscriptions.forEach((subscription) => subscription.dispose()));
}

function watchRepositories(git: any, onChange: () => void, subscriptions: vscode.Disposable[]): void {
    if (!git) {
        return;
    }
    const facts = ({ state }: any) => JSON.stringify([state.remotes, state.HEAD?.name, state.HEAD?.commit, state.HEAD?.upstream, state.HEAD?.ahead]);
    const watch = (repository: any): vscode.Disposable => {
        let last = facts(repository);
        return repository.state.onDidChange(() => {
            const next = facts(repository);
            if (next !== last) {
                last = next;
                onChange();
            }
        });
    };
    subscriptions.push(
        git.onDidOpenRepository((repository: any) => {
            subscriptions.push(watch(repository));
            onChange();
        }),
        ...git.repositories.map(watch),
    );
}

async function fixSource(projectPath: string, autoInstrumentation?: boolean): Promise<string | void> {
    const { step } = await sourceStatus(projectPath);
    return step && SOURCE_FIXES[step.id as SourceStepId](projectPath, autoInstrumentation);
}

export async function commitAndPush(projectPath: string, _autoInstrumentation?: boolean, message?: string): Promise<void> {
    const facts = await readFacts(projectPath);
    if (!facts.remoteName || !facts.branch) {
        throw new Error("Publish this project to GitHub first.");
    }
    const exposed = await Promise.all(LOCAL_ONLY_FILES.map((file) => isExposed(projectPath, file, !!facts.root)));
    const exposedFiles = LOCAL_ONLY_FILES.filter((_, index) => exposed[index]);
    if (facts.dirty > 0 || exposedFiles.length > 0) {
        await commitFolder(projectPath, exposedFiles, message);
    }
    // A branch that tracks a differently named one pushes there instead of creating a same-named branch.
    const pushed = await pushToRemote(projectPath, facts.remoteName, facts.upstreamBranch ?? facts.branch, !facts.upstreamBranch, HOOK_TIMEOUT_MS);
    // Publish to GitHub returns before its own push ends, so a push can lose that race to the same commit.
    if (pushed.status !== 0 && !(await remoteHasHead(projectPath, facts.remoteName, facts.upstreamBranch ?? facts.branch))) {
        throw new Error(`${gitError("push", pushed).message.replace(/\.?$/, ".")} Push from Source Control instead.`);
    }
}

async function remoteHasHead(cwd: string, remote: string, branch: string): Promise<boolean> {
    const [head, listed] = await Promise.all([git(cwd, ["rev-parse", "HEAD"]), git(cwd, ["ls-remote", remote, `refs/heads/${branch}`])]);
    return head.status === 0 && listed.status === 0 && listed.stdout.split(/\s/)[0] === head.stdout.trim();
}

// Pushes and commits run hooks, which can take longer than a plain git call.
const HOOK_TIMEOUT_MS = 5 * 60 * 1000;

// A pathspec commit would add an untracked file back from disk, so the whole index is committed once nothing outside the folder is staged.
async function commitFolder(projectPath: string, localFiles: string[], message?: string): Promise<void> {
    const staged = await git(projectPath, ["diff", "--cached", "--name-only", "--", ":/", ":!."]);
    if (staged.status !== 0) {
        throw gitError("read the staged changes", staged);
    }
    const outside = staged.stdout.trim();
    if (outside) {
        throw new Error(`Changes outside this folder are staged: ${outside.split("\n").join(", ")}. Commit or unstage them first.`);
    }
    const gitignorePath = path.join(projectPath, ".gitignore");
    const gitignore = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, "utf-8") : undefined;
    try {
        for (const file of localFiles) {
            await ensureGitIgnored(projectPath, file);
            await untrack(projectPath, file);
        }
        await gitOrThrow(projectPath, ["add", "-A", "--", "."], "stage the changes");
        const leaked = await git(projectPath, ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "--", ...LOCAL_ONLY_FILES]);
        if (leaked.status !== 0) {
            throw gitError("check the staged changes", leaked);
        }
        if (leaked.stdout.trim()) {
            throw new Error(`${leaked.stdout.trim().split("\n").join(", ")} would be committed. Remove it from Git first.`);
        }
        await gitOrThrow(projectPath, ["commit", "-m", message?.trim() || "Update agent"], "commit", HOOK_TIMEOUT_MS);
    } catch (error) {
        // Nothing is committed, so the folder goes back to how it was: the old .gitignore and nothing staged.
        if (gitignore === undefined) {
            fs.rmSync(gitignorePath, { force: true });
        } else {
            fs.writeFileSync(gitignorePath, gitignore);
        }
        await git(projectPath, ["reset", "-q", "--", "."]);
        throw error;
    }
}

async function gitOrThrow(cwd: string, args: string[], action: string, timeout?: number): Promise<void> {
    const result = await git(cwd, args, timeout);
    if (result.status !== 0) {
        throw gitError(action, result);
    }
}

const gitError = (action: string, { stderr, stdout }: { stderr: string; stdout: string }) => new Error(`Couldn't ${action}: ${(stderr || stdout).trim() || "timed out"}`);

const STANDARD_GITIGNORE = ["target/", "generated/", ...LOCAL_ONLY_FILES];

async function prepareProject(projectPath: string, autoInstrumentation = true, entryPoint?: string): Promise<string | void> {
    if (entryPoint) {
        updateManifest(projectPath, (manifest) => ({ ...manifest, entryPoint }));
    }
    const prep = await readPreparation(projectPath);
    const added: string[] = [];
    if (prep.openApiSpec) {
        writeOpenApiSpec(projectPath, (await detectInterface(projectPath)).spec);
        added.push(OPENAPI_FILE);
    }
    if (prep.ampImport && !autoInstrumentation) {
        updateManifest(projectPath, (manifest) => ({ ...manifest, autoInstrumentation: false }));
    } else if (prep.ampImport && ensureAmpInstrumentation(projectPath)) {
        added.push(AMP_IMPORT_FILE);
    }
    const inRepo = !!(await readFacts(projectPath)).root;
    const ignored = await Promise.all(STANDARD_GITIGNORE.map((entry) => isIgnored(projectPath, entry, inRepo)));
    const wanted = STANDARD_GITIGNORE.filter((_, index) => !ignored[index]);
    if (wanted.length > 0) {
        const gitignorePath = path.join(projectPath, ".gitignore");
        const current = fs.existsSync(gitignorePath) ? fs.readFileSync(gitignorePath, "utf-8") : "";
        fs.writeFileSync(gitignorePath, `${current.trimEnd()}${current ? "\n" : ""}${wanted.join("\n")}\n`);
        added.push(".gitignore");
    }
    for (const file of LOCAL_ONLY_FILES) {
        await untrack(projectPath, file);
    }
    return added.length > 0 ? `Added ${added.join(", ")} for Agent Manager. Commit them with the rest of your code.` : undefined;
}

// Every secret for a repository shares this prefix; the hash keeps same-named repos of different owners apart.
export function repoSecretPrefix(repository: string): string {
    const hash = createHash("sha1").update(repository.toLowerCase()).digest("hex").slice(0, 4);
    const base = toResourceName(repository.split("/")[1] ?? "").slice(0, 13).replace(/-+$/, "") || "repo";
    return `${base}-${hash}-`;
}

// Secrets are org-wide and other agents may build with an existing one, so a new token always gets a new secret.
export async function saveRepoToken(repository: string, token: string): Promise<string> {
    const name = `${repoSecretPrefix(repository)}${randomBytes(2).toString("hex")}`;
    // GitHub ignores the username for token auth, but Agent Manager's basic-auth secret requires one.
    await api.createGitSecret(name, repository.split("/")[0], token);
    return name;
}

export async function readPackageTitle(projectPath: string): Promise<string> {
    const pkg = (await getProjectTomlValues(projectPath))?.package;
    return pkg?.title ?? (pkg?.name || path.basename(projectPath));
}

export function hasAmpImport(projectPath: string): boolean {
    return /import\s+ballerinax\/amp\b/.test(readBalSources(projectPath));
}

export function toResourceName(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+/, "").slice(0, MAX_RESOURCE_NAME).replace(/-+$/, "");
}

function balFiles(projectPath: string): string[] {
    return fs.readdirSync(projectPath).filter((file) => file.endsWith(".bal") && file !== DEV_TRACE_FILE);
}

function readBalSources(projectPath: string): string {
    return balFiles(projectPath)
        .map((file) => fs.readFileSync(path.join(projectPath, file), "utf-8"))
        .join("\n");
}

export type HttpInterface =
    | { subType: "chat-api" }
    | { subType: "custom-api"; port: number; basePath: string; schemaPath: string };

export async function prepareHttpInterface(projectPath: string): Promise<HttpInterface> {
    if (isChatAgent(projectPath)) {
        return { subType: "chat-api" };
    }
    const detected = await detectInterface(projectPath);
    return { subType: "custom-api", port: detected.port, basePath: detected.basePath, schemaPath: `/${OPENAPI_FILE}` };
}

// Agent Manager's chat agents serve its own chat contract, which amp:ChatService implements, on port 8000 at the
// root. An amp service elsewhere is created as a custom API agent with the same contract, so it still works.
const CHAT_AGENT_PORT = 8000;
const CHAT_AGENT_BASE_PATH = "/";

export function isChatAgent(projectPath: string): boolean {
    try {
        return isAmpChatService(projectPath, requireHttpEntryPoint(projectPath));
    } catch {
        return false;
    }
}

function isAmpChatService(projectPath: string, service: ProjectStructureArtifactResponse): boolean {
    if (service.moduleName !== "amp") {
        return false;
    }
    const { port, basePath } = ampChatServiceAddress(projectPath, fs.readFileSync(service.path, "utf-8"));
    return port === CHAT_AGENT_PORT && basePath === CHAT_AGENT_BASE_PATH;
}

// ai:Listener and amp:Listener serve their chat services over HTTP too.
const HTTP_LISTENER_MODULES = ["http", "ai", "amp"];

export function requireHttpEntryPoint(projectPath: string): ProjectStructureArtifactResponse {
    const services = httpServices(projectPath);
    if (!services) {
        throw new Error("This integration hasn't finished loading. Try again in a moment.");
    }
    // Agent Manager serves one entry point: the one picked in Prepare, else the chat service, so the agent is a chat agent.
    const picked = readManifest(projectPath).entryPoint;
    const service = services.find((candidate) => candidate.name === picked)
        ?? services.find((candidate) => isAmpChatService(projectPath, candidate)) ?? services[0];
    if (!service) {
        throw new Error("Agent Manager can only host agents that receive HTTP requests. "
            + "Run this agent on your own infrastructure and register it as an externally-hosted agent under Management.");
    }
    return service;
}

function httpServices(projectPath: string): ProjectStructureArtifactResponse[] | undefined {
    const project = StateMachine.context().projectStructure?.projects.find((candidate) => isSamePath(candidate.projectPath, projectPath));
    return project && (project.directoryMap[DIRECTORY_MAP.SERVICE] ?? []).filter((candidate) => HTTP_LISTENER_MODULES.includes(candidate.moduleName ?? ""));
}

/** The services Agent Manager could send requests to, when there is a choice, and the one it uses. */
function entryPointChoice(projectPath: string): Pick<Preparation, "entryPoints" | "entryPoint"> {
    const names = (httpServices(projectPath) ?? []).map((service) => service.name);
    return names.length > 1 ? { entryPoints: names, entryPoint: requireHttpEntryPoint(projectPath).name } : {};
}

async function detectInterface(projectPath: string): Promise<DetectedInterface> {
    const service = requireHttpEntryPoint(projectPath);
    switch (service.moduleName) {
        case "ai":
            return { spec: chatSpec(await readPackageTitle(projectPath)), ...chatServiceAddress(projectPath, fs.readFileSync(service.path, "utf-8")) };
        case "amp":
            return { spec: ampChatSpec(await readPackageTitle(projectPath)), ...ampChatServiceAddress(projectPath, fs.readFileSync(service.path, "utf-8")) };
        default:
            return httpServiceInterface(service.path);
    }
}

interface DetectedInterface {
    spec: object;
    port: number;
    basePath: string;
}

async function httpServiceInterface(serviceFile: string): Promise<DetectedInterface> {
    const response = await StateMachine.langClient().convertToOpenAPI({
        documentFilePath: serviceFile,
        enableBalExtension: true,
    }) as OpenAPISpec;
    const spec = response.content?.[0]?.spec;
    if (response.error || !spec) {
        throw new Error(`Could not generate an OpenAPI spec for ${path.basename(serviceFile)}: ${response.error ?? "empty result"}`);
    }
    const server = spec.servers?.[0];
    delete spec.servers;
    return {
        spec,
        port: Number(server?.variables?.port?.default) || 9090,
        basePath: server?.url?.replace(/^(?:[a-z]+:\/\/)?[^/]*/i, "") || "/",
    };
}

// ai:Listener serves a fixed chat contract that the OpenAPI generator does not see.
function chatServiceAddress(projectPath: string, source: string): { port: number; basePath: string } {
    const explicitPort = /ai:Listener\s+\w+\s*=\s*new\s*\(\s*(?:listenOn\s*=\s*)?(\d+)/.exec(source)?.[1];
    return {
        port: explicitPort ? Number(explicitPort) : defaultListenerPort(projectPath),
        basePath: /service\s+(\/[^\s{]*)\s+on\s/.exec(source)?.[1]?.replace(/\\/g, "") ?? "/",
    };
}

function defaultListenerPort(projectPath: string): number {
    const configPath = path.join(projectPath, "Config.toml");
    const config: any = fs.existsSync(configPath) ? parse(fs.readFileSync(configPath, "utf-8")) : {};
    return Number(config.ballerina?.http?.defaultListenerPort) || 9090;
}

// amp:Listener defaults to 8000, the port Agent Manager calls. Its listener may be declared in any file of the
// module, or inline in the service declaration.
const AMP_DEFAULT_PORT = 8000;

function ampChatServiceAddress(projectPath: string, serviceSource: string): { port: number; basePath: string } {
    const alias = ampPrefix(serviceSource);
    return {
        port: balFiles(projectPath).map((file) => ampListenerPort(fs.readFileSync(path.join(projectPath, file), "utf-8")))
            .find((port) => port !== undefined) ?? AMP_DEFAULT_PORT,
        basePath: new RegExp(`service\\s+${alias}:ChatService\\s+(\\/[^\\s{]*)\\s+on\\s`).exec(serviceSource)?.[1]?.replace(/\\/g, "") ?? "/",
    };
}

function ampPrefix(source: string): string | undefined {
    const imported = /import\s+ballerinax\/amp(?:\s+as\s+(\w+))?\s*;/.exec(source);
    return imported ? imported[1] ?? "amp" : undefined;
}

// The port of the first amp:Listener a file declares, typed or untyped, or the default when it is created without one.
// The designer writes `new (...)`; `check new` is matched too for hand-written or AI-written listeners, since
// `amp:Listener.init` returns `error?` and missing it would register the agent on the default port.
function ampListenerPort(source: string): number | undefined {
    const alias = ampPrefix(source);
    if (!alias || alias === "_") {
        return undefined;
    }
    const args = new RegExp(`(?:${alias}:Listener\\s+\\w+\\s*=\\s*(?:check\\s+)?new\\s*|new\\s+${alias}:Listener\\s*)\\(([^)]*)\\)`).exec(source)?.[1];
    if (args === undefined) {
        return undefined;
    }
    const port = /^\s*(?:listenOn\s*=\s*)?(\d+)\s*$/.exec(args)?.[1];
    return port ? Number(port) : AMP_DEFAULT_PORT;
}

// amp:ChatService serves the chat contract the Agent Manager console's Try It page calls.
function ampChatSpec(title: string): object {
    return {
        openapi: "3.0.1",
        info: { title, version: "1.0.0" },
        paths: {
            "/chat": {
                post: {
                    operationId: "chat",
                    requestBody: {
                        required: true,
                        content: { "application/json": { schema: { $ref: "#/components/schemas/ChatRequest" } } },
                    },
                    responses: {
                        "201": {
                            description: "Agent reply",
                            content: { "application/json": { schema: { $ref: "#/components/schemas/ChatResponse" } } },
                        },
                    },
                },
            },
        },
        components: {
            schemas: {
                ChatRequest: {
                    type: "object",
                    required: ["session_id", "message"],
                    properties: {
                        session_id: { type: "string" },
                        message: { type: "string" },
                        context: { type: "object", additionalProperties: true },
                    },
                },
                ChatResponse: { type: "object", required: ["response"], properties: { response: { type: "string" } } },
            },
        },
    };
}

function chatSpec(title: string): object {
    return {
        openapi: "3.0.1",
        info: { title, version: "1.0.0" },
        paths: {
            "/chat": {
                post: {
                    operationId: "chat",
                    requestBody: {
                        required: true,
                        content: { "application/json": { schema: { $ref: "#/components/schemas/ChatRequest" } } },
                    },
                    responses: {
                        "200": {
                            description: "Agent reply",
                            content: { "application/json": { schema: { $ref: "#/components/schemas/ChatResponse" } } },
                        },
                    },
                },
            },
        },
        components: {
            schemas: {
                ChatRequest: {
                    type: "object",
                    required: ["sessionId", "message"],
                    properties: { sessionId: { type: "string" }, message: { type: "string" } },
                },
                ChatResponse: { type: "object", properties: { message: { type: "string" } } },
            },
        },
    };
}

const DEFAULT_PROVIDER_WARNED = "agentManager.defaultProviderWarned";

function usesDefaultModelProvider(projectPath: string): boolean {
    return /getDefaultModelProvider\s*\(/.test(readBalSources(projectPath));
}

export async function warnIfDefaultModelProvider(projectPath: string): Promise<void> {
    const warned: string[] = extension.context.workspaceState.get(DEFAULT_PROVIDER_WARNED, []);
    if (warned.includes(projectPath) || !usesDefaultModelProvider(projectPath)) {
        return;
    }
    required(await vscode.window.showWarningMessage(
        "This agent uses the default Choreo model provider.",
        {
            modal: true,
            detail: "It signs in with a short-lived token from your Choreo account, and that token expires, so the hosted agent "
                + "stops answering. Its configuration also can't be set as an environment variable in Agent Manager. "
                + "For a hosted agent, use a model provider with its own API key.",
        },
        "Deploy Anyway"
    ));
    await extension.context.workspaceState.update(DEFAULT_PROVIDER_WARNED, [...warned, projectPath]);
}
