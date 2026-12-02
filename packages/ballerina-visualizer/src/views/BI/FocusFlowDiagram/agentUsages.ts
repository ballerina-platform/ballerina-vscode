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

import {
    AgentToolTarget,
    AgentTriggerDeletionScope,
    AgentUsage,
    AgentUsageTrigger,
    AgentUsageTriggerListener,
    AgentUsageTryIt,
    CDAgentCall,
    CDFunction,
    CDLocation,
    CDModel,
    CDResourceFunction,
    CDService,
    CDWorkflow,
    ComponentInfo,
    FlowNode,
    IconDescriptor,
    NodePosition,
} from "@wso2/ballerina-core";
// Imported from its own module: the barrel pulls in an LS transport jest cannot load.
import { agentUsageKey } from "@wso2/ballerina-core/lib/interfaces/bi";
import { isVoiceAgentService, SCHEDULE_MODULE, scheduledRunFunctions } from "@wso2/ballerina-core/lib/icons/brand-icon-registry";
import { BallerinaRpcClient } from "@wso2/ballerina-rpc-client";

function iconUrl(icon?: string | IconDescriptor): string | undefined {
    return typeof icon === "string" ? icon : icon?.url;
}

export function toPosition(location: CDLocation): NodePosition {
    return {
        startLine: location.startLine.line,
        startColumn: location.startLine.offset,
        endLine: location.endLine.line,
        endColumn: location.endLine.offset,
    };
}

export function samePath(a: string, b: string): boolean {
    return a === b || a.replace(/\\/g, "/") === b.replace(/\\/g, "/");
}

export function findAgentUuid(model: CDModel, agent: AgentRef): string | undefined {
    const connections = model.connections ?? [];
    const byLocation = connections.find(
        (connection) =>
            samePath(connection.location?.filePath ?? "", agent.filePath) &&
            connection.location?.startLine?.line === agent.startLine
    );
    if (byLocation) {
        return byLocation.uuid;
    }
    return agent.symbol ? connections.find((connection) => connection.symbol === agent.symbol)?.uuid : undefined;
}

function unescapePath(path: string): string {
    return path.replace(/\\(.)/g, "$1");
}

function serviceLabel(service: CDService): string {
    return unescapePath(service.displayName || service.absolutePath || service.type);
}

const SERVICE_TYPE_LABELS: Record<string, string> = {
    ai: "AI Chat Service",
    graphql: "GraphQL Service",
    http: "HTTP Service",
    grpc: "gRPC Service",
    tcp: "TCP Service",
    mcp: "MCP Service",
    mcpv2: "MCP Service",
    a2a: "A2A Service",
};

function serviceTypeLabel(type?: string): string | undefined {
    if (!type) {
        return undefined;
    }
    const modulePart = type.includes(":") ? type.split(":")[0] : type;
    return SERVICE_TYPE_LABELS[modulePart] ?? `${modulePart.charAt(0).toUpperCase()}${modulePart.slice(1)} Service`;
}

function serviceSubLabel(service: CDService): string {
    const label = serviceLabel(service);
    const typeLabel = modulePrefix(service.type) === "ai" ? undefined : serviceTypeLabel(service.type);
    return typeLabel && label.startsWith("/") ? `${typeLabel} · ${label}` : label;
}

function resourcePath(path: string): string {
    return unescapePath(path === "." ? "/" : path.startsWith("/") ? path : `/${path}`);
}

export function resourceLabel(accessor: string, path: string): string {
    return `${accessor.toUpperCase()} ${resourcePath(path)}`;
}

export function serviceName(service: CDService): string {
    return unescapePath(service.absolutePath || service.displayName || service.type);
}

const A2A_MODULE = "a2a";

export function modulePrefix(type?: string): string {
    return type?.includes(":") ? type.split(":")[0] : type ?? "";
}

export function triggerFor(model: CDModel, service: CDService): AgentUsageTrigger {
    const listeners = (model.listeners ?? [])
        .filter((listener) => listener.attachedServices?.includes(service.uuid))
        .filter((listener) => (listener.attachedServices ?? []).length === 1)
        .map((listener) => ({
            symbol: listener.symbol,
            documentUri: listener.location.filePath,
            position: toPosition(listener.location),
        }));
    return {
        serviceName: serviceName(service),
        documentUri: service.location.filePath,
        position: toPosition(service.location),
        listeners,
    };
}

