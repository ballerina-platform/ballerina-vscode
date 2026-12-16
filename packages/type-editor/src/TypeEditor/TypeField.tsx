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

import React, { forwardRef, useRef, useState, useEffect, useCallback } from 'react';
import { Codicon, TextField } from '@wso2/ui-toolkit';
import { AddImportItemResponse, Imports, Type } from '@wso2/ballerina-core';
import { TypeHelperItem } from '../TypeHelper';
import { TypeFieldPicker } from './TypeFieldPicker';
import { useRpcContext } from '@wso2/ballerina-rpc-client';
import { URI, Utils } from 'vscode-uri';
import { debounce } from 'lodash';
import { useTypeHelperContext } from '../Context';
import {
    applyTypedText,
    canToggleModifier,
    getGraphQLNonNullInfo,
    parseTypeShape,
    splitTypedSuffixes,
    SyntaxToggleItem,
    SyntaxToggles,
    toggleTypeModifier,
    TYPE_MODIFIER_INFO,
    TypeModifier
} from '@wso2/ballerina-side-panel';

// Each modifier is shown as the syntax it writes after the type.
const MODIFIER_GLYPHS: Record<TypeModifier, React.ReactNode> = {
    list: '[]',
    nullable: '?',
    error: <Codicon name="error" />,
};

interface TypeFieldProps {
    type: string | Type;
    memberName: string;
    onChange: (value: string) => void;
    onUpdateImports: (imports: Imports) => void;
    placeholder?: string;
    sx?: React.CSSProperties;
    onValidationError?: (isError: boolean) => void;
    rootType: Type;
    isAnonymousRecord?: boolean;
    label?: string;
    required?: boolean;
    autoFocus?: boolean;
    fieldIndex?: number;
    /**
     * The modifiers to offer as toggles at the end of the field. The field then shows the type without them, and the
     * toggles stand in for its suffix, taking over a `[]` or `?` as the user types it.
     */
    modifiers?: readonly TypeModifier[];
    /** Further toggles to show at the end of the field, before the modifiers. */
    extraToggles?: SyntaxToggleItem[];
    /**
     * Shows the nullable modifier the GraphQL way, as a non-null `!` toggle that is on for a type that is not nullable.
     * GraphQL types are nullable unless marked non-null, so a new type starts nullable.
     */
    nonNullToggle?: boolean;
}

