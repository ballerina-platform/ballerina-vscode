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

// useTrustedRange is what disables a host's Save (FlowNodeForm, KnowledgeBaseForm): it must follow the log
// without the host re-rendering for another reason, and stop following it once the host unmounts.

import { act, renderHook } from "@testing-library/react";
import type { LineRange } from "@wso2/ballerina-core";
import { IdentifierRenameLog } from "../components/editors/identifierRenames";
import { useTrustedRange } from "../components/editors/useTrustedRange";

const nodeRange = (endOffset = 40): LineRange => ({
    fileName: "main.bal",
    startLine: { line: 2, offset: 0 },
    endLine: { line: 2, offset: endOffset },
});
const renameOnTheLine = { fileName: "main.bal", line: 2, offset: 18, delta: 8 };

describe("useTrustedRange", () => {
    it("turns false when a rename that left out the formatting is logged, with no other re-render", () => {
        const log = new IdentifierRenameLog();
        const range = nodeRange();
        log.track(range);
        const { result } = renderHook(() => useTrustedRange(log, range));
        expect(result.current).toBe(true);

        act(() => {
            log.complete(log.begin(), renameOnTheLine, false);
        });

        expect(result.current).toBe(false);
    });

    it("stays true over an exact rename, and is true for a range read again after an inexact one", () => {
        const log = new IdentifierRenameLog();
        const range = nodeRange();
        log.track(range);
        const { result, rerender } = renderHook(({ r }) => useTrustedRange(log, r), { initialProps: { r: range } });

        act(() => {
            log.complete(log.begin(), renameOnTheLine);
        });
        expect(result.current).toBe(true);

        act(() => {
            log.complete(log.begin(), renameOnTheLine, false);
        });
        expect(result.current).toBe(false);

        const reread = nodeRange(56);
        log.track(reread);
        rerender({ r: reread });
        expect(result.current).toBe(true);
    });

    it("is true without a log", () => {
        const { result } = renderHook(() => useTrustedRange(undefined, nodeRange()));
        expect(result.current).toBe(true);
    });

    // Through the log's public API: the stop function subscribe returned is called on unmount. (React drops
    // updates to an unmounted hook, so a listener left behind would not show in its result.)
    it("stops following the log when unmounted", () => {
        const log = new IdentifierRenameLog();
        const stopped = jest.fn();
        const subscribe = log.subscribe.bind(log);
        jest.spyOn(log, "subscribe").mockImplementation((listener) => {
            const stop = subscribe(listener);
            return () => {
                stopped();
                stop();
            };
        });
        const { unmount } = renderHook(() => useTrustedRange(log, nodeRange()));
        expect(stopped).not.toHaveBeenCalled();

        unmount();

        expect(stopped).toHaveBeenCalledTimes(1);
    });
});
