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

/**
 * The fields the user edited, kept across refreshes of the form's fields.
 *
 * A refresh (a diagnostics answer, or a host reloading what it saved) resets the form with every value it holds as
 * that field's default. That has to stay so: a host that saved an edit and reloads it hands back the saved value,
 * and the form must then read as unedited, or the extension keeps treating it as holding unsaved changes
 * (wso2/product-integrator#3164). It also makes an edited field look pristine to react-hook-form, which tells a field
 * is dirty by comparing it with its default: the next change event carrying the same value (a text area's `change`
 * on blur as Save is clicked) drops it from dirtyFields, and the field would be saved as unmodified
 * (wso2/product-integrator#938). So the fields edited before a refresh are remembered here, and added back to the
 * dirtyFields the form hands its host.
 */
export class EditedFields {
    private readonly keys = new Set<string>();

    /** Remembers the fields the user has edited so far, ahead of a refresh. */
    remember(dirtyFields: Record<string, unknown> | undefined): void {
        Object.entries(dirtyFields ?? {}).forEach(([key, dirty]) => {
            if (isEdited(dirty)) {
                this.keys.add(key);
            }
        });
    }

    /**
     * The dirtyFields to hand the host: react-hook-form's own, plus each remembered field it no longer reports. A
     * field it still reports keeps its own entry, which for an array or object value says which leaves changed.
     */
    withRemembered<T extends Record<string, unknown>>(dirtyFields: T | undefined): T {
        const merged: Record<string, unknown> = { ...(dirtyFields ?? {}) };
        this.keys.forEach((key) => {
            if (!Object.prototype.hasOwnProperty.call(merged, key)) {
                merged[key] = true;
            }
        });
        return merged as T;
    }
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
