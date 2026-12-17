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

import { debounce } from "lodash";
import type { RequestGate } from "./request-gate";

/**
 * Debounces a completions request whose last argument is its request token, from `gate.begin()` when the edit asks.
 *
 * Typing stays silent on failure: `onFailure` runs only while the token is current, so a superseded request cannot
 * clear what a later one published. The failure never rejects either: lodash hands every later call the result of
 * the last call that fired, so a rejection would make the next edit look failed before its own request went out.
 */
export function debounceCompletionRequests<A extends unknown[], R>(
    fetch: (...args: [...A, number]) => Promise<R>,
    gate: RequestGate,
    onFailure: (error: unknown) => void,
    wait = 250
) {
    return debounce(async (...args: [...A, number]): Promise<R | undefined> => {
        const requestToken = args[args.length - 1] as number;
        try {
            return await fetch(...args);
        } catch (error) {
            console.error(">>> Error getting expression completions", error);
            if (gate.isCurrent(requestToken)) {
                onFailure(error);
            }
            return undefined;
        }
    }, wait);
}

/**
 * Runs what follows picking a completion item that adds an import: `addImport`, then `afterwards` (drop the requests
 * made so far and clear the lists). An edit made while the import is added (`:` typed right after `kafka`) asks for
 * completions of its own, so `afterwards` is skipped rather than drop that edit's request.
 */
export async function completeItemPick(
    gate: RequestGate,
    addImport: () => Promise<void>,
    afterwards: () => void
): Promise<void> {
    const pickToken = gate.begin();
    await addImport();
    if (gate.isCurrent(pickToken)) {
        afterwards();
    }
}
