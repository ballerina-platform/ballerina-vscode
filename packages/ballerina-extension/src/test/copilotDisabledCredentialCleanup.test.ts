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

// What `checkToken` does with a stored Choreo Cloud sign-in on a host that no longer offers one.
// It has to be dropped before anything reads it: `getAccessToken` refreshes an expired token on
// the way past, and with the sign-in switched off that refresh throws, so a credential checked
// through it would survive exactly where it had already stopped working. It also answers an
// `ANTHROPIC_API_KEY` from the environment ahead of storage, which would hide the stored one
// from a check made after it.

let signInEnabled = true;
let stored: { loginMethod: string } | undefined;
/** Set while a stored BI_INTEL credential is expired: what its refresh does once the switch is off. */
let storedIsExpired = false;

class CopilotTokenExchangeUnavailableError extends Error {}

const cleared: string[] = [];

jest.mock("@wso2/ballerina-core", () => ({
    LoginMethod: { BI_INTEL: "biIntel", ANTHROPIC_KEY: "anthropic_key", AWS_BEDROCK: "aws_bedrock", VERTEX_AI: "vertex_ai" },
}));
jest.mock("../utils/ai/auth", () => ({
    CopilotTokenExchangeUnavailableError,
    getAuthCredentials: async () => stored,
    clearAuthCredentials: async () => {
        cleared.push(stored?.loginMethod ?? "none");
        stored = undefined;
    },
    getAccessToken: async () => {
        // Priority 1 in the real one: the environment's key, ahead of anything stored.
        if (process.env.ANTHROPIC_API_KEY) {
            return { loginMethod: "anthropic_key", secrets: { apiKey: process.env.ANTHROPIC_API_KEY } };
        }
        if (stored?.loginMethod === "biIntel" && storedIsExpired) {
            // The refresh the real one makes before returning an expired token, with the switch off.
            throw new CopilotTokenExchangeUnavailableError();
        }
        return stored;
    },
    getLoginMethod: async () => stored?.loginMethod,
    storeBiIntelCredentials: async () => undefined,
    isPlatformExtensionAvailable: () => false,
    isDevantUserLoggedIn: async () => false,
    exchangeForCopilotToken: async () => undefined,
    isCopilotTokenExchangeAvailable: () => signInEnabled,
}));
jest.mock("../utils/config", () => ({
    copilotName: () => "Copilot",
    isCopilotCloudSignInEnabled: () => signInEnabled,
}));
jest.mock("../BalExtensionContext", () => ({
    extension: { context: { secrets: { get: async () => undefined, delete: async () => undefined, store: async () => undefined } } },
}));
jest.mock("../utils/cloud-auth", () => ({ inspectPlatformAPI: async () => undefined }));
jest.mock("../features/ai/utils/ai-client", () => ({ ANTHROPIC_HAIKU: "haiku", getBedrockRegionalPrefix: () => "" }));
jest.mock("../views/ai-panel/modelAccess", () => ({
    anthropicAwsModelNotFoundMessage: () => "",
    bedrockModelAccessMessage: () => "",
    isAnthropicModelNotFound: () => false,
    isBedrockModelAccessError: () => false,
    vertexSignInFailureMessage: () => "",
}));
jest.mock("@wso2/wso2-platform-core", () => ({ WICommandIds: {} }));
jest.mock("@ai-sdk/anthropic", () => ({ createAnthropic: () => () => undefined }));
jest.mock("@ai-sdk/amazon-bedrock/anthropic", () => ({ createBedrockAnthropic: () => () => undefined }));
jest.mock("@ai-sdk/anthropic-aws", () => ({ createAnthropicAws: () => () => undefined }));
jest.mock("@ai-sdk/google-vertex/anthropic", () => ({ createVertexAnthropic: () => () => undefined }));
jest.mock("ai", () => ({ generateText: async () => ({ text: "" }) }));

import { checkToken } from "../views/ai-panel/utils";

beforeEach(() => {
    signInEnabled = true;
    stored = undefined;
    storedIsExpired = false;
    cleared.length = 0;
    delete process.env.ANTHROPIC_API_KEY;
});

afterEach(() => {
    delete process.env.ANTHROPIC_API_KEY;
});

describe("a stored Choreo Cloud sign-in on a host that no longer offers one", () => {
    it("is dropped, and the person is left signed out rather than on Copilot", async () => {
        signInEnabled = false;
        stored = { loginMethod: "biIntel" };

        expect(await checkToken()).toBeUndefined();
        expect(cleared).toEqual(["biIntel"]);
    });

    // The reason it is read from storage and not through `getAccessToken`.
    it("is dropped before the refresh that would throw, when its token has expired", async () => {
        signInEnabled = false;
        stored = { loginMethod: "biIntel" };
        storedIsExpired = true;

        await expect(checkToken()).resolves.toBeUndefined();
        expect(cleared).toEqual(["biIntel"]);
    });

    // The other reason: the environment's key answers first, so a check made after it never sees
    // the stored credential that `getTokenForDefaultModel` and the SSO listener would still find.
    it("is dropped even where an ANTHROPIC_API_KEY hides it, and that key still answers", async () => {
        signInEnabled = false;
        stored = { loginMethod: "biIntel" };
        process.env.ANTHROPIC_API_KEY = "sk-ant-from-the-environment";

        expect(await checkToken()).toMatchObject({ loginMethod: "anthropic_key" });
        expect(cleared).toEqual(["biIntel"]);
    });

    it("leaves another provider's credential alone", async () => {
        signInEnabled = false;
        stored = { loginMethod: "anthropic_key" };

        expect(await checkToken()).toMatchObject({ loginMethod: "anthropic_key" });
        expect(cleared).toEqual([]);
    });

    it("is kept where the host does offer the sign-in", async () => {
        signInEnabled = true;
        stored = { loginMethod: "biIntel" };

        expect(await checkToken()).toMatchObject({ loginMethod: "biIntel" });
        expect(cleared).toEqual([]);
    });
});
