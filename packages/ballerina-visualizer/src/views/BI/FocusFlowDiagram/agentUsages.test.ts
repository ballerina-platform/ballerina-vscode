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

import { AgentUsageTrigger, CDFunction, CDModel, CDResourceFunction } from "@wso2/ballerina-core";
import {
    enteringUsageKeys,
    AgentTriggerScopes,
    agentCallerProtocols,
    clearAgentCallFromHandler,
    deleteEachResolved,
    deleteEventSender,
    findAgentToolTargets,
    findAgentUsages,
    findDurableAgentUsages,
    findListenerPosition,
    findServiceHelperPosition,
    namesHelper,
    removeAgentTrigger,
    resolveTriggerScopes,
    startLineOf,
} from "./agentUsages";

const AGENT_UUID = "c371fce0-2d2e-4e47-2f32-13911cf544a8";
const MODEL_UUID = "56125554-ece7-d97c-cf7c-f67f55d014fe";
const SUPPORT_AGENT_UUID = "a46ec61a-dc9e-c2eb-bb48-4a38adfb51c5";
const HEALTH_CLIENT_UUID = "cb23197d-5209-82a6-d09a-de4d66bd7343";

const AGENTS_BAL = "/proj/agents.bal";
const SERVICES_BAL = "/proj/services.bal";
const MAIN_BAL = "/proj/main.bal";

const range = (line: number) => ({
    startLine: { line, offset: 0 },
    endLine: { line: line + 1, offset: 1 },
});

const model = {
    automation: {
        name: "automation",
        displayName: "main",
        location: { filePath: MAIN_BAL, ...range(1) },
        connections: [MODEL_UUID, AGENT_UUID],
        uuid: "dd326f77-fb27-1ce0-c934-ab8a58bd3b0b",
    },
    connections: [
        {
            symbol: "mathTutorModel",
            location: { filePath: AGENTS_BAL, ...range(2) },
            scope: "GLOBAL",
            kind: "Model Provider",
            uuid: MODEL_UUID,
            enableFlowModel: true,
            sortText: "agents.bal2",
        },
        {
            symbol: "supportAgent",
            location: { filePath: SERVICES_BAL, ...range(24) },
            scope: "LOCAL",
            kind: "Connection",
            uuid: SUPPORT_AGENT_UUID,
            enableFlowModel: false,
            sortText: "services.bal24",
        },
        {
            symbol: "mathTutorAgent",
            location: { filePath: AGENTS_BAL, ...range(4) },
            scope: "GLOBAL",
            kind: "Agent",
            uuid: AGENT_UUID,
            enableFlowModel: false,
            sortText: "agents.bal4",
        },
        {
            symbol: "healthClient",
            location: { filePath: SERVICES_BAL, ...range(3) },
            scope: "GLOBAL",
            kind: "Connection",
            uuid: HEALTH_CLIENT_UUID,
            enableFlowModel: true,
            sortText: "services.bal3",
        },
    ],
    listeners: [],
    services: [
        {
            location: { filePath: SERVICES_BAL, ...range(6) },
            attachedListeners: [],
            connections: [MODEL_UUID, AGENT_UUID],
            functions: [],
            remoteFunctions: [],
            resourceFunctions: [
                {
                    accessor: "post",
                    path: "chat",
                    location: { filePath: SERVICES_BAL, ...range(7) },
                    connections: [MODEL_UUID, AGENT_UUID],
                },
            ],
            absolutePath: "/mathService",
            type: "http:Service",
            icon: "http.png",
            uuid: "bc99dd3d-30a3-1470-bd65-a31441c86e16",
            enableFlowModel: true,
            sortText: "services.bal6",
        },
        {
            location: { filePath: SERVICES_BAL, ...range(13) },
            attachedListeners: [],
            connections: [HEALTH_CLIENT_UUID],
            functions: [],
            remoteFunctions: [],
            resourceFunctions: [
                {
                    accessor: "get",
                    path: "status",
                    location: { filePath: SERVICES_BAL, ...range(14) },
                    connections: [HEALTH_CLIENT_UUID],
                },
            ],
            absolutePath: "/healthService",
            type: "http:Service",
            icon: "http.png",
            uuid: "2962d0eb-ccfb-5bf5-2c16-23f84d471b2f",
            enableFlowModel: true,
            sortText: "services.bal13",
        },
        {
            location: { filePath: SERVICES_BAL, ...range(20) },
            attachedListeners: [],
            connections: [MODEL_UUID, SUPPORT_AGENT_UUID],
            functions: [],
            remoteFunctions: [],
            resourceFunctions: [
                {
                    accessor: "post",
                    path: "chat",
                    location: { filePath: SERVICES_BAL, ...range(31) },
                    connections: [MODEL_UUID, SUPPORT_AGENT_UUID],
                },
            ],
            absolutePath: "/supportService",
            type: "http:Service",
            icon: "http.png",
            uuid: "b1a0f3c2-0000-0000-0000-000000000000",
            enableFlowModel: true,
            sortText: "services.bal20",
        },
    ],
} as unknown as CDModel;

describe("findAgentUsages", () => {
    it("finds the calling resource function and main(), and nothing else", () => {
        const usages = findAgentUsages(model, { filePath: AGENTS_BAL, startLine: 4 });

        expect(usages.map((u) => u.label)).toEqual(["POST /chat", "Automation"]);
        expect(usages[0]).toMatchObject({
            serviceLabel: "HTTP Service · /mathService",
            type: "http:Service",
            documentUri: SERVICES_BAL,
            position: { startLine: 7, startColumn: 0, endLine: 8, endColumn: 1 },
        });
        expect(usages[1]).toMatchObject({ type: "automation", documentUri: MAIN_BAL });
    });

    it("shows an escaped path the way it is served, not the way it is written in source", () => {
        const escaped = {
            ...model,
            services: [
                {
                    ...model.services[0],
                    absolutePath: "/math\\-tutor\\-agent",
                    resourceFunctions: [
                        { ...model.services[0].resourceFunctions[0], path: "sub\\-chat" },
                    ],
                },
            ],
        } as unknown as CDModel;

        const usages = findAgentUsages(escaped, { filePath: AGENTS_BAL, startLine: 4 });
        expect(usages[0]).toMatchObject({
            label: "POST /sub-chat",
            serviceLabel: "HTTP Service · /math-tutor-agent",
        });
    });

    it.each(["mcp:StreamableHttpService", "mcpv2:StreamableHttpService"])(
        "labels a service of either MCP module as an MCP Service: %s",
        (type) => {
            const mcp = {
                ...model,
                services: [{ ...model.services[0], type, absolutePath: "/mcp" }],
            } as unknown as CDModel;
            const usages = findAgentUsages(mcp, { filePath: AGENTS_BAL, startLine: 4 });
            expect(usages[0]).toMatchObject({ serviceLabel: "MCP Service · /mcp", type });
        }
    );

    it("excludes services that do not call the agent", () => {
        const usages = findAgentUsages(model, { filePath: AGENTS_BAL, startLine: 4 });
        expect(usages.some((u) => u.serviceLabel === "HTTP Service · /healthService")).toBe(false);
        expect(usages.some((u) => u.serviceLabel === "HTTP Service · /supportService")).toBe(false);
    });

    it("does not confuse the agent with the model provider declared beside it", () => {
        const usages = findAgentUsages(model, { filePath: AGENTS_BAL, startLine: 2 });
        expect(usages.map((u) => u.serviceLabel)).toEqual([
            "HTTP Service · /mathService",
            "HTTP Service · /supportService",
            undefined,
        ]);
    });

    it("falls back to the symbol when the declaration position has drifted", () => {
        const usages = findAgentUsages(model, {
            filePath: AGENTS_BAL,
            startLine: 999,
            symbol: "mathTutorAgent",
        });
        expect(usages.map((u) => u.label)).toEqual(["POST /chat", "Automation"]);
    });

    it("returns nothing when the agent is not in the model", () => {
        expect(findAgentUsages(model, { filePath: "/other.bal", startLine: 0 })).toEqual([]);
    });
});

