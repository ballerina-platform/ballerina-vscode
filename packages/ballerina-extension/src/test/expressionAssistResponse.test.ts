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

jest.mock("../features/ai/utils/ai-client", () => ({}));
jest.mock("../features/ai/agent/console-summary", () => ({}));
jest.mock("../features/ai/expression-assist/tools", () => ({ LOOKUP_TOOLS: [] }));
jest.mock("../features/ai/expression-assist/run", () => ({}));
jest.mock("../features/ai/expression-assist/context", () => ({}));

jest.mock("@wso2/ballerina-core", () => ({
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/secret-guard"),
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/form-property-utils"),
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/source-name-utils"),
}));
import { FORM_FIX_REQUEST } from "@wso2/ballerina-core";
import { checkForm, fixingErrors, formVariables, joinCandidates, needsConfigurable, toResponse } from "../features/ai/expression-assist/form";
import { asDeclared, createConfigurableTool, namedIn } from "../features/ai/expression-assist/configurable";
import { handOffRequestErrors } from "../features/ai/expression-assist/attempt";

const run = (verified: boolean) => ({
    verified, stalled: false, failedSubmits: 0, errorsSeen: [], tries: [],
    explanation: "placeholder",
    best: { values: { name: "ReturnRequest" }, groups: {}, imports: {}, actions: [], errors: [] as string[] },
}) as unknown as Parameters<typeof toResponse>[0];

describe("form Copilot response", () => {
    it("shows a verified change rather than an explanation sent beside it", () => {
        expect(toResponse(run(true))).toMatchObject({ values: { name: "ReturnRequest" } });
    });

    it("shows the explanation when nothing verified", () => {
        expect(toResponse(run(false))).toEqual({ explanation: "placeholder" });
    });

    it("passes on the compiler errors when no value compiled, so the main Copilot can take it", () => {
        const stalled = { ...run(false), explanation: undefined, best: { ...run(false).best, errors: ["bad"] } } as Parameters<typeof toResponse>[0];
        expect(toResponse(stalled)).toMatchObject({ errors: ["bad"] });
    });

    it("carries the configurable a value names, for the editor to declare before the value lands", () => {
        const action = { kind: "createConfigurable", name: "botToken", type: "string", documentation: "The bot's token." } as const;
        const proposed = { ...run(true), best: { ...run(true).best, values: { token: "botToken" }, configurables: { token: [action] } } } as Parameters<typeof toResponse>[0];
        expect(toResponse(proposed)).toMatchObject({ values: { token: "botToken" }, valueActions: { token: [action] } });
        expect(toResponse(run(true)).valueActions).toBeUndefined();
    });
});

describe("form Copilot configurable tool", () => {
    const request = (instruction: string, slots: object[] = [], earlier?: string[]) =>
        ({ instruction, earlier, slots }) as unknown as Parameters<typeof needsConfigurable>[0];

    it("is offered when the thread asks for a configurable or the form holds a secret", () => {
        expect(needsConfigurable(request("use a new configurable for the token"))).toBe(true);
        expect(needsConfigurable(request("yes", [], ["read the port from config"]))).toBe(true);
        expect(needsConfigurable(request("set the name", [{ path: "apiKey", credential: true }]))).toBe(true);
    });

    it("is left out of an ordinary request", () => {
        expect(needsConfigurable(request("message like Ann borrowed 3 books", [{ path: "message" }]))).toBe(false);
    });
});

describe("a new configurable's name", () => {
    // The check compiles the name where the value goes, as the language server reports it.
    const propose = async (nameErrors: string[]) => {
        const onWhole = jest.fn();
        const check = async (expression: string) => (expression === "apiKey" ? nameErrors : []);
        const reply = await createConfigurableTool(check, onWhole, jest.fn()).execute!(
            { name: "apiKey", type: "string", documentation: "", useFieldValue: true }, { toolCallId: "1", messages: [] });
        return { reply, declared: onWhole.mock.calls.length > 0 };
    };

    it("is free only when the name is undefined here", async () => {
        expect(await propose(["undefined symbol 'apiKey'"])).toEqual({ reply: "OK", declared: true });
    });

    it("is refused when the name is declared with another type, or is a keyword", async () => {
        expect(await propose(["incompatible types: expected 'string', found 'int'"])).toMatchObject({ declared: false, reply: expect.stringMatching(/Pick another name/) });
        expect(await propose(["invalid token 'type'"])).toMatchObject({ declared: false });
        expect(await propose([])).toMatchObject({ declared: false, reply: expect.stringMatching(/already exists/) });
    });
});

describe("configurables inside a value", () => {
    const token = { kind: "createConfigurable", name: "mcpToken", type: "string", documentation: "" } as const;

    it("finds the new configurables a value names, as whole words", () => {
        expect(namedIn("{token: mcpToken}", [token])).toEqual([token]);
        expect(namedIn("{token: mcpTokenOld}", [token])).toEqual([]);
    });

    it("declares them around the value for the check", () => {
        expect(asDeclared("{token: mcpToken}", [token])).toBe("let string mcpToken = <string><any>() in ({token: mcpToken})");
        expect(asDeclared("crmBaseUrl", [])).toBe("crmBaseUrl");
    });
});

describe("form Copilot hand-off request", () => {
    it("accepts a request in the user's voice", () => {
        expect(handOffRequestErrors("Add memory to supportAgent that keeps the last 20 messages.")).toEqual([]);
    });

    it("refuses advice and talk about the user or the form", () => {
        expect(handOffRequestErrors("Please confirm with the user before changing the agent.")).toHaveLength(1);
        expect(handOffRequestErrors("This form cannot add memory; ask Copilot to add it.")).toHaveLength(1);
        expect(handOffRequestErrors("Should I add memory to supportAgent?")).toHaveLength(1);
    });
});

