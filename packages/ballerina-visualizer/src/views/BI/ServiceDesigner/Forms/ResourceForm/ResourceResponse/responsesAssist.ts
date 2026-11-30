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

import { cloneDeep } from "lodash";
import { alignRows, FormAssistGroup, PropertyModel, ReturnTypeModel, StatusCodeResponse, VisibleTypeItem, VisibleTypesResponse } from "@wso2/ballerina-core";
import { choiceSlot, slotProperty } from "../../../../Forms/form-assist/slots";

type Row = Record<string, string>;

export const RESPONSES_GROUP = "responses";

export const isStandardStatus = (code: VisibleTypeItem) => ["1XX", "2XX", "3XX", "4XX", "5XX"].includes(code.labelDetails.description);

const optionalSlot = (fieldType: string) => ({ ...slotProperty({ fieldType }), optional: true });

// A response the resource always returns, e.g. its error, cannot be edited or removed.
const isEditable = (response: StatusCodeResponse) => response.editable !== false;

const row = (response: StatusCodeResponse): Row => ({
    statusCode: response.statusCode?.value ?? "",
    body: response.body?.value ?? "",
    mediaType: response.mediaType?.value ?? "",
    name: response.name?.value ?? "",
});

const withValue = (property: PropertyModel | undefined, value: string | undefined): PropertyModel =>
    value === undefined ? property : { ...property, value };

// The type names the status code's response, so a new code drops a user-defined type.
const write = (response: StatusCodeResponse, given: Row): StatusCodeResponse => ({
    ...response,
    statusCode: withValue(response.statusCode, given.statusCode),
    type: given.statusCode === undefined || given.statusCode === response.statusCode?.value ? response.type : withValue(response.type, ""),
    body: withValue(response.body, given.body),
    mediaType: withValue(response.mediaType, given.mediaType),
    name: withValue(response.name, given.name),
});

/** The editable responses as one Copilot row group, offered once the status codes are known; headers stay with the response editor. */
export function describeResponses(model: ReturnTypeModel, codes: VisibleTypesResponse): FormAssistGroup[] {
    const options = codes.filter(isStandardStatus)
        .map((code) => ({ value: code.labelDetails.detail, label: `${code.labelDetails.detail} - ${code.label}` }));
    return options.length ? [{
        id: RESPONSES_GROUP,
        label: "Responses",
        rowLabel: "Response",
        description: "What the resource returns, one response per status code.",
        item: [
            { key: "statusCode", label: "Status Code", property: choiceSlot(options) },
            { key: "body", label: "Response Body Schema", property: optionalSlot("TYPE") },
            { key: "mediaType", label: "Content Type", property: optionalSlot("STRING") },
            { key: "name", label: "Response Name", property: optionalSlot("IDENTIFIER") },
        ],
        rows: (model.responses ?? []).filter(isEditable).map(row),
        min: 0,
    }] : [];
}

/** Rewrites the editable responses; a row that keeps a response's status code keeps that response and its headers. */
export function applyResponses(model: ReturnTypeModel, rows: Row[]): ReturnTypeModel {
    const all = model.responses ?? [];
    const shown = all.filter(isEditable);
    const created = (): StatusCodeResponse => ({ ...cloneDeep(model.schema.statusCodeResponse as StatusCodeResponse), enabled: true });
    const written = alignRows(shown.map((response) => response.statusCode?.value ?? ""), rows.map((given) => given.statusCode ?? ""))
        .filter((step) => step.after !== undefined)
        .map((step) => write(step.before !== undefined ? shown[step.before] : created(), rows[step.after!]));
    const responses = all.filter((response) => !isEditable(response));
    responses.splice(shown.length ? all.indexOf(shown[0]) : 0, 0, ...written);
    return { ...model, enabled: responses.length > 0, responses };
}
