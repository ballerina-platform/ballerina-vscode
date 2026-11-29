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

import { upperFirst } from "lodash";
import { FormAssistSlot, FunctionModel, Imports, ParameterModel } from "@wso2/ballerina-core";
import { flagValue, slotProperty } from "../../../Forms/form-assist/slots";
import { describeParams, paramPath } from "../TriggerHandlerForm/annotationAssist";

// A message handler's bound types and advanced parameters; `inline` binds each DATA_BINDING parameter, e.g. a CDC event's entries, instead of one payload.

const isBinding = (param: ParameterModel) => param.kind === "DATA_BINDING";
const sameParam = (a: ParameterModel, b: ParameterModel) => a.kind === b.kind && a.name?.value === b.name?.value;

export const bindingPath = (index: number) => `binding.${index}`;

/** The parameters whose types the form binds: legacy mode has one payload, on or off; inline mode each enabled DATA_BINDING parameter. */
export const bindingParams = (params: ParameterModel[] = [], inline: boolean) => inline
    ? params.filter((param) => isBinding(param) && param.enabled !== false)
    : params.filter(isBinding).slice(0, 1);

export const advancedParams = (params: ParameterModel[] = []) => params.filter((param) => !isBinding(param) && param.optional);

/** An inline binding set to a type other than its default. */
export const isCustomized = (param: ParameterModel) => !!param.type?.value?.trim() && param.type.value !== param.type.placeholder;

const boundType = (param: ParameterModel, inline: boolean) => ((inline ? isCustomized(param) : param.enabled) ? param.type?.value ?? "" : "");

/** Binds the parameter to `type`; legacy mode also names it payload and turns it on. */
export function bindType(params: ParameterModel[], target: ParameterModel, type: string, inline: boolean, imports?: Imports): ParameterModel[] {
    return params.map((param) => (sameParam(param, target) ? {
        ...param,
        ...(!inline && { name: { ...param.name, value: "payload" }, enabled: true }),
        type: { ...param.type, value: type, ...(imports && { imports }) },
    } : param));
}

/** Unbinds the parameter: inline mode puts back its default type, legacy mode turns it off and the required parameters on. */
export function unbindType(params: ParameterModel[], target: ParameterModel, inline: boolean): ParameterModel[] {
    return params.map((param) => {
        if (sameParam(param, target)) {
            return inline ? { ...param, type: { ...param.type, value: param.type?.placeholder || param.type?.value || "" } } : { ...param, enabled: false };
        }
        return !inline && param.kind === "REQUIRED" ? { ...param, enabled: true } : param;
    });
}

/** Turns an advanced parameter on or off; its name comes from its label, as the checkbox names it. */
export const toggleAdvanced = (params: ParameterModel[], target: ParameterModel, enabled: boolean): ParameterModel[] => params.map((param) =>
    param.metadata.label === target.metadata.label && param.name.value === target.name.value
        ? { ...param, enabled, name: { ...param.name, value: target.metadata.label.toLowerCase().replace(/ /g, "_") } }
        : param);

const bindingDescription = (param: ParameterModel, inline: boolean) => {
    if (!inline) {
        return "The type the message is bound to. Empty means no data binding.";
    }
    return param.type?.placeholder ? `The type this value is bound to. Empty means ${param.type.placeholder}.` : "The type this value is bound to.";
};

/** The bound types, each labelled as the form shows it, and the advanced parameters, each on or off. */
export function describeDatabind(params: ParameterModel[], inline: boolean, label: (param: ParameterModel) => string): FormAssistSlot[] {
    const advanced = advancedParams(params).filter((param) => param.editable !== false)
        .map((param): [string, ParameterModel] => [param.metadata.label, { ...param, metadata: { ...param.metadata, label: upperFirst(param.metadata.label) } }]);
    return [
        ...bindingParams(params, inline).map((param, index) => ({
            path: bindingPath(index), label: label(param), description: bindingDescription(param, inline),
            property: slotProperty({ fieldType: "TYPE" }), value: boundType(param, inline), optional: true,
        })),
        ...describeParams(advanced),
    ];
}

/** The parameters with the Copilot's values set; a value it left out or kept leaves its parameter as it is. */
export function applyDatabind(params: ParameterModel[], values: Record<string, string>, inline: boolean): ParameterModel[] {
    const bound = bindingParams(params, inline).reduce((current, param, index) => {
        const type = values[bindingPath(index)]?.trim();
        if (type === undefined || type === boundType(param, inline)) {
            return current;
        }
        return type ? bindType(current, param, type, inline) : unbindType(current, param, inline);
    }, params);
    return advancedParams(bound).reduce((current, param) => {
        const enabled = flagValue(values[paramPath(param.metadata.label)]);
        return enabled === undefined || enabled === param.enabled ? current : toggleAdvanced(current, param, enabled);
    }, bound);
}

/** The handler as the form's Copilot names it; a new one has no source to read yet. */
export const databindSubject = (model: FunctionModel, isNew: boolean, moduleName?: string) => ({
    node: `the ${model.name?.value} handler of a ${moduleName} service`,
    subjectRange: isNew ? undefined : model.codedata?.lineRange,
});
