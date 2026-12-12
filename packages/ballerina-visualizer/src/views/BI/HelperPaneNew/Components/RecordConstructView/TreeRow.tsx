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

import React, { createContext, useContext, useState } from "react";
import styled from "@emotion/styled";
import { TypeField } from "@wso2/ballerina-core";
import { Icon, Tooltip } from "@wso2/ui-toolkit";
import { formatMethodName } from "@wso2/ballerina-side-panel";

/** The tree's filter text, lower-cased; empty shows every field. */
export const TreeQuery = createContext("");

/** Records the user folded; the tree remounts on every change, and these stay folded across it. */
export const TreeFolded = createContext<WeakSet<TypeField> | undefined>(undefined);

/** A field's name as the form labels it (`serverAddress` is `Server Address`). */
export const treeLabel = (param: TypeField) => formatMethodName(param.name ?? "");

const childFields = (param: TypeField): TypeField[] => [
    ...(param.fields ?? []),
    ...(param.members ?? []).flatMap((member) => member.fields ?? []),
    ...(param.inclusionType?.fields ?? []),
];

/** A field stays in a filtered tree when it, or anything inside it, matches. */
export function matchesQuery(param: TypeField, query: string): boolean {
    return !query
        || treeLabel(param).toLowerCase().includes(query)
        || (param.name ?? "").toLowerCase().includes(query)
        || childFields(param).some((child) => matchesQuery(child, query));
}

/** Whether a record's children show: open unless folded, and always while a filter is on. */
export function useTreeOpen(param: TypeField): [boolean, (open: boolean) => void] {
    const folded = useContext(TreeFolded);
    const query = useContext(TreeQuery);
    const [open, setOpen] = useState(() => !folded?.has(param));
    const update = (next: boolean) => {
        if (next) {
            folded?.delete(param);
        } else {
            folded?.add(param);
        }
        setOpen(next);
    };
    return [open || !!query, update];
}

function Glyph({ name, size = 12 }: { name: string; size?: number }) {
    return (
        <Icon
            name={name}
            sx={{ display: "flex", alignItems: "center", justifyContent: "center", width: `${size}px`, height: `${size}px`, flex: "none", cursor: "inherit" }}
            iconSx={{ fontSize: `${size}px`, lineHeight: 1, display: "block", color: "inherit" }}
        />
    );
}

const Node = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    padding: 0 4px 0 6px;
    border-radius: 4px;
    &:hover { background: var(--vscode-list-hoverBackground); }
    &:hover [data-info], &:focus-within [data-info] { opacity: 1; }
    @media (prefers-reduced-motion: no-preference) {
        transition: background-color 100ms ease;
    }
`;

const Box = styled.button<{ checked?: boolean }>`
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 16px;
    height: 16px;
    padding: 0;
    border: 1px solid ${({ checked }: { checked?: boolean }) => checked ? "var(--vscode-button-background)" : "var(--vscode-checkbox-border, var(--vscode-dropdown-border))"};
    border-radius: 3px;
    background: ${({ checked }: { checked?: boolean }) => checked ? "var(--vscode-button-background)" : "var(--vscode-checkbox-background, transparent)"};
    color: var(--vscode-button-foreground);
    cursor: pointer;
    &:disabled { opacity: 0.5; cursor: default; }
    &:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
`;

const NodeText = styled.button`
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1 1 auto;
    min-width: 0;
    padding: 4px 0;
    border: 0;
    background: transparent;
    color: var(--vscode-editor-foreground);
    font-family: inherit;
    font-size: 13px;
    line-height: 20px;
    text-align: start;
    cursor: pointer;
    &:focus-visible { outline: 1px solid var(--vscode-focusBorder); border-radius: 2px; }
`;

const NodeLabel = styled.span`
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
`;

const Info = styled.span`
    display: flex;
    align-items: center;
    flex: none;
    width: 16px;
    height: 16px;
    margin-inline-start: -4px;
    /* The font draws the glyph 1px above the centre of its box; this lines it up with the name. */
    transform: translateY(1px);
    color: var(--vscode-list-deemphasizedForeground);
    opacity: 0;
    @media (prefers-reduced-motion: no-preference) {
        transition: opacity 100ms ease;
    }
    &:hover { color: var(--vscode-editor-foreground); }
`;

/** The type column: plain text, or a union's member picker; it narrows before the name. */
export const NodeType = styled.span`
    display: flex;
    align-items: center;
    flex: 0 1000 auto;
    min-width: 40px;
    margin-inline-start: auto;
    font-family: var(--vscode-editor-font-family);
    font-size: 11px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--vscode-list-deemphasizedForeground);
`;

const Twisty = styled.button<{ open?: boolean }>`
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--vscode-list-deemphasizedForeground);
    cursor: pointer;
    & > * { transform: rotate(${({ open }: { open?: boolean }) => open ? 0 : -90}deg); }
    @media (prefers-reduced-motion: no-preference) {
        & > * { transition: transform 150ms cubic-bezier(0.23, 1, 0.32, 1); }
    }
    &:hover { color: var(--vscode-editor-foreground); background: var(--vscode-toolbar-hoverBackground); }
`;

/** A field's children hang off an indent guide drawn through its checkbox. */
export const TreeChildren = styled.div`
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin-inline-start: 13px;
    padding-inline-start: 8px;
    border-inline-start: 1px solid var(--vscode-tree-indentGuidesStroke, var(--vscode-dropdown-border));
