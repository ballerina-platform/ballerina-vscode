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

import { ParameterModel, PropertyModel } from "@wso2/ballerina-core";
import { applyAnnotation, applyHeaders, describeAnnotation, describeHeaders, unitKeys } from "../../../../views/BI/ServiceDesigner/Forms/TriggerHandlerForm/annotationAssist";

const tool = {
    metadata: { label: "Tool" },
    properties: {
        structuredOutput: {
            metadata: { label: "Structured Output" }, placeholder: "Auto", optional: true, enabled: false, value: "",
            types: [{ fieldType: "SINGLE_SELECT", selected: true, options: [{ value: "true", label: "Required" }, { value: "false", label: "Off" }] }],
        },
        scopes: { metadata: { label: "Required Scopes" }, optional: true, enabled: true, value: "[\"read\"]", types: [{ fieldType: "EXPRESSION", ballerinaType: "string[]", selected: true }] },
    },
} as unknown as PropertyModel;

describe("tool annotation for the form Copilot", () => {
    it("offers a select by its options with what empty means, and a value as it is", () => {
        const [select, scopes] = describeAnnotation("toolConfig", tool, () => true);
        expect(select.path).toBe("toolConfig.structuredOutput");
        expect(select.value).toBe("");
        expect(select.description).toContain("Empty means Auto.");
        expect(scopes.value).toBe("[\"read\"]");
    });

    it("sets a value on and leaves an emptied one out", () => {
        const updated = applyAnnotation("toolConfig", tool, { "toolConfig.structuredOutput": "true", "toolConfig.scopes": "" })!;
        const fields = updated.properties as Record<string, PropertyModel>;
        expect(fields.structuredOutput).toMatchObject({ enabled: true, value: "true" });
        expect(fields.scopes.enabled).toBe(false);
    });
});

// An after-processing group whose action is a choice: Move, with the directory it moves to, or Delete.
const afterProcessing = {
    metadata: { label: "After File Processing" },
    properties: {
        afterProcess: {
            metadata: { label: "After Process" }, value: "false", optional: true,
            properties: {
                action: {
                    metadata: { label: "Action" }, codedata: { type: "FIELD_VALUE_CHOICE" }, value: "", optional: false,
                    choices: [
                        { metadata: { label: "Move" }, value: "MOVE", enabled: false, properties: {
                            moveTo: { metadata: { label: "Move To" }, value: "/home/processed", optional: false, types: [{ fieldType: "TEXT", selected: true }] },
                        } },
                        { metadata: { label: "Delete" }, value: "DELETE", enabled: false },
                    ],
                },
            },
        },
    },
} as unknown as PropertyModel;

const actionOf = (annotation: PropertyModel) =>
    ((annotation.properties as Record<string, PropertyModel>).afterProcess.properties as Record<string, PropertyModel>).action;

describe("annotation choice for the form Copilot", () => {
    it("offers the choice by its branches while its group is on, and a branch's fields while that branch is chosen", () => {
        const [group, action, moveTo, ...rest] = describeAnnotation("config", afterProcessing, () => true);
        expect(group).toMatchObject({ path: "config.afterProcess", value: "false" });
        expect(action).toMatchObject({ path: "config.afterProcess.action", value: "", when: [{ path: "config.afterProcess", values: ["true"] }] });
        expect(action.property.types[0]).toMatchObject({ fieldType: "SINGLE_SELECT", options: [{ value: "MOVE", label: "Move" }, { value: "DELETE", label: "Delete" }] });
        expect(moveTo).toMatchObject({
            path: "config.afterProcess.action.MOVE.moveTo", value: "/home/processed", optional: false,
            when: [{ path: "config.afterProcess", values: ["true"] }, { path: "config.afterProcess.action", values: ["MOVE"] }],
        });
        expect(rest).toEqual([]);
    });

    it("chooses the branch and writes its field", () => {
        const updated = applyAnnotation("config", afterProcessing, {
            "config.afterProcess": "true", "config.afterProcess.action": "MOVE", "config.afterProcess.action.MOVE.moveTo": "/archive",
        })!;
        expect((updated.properties as Record<string, PropertyModel>).afterProcess).toMatchObject({ enabled: true, value: "true" });
        const action = actionOf(updated);
        expect(action.value).toBe("MOVE");
        expect(action.choices!.map((branch) => branch.enabled)).toEqual([true, false]);
        expect((action.choices![0].properties as Record<string, PropertyModel>).moveTo.value).toBe("/archive");
    });

    it("chooses a branch and turns its group on when only the branch's field is set", () => {
        const updated = applyAnnotation("config", afterProcessing, { "config.afterProcess.action.MOVE.moveTo": "/archive" })!;
        expect((updated.properties as Record<string, PropertyModel>).afterProcess.value).toBe("true");
        expect(actionOf(updated).value).toBe("MOVE");
    });

    it("keeps the set choice over a field of another branch, and leaves an unset annotation unchanged", () => {
        const updated = applyAnnotation("config", afterProcessing, {
            "config.afterProcess.action": "DELETE", "config.afterProcess.action.MOVE.moveTo": "/archive",
        })!;
        expect(actionOf(updated).choices!.map((branch) => branch.enabled)).toEqual([false, true]);
        expect(applyAnnotation("config", afterProcessing, {})).toBeUndefined();
    });

    it("opens the section for a change to the choice, a branch field or a modifier", () => {
        const keys = unitKeys([
            { id: "config", kind: "ANNOTATION", propertyKey: "config", property: afterProcessing },
            { id: "stream", kind: "MODIFIER", propertyKey: "stream" },
        ]);
        expect(keys).toEqual(["config.afterProcess", "config.afterProcess.action", "config.afterProcess.action.MOVE.moveTo", "stream"]);
    });
});

const headerTemplate = {
    metadata: { label: "HTTP Headers" }, name: { value: "" }, headerName: { value: "" }, type: { value: "string" },
} as unknown as ParameterModel;
const bound = { ...headerTemplate, name: { value: "traceId" }, headerName: { value: "\"X-Trace-Id\"" }, type: { value: "string" } } as unknown as ParameterModel;

describe("bound headers for the form Copilot", () => {
    it("offers each bound header by its name and type", () => {
        expect(describeHeaders(headerTemplate, [bound], ["string", "int"]).rows).toEqual([{ header: "X-Trace-Id", type: "string" }]);
    });

    it("keeps a bound header's parameter and adds a new one named as the header editor names it", () => {
        const [kept, added] = applyHeaders(headerTemplate, [bound], [{ header: "x-trace-id" }, { header: "Content-Type", type: "string" }]);
        expect(kept).toBe(bound);
        expect(added).toMatchObject({ name: { value: "contentType" }, headerName: { value: "\"Content-Type\"" }, type: { value: "string" }, httpParamType: "HEADER" });
    });

    it("binds a header repeated in any case once, and drops quotes Copilot added", () => {
        const headers = applyHeaders(headerTemplate, [bound], [{ header: "x-trace-id" }, { header: "X-Trace-Id" }, { header: "\"Accept\"" }]);
        expect(headers).toHaveLength(2);
        expect(headers[0]).toBe(bound);
        expect(headers[1]).toMatchObject({ headerName: { value: "\"Accept\"" }, name: { value: "accept" } });
    });
});

