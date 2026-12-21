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

// The Definition page's section and row styles, shared by its sections.

import styled from "@emotion/styled";
import { ThemeColors } from "@wso2/ui-toolkit";

export const Section = styled.div`
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
`;

export const ScrollableContent = styled.div`
    overflow-y: auto;
    min-height: 0;
`;

export const SectionTitle = styled.div`
    font-size: 14px;
    font-family: GilmerRegular;
`;

export const SectionDescription = styled.div`
    margin-top: 4px;
    font-size: 12px;
    color: ${ThemeColors.ON_SURFACE_VARIANT};
`;

export const SectionHeader = styled.div`
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
`;

export const Row = styled.div<{ clickable?: boolean }>`
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 15px;
    margin-top: 10px;
    border-radius: var(--vscode-cornerRadius-large, 8px);
    background-color: var(--vscode-editorHoverWidget-statusBarBackground);
    cursor: ${(p: { clickable?: boolean }) => (p.clickable ? "pointer" : "default")};
    &:hover {
        background-color: ${(p: { clickable?: boolean }) => (p.clickable ? "var(--vscode-editorHoverWidget-border)" : "var(--vscode-editorHoverWidget-statusBarBackground)")};
    }
`;

export const RowInfo = styled.div`
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
`;

export const IconContainer = styled.div`
    display: flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
`;

export const TypeBadge = styled.span`
    font-size: 11px;
    color: ${ThemeColors.ON_SURFACE_VARIANT};
    border: 1px solid ${ThemeColors.OUTLINE_VARIANT};
    border-radius: var(--vscode-cornerRadius-small, 4px);
    padding: 1px 6px;
`;

export const RowActions = styled.div`
    display: flex;
    align-items: center;
    gap: 10px;
`;

// Moved from AgentDefinitionDesigner so the Skills section draws its actions and empty state the same way.
export const IconButton = styled.div`
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 4px;
    border-radius: 4px;
    color: ${ThemeColors.ON_SURFACE_VARIANT};
    &:hover {
        background-color: var(--vscode-toolbar-hoverBackground);
        color: ${ThemeColors.ON_SURFACE};
    }
`;

export const PlaceholderText = styled.span`
    font-size: 13px;
    color: ${ThemeColors.ON_SURFACE_VARIANT};
    font-style: italic;
    margin-top: 2px;
`;

