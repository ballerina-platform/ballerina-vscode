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

/**
 * The confirmation shown before deleting an architecture diagram component. A component still in use gets a warning,
 * since deleting it leaves those references undefined and the integration fails to compile. The warning does not say
 * where it is used: no file names.
 */
export function getDeleteConfirmMessage(label: string, check: DeleteCheck): string {
    // A node with no name is referred to as "this", so the message never needs a noun for what is being deleted.
    const name = label ? `'${label}'` : undefined;
    switch (check.status) {
        case "verifying":
            return name ? `Checking usages of ${name}...` : "Checking usages...";
        case "failed":
            return `Could not check whether ${name ?? "this"} is in use. Deleting it may break the integration. ` +
                `Are you sure you want to proceed?`;
        case "verified":
            return check.usages.length === 0
                ? `Are you sure you want to delete ${name ?? "this"}?`
                : `${name ?? "This"} is currently in use. Deleting it may break the integration. ` +
                    `Are you sure you want to proceed?`;
    }
}
