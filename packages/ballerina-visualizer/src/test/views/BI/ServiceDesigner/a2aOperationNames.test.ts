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

import { a2aPathOf, describeA2aOperation, groupFunctions, siblingFilePath } from "../../../../views/BI/ServiceDesigner/a2aOperationNames";

describe("A2A operations", () => {
    it("writes path parameters as {name} and drops escapes", () => {
        expect(a2aPathOf("message\\:send")).toBe("message:send");
        expect(a2aPathOf("tasks/[string id]/pushNotificationConfigs/[string configId]"))
            .toBe("tasks/{id}/pushNotificationConfigs/{configId}");
    });

    it("names and groups every operation the generated service has", () => {
        const described = (accessor: string, name: string) => {
            const { group, title, method } = describeA2aOperation(accessor, name);
            return `${group} | ${title} | ${method}`;
        };
        expect(described("post", "message\\:send")).toBe("Core | Send message | POST");
        expect(described("post", "message\\:stream")).toBe("Streaming | Stream message | POST");
        expect(described("get", "tasks")).toBe("Core | List tasks | GET");
        expect(described("get", "tasks/[string id]")).toBe("Core | Get task | GET");
        expect(described("post", "tasks/[string id]/cancel")).toBe("Core | Cancel task | POST");
        expect(described("get", "tasks/[string id]/subscribe")).toBe("Streaming | Subscribe to task | GET");
        expect(described("post", "tasks/[string id]/pushNotificationConfigs"))
            .toBe("Push notifications | Create push notification config | POST");
        expect(described("get", "tasks/[string id]/pushNotificationConfigs/[string configId]"))
            .toBe("Push notifications | Get push notification config | GET");
        expect(described("delete", "tasks/[string id]/pushNotificationConfigs/[string configId]"))
            .toBe("Push notifications | Delete push notification config | DELETE");
    });

    it("keeps an operation it does not know under Other, with its own path", () => {
        expect(describeA2aOperation("put", "things/[string id]")).toMatchObject({ group: "Other", title: "things/{id}", method: "PUT" });
    });

    it("orders a group the same way whatever order the source has them in", () => {
        const order = (accessor: string, name: string) => describeA2aOperation(accessor, name).order;
        expect(order("post", "message\\:send")).toBeLessThan(order("get", "tasks/[string id]"));
        expect(order("get", "tasks/[string id]")).toBeLessThan(order("post", "tasks/[string id]/cancel"));
        expect(order("post", "tasks/[string id]/cancel")).toBeLessThan(order("get", "tasks"));
        expect(order("post", "message\\:stream")).toBeLessThan(order("get", "tasks/[string id]/subscribe"));
    });

    it("puts the core operations in one Core group, and nothing else", () => {
        const core = (accessor: string, name: string) => describeA2aOperation(accessor, name).core;
        expect(core("post", "message\\:send")).toBe(true);
        expect(core("get", "tasks/[string id]")).toBe(true);
        expect(core("post", "tasks/[string id]/cancel")).toBe(true);
        expect(core("get", "tasks")).toBe(true);
        expect(core("post", "message\\:stream")).toBe(false);
        expect(core("get", "tasks/[string id]/subscribe")).toBe(false);
        expect(core("post", "tasks/[string id]/pushNotificationConfigs")).toBe(false);
    });

    it("lists a JSON-RPC remote function as the same operation, named as it is on the wire", () => {
        const described = (name: string) => {
            const { group, title, method, path } = describeA2aOperation("", name);
            return `${group} | ${title} | ${method} | ${path}`;
        };
        expect(described("sendMessage")).toBe("Core | Send message | RPC | SendMessage");
        expect(described("getTask")).toBe("Core | Get task | RPC | GetTask");
        expect(described("sendStreamingMessage")).toBe("Streaming | Stream message | RPC | SendStreamingMessage");
        expect(described("subscribeToTask")).toBe("Streaming | Subscribe to task | RPC | SubscribeToTask");
        expect(described("deleteTaskPushNotificationConfig"))
            .toBe("Push notifications | Delete push notification config | RPC | DeleteTaskPushNotificationConfig");
        expect(described("getExtendedAgentCard")).toBe("Agent card | Get extended agent card | RPC | GetExtendedAgentCard");
    });

    it("orders and groups the JSON-RPC operations like the HTTP+JSON ones", () => {
        const order = (name: string) => describeA2aOperation("", name).order;
        expect(order("sendMessage")).toBeLessThan(order("getTask"));
        expect(order("getTask")).toBeLessThan(order("cancelTask"));
        expect(order("sendStreamingMessage")).toBeLessThan(order("subscribeToTask"));
        expect(describeA2aOperation("", "sendMessage").core).toBe(true);
        expect(describeA2aOperation("", "sendStreamingMessage").core).toBe(false);
    });

    it("keeps a remote function it does not know under Other", () => {
        expect(describeA2aOperation("", "ping")).toMatchObject({ group: "Other", title: "ping", method: "POST" });
    });

    it("picks the operations of a group out of a service, whichever binding it serves", () => {
        const op = (kind: string, name: string, accessor?: string, enabled = true) =>
            ({ kind, enabled, name: { value: name }, accessor: accessor ? { value: accessor } : undefined });
        const rpc = [op("REMOTE", "sendMessage"), op("REMOTE", "sendStreamingMessage"),
            op("REMOTE", "subscribeToTask"), op("DEFAULT", "init")];
        expect(groupFunctions(rpc, "Streaming").map((m) => m.name.value)).toEqual(["sendStreamingMessage", "subscribeToTask"]);
        const rest = [op("RESOURCE", "message\\:stream", "post"), op("RESOURCE", "tasks/[string id]/subscribe", "get"),
            op("RESOURCE", "message\\:send", "post"), op("RESOURCE", "tasks/[string id]/pushNotificationConfigs", "post", false)];
        expect(groupFunctions(rest, "Streaming")).toHaveLength(2);
        expect(groupFunctions(rest, "Push notifications")).toHaveLength(0);
    });

    it("finds a file next to the service's", () => {
        expect(siblingFilePath("/work/pkg/main.bal", "agents.bal")).toBe("/work/pkg/agents.bal");
        expect(siblingFilePath("C:\\work\\pkg\\main.bal", "agents.bal")).toBe("C:\\work\\pkg\\agents.bal");
        expect(siblingFilePath("main.bal", "agents.bal")).toBe("agents.bal");
    });
});
