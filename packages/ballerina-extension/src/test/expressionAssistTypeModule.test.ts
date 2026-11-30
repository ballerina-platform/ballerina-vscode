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
jest.mock("../stateMachine", () => ({ StateMachine: { langClient: () => ({ checkExpression }) } }));
jest.mock("vscode", () => ({}), { virtual: true });
jest.mock("../features/project/dependency-lock", () => ({ findPackageRoot: () => undefined }));
jest.mock("../utils/config", () => ({}));
jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/secret-guard"));

import { checkExpression as check } from "../features/ai/expression-assist/context";

const site = (ballerinaType: string) => ({
    filePath: "/p/main.bal",
    context: {
        expression: "",
        startLine: { line: 0, offset: 0 },
        lineOffset: 0,
        offset: 0,
        property: { metadata: { label: "Port", description: "" }, value: "", optional: false, editable: true, types: [{ fieldType: "NUMBER", ballerinaType, selected: true }] },
    },
}) as any;

const undefinedModule = (prefix: string) => ({ diagnostics: [{ message: `undefined module '${prefix}'`, range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } } }] });

describe("a field type naming a module nothing imports", () => {
    beforeEach(() => checkExpression.mockReset());

    it("checks the value again with the type's standard library module imported", async () => {
        checkExpression.mockResolvedValueOnce(undefinedModule("websocket")).mockResolvedValueOnce({ diagnostics: [] });
        expect(await check(site("int|websocket:Listener"), "9091", {})).toEqual([]);
        expect(checkExpression.mock.calls[1][0].context.property.imports).toEqual({ websocket: "ballerina/websocket" });
    });

    it("keeps the first errors when the module is still not found", async () => {
        checkExpression.mockResolvedValue(undefinedModule("acme"));
        expect(await check(site("int|acme:Listener"), "9091", {})).toEqual(["undefined module 'acme'"]);
        expect(checkExpression).toHaveBeenCalledTimes(2);
    });

    it("does not retry when the value names the module, which the form would save without its import", async () => {
        checkExpression.mockResolvedValue(undefinedModule("websocket"));
        await check(site("int|websocket:Listener"), "check new websocket:Listener(9091)", {});
        expect(checkExpression).toHaveBeenCalledTimes(1);
    });

    it("keeps the first errors when the guessed module cannot be resolved", async () => {
        checkExpression.mockResolvedValueOnce(undefinedModule("acme")).mockResolvedValueOnce({ diagnostics: [{ message: "cannot resolve module 'ballerina/acme'", range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } } }] });
        expect(await check(site("int|acme:Listener"), "9091", {})).toEqual(["undefined module 'acme'"]);
    });

    it("does not retry for a module only the value names", async () => {
        checkExpression.mockResolvedValue(undefinedModule("time"));
        await check(site("int"), "time:utcNow()", {});
        expect(checkExpression).toHaveBeenCalledTimes(1);
    });
});
