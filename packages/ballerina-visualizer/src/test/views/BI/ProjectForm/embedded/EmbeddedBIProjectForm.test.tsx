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

// L2: which screen the WSO2 Integrator Create flow shows, for every outcome of its handshake
// with the Ballerina extension.
//
// The form asks the extension for its wizard capabilities over the websocket bridge before it
// shows anything. When that probe fails or times out it shows "Update required", which is what
// every user saw when 6.0.2's bridge crashed (wso2/product-integrator#3135). The screens it
// routes to are stubbed to markers; the bridge clients are fakes the test controls.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as any).React = React;

/** The fake `BiWsClient` the form creates for the probe; each test sets its answers. */
let mockWizard: { getWizardCapabilities: jest.Mock; getWorkspaceSupport: jest.Mock; dispose: jest.Mock };
const mockEmbeddedRpcs: Array<{ dispose: jest.Mock }> = [];

jest.mock("../../../../../views/BI/wsManager/WsClient", () => ({
    __esModule: true,
    BiWsClient: jest.fn(() => mockWizard),
}));
jest.mock("../../../../../views/BI/ProjectForm/embedded/wsRpc", () => ({
    __esModule: true,
    EmbeddedWsRpc: jest.fn(() => {
        const rpc = { dispose: jest.fn() };
        mockEmbeddedRpcs.push(rpc);
        return rpc;
    }),
    createCompositeClient: jest.fn(() => ({ composite: true })),
}));

jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    ProductMode: { BALLERINA: "ballerina", INTEGRATOR: "integrator", AGENT_BUILDER: "agent-builder" },
}));
jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    ProgressIndicator: (): null => null,
    Typography: ({ children }: any) => <div>{children}</div>,
}));
jest.mock("@tanstack/react-query", () => ({
    __esModule: true,
    QueryClient: jest.fn(),
    QueryClientProvider: ({ children }: any) => <>{children}</>,
}));
jest.mock("../../../../../views/BI/wsManager/WsClientContext", () => ({
    __esModule: true,
    BiWsClientProvider: ({ children }: any) => <>{children}</>,
}));
jest.mock("../../../../../views/BI/ProjectForm/embedded/integrator-form/context/WsClientContext", () => ({
    __esModule: true,
    WsClientProvider: ({ children }: any) => <>{children}</>,
}));
jest.mock("../../../../../views/BI/ProjectForm/embedded/integrator-form/providers", () => ({
    __esModule: true,
    CloudContextProvider: ({ children }: any) => <>{children}</>,
}));
jest.mock("../../../../../views/BI/ProjectForm/embedded/integrator-form/shared/CreateFlowShell", () => ({
    __esModule: true,
    CreateFlowShell: ({ children }: any) => <section>{children}</section>,
}));
// The screens the form routes to, as markers.
jest.mock("../../../../../views/BI/ProjectForm/embedded/integrator-form/CreateProjectChooser", () => ({
    __esModule: true,
    CreateProjectChooser: ({ workspaceSupportPending }: any) => <div>[project chooser{workspaceSupportPending ? ", Next pending" : ""}]</div>,
}));
jest.mock("../../../../../views/BI/ProjectForm/embedded/integrator-form/StandaloneCreateChooser", () => ({
    __esModule: true,
    StandaloneCreateChooser: () => <div>[standalone chooser]</div>,
}));
jest.mock("../../../../../views/BI/ProjectForm/embedded/integrator-form", () => ({
    __esModule: true,
    BIProjectForm: () => <div>[legacy integration form]</div>,
}));
jest.mock("../../../../../views/BI/ProjectForm/embedded/integrator-form/ProjectCreationView", () => ({
    __esModule: true,
    ProjectCreationView: () => <div>[legacy project form]</div>,
}));
jest.mock("../../../../../views/BI/ProjectForm/embedded/integrator-form/LibraryCreationView", () => ({
    __esModule: true,
    LibraryCreationView: () => <div>[library form]</div>,
}));
jest.mock("../../../../../views/BI/CreateIntegrationWizard", () => ({
    __esModule: true,
    CreateIntegrationWizard: () => <div>[integration wizard]</div>,
}));

import EmbeddedBIProjectForm, { EmbeddedFormMode } from "../../../../../views/BI/ProjectForm/embedded/EmbeddedBIProjectForm";

const COORDS = { host: "127.0.0.1", port: 50123, token: "t" };
const UPDATE_REQUIRED = "Creating a project requires a newer version of the Ballerina extension.";
const never = () => new Promise<never>(() => undefined);

