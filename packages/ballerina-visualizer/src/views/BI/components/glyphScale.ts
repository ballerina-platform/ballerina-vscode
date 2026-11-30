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

import type { CSSProperties } from "react";

/**
 * Glyphs drawn without the padding the `bi-*` icons have, scaled to look the same size beside them.
 * `configurable-icon` fills its 16-unit box; a `bi-*` icon leaves about a sixth of its 24-unit box clear.
 */
export const GLYPH_SCALE: Record<string, number> = {
    "configurable-icon": 0.75,
};

/**
 * The `iconSx` that draws a glyph the size of its neighbours (see GLYPH_SCALE), or `undefined` for one that needs
 * no correction. The glyph keeps its box and place, and is only drawn smaller around its centre.
 */
export function glyphScaleSx(iconName: string): CSSProperties | undefined {
    const scale = GLYPH_SCALE[iconName];
    if (!scale) {
        return undefined;
    }
    return { display: "inline-block", transform: `scale(${scale})`, transformOrigin: "center" };
}
