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

/**
 * The agent's `tools` list, as the toolkit forms (MCP and A2A) update it. Pure, so it is tested without the RPC
 * manager.
 */

/** The entries of a list's source text such as `[a, b]`; anything that isn't a list has none. */
export function toolNames(list: string): string[] {
    const trimmed = list.trim();
    if (!trimmed.startsWith("[") || !trimmed.endsWith("]")) {
        return [];
    }
    return trimmed.slice(1, -1).split(",").map((entry) => entry.trim()).filter(Boolean);
}

/**
 * Adds `name` to the value of an agent's `tools` property, which is either the list's source text or the form's list
 * of entries. A name that is already there keeps its place.
 */
export function addToolToList(tools: unknown, name: string): unknown {
    if (Array.isArray(tools)) {
        if (!tools.some((tool: any) => tool.value === name)) {
            tools.push({ metadata: { label: name, description: "" }, value: name, optional: false, editable: false });
        }
        return tools;
    }
    const entries = typeof tools === "string" ? toolNames(tools) : [];
    return `[${entries.includes(name) ? entries.join(", ") : [...entries, name].join(", ")}]`;
}
