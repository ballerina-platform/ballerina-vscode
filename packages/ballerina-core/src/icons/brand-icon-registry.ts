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

import type { CDFunction, CDModel, CDService } from "../interfaces/component-diagram";

/**
 * A brand glyph override for an entry-point module: the `@wso2/ui-toolkit` `Icon` name to render,
 * plus the brand's tint color (omitted for glyphs that already read fine in the theme's default
 * icon color).
 */
export interface BrandIcon {
    glyph: string;
    color?: string;
}

/**
 * Brand glyph overrides for the trigger/entry-point picker, keyed by whatever module/type
 * identifier the caller has on hand (a `ServiceModel.moduleName`, or a `CDService.type` with its
 * `:Service` suffix stripped).
 */
export const BRAND_ICON_REGISTRY: Record<string, BrandIcon> = {
    tcp: { glyph: "bi-tcp" },
    kafka: { glyph: "bi-kafka" },
    rabbitmq: { glyph: "bi-rabbitmq", color: "#f60" },
    nats: { glyph: "bi-nats" },
    mqtt: { glyph: "bi-mqtt", color: "#606" },
    grpc: { glyph: "bi-grpc" },
    graphql: { glyph: "bi-graphql", color: "#e535ab" },
    "java.jms": { glyph: "bi-java" },
    github: { glyph: "bi-github" },
    "trigger.github": { glyph: "bi-github" },
    http: { glyph: "bi-globe" },
    mcp: { glyph: "bi-mcp" },
    solace: { glyph: "bi-solace", color: "#00C895" },
    ftp: { glyph: "bi-ftp" },
    smb: { glyph: "bi-smb" },
    "azure.storage.files": { glyph: "bi-azure-files", color: "#2ABADF" },
    file: { glyph: "bi-file" },
    mssql: { glyph: "bi-mssql", color: "#b61d1c" },
    postgresql: { glyph: "bi-postgresql", color: "#336791" },
    mysql: { glyph: "bi-mysql", color: "#00758F" },
    oracledb: { glyph: "bi-oracledb", color: "#b61d1c" },
    "sap.jco": { glyph: "bi-sap" },
    jco: { glyph: "bi-sap" },
    "solace.jms": { glyph: "bi-solace", color: "#00C895" },
    shopify: { glyph: "bi-shopify", color: "#95BF47" },
    "trigger.shopify": { glyph: "bi-shopify", color: "#95BF47" },
    hubspot: { glyph: "bi-hubspot", color: "#FF7A59" },
    "trigger.hubspot": { glyph: "bi-hubspot", color: "#FF7A59" },
    telegram: { glyph: "bi-telegram", color: "#26A5E4" },
    "whatsapp.business": { glyph: "bi-whatsapp", color: "#25D366" },
    "googleapis.chat": { glyph: "bi-google-chat", color: "#00AC47" },
    "ai.wso2.integration": { glyph: "bi-audio" },
    amp: { glyph: "bi-choreo" },
    "ai.azure": { glyph: "bi-azure-foundry", color: "#2D29C7" },
    "ai.aws.bedrock.agentcore": { glyph: "bi-aws-agentcore", color: "#01A88D" },
};

/** Looks up the brand glyph override for a module/type identifier; `undefined` when there is none. */
export function resolveBrandIcon(type: string | undefined | null): BrandIcon | undefined {
    if (!type) {
        return undefined;
    }
    return BRAND_ICON_REGISTRY[type];
}

/**
 * The last-resort icon for an entry-point kind (the `ServiceModel.type` bucket — `event` / `file` /
 * `http` / `graphql` / `ai`), shown when a module has neither a {@link BRAND_ICON_REGISTRY} entry nor
 * a loadable Ballerina Central icon. Guarantees every card/node renders *something* instead of a
 * broken image.
 */
export const KIND_DEFAULT_ICON: Record<string, BrandIcon> = {
    event: { glyph: "event-round" },
    file: { glyph: "bi-file" },
    http: { glyph: "bi-globe" },
    graphql: { glyph: "bi-globe" },
    ai: { glyph: "bi-ai-agent" },
};

/** Looks up the kind-default icon; falls back to the generic API glyph for an unknown kind. */
export function resolveKindDefaultIcon(kind: string | undefined | null): BrandIcon {
    return (kind && KIND_DEFAULT_ICON[kind]) || KIND_DEFAULT_ICON.http;
}

const CENTRAL_ICON_MODULE = /\/[^/]*?_(.+)_\d[^/]*\.(?:png|svg)$/i;

export function resolveModuleFromIconUrl(url: string | undefined | null): string | undefined {
    return url?.match(CENTRAL_ICON_MODULE)?.[1];
}

export function resolveBrandIconFromUrl(url: string | undefined | null): BrandIcon | undefined {
    return resolveBrandIcon(resolveModuleFromIconUrl(url));
}

/** Matches by the icon URL's module, since the service type carries the import alias. */
export function isVoiceAgentService(type: string | undefined | null, iconUrl: string | undefined | null): boolean {
    return resolveModuleFromIconUrl(iconUrl) === VOICE_AGENT_MODULE || !!type?.endsWith(":VoiceService");
}

/** The module behind the WSO2 Integration voice agent. */
export const VOICE_AGENT_MODULE = "ai.wso2.integration";

/** The `ballerina/task` module, whose services run on a schedule. */
export const SCHEDULE_MODULE = "task";

/** The `execute` method a scheduled service's listener calls on each run; it is neither a resource nor remote. */
export function scheduledRunFunctions(service: CDService): CDFunction[] {
    return service.type === `${SCHEDULE_MODULE}:Service`
        ? (service.functions ?? []).filter((fn) => fn.name === "execute")
        : [];
}

/** The listener a service is attached to, which names a schedule. */
export function attachedListenerName(model: CDModel, service: CDService): string | undefined {
    return (model.listeners ?? []).find((listener) => listener.attachedServices?.includes(service.uuid))?.symbol;
}

export const ENTRY_TYPE_GLYPH: Record<string, BrandIcon & { isCodicon?: boolean }> = {
    ai: { glyph: "comment-discussion", isCodicon: true },
    [VOICE_AGENT_MODULE]: { glyph: "mic", isCodicon: true },
    [SCHEDULE_MODULE]: { glyph: "bi-clock" },
    automation: { glyph: "bi-task" },
};

export function resolveEntryTypeGlyph(type: string | undefined | null) {
    return type ? ENTRY_TYPE_GLYPH[type] : undefined;
}
