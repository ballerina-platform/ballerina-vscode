// Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com/) All Rights Reserved.

// WSO2 LLC. licenses this file to you under the Apache License,
// Version 2.0 (the "License"); you may not use this file except
// in compliance with the License.
// You may obtain a copy of the License at

// http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing,
// software distributed under the License is distributed on an
// "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
// KIND, either express or implied. See the License for the
// specific language governing permissions and limitations
// under the License.

import { createAnthropic } from "@ai-sdk/anthropic";
import { getProductMode, isInDevant } from "../../../utils/config";
import { LanguageModel, ModelMessage } from "ai";
import { window } from "vscode";
import { createBedrockAnthropic } from "@ai-sdk/amazon-bedrock/anthropic";
import { createAnthropicAws } from "@ai-sdk/anthropic-aws";
import { createVertexAnthropic } from "@ai-sdk/google-vertex/anthropic";
import { copilotTokenEnv, CopilotTokenExchangeUnavailableError, getAccessToken, getLoginMethod, refreshBiIntelSecrets, getAwsBedrockCredentials, getVertexAiCredentials, getAnthropicAwsCredentials } from "../../../utils/ai/auth";
import { AIStateMachine } from "../../../views/ai-panel/aiMachine";
import { getBackendUrl, getBackendUrlFor, toBackend } from "../utils";
import { LLM_API_BASE_PATH, loginRequiredWarning, signInToCopilot } from "../constants";
import { AIMachineEventType, AnthropicKeySecrets, AnthropicAwsSecrets, LoginMethod, BIIntelSecrets, ProductMode } from "@wso2/ballerina-core";
import { AnthropicEffort, resolveHaikuObjectModelOptions, resolveProviderModelOptions, ThinkingDisplay } from "./provider-model-options";

export const ANTHROPIC_HAIKU = "claude-haiku-5-5";
export const ANTHROPIC_SONNET = "claude-sonnet-5-5";

export const USAGE_LIMIT_EXCEEDED_MESSAGE = "Usage limit exceeded.";

export type AnthropicModel =
    | typeof ANTHROPIC_HAIKU
    | typeof ANTHROPIC_SONNET;

/**
 * Maps AWS regions to their corresponding Bedrock inference profile prefixes
 * @param region - AWS region string (e.g., 'us-east-1', 'eu-west-1', 'ap-southeast-1')
 * @returns The appropriate regional prefix for Bedrock model IDs
 */
export function getBedrockRegionalPrefix(region: string): string {
    const regionPrefix = region.split('-')[0].toLowerCase();
    
    switch (regionPrefix) {
        case 'us':
            return region.startsWith('us-gov-') ? 'us-gov' : 'us';
        case 'eu':
            return 'eu';
        case 'ap':
            return 'apac';
        case 'ca':
        case 'sa':
            return 'us'; // Canada and South America regions use US prefix
        default:
            console.warn(`Unknown region prefix: ${regionPrefix}, defaulting to 'us'`);
            return 'us';
    }
}

let cachedAnthropic: ReturnType<typeof createAnthropic> | null = null;
let cachedAuthMethod: LoginMethod | null = null;
let cachedBaseUrl: string | null = null;

/**
 * Reusable fetch function that handles authentication with token refresh.
 * Uses tiered refresh strategy for BI_INTEL:
 * 1. Try STS token re-exchange via platform extension
 * 2. If both fail, logout the user
 *
 * @param input - The URL, Request object, or string to fetch
 * @param options - Fetch options
 * @returns Promise<Response>
 */
/** `input` on `backend` when it is on another Copilot backend, whichever form the URL comes in. */
function routeTo(input: string | URL | Request, backend: string): string | URL | Request {
    if (typeof input === 'string') {
        return toBackend(input, backend);
    }
    if (input instanceof URL) {
        const routed = toBackend(input.href, backend);
        return routed === input.href ? input : new URL(routed);
    }
    const routed = toBackend(input.url, backend);
    // A Request carries every member of a RequestInit (method, headers, body, signal…), which the new one copies.
    return routed === input.url ? input : new Request(routed, input as unknown as RequestInit);
}