function agentHelpers(service: CDService, uuid: string): AgentUsageTriggerListener[] {
    return (service.functions ?? [])
        .filter((fn) => fn.connections?.includes(uuid))
        .map((fn) => ({ symbol: fn.name, documentUri: fn.location.filePath, position: toPosition(fn.location) }));
}

function entryPointTrigger(
    service: CDService,
    trigger: AgentUsageTrigger,
    uuid: string,
    scope: AgentTriggerDeletionScope,
    label: string,
    location: CDLocation
): AgentUsageTrigger {
    const entryPoints = [...(service.resourceFunctions ?? []), ...(service.remoteFunctions ?? []), ...scheduledRunFunctions(service)];
    const wired = entryPoints.filter((fn) => (fn.connections?.length ?? 0) > 0 || (fn.workflows?.length ?? 0) > 0);
    return {
        ...trigger,
        entryPoint: { label, documentUri: location.filePath, position: toPosition(location) },
        orphansService: scope === "ENTRY_POINT_BODY"
            ? wired.length === 1 && Boolean(wired[0].connections?.includes(uuid) || wired[0].workflows?.includes(uuid))
            : entryPoints.length === 1 && (service.functions?.length ?? 0) === 0,
        scope,
        helpers: scope === "ENTRY_POINT_BODY" ? agentHelpers(service, uuid) : undefined,
    };
}

const TRY_IT_PROTOCOLS = new Set(["http", "ai", "graphql", "mcp", "mcpv2"]);

function tryItFor(model: CDModel, service: CDService): AgentUsageTryIt | undefined {
    if (!TRY_IT_PROTOCOLS.has(modulePrefix(service.type))) {
        return undefined;
    }
    const listener = (service.attachedListeners ?? [])
        .map((uuid) => (model.listeners ?? []).find((listener) => listener.uuid === uuid)?.symbol)
        .filter(Boolean)
        .join(",");
    return { basePath: service.absolutePath?.trim() || "/", listener };
}

type AgentCaller = { connections?: string[]; agentCalls?: CDAgentCall[] };

export function runsAgent(fn: AgentCaller, uuid: string, delegated: Set<string>): boolean {
    const called = (fn.agentCalls ?? []).some((call) => call.connection === uuid);
    return called || (Boolean(fn.connections?.includes(uuid)) && !delegated.has(uuid));
}

export function delegatedAgentUuids(model: CDModel): Set<string> {
    return new Set((model.connections ?? []).flatMap((connection) => (connection.kind === "Agent" ? connection.delegatesTo ?? [] : [])));
}

function mentionedByHandler(service: CDService, uuid: string): boolean {
    return [...(service.resourceFunctions ?? []), ...(service.remoteFunctions ?? []), ...scheduledRunFunctions(service)]
        .some((fn) => fn.connections?.includes(uuid));
}

function parentAgentUsages(model: CDModel, uuid: string): AgentUsage[] {
    return (model.connections ?? [])
        .filter((connection) => connection.kind === "Agent" && connection.delegatesTo?.includes(uuid))
        .map((parent) => ({
            label: parent.symbol,
            serviceLabel: "used as a tool by",
            type: "agent",
            typeLabel: "Agent",
            documentUri: parent.location.filePath,
            position: toPosition(parent.location),
            parentAgent: true,
            agentRole: parent.role,
            toolNames: Object.keys(parent.agentTools ?? {}).filter((tool) => parent.agentTools[tool].includes(uuid)),
        }));
}

function agentCallSite(service: CDService, uuid: string, entryPoints: number): CDLocation | undefined {
    if (entryPoints !== 1) {
        return undefined;
    }
    const helpers = (service.functions ?? []).filter((fn) => fn.connections?.includes(uuid));
    return helpers.length === 1 ? helpers[0].location : undefined;
}

const VOICE_CHAT_LABEL = "Voice Chat";
const VOICE_SERVICE_LABEL = "Voice Chat Service";

