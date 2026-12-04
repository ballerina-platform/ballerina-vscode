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

import React from "react";
import { FormField } from "../Form/types";
import { Button, Icon, RequiredFormInput, ThemeColors, Tooltip } from "@wso2/ui-toolkit";
import { capitalize } from "./utils";
import styled from "@emotion/styled";
import { FieldTypeChip } from "./FieldTypeChip";
import { highlightRuns, useExpressionHighlights } from "./MultiModeExpressionEditor/ChipExpressionEditor/expressionHighlights";
import { FIELD_INPUT_GAP, FIELD_RADIUS } from "./MultiModeExpressionEditor/ChipExpressionEditor/constants";
import { BASE_CHIP_STYLES, BASE_ICON_STYLES, CHIP_TEXT_STYLES, DEFAULT_CHIP_COLOR } from "./MultiModeExpressionEditor/ChipExpressionEditor/chipStyles";

interface ReadonlyFieldProps {
    field: FormField;
}

const Container = styled.div`
    width: 100%;
`;

const Label = styled.div`
    color: var(--vscode-editor-foreground);
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size);
    display: flex;
    flex-direction: row;
    margin-bottom: 4px;
`;

const Description = styled.div`
    font-family: var(--font-family);
    color: var(--vscode-list-deemphasizedForeground);
    margin-top: 4px;
    color: var(--vscode-list-deemphasizedForeground);
    margin-bottom: 4px;
    text-align: left;
`;

const InputContainer = styled.div`
    display: flex;
    align-items: stretch;
    color: var(--input-foreground);
    background: var(--input-background);
    border-radius: ${FIELD_RADIUS};
    font-family: var(--vscode-font-family);
    border: calc(var(--border-width)* 1px) solid var(--dropdown-border);
    height: calc(var(--input-height)* 1px);
    min-width: var(--input-min-width);
    margin-top: ${FIELD_INPUT_GAP};
    overflow: hidden;
    cursor: not-allowed;
`;

const ExpressionRibbon = styled.div`
    background-color: ${ThemeColors.PRIMARY};
    opacity: 0.6;
    width: 24px;
    min-width: 24px;
    display: flex;
    justify-content: center;
    align-items: center;
    border-top-left-radius: 2px;
    border-bottom-left-radius: 2px;
`;

// The same chip the expression editor draws for a value, without the pointer.
const ReadonlyChip = styled.span({
    ...BASE_CHIP_STYLES,
    cursor: "default",
    background: DEFAULT_CHIP_COLOR.background,
    border: `1px solid ${DEFAULT_CHIP_COLOR.border}`,
    fontFamily: "var(--vscode-editor-font-family, monospace)",
});

const ChipText = styled.span(CHIP_TEXT_STYLES);

const ChipIcon = styled.i({ ...BASE_ICON_STYLES, color: DEFAULT_CHIP_COLOR.icon });

const Value = styled.span`
    flex: 1;
    display: flex;
    align-items: center;
    align-self: center;
    flex-wrap: wrap;
    padding: 4px calc(var(--design-unit) * 2px + 1px);
    overflow: hidden;
`;

// A type reads as source, as it does in the editable Type field.
const TypeValue = styled.span`
    flex: 1;
    align-self: center;
    padding: 4px calc(var(--design-unit) * 2px + 1px);
    font-family: var(--vscode-editor-font-family, monospace);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
`;

const Placeholder = styled.span`
    color: var(--vscode-input-placeholderForeground);
`;

const LockContainer = styled.div`
    display: flex;
    align-items: center;
    align-self: center;
    margin-right: 4px;
`;

const StyledButton = styled(Button)`
    padding: 0;
    cursor: not-allowed;

    :host([disabled]) {
        opacity: 1 !important;
    }

    &.ms-Button--disabled {
        opacity: 1 !important;
    }

    & .codicon {
        opacity: 1 !important;
        color: var(--vscode-editor-foreground) !important;
    }
`;

/**
 * Returns the display value and whether it is an expression based on the
 * field's selected type.
 */
