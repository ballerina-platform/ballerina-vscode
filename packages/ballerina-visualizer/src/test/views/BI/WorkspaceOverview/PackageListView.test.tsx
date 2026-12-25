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

// L2: the integration type chips on the project overview. charts.orange is the faintest chip
// colour on light themes, so the Event Integration chip is mixed toward the foreground there, and
// only there: on dark and high-contrast themes the mix would only make the orange paler.
// (wso2/product-integrator#2154)

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import type { ProjectStructureResponse } from "@wso2/ballerina-core";

// The core barrel re-exports ESM-only LS transport modules jest cannot load.
jest.mock("@wso2/ballerina-core", () => ({
    SCOPE: {
        AUTOMATION: "automation",
        INTEGRATION_AS_API: "integration-as-api",
        EVENT_INTEGRATION: "event-integration",
        FILE_INTEGRATION: "file-integration",
        AI_AGENT: "ai-agent",
        MCP: "mcp-server",
        WORKFLOW: "workflow",
        LIBRARY: "library",
        ANY: "any",
    },
    DIRECTORY_MAP: { AGENT_DEFINITION: "AGENT_DEFINITION" },
    EVENT_TYPE: {},
    MACHINE_VIEW: {},
}));

jest.mock("@wso2/ballerina-rpc-client", () => ({
    useRpcContext: () => ({ rpcClient: {} }),
}));

jest.mock("@wso2/ui-toolkit", () => ({
    Codicon: (): null => null,
    Icon: (): null => null,
    Tooltip: ({ children }: any) => <>{children}</>,
    Typography: ({ children, className }: any) => <p className={className}>{children}</p>,
}));

// Which chips a card shows is decided from the project structure; this test is about how a chip
// is coloured, so each project names its own scope.
jest.mock("../../../../views/BI/PackageOverview/utils", () => ({
    getIntegrationTypes: (project: { scope: string }) => [project.scope],
}));

import { PackageListView } from "../../../../views/BI/WorkspaceOverview/PackageListView";
import { declaredValue } from "../../../cssRules";

declare global {
    // eslint-disable-next-line no-var
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LIGHT_EVENT_COLOR = "color-mix(in srgb, var(--vscode-charts-orange) 70%, var(--vscode-foreground))";

// The chip label, and the token it is drawn with when no theme override applies.
const CHIPS: Array<[scope: string, label: string, token: string]> = [
    ["automation", "Automation", "var(--vscode-charts-blue)"],
    ["integration-as-api", "API Integration", "var(--vscode-charts-green)"],
    ["event-integration", "Event Integration", "var(--vscode-charts-orange)"],
    ["file-integration", "File Integration", "var(--vscode-charts-purple)"],
    ["ai-agent", "AI Agent", "var(--vscode-terminal-ansiBlue)"],
    ["mcp-server", "MCP Server", "var(--vscode-terminal-ansiCyan)"],
    ["workflow", "Workflow", "var(--vscode-charts-yellow)"],
];

// The body classes VS Code gives a webview, one per theme type.
const THEMES = ["vscode-light", "vscode-dark", "vscode-high-contrast", "vscode-high-contrast-light"];

const expectedColor = (theme: string, scope: string, token: string): string =>
    theme === "vscode-light" && scope === "event-integration" ? LIGHT_EVENT_COLOR : token;

/**
 * The colour `element` is declared with, with var() references to custom properties resolved
 * against the rules matching it and its ancestors. VS Code's own --vscode-* variables are left
 * as written, since the test renders no theme.
 */
const resolvedColor = (element: Element): string | undefined => {
    const resolve = (value: string): string =>
        value.replace(/var\((--[\w-]+)\)/g, (reference, name: string) => {
            if (name.startsWith("--vscode-")) {
                return reference;
            }
            for (let node: Element | null = element; node; node = node.parentElement) {
                const declared = declaredValue(node, name);
                if (declared !== undefined) {
                    return resolve(declared);
                }
            }
            return reference;
        });
    const color = declaredValue(element, "color");
    return color === undefined ? undefined : resolve(color);
};

describe("PackageListView type chips", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        const projectCollection = {
            projects: CHIPS.map(([scope]) => ({
                projectName: scope,
                projectTitle: scope,
                projectPath: `/workspace/${scope}`,
                directoryMap: {},
                scope,
            })),
        } as unknown as ProjectStructureResponse;
        act(() => root.render(<PackageListView projectCollection={projectCollection} />));
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        document.body.className = "";
    });

    const chip = (label: string): Element => {
        const match = Array.from(container.querySelectorAll("div")).find(
            (element) => element.children.length === 0 && element.textContent === label
        );
        if (!match) {
            throw new Error(`No chip labelled "${label}"`);
        }
        return match;
    };

    describe.each(THEMES)("on a %s theme", (theme) => {
        beforeEach(() => {
            document.body.className = theme;
        });

        it.each(CHIPS)("colours the %s chip with its theme's token", (scope, label, token) => {
            expect(resolvedColor(chip(label))).toBe(expectedColor(theme, scope, token));
        });
    });
});
