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
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { LineRange } from "@wso2/ballerina-core";

/** Where the delete check stands for the component the person asked to delete. */
export type DeleteCheck =
    | { status: "verifying" }
    | { status: "verified"; usages: LineRange[] }
    | { status: "failed" };

/** Most file names spelled out in a warning before the rest are folded into a count. */
const MAX_LISTED_FILES = 3;

/**
 * The confirmation shown before deleting an architecture diagram component. A component other code still refers to
 * gets a warning naming where, since deleting it leaves those references undefined and the integration fails to
 * compile.
 */
export function getDeleteConfirmMessage(label: string, check: DeleteCheck): string {
    const name = label ? `'${label}'` : "this component";
    switch (check.status) {
        case "verifying":
            return `Checking usages of ${name}...`;
        case "failed":
            return `Could not check whether ${name} is used elsewhere. Deleting it may break the integration. ` +
                `Are you sure you want to proceed?`;
        case "verified": {
            if (check.usages.length === 0) {
                return `Are you sure you want to delete ${name}?`;
            }
            const places = check.usages.length === 1 ? "1 place" : `${check.usages.length} places`;
            return `${name} is used in ${places} (${describeFiles(check.usages)}). ` +
                `Deleting it will break those references. Are you sure you want to proceed?`;
        }
    }
}

function describeFiles(usages: LineRange[]): string {
    const files = Array.from(new Set(usages.map((usage) => usage.fileName).filter(Boolean)));
    if (files.length === 0) {
        return "in this integration";
    }
    if (files.length <= MAX_LISTED_FILES) {
        return files.join(", ");
    }
    return `${files.slice(0, MAX_LISTED_FILES).join(", ")} and ${files.length - MAX_LISTED_FILES} more`;
}
