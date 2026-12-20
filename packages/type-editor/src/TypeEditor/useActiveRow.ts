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

import { useCallback, useState } from "react";

type ActiveRowUpdate = number | undefined | ((current: number | undefined) => number | undefined);

/**
 * The row being edited in a type's member list. It belongs to the type it was set for: once the editor is given a
 * type with another name, without being remounted, the row is cleared, so each clash shows its message under its
 * first row, also when the editor is given the earlier type back. Cleared while rendering, so the stale row is never
 * shown, not even for one render.
 */
export function useActiveRow(typeName: string | undefined): [number | undefined, (update: ActiveRowUpdate) => void] {
    const [active, setActive] = useState<{ typeName?: string; index?: number }>({ typeName });
    if (active.typeName !== typeName) {
        // Another type: React renders again with the cleared row before it shows anything.
        setActive({ typeName });
    }
    const activeIndex = active.typeName === typeName ? active.index : undefined;
    const setActiveIndex = useCallback((update: ActiveRowUpdate) => {
        setActive((prev) => {
            const current = prev.typeName === typeName ? prev.index : undefined;
            return { typeName, index: typeof update === "function" ? update(current) : update };
        });
    }, [typeName]);
    return [activeIndex, setActiveIndex];
}
