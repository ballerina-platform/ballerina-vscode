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

import { useCallback, useEffect, useRef, useState } from "react";
import { DevantTempConfig } from "@wso2/ballerina-core/lib/rpc-types/platform-ext/interfaces";

type ConfigNode = NonNullable<DevantTempConfig["node"]>;

/**
 * The placeholder configurables a connection wizard has written to `config.bal`. Those still there when the wizard
 * goes away, however it goes, are removed: one replaced without Close or Back, as on a platform switch, leaves none.
 */
export function useDevantTempConfigs(remove: (nodes: ConfigNode[]) => unknown) {
    const [configs, setState] = useState<DevantTempConfig[]>([]);
    const written = useRef<DevantTempConfig[]>([]);
    const removeLatest = useRef(remove);
    removeLatest.current = remove;

    const set = useCallback((next: DevantTempConfig[]) => {
        written.current = next;
        setState(next);
    }, []);

    /** Hands the placeholders over: the caller removes them, or they are now the connection's own. */
    const take = useCallback(() => {
        const taken = written.current;
        written.current = [];
        return taken;
    }, []);

    useEffect(
        () => () => {
            const nodes = take()
                .map((config) => config.node)
                .filter((node): node is ConfigNode => !!node);
            if (nodes.length > 0) {
                void removeLatest.current(nodes);
            }
        },
        [take],
    );

    return { configs, set, take };
}
