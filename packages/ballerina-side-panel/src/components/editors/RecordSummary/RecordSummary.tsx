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

import React, { useEffect, useRef, useState } from "react";
import styled from "@emotion/styled";
import { RecordTypeField, TypeField } from "@wso2/ballerina-core";
import { Icon } from "@wso2/ui-toolkit";
import { SkeletonBase } from "../../Skeletons/styles";
import { FIELD_BORDER, FIELD_RADIUS } from "../MultiModeExpressionEditor/ChipExpressionEditor/constants";
import { childFields, optionalFieldCount, summaryItems } from "./summaryItems";

/** A record value as its type tree; for an empty value, a new record of the field's first type. */
export type LoadRecordModel = (recordTypeField: RecordTypeField, value: string) => Promise<TypeField | undefined>;

export interface RecordSummaryProps {
    fieldKey: string;
    recordTypeField: RecordTypeField;
    value: string;
    invalid?: boolean;
    loadRecord: LoadRecordModel;
    onOpen: () => void;
    // Shown when the value can't be read as the record.
    children: React.ReactNode;
}

// Each change of the value is read once it settles, so typing in the record dialog doesn't send a request per key.
const LOAD_DELAY_MS = 250;

namespace S {
    // It reads as an input, so it lines up with the fields around it.
    export const Card = styled.button<{ invalid?: boolean }>`
        display: flex;
        align-items: flex-start;
        gap: 10px;
        width: 100%;
        box-sizing: border-box;
        min-height: calc(var(--input-height, 32) * 1px);
        padding: 9px 10px;
        border: 1px solid ${({ invalid }) => invalid ? "var(--vscode-inputValidation-errorBorder)" : FIELD_BORDER};
        border-radius: ${FIELD_RADIUS};
        background: var(--vscode-input-background);
        color: var(--vscode-input-foreground);
        font-family: inherit;
        font-size: 13px;
        line-height: 18px;
        text-align: start;
        cursor: pointer;
        &:hover { border-color: var(--vscode-focusBorder); }
        &:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
    `;
    export const Pairs = styled.span`
        display: grid;
        grid-template-columns: minmax(0, max-content) minmax(0, 1fr);
        column-gap: 12px;
        flex: 1;
        min-width: 0;
        margin-block: -2px;
        & > * { padding-block: 2px; }
    `;
    // Each record's fields sit one step in from its heading, so the card reads as the record's shape.
    export const Key = styled.span<{ depth: number; heading?: boolean }>`
        max-width: 200px;
        padding-inline-start: ${({ depth }) => depth * 12}px;
        background: repeating-linear-gradient(to right, transparent 0 4px, var(--vscode-tree-indentGuidesStroke) 4px 5px, transparent 5px 12px)
            0 0 / ${({ depth }) => depth * 12}px 100% no-repeat;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        color: ${({ heading }) => heading ? "var(--vscode-editor-foreground)" : "var(--vscode-list-deemphasizedForeground)"};
        font-weight: ${({ heading }) => heading ? 600 : "normal"};
    `;
    export const Value = styled.span<{ unset?: boolean }>`
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        font-family: ${({ unset }) => unset ? "inherit" : "var(--vscode-editor-font-family)"};
        font-size: ${({ unset }) => unset ? "13px" : "12px"};
        color: ${({ unset }) => unset ? "var(--vscode-list-deemphasizedForeground)" : "inherit"};
    `;
    export const CardIcon = styled.span`
        display: flex;
        align-items: center;
        height: 18px;
        flex: none;
        color: var(--vscode-list-deemphasizedForeground);
    `;
}

/** Reads a record value as its type tree, keeping the last one read while the next loads. */
function useRecordModel(recordTypeField: RecordTypeField, value: string, loadRecord: LoadRecordModel) {
    const [record, setRecord] = useState<TypeField>();
    const [failed, setFailed] = useState(false);
    const loads = useRef(0);
    // Both are made anew on each render of the form; a load reads the latest, and only a change of type reloads.
    const latest = useRef({ recordTypeField, loadRecord });
    latest.current = { recordTypeField, loadRecord };
    const type = recordTypeField.recordTypeMembers.map((member) => `${member.packageInfo}:${member.type}`).join("|");
    useEffect(() => {
        const id = ++loads.current;
        const timer = setTimeout(async () => {
            const next = await latest.current.loadRecord(latest.current.recordTypeField, value).catch((): undefined => undefined);
            // A later value superseded this one while it loaded.
            if (id === loads.current) {
                setRecord(next);
                setFailed(!next);
            }
        }, record ? LOAD_DELAY_MS : 0);
        return () => clearTimeout(timer);
    }, [value, type]);
    return { record, failed };
}

/** A record field's value as its fields and values; clicking it opens the record dialog. */
export function RecordSummary({ fieldKey, recordTypeField, value, invalid, loadRecord, onOpen, children }: RecordSummaryProps) {
    const { record, failed } = useRecordModel(recordTypeField, value, loadRecord);
    if (failed) {
        return <>{children}</>;
    }
    if (!record) {
        // The card's own size, so nothing below moves when the record arrives.
        return <SkeletonBase height="calc(var(--input-height, 32) * 1px)" borderRadius={FIELD_RADIUS} />;
    }
    const fields = childFields(record);
    const items = summaryItems(fields, fieldKey);
    const optional = optionalFieldCount(fields);
    return (
        <S.Card type="button" title="Edit Record" data-testid={`record-summary-${fieldKey}`} invalid={invalid} onClick={onOpen}>
            {items.length ? (
                <S.Pairs>
                    {items.map((item) => (
                        <React.Fragment key={item.key}>
                            <S.Key depth={item.depth} heading={item.heading}>{item.label}</S.Key>
                            <S.Value unset={item.heading || !item.value}>{item.value || item.unset}</S.Value>
                        </React.Fragment>
                    ))}
                </S.Pairs>
            ) : (
                <S.Value unset style={{ flex: 1 }}>Using defaults · {optional} optional {optional === 1 ? "field" : "fields"}</S.Value>
            )}
            <S.CardIcon>
                <Icon
                    name="bi-edit"
                    sx={{ display: "flex", width: "14px", height: "14px", cursor: "inherit" }}
                    iconSx={{ fontSize: "14px", lineHeight: 1, display: "block", color: "inherit" }}
                />
            </S.CardIcon>
        </S.Card>
    );
}