interface ServiceRows {
    subLabel: string;
    name: string;
    isAgentChat: boolean;
    isVoiceChat: boolean;
    isHttp: boolean;
    scheduleLabel?: string;
    tryIt?: AgentUsageTryIt;
    scopedTrigger: (rowLabel: string, location: CDLocation) => AgentUsageTrigger | undefined;
    serviceTrigger?: AgentUsageTrigger;
}

function scheduleListenerName(model: CDModel, service: CDService): string | undefined {
    return (model.listeners ?? []).find((listener) => listener.attachedServices?.includes(service.uuid))?.symbol;
}

function serviceRows(model: CDModel, service: CDService, uuid: string, scope?: AgentTriggerDeletionScope): ServiceRows {
    const trigger = scope ? triggerFor(model, service) : undefined;
    const memberScoped = scope === "ENTRY_POINT" || scope === "ENTRY_POINT_BODY";
    const isVoiceChat = isVoiceAgentService(service.type, iconUrl(service.icon));
    const isSchedule = modulePrefix(service.type) === SCHEDULE_MODULE;
    return {
        subLabel: isSchedule ? "Schedule" : isVoiceChat && !service.absolutePath ? VOICE_SERVICE_LABEL : serviceSubLabel(service),
        scheduleLabel: isSchedule ? scheduleListenerName(model, service) : undefined,
        name: serviceName(service),
        isAgentChat: modulePrefix(service.type) === "ai",
        isVoiceChat,
        isHttp: modulePrefix(service.type) === "http",
        tryIt: tryItFor(model, service),
        scopedTrigger: (rowLabel, location) =>
            memberScoped ? entryPointTrigger(service, trigger, uuid, scope, rowLabel, location) : trigger,
        serviceTrigger: memberScoped ? undefined : trigger,
    };
}

function resourceUsage(service: CDService, resource: CDResourceFunction, rows: ServiceRows): AgentUsage {
    const rowLabel = rows.isAgentChat ? "Agent Chat" : resourceLabel(resource.accessor, resource.path);
    return {
        label: rowLabel,
        serviceLabel: rows.subLabel,
        serviceName: rows.name,
        functionName: resourcePath(resource.path),
        type: service.type,
        typeLabel: serviceTypeLabel(service.type),
        icon: service.icon,
        documentUri: resource.location.filePath,
        position: toPosition(resource.location),
        trigger: rows.scopedTrigger(rowLabel, resource.location),
        tryIt: rows.tryIt && rows.isHttp
            ? { ...rows.tryIt, resource: { method: resource.accessor, path: resource.path } }
            : rows.tryIt,
    };
}

function remoteUsage(service: CDService, fn: CDFunction, rows: ServiceRows): AgentUsage {
    const rowLabel = rows.isVoiceChat ? VOICE_CHAT_LABEL : rows.scheduleLabel ?? fn.name;
    return {
        label: rowLabel,
        serviceLabel: rows.subLabel,
        serviceName: rows.name,
        functionName: fn.name,
        type: service.type,
        typeLabel: rows.isVoiceChat ? VOICE_SERVICE_LABEL : serviceTypeLabel(service.type),
        icon: service.icon,
        documentUri: fn.location.filePath,
        position: toPosition(fn.location),
        trigger: rows.scopedTrigger(rowLabel, fn.location),
        tryIt: rows.tryIt,
        editLabel: rows.scheduleLabel ? "Edit Schedule" : undefined,
    };
}

function a2aUsage(service: CDService, rows: ServiceRows, serviceTrigger?: AgentUsageTrigger): AgentUsage {
    return {
        label: "A2A Service",
        serviceLabel: "Agent-to-Agent",
        serviceName: rows.name,
        type: service.type,
        typeLabel: serviceTypeLabel(service.type),
        icon: service.icon,
        documentUri: service.location.filePath,
        position: toPosition(service.location),
        trigger: serviceTrigger,
    };
}

