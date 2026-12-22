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

const checkExpression = jest.fn();
jest.mock("../features/ai/expression-assist/tools", () => ({ LOOKUP_TOOLS: [], newLookupState: () => ({}) }));
jest.mock("../features/ai/expression-assist/context", () => ({ checkExpression: (...args: unknown[]) => checkExpression(...args) }));

jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/secret-guard"));
import { alwaysNil, cannotDoTool, explainTool, newAttemptState, recordAttempt, restoreRedacted, secretInValue } from "../features/ai/expression-assist/attempt";

const site = (ballerinaType: string) => ({
    filePath: "main.bal",
    context: { expression: "", startLine: { line: 0, offset: 0 }, lineOffset: 0, offset: 0, property: { types: [{ fieldType: "EXPRESSION", ballerinaType, selected: true }] } },
}) as unknown as Parameters<typeof alwaysNil>[0];

describe("always-nil check", () => {
    beforeEach(() => checkExpression.mockReset());

    it("flags a value whose own type is nil in an optional field", async () => {
        checkExpression.mockResolvedValue([]);
        expect(await alwaysNil(site("Labels?"), "let Labels l = new in l.add(\"x\")", {})).toBe(true);
        expect(checkExpression.mock.calls[0][0].context.property.types[0].ballerinaType).toBe("()");
    });

    it("passes a value that can be more than nil, the nil literal, and fields that never take nil", async () => {
        checkExpression.mockResolvedValue(["incompatible types"]);
        expect(await alwaysNil(site("string?"), "a?.b", {})).toBe(false);
        expect(await alwaysNil(site("string?"), "()", {})).toBe(false);
        expect(await alwaysNil(site("string"), "a.b", {})).toBe(false);
        expect(checkExpression).toHaveBeenCalledTimes(1);
    });
});

const call = (flowCheck: boolean) => {
    const run: Parameters<typeof cannotDoTool>[0] = { errorsSeen: [], seen: [] };
    const tool = cannotDoTool(run, "test", flowCheck);
    return { run, refuse: (reason: string) => tool.execute!({ reason, evidence: "missing_name", cites: "email" }, { toolCallId: "t", messages: [] }) };
};

describe("explanation the run refuses", () => {
    const explain = (refusal?: string) => {
        const run: { explanation?: string } = {};
        const tool = explainTool(run, "test", "test", "submit_form", () => refusal);
        return { run, answer: () => tool.execute!({ text: "The errors come from the surrounding code.", change: "nothing" }, { toolCallId: "t", messages: [] }) };
    };

    it("sends a no-change answer back when the run needs a change", async () => {
        const { run, answer } = explain("Fix it instead.");
        expect(await answer()).toBe("Fix it instead.");
        expect(run.explanation).toBeUndefined();
    });

    it("accepts it otherwise", async () => {
        const { run, answer } = explain();
        expect(await answer()).toBe("Answered.");
        expect(run.explanation).toBe("The errors come from the surrounding code.");
    });
});

describe("refusal with a flow change on offer", () => {
    it("asks once whether a flow change fits, then accepts the refusal", async () => {
        const { run, refuse } = call(true);
        expect(await refuse("Not about this value.")).toContain("needs_flow_change");
        expect(run.declined).toBeUndefined();
        expect(await refuse("Not about this value.")).toBe("Noted.");
        expect(run.declined).toBe("Not about this value.");
    });

    it("refuses at once where no flow change is offered", async () => {
        const { run, refuse } = call(false);
        expect(await refuse("Not about this value.")).toBe("Noted.");
        expect(run.declined).toBe("Not about this value.");
    });
});

describe("submits sent together", () => {
    it("keeps the first one that compiles", () => {
        const run = newAttemptState<{ expression: string; errors: string[] }>();
        recordAttempt(run, { expression: "os:getEnv(\"HOST\")", errors: [] });
        recordAttempt(run, { expression: "\"localhost\"", errors: [] });
        expect(run.best?.expression).toBe("os:getEnv(\"HOST\")");
    });
});

