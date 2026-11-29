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

import { FormAssistSlot, FunctionModel, PropertyModel } from "@wso2/ballerina-core";
import { slotProperty } from "../../../Forms/form-assist/slots";

export const FUNCTION_SLOT = { name: "function.name", returnType: "function.returnType" };

/** The function's name and return type, where the form lets them change. */
export function describeFunction({ name, returnType }: FunctionModel): FormAssistSlot[] {
    const slots: (FormAssistSlot | false)[] = [
        !!name?.editable && { path: FUNCTION_SLOT.name, label: "Function Name", value: name.value ?? "", property: slotProperty({ fieldType: "IDENTIFIER" }) },
        !!returnType?.editable && { path: FUNCTION_SLOT.returnType, label: "Return Type", value: returnType.value ?? "", property: slotProperty({ fieldType: "TYPE" }), optional: true },
    ];
    return slots.filter(Boolean) as FormAssistSlot[];
}

/** The function with the Copilot's values set; a slot it left out keeps its value. */
export function applyFunction(model: FunctionModel, values: Record<string, string>): FunctionModel {
    const set = (property: PropertyModel, path: string) => (values[path] === undefined ? property : { ...property, value: values[path].trim() });
    return { ...model, name: set(model.name, FUNCTION_SLOT.name), returnType: set(model.returnType, FUNCTION_SLOT.returnType) };
}