export async function fetchWithAuth(input: string | URL | Request, options: RequestInit = {}): Promise<Response> {
    try {
        const credentials = await getAccessToken();
        const loginMethod = credentials.loginMethod;

        const headers: Record<string, string> = {
            "Content-Type": "application/json",
            'User-Agent': 'Ballerina-VSCode-Plugin',
            'Connection': 'keep-alive',
            'x-product': getProductMode() === ProductMode.AGENT_BUILDER ? 'ab' : 'bi',
            'x-usage-context': 'copilot',
            'x-metadata': JSON.stringify({ isCloudEditor: isInDevant() }),
        };

        // The backend the request goes to: for a Copilot token, the one of the region it was exchanged for, so the
        // token and the backend always belong together, whatever region switch happened since.
        let backend = getBackendUrl();
        if (credentials && loginMethod === LoginMethod.BI_INTEL) {
            // For BI_INTEL, use Bearer token
            const secrets = credentials.secrets as BIIntelSecrets;
            headers["Authorization"] = `Bearer ${secrets.accessToken}`;
            backend = getBackendUrlFor(copilotTokenEnv(secrets));
        }

        // Ensure headers object exists and merge with existing headers
        options.headers = {
            ...options.headers,
            ...headers,
        };

        // The client keeps the URL it was built with for a whole generation, which a region switch can make another
        // backend's than the token's.
        input = routeTo(input, backend);
        let response = await fetch(input, options);
        console.log("Response status: ", response.status);

        // Handle token expiration for BI_INTEL method with tiered refresh
        if (response.status === 401) {
            if (loginMethod === LoginMethod.BI_INTEL) {
                console.log("Token expired. Attempting tiered refresh for BI_INTEL...");

                try {
                    // Tiered refresh: STS token re-exchange via platform extension
                    const refreshed = await refreshBiIntelSecrets();
                    const newToken = refreshed.accessToken;
                    if (newToken) {
                        console.log("Token refreshed via STS exchange");
                        options.headers = {
                            ...options.headers,
                            'Authorization': `Bearer ${newToken}`,
                        };
                        // The new token's region, which a switch during the refresh may have changed.
                        input = routeTo(input, getBackendUrlFor(copilotTokenEnv(refreshed)));
                        response = await fetch(input, options);

                        // If still 401 after refresh, logout
                        if (response.status === 401) {
                            console.log("Still unauthorized after token refresh. Logging out.");
                            AIStateMachine.service().send(AIMachineEventType.SILENT_LOGOUT);
                            throw new Error("Session expired. Please log in again.");
                        }
                    } else {
                        console.log("Token refresh returned null. Logging out.");
                        AIStateMachine.service().send(AIMachineEventType.SILENT_LOGOUT);
                        throw new Error("Session expired. Please log in again.");
                    }
                } catch (refreshError: any) {
                    if (refreshError?.message === "Session expired. Please log in again.") {
                        throw refreshError;
                    }
                    if (refreshError instanceof CopilotTokenExchangeUnavailableError) {
                        // Nothing is wrong with the session: this build has no Copilot backend for the region in use.
                        throw refreshError;
                    }
                    console.error("Token refresh failed:", refreshError);
                    AIStateMachine.service().send(AIMachineEventType.SILENT_LOGOUT);
                    throw new Error("Session expired. Please log in again.");
                }
            }
        }

        // Handle usage limit exceeded
        if (response.status === 429) {
            console.log("Usage limit exceeded (429)");
            const error = new Error(USAGE_LIMIT_EXCEEDED_MESSAGE);
            error.name = "UsageLimitError";
            (error as any).statusCode = 429;
            throw error;
        }

        return response;
    } catch (error: any) {
        if (error?.message === "TOKEN_EXPIRED") {
            AIStateMachine.service().send(AIMachineEventType.SILENT_LOGOUT);
            throw new Error("Session expired. Please log in again.");
        } else {
            throw error;
        }
    }
}

/**
 * Returns a singleton Anthropic client instance.
 * Re-initializes the client if the login method has changed.
 */