function usagesForService(
    model: CDModel,
    service: CDService,
    uuid: string,
    delegated: Set<string>,
    scope?: AgentTriggerDeletionScope
): AgentUsage[] {
    const label = serviceLabel(service);
    const rows = serviceRows(model, service, uuid, scope);
    const { name, tryIt, serviceTrigger } = rows;
    if (modulePrefix(service.type) === A2A_MODULE) {
        return [a2aUsage(service, rows, serviceTrigger)];
    }
    const usages: AgentUsage[] = [];

    for (const resource of service.resourceFunctions ?? []) {
        if (runsAgent(resource, uuid, delegated)) {
            usages.push(resourceUsage(service, resource, rows));
        }
    }

    for (const fn of [...(service.remoteFunctions ?? []), ...scheduledRunFunctions(service)]) {
        if (runsAgent(fn, uuid, delegated)) {
            usages.push(remoteUsage(service, fn, rows));
        }
    }

    const callSite = agentCallSite(service, uuid, usages.length);
    if (callSite) {
        usages[0].documentUri = callSite.filePath;
        usages[0].position = toPosition(callSite);
    }

    if (usages.length === 0 && !mentionedByHandler(service, uuid)) {
        usages.push({
            label,
            serviceName: name,
            type: service.type,
            typeLabel: serviceTypeLabel(service.type),
            icon: service.icon,
            documentUri: service.location.filePath,
            position: toPosition(service.location),
            trigger: serviceTrigger,
            tryIt,
        });
    }

    return usages;
}

export function findListenerPosition(model: CDModel, symbol: string, filePath: string): NodePosition | undefined {
    const listener = (model?.listeners ?? []).find(
        (candidate) => candidate.symbol === symbol && samePath(candidate.location?.filePath ?? "", filePath)
    );
    return listener ? toPosition(listener.location) : undefined;
}

export type AgentRef = {
    filePath: string;
    startLine: number;
    symbol?: string;
};

const GENERATED_CHAT_SERVICE_FILE = "_agent_chat.bal";

export function isGeneratedChatService(filePath?: string): boolean {
    return Boolean(filePath?.endsWith(GENERATED_CHAT_SERVICE_FILE));
}

function groupByChannel(services: CDService[]): CDService[] {
    return [...services].sort((a, b) =>
        modulePrefix(a.type).localeCompare(modulePrefix(b.type)) ||
        (a.location?.filePath ?? "").localeCompare(b.location?.filePath ?? "") ||
        (a.location?.startLine?.line ?? 0) - (b.location?.startLine?.line ?? 0));
}

export function findAgentUsages(
    model: CDModel,
    agent: AgentRef,
    triggerScopes?: AgentTriggerScopes
): AgentUsage[] {
    const uuid = model && findAgentUuid(model, agent);
    if (!uuid) {
        return [];
    }

    const services = (model.services ?? [])
        .filter((service) => service.connections?.includes(uuid))
        .filter((service) => !isGeneratedChatService(service.location?.filePath));

    const delegated = delegatedAgentUuids(model);
    const usages = groupByChannel(services).flatMap((service) =>
        usagesForService(model, service, uuid, delegated, triggerScopes?.get(modulePrefix(service.type))));

    const automation = model.automation;
    if (automation && runsAgent(automation, uuid, delegated)) {
        usages.push({
            label: automation.displayName || automation.name,
            type: "automation",
            typeLabel: "Automation",
            documentUri: automation.location.filePath,
            position: toPosition(automation.location),
        });
    }
    usages.push(...parentAgentUsages(model, uuid));

    return usages;
}


type DurableCaller = { workflows?: string[]; workflowSendData?: Record<string, string[]> };

export function findAgentWorkflow(model: CDModel, agent: AgentRef): CDWorkflow | undefined {
    const workflows = model.workflows ?? [];
    const byLocation = workflows.find(
        (workflow) =>
            samePath(workflow.location?.filePath ?? "", agent.filePath) && workflow.location?.startLine?.line === agent.startLine
    );
    return byLocation ?? (agent.symbol ? workflows.find((workflow) => workflow.symbol === agent.symbol) : undefined);
}

function durableRows(fn: DurableCaller, uuid: string, row: AgentUsage): AgentUsage[] {
    const runs = fn.workflows?.includes(uuid) ? [row] : [];
    const sends = (fn.workflowSendData?.[uuid] ?? []).map((channel): AgentUsage => ({ ...row, channel, tryIt: undefined }));
    return [...runs, ...sends];
}