const TRIGGERS_BAL = "/proj/triggers.bal";
const WHATSAPP_SERVICE_UUID = "wa-service";
const TELEGRAM_SERVICE_UUID = "tg-service";

const triggerModel = {
    ...model,
    listeners: [
        {
            symbol: "whatsappListener",
            location: { filePath: TRIGGERS_BAL, ...range(3) },
            attachedServices: [WHATSAPP_SERVICE_UUID],
            uuid: "wa-listener",
        },
        {
            symbol: "telegramListener",
            location: { filePath: TRIGGERS_BAL, ...range(40) },
            attachedServices: [TELEGRAM_SERVICE_UUID, "some-other-service"],
            uuid: "tg-listener",
        },
    ],
    services: [
        ...(model.services ?? []),
        {
            location: { filePath: TRIGGERS_BAL, ...range(5) },
            attachedListeners: ["wa-listener"],
            connections: [AGENT_UUID],
            functions: [],
            remoteFunctions: [
                {
                    name: "onMessages",
                    location: { filePath: TRIGGERS_BAL, ...range(12) },
                    connections: [AGENT_UUID],
                },
            ],
            resourceFunctions: [],
            absolutePath: "/whatsapp",
            type: "whatsapp:WhatsAppService",
            icon: "whatsapp.png",
            uuid: WHATSAPP_SERVICE_UUID,
            enableFlowModel: true,
            sortText: "triggers.bal5",
        },
        {
            location: { filePath: TRIGGERS_BAL, ...range(42) },
            attachedListeners: ["tg-listener"],
            connections: [AGENT_UUID],
            remoteFunctions: [
                {
                    name: "onMessage",
                    location: { filePath: TRIGGERS_BAL, ...range(48) },
                    connections: [AGENT_UUID],
                },
            ],
            resourceFunctions: [],
            absolutePath: "/telegram",
            type: "telegram:TelegramService",
            functions: [
                { name: "init", location: { filePath: TRIGGERS_BAL, ...range(44) }, connections: [] },
                {
                    name: "replyToTelegramMessage",
                    location: { filePath: TRIGGERS_BAL, ...range(52) },
                    connections: [AGENT_UUID],
                },
            ],
            icon: "telegram.png",
            uuid: TELEGRAM_SERVICE_UUID,
            enableFlowModel: true,
            sortText: "triggers.bal42",
        },
    ],
} as unknown as CDModel;

const CHANNELS: AgentTriggerScopes = new Map([
    ["whatsapp", "SERVICE"],
    ["telegram", "SERVICE"],
]);

describe("findAgentUsages trigger payload", () => {
    const usagesOf = (label: string) =>
        findAgentUsages(triggerModel, { filePath: AGENTS_BAL, startLine: 4 }, CHANNELS)
            .find((usage) => usage.label === label);

    it("marks a channel service as a removable trigger, pointing at the service declaration", () => {
        expect(usagesOf("onMessages")?.trigger).toMatchObject({
            serviceName: "/whatsapp",
            documentUri: TRIGGERS_BAL,
            position: { startLine: 5, endLine: 6 },
        });
    });

    it("takes the listener down with a trigger that is its only service", () => {
        expect(usagesOf("onMessages")?.trigger?.listeners).toEqual([
            {
                symbol: "whatsappListener",
                documentUri: TRIGGERS_BAL,
                position: { startLine: 3, startColumn: 0, endLine: 4, endColumn: 1 },
            },
        ]);
    });

    it("leaves a listener alone while another service is still attached to it", () => {
        expect(usagesOf("onMessage")?.trigger?.listeners).toEqual([]);
    });

    it("re-resolves a listener that moved after the service was deleted", () => {
        const shifted = {
            ...triggerModel,
            listeners: triggerModel.listeners.map((listener) =>
                listener.symbol === "whatsappListener"
                    ? { ...listener, location: { filePath: TRIGGERS_BAL, ...range(2) } }
                    : listener
            ),
        } as unknown as CDModel;
        expect(findListenerPosition(shifted, "whatsappListener", TRIGGERS_BAL)).toEqual({
            startLine: 2,
            startColumn: 0,
            endLine: 3,
            endColumn: 1,
        });
    });

    it("skips a listener that is already gone", () => {
        expect(findListenerPosition(triggerModel, "whatsappListener", "/proj/other.bal")).toBeUndefined();
        expect(findListenerPosition(triggerModel, "goneListener", TRIGGERS_BAL)).toBeUndefined();
    });

    it("leaves an entry point the user wrote themselves un-deletable", () => {
        expect(usagesOf("POST /chat")?.trigger).toBeUndefined();
    });

    it("gives a trigger one row, not one per function that reaches the agent", () => {
        const telegramRows = findAgentUsages(triggerModel, { filePath: AGENTS_BAL, startLine: 4 }, CHANNELS)
            .filter((usage) => usage.type === "telegram:TelegramService");

        expect(telegramRows.map((usage) => usage.label)).toEqual(["onMessage"]);
    });

    it("opens the helper holding the agent call, not the handler that offloads to it", () => {
        expect(usagesOf("onMessage")).toMatchObject({
            documentUri: TRIGGERS_BAL,
            position: { startLine: 52, endLine: 53 },
        });
    });

    it("stays on the handler when it is the only function reaching the agent", () => {
        expect(usagesOf("onMessages")?.position).toMatchObject({ startLine: 12, endLine: 13 });
    });

    it("stays on the handlers when a merged service leaves the helper ambiguous", () => {
        const merged = {
            ...triggerModel,
            services: (triggerModel.services ?? []).map((service) =>
                service.type === "telegram:TelegramService"
                    ? {
                          ...service,
                          remoteFunctions: [
                              ...service.remoteFunctions,
                              { name: "onEdited", location: { filePath: TRIGGERS_BAL, ...range(60) },
                                  connections: [AGENT_UUID] },
                          ],
                          functions: [
                              ...service.functions,
                              { name: "replyToEditedMessage", location: { filePath: TRIGGERS_BAL, ...range(70) },
                                  connections: [AGENT_UUID] },
                          ],
                      }
                    : service
            ),
        } as unknown as CDModel;

        const rows = findAgentUsages(merged, { filePath: AGENTS_BAL, startLine: 4 }, CHANNELS)
            .filter((usage) => usage.type === "telegram:TelegramService");

        expect(rows.map((usage) => [usage.label, usage.position.startLine])).toEqual([
            ["onMessage", 48],
            ["onEdited", 60],
        ]);
    });

    it("offers nothing to delete when the channel list could not be read", () => {
        const usages = findAgentUsages(triggerModel, { filePath: AGENTS_BAL, startLine: 4 });
        expect(usages.every((usage) => usage.trigger === undefined)).toBe(true);
    });
});