export const getAnthropicClient = async (model: AnthropicModel): Promise<any> => {
    const loginMethod = await getLoginMethod();

    // Recreate client if login method or backend URL has changed
    const currentUrl = getBackendUrl() + LLM_API_BASE_PATH + "/claude";
    if (!cachedAnthropic || cachedAuthMethod !== loginMethod || cachedBaseUrl !== currentUrl) {
        let url = currentUrl;
        if (loginMethod === LoginMethod.BI_INTEL) {
            cachedAnthropic = createAnthropic({
                baseURL: url,
                apiKey: "xx", // dummy value; real auth is via fetchWithAuth
                fetch: fetchWithAuth,
            });
        } else if (loginMethod === LoginMethod.ANTHROPIC_KEY) {
            const credentials = await getAccessToken();
            const secrets = credentials.secrets as AnthropicKeySecrets;
            cachedAnthropic = createAnthropic({
                baseURL: "https://api.anthropic.com/v1",
                apiKey: secrets.apiKey,
            });
        } else if (loginMethod === LoginMethod.AWS_BEDROCK) {
            const awsCredentials = await getAwsBedrockCredentials();
            if (!awsCredentials) {
                throw new Error('AWS Bedrock credentials not found');
            }
            
            // InvokeModel with the Anthropic Messages body, not the Converse API, so Bedrock takes the
            // same `anthropic` provider options (thinking, effort, cache control) as every other login.
            const bedrock = createBedrockAnthropic({
                region: awsCredentials.region,
                accessKeyId: awsCredentials.accessKeyId,
                secretAccessKey: awsCredentials.secretAccessKey,
                sessionToken: awsCredentials.sessionToken,
            });
            
            // Map Anthropic model names to AWS Bedrock model IDs (base models without region prefix)
            const baseModelMap: Record<AnthropicModel, string> = {
                [ANTHROPIC_HAIKU]: "anthropic.claude-haiku-5-5",
                [ANTHROPIC_SONNET]: "anthropic.claude-sonnet-5-5",
            };
            
            const baseModelId = baseModelMap[model];
            if (!baseModelId) {
                throw new Error(`Unsupported model for AWS Bedrock: ${model}`);
            }
            
            // Get regional prefix based on AWS region
            const regionalPrefix = getBedrockRegionalPrefix(awsCredentials.region);
            const bedrockModelId = `${regionalPrefix}.${baseModelId}`;
            
            return bedrock(bedrockModelId);
        } else if (loginMethod === LoginMethod.VERTEX_AI) {
            const vertexCredentials = await getVertexAiCredentials();
            if (!vertexCredentials) {
                throw new Error('Vertex AI credentials not found');
            }

            const vertexAnthropic = createVertexAnthropic({
                project: vertexCredentials.projectId,
                location: vertexCredentials.location,
                googleAuthOptions: {
                    keyFile: vertexCredentials.keyFile,
                },
            });

            const vertexModelMap: Record<AnthropicModel, string> = {
                [ANTHROPIC_HAIKU]: "claude-haiku-5-5",
                [ANTHROPIC_SONNET]: "claude-sonnet-5-5",
            };

            const vertexModelId = vertexModelMap[model];
            if (!vertexModelId) {
                throw new Error(`Unsupported model for Vertex AI: ${model}`);
            }

            return vertexAnthropic(vertexModelId);
        } else if (loginMethod === LoginMethod.ANTHROPIC_AWS) {
            const awsCredentials = await getAnthropicAwsCredentials();
            if (!awsCredentials) {
                throw new Error('Claude Platform on AWS credentials not found');
            }

            const { region, workspaceId, authMode, accessKeyId, secretAccessKey, sessionToken, apiKey } = awsCredentials as AnthropicAwsSecrets;
            const effectiveMode = authMode ?? 'sigv4';
            const anthropicAws = effectiveMode === 'apikey'
                ? createAnthropicAws({ region, workspaceId, apiKey })
                : createAnthropicAws({ region, workspaceId, accessKeyId, secretAccessKey, sessionToken });

            return anthropicAws(model);
        } else {
            throw new Error(`Unsupported login method: ${loginMethod}`);
        }

        cachedAuthMethod = loginMethod;
        cachedBaseUrl = currentUrl;
    }

    // For AWS Bedrock, we return directly above, so this is for other methods
    return cachedAnthropic!(model);
};

/**
 * Type definition for provider-specific cache options
 */
export type CacheTtl = '5m' | '1h';

export type ProviderCacheOptions = { anthropic: { cacheControl: { type: string; ttl: CacheTtl } } };

/**
 * Returns cache control options for prompt caching. Every login method, Bedrock included, takes the
 * `anthropic.cacheControl` shape, since each one reaches Claude through an `@ai-sdk/anthropic` model.
 * Defaults to the 1-hour TTL: users often pause longer than five minutes between turns (reading,
 * reviewing a diff), and a 5-minute entry then expires and the whole history is written again.
 */
export const getProviderCacheControl = (ttl: CacheTtl = '1h'): ProviderCacheOptions =>
    ({ anthropic: { cacheControl: { type: "ephemeral", ttl } } });

