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

import styled from "@emotion/styled";
import { keyframes } from "@emotion/react";
import { ThemeColors } from "@wso2/ui-toolkit";
import { FIELD_INPUT_GAP, FORM_FIELD_GAP, FORM_INPUT_STYLES } from "@wso2/ballerina-side-panel";

const SECTION_HEADER_HEIGHT = "32px";

// Sized and spaced as the side panel's form fields.
export const FieldList = styled.div`
    ${FORM_INPUT_STYLES}
    display: flex;
    flex-direction: column;
    gap: ${FORM_FIELD_GAP};
    min-width: 0;
`;

const fieldIn = keyframes`
    from { opacity: 0; transform: translateY(-4px); }
`;

const fadeIn = keyframes`
    from { opacity: 0; }
`;

// A field scrolled to under a section stops below that section's heading, which stays over the fields under it.
const slotStyle = ({ nested }: { nested?: boolean }) => ({ minWidth: 0, scrollMarginTop: nested ? SECTION_HEADER_HEIGHT : 0 });

/** One shown field, which the tree can scroll the form to. */
export const FieldSlot = styled.div<{ nested?: boolean }>(slotStyle);

/** A field shown for the first time eases into its row, with the Copilot card's curve; under reduced motion it only fades. */
export const EnteringField = styled.div<{ nested?: boolean }>`
    ${slotStyle}
    animation: ${fieldIn} 160ms cubic-bezier(0.23, 1, 0.32, 1);
    @media (prefers-reduced-motion: reduce) {
        animation-name: ${fadeIn};
    }
`;

/** One field: label, description and mode switch, input, and anything under it. One per row. */
export const FieldBlock = styled.div`
    display: flex;
    flex-direction: column;
    gap: ${FIELD_INPUT_GAP};
    min-width: 0;
    &:not(:focus-within) .field-type-chip {
        opacity: 0;
    }
`;

/** A field's label over its description, as the side panel stacks them. */
export const FieldHeading = styled.div({
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    minWidth: 0,
});

export const FieldLabel = styled.div({
    display: "flex",
    alignItems: "center",
    color: "var(--vscode-editor-foreground)",
    overflowWrap: "anywhere",
    minWidth: 0,
});

export const RequiredMark = styled.span({
    color: "var(--vscode-foreground)",
});

// Bottom-aligned so the mode switch sits on the field it controls.
export const FieldRow = styled.div({
    display: "flex",
    alignItems: "flex-end",
    gap: "12px",
    minWidth: 0,
});

export const FieldDescription = styled.span({
    flex: 1,
    alignSelf: "flex-start",
    minWidth: 0,
    color: "var(--vscode-list-deemphasizedForeground)",
    fontSize: "13px",
    lineHeight: 1.5,
    overflowWrap: "anywhere",
});

/** Stays at the top of the form while its section's fields scroll under it, on the modal's own surface. */
export const SectionHeader = styled.div({
    position: "sticky",
    // Up to the scroll edge, over the form pane's top padding (FormContainer), so no field shows above it.
    top: "-4px",
    zIndex: 1,
    display: "flex",
    alignItems: "center",
    gap: "6px",
    minWidth: 0,
    minHeight: SECTION_HEADER_HEIGHT,
    background: ThemeColors.SURFACE_DIM,
});

export const SectionTitle = styled.span({
    fontWeight: 600,
    cursor: "pointer",
    userSelect: "none",
    color: "var(--vscode-foreground)",
});

/** A record: its path over its fields, pulled close so the heading reads as part of its group. */
export const RecordBlock = styled.div({
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    minWidth: 0,
    padding: "4px 12px",
    border: `1px solid ${ThemeColors.OUTLINE_VARIANT}`,
    borderRadius: "4px",
    // Collapsed, the heading is the only child and sits centred.
    "& > :last-child:not(:first-child)": { paddingBottom: "8px" },
});

export const SectionPath = styled.span({
    display: "flex",
    flex: 1,
    alignSelf: "stretch",
    cursor: "pointer",
    userSelect: "none",
    alignItems: "center",
    minWidth: 0,
    fontSize: "12px",
    lineHeight: "16px",
    whiteSpace: "nowrap",
    overflow: "hidden",
});

export const PathCrumb = styled.span<{ last?: boolean }>(({ last }: { last?: boolean }) => ({
    fontWeight: last ? 600 : 400,
    color: last ? "var(--vscode-editor-foreground)" : "var(--vscode-list-deemphasizedForeground)",
}));

export const PathSep = styled.span({
    margin: "0 4px",
    color: "var(--vscode-list-deemphasizedForeground)",
});

/** A list's items, indented beside a guide line under its chevron; its skeleton draws the same (RecordFormSkeleton). */
export const sectionGuideStyle = {
    display: "flex",
    flexDirection: "column",
    gap: FORM_FIELD_GAP,
    marginLeft: "7px",
    padding: "4px 0 4px 8px",
    borderLeft: `1px solid ${ThemeColors.OUTLINE_VARIANT}`,
} as const;

export const SectionBody = styled.div({
    ...sectionGuideStyle,
    minWidth: 0,
});

export const ToggleButton = styled.button({
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "16px",
    padding: 0,
    border: 0,
    background: "transparent",
    color: ThemeColors.ON_SURFACE_VARIANT,
    cursor: "pointer",
});

export const ItemCard = styled.div({
    border: `1px solid ${ThemeColors.OUTLINE_VARIANT}`,
    borderRadius: "4px",
    minWidth: 0,
});

export const CardHeader = styled.div({
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "4px 8px 4px 10px",
    background: ThemeColors.SURFACE_CONTAINER,
    fontSize: "12px",
});

export const CardBody = styled.div({
    display: "flex",
    flexDirection: "column",
    gap: "14px",
    padding: "10px 12px",
});

export const ItemRow = styled.div({
    display: "flex",
    alignItems: "center",
    gap: "6px",
    minWidth: 0,
});

export const RemoveButton = styled.button({
    display: "inline-flex",
    alignItems: "center",
    padding: "2px",
    border: 0,
    background: "transparent",
    color: ThemeColors.ON_SURFACE_VARIANT,
    cursor: "pointer",
});

export const LinkButton = styled.button({
    alignSelf: "flex-start",
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    padding: 0,
    border: 0,
    background: "transparent",
    color: "var(--vscode-textLink-foreground)",
    cursor: "pointer",
    font: "inherit",
});

export const EmptyState = styled.div({
    padding: "24px 12px",
    textAlign: "center",
    color: ThemeColors.ON_SURFACE_VARIANT,
    border: `1px dashed ${ThemeColors.OUTLINE_VARIANT}`,
    borderRadius: "4px",
});