const HTTP_BAL = "/proj/http_trigger.bal";
const SUPPORT_API_UUID = "support-api-service";
const HTTP_CHANNELS: AgentTriggerScopes = new Map([["http", "ENTRY_POINT"]]);

const supportApi = {
    location: { filePath: HTTP_BAL, ...range(5) },
    attachedListeners: ["http-listener"],
    connections: [AGENT_UUID],
    functions: [] as CDFunction[],
    remoteFunctions: [] as CDFunction[],
    resourceFunctions: [
        {
            accessor: "post",
            path: "products/[string productId]/questions",
            location: { filePath: HTTP_BAL, ...range(6) },
            connections: [AGENT_UUID],
        },
    ],
    absolutePath: "/support\\-api",
    type: "http:Service",
    icon: "http.png",
    uuid: SUPPORT_API_UUID,
    enableFlowModel: true,
    sortText: "http_trigger.bal5",
};

const httpRows = (service: unknown) =>
    findAgentUsages(
        {
            ...model,
            listeners: [
                {
                    symbol: "httpListener",
                    location: { filePath: HTTP_BAL, ...range(3) },
                    attachedServices: [SUPPORT_API_UUID],
                    uuid: "http-listener",
                },
            ],
            services: [service],
        } as unknown as CDModel,
        { filePath: AGENTS_BAL, startLine: 4 },
        HTTP_CHANNELS
    ).filter((usage) => usage.type === "http:Service");

describe("http endpoint rows", () => {
    it("aims the row's deletion at the entry point, not the whole service", () => {
        const row = httpRows(supportApi)[0];

        expect(row.label).toBe("POST /products/[string productId]/questions");
        expect(row.trigger?.entryPoint).toEqual({
            label: "POST /products/[string productId]/questions",
            documentUri: HTTP_BAL,
            position: { startLine: 6, startColumn: 0, endLine: 7, endColumn: 1 },
        });
        expect(row.trigger).toMatchObject({ serviceName: "/support-api", position: { startLine: 5 } });
    });

    it("offers the service and its listener when the endpoint is all the service holds", () => {
        const trigger = httpRows(supportApi)[0].trigger;

        expect(trigger?.orphansService).toBe(true);
        expect(trigger?.listeners.map((listener) => listener.symbol)).toEqual(["httpListener"]);
    });

    it("keeps the service when another endpoint would be left behind", () => {
        const rows = httpRows({
            ...supportApi,
            resourceFunctions: [
                ...supportApi.resourceFunctions,
                { accessor: "get", path: "health", location: { filePath: HTTP_BAL, ...range(20) },
                    connections: [] },
            ],
        });

        expect(rows.map((row) => row.label)).toEqual(["POST /products/[string productId]/questions"]);
        expect(rows[0].trigger?.orphansService).toBe(false);
    });

    it("keeps the service when it holds members the endpoint does not own", () => {
        const rows = httpRows({
            ...supportApi,
            functions: [{ name: "init", location: { filePath: HTTP_BAL, ...range(8) }, connections: [] }],
        });

        expect(rows[0].trigger?.orphansService).toBe(false);
    });

    it("gives each endpoint its own entry point to delete", () => {
        const rows = httpRows({
            ...supportApi,
            resourceFunctions: [
                ...supportApi.resourceFunctions,
                { accessor: "get", path: "summary", location: { filePath: HTTP_BAL, ...range(20) },
                    connections: [AGENT_UUID] },
            ],
        });

        expect(rows.map((row) => row.trigger?.entryPoint?.label)).toEqual([
            "POST /products/[string productId]/questions",
            "GET /summary",
        ]);
        expect(rows.every((row) => row.trigger?.orphansService === false)).toBe(true);
    });

    it("leaves a service reached only through a private helper alone", () => {
        const rows = httpRows({
            ...supportApi,
            resourceFunctions: [{ ...supportApi.resourceFunctions[0], connections: [] }],
            functions: [{ name: "askAgent", location: { filePath: HTTP_BAL, ...range(9) },
                connections: [AGENT_UUID] }],
        });

        expect(rows).toHaveLength(1);
        expect(rows[0].trigger).toBeUndefined();
    });

    it("still takes a chat channel down as a whole service", () => {
        const trigger = findAgentUsages(triggerModel, { filePath: AGENTS_BAL, startLine: 4 }, CHANNELS)
            .find((usage) => usage.label === "onMessages")?.trigger;

        expect(trigger?.entryPoint).toBeUndefined();
        expect(trigger?.orphansService).toBeUndefined();
    });
});

const scatteredChannels = {
    ...model,
    services: [
        {
            location: { filePath: TRIGGERS_BAL, ...range(5) },
            connections: [AGENT_UUID],
            remoteFunctions: [
                { name: "onAssigned", location: { filePath: TRIGGERS_BAL, ...range(9) },
                    connections: [AGENT_UUID] },
            ],
            resourceFunctions: [],
            type: "github:IssuesService",
            uuid: "gh-1",
        },
        {
            location: { filePath: TRIGGERS_BAL, ...range(30) },
            connections: [AGENT_UUID],
            remoteFunctions: [],
            resourceFunctions: [
                { accessor: "post", path: "chat", location: { filePath: TRIGGERS_BAL, ...range(32) },
                    connections: [AGENT_UUID] },
            ],
            absolutePath: "/MathTutor",
            type: "ai:Service",
            uuid: "chat-1",
        },
        {
            location: { filePath: TRIGGERS_BAL, ...range(60) },
            connections: [AGENT_UUID],
            remoteFunctions: [
                { name: "onReopened", location: { filePath: TRIGGERS_BAL, ...range(64) },
                    connections: [AGENT_UUID] },
            ],
            resourceFunctions: [],
            type: "github:IssuesService",
            uuid: "gh-2",
        },
    ],
} as unknown as CDModel;

describe("rail ordering", () => {
    const labelsOf = (model: CDModel) =>
        findAgentUsages(model, { filePath: AGENTS_BAL, startLine: 4 }).map((usage) => usage.label);

    it("groups rows by channel, and orders the channels by name", () => {
        expect(labelsOf(scatteredChannels)).toEqual(["Agent Chat", "onAssigned", "onReopened", "Automation"]);
    });

    it("does not depend on the order the design model happens to list services in", () => {
        const reversed = {
            ...scatteredChannels,
            services: [...(scatteredChannels.services ?? [])].reverse(),
        } as unknown as CDModel;

        expect(labelsOf(reversed)).toEqual(labelsOf(scatteredChannels));
    });

    it("orders same-channel services by where they are declared", () => {
        const [first, , third] = scatteredChannels.services ?? [];
        const swapped = {
            ...scatteredChannels,
            services: [
                { ...third, location: { ...third.location, startLine: { line: 5, offset: 0 } } },
                { ...first, location: { ...first.location, startLine: { line: 70, offset: 0 } } },
            ],
        } as unknown as CDModel;

        expect(labelsOf(swapped)).toEqual(["onReopened", "onAssigned", "Automation"]);
    });
});

