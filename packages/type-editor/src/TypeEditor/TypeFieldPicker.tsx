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

import React, { CSSProperties, RefObject, useEffect, useMemo, useReducer } from "react";
import { createPortal } from "react-dom";
import { useTypeHelperContext } from "../Context";
import { TypeHelperItem } from "../TypeHelper";
import { TypePicker } from "../TypePicker/TypePicker";
import {
    buildSections, canCreateType, LIBRARY_QUERY_MIN, newLibraryOptions, replaceTypeAt, splitTypeQuery, toTypeOptions,
    typeQueryAt, TypeOption
} from "../TypePicker/typeSearch";

const MIN_WIDTH = 280;
const PANEL_MAX_HEIGHT = 340;
const GAP = 4;

interface TypeFieldPickerProps {
    // The field's host element; its input sits in the shadow root.
    anchor: RefObject<HTMLElement>;
    text?: string;
    resolveItem: (item: TypeHelperItem) => Promise<string>;
    onApply: (text: string, cursor: number) => void;
    onCreate?: (name: string) => void;
    onClose: () => void;
}

// Under the field, or above it when the space below cannot hold the panel.
function panelStyle(anchor: HTMLElement): CSSProperties {
    const rect = anchor.getBoundingClientRect();
    const width = Math.max(rect.width, MIN_WIDTH);
    const below = window.innerHeight - rect.bottom;
    const vertical = below >= PANEL_MAX_HEIGHT || below >= rect.top
        ? { top: rect.bottom + GAP }
        : { bottom: window.innerHeight - rect.top + GAP };
    return { position: "fixed", zIndex: 40001, width, left: Math.min(rect.left, window.innerWidth - width - GAP), ...vertical };
}

export function TypeFieldPicker({ anchor, text = "", resolveItem, onApply, onCreate, onClose }: TypeFieldPickerProps) {
    const input = anchor.current?.shadowRoot?.querySelector("input");
    const {
        loading, loadingTypeBrowser, referenceTypes, workspaceTypes, importedTypes, typeBrowserTypes,
        onSearchTypeHelper, onSearchTypeBrowser, onCloseCompletions
    } = useTypeHelperContext();
    // Arrow keys and clicks move the caret without changing the text, so the query is read again after each.
    const [, followCaret] = useReducer((count: number) => count + 1, 0);
    useEffect(() => {
        input?.addEventListener("keyup", followCaret);
        input?.addEventListener("click", followCaret);
        return () => {
            input?.removeEventListener("keyup", followCaret);
            input?.removeEventListener("click", followCaret);
        };
    }, [input]);

    const cursor = Math.min(input?.selectionStart ?? text.length, text.length);
    const query = typeQueryAt(text, cursor);
    const typedName = splitTypeQuery(query).name;
    const searchesLibraries = typedName.length >= LIBRARY_QUERY_MIN;

    useEffect(() => onSearchTypeHelper("", true), []);
    useEffect(() => {
        if (searchesLibraries) {
            onSearchTypeBrowser(typedName);
        }
    }, [typedName]);

    const local = useMemo(() => [
        ...toTypeOptions(referenceTypes, "builtin"),
        ...toTypeOptions(workspaceTypes, "project"),
        ...toTypeOptions(importedTypes, "imported"),
    ], [referenceTypes, workspaceTypes, importedTypes]);
    const libraries = searchesLibraries ? newLibraryOptions(toTypeOptions(typeBrowserTypes, "library"), local) : [];

    const pick = async (option: TypeOption) => {
        try {
            const insert = option.source === "library" ? await resolveItem(option.item) : option.item.insertText;
            if (insert) {
                const next = replaceTypeAt(text, cursor, insert);
                onApply(next.text, next.cursor);
            }
        } catch (error) {
            console.error(error);
        }
        onCloseCompletions?.();
        onClose();
    };

    if (!anchor.current) {
        return null;
    }
    const style = panelStyle(anchor.current);
    return createPortal(
        // Keeps the focus in the field, which drives the panel's keys.
        <div style={style} onMouseDown={(event) => event.preventDefault()}>
            <TypePicker
                query={query}
                sections={buildSections(local, query, libraries, searchesLibraries && !!loadingTypeBrowser)}
                loading={!!loading && local.length === 0}
                createName={canCreateType(query, local) ? query : undefined}
                input={input}
                width={style.width as number}
                onPick={pick}
                onCreate={onCreate}
                onClose={onClose}
            />
        </div>,
        document.body
    );
}
