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

export interface Described {
    group: string;
    title: string;
}

const OPERATIONS: Record<string, Described> = {
    "post message:send": { group: "Core", title: "Send message" },
    "get tasks/{}": { group: "Core", title: "Get task" },
    "post tasks/{}/cancel": { group: "Core", title: "Cancel task" },
    "get tasks": { group: "Core", title: "List tasks" },
    "post message:stream": { group: "Streaming", title: "Stream message" },
    "get tasks/{}/subscribe": { group: "Streaming", title: "Subscribe to task" },
    "post tasks/{}/pushNotificationConfigs": { group: "Push notifications", title: "Create push notification config" },
    "get tasks/{}/pushNotificationConfigs": { group: "Push notifications", title: "List push notification configs" },
    "get tasks/{}/pushNotificationConfigs/{}": { group: "Push notifications", title: "Get push notification config" },
    "delete tasks/{}/pushNotificationConfigs/{}": { group: "Push notifications", title: "Delete push notification config" },
    "get extendedAgentCard": { group: "Agent card", title: "Get extended agent card" },
};

// A JSON-RPC operation is a remote function named for the method, so it has no accessor or path. It is the same
// operation as the HTTP+JSON one it is listed against, which gives it its group, title and order.
const JSON_RPC_OPERATIONS: Record<string, string> = {
    sendMessage: "post message:send",
    getTask: "get tasks/{}",
    cancelTask: "post tasks/{}/cancel",
    listTasks: "get tasks",
    sendStreamingMessage: "post message:stream",
    subscribeToTask: "get tasks/{}/subscribe",
    createTaskPushNotificationConfig: "post tasks/{}/pushNotificationConfigs",
    listTaskPushNotificationConfigs: "get tasks/{}/pushNotificationConfigs",
    getTaskPushNotificationConfig: "get tasks/{}/pushNotificationConfigs/{}",
    deleteTaskPushNotificationConfig: "delete tasks/{}/pushNotificationConfigs/{}",
    getExtendedAgentCard: "get extendedAgentCard",
};

export const JSON_RPC = "RPC";

export const CORE = "Core";

export const GROUP_ORDER = [CORE, "Streaming", "Push notifications", "Agent card"];
export const OTHER = "Other";

export function a2aPathOf(name: string): string {
    return (name ?? "").replace(/\\/g, "").replace(/\[\s*\w+\s+(\w+)\s*\]/g, "{$1}");
}

export function describeA2aOperation(
    accessor: string, name: string
): Described & { method: string; path: string; order: number; core: boolean } {
    const rpcKey = accessor ? undefined : JSON_RPC_OPERATIONS[(name ?? "").trim()];
    const method = (accessor || "post").toLowerCase();
    const path = rpcKey ? name.trim().replace(/^./, (first) => first.toUpperCase()) : a2aPathOf(name);
    const key = rpcKey ?? `${method} ${path.replace(/\{[^}]*\}/g, "{}")}`;
    const known = OPERATIONS[key];
    const position = Object.keys(OPERATIONS).indexOf(key);
    return {
        group: known?.group ?? OTHER, title: known?.title ?? path, method: rpcKey ? JSON_RPC : method.toUpperCase(), path,
        order: position < 0 ? Number.MAX_SAFE_INTEGER : position,
        core: known?.group === CORE,
    };
}

// The service property the language server fills with the other A2A services on the same HTTP listener, each as
// `fileName|startLine|startOffset|endLine|endOffset`.
export const SHARED_SERVICES = "sharedServices";

interface Operation {
    enabled?: boolean;
    kind?: string;
    accessor?: { value?: string };
    name?: { value?: string };
}

/** The operations of a service that belong to a group. */
export function groupFunctions<T extends Operation>(functions: T[], group: string): T[] {
    return functions.filter((model) =>
        model.enabled && (model.kind === "REMOTE" || model.kind === "RESOURCE")
        && describeA2aOperation(model.accessor?.value, model.name?.value).group === group);
}

/** The path of a file that sits next to the given one. */
export function siblingFilePath(filePath: string, fileName: string): string {
    const slash = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
    return slash < 0 ? fileName : filePath.slice(0, slash + 1) + fileName;
}