describe("try it on a rail row", () => {
    it("carries the base path and listener the tryIt command matches on", () => {
        expect(httpRows(supportApi)[0].tryIt).toEqual({
            basePath: "/support\\-api",
            listener: "httpListener",
            resource: { method: "post", path: "products/[string productId]/questions" },
        });
    });

    it("drops an attached listener the model carries no declaration for", () => {
        const row = httpRows({ ...supportApi, attachedListeners: ["http-listener", "gone"] })[0];

        expect(row.tryIt?.listener).toBe("httpListener");
    });

    it("aims each endpoint of one service at its own resource", () => {
        const rows = httpRows({
            ...supportApi,
            resourceFunctions: [
                ...supportApi.resourceFunctions,
                { accessor: "get", path: "orders", location: { filePath: HTTP_BAL, ...range(20) },
                    connections: [AGENT_UUID] },
            ],
        });

        expect(rows.map((row) => row.tryIt?.resource)).toEqual([
            { method: "post", path: "products/[string productId]/questions" },
            { method: "get", path: "orders" },
        ]);
    });

    it("offers try it on an entry point the user wrote themselves", () => {
        const rows = findAgentUsages(
            { ...model, listeners: [], services: [supportApi] } as unknown as CDModel,
            { filePath: AGENTS_BAL, startLine: 4 }
        );

        expect(rows[0].trigger).toBeUndefined();
        expect(rows[0].tryIt).toMatchObject({ basePath: "/support\\-api", listener: "" });
    });

    it("sends no resource for a protocol with no OpenAPI spec to resolve it against", () => {
        const chatService = { ...supportApi, absolutePath: "/agent\\-chat", type: "ai:Service", uuid: "chat-service" };
        const rows = findAgentUsages(
            {
                ...model,
                listeners: [{
                    symbol: "agentChatListener",
                    location: { filePath: HTTP_BAL, ...range(3) },
                    attachedServices: ["chat-service"],
                    uuid: "http-listener",
                }],
                services: [chatService],
            } as unknown as CDModel,
            { filePath: AGENTS_BAL, startLine: 4 }
        );

        expect(rows[0].label).toBe("Agent Chat");
        expect(rows[0].serviceLabel).toBe("/agent-chat");
        expect(rows[0].tryIt).toEqual({ basePath: "/agent\\-chat", listener: "agentChatListener" });
    });

    it.each([
        ["its Central icon", "integration:VoiceService", "https://icons/ballerinax_ai.wso2.integration_1.1.0.png"],
        ["its service type", "voice:VoiceService", ""],
    ])("names a voice chat entry point like a chat one, recognised by %s", (_by, type, icon) => {
        const voiceService = {
            ...supportApi,
            absolutePath: "",
            type,
            icon,
            uuid: "voice-service",
            resourceFunctions: [] as CDResourceFunction[],
            remoteFunctions: [{ name: "onChatMessage", location: { filePath: HTTP_BAL, ...range(9) },
                connections: [AGENT_UUID] }],
        };
        const rows = findAgentUsages(
            { ...model, listeners: [], services: [voiceService] } as unknown as CDModel,
            { filePath: AGENTS_BAL, startLine: 4 }
        );

        expect(rows[0]).toMatchObject({
            label: "Voice Chat",
            serviceLabel: "Voice Chat Service",
            typeLabel: "Voice Chat Service",
            functionName: "onChatMessage",
        });
    });

    it("offers nothing to try on a protocol the tryIt command does not handle", () => {
        const rows = findAgentUsages(triggerModel, { filePath: AGENTS_BAL, startLine: 4 }, CHANNELS);

        expect(rows.find((usage) => usage.label === "onMessages")?.tryIt).toBeUndefined();
        expect(rows.find((usage) => usage.label === "automation")?.tryIt).toBeUndefined();
    });
});

describe("triggers that only Ballerina Central knows about", () => {
    const SLACK_UUID = "slack-service";
    const SLACK_BAL = "/proj/slack.bal";

    const slackModel = {
        ...model,
        listeners: [{
            symbol: "salesAssistantSlackListener",
            location: { filePath: SLACK_BAL, ...range(1) },
            attachedServices: [SLACK_UUID],
            uuid: "slack-listener",
        }],
        services: [{
            location: { filePath: SLACK_BAL, ...range(3) },
            attachedListeners: ["slack-listener"],
            connections: [AGENT_UUID],
            functions: [],
            resourceFunctions: [],
            remoteFunctions: [
                { name: "onMessage", location: { filePath: SLACK_BAL, ...range(5) }, connections: [AGENT_UUID] },
            ],
            absolutePath: "",
            type: "slack:MessageService",
            icon: "slack.png",
            uuid: SLACK_UUID,
            enableFlowModel: true,
            sortText: "slack.bal3",
        }],
    } as unknown as CDModel;

    const agent = { filePath: AGENTS_BAL, startLine: 4 };

    const clientReturning = (results: unknown[]) => {
        const searchTriggers = jest.fn().mockResolvedValue({ local: results });
        return { client: { getServiceDesignerRpcClient: () => ({ searchTriggers }) } as never, searchTriggers };
    };

    it("asks only about the protocols that actually call this agent, and says nothing when the agent is not in the model", () => {
        expect(agentCallerProtocols(slackModel, agent)).toEqual(["slack"]);
        expect(agentCallerProtocols(slackModel, { filePath: AGENTS_BAL, startLine: 99 })).toEqual([]);
    });

    it("deletes a Central trigger as a whole service", async () => {
        const { client, searchTriggers } = clientReturning([
            { listenerProtocol: "slack", agentTriggerKind: "EVENT", deletionScope: "SERVICE" },
        ]);

        const scopes = await resolveTriggerScopes(client, new Map(), agentCallerProtocols(slackModel, agent));
        const row = findAgentUsages(slackModel, agent, scopes).find((usage) => usage.label === "onMessage");

        expect(scopes.get("slack")).toBe("SERVICE");
        expect(searchTriggers).toHaveBeenCalledWith({ query: "slack", includeLocalRepository: true });
        expect(row?.trigger).toMatchObject({ documentUri: SLACK_BAL, position: { startLine: 3 } });
        expect(row?.trigger?.listeners.map((l) => l.symbol)).toEqual(["salesAssistantSlackListener"]);
        expect(row?.trigger?.entryPoint).toBeUndefined();
    });

    it("leaves a protocol Central does not answer for alone", async () => {
        const { client } = clientReturning([{ listenerProtocol: "somethingelse" }]);

        expect((await resolveTriggerScopes(client, new Map(), ["mystery"])).has("mystery")).toBe(false);
    });

    it("treats a failed lookup as a miss rather than breaking the rail", async () => {
        const searchTriggers = jest.fn().mockRejectedValue(new Error("offline"));
        const client = { getServiceDesignerRpcClient: () => ({ searchTriggers }) } as never;

        await expect(resolveTriggerScopes(client, new Map(), ["unreachable"])).resolves.toEqual(new Map());
    });

    it("never asks twice about the same protocol", async () => {
        const { client, searchTriggers } = clientReturning([
            { listenerProtocol: "repeated", agentTriggerKind: "EVENT", deletionScope: "SERVICE" },
        ]);

        await resolveTriggerScopes(client, new Map(), ["repeated"]);
        const second = await resolveTriggerScopes(client, new Map(), ["repeated"]);

        expect(searchTriggers).toHaveBeenCalledTimes(1);
        expect(second.get("repeated")).toBe("SERVICE");
    });

    it("keeps the local scope for a protocol the local index already has", async () => {
        const { client, searchTriggers } = clientReturning([]);

        const scopes = await resolveTriggerScopes(client, new Map([["http", "ENTRY_POINT"]]), ["http"]);

        expect(searchTriggers).not.toHaveBeenCalled();
        expect(scopes.get("http")).toBe("ENTRY_POINT");
    });
});