describe("EmbeddedBIProjectForm handshake", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        mockWizard = { getWizardCapabilities: jest.fn(), getWorkspaceSupport: jest.fn(never), dispose: jest.fn() };
        mockEmbeddedRpcs.length = 0;
        jest.spyOn(console, "warn").mockImplementation(() => undefined);
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    async function renderForm(mode: EmbeddedFormMode, bootstrap: () => Promise<unknown> = async () => COORDS) {
        await act(async () => {
            root.render(<EmbeddedBIProjectForm wsClient={{ getBiFormWsBootstrap: bootstrap } as any} mode={mode} />);
        });
        await flush();
    }

    /** Lets the form's async start-up (bootstrap, probe, state updates) settle. */
    async function flush() {
        for (let i = 0; i < 5; i++) {
            await act(async () => { await Promise.resolve(); });
        }
    }

    const shown = () => container.textContent;

    // Every probe outcome in `create` mode, the WSO2 Integrator welcome's Create button.
    it.each([
        ["supports the wizard and workspaces", async () => ({ threeStepWizard: true, version: 2, isWorkspaceSupported: true }), "[project chooser]"],
        ["supports the wizard but not workspaces", async () => ({ threeStepWizard: true, version: 2, isWorkspaceSupported: false }), "[standalone chooser]"],
        ["has not settled workspace support yet", async () => ({ threeStepWizard: true, version: 2 }), "[project chooser, Next pending]"],
        ["answers without the wizard capability", async () => ({ version: 1 }), UPDATE_REQUIRED],
        ["rejects the probe", async () => { throw new Error("Request failed for \"getWizardCapabilities\""); }, UPDATE_REQUIRED],
    ])("create mode, when the extension %s, shows the right screen", async (_case, capabilities, expected) => {
        mockWizard.getWizardCapabilities.mockImplementation(capabilities);
        await renderForm("create");
        expect(shown()).toContain(expected);
    });

    it("create mode shows Update required when the probe gets no answer within 5 seconds", async () => {
        // 6.0.2: the bridge crashed on the probe's frame, so no reply ever came.
        jest.useFakeTimers();
        mockWizard.getWizardCapabilities.mockImplementation(never);
        await renderForm("create");
        expect(shown()).toContain("Connecting to the integration service");

        await act(async () => { jest.advanceTimersByTime(4_999); });
        await flush();
        expect(shown()).not.toContain(UPDATE_REQUIRED);

        await act(async () => { jest.advanceTimersByTime(1); });
        await flush();
        expect(shown()).toContain(UPDATE_REQUIRED);
        expect(mockWizard.dispose).toHaveBeenCalled();
    });

    it("create mode enables Next once workspace support settles in the background", async () => {
        let settle!: (value: { isWorkspaceSupported: boolean }) => void;
        mockWizard.getWizardCapabilities.mockResolvedValue({ threeStepWizard: true, version: 2 });
        mockWizard.getWorkspaceSupport.mockImplementation(() => new Promise((resolve) => { settle = resolve; }));
        await renderForm("create");
        expect(shown()).toContain("[project chooser, Next pending]");

        await act(async () => settle({ isWorkspaceSupported: true }));
        await flush();
        expect(shown()).toContain("[project chooser]");
        expect(shown()).not.toContain("Next pending");
    });

    it("create mode reports a bridge that cannot start instead of waiting forever", async () => {
        await renderForm("create", async () => { throw new Error("Failed to allocate the WebSocket port."); });
        expect(shown()).toContain("Unable to start the integration service");
        expect(shown()).toContain("Failed to allocate the WebSocket port.");
    });

    it("integration mode shows the wizard when the extension supports it", async () => {
        mockWizard.getWizardCapabilities.mockResolvedValue({ threeStepWizard: true, version: 2, isWorkspaceSupported: true });
        await renderForm("integration");
        expect(shown()).toContain("[integration wizard]");
        expect(mockEmbeddedRpcs).toHaveLength(0);
    });

    it("integration mode falls back to the legacy form for an extension without the wizard", async () => {
        mockWizard.getWizardCapabilities.mockRejectedValue(new Error("No handler"));
        await renderForm("integration");
        expect(shown()).toContain("[legacy integration form]");
        expect(mockWizard.dispose).toHaveBeenCalled();
    });

    it.each([
        ["project", "[legacy project form]"],
        ["library", "[library form]"],
    ] as const)("%s mode shows its form without probing the wizard", async (mode, expected) => {
        await renderForm(mode);
        expect(shown()).toContain(expected);
        expect(mockWizard.getWizardCapabilities).not.toHaveBeenCalled();
    });

    it("closes its bridge connections when unmounted", async () => {
        mockWizard.getWizardCapabilities.mockResolvedValue({ threeStepWizard: true, version: 2, isWorkspaceSupported: true });
        await renderForm("create");
        act(() => root.unmount());
        root = createRoot(container);
        expect(mockEmbeddedRpcs.every((rpc) => rpc.dispose.mock.calls.length === 1)).toBe(true);
        expect(mockWizard.dispose).toHaveBeenCalled();
    });
});