/**
 * Whether this login's requests can carry mid-conversation `role: "system"` messages, tool changes
 * and the thinking-binding control. Only the direct Anthropic API has been verified live with them.
 * The WSO2 LLM proxy rebuilds each request from its own records, which (2026-10-21) reject the
 * first two. Bedrock, Vertex AI and Claude Platform on AWS are untested with their betas, so they
 * take the same fallback as the proxy (the notice folded into the user message) until they are.
 */
export function supportsMidConversationSystem(loginMethod: LoginMethod): boolean {
    return loginMethod === LoginMethod.ANTHROPIC_KEY;
}

export type { AnthropicEffort } from "./provider-model-options";

/** Adaptive thinking at `effort`, the same on every login method; see `resolveProviderModelOptions`. */
export const getProviderModelOptions = (effort: AnthropicEffort, display?: ThinkingDisplay) =>
    resolveProviderModelOptions(effort, display);

/** Options for a Claude Haiku `generateObject` call on the current login method; see `resolveHaikuObjectModelOptions`. */
export const getHaikuObjectModelOptions = async (effort: AnthropicEffort) => {
    switch (await getLoginMethod()) {
        case LoginMethod.AWS_BEDROCK:
            return resolveHaikuObjectModelOptions('bedrock', effort);
        case LoginMethod.VERTEX_AI:
            return resolveHaikuObjectModelOptions('vertex', effort);
        default:
            return resolveHaikuObjectModelOptions('other', effort);
    }
};

function isAnthropicModel(model: LanguageModel): boolean {
    if (typeof model === 'string') {
        return model.includes('anthropic') || model.includes('claude');
    }
    return (
        model.provider === 'anthropic' ||
        model.provider.includes('anthropic') ||
        model.modelId.includes('anthropic') ||
        model.modelId.includes('claude')
    );
}

/**
 * Add cache control to the last message in the array.
 * This tells Anthropic to cache everything up to this point.
 * On each agent step the last message shifts forward, incrementally caching conversation history.
 */
export function addCacheControlToMessages({
    messages,
    model,
    providerOptions,
}: {
    messages: ModelMessage[];
    model: LanguageModel;
    providerOptions: ProviderCacheOptions;
}): ModelMessage[] {
    if (messages.length === 0) { return messages; }
    if (!isAnthropicModel(model)) { return messages; }

    return messages.map((message, index) => {
        if (index === messages.length - 1) {
            // Merged per provider key: a message's own options (a system message's tool changes) must
            // survive the breakpoint, or the request differs from the one replayed later.
            const merged: Record<string, Record<string, unknown>> = { ...message.providerOptions } as any;
            for (const [key, options] of Object.entries(providerOptions)) {
                merged[key] = { ...merged[key], ...options };
            }
            return { ...message, providerOptions: merged as ModelMessage['providerOptions'] };
        }
        return message;
    });
}

/** Shows the user why a one-shot model call failed and returns the error to rethrow. */
export function toAIRequestError(error: any, fallbackMessage: string): Error {
    if (error.name === "UsageLimitError" || error.statusCode === 429 ||
        error.statusCode === 400 && error.message?.includes("usage limit")) {
        const errorMsg = error.message?.match(/You .+UTC\./)
            ? error.message.match(/You .+UTC\./)[0]
            : "Usage limit exceeded. Please try again later or set your own API key.";
        window.showErrorMessage(errorMsg);
        return new Error(errorMsg);
    }

    if (error.message?.includes("TOKEN_EXPIRED") || error.message?.includes("Unsupported login method")) {
        const signIn = signInToCopilot();
        window.showWarningMessage(loginRequiredWarning(), signIn).then(selection => {
            if (selection === signIn) {
                AIStateMachine.service().send(AIMachineEventType.LOGIN);
            }
        });
        const errorMsg = error.message?.includes("Unsupported login method")
            ? "Unsupported login method. Please use a supported sign-in method."
            : "Authentication expired. Please log in again.";
        return new Error(errorMsg);
    }

    if (error.message?.includes("Network") || error.message?.includes("timeout") || error.message?.includes("Cannot connect to API")) {
        const errorMsg = "Network error. Please check your connection and try again.";
        window.showErrorMessage(errorMsg);
        return new Error(errorMsg);
    }

    window.showErrorMessage(fallbackMessage);
    return new Error(fallbackMessage);
}
