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

import * as fs from "fs";
import * as path from "path";
import type { ReturnTypeModel, StatusCodeResponse, VisibleTypesResponse } from "@wso2/ballerina-core";

jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/form-property-utils"));
import { applyResponses, describeResponses } from "./responsesAssist";

// The return type the language server sends with a new HTTP resource: a 200 response and the fixed error.
const returnType = (): ReturnTypeModel => JSON.parse(fs.readFileSync(path.resolve(__dirname,
    "../../../../../../../../ballerina-language-server/service-model-generator/modules/service-model-generator-ls-extension/src/main/resources/functions/http_resource.json"),
    "utf8")).returnType;

const code = (status: string, label: string, detail: string, description: string) =>
    ({ label, detail, labelDetails: { detail: status, description }, insertText: label, kind: 0 });

const codes: VisibleTypesResponse = [
    code("200", "MyOk", "MyOk", "User-Defined"),
    code("200", "Ok", "http:Ok", "2XX"),
    code("404", "Not Found", "http:NotFound", "4XX"),
    code("Dynamic", "Response", "http:Response", "Dynamic"),
    code("500", "error", "error", "Error Type"),
];

describe("HTTP responses for the Copilot", () => {
    it("offers the editable responses as rows with the standard status codes", () => {
        const [group] = describeResponses(returnType(), codes);
        expect(group).toMatchObject({ id: "responses", rows: [{ statusCode: "200", body: "json", mediaType: "", name: "" }] });
        expect(group.item.map((item) => item.key)).toEqual(["statusCode", "body", "mediaType", "name"]);
        expect(group.item[0].property.types[0]).toMatchObject({
            fieldType: "SINGLE_SELECT",
            options: [{ value: "200", label: "200 - Ok" }, { value: "404", label: "404 - Not Found" }],
        });
    });

    it("offers no responses until the status codes are known", () => {
        expect(describeResponses(returnType(), [])).toEqual([]);
    });

    it("adds a response after the editable ones and keeps the fixed error", () => {
        const model = returnType();
        const next = applyResponses(model, [{ statusCode: "200", body: "json" }, { statusCode: "404", body: "string" }]);
        expect(next.responses.map((response) => [response.statusCode.value, response.body.value])).toEqual([["200", "json"], ["404", "string"], ["500", "error"]]);
        expect(next.responses[1]).toMatchObject({ enabled: true, type: { value: "" } });
        expect(next.enabled).toBe(true);
        // The template stays as the language server sent it.
        expect((model.schema.statusCodeResponse as StatusCodeResponse).statusCode.value).toBe("");
    });

    it("drops a user-defined type and keeps the headers when the status code changes", () => {
        const model = returnType();
        model.responses[0].type.value = "MyOk";
        model.responses[0].headers.values = [{ name: "X-Trace", type: "string", optional: false }] as unknown as string[];
        const [changed] = applyResponses(model, [{ statusCode: "201", body: "json", name: "CreatedResponse" }]).responses;
        expect(changed).toMatchObject({ statusCode: { value: "201" }, type: { value: "" }, name: { value: "CreatedResponse" } });
        expect(changed.headers.values).toEqual(model.responses[0].headers.values);
        const [kept] = applyResponses(model, [{ statusCode: "200", body: "xml" }]).responses;
        expect(kept).toMatchObject({ type: { value: "MyOk" }, body: { value: "xml" } });
    });

    it("removes every editable response but not the fixed error", () => {
        const next = applyResponses(returnType(), []);
        expect(next.responses.map((response) => response.statusCode.value)).toEqual(["500"]);
    });
});