const GITHUB_BAL = "/proj/github_trigger.bal";
const ISSUES_UUID = "issues-service";
const EVENT_CHANNELS: AgentTriggerScopes = new Map([["github", "ENTRY_POINT_BODY"]]);

const handler = (name: string, line: number, wired: boolean) => ({
    name,
    location: { filePath: GITHUB_BAL, ...range(line) },
    connections: wired ? [AGENT_UUID] : [],
});

const issuesService = (wired: string[], helpers: string[]) => ({
    location: { filePath: GITHUB_BAL, ...range(5) },
    attachedListeners: ["github-listener"],
    connections: [AGENT_UUID],
    resourceFunctions: [] as CDResourceFunction[],
    remoteFunctions: ["onOpened", "onClosed", "onReopened"].map((name, i) =>
        handler(name, 10 + i * 5, wired.includes(name))),
    functions: helpers.map((name, i) => handler(name, 40 + i * 5, true)),
    absolutePath: "/github",
    type: "github:IssuesService",
    icon: "github.png",
    uuid: ISSUES_UUID,
    enableFlowModel: true,
    sortText: "github_trigger.bal5",
});

const eventRows = (service: unknown) =>
    findAgentUsages(
        {
            ...model,
            listeners: [{
                symbol: "githubListener",
                location: { filePath: GITHUB_BAL, ...range(3) },
                attachedServices: [ISSUES_UUID],
                uuid: "github-listener",
            }],
            services: [service],
        } as unknown as CDModel,
        { filePath: AGENTS_BAL, startLine: 4 },
        EVENT_CHANNELS
    ).filter((usage) => usage.type === "github:IssuesService");

describe("event handler rows", () => {
    it("scopes the row to its own handler rather than the whole service", () => {
        const rows = eventRows(issuesService(["onOpened"], ["runAgentOnOpened"]));

        expect(rows.map((row) => row.label)).toEqual(["onOpened"]);
        expect(rows[0].trigger?.scope).toBe("ENTRY_POINT_BODY");
        expect(rows[0].trigger?.entryPoint).toMatchObject({ label: "onOpened", documentUri: GITHUB_BAL });
    });

    it("offers the service when no other handler reaches the agent", () => {
        const rows = eventRows(issuesService(["onOpened"], ["runAgentOnOpened"]));

        expect(rows[0].trigger?.orphansService).toBe(true);
    });

    it("keeps the service while a sibling handler still reaches the agent", () => {
        const rows = eventRows(issuesService(["onOpened", "onClosed"], ["runAgentOnOpened", "runAgentOnClosed"]));

        expect(rows.map((row) => row.label)).toEqual(["onOpened", "onClosed"]);
        expect(rows.every((row) => row.trigger?.orphansService === false)).toBe(true);
    });

    it("does not count the required empty siblings against the service", () => {
        const rows = eventRows(issuesService(["onClosed"], ["runAgentOnClosed"]));

        expect(rows[0].trigger?.orphansService).toBe(true);
    });

    it("does not orphan the service when a sibling handler reaches a different agent", () => {
        const service = issuesService(["onOpened"], ["runAgentOnOpened"]);
        const crossAgentService = {
            ...service,
            remoteFunctions: [
                service.remoteFunctions[0],
                { ...service.remoteFunctions[1], connections: [SUPPORT_AGENT_UUID] },
                service.remoteFunctions[2],
            ],
        };

        const rows = eventRows(crossAgentService);

        expect(rows.map((row) => row.label)).toEqual(["onOpened"]);
        expect(rows[0].trigger?.orphansService).toBe(false);
    });

    it("names the helpers that reach the agent so the offload target can be resolved", () => {
        const rows = eventRows(issuesService(["onOpened"], ["runAgentOnOpened", "init"]));

        expect(rows[0].trigger?.helpers?.map((helper) => helper.symbol)).toEqual(["runAgentOnOpened", "init"]);
    });

    it("carries no helpers for a scope that deletes the member outright", () => {
        expect(httpRows(supportApi)[0].trigger?.helpers).toBeUndefined();
    });
});

describe("finding the agent call inside a handler", () => {
    const node = (expression: string, line = 11) => ({
        properties: { expression: { value: expression } },
        codedata: { lineRange: { startLine: { line } } },
    }) as never;

    it("matches the offload however the generator wrote it", () => {
        expect(namesHelper(node("start self.runAgentOnOpened(payload)"), "runAgentOnOpened")).toBe(true);
        expect(namesHelper(node("runAgentOnOpened(payload)"), "runAgentOnOpened")).toBe(true);
    });

    it("does not match a member that merely shares a prefix or suffix", () => {
        expect(namesHelper(node("start self.runAgentOnOpenedTwice(payload)"), "runAgentOnOpened")).toBe(false);
        expect(namesHelper(node("start self.rerunAgentOnOpened(payload)"), "runAgentOnOpened")).toBe(false);
        expect(namesHelper(node("log:printInfo(\"hi\")"), "runAgentOnOpened")).toBe(false);
        expect(namesHelper({ properties: {} } as never, "runAgentOnOpened")).toBe(false);
    });

    it("treats regex metacharacters in the helper name literally", () => {
        expect(() => namesHelper(node("start self.foo(payload)"), "foo(")).not.toThrow();
        expect(namesHelper(node("start self.processAddd(payload)"), "processAdd+")).toBe(false);
        expect(namesHelper(node("start self.processAdd(payload)"), "processAdd+")).toBe(false);
    });

    it("reads the line an edit has to be ordered by", () => {
        expect(startLineOf(node("a", 20))).toBe(20);
        expect(startLineOf({} as never)).toBe(0);
    });
});

