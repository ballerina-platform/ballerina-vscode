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

// L2: the name under a connection or workflow circle (issue 687). It used to be cut at 16 characters
// and centred in an SVG with less room than that on one side, so long names were clipped at the SVG's
// edge with no sign and no way to read them. Over a corpus of names and positions, the label must take all
// the room around its centre inside the SVG (none only on the SVG's edge), and carry the full name both as
// its text (for the CSS ellipsis to cut) and as its tooltip. Only the text takes the pointer: the box is
// wider than a short name.

import React from "react";
import { render } from "@testing-library/react";
import "@testing-library/jest-dom";
import { EndpointLabel } from "../components/EndpointLabel";
import issue687 from "./fixtures/endpoint-label/issue-687.json";

const NAMES = [
    "db",
    "httpClient",
    "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6",
    "'select",
    ...issue687.names,
];

// [centerX, svgWidth, width]: the API call node's circle (80 in a 130-wide SVG), a circle off to the left,
// and one on the edge, with the label width each leaves
const POSITIONS: [number, number, number][] = [
    [80, 130, 100],
    [30, 130, 60],
    [130, 130, 0],
];

const CASES = NAMES.flatMap((name) =>
    POSITIONS.map(([centerX, svgWidth, expectedWidth]) => ({ name, centerX, svgWidth, expectedWidth }))
);

describe("EndpointLabel", () => {
    it.each(CASES)("keeps $name inside the SVG at x=$centerX of $svgWidth", ({ name, centerX, svgWidth, expectedWidth }) => {
        const { container } = render(
            <svg width={svgWidth} viewBox={`0 0 ${svgWidth} 70`}>
                <EndpointLabel name={name} centerX={centerX} baselineY={66} svgWidth={svgWidth} />
            </svg>
        );
        const box = container.querySelector("foreignObject");
        const x = Number(box.getAttribute("x"));
        const width = Number(box.getAttribute("width"));

        expect(width).toBe(expectedWidth);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + width).toBeLessThanOrEqual(svgWidth);
        expect(x + width / 2).toBeCloseTo(centerX);

        const label = box.querySelector("[title]");
        expect(label).toHaveTextContent(name);
        expect(label).toHaveAttribute("title", name);
        expect(label).toHaveStyle({ textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap", maxWidth: "100%" });
        expect(box).toHaveStyle({ pointerEvents: "none" });
        expect(label).toHaveStyle({ pointerEvents: "auto" });
    });
});
