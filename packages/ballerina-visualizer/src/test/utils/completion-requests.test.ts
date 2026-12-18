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

// L1: how FlowNodeForm, ArtifactForm and FocusFlowDiagram debounce completion requests and finish an item pick.

import { debounce } from "lodash";
import { completeItemPick, debounceCompletionRequests } from "../../utils/completion-requests";
import { createRequestGate } from "../../utils/request-gate";

type Fetch = (expression: string, requestToken: number) => Promise<string[]>;

const deferred = () => {
    let resolve!: () => void;
    const promise = new Promise<void>((res) => {
        resolve = res;
    });
    return { promise, resolve };
};

describe("debounceCompletionRequests", () => {
    let consoleError: jest.SpyInstance;
    beforeEach(() => {
        consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    });
    afterEach(() => consoleError.mockRestore());

    // Why the wrapper exists: lodash returns the last fired call's result to every later call.
    it("lodash's debounce alone hands an earlier request's failure to the next edit", async () => {
        const fetch = jest.fn<ReturnType<Fetch>, Parameters<Fetch>>()
            .mockRejectedValueOnce(new Error("`ka` failed"));
        const debounced = debounce(fetch, 250);
        const failed = debounced("ka", 1);
        failed?.catch((): void => undefined);
        await expect(debounced.flush()).rejects.toThrow("`ka` failed");

        await expect(debounced("kafka:", 2)).rejects.toThrow("`ka` failed");
        debounced.cancel();
    });

    it("INVARIANT: an earlier request's failure never rejects a later edit's call", async () => {
        const gate = createRequestGate();
        const fetch = jest.fn<ReturnType<Fetch>, Parameters<Fetch>>()
            .mockRejectedValueOnce(new Error("`ka` failed"))
            .mockResolvedValueOnce(["DEFAULT_URL"]);
        const debounced = debounceCompletionRequests<[string], string[]>(fetch, gate, jest.fn());

        debounced("ka", gate.begin());
        await expect(debounced.flush()).resolves.toBeUndefined();

        await expect(debounced("kafka:", gate.begin())).resolves.toBeUndefined();
        await expect(debounced.flush()).resolves.toEqual(["DEFAULT_URL"]);
    });

    it("INVARIANT: a superseded request's failure never clears the lists", async () => {
        const gate = createRequestGate();
        const onFailure = jest.fn();
        const debounced = debounceCompletionRequests<[string], string[]>(
            jest.fn().mockRejectedValue(new Error("failed")), gate, onFailure
        );

        const kafToken = gate.begin();
        debounced("kaf.", kafToken);
        gate.begin(); // `kafka:` is asked for before `kaf.`'s request fails
        await debounced.flush();
        expect(onFailure).not.toHaveBeenCalled();
    });

    it("clears the lists when the latest request fails", async () => {
        const gate = createRequestGate();
        const onFailure = jest.fn();
        const debounced = debounceCompletionRequests<[string], string[]>(
            jest.fn().mockRejectedValue(new Error("failed")), gate, onFailure
        );

        debounced("kafka:", gate.begin());
        await debounced.flush();
        expect(onFailure).toHaveBeenCalledTimes(1);
    });
});

describe("completeItemPick", () => {
    it("drops the requests made so far and clears the lists once the import is added", async () => {
        const gate = createRequestGate();
        const acceptedTextToken = gate.begin(); // the accepted text's own edit asked first
        const afterwards = jest.fn();

        await completeItemPick(gate, async () => undefined, afterwards);
        expect(gate.isCurrent(acceptedTextToken)).toBe(false);
        expect(afterwards).toHaveBeenCalledTimes(1);
    });

    it("INVARIANT: an edit made while the import is added keeps its request", async () => {
        const gate = createRequestGate();
        const importAdded = deferred();
        const afterwards = jest.fn();

        const pick = completeItemPick(gate, () => importAdded.promise, afterwards);
        const colonToken = gate.begin(); // `:` typed right after `kafka`
        importAdded.resolve();
        await pick;

        expect(afterwards).not.toHaveBeenCalled();
        expect(gate.isCurrent(colonToken)).toBe(true);
    });
});