export const TypeField = forwardRef<HTMLInputElement, TypeFieldProps>((props, ref) => {
    const {
        onChange,
        fieldIndex,
        onUpdateImports,
        placeholder,
        sx,
        memberName,
        rootType,
        onValidationError,
        isAnonymousRecord,
        label,
        required,
        autoFocus,
        modifiers,
        extraToggles = [],
        nonNullToggle = false
    } = props;
    const { onTypeItemClick, onTypeCreate, referenceTypes } = useTypeHelperContext();

    const typeFieldRef = useRef<HTMLInputElement>(null);
    const [helperPaneOpened, setHelperPaneOpened] = useState<boolean>(false);
    const [typeError, setTypeError] = useState<string>("");
    const { rpcClient } = useRpcContext();
    // What the user is typing while the modifiers stand apart from the type; dropped once the field is left, when the
    // field goes back to showing the type it holds. It only stands for the type this field last wrote: a type changed
    // from elsewhere, e.g. by another toggle, is shown as it is.
    const [draft, setDraft] = useState<string | undefined>(undefined);
    const lastWritten = useRef<string | undefined>(undefined);

    // A GraphQL type starts nullable; the choice is kept while the field is empty, as there is no type to hold it.
    const [nullableWhileEmpty, setNullableWhileEmpty] = useState<boolean>(true);
    const parsedShape = parseTypeShape(memberName ?? '', modifiers);
    const shape = nonNullToggle && !parsedShape.base && !parsedShape.nullable
        ? { ...parsedShape, nullable: nullableWhileEmpty }
        : parsedShape;
    // A stream's modifiers belong to its value type, inside its brackets, so a stream is shown as it is written, and so
    // is a type made of modifiers alone, e.g. `error?`, which would otherwise show as an empty box. A type the LS sent
    // as a structure is shown the same way as one typed in, from its source.
    const isModifiersOnly = !parsedShape.base && (parsedShape.nullable || parsedShape.error);
    const showsModifiersApart = !!modifiers?.length && !isAnonymousRecord && !shape.stream && !isModifiersOnly;
    const isDraftCurrent = draft !== undefined && lastWritten.current === memberName;
    const shownValue = showsModifiersApart ? (isDraftCurrent ? draft : shape.base) : memberName;

    const applyType = (newType: string) => {
        lastWritten.current = newType;
        onChange(newType);
        validateType(newType);
    };

    const handleTypeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setHelperPaneOpened(true);
        if (!showsModifiersApart) {
            applyType(e.target.value);
            return;
        }
        setDraft(splitTypedSuffixes(e.target.value).base);
        // Clearing the type keeps its nullability for whatever is typed next.
        setNullableWhileEmpty(shape.nullable);
        applyType(applyTypedText(shape, e.target.value, modifiers));
    };

    const handleTypeHelperChange = (newType: string, newCursorPosition: number) => {
        setDraft(undefined);
        // The helper edits the text the field shows, which is the type without its modifiers when they stand apart.
        applyType(showsModifiersApart ? applyTypedText(shape, newType, modifiers) : newType);

        // Focus the type field
        typeFieldRef.current?.focus();
        // Set cursor position
        typeFieldRef.current?.shadowRoot
            ?.querySelector('input')
            ?.setSelectionRange(newCursorPosition, newCursorPosition);
    };

    const handleTypeFieldFocus = () => {
        setHelperPaneOpened(true);
        validateType(memberName);
    };

    const handleTypeFieldBlur = () => {
        setHelperPaneOpened(false);
        setDraft(undefined);
        validateType(memberName);
    };

    const validateType = useCallback(debounce(async (value: string) => {
        if (isAnonymousRecord) {
            return;
        }

        // Skip validation for imported module types (module:Type format) till imported validation are sorted
        if (value.includes(':')) {
            const [moduleName, typeName] = value.split(':');
            if (moduleName && typeName) {
                // Valid module:Type format, skip validation
                setTypeError("");
                onValidationError?.(false);
                return;
            }
        }
        const projectPath = await rpcClient.getVisualizerLocation().then((res) => res.projectPath);

        const endPosition = await rpcClient.getBIDiagramRpcClient().getEndOfFile({
            filePath: Utils.joinPath(URI.file(projectPath), 'types.bal').fsPath
        });

        const response = await rpcClient.getBIDiagramRpcClient().getExpressionDiagnostics({
            filePath: Utils.joinPath(URI.file(projectPath), rootType?.codedata?.lineRange?.fileName || "types.bal").fsPath,
            context: {
                expression: value,
                startLine: {
                    line: rootType?.codedata?.lineRange?.startLine?.line ?? endPosition.line,
                    offset: rootType?.codedata?.lineRange?.startLine?.offset ?? endPosition.offset
                },
                offset: 0,
                lineOffset: 0,
                codedata: {
                    node: "VARIABLE",
                    lineRange: {
                        startLine: {
                            line: rootType?.codedata?.lineRange?.startLine?.line ?? endPosition.line,
                            offset: rootType?.codedata?.lineRange?.startLine?.offset ?? endPosition.offset
                        },
                        endLine: {
                            line: rootType?.codedata?.lineRange?.endLine?.line ?? endPosition.line,
                            offset: rootType?.codedata?.lineRange?.endLine?.offset ?? endPosition.offset
                        },
                        fileName: rootType?.codedata?.lineRange?.fileName
                    },
                },
                property: {
                    metadata: {
                        label: "",
                        description: "",
                    },
                    types: [{ fieldType: "TYPE", selected: false }],
                    value: "",
                    optional: false,
                    editable: true
                }
            }
        });
        if (response.diagnostics.length > 0) {
            setTypeError(response.diagnostics[0].message);
            onValidationError?.(true);
        } else {
            setTypeError("");
            onValidationError?.(false);
        }
    }, 250), [rpcClient, rootType]);

    const handleTypeItemClick = async (item: TypeHelperItem): Promise<string> => {
        const response = await onTypeItemClick(item) as AddImportItemResponse;
        if (response) {
            if (response.prefix && response.moduleId) {
                const importStatement = {
                    [response.prefix]: response.moduleId
                };
                onUpdateImports(importStatement);
            }
            return response.template;
        }
        return "";
    };

    const handleTypeCreate = (typeName?: string) => {
        setHelperPaneOpened(false);
        onTypeCreate?.(fieldIndex, typeName);
    };

    /* Validate on initial mount to catch empty fields and existing errors */
    useEffect(() => {
        validateType(memberName);
    }, []);

    // A type saved after this field named it, e.g. from the popup the field opened, is known once the type list reloads.
    useEffect(() => {
        if (typeError) {
            validateType(memberName);
        }
    }, [referenceTypes]);

    const toggleModifier = (modifier: TypeModifier) => {
        if (nonNullToggle && modifier === 'nullable' && !shape.base) {
            setNullableWhileEmpty(!shape.nullable);
            return;
        }
        applyType(toggleTypeModifier(memberName ?? '', modifier, !shape[modifier], modifiers));
    };

    const toggles: SyntaxToggleItem[] = [
        ...extraToggles,
        ...(showsModifiersApart ? modifiers : []).map((modifier) => nonNullToggle && modifier === 'nullable' ? {
            id: 'non-null',
            glyph: '!',
            ...getGraphQLNonNullInfo(!shape.nullable),
            pressed: !shape.nullable,
            onToggle: () => toggleModifier(modifier)
        } : {
            id: modifier,
            glyph: MODIFIER_GLYPHS[modifier],
            ...TYPE_MODIFIER_INFO[modifier],
            pressed: shape[modifier],
            disabled: !canToggleModifier(shape, modifier),
            onToggle: () => toggleModifier(modifier)
        })
    ];

    return (
        <>
            <TextField
                ref={typeFieldRef}
                data-testid="type-field"
                placeholder={placeholder}
                sx={sx}
                value={shownValue}
                errorMsg={typeError}
                onChange={handleTypeChange}
                onFocus={handleTypeFieldFocus}
                onBlur={handleTypeFieldBlur}
                label={label}
                required={required}
                autoFocus={autoFocus}
                inputProps={toggles.length ? { endAdornment: <SyntaxToggles items={toggles} /> } : undefined}
            />
            {helperPaneOpened && (
                <TypeFieldPicker
                    anchor={typeFieldRef}
                    text={shownValue}
                    resolveItem={handleTypeItemClick}
                    onApply={handleTypeHelperChange}
                    onCreate={onTypeCreate ? handleTypeCreate : undefined}
                    onClose={() => setHelperPaneOpened(false)}
                />
            )}
        </>
    );
});
