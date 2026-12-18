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

import { GLYPH_SCALE, glyphScaleSx } from "../../../../views/BI/components/glyphScale";
import issue3084 from "./fixtures/issue-3084.json";

describe("glyphScaleSx", () => {
    // Shrinking only: a glyph listed here is one drawn without padding, so it is never enlarged, and it keeps its
    // box so the label beside it does not move.
    it.each(Object.entries(GLYPH_SCALE))("draws %s smaller around its centre (scale %s)", (iconName, scale) => {
        expect(scale).toBeGreaterThan(0);
        expect(scale).toBeLessThan(1);
        expect(glyphScaleSx(iconName)).toEqual({
            display: "inline-block",
            transform: `scale(${scale})`,
            transformOrigin: "center",
        });
    });

    // A reported unpadded glyph has to be listed, so the rule above covers it.
    it.each(issue3084.unpaddedGlyphs)("shrinks the reported %s", (iconName) => {
        expect(GLYPH_SCALE[iconName]).toBeDefined();
        expect(glyphScaleSx(iconName)).toBeDefined();
    });

    it("leaves a padded glyph untouched", () => {
        expect(glyphScaleSx("bi-function")).toBeUndefined();
    });
});
