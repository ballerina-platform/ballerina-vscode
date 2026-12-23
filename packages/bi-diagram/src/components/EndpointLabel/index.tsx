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
import { NODE_TEXT_COLOR } from "../../resources/constants";

const FONT_SIZE = 14;
// GilmerRegular's glyph box, measured in the diagram: it rises 1em above the baseline and drops about 0.21em below
const ASCENT = FONT_SIZE;
const DESCENT = 3;

type EndpointLabelProps = Omit<React.SVGProps<SVGForeignObjectElement>, "x" | "y" | "width" | "height"> & {
    name: string;
    // Horizontal center of the label, in the coordinates of the enclosing SVG
    centerX: number;
    // Baseline of the label's text
    baselineY: number;
    // Width of the enclosing SVG's coordinate space: the label never extends past either edge
    svgWidth: number;
};

// The name under a connection or workflow circle. A name too long for the room beside the circle ends in an
// ellipsis instead of running past the SVG's edge, where it would be cut off without any sign; the full name is in
// the tooltip.
export function EndpointLabel(props: EndpointLabelProps) {
    const { name, centerX, baselineY, svgWidth, style, ...rest } = props;
    const width = 2 * Math.max(0, Math.min(centerX, svgWidth - centerX));

    // The box is the text's glyph box, so the text sits where an SVG <text> at baselineY would. Only the text itself
    // takes the pointer: the box is wider than a short name, and the blank part must not act as the label.
    return (
        <foreignObject
            x={centerX - width / 2}
            y={baselineY - ASCENT}
            width={width}
            height={ASCENT + DESCENT}
            style={{ ...style, pointerEvents: "none" }}
            {...rest}
        >
            <div
                style={{
                    color: NODE_TEXT_COLOR,
                    fontFamily: "GilmerRegular",
                    fontSize: `${FONT_SIZE}px`,
                    lineHeight: `${ASCENT + DESCENT}px`,
                    textAlign: "center",
                }}
            >
                <span
                    title={name}
                    style={{
                        display: "inline-block",
                        maxWidth: "100%",
                        verticalAlign: "top",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        pointerEvents: "auto",
                    }}
                >
                    {name}
                </span>
            </div>
        </foreignObject>
    );
}
