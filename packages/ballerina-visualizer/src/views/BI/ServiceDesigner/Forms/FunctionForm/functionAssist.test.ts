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

import type { FunctionModel } from "@wso2/ballerina-core";
import { applyFunction, describeFunction, FUNCTION_SLOT } from "./functionAssist";

const model = (nameEditable: boolean) => ({
    name: { value: "init", editable: nameEditable },
    returnType: { value: "", editable: true, responses: [] },
    parameters: [],
}) as unknown as FunctionModel;

describe("service function for the form Copilot", () => {
    it("offers the name and return type", () => {
        expect(describeFunction(model(true)).map((slot) => [slot.path, slot.value])).toEqual([
            [FUNCTION_SLOT.name, "init"],
            [FUNCTION_SLOT.returnType, ""],
        ]);
    });

    it("leaves out a name the form does not let change, as for the init function", () => {
        expect(describeFunction(model(false)).map((slot) => slot.path)).toEqual([FUNCTION_SLOT.returnType]);
    });

    it("sets the values given and keeps the rest", () => {
        const next = applyFunction(model(true), { [FUNCTION_SLOT.returnType]: " error? " });
        expect(next.name.value).toBe("init");
        expect(next.returnType).toMatchObject({ value: "error?", responses: [] });
    });
});