describe("re-resolving a reply method after the handler edit", () => {
    const helperModel = {
        services: [{
            absolutePath: "/github",
            type: "github:IssuesService",
            functions: [
                { name: "runAgentOnOpened", location: { filePath: GITHUB_BAL, ...range(37) } },
                { name: "runAgentOnClosed", location: { filePath: GITHUB_BAL, ...range(45) } },
            ],
        }],
    } as unknown as CDModel;

    it("finds the helper at the position it now occupies", () => {
        expect(findServiceHelperPosition(helperModel, "/github", "runAgentOnClosed", GITHUB_BAL))
            .toEqual({ startLine: 45, startColumn: 0, endLine: 46, endColumn: 1 });
    });

    it("returns nothing for a helper that is gone, in another service, or in another file", () => {
        expect(findServiceHelperPosition(helperModel, "/github", "runAgentOnDeleted", GITHUB_BAL)).toBeUndefined();
        expect(findServiceHelperPosition(helperModel, "/elsewhere", "runAgentOnOpened", GITHUB_BAL)).toBeUndefined();
        expect(findServiceHelperPosition(helperModel, "/github", "runAgentOnOpened", "/other.bal")).toBeUndefined();
    });
});

describe("deleting components whose positions have moved", () => {
    const listeners = [
        { symbol: "githubListener", documentUri: GITHUB_BAL, position: { startLine: 3 } },
        { symbol: "sharedListener", documentUri: GITHUB_BAL, position: { startLine: 1 } },
    ] as never;

    const clientSeeing = (models: unknown[]) => {
        const getDesignModel = jest.fn();
        models.forEach((model) => getDesignModel.mockResolvedValueOnce({ designModel: model }));
        const deleteByComponentInfo = jest.fn().mockResolvedValue({});
        return {
            client: {
                getVisualizerLocation: jest.fn().mockResolvedValue({ projectPath: "/proj" }),
                getBIDiagramRpcClient: () => ({ getDesignModel, deleteByComponentInfo }),
            } as never,
            getDesignModel,
            deleteByComponentInfo,
        };
    };

    const seeing = (symbol: string, line: number) =>
        ({ listeners: [{ symbol, location: { filePath: GITHUB_BAL, ...range(line) } }] });

    const locate = (model: CDModel, target: { symbol: string; documentUri: string }) =>
        findListenerPosition(model, target.symbol, target.documentUri);

    it("re-reads the model before each deletion, so an earlier edit cannot stale a later one", async () => {
        const { client, getDesignModel, deleteByComponentInfo } = clientSeeing([
            seeing("githubListener", 14),
            seeing("sharedListener", 1),
        ]);

        await deleteEachResolved(client, listeners, locate);

        expect(getDesignModel).toHaveBeenCalledTimes(2);
        expect(deleteByComponentInfo.mock.calls.map((call) => call[0].component.startLine)).toEqual([14, 1]);
    });

    const ordersService = (lines: { a: number; b: number }) => ({
        services: [{
            absolutePath: "/orders",
            type: "http:Service",
            location: { filePath: SERVICES_BAL, ...range(lines.a - 2) },
            resourceFunctions: [
                { accessor: "post", path: "a", location: { filePath: SERVICES_BAL, ...range(lines.a) } },
                { accessor: "post", path: "b", location: { filePath: SERVICES_BAL, ...range(lines.b) } },
            ],
        }],
        listeners: [] as unknown[],
    });

    it("deletes an event's sender where it is now, not where it was drawn", async () => {
        const { client, deleteByComponentInfo } = clientSeeing([ordersService({ a: 4, b: 8 })]);
        const sender = { label: "POST /b", serviceName: "/orders", documentUri: SERVICES_BAL, position: { startLine: 12 } };

        await deleteEventSender(client, sender as never);

        expect(deleteByComponentInfo.mock.calls.map((call) => call[0].component.startLine)).toEqual([8]);
    });

    it("deletes a queued trigger's endpoint where it is now", async () => {
        const { client, deleteByComponentInfo } = clientSeeing([ordersService({ a: 4, b: 8 })]);
        (client as { getAIAgentRpcClient: unknown }).getAIAgentRpcClient = () => ({ fixMissingImports: jest.fn() });
        const trigger = {
            serviceName: "/orders",
            documentUri: SERVICES_BAL,
            position: { startLine: 6 },
            listeners: [] as unknown[],
            scope: "ENTRY_POINT",
            entryPoint: { label: "POST /b", documentUri: SERVICES_BAL, position: { startLine: 12 } },
        };

        await removeAgentTrigger(client, trigger as never, "endpoint");

        expect(deleteByComponentInfo.mock.calls.map((call) => call[0].component.startLine)).toEqual([8]);
    });

    it("skips a component that is already gone", async () => {
        const { client, deleteByComponentInfo } = clientSeeing([{ listeners: [] }, seeing("sharedListener", 1)]);

        await deleteEachResolved(client, listeners, locate);

        expect(deleteByComponentInfo.mock.calls.map((call) => call[0].component.name)).toEqual(["sharedListener"]);
    });
});

describe("clearing an agent call from a handler", () => {
    const flowNode = (expression: string, line: number) => ({
        properties: { expression: { value: expression } },
        codedata: { lineRange: { startLine: { line, offset: 8 }, endLine: { line, offset: 40 } } },
    });

    const trigger = (orphansService: boolean): AgentUsageTrigger => ({
        serviceName: "/github",
        documentUri: GITHUB_BAL,
        position: { startLine: 5, startColumn: 0, endLine: 6, endColumn: 1 },
        listeners: [],
        entryPoint: {
            label: "onOpened",
            documentUri: GITHUB_BAL,
            position: { startLine: 10, startColumn: 0, endLine: 11, endColumn: 1 },
        },
        scope: "ENTRY_POINT_BODY",
        orphansService,
        helpers: [{ symbol: "runAgent", documentUri: GITHUB_BAL, position: { startLine: 40, startColumn: 0, endLine: 41, endColumn: 1 } }],
    });

    const clientSeeing = (siblingCallsHelper: boolean) => {
        const designModel = {
            services: [{
                absolutePath: "/github",
                resourceFunctions: [],
                remoteFunctions: [
                    { name: "onOpened", location: { filePath: GITHUB_BAL, ...range(10) } },
                    { name: "onClosed", location: { filePath: GITHUB_BAL, ...range(15) } },
                ],
                functions: [{ name: "runAgent", location: { filePath: GITHUB_BAL, ...range(40) } }],
            }],
        } as unknown as CDModel;

        const getFlowModel = jest.fn().mockImplementation(({ startLine }) => {
            if (startLine.line === 10) {
                return Promise.resolve({ flowModel: { nodes: [flowNode("start self.runAgent(payload)", 11)] } });
            }
            if (startLine.line === 15) {
                return Promise.resolve({
                    flowModel: { nodes: siblingCallsHelper ? [flowNode("start self.runAgent(payload)", 16)] : [] },
                });
            }
            return Promise.resolve({ flowModel: { nodes: [] } });
        });
        const deleteFlowNode = jest.fn().mockResolvedValue({});
        const getDesignModel = jest.fn().mockResolvedValue({ designModel });
        const deleteByComponentInfo = jest.fn().mockResolvedValue({});

        return {
            client: {
                getVisualizerLocation: jest.fn().mockResolvedValue({ projectPath: "/proj" }),
                getBIDiagramRpcClient: () => ({ getFlowModel, deleteFlowNode, getDesignModel, deleteByComponentInfo }),
            } as never,
            deleteFlowNode,
            deleteByComponentInfo,
            getDesignModel,
        };
    };

    it("deletes the call and the helper when no sibling reaches the agent at all", async () => {
        const { client, deleteFlowNode, deleteByComponentInfo, getDesignModel } = clientSeeing(false);

        await clearAgentCallFromHandler(client, trigger(true));

        expect(deleteFlowNode).not.toHaveBeenCalled();
        expect(getDesignModel).toHaveBeenCalledTimes(1);
        expect(deleteByComponentInfo).toHaveBeenCalledTimes(1);
        expect(deleteByComponentInfo).toHaveBeenCalledWith(expect.objectContaining({
            components: [
                expect.objectContaining({ startLine: 11, startColumn: 8, endLine: 11, endColumn: 40 }),
                expect.objectContaining({ name: "runAgent", startLine: 40 }),
            ],
        }));
    });

    it("deletes the helper even when a sibling reaches a different agent, as long as it does not call this helper", async () => {
        const { client, deleteFlowNode, deleteByComponentInfo } = clientSeeing(false);

        await clearAgentCallFromHandler(client, trigger(false));

        expect(deleteFlowNode).not.toHaveBeenCalled();
        expect(deleteByComponentInfo).toHaveBeenCalledWith(expect.objectContaining({
            components: [expect.objectContaining({ startLine: 11 }), expect.objectContaining({ name: "runAgent" })],
        }));
    });

    it("keeps the helper a sibling still calls by name", async () => {
        const { client, deleteFlowNode, deleteByComponentInfo } = clientSeeing(true);

        await clearAgentCallFromHandler(client, trigger(false));

        expect(deleteFlowNode).not.toHaveBeenCalled();
        expect(deleteByComponentInfo).toHaveBeenCalledTimes(1);
        expect(deleteByComponentInfo).toHaveBeenCalledWith(expect.objectContaining({
            components: [expect.objectContaining({ startLine: 11 })],
        }));
    });
});

