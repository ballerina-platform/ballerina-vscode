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

const searchNodes = jest.fn();
jest.mock("../stateMachine", () => ({ StateMachine: { langClient: () => ({ searchNodes }) } }));
jest.mock("vscode", () => ({}), { virtual: true });
jest.mock("../features/project/dependency-lock", () => ({}));
jest.mock("../utils/config", () => ({}));
jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/secret-guard"));

import { withReferencedNodes } from "../features/ai/expression-assist/context";

const site = { filePath: "/project/agents.bal", context: { startLine: { line: 4, offset: 0 } } } as any;
const node = (name: string) => ({ properties: { variable: { value: name } } });

describe("withReferencedNodes", () => {
    beforeEach(() => searchNodes.mockReset());

    it("lists the nodes a node reference select would load, by name", async () => {
        searchNodes.mockResolvedValue({ output: [node("anthropicProvider"), node("openaiProvider"), { properties: {} }] });
        const property = { codedata: { searchNodesKind: "MODEL_PROVIDER" } };

        const listed = await withReferencedNodes(site, property);

        expect(searchNodes).toHaveBeenCalledWith({ filePath: "/project/agents.bal", position: { line: 4, offset: 0 }, query: { kind: "MODEL_PROVIDER" } });
        expect(listed.codedata).toEqual({ searchNodesKind: "MODEL_PROVIDER", initialItems: [{ value: "anthropicProvider" }, { value: "openaiProvider" }] });
        expect(property.codedata).toEqual({ searchNodesKind: "MODEL_PROVIDER" });
    });

    it("keeps a field's own items and leaves other fields alone", async () => {
        const preloaded = { codedata: { searchNodesKind: "MODEL_PROVIDER", initialItems: [{ value: "mine" }] } };
        const plain = { codedata: { kind: "REQUIRED" } };

        expect(await withReferencedNodes(site, preloaded)).toBe(preloaded);
        expect(await withReferencedNodes(site, plain)).toBe(plain);
        expect(searchNodes).not.toHaveBeenCalled();
    });

    it("leaves the field as it is when the search fails", async () => {
        searchNodes.mockRejectedValue(new Error("no language server"));
        const property = { codedata: { searchNodesKind: "VECTOR_STORE" } };

        expect(await withReferencedNodes(site, property)).toBe(property);
    });
});
