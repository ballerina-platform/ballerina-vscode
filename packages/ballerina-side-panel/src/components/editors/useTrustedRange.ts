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

import { useEffect, useReducer } from "react";
import { LineRange } from "@wso2/ballerina-core";
import { IdentifierRenameLog } from "./identifierRenames";

/** Why a host's Save is disabled while its range is not trusted (see useTrustedRange); shown with the form. */
export const UNTRUSTED_RANGE_MESSAGE =
    "The source changed in a way this form can't follow. Reopen the form to save your changes.";

/**
 * Whether a host can still save its node at the range it tracks in a rename log (IdentifierRenameLog.isTrusted),
 * kept up to date as renames are logged. A host disables saving while it is false: the range may no longer cover
 * the node, so a save could overwrite what follows it.
 */
export function useTrustedRange(renameLog: IdentifierRenameLog | undefined, range: LineRange | undefined): boolean {
    const [, rerender] = useReducer((count: number) => count + 1, 0);
    useEffect(() => renameLog?.subscribe(rerender), [renameLog]);
    return !renameLog || renameLog.isTrusted(range);
}