function getDisplayInfo(field: FormField): { displayValue: string; isExpression: boolean; isType: boolean } {
    const value = typeof field.value === "string" ? field.value : String(field.value ?? "");
    const selectedType = field.types?.find(t => t.selected);
    const fieldType = selectedType?.fieldType ?? field.type;
    const isExpression = fieldType === "EXPRESSION";
    const isType = fieldType === "TYPE";

    // Strip surrounding quotes only from simple string literals (no internal unescaped quotes)
    let displayValue = value;
    if (!isExpression && displayValue.startsWith('"') && displayValue.endsWith('"') && displayValue.length >= 2) {
        const inner = displayValue.slice(1, -1);
        // Only strip if there are no unescaped quotes inside
        if (!inner.match(/(?<!\\)"/)) {
            displayValue = inner;
        }
    }

    return { displayValue, isExpression, isType };
}

/**
 * Renders an expression value, wrapping only ${...} interpolations in chips
 * and leaving surrounding text as plain text.
 */
function renderExpressionValue(value: string): React.ReactNode {
    const regex = /\$\{([^}]+)\}/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(value)) !== null) {
        if (match.index > lastIndex) {
            parts.push(value.slice(lastIndex, match.index));
        }
        parts.push(
            <ReadonlyChip key={match.index}>
                <ChipIcon className="fw-bi-variable" />
                <ChipText>{match[1]}</ChipText>
            </ReadonlyChip>
        );
        lastIndex = regex.lastIndex;
    }

    if (lastIndex < value.length) {
        parts.push(value.slice(lastIndex));
    }

    // No interpolations found — render entire value as a single chip
    if (parts.length === 0 || (parts.length === 1 && typeof parts[0] === "string")) {
        return (
            <ReadonlyChip>
                <ChipIcon className="fw-bi-variable" />
                <ChipText>{value}</ChipText>
            </ReadonlyChip>
        );
    }

    return <>{parts}</>;
}

export function ReadonlyField(props: ReadonlyFieldProps) {
    const { field } = props;
    const { displayValue, isExpression, isType } = getDisplayInfo(field);
    const typeHighlights = useExpressionHighlights(isType ? displayValue : "", isType ? "type" : undefined);

    return (
        <Container data-testid={`readonly-field-${field.key}`}>
            <Label>
                <div style={{ color: "var(--vscode-editor-foreground)" }}>
                    <label>{capitalize(field.label)}</label>
                </div>
                {!field.optional && <RequiredFormInput />}
                <FieldTypeChip types={field.types} />
            </Label>
            {field.documentation && <Description>{field.documentation}</Description>}
            <InputContainer>
                {isExpression && (
                    <ExpressionRibbon>
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            style={{ color: ThemeColors.ON_PRIMARY }}>
                            <path
                                fill="currentColor"
                                d="M12.42 5.29c-1.1-.1-2.07.71-2.17 1.82L10 10h2.82v2h-3l-.44 5.07A4.001 4.001 0 0 1 2 18.83l1.5-1.5c.33 1.05 1.46 1.64 2.5 1.3c.78-.24 1.33-.93 1.4-1.74L7.82 12h-3v-2H8l.27-3.07a4.01 4.01 0 0 1 4.33-3.65c1.26.11 2.4.81 3.06 1.89l-1.5 1.5c-.25-.77-.93-1.31-1.74-1.38M22 13.65l-1.41-1.41l-2.83 2.83l-2.83-2.83l-1.43 1.41l2.85 2.85l-2.85 2.81l1.43 1.41l2.83-2.83l2.83 2.83L22 19.31l-2.83-2.81z" />
                        </svg>
                    </ExpressionRibbon>
                )}
                {isType && displayValue ? (
                    <TypeValue title={displayValue}>
                        {highlightRuns(displayValue, typeHighlights).map((run, index) => (
                            <span key={index} style={run.highlight && { color: run.highlight.color }}>{run.text}</span>
                        ))}
                    </TypeValue>
                ) : (
                    <Value>
                        {!displayValue && field.placeholder
                            ? <Placeholder>{field.placeholder}</Placeholder>
                            : isExpression ? renderExpressionValue(displayValue) : displayValue}
                    </Value>
                )}
                <LockContainer>
                    <Tooltip content="Read only field">
                        <StyledButton appearance="icon" disabled>
                            <Icon name="bi-lock" sx={{ fontSize: 16, width: 16, height: 16}} />
                        </StyledButton>
                    </Tooltip>
                </LockContainer>
            </InputContainer>
        </Container>
    );
}
