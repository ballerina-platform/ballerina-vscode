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

import { FormValues } from "./types";

/**
 * The defaults a refresh of the form's fields resets the form to, for the values it already holds: each value
 * becomes its field's default, except an edited field's, which keeps the default it was edited from.
 *
 * The reset keeps an edited field's value (`keepDirtyValues`), so moving its default to that value is not needed to
 * keep it. It would make the field look unedited: react-hook-form tells a field is dirty by comparing it with its
 * default, so the next change event carrying the same value (a text area's `change` on blur as Save is clicked)
 * would drop it from dirtyFields, and the field would be saved as unmodified.
 *
 * @param formValues      the values the form holds
 * @param dirtyFields     the fields the user edited, as react-hook-form reports them
 * @param appliedDefaults the defaults the previous reset applied
 * @returns the defaults for the fields that hold a value
 */
export function carryOverDefaults(
    formValues: FormValues,
    dirtyFields: Record<string, unknown> | undefined,
    appliedDefaults: FormValues
): FormValues {
    const defaults: FormValues = {};
    Object.keys(formValues).forEach((key) => {
        if (formValues[key] === undefined || formValues[key] === "") {
            return;
        }
        defaults[key] = isEdited(dirtyFields?.[key]) && key in appliedDefaults ? appliedDefaults[key] : formValues[key];
    });
    return defaults;
}

/**
 * Tells whether a dirtyFields entry marks an edit. For an array or object value react-hook-form keeps a nested
 * structure with a flag per leaf, which is truthy even when every flag is false.
 */
function isEdited(dirty: unknown): boolean {
    if (dirty !== null && typeof dirty === "object") {
        return Object.values(dirty).some(isEdited);
    }
    return dirty === true;
}
