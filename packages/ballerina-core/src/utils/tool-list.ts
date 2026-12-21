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

// The source of an agent's `tools` list, for reading it. The language server does the editing.

/** The entries of a list literal. */
export interface ToolListSource {
    entries: string[];
}

/**
 * The entries of a list literal such as `[a, check getTool(a, b)]`, split on the commas that sit outside quotes,
 * brackets and comments. Undefined for anything else — a variable, a call, a list with something after it — and for a
 * list that never closes.
 */
export function parseToolListSource(source: string): ToolListSource | undefined {
    const text = (source ?? "").trim();
    if (!text.startsWith("[") || !text.endsWith("]")) {
        return undefined;
    }
    const entries: string[] = [];
    let depth = 0;
    let entry = "";
    const endEntry = () => {
        if (entry.trim() !== "") {
            entries.push(entry.trim());
        }
        entry = "";
    };
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === '"' || ch === "`") {
            // A string or a template: its text is the entry's, up to the closing quote.
            const start = i;
            for (i++; i < text.length && text[i] !== ch; i++) {
                if (ch === '"' && text[i] === "\\") {
                    i++;
                }
            }
            if (i >= text.length) {
                return undefined;
            }
            entry += text.slice(start, i + 1);
            continue;
        }
        if (ch === "/" && text[i + 1] === "/") {
            while (i < text.length && text[i] !== "\n") {
                i++;
            }
            entry += "\n";
            continue;
        }
        if (ch === "[" || ch === "{" || ch === "(") {
            depth++;
            if (depth === 1) {
                continue;
            }
        } else if (ch === "]" || ch === "}" || ch === ")") {
            depth--;
            if (depth === 0) {
                // The list closes here, so it is the whole text only when this is its last character.
                if (i !== text.length - 1 || ch !== "]") {
                    return undefined;
                }
                endEntry();
                return { entries };
            }
            if (depth < 0) {
                return undefined;
            }
        } else if (ch === "," && depth === 1) {
            endEntry();
            continue;
        }
        entry += ch;
    }
    return undefined;
}

/**
 * Why the `tools` value of an agent node cannot be edited, for a control to say so before it is used. Undefined when
 * it can: a list the language server split into entries, no list yet, or the source of a list literal.
 */
export function toolListEditError(value: unknown): string | undefined {
    if (typeof value !== "string") {
        return undefined;
    }
    const text = value.trim();
    if (text === "" || text === "()" || parseToolListSource(text)) {
        return undefined;
    }
    return "The agent's tools are not written as a list, so they cannot be changed here. Edit them in the code.";
}