describe("agents used as tools", () => {
    const CEO = "ceo-uuid";
    const MANAGER = "manager-uuid";
    const chat = {
        accessor: "post",
        path: "chat",
        location: { filePath: SERVICES_BAL, ...range(2) },
        connections: [CEO, MANAGER],
        agentCalls: [{ connection: CEO, line: 3 }],
    };
    const nested = {
        connections: [
            { symbol: "ceoAgent", location: { filePath: AGENTS_BAL, ...range(2) }, scope: "GLOBAL", kind: "Agent", uuid: CEO, delegatesTo: [MANAGER], agentTools: { engineeringManagerAgentTool: [MANAGER] }, enableFlowModel: false, sortText: "agents.bal2" },
            { symbol: "engineeringManagerAgent", location: { filePath: AGENTS_BAL, ...range(6) }, scope: "GLOBAL", kind: "Agent", uuid: MANAGER, enableFlowModel: false, sortText: "agents.bal6" },
        ],
        listeners: [],
        services: [{
            location: { filePath: SERVICES_BAL, ...range(1) },
            attachedListeners: [],
            connections: [CEO, MANAGER],
            functions: [],
            remoteFunctions: [],
            resourceFunctions: [chat],
            absolutePath: "/company",
            type: "ai:Service",
            icon: "",
            uuid: "company-service",
            enableFlowModel: true,
            sortText: "services.bal1",
        }],
    } as unknown as CDModel;

    it("shows the parent agent instead of the parent's trigger on a sub-agent", () => {
        const rows = findAgentUsages(nested, { filePath: AGENTS_BAL, startLine: 6 });
        expect(rows).toEqual([
            expect.objectContaining({
                label: "ceoAgent",
                serviceLabel: "used as a tool by",
                parentAgent: true,
                documentUri: AGENTS_BAL,
                position: expect.objectContaining({ startLine: 2 }),
            }),
        ]);
    });

    it("keeps the trigger on the parent agent", () => {
        expect(findAgentUsages(nested, { filePath: AGENTS_BAL, startLine: 2 }).map((row) => row.label)).toEqual(["Agent Chat"]);
    });

    it("resolves which agent each agent-tool hands off to", () => {
        expect(findAgentToolTargets(nested, { filePath: AGENTS_BAL, startLine: 2 })).toEqual({
            engineeringManagerAgentTool: { name: "engineeringManagerAgent", documentUri: AGENTS_BAL, position: expect.objectContaining({ startLine: 6 }) },
        });
        expect(findAgentToolTargets(nested, { filePath: AGENTS_BAL, startLine: 6 })).toEqual({});
    });

    it("lists the handler on an agent it reaches only through a helper, beside its direct calls", () => {
        const WRITER = "writer-uuid";
        const withHelper = {
            ...nested,
            connections: [
                ...nested.connections,
                { symbol: "writerAgent", location: { filePath: AGENTS_BAL, ...range(10) }, scope: "GLOBAL", kind: "Agent", uuid: WRITER, enableFlowModel: false, sortText: "agents.bal10" },
            ],
            services: [{ ...nested.services[0], connections: [CEO, MANAGER, WRITER], resourceFunctions: [{ ...chat, connections: [CEO, MANAGER, WRITER] }] }],
        } as unknown as CDModel;
        expect(findAgentUsages(withHelper, { filePath: AGENTS_BAL, startLine: 10 }).map((row) => row.label)).toEqual(["Agent Chat"]);
        expect(findAgentUsages(withHelper, { filePath: AGENTS_BAL, startLine: 6 }).map((row) => row.label)).toEqual(["ceoAgent"]);
    });

    it("excludes delegated agents from the fold when a handler records no direct calls", () => {
        const helperOnly = {
            ...nested,
            services: [{ ...nested.services[0], resourceFunctions: [{ ...chat, agentCalls: undefined }] }],
        } as unknown as CDModel;
        expect(findAgentUsages(helperOnly, { filePath: AGENTS_BAL, startLine: 6 }).map((row) => row.label)).toEqual(["ceoAgent"]);
        expect(findAgentUsages(helperOnly, { filePath: AGENTS_BAL, startLine: 2 }).map((row) => row.label)).toEqual(["Agent Chat"]);
    });
});