const slot = (path: string, label: string, optional: boolean) => ({ path, label, value: "", optional, property: { types: [] } });
const errorsOf = async (slots: object[], values: Record<string, string>, focus?: { key: string; label: string }) => {
    const req = { slots, groups: [], ...(focus ? { focus } : {}) } as unknown as Parameters<typeof checkForm>[0];
    const candidate = { values, groups: {}, imports: {}, actions: [], errors: [] } as unknown as Parameters<typeof checkForm>[1];
    await checkForm(req, candidate, [], { searches: 0, modules: new Map(), seen: [] }, []);
    return candidate.errors;
};
const quiet = jest.spyOn(console, "warn").mockImplementation(() => undefined);
afterAll(() => quiet.mockRestore());

describe("form Copilot focused on one field", () => {
    const slots = [slot("properties.expression", "Expression", false), slot("properties.variable", "Name", false)];

    it("leaves another empty required field alone", async () => {
        const errors = await errorsOf(slots, { "properties.expression": "1" }, { key: "expression", label: "Expression" });
        expect(errors.some((error) => error.startsWith("properties.variable"))).toBe(false);
    });

    it("still asks for every empty required field when the whole form is filled", async () => {
        expect(await errorsOf(slots, { "properties.expression": "1" })).toContain("properties.variable (Name): needs a value");
    });
});

describe("form Copilot describing a value it leaves empty", () => {
    const slots = [slot("type", "Return Type", true), slot("typeDescription", "Description", true)];
    const missingType = "type (Return Type): needs a value, since typeDescription describes it";

    it("asks for the value its description is set for", async () => {
        expect(await errorsOf(slots, { typeDescription: "The quotient" })).toContain(missingType);
    });

    it("accepts the value and its description together", async () => {
        expect(await errorsOf(slots, { type: "float", typeDescription: "The quotient" })).not.toContain(missingType);
    });

    it("leaves the value alone for a request asked from the description field", async () => {
        expect(await errorsOf(slots, { typeDescription: "The quotient" }, { key: "typeDescription", label: "Description" })).not.toContain(missingType);
    });
});

describe("form Copilot asked to fix errors", () => {
    const req = (instruction: string, errors: string[]) => ({ instruction, errors }) as unknown as Parameters<typeof fixingErrors>[0];

    it("holds the error orb's request to a fix while errors are listed", () => {
        expect(fixingErrors(req(FORM_FIX_REQUEST, ["invalid invocation of a non-isolated function in an 'isolated' function"]))).toBe(true);
    });

    it("lets other requests, and a fix request with no errors, be explained", () => {
        expect(fixingErrors(req("What does this node do?", ["some error"]))).toBe(false);
        expect(fixingErrors(req(FORM_FIX_REQUEST, []))).toBe(false);
    });
});

describe("a submit and a hand-off sent together", () => {
    it("hand off with the submitted values, and drop the skipped part the hand-off covers", () => {
        const submit = { values: { "properties.maxIter": "5" }, groups: {}, imports: {}, actions: [], note: "Limits it to 5 iterations.", skipped: "memory", errors: [] };
        const handOff = { values: {}, groups: {}, imports: {}, actions: [], note: "", flowChange: { reason: "r", request: "Add a memory." }, errors: [] };
        const joined = joinCandidates(handOff, submit);
        expect(joined.values).toEqual({ "properties.maxIter": "5" });
        expect(joined.flowChange?.request).toBe("Add a memory.");
        expect(joined.skipped).toBeUndefined();
    });
});

describe("form Copilot checking a value that uses the form's own inputs", () => {
    const inputs = { id: "parameters", declares: { name: "variable", type: "type" }, rows: [{ type: "string", variable: "city" }] };
    const variables = (groups: Record<string, Record<string, string>[]> = {}, group: object = inputs) =>
        formVariables({ groups: [group] } as unknown as Parameters<typeof formVariables>[0], { groups } as unknown as Parameters<typeof formVariables>[1]);

    it("declares a tool input the path uses, since the source declares it only on save", () => {
        expect(asDeclared("string `/${city}`", namedIn("string `/${city}`", variables())))
            .toBe("let string city = <string><any>() in (string `/${city}`)");
    });

    it("takes the inputs as the candidate leaves them and skips an unfinished row", () => {
        expect(variables({ parameters: [{ type: "int", variable: "days" }, { type: "", variable: "x" }] })).toEqual([{ name: "days", type: "int" }]);
    });

    it("matches and declares a keyword-named input as source writes it", () => {
        for (const name of ["limit", "'limit"]) {
            expect(namedIn("int:min('limit, 20)", [{ name }])).toHaveLength(1);
            expect(asDeclared("'limit", [{ name, type: "int" }])).toBe("let int 'limit = <int><any>() in ('limit)");
        }
        expect(namedIn("string `${'type}`", [{ name: "'type" }])).toHaveLength(1);
        // A bare keyword is not the input, so plain text like content-type is left alone.
        expect(namedIn("content-type", [{ name: "type" }])).toHaveLength(0);
    });

    it("matches a name only as a whole word and never breaks on regex characters", () => {
        expect(namedIn("cityOld", [{ name: "city" }])).toHaveLength(0);
        expect(namedIn("'city + x", [{ name: "city" }])).toHaveLength(1);
        expect(() => namedIn("a[b", [{ name: "a[b" }])).not.toThrow();
    });

    it("declares nothing for rows that are not variables", () => {
        expect(variables({}, { ...inputs, declares: undefined })).toEqual([]);
    });
});