function durableUsagesForService(model: CDModel, service: CDService, uuid: string, scope?: AgentTriggerDeletionScope): AgentUsage[] {
    const rows = serviceRows(model, service, uuid, scope);
    return [
        ...(service.resourceFunctions ?? []).flatMap((resource) => durableRows(resource, uuid, resourceUsage(service, resource, rows))),
        ...(service.remoteFunctions ?? []).flatMap((fn) => durableRows(fn, uuid, remoteUsage(service, fn, rows))),
    ];
}

function peerUsages(model: CDModel, uuid: string): AgentUsage[] {
    return (model.workflows ?? [])
        .filter((workflow) => workflow.kind === "DURABLE_AGENT" && (workflow.peers ?? []).some((peer) => peer.agentUuid === uuid))
        .map((parent) => ({
            label: parent.symbol,
            serviceLabel: "used as a peer by",
            type: "agent",
            typeLabel: "Durable Agent",
            documentUri: parent.location.filePath,
            position: toPosition(parent.location),
            parentAgent: true,
        }));
}

export function findDurableAgentUsages(model: CDModel, agent: AgentRef, triggerScopes?: AgentTriggerScopes): AgentUsage[] {
    const uuid = model && findAgentWorkflow(model, agent)?.uuid;
    if (!uuid) {
        return [];
    }
    const touches = (fn: DurableCaller) => Boolean(fn.workflows?.includes(uuid) || fn.workflowSendData?.[uuid]?.length);
    const services = (model.services ?? [])
        .filter((service) => !isGeneratedChatService(service.location?.filePath))
        .filter((service) => [...(service.resourceFunctions ?? []), ...(service.remoteFunctions ?? [])].some(touches));
    const usages = groupByChannel(services).flatMap((service) =>
        durableUsagesForService(model, service, uuid, triggerScopes?.get(modulePrefix(service.type))));

    const automation = model.automation;
    if (automation?.workflows?.includes(uuid)) {
        usages.push({
            label: automation.displayName || automation.name,
            type: "automation",
            typeLabel: "Automation",
            documentUri: automation.location.filePath,
            position: toPosition(automation.location),
        });
    }
    return [...usages, ...peerUsages(model, uuid)];
}

export function findAgentToolTargets(model: CDModel, agent: AgentRef): Record<string, AgentToolTarget> {
    const uuid = model && findAgentUuid(model, agent);
    const connections = model?.connections ?? [];
    const own = connections.find((connection) => connection.uuid === uuid);
    const targets: Record<string, AgentToolTarget> = {};
    for (const [tool, targetUuids] of Object.entries(own?.agentTools ?? {})) {
        // A tool can reach several agents; the flow diagram links it to one: the first the design model lists.
        const target = targetUuids
            .map((targetUuid) => connections.find((connection) => connection.uuid === targetUuid))
            .find((connection) => connection !== undefined);
        if (target) {
            targets[tool] = { name: target.symbol, documentUri: target.location.filePath, position: toPosition(target.location) };
        }
    }
    return targets;
}

const usageCache = new Map<string, AgentUsage[]>();
const toolTargetCache = new Map<string, Record<string, AgentToolTarget>>();

export function getCachedToolTargets(key: string): Record<string, AgentToolTarget> | undefined {
    return toolTargetCache.get(key);
}

export function setCachedToolTargets(key: string, targets: Record<string, AgentToolTarget>): void {
    toolTargetCache.set(key, targets);
}

export function usageCacheKey(projectPath: string, filePath: string, agentName: string): string {
    return `${projectPath}::${filePath}::${agentName}`;
}

export function getCachedUsages(key: string): AgentUsage[] | undefined {
    return usageCache.get(key);
}

// Nothing enters on the first draw: the diagram waits for the usages, so they are there from the start.
export function enteringUsageKeys(previous: AgentUsage[] | undefined, usages: AgentUsage[]): string[] {
    if (!previous) {
        return [];
    }
    const shown = new Set(previous.map(agentUsageKey));
    return usages.map(agentUsageKey).filter((key) => !shown.has(key));
}

export function setCachedUsages(key: string, usages: AgentUsage[]): void {
    usageCache.set(key, usages);
}

export type AgentTriggerScopes = Map<string, AgentTriggerDeletionScope>;

let triggerScopes: AgentTriggerScopes | undefined;