describe("secrets typed into a value", () => {
    it("flags a secret field written as text, and leaves names and other text alone", () => {
        expect(secretInValue('{key: {path: "/k.p12", password: "changeit"}}')).toMatch(/^password /);
        expect(secretInValue('{tokenUrl: "https://idp/token", clientSecret: "s3cr"}')).toMatch(/^clientSecret /);
        expect(secretInValue("{token: mcpToken}")).toBeUndefined();
        expect(secretInValue('{tokenUrl: "https://idp/token"}')).toBeUndefined();
        expect(secretInValue('{message: "password reset"}')).toBeUndefined();
    });

    it("leaves names that only start with a secret word alone", () => {
        expect(secretInValue('{privateKeyPath: "/etc/key.pem", secretName: "db", credentialsType: "basic"}')).toBeUndefined();
        expect(secretInValue('{accessToken: "t", privateKey: "k"}')).toMatch(/^accessToken /);
    });

    it("leaves a secret the current value already holds alone, and flags a new or changed one", () => {
        const current = '{timeout: 10, auth: {username: "admin", password: "changeit"}}';
        expect(secretInValue('{timeout: 30, auth: {username: "admin", password: "changeit"}}', current)).toBeUndefined();
        expect(secretInValue('{timeout: 30, auth: {username: "admin", password: "other"}}', current)).toMatch(/^password /);
        expect(secretInValue('{timeout: 30, auth: {username: "admin", password: "changeit"}, apiKey: "k"}', current)).toMatch(/^apiKey /);
    });
});

// The code the model reads has secrets as "<redacted>"; a value that keeps one writes it back that way.
describe("secrets the model kept as written in its code", () => {
    it("puts back the secret the same field holds now, so the value passes the secret check", () => {
        const current = '{baseUrl: "https://example.my.salesforce.com", auth: {token: "token"}}';
        const restored = restoreRedacted('{baseUrl: "https://acme.my.salesforce.com", auth: {token: "<redacted>"}}', current);
        expect(restored).toBe('{baseUrl: "https://acme.my.salesforce.com", auth: {token: "token"}}');
        expect(secretInValue(restored, current)).toBeUndefined();
    });

    it("puts back a quoted field name's secret, and a template's", () => {
        expect(restoreRedacted('{"api-key": "<redacted>"}', '{"api-key": "k1"}')).toBe('{"api-key": "k1"}');
        expect(restoreRedacted("{password: `<redacted>`}", "{password: `p${x}`}")).toBe("{password: `p${x}`}");
    });

    it("puts back a whole value that is one secret literal", () => {
        expect(restoreRedacted('"<redacted>"', '"s3cr"')).toBe('"s3cr"');
        expect(restoreRedacted('"<redacted>"', "apiKey")).toBe('"<redacted>"');
    });

    it("leaves a field name the current value holds two secrets under, so neither can go to the wrong place", () => {
        const current = '{primary: {password: "a"}, backup: {password: "b"}}';
        const value = '{primary: {password: "<redacted>"}, backup: {password: "b"}}';
        expect(restoreRedacted(value, current)).toBe(value);
    });

    it("leaves a field the current value holds no text for", () => {
        expect(restoreRedacted('{token: "<redacted>"}', "{token: mcpToken}")).toBe('{token: "<redacted>"}');
        expect(restoreRedacted('{token: "<redacted>"}', "")).toBe('{token: "<redacted>"}');
        expect(restoreRedacted('{accessToken: "<redacted>"}', '{token: "t"}')).toBe('{accessToken: "<redacted>"}');
    });

    it("never changes a value the model wrote itself", () => {
        expect(restoreRedacted('{token: "new"}', '{token: "token"}')).toBe('{token: "new"}');
        expect(restoreRedacted('{note: "see <redacted> above"}', '{note: "x"}')).toBe('{note: "see <redacted> above"}');
    });
});