describe("findDurableAgentUsages", () => {
    const CLAIM = "claim-uuid";
    const PAY = "pay-uuid";
    const durableModel = {
        automation: {
            name: "automation",
            displayName: "main",
            location: { filePath: MAIN_BAL, ...range(1) },
            connections: [],
            workflows: [CLAIM],
            uuid: "auto",
        },
        connections: [],
        listeners: [],
        workflows: [
            { symbol: "claimAgent", kind: "DURABLE_AGENT", location: { filePath: AGENTS_BAL, ...range(3) }, uuid: CLAIM, attachedServices: [], attachedFunctions: [] },
            {
                symbol: "orderAgent", kind: "DURABLE_AGENT", location: { filePath: AGENTS_BAL, ...range(20) }, uuid: PAY, attachedServices: [], attachedFunctions: [],
                peers: [{ name: "claims", agentUuid: CLAIM, requiresApproval: true }],
            },
        ],
        services: [
            {
                location: { filePath: SERVICES_BAL, ...range(1) },
                absolutePath: "/agent",
                type: "http:Service",
                connections: [],
                attachedListeners: [],
                functions: [],
                remoteFunctions: [],
                resourceFunctions: [
                    { accessor: "post", path: "conversations", location: { filePath: SERVICES_BAL, ...range(3) }, connections: [], workflows: [CLAIM] },
                    { accessor: "post", path: "conversations/[string id]/messages", location: { filePath: SERVICES_BAL, ...range(6) }, connections: [], workflowSendData: { [CLAIM]: ["chat"] } },
                    { accessor: "post", path: "cases/[string caseId]/submit", location: { filePath: SERVICES_BAL, ...range(9) }, connections: [], workflowSendData: { [CLAIM]: ["chat"] } },
                    { accessor: "get", path: "conversations/[string id]/state", location: { filePath: SERVICES_BAL, ...range(12) }, connections: [] },
                ],
                uuid: "svc",
            },
        ],
    } as unknown as CDModel;

    it("lists a run row per running handler, a sends row per channel, main, and the durable agents that use it as a peer", () => {
        const usages = findDurableAgentUsages(durableModel, { filePath: AGENTS_BAL, startLine: 3, symbol: "claimAgent" });
        expect(usages.map((usage) => [usage.label, usage.serviceLabel ?? usage.typeLabel, usage.type, usage.channel])).toEqual([
            ["POST /conversations", "HTTP Service · /agent", "http:Service", undefined],
            ["POST /conversations/[string id]/messages", "HTTP Service · /agent", "http:Service", "chat"],
            ["POST /cases/[string caseId]/submit", "HTTP Service · /agent", "http:Service", "chat"],
            ["Automation", undefined, "automation", undefined],
            ["orderAgent", "used as a peer by", "agent", undefined],
        ]);
        expect(usages[1]).toMatchObject({ documentUri: SERVICES_BAL, position: { startLine: 6, startColumn: 0 }, trigger: undefined, tryIt: undefined });
        expect(usages[4].parentAgent).toBe(true);
    });

    it("lets a channel sender be deleted like any other endpoint", () => {
        const usages = findDurableAgentUsages(durableModel, { filePath: AGENTS_BAL, startLine: 3, symbol: "claimAgent" }, HTTP_CHANNELS);
        expect(usages[1].channel).toBe("chat");
        expect(usages[1].trigger).toMatchObject({ scope: "ENTRY_POINT", documentUri: SERVICES_BAL });
    });

    it("falls back to the symbol when the declaration moved, and returns nothing for an agent the model lacks", () => {
        expect(findDurableAgentUsages(durableModel, { filePath: AGENTS_BAL, startLine: 99, symbol: "claimAgent" })).toHaveLength(5);
        expect(findDurableAgentUsages(durableModel, { filePath: AGENTS_BAL, startLine: 99, symbol: "nobody" })).toEqual([]);
    });

    it("ignores a plain agent's model: durable callers live on workflows, not connections", () => {
        expect(findDurableAgentUsages(model, { filePath: AGENTS_BAL, startLine: 3, symbol: "mathTutorAgent" })).toEqual([]);
    });
});

describe("findAgentUsages for an A2A service", () => {
    const A2A_BAL = "/proj/main.bal";
    const a2aModel = {
        connections: [{ symbol: "pantryAgent", location: { filePath: AGENTS_BAL, ...range(4) }, scope: "GLOBAL", kind: "Agent", uuid: AGENT_UUID }],
        services: [
            {
                type: "a2a:Service",
                displayName: "a2a:Service",
                location: { filePath: A2A_BAL, ...range(30) },
                connections: [AGENT_UUID],
                resourceFunctions: [
                    { accessor: "post", path: "message:send", location: { filePath: A2A_BAL, ...range(31) }, connections: [AGENT_UUID] },
                    { accessor: "post", path: "message:stream", location: { filePath: A2A_BAL, ...range(32) }, connections: [AGENT_UUID] },
                    { accessor: "get", path: "tasks", location: { filePath: A2A_BAL, ...range(33) }, connections: [] },
                ],
                uuid: "a2a-svc",
            },
        ],
    } as unknown as CDModel;

    it("shows one attachment that opens the service, not one per operation", () => {
        const usages = findAgentUsages(a2aModel, { filePath: AGENTS_BAL, startLine: 4, symbol: "pantryAgent" });
        expect(usages).toHaveLength(1);
        expect(usages[0]).toMatchObject({
            label: "A2A Service",
            serviceLabel: "Agent-to-Agent",
            type: "a2a:Service",
            documentUri: A2A_BAL,
            position: { startLine: 30, startColumn: 0 },
        });
    });
});

describe("enteringUsageKeys", () => {
    const usage = (label: string) => ({ label, documentUri: "main.bal", position: { startLine: 1, startColumn: 0, endLine: 1, endColumn: 0 } });
    const chat = usage("POST /chat");
    const hook = usage("POST /hook");

    it("enters nothing on the first draw", () => {
        expect(enteringUsageKeys(undefined, [chat, hook])).toEqual([]);
    });

    it("enters only the usage that was not drawn before", () => {
        expect(enteringUsageKeys([chat], [chat, hook])).toEqual([JSON.stringify(hook)]);
    });

    it("enters nothing when a usage is removed", () => {
        expect(enteringUsageKeys([chat, hook], [chat])).toEqual([]);
    });
});

describe("schedule rows", () => {
    const SCHEDULE_BAL = "/proj/schedule.bal";
    const scheduleModel = {
        ...model,
        listeners: [
            {
                symbol: "dailyDigest",
                location: { filePath: SCHEDULE_BAL, ...range(2) },
                attachedServices: ["schedule-service"],
                uuid: "schedule-listener",
            },
        ],
        services: [
            ...(model.services ?? []),
            {
                location: { filePath: SCHEDULE_BAL, ...range(8) },
                attachedListeners: ["schedule-listener"],
                connections: [AGENT_UUID],
                functions: [
                    {
                        name: "execute",
                        location: { filePath: SCHEDULE_BAL, ...range(9) },
                        connections: [AGENT_UUID],
                    },
                ],
                remoteFunctions: [],
                resourceFunctions: [],
                absolutePath: "",
                type: "task:Service",
                icon: "task.png",
                uuid: "schedule-service",
                enableFlowModel: true,
                sortText: "schedule.bal8",
            },
        ],
    } as unknown as CDModel;

    it("shows a scheduled run under its listener's name, opening its execute method", () => {
        const row = findAgentUsages(scheduleModel, { filePath: AGENTS_BAL, startLine: 4 })
            .find((usage) => usage.type === "task:Service");
        expect(row).toMatchObject({
            label: "dailyDigest",
            serviceLabel: "Schedule",
            functionName: "execute",
            editLabel: "Edit Schedule",
            documentUri: SCHEDULE_BAL,
            position: { startLine: 9, endLine: 10 },
        });
    });
});