export async function getAgentTriggerScopes(rpcClient: BallerinaRpcClient): Promise<AgentTriggerScopes> {
    if (!triggerScopes) {
        const models = await rpcClient.getServiceDesignerRpcClient().getTriggerModels({ query: "" });
        triggerScopes = new Map(
            (models?.local ?? [])
                .filter((trigger) => trigger.agentTriggerKind && trigger.listenerProtocol && trigger.deletionScope)
                .map((trigger) => [trigger.listenerProtocol, trigger.deletionScope])
        );
    }
    return triggerScopes;
}

export function agentCallerProtocols(model: CDModel, agent: AgentRef): string[] {
    const uuid = model && findAgentUuid(model, agent);
    if (!uuid) {
        return [];
    }
    return (model.services ?? [])
        .filter((service) => service.connections?.includes(uuid))
        .map((service) => modulePrefix(service.type))
        .filter(Boolean);
}

const centralScopes = new Map<string, AgentTriggerDeletionScope | undefined>();

export async function resolveTriggerScopes(
    rpcClient: BallerinaRpcClient,
    known: AgentTriggerScopes,
    present: string[]
): Promise<AgentTriggerScopes> {
    const unresolved = [...new Set(present)].filter((protocol) => !known.has(protocol) && !centralScopes.has(protocol));

    await Promise.all(unresolved.map(async (protocol) => {
        try {
            const models = await rpcClient
                .getServiceDesignerRpcClient()
                .searchTriggers({ query: protocol, includeLocalRepository: true });
            const results = [...(models?.local ?? []), ...(models?.localRepositoryResults ?? [])];
            const match = results.find((trigger) => trigger.listenerProtocol === protocol && trigger.agentTriggerKind && trigger.deletionScope);
            centralScopes.set(protocol, match?.deletionScope);
        } catch (error) {
            console.error(`>>> agent focus: could not resolve the trigger protocol '${protocol}'`, error);
            centralScopes.set(protocol, undefined);
        }
    }));

    const resolved = new Map(known);
    for (const protocol of present) {
        const scope = centralScopes.get(protocol);
        if (scope) {
            resolved.set(protocol, scope);
        }
    }
    return resolved;
}

export function startLineOf(node: FlowNode): number {
    return node.codedata?.lineRange?.startLine?.line ?? 0;
}

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function namesHelper(node: FlowNode, helper: string): boolean {
    const expression = node.properties?.expression?.value;
    if (typeof expression !== "string") {
        return false;
    }
    return new RegExp(`(^|[^\\w.])(self\\.)?${escapeRegExp(helper)}\\s*\\(`).test(expression);
}

export function findServiceHelperPosition(
    model: CDModel,
    service: string,
    helper: string,
    filePath: string
): NodePosition | undefined {
    const owner = (model?.services ?? []).find((candidate) => serviceName(candidate) === service);
    const fn = (owner?.functions ?? []).find(
        (candidate) => candidate.name === helper && samePath(candidate.location?.filePath ?? "", filePath));
    return fn ? toPosition(fn.location) : undefined;
}

function componentAt(name: string, documentUri: string, position: NodePosition): ComponentInfo {
    return {
        name, filePath: documentUri,
        startLine: position.startLine, startColumn: position.startColumn,
        endLine: position.endLine, endColumn: position.endColumn,
    };
}

export function deleteComponentAt(
    rpcClient: BallerinaRpcClient,
    name: string,
    documentUri: string,
    position: NodePosition
): Promise<unknown> {
    return rpcClient.getBIDiagramRpcClient().deleteByComponentInfo({
        filePath: documentUri,
        component: componentAt(name, documentUri, position),
    });
}

