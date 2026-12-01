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

import type { A2aAgentCardInfo } from "@wso2/ballerina-core";
import {
    credentialCheck, isEmptyRecord, isStringLiteral, quoteBareUrl,
} from "../../../../../views/BI/AIChatAgent/A2a/remoteAgentConnection";

const card = (requiredSchemes: string[], kind = "Bearer", anonymousAllowed = false): A2aAgentCardInfo => ({
    name: "Weather Agent", description: "", version: "1.0.0", protocolBindings: ["HTTP+JSON"], legacyCard: false,
    streaming: false, pushNotifications: false, extendedAgentCard: false,
    securitySchemes: requiredSchemes.map((name) => ({ name, kind })),
    requiredSchemes, anonymousAllowed, inputModes: [], outputModes: [], skills: [],
});

describe("the credential a remote agent's card asks for, given in Client Config", () => {
    it("doesn't require a credential when the card also accepts calls without one", () => {
        const check = credentialCheck(card(["bearer"], "Bearer", true), { clientConfig: "" });
        expect(check.problem).toBeUndefined();
        expect(check.notice).toContain("without a credential");
        expect(check.needsClientConfig).toBe(true);
    });

    const empty = ["", "{}", "{\n\n}"];

    it.each([
        ["Bearer", "{auth: {token: bearerToken}}"],
        ["Basic", "{auth: {username: user, password: pass}}"],
        ["OAuth2", "{auth: {tokenUrl: url, clientId: id, clientSecret: secret}}"],
        ["OpenID Connect", "{auth: {tokenUrl: url, clientId: id, clientSecret: secret}}"],
        ["Mutual TLS", "{secureSocket: {key: {certFile: c, keyFile: k}}}"],
    ])("accepts %s set in Client Config", (kind, clientConfig) => {
        const check = credentialCheck(card(["s"], kind), { clientConfig });
        expect(check.problem).toBeUndefined();
        expect(check.needsClientConfig).toBe(true);
    });

    it.each(["Bearer", "Basic", "OAuth2", "OpenID Connect"])("requires auth in Client Config for %s", (kind) => {
        for (const clientConfig of empty) {
            const check = credentialCheck(card(["s"], kind), { clientConfig });
            expect(check.problem).toContain(`requires ${kind}`);
            expect(check.problem).toContain("{auth:");
        }
    });

    it("requires secureSocket, not auth, for mutual TLS", () => {
        expect(credentialCheck(card(["s"], "Mutual TLS"), { clientConfig: "{auth: {token: t}}" }).problem)
            .toContain("secureSocket");
    });

    it.each(["Bearer", "Basic", "OAuth2"])("accepts headers already in the code for %s", (kind) => {
        const headers = '{"Authorization": authorization}';
        expect(credentialCheck(card(["s"], kind), { clientConfig: "", headers }).problem).toBeUndefined();
        expect(credentialCheck(card(["s"], kind), { clientConfig: "", headers: "{}" }).problem).toContain(`requires ${kind}`);
    });

    it("doesn't take headers for mutual TLS", () => {
        expect(credentialCheck(card(["s"], "Mutual TLS"), { clientConfig: "", headers: '{"X": x}' }).problem).toContain("secureSocket");
    });

    it("names schemes that are needed together, without stopping the save", () => {
        const pair = { ...card(["token", "key"]), securitySchemes: [{ name: "token", kind: "Bearer" }, { name: "key", kind: "API key" }] };
        const check = credentialCheck(pair, { clientConfig: "" });
        expect(check.problem).toBeUndefined();
        expect(check.notice).toContain("Bearer and API key together");
        expect(check.needsClientConfig).toBe(true);
    });

    it("asks for nothing when the card requires no credential", () => {
        expect(credentialCheck(card([]), { clientConfig: "" })).toEqual({ needsClientConfig: false });
    });
});

describe("an API key, which Client Config can't send", () => {
    const apiKey = card(["key"], "API key");

    it("doesn't stop the save, and points to the code", () => {
        const check = credentialCheck(apiKey, { clientConfig: "" });
        expect(check.problem).toBeUndefined();
        expect(check.notice).toContain('headers = {"X-API-Key": apiKey}');
        expect(check.notice).not.toContain("secret");
        expect(check.needsClientConfig).toBe(false);
    });

    it("names the header the card gives", () => {
        const named = { ...apiKey, securitySchemes: [{ name: "key", kind: "API key", location: "header", keyName: "X-Agent-Key" }] };
        expect(credentialCheck(named, { clientConfig: "" }).notice).toContain('headers = {"X-Agent-Key": apiKey}');
    });

    it("is satisfied by headers in the code", () =>
        expect(credentialCheck(apiKey, { clientConfig: "", headers: '{"X-API-Key": apiKey}' }).notice).toBeUndefined());
});

describe("quoteBareUrl", () => {
    it.each([
        ["http://localhost:9201/", "\"http://localhost:9201/\""],
        ["  https://agent.example.com/a2a ", "\"https://agent.example.com/a2a\""],
    ])("quotes the bare URL %s", (typed, saved) => expect(quoteBareUrl(typed)).toBe(saved));

    it.each(["\"http://localhost:9201\"", "agentUrl", "string `http://${host}`", "", "{name: \"x\"}"])(
        "keeps the expression %s as typed", (typed) => expect(quoteBareUrl(typed)).toBe(typed));
});

describe("isEmptyRecord", () => {
    it.each(["{}", "{\n\n}", " { } "])("treats %j as empty", (value) => expect(isEmptyRecord(value)).toBe(true));
    it.each(["", "{auth: {token: t}}", "()"])("treats %j as set", (value) => expect(isEmptyRecord(value)).toBe(false));
});

describe("telling a URL from a card given in code", () => {
    it.each(['"http://localhost:9302"', "http://localhost:9302", '"localhost:9302"', "string `http://${host}`"])(
        "reads %s as a string, so the form fetches it", (expression) => expect(isStringLiteral(expression)).toBe(true));

    it.each(["weatherAgentUrl", "{name: \"Weather\", skills: []}", "cards[0]"])(
        "leaves %s to the toolkit", (expression) => expect(isStringLiteral(expression)).toBe(false));
});
