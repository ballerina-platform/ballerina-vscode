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

// What the sign-in view offers, over the two answers it asks the host for: whether a Choreo Cloud
// session can be exchanged for a Copilot token here at all, and whether the extension holding that
// session is installed. They decide different things, and neither the sign-in nor the install
// prompt may be offered where it leads nowhere — the cloud editor with the sign-in switched off,
// or a deployment with no Copilot backend, offers neither. The person's own AI providers are
// offered in every case.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

declare global {
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let canExchange: () => Promise<boolean>;
let platformInstalled: () => Promise<boolean>;

jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    AIMachineEventType: {},
    ChoreoIcon: (): null => null,
    ProductMode: { BALLERINA: "ballerina", INTEGRATOR: "integrator", AGENT_BUILDER: "agent-builder" },
}));

jest.mock("@wso2/ballerina-rpc-client", () => ({
    __esModule: true,
    useRpcContext: () => ({
        rpcClient: {
            getAiPanelRpcClient: () => ({
                isPlatformExtensionAvailable: () => platformInstalled(),
                isCopilotTokenExchangeAvailable: () => canExchange(),
            }),
            getCommonRpcClient: () => ({ executeCommand: jest.fn() }),
            sendAIStateEvent: jest.fn(),
        },
    }),
}));

jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    Icon: (): null => null,
    ThemeColors: {},
    Typography: ({ children }: { children?: React.ReactNode }) => <p>{children}</p>,
}));

jest.mock("../../components/AgentStatusOrb/CopilotOrb", () => ({
    __esModule: true,
    CopilotOrb: () => <i data-testid="copilot-orb" />,
}));

jest.mock("../../components/AgentStatusOrb/orbTheme", () => ({
    __esModule: true,
    useOrbColors: () => ["c0", "c1", "c2"],
}));

jest.mock("../../components/AgentStatusOrb/shared", () => ({
    __esModule: true,
    ACCENT_FRAME: ["f0", "f1", "f2"],
    ACCENT_SPHERE: ["s0", "s1", "s2"],
    AGENT_BUILDER_ORB_COLORS: { idle: ["a0", "a1", "a2"] },
    frameTriple: (base: string) => [base, base, base],
    IconOverlay: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    OrbAura: ({ children }: { children?: React.ReactNode }) => <div data-testid="ab-orb">{children}</div>,
    ORB_ENERGY: { idle: 0 },
    Sphere: () => <i data-testid="sphere" />,
}));

jest.mock("../../hooks/useProductMode", () => ({
    __esModule: true,
    useAssistantName: () => "Choreo Integrator Copilot",
    useAssistantTagline: () => "The tagline",
    useProductMode: () => "integrator",
}));

import LoginPanel from "./LoginPanel";

const SIGN_IN = "Login using your Choreo Cloud account";
const INSTALL = "Install the Choreo Integrator extension";
const OWN_PROVIDERS = ["Anthropic API Key", "AWS Bedrock", "Google Vertex AI"];

const yes = () => Promise.resolve(true);
const no = () => Promise.resolve(false);
const never = () => new Promise<boolean>(() => undefined);
const fails = () => Promise.reject(new Error("rpc down"));

describe("what the Copilot sign-in view offers", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        canExchange = yes;
        platformInstalled = yes;
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const render = async () => {
        // A fresh tree per render: a case that renders twice swaps in a new client, and React
        // would otherwise keep the mounted panel and the answers it already held.
        act(() => root.unmount());
        root = createRoot(container);
        // No retries: a rejected availability answer should settle, not be asked three times over.
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await act(async () => {
            root.render(
                <QueryClientProvider client={client}>
                    <LoginPanel />
                </QueryClientProvider>,
            );
        });
        // The queries settle a tick after the render's own microtask flush, so the first paint
        // shows neither answer. Drain the macrotask queue before reading, or every case would
        // assert against the view as it looks before the host has answered -- which is one of
        // the cases below, and would pass for the wrong reason everywhere else.
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
    };
    const text = () => container.textContent ?? "";

    const CASES: ReadonlyArray<{
        name: string;
        exchange: () => Promise<boolean>;
        installed: () => Promise<boolean>;
        signIn: boolean;
        install: boolean;
    }> = [
        // The deployment has a Copilot backend and the sign-in is not switched off.
        { name: "the sign-in is available and the Integrator is installed", exchange: yes, installed: yes, signIn: true, install: false },
        { name: "the sign-in is available but the Integrator is not installed", exchange: yes, installed: no, signIn: false, install: true },
        // The cloud editor with the sign-in switched off, or a deployment with no Copilot backend.
        // Installing the Integrator would change nothing, so it is not offered either.
        { name: "the sign-in is unavailable, Integrator installed", exchange: no, installed: yes, signIn: false, install: false },
        { name: "the sign-in is unavailable and the Integrator is not installed", exchange: no, installed: no, signIn: false, install: false },
        // Nothing is drawn on a guess, in either direction.
        { name: "the host has not answered yet", exchange: never, installed: never, signIn: false, install: false },
        { name: "the host could not be asked", exchange: fails, installed: fails, signIn: false, install: false },
        { name: "only the exchange answer is outstanding", exchange: never, installed: yes, signIn: false, install: false },
    ];

    for (const { name, exchange, installed, signIn, install } of CASES) {
        it(`${signIn ? "offers" : "does not offer"} the Choreo Cloud sign-in and ${install ? "offers" : "does not offer"} the install prompt when ${name}`, async () => {
            canExchange = exchange;
            platformInstalled = installed;

            await render();

            expect(text().includes(SIGN_IN)).toBe(signIn);
            expect(text().includes(INSTALL)).toBe(install);
        });
    }

    it("offers the person's own AI providers whatever the host answers", async () => {
        for (const { exchange, installed } of CASES) {
            canExchange = exchange;
            platformInstalled = installed;

            await render();

            for (const provider of OWN_PROVIDERS) {
                expect(text()).toContain(provider);
            }
        }
    });

    it("says 'or' only where something is offered above the providers", async () => {
        await render();
        expect(text()).toContain("Or use your own AI provider");

        canExchange = no;
        await render();
        expect(text()).toContain("Use your own AI provider");
        expect(text()).not.toContain("Or use your own AI provider");
    });
});