// The service and the listeners in its file go in one edit; listeners elsewhere are deleted after it.
export async function deleteServiceWithListeners(
    rpcClient: BallerinaRpcClient,
    trigger: AgentUsageTrigger,
    designModel?: CDModel
): Promise<void> {
    const model = designModel ?? await currentDesignModel(rpcClient);
    const together = trigger.listeners
        .filter((listener) => samePath(listener.documentUri, trigger.documentUri))
        .map((listener) => ({ listener, position: findListenerPosition(model, listener.symbol, listener.documentUri) }))
        .filter((entry) => entry.position);
    const components = [
        componentAt(trigger.serviceName, trigger.documentUri, trigger.position),
        ...together.map(({ listener, position }) => componentAt(listener.symbol, listener.documentUri, position)),
    ];
    await rpcClient.getBIDiagramRpcClient().deleteByComponentInfo({
        filePath: trigger.documentUri,
        component: components[0],
        components,
    });
    await deleteEachResolved(rpcClient,
        trigger.listeners.filter((listener) => !together.some((entry) => entry.listener === listener)),
        (latest, listener) => findListenerPosition(latest, listener.symbol, listener.documentUri));
}

export async function deleteEachResolved(
    rpcClient: BallerinaRpcClient,
    targets: AgentUsageTriggerListener[],
    locate: (model: CDModel, target: AgentUsageTriggerListener) => NodePosition | undefined
): Promise<void> {
    for (const target of targets) {
        const location = await rpcClient.getVisualizerLocation();
        const model = await rpcClient.getBIDiagramRpcClient()
            .getDesignModel({ projectPath: location?.projectPath });
        const position = locate(model?.designModel, target);
        if (position) {
            await deleteComponentAt(rpcClient, target.symbol, target.documentUri, position);
        }
    }
}

async function otherEntryPoints(
    rpcClient: BallerinaRpcClient,
    trigger: AgentUsageTrigger
): Promise<(CDResourceFunction | CDFunction)[]> {
    const location = await rpcClient.getVisualizerLocation();
    const model = (await rpcClient.getBIDiagramRpcClient()
        .getDesignModel({ projectPath: location?.projectPath }))?.designModel;
    const service = (model?.services ?? []).find((candidate) => serviceName(candidate) === trigger.serviceName);
    return [...(service?.resourceFunctions ?? []), ...(service?.remoteFunctions ?? [])].filter(
        (fn) =>
            !samePath(fn.location.filePath, trigger.entryPoint.documentUri) ||
            fn.location.startLine.line !== trigger.entryPoint.position.startLine
    );
}

async function isHelperCalledElsewhere(
    rpcClient: BallerinaRpcClient,
    siblings: (CDResourceFunction | CDFunction)[],
    helperSymbol: string
): Promise<boolean> {
    for (const sibling of siblings) {
        const response = await rpcClient.getBIDiagramRpcClient().getFlowModel({
            filePath: sibling.location.filePath,
            startLine: sibling.location.startLine,
            endLine: sibling.location.endLine,
        });
        if ((response?.flowModel?.nodes ?? []).some((node) => namesHelper(node, helperSymbol))) {
            return true;
        }
    }
    return false;
}

export async function clearAgentCallFromHandler(
    rpcClient: BallerinaRpcClient,
    trigger: AgentUsageTrigger
): Promise<void> {
    const entryPoint = trigger.entryPoint;
    const helpers = trigger.helpers ?? [];
    const response = await rpcClient.getBIDiagramRpcClient().getFlowModel({
        filePath: entryPoint.documentUri,
        startLine: { line: entryPoint.position.startLine, offset: entryPoint.position.startColumn },
        endLine: { line: entryPoint.position.endLine, offset: entryPoint.position.endColumn },
    });
    const calls = (response?.flowModel?.nodes ?? [])
        .filter((node) => helpers.some((helper) => namesHelper(node, helper.symbol)));
    if (calls.length === 0) {
        throw new Error(`no agent call found in ${entryPoint.label}`);
    }

    const referencedHelpers = helpers.filter((helper) => calls.some((node) => namesHelper(node, helper.symbol)));
    const siblings = trigger.orphansService ? [] : await otherEntryPoints(rpcClient, trigger);
    const deletableHelpers: AgentUsageTriggerListener[] = [];
    for (const helper of referencedHelpers) {
        if (!(await isHelperCalledElsewhere(rpcClient, siblings, helper.symbol))) {
            deletableHelpers.push(helper);
        }
    }

    const locate = (model: CDModel, helper: AgentUsageTriggerListener) =>
        findServiceHelperPosition(model, trigger.serviceName, helper.symbol, helper.documentUri);
    const model = deletableHelpers.length > 0 ? await currentDesignModel(rpcClient) : undefined;
    const together = deletableHelpers
        .filter((helper) => samePath(helper.documentUri, entryPoint.documentUri))
        .map((helper) => ({ helper, position: locate(model, helper) }))
        .filter((entry) => entry.position);
    const components = [
        ...calls.map((node) => componentAt(node.metadata?.label ?? "", entryPoint.documentUri, toNodePosition(node))),
        ...together.map(({ helper, position }) => componentAt(helper.symbol, helper.documentUri, position)),
    ];
    await rpcClient.getBIDiagramRpcClient().deleteByComponentInfo({
        filePath: entryPoint.documentUri,
        component: components[0],
        components,
        description: `Agent Call Deletion - ${entryPoint.label}`,
    });
    await deleteEachResolved(
        rpcClient, deletableHelpers.filter((helper) => !together.some((entry) => entry.helper === helper)), locate);
}