`;

const SelectBox = styled.span`
    position: relative;
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    min-width: 0;
    height: 20px;
    border: 1px solid var(--vscode-dropdown-border, var(--vscode-widget-border));
    border-radius: 4px;
    background: var(--vscode-dropdown-background);
    color: var(--vscode-dropdown-foreground);
    &:hover { border-color: var(--vscode-focusBorder); }
    &:focus-within { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
    & > span { position: absolute; inset-inline-end: 3px; pointer-events: none; color: var(--vscode-list-deemphasizedForeground); }
`;

const Select = styled.select`
    appearance: none;
    field-sizing: content;
    max-width: 100%;
    min-width: 0;
    height: 100%;
    padding-block: 0;
    padding-inline: 6px 18px;
    border: 0;
    outline: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-overflow: ellipsis;
    cursor: pointer;
    & option { background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); }
`;

/** A compact select for a union's member, sized to the type column. */
export function MemberSelect(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
    return (
        <SelectBox>
            <Select {...props} />
            <span aria-hidden="true"><Glyph name="unfold-more" /></span>
        </SelectBox>
    );
}

interface TreeRowProps {
    param: TypeField;
    checked: boolean;
    /** Always included: the box stays ticked and disabled, and the label carries `*`. */
    required?: boolean;
    onToggle: () => void;
    type?: React.ReactNode;
    /** Set for a field with children; omitted for a leaf. */
    open?: boolean;
    onOpen?: (open: boolean) => void;
    checkTestId?: string;
}

/** One field in the tree: its box, name, description on hover, type and fold control. */
export function TreeRow({ param, checked, required, onToggle, type, open, onOpen, checkTestId }: TreeRowProps) {
    const label = treeLabel(param);
    const expandable = open !== undefined;
    // The name does what the box does; a required field's box can't change, so its name folds the field instead.
    const onLabel = !required ? onToggle : expandable ? () => onOpen?.(!open) : undefined;
    return (
        <Node>
            <Box
                type="button"
                role="checkbox"
                aria-checked={checked}
                aria-label={required ? `${label} is required` : `Include ${label}`}
                checked={checked}
                disabled={required}
                onClick={onToggle}
                data-testid={checkTestId}
            >
                {checked && <Glyph name="bi-check" size={10} />}
            </Box>
            <NodeText type="button" title={param.name} aria-expanded={expandable ? open : undefined} onClick={onLabel}>
                <NodeLabel>{label}{required ? "*" : ""}</NodeLabel>
                {param.documentation && (
                    // Only pointing at the icon opens the description; hovering a row to click it shows nothing.
                    <Tooltip content={param.documentation} position="right" sx={{ maxWidth: "300px", whiteSpace: "normal" }}>
                        <Info data-info aria-hidden="true">
                            <Glyph name="bi-info" size={13} />
                        </Info>
                    </Tooltip>
                )}
            </NodeText>
            {type && <NodeType>{type}</NodeType>}
            {expandable && (
                <Twisty type="button" tabIndex={-1} open={open} aria-label={`${open ? "Collapse" : "Expand"} ${label}`} onClick={() => onOpen?.(!open)}>
                    <Glyph name="bi-arrow-down" />
                </Twisty>
            )}
        </Node>
    );
}

const Remove = styled.button`
    display: flex;
    align-items: center;
    justify-content: center;
    flex: none;
    width: 20px;
    height: 20px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--vscode-list-deemphasizedForeground);
    cursor: pointer;
    &:hover { background: var(--vscode-toolbar-hoverBackground); color: var(--vscode-editor-foreground); }
    &:focus-visible { outline: 1px solid var(--vscode-focusBorder); }
`;

interface TreeItemProps {
    label: string;
    type: string;
    onRemove: () => void;
    open?: boolean;
    onOpen?: (open: boolean) => void;
}

/** A list item: named by its position, removed rather than unticked. */
export function TreeItem({ label, type, onRemove, open, onOpen }: TreeItemProps) {
    const expandable = open !== undefined;
    return (
        <Node>
            <NodeText type="button" aria-expanded={expandable ? open : undefined} onClick={() => onOpen?.(!open)}>
                <NodeLabel>{label}</NodeLabel>
            </NodeText>
            <NodeType>{type}</NodeType>
            <Remove type="button" aria-label={`Remove ${label}`} title="Remove" onClick={onRemove}>
                <Glyph name="bi-delete" size={14} />
            </Remove>
            {expandable && (
                <Twisty type="button" tabIndex={-1} open={open} aria-label={`${open ? "Collapse" : "Expand"} ${label}`} onClick={() => onOpen?.(!open)}>
                    <Glyph name="bi-arrow-down" />
                </Twisty>
            )}
        </Node>
    );
}

const AddRow = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
    padding-inline-start: 2px;
`;

const AddButton = styled.button`
    display: flex;
    align-items: center;
    gap: 6px;
    flex: none;
    height: 24px;
    padding: 0 6px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--vscode-textLink-foreground);
    font-family: inherit;
    font-size: 13px;
    cursor: pointer;
    &:hover { background: var(--vscode-toolbar-hoverBackground); }
    &:focus-visible { outline: 1px solid var(--vscode-focusBorder); }
`;

/** Adds an item to a list; a list of several types takes the type from the select beside it. */
export function TreeAdd({ label, onAdd, children }: { label: string; onAdd: () => void; children?: React.ReactNode }) {
    return (
        <AddRow>
            <AddButton type="button" onClick={onAdd}>
                <Glyph name="bi-plus" />
                {label}
            </AddButton>
            {children && <NodeType>{children}</NodeType>}
        </AddRow>
    );
}
