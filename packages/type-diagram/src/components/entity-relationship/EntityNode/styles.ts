/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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

import styled from '@emotion/styled';
import { ThemeColors } from '@wso2/ui-toolkit';

interface StyleProps {
    isAnonymous: boolean;
    isEditMode?: boolean;
    isSelected?: boolean;
    isClickable?: boolean;
    shouldShade?: boolean;
    isFocused?: boolean;
}

export const EntityNode: React.FC<any> = styled.div`
    background-color: ${(props: StyleProps) => props.isSelected ? ThemeColors.SURFACE_DIM_2 :
        props.isAnonymous ? ThemeColors.SURFACE_BRIGHT : ThemeColors.SURFACE_BRIGHT};
    border: ${(props: StyleProps) => `1.8px solid ${props.isSelected ? ThemeColors.HIGHLIGHT :
        props.isAnonymous ? ThemeColors.PRIMARY : props.isFocused ? ThemeColors.HIGHLIGHT : ThemeColors.OUTLINE_VARIANT}`};
    border-radius: 6px !important;
    color: ${(props: StyleProps) => props.isAnonymous ? ThemeColors.PRIMARY : ThemeColors.ON_SURFACE};
    cursor: ${(props: StyleProps) => props.isEditMode ? `pointer` : `auto`};
    display: flex;
    flex-direction: column;
    min-height: 40px;
    opacity: ${(props: StyleProps) => props.shouldShade ? 0.85 : 1};
    overflow: hidden;
`;

export const EntityHead: React.FC<any> = styled.div`
    align-items: center;
     border-bottom: ${(props: StyleProps) =>
        `1px solid ${props.isSelected ? ThemeColors.HIGHLIGHT : ThemeColors.OUTLINE_VARIANT}`};
    display: flex;
    flex-direction: row;
    width: 100%;
    height: 40px;
    justify-content: center;
    line-height: 20px;
    min-width: calc(100% - 32px);
    padding: 0 8px;
    text-align: center;
`;

export const EntityName: React.FC<any> = styled.span`
    font-family: "GilmerMedium";
    font-size: 14px;
    &:hover {
        color: ${(props: StyleProps) => props.isClickable ? ThemeColors.HIGHLIGHT : ``};
        cursor: ${(props: StyleProps) => props.isClickable ? `pointer` : ``};
    }
`;

export const AttributeContainer: React.FC<any> = styled.div`
    align-items: center;
    background-color: ${(props: { isSelected: boolean }) => props.isSelected ? ThemeColors.SURFACE_DIM_2 : ThemeColors.SURFACE_BRIGHT};
    border-top: 0.5px solid ${ThemeColors.OUTLINE_VARIANT};
    display: flex;
    flex-direction: row;
    font-size: 12px;
    height: 30px;
    justify-content: space-between;
    min-width: calc(100% - 20px);
    padding: 8px 8px 8px 12px;

    &:last-of-type {
        border-bottom-left-radius: 4px;
        border-bottom-right-radius: 4px;
    }
`;

export const OperationSection: React.FC<any> = styled.div`
    border-bottom: 0.5px solid ${ThemeColors.OUTLINE_VARIANT};

    &:last-child {
        border-bottom-left-radius: 4px;
        border-bottom-right-radius: 4px;
        overflow: hidden;
    }
`;

export const AttributeName: React.FC<any> = styled.span`
    align-items: center;
    color: ${ThemeColors.ON_SURFACE};
    display: flex;
    flex: 1;
    font-family: GilmerRegular;
    font-size: 12px;
    line-height: 30px;
    padding-right: 8px;
    text-align: left;
    min-width: fit-content;
    white-space: nowrap;
    ${(props: StyleProps) => props.isClickable && `
        cursor: pointer;

        &:hover {
            text-decoration: underline;
        }
    `}
`;

// Arguments of a GraphQL field, after its name. Capped so a long signature cannot widen the node;
// the full definition is in the row tooltip.
export const GraphqlArgs: React.FC<any> = styled.span`
    font-family: monospace;
    font-size: 11px;
    opacity: 0.7;
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

// The tooltip wraps the row in an inline-block; keep the row spanning the node.
export const GRAPHQL_ROW_TOOLTIP_CONTAINER_SX = {
    display: "block",
    width: "100%",
    cursor: "inherit",
};

// Source text in a tooltip, keeping its own lines and indentation.
export const SourceDefinition: React.FC<any> = styled.div`
    font-family: var(--vscode-editor-font-family, monospace);
    font-size: 12px;
    white-space: pre;
`;

export const GraphqlDefinition: React.FC<any> = SourceDefinition;

// A field's `|error`: muted, so the SDL type stays what the row shows.
export const GraphqlErrorSuffix: React.FC<any> = styled.span`
    opacity: 0.6;
`;

// Under the SDL definition, which keeps its own lines; this note wraps.
export const GraphqlErrorNote: React.FC<any> = styled.div`
    font-size: 12px;
    margin-top: 8px;
    max-width: 320px;
    opacity: 0.8;
    white-space: normal;
`;

// The full type behind a shortened label, in its tooltip, laid out as source.
export const TypeSignature: React.FC<any> = SourceDefinition;

// The tooltip around a shortened label: no wrapper line box around it, and no pointer of its own.
export const TYPE_SIGNATURE_TOOLTIP_CONTAINER_SX = {
    display: "flex",
    cursor: "inherit",
};

// A full type can be taller than the view, or wider. Setting a maximum width makes the toolkit's tooltip bounded to the
// view's height, scrollable, and kept open while hovered so it can be scrolled. Its lines are preformatted, so a line
// longer than this scrolls sideways rather than wrapping. A `maxLines` of 0 turns off the toolkit's "Show more"
// clamp, which would hide all but the first few fields. The toolkit doesn't document 0, so InlineRecordTypes.test.tsx
// fails if these tooltips are ever clamped.
export const TYPE_SIGNATURE_TOOLTIP_PROPS = {
    containerSx: TYPE_SIGNATURE_TOOLTIP_CONTAINER_SX,
    maxWidth: "min(720px, 90vw)",
    maxLines: 0,
};

export const AttributeType: React.FC<any> = styled.span`
    background-color: ${ThemeColors.SURFACE_CONTAINER};
    border-radius: 3px;
    color: ${ThemeColors.ON_SURFACE};
    font-family: GilmerRegular;
    font-size: 12px;
    height: 24px;
    line-height: 24px;
    min-width: 60px;
    padding-inline: 6px;
    text-align: center;
    cursor: ${(props: StyleProps) => props.isClickable ? 'pointer' : 'default'};
    white-space: nowrap;
`;

export const InclusionPortsContainer: React.FC<any> = styled.div`
    display: flex;
    justify-content: center;
`;