function toNodePosition(node: FlowNode): NodePosition {
    const range = node.codedata.lineRange;
    return {
        startLine: range.startLine.line, startColumn: range.startLine.offset,
        endLine: range.endLine.line, endColumn: range.endLine.offset,
    };
}

const entryPointsOf = (service: CDService) => [...(service.resourceFunctions ?? []), ...(service.remoteFunctions ?? [])];

const entryPointLabel = (service: CDService, fn: CDResourceFunction | CDFunction) =>
    "accessor" in fn ? (modulePrefix(service.type) === "ai" ? "Agent Chat" : resourceLabel(fn.accessor, fn.path)) : fn.name;

// Earlier deletions move code, so a service and its entry point are found again by name, not by line.
function findEntryPoint(model: CDModel | undefined, name: string, documentUri: string, label?: string) {
    const service = (model?.services ?? [])
        .find((candidate) => serviceName(candidate) === name && samePath(candidate.location.filePath, documentUri));
    const entryPoint = service && label !== undefined
        ? entryPointsOf(service).find((fn) => entryPointLabel(service, fn) === label)
        : undefined;
    return { service, entryPoint };
}

async function currentDesignModel(rpcClient: BallerinaRpcClient): Promise<CDModel | undefined> {
    const location = await rpcClient.getVisualizerLocation();
    return (await rpcClient.getBIDiagramRpcClient().getDesignModel({ projectPath: location?.projectPath }))
        ?.designModel;
}

// What a confirmed trigger deletion removes: the endpoint alone, or its whole service.
export type TriggerDeletionChoice = "endpoint" | "service";

export async function removeAgentTrigger(
    rpcClient: BallerinaRpcClient,
    trigger: AgentUsageTrigger,
    choice: TriggerDeletionChoice
): Promise<void> {
    const model = await currentDesignModel(rpcClient);
    const { service, entryPoint } = findEntryPoint(model, trigger.serviceName, trigger.documentUri, trigger.entryPoint?.label);
    if (!service || (trigger.entryPoint && !entryPoint)) {
        throw new Error(`${trigger.entryPoint?.label ?? trigger.serviceName} was not found`);
    }
    const current: AgentUsageTrigger = {
        ...trigger,
        position: toPosition(service.location),
        entryPoint: entryPoint ? { ...trigger.entryPoint, position: toPosition(entryPoint.location) } : trigger.entryPoint,
    };
    if (choice === "endpoint" && current.scope === "ENTRY_POINT_BODY") {
        await clearAgentCallFromHandler(rpcClient, current);
    } else if (choice === "endpoint") {
        await deleteComponentAt(rpcClient, current.entryPoint.label, current.entryPoint.documentUri, current.entryPoint.position);
    } else {
        await deleteServiceWithListeners(rpcClient, current, model);
    }
    await rpcClient.getAIAgentRpcClient().fixMissingImports();
}

// Deletes only the entry point that sends to a removed data event; the confirmation promises nothing more.
export async function deleteEventSender(rpcClient: BallerinaRpcClient, sender: AgentUsage): Promise<void> {
    const model = await currentDesignModel(rpcClient);
    const { entryPoint } = findEntryPoint(model, sender.serviceName, sender.documentUri, sender.label);
    if (entryPoint) {
        await deleteComponentAt(rpcClient, sender.label, sender.documentUri, toPosition(entryPoint.location));
    }
}
