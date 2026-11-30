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

import type { ParameterModel } from "@wso2/ballerina-core";

jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/form-property-utils"));
jest.mock("../../utils", () => ({ HTTP_ENUM_TYPES: ["string"] }));
import { applyDatabind, bindingPath, describeDatabind } from "./databindAssist";
import { paramPath } from "../TriggerHandlerForm/annotationAssist";

const param = (kind: string, name: string, type: string, patch: Partial<ParameterModel> = {}): ParameterModel => ({
    kind, enabled: true, editable: true, optional: false,
    metadata: { label: name, description: "" },
    name: { value: name },
    type: { value: type },
    ...patch,
}) as unknown as ParameterModel;

const label = (p: ParameterModel) => p.metadata.label;

// Shapes from the language server's add-function fixtures: a broker's payload and a CDC event's entry.
const record = param("REQUIRED", "message", "jms:Message", { enabled: true });
const payload = param("DATA_BINDING", "message", "Message", { enabled: false });
const afterEntry = param("DATA_BINDING", "afterEntry", "record {}", { type: { value: "record {}", placeholder: "record {}" } as ParameterModel["type"] });
const tableName = param("OPTIONAL", "tableName", "string", { optional: true, enabled: false });

describe("message handler for the form Copilot", () => {
    it("offers the payload as unbound while it is off, and an advanced parameter as a flag", () => {
        const [binding, flag] = describeDatabind([record, payload, tableName], false, () => "Message");
        expect(binding).toMatchObject({ path: bindingPath(0), label: "Message", value: "", optional: true });
        expect(flag).toMatchObject({ path: paramPath("tableName"), label: "TableName", value: "false" });
    });

    it("binds the legacy payload as the form defines it, and unbinds it back to the record", () => {
        const bound = applyDatabind([record, payload], { [bindingPath(0)]: "Order" }, false);
        expect(bound[1]).toMatchObject({ enabled: true, name: { value: "payload" }, type: { value: "Order" } });
        const unbound = applyDatabind(bound, { [bindingPath(0)]: "" }, false);
        expect(unbound.map((p) => p.enabled)).toEqual([true, false]);
    });

    it("reads an inline binding at its default as empty and sets or restores its type", () => {
        expect(describeDatabind([afterEntry], true, label)[0]).toMatchObject({ value: "", description: expect.stringContaining("Empty means record {}.") });
        const custom = applyDatabind([afterEntry], { [bindingPath(0)]: "Customer" }, true);
        expect(custom[0].type.value).toBe("Customer");
        expect(applyDatabind(custom, { [bindingPath(0)]: "" }, true)[0].type.value).toBe("record {}");
    });

    it("turns an advanced parameter on, named from its label, and leaves values it kept alone", () => {
        const params = [afterEntry, tableName];
        expect(applyDatabind(params, { [bindingPath(0)]: "", [paramPath("tableName")]: "false" }, true)).toBe(params);
        const [, on] = applyDatabind(params, { [paramPath("tableName")]: "true" }, true);
        expect(on).toMatchObject({ enabled: true, name: { value: "tablename" } });
    });
});
