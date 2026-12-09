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

import React from "react";
import { act } from "react-dom/test-utils";
import { createRoot } from "react-dom/client";
import type { DevantTempConfig } from "@wso2/ballerina-core/lib/rpc-types/platform-ext/interfaces";
import { useDevantTempConfigs } from "./useDevantTempConfigs";

// The package's own React harness, as its other hook tests use.
const renderHook = (hook: () => ReturnType<typeof useDevantTempConfigs>) => {
    const result = {} as { current: ReturnType<typeof useDevantTempConfigs> };
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    function Probe(): null {
        result.current = hook();
        return null;
    }
    act(() => root.render(<Probe />));
    return {
        result,
        unmount: () => {
            act(() => root.unmount());
            container.remove();
        },
    };
};

const config = (name: string): DevantTempConfig => ({ id: name, name, value: "", node: { kind: name } } as unknown as DevantTempConfig);

describe("a connection wizard's placeholder configurables", () => {
    it("are removed when the wizard goes away with them still written, as when the platform changes", () => {
        const remove = jest.fn();
        const { result, unmount } = renderHook(() => useDevantTempConfigs(remove));
        act(() => result.current.set([config("host"), config("port")]));
        expect(result.current.configs.map((item) => item.name)).toEqual(["host", "port"]);

        unmount();
        expect(remove).toHaveBeenCalledTimes(1);
        expect(remove).toHaveBeenCalledWith([{ kind: "host" }, { kind: "port" }]);
    });

    it("are left alone once handed over: removed by Close or Back, or kept as the connection's own", () => {
        const remove = jest.fn();
        const { result, unmount } = renderHook(() => useDevantTempConfigs(remove));
        act(() => result.current.set([config("host")]));
        expect(result.current.take().map((item) => item.name)).toEqual(["host"]);
        expect(result.current.take()).toEqual([]);

        unmount();
        expect(remove).not.toHaveBeenCalled();
    });

    it("are not removed when there are none, or none was written to the file", () => {
        const remove = jest.fn();
        const empty = renderHook(() => useDevantTempConfigs(remove));
        empty.unmount();
        const unwritten = renderHook(() => useDevantTempConfigs(remove));
        act(() => unwritten.result.current.set([{ id: "a", name: "a", value: "" } as DevantTempConfig]));
        unwritten.unmount();
        expect(remove).not.toHaveBeenCalled();
    });
});
