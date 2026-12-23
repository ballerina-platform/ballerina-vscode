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

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Imports, Type, TypeFunctionModel } from '@wso2/ballerina-core';
import { Codicon, Button, TextField, LinkButton, CheckBox } from '@wso2/ui-toolkit';
import styled from '@emotion/styled';
import {
    readGraphQLReturnType,
    revealSyntaxTogglesOnHover,
    TYPE_MODIFIER_INFO,
    TYPE_MODIFIERS,
    TypeModifier,
    VALUE_TYPE_MODIFIERS,
    writeGraphQLReturnType
} from '@wso2/ballerina-side-panel';
import { TypeField } from './TypeField';
import { IdentifierField } from './IdentifierField';
import {
    duplicateErrorDisplay,
    duplicateFunctionMessage,
    duplicateNameErrorProps,
    duplicateNameMessage,
    findDuplicateGroups,
    findDuplicateIndexes,
    functionKey,
    identifierKey,
    indexAfterDelete,
    nextActiveIndex,
    isGraphQLScalarType,
    nextAvailableName,
    typeToSource,
    withoutIndex
} from './TypeUtil';
import { useActiveRow } from "./useActiveRow";

namespace S {
    export const Container = styled.div`
        display: flex;
        flex-direction: column;
    `;

    export const Header = styled.div`
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        padding: 8px 0px;
        margin-bottom: 8px;
    `;

    export const SectionTitle = styled.div`
        font-size: 13px;
        font-weight: 500;
        color: var(--vscode-editor-foreground);
        margin-bottom: 4px;
    `;

    export const FunctionContainer = styled.div`
        display: flex;
        flex-direction: column;
        margin-bottom: 8px;
        gap: 0px;
    `;

    export const FunctionRow = styled.div`
        display: flex;
        gap: 8px;
        align-items: start;
        ${revealSyntaxTogglesOnHover}
    `;

    export const ExpandIconButton = styled(Button)`
        padding: 4px;
        &:hover {
            background: transparent;
        }
    `;

    export const ParameterContainer = styled.div`
        margin-left: 32px;
        padding-left: 16px;
        display: flex;
        flex-direction: column;
        gap: 8px;
    `;

    export const AddParameterLink = styled(LinkButton)`
        color: var(--vscode-textLink-foreground);
        padding: 4px 0;
        font-size: 13px;
        display: flex;
        align-items: center;
        gap: 4px;

        &:hover {
            color: var(--vscode-textLink-activeForeground);
        }
    `;

    export const ParameterList = styled.div`
        display: flex;
        flex-direction: column;
        gap: 4px;
        margin-bottom: 8px;
    `;

    export const ParameterItem = styled.div`
        display: flex;
        gap: 8px;
        align-items: center;
        padding: 4px 8px 4px 10px;
        background-color: var(--vscode-editor-background);
        border-radius: 4px;
        font-size: 13px;
        justify-content: space-between;
        cursor: pointer;
        &:hover {
            background-color: var(--vscode-list-hoverBackground);
        }
    `;

    export const ParameterInfo = styled.div`
        display: flex;
        gap: 8px;
        align-items: center;
    `;

    export const ParameterType = styled.span`
        color: var(--vscode-descriptionForeground);
    `;

    export const ButtonGroup = styled.div`
        display: flex;
        gap: 8px;
        justify-content: flex-end;
        margin-top: 8px;
    `;

    export const ParameterForm = styled.div`
        display: flex;
        flex-direction: column;
        gap: 8px;
        background-color: var(--vscode-editor-background);
        border-radius: 4px;
        padding: 8px;
    `;
}

// A GraphQL field follows the service designer: its type box offers only GraphQL's non-null `!`, and whether it
// returns an error is set apart from the type, in the field's details, and on unless the user says otherwise.
const GRAPHQL_FIELD_MODIFIERS: readonly TypeModifier[] = ['nullable'];

// The LS sends a union or an array return type as a structure without a name, so it is read from its source.
const returnTypeSource = ({ returnType }: TypeFunctionModel): string => {
    if (typeof returnType === 'string') {
        return returnType;
    }
    return returnType?.name || (returnType?.codedata ? typeToSource(returnType) : '');
};

interface ClassEditorProps {
    type: Type;
    isGraphql: boolean;
    onChange: (type: Type) => void;
    onValidationError: (isError: boolean) => void;
}

interface ParameterFormData {
    name: string;
    type: string;
    defaultValue: string;
    imports: Imports;
    isGraphqlId?: boolean;
}

interface FunctionValidationError {
    identifier: boolean;
    type: boolean;
}


export function ClassEditor({ type, onChange, isGraphql, onValidationError }: ClassEditorProps) {
    const [showParameterForm, setShowParameterForm] = useState<number | null>(null);
    const [expandedFunctions, setExpandedFunctions] = useState<number[]>([]);
    const [parameterForm, setParameterForm] = useState<ParameterFormData>({
        name: '',
        type: '',
        defaultValue: '',
        imports: {},
        isGraphqlId: false
    });
    const [editingParamIndex, setEditingParamIndex] = useState<number | null>(null);

    const [validationErrors, setValidationErrors] = useState<FunctionValidationError[]>([{ identifier: false, type: false }]);
    // The open parameter form's own field errors. Kept here and reported through the effect below, as a report sent
    // straight to the parent is overwritten when the effect runs again. Each opening of the form is a new session.
    const [paramFieldErrors, setParamFieldErrors] = useState({ session: 0, name: false, type: false });
    // A GraphQL field's Returns Error choice, kept per field while its type is empty, as there is no type to hold it.
    const [returnsErrorWhileEmpty, setReturnsErrorWhileEmpty] = useState<boolean[]>([]);
    // The method being edited: the last method whose name took focus or was changed (its name or accessor) while it
    // clashed. Every method in a clash is outlined; each clash shows its message under this method if it is in the
    // clash, otherwise under the clash's first method, and on hover on the others.
    const [activeIndex, setActiveIndex] = useActiveRow(type.name);

    const readFieldReturnType = (func: TypeFunctionModel, index: number) => {
        const source = returnTypeSource(func);
        const read = readGraphQLReturnType(source);
        return source.trim() ? read : { ...read, returnsError: returnsErrorWhileEmpty[index] ?? read.returnsError };
    };

    const currentImports = useRef<Imports | undefined>();

    const handleValidationError = (functionIndex: number, isIdentifier: boolean, hasError: boolean) => {
        setValidationErrors(prev => {
            const newErrors = [...prev];
            // Ensure the field exists
            if (!newErrors[functionIndex]) {
                newErrors[functionIndex] = { identifier: false, type: false };
            }
            if (isIdentifier) {
                newErrors[functionIndex] = { ...newErrors[functionIndex], identifier: hasError };
            } else {
                newErrors[functionIndex] = { ...newErrors[functionIndex], type: hasError };
            }
            return newErrors;
        });
    };

    // Two methods with one name (for a resource method, one accessor and name) do not compile. Worked out from the
    // methods on every change, so it holds as soon as a name is typed and after a method is deleted.
    const duplicateFunctionGroups = useMemo(
        () => findDuplicateGroups(type.functions ?? [], functionKey),
        [type.functions]
    );
    const duplicateFunctionIndexes = useMemo(() => new Set(duplicateFunctionGroups.flat()), [duplicateFunctionGroups]);
    const hasDuplicateFunctions = duplicateFunctionGroups.length > 0;
    const duplicateDisplay = useMemo(
        () => duplicateErrorDisplay(duplicateFunctionGroups, activeIndex),
        [duplicateFunctionGroups, activeIndex]
    );

    // The fields validate after a delay, so a report can arrive once their session is over (the form was closed, or
    // opened for another parameter). Such a report is dropped, so it cannot disable Save for the parameter now open.
    const reportParamFieldError = (field: "name" | "type") => {
        const session = paramFieldErrors.session;
        return (hasError: boolean) => setParamFieldErrors(prev =>
            prev.session !== session || prev[field] === hasError ? prev : { ...prev, [field]: hasError });
    };

    // The parameter form is on screen only while its method is there and expanded. A collapsed method keeps its
    // draft, which shows again on expand, but its errors do not count while they cannot be seen.
    const isParamFormShown = showParameterForm !== null
        && expandedFunctions.includes(showParameterForm)
        && type.functions?.[showParameterForm] !== undefined;

    // A parameter name the open form's method already has, other than the parameter being edited.
    const paramNameError = (() => {
        const name = identifierKey(parameterForm.name);
        if (!isParamFormShown || !name) {
            return '';
        }
        const taken = (type.functions[showParameterForm].parameters ?? [])
            .some((param, paramIndex) => paramIndex !== editingParamIndex && identifierKey(String(param.name)) === name);
        return taken
            ? duplicateNameMessage(isGraphql ? "Argument" : "Parameter", parameterForm.name, isGraphql ? "field" : "method")
            : '';
    })();
    const hasParamFormError = isParamFormShown && (paramFieldErrors.name || paramFieldErrors.type || paramNameError !== '');

    useEffect(() => {
        // Check if any function has either type or identifier errors, repeats a sibling's name, or the parameter
        // form on screen has an invalid field or a name its method already has
        const hasAnyError = validationErrors.some(error => error && (error.identifier || error.type));
        onValidationError?.(hasAnyError || hasDuplicateFunctions || hasParamFormError);
    }, [validationErrors, hasDuplicateFunctions, hasParamFormError, onValidationError]);

    const toggleFunctionExpand = (index: number) => {
        setExpandedFunctions(prev =>
            prev.includes(index)
                ? prev.filter(i => i !== index)
                : [...prev, index]
        );
    };

    const addFunction = () => {
        const newFunction: TypeFunctionModel = {
            name: nextAvailableName((type.functions ?? []).map((fn) => fn.name)),
            kind: "RESOURCE",
            accessor: "get",
            qualifiers: [],
            parameters: [],
            refs: [],
            // A new GraphQL field is nullable and can fail, as in the service designer.
            returnType: isGraphql ? writeGraphQLReturnType('', 'string?', true) : "string"
        };

        onChange({
            ...type,
            functions: [...(type.functions || []), newFunction]
        });
    };

    const updateFunction = (index: number, updates: Partial<TypeFunctionModel>) => {
        const updatedFunctions = [...(type.functions || [])];
        updatedFunctions[index] = {
            ...updatedFunctions[index],
            ...updates,
            imports: currentImports.current
        };
        // Only a change to what a method clashes on (its name, or a resource method's accessor) can move the message.
        if (functionKey(updatedFunctions[index]) !== functionKey(type.functions[index])) {
            const duplicates = findDuplicateIndexes(updatedFunctions, functionKey);
            setActiveIndex(prev => nextActiveIndex(prev, index, duplicates));
        }

        onChange({
            ...type,
            functions: updatedFunctions
        });

        currentImports.current = undefined;
    };

    const handleUpdateFunctionImports = (index: number, imports: Imports) => {
        const updatedFunctions = [...(type.functions || [])];
        const updatedFunction = updatedFunctions[index];
        const newImportKey = Object.keys(imports)[0];
        if (!updatedFunction.imports || !Object.keys(updatedFunction.imports).includes(newImportKey)) {
            // Updated the existing imports with the new imports
            const updatedImports = { ...updatedFunction.imports, ...imports };

            // Update the imports
            currentImports.current = updatedImports;
        }
    }

    const handleUpdateParameterImports = (imports: Imports) => {
        const newImportKey = Object.keys(imports)[0];
        if (!parameterForm.imports || !Object.keys(parameterForm.imports)?.includes(newImportKey)) {
            const updatedImports = { ...parameterForm.imports, ...imports };
            setParameterForm({
                ...parameterForm,
                imports: updatedImports
            });
        }
    }

    const deleteFunction = (index: number) => {
        const updatedFunctions = (type.functions || []).filter((_, i) => i !== index);
        setReturnsErrorWhileEmpty(prev => prev.filter((_, i) => i !== index));
        setValidationErrors(prev => withoutIndex(prev, index));
        setActiveIndex(prev => indexAfterDelete(prev, index));
        // The methods after it move up: keep their expanded state and the parameter form with them, and close the
        // form if its own method is the one deleted.
        setExpandedFunctions(prev => prev.filter(i => i !== index).map(i => i > index ? i - 1 : i));
        if (showParameterForm === index) {
            setShowParameterForm(null);
            setEditingParamIndex(null);
        } else if (showParameterForm !== null && showParameterForm > index) {
            setShowParameterForm(showParameterForm - 1);
        }
        onChange({
            ...type,
            functions: updatedFunctions
        });
    };

    const openParameterForm = (functionIndex: number, paramIndex?: number) => {
        if (paramIndex !== undefined) {
            // Editing existing parameter
            const param = type.functions[functionIndex].parameters[paramIndex];
            setParameterForm({
                name: String(param.name),
                type: String(param.type),
                defaultValue: param.defaultValue ? String(param.defaultValue) : '',
                imports: param.imports,
                isGraphqlId: param.isGraphqlId || false
            });
            setEditingParamIndex(paramIndex);
        } else {
            // Adding new parameter
            setParameterForm({ name: '', type: '', defaultValue: '', imports: {}, isGraphqlId: false });
            setEditingParamIndex(null);
        }
        setParamFieldErrors(prev => ({ session: prev.session + 1, name: false, type: false }));
        setShowParameterForm(functionIndex);
    };

    const handleParameterSave = (functionIndex: number) => {

        const updatedFunctions = [...(type.functions || [])];
        const currentFunction = updatedFunctions[functionIndex];

        const updatedParameter = {
            kind: "PARAMETER" as const,
            refs: [] as string[],
            type: parameterForm.type,
            name: parameterForm.name,
            defaultValue: parameterForm.defaultValue || undefined,
            enabled: true,
            editable: true,
            optional: false,
            advanced: false,
            imports: parameterForm.imports,
            isGraphqlId: parameterForm.isGraphqlId || false
        };

        if (editingParamIndex !== null) {
            // Update existing parameter
            const updatedParameters = [...currentFunction.parameters];
            updatedParameters[editingParamIndex] = updatedParameter;
            updatedFunctions[functionIndex] = {
                ...currentFunction,
                parameters: updatedParameters
            };
        } else {
            // Add new parameter
            updatedFunctions[functionIndex] = {
                ...currentFunction,
                parameters: [...(currentFunction.parameters || []), updatedParameter]
            };
        }

        onChange({
            ...type,
            functions: updatedFunctions
        });

        // Reset form and hide it
        setParameterForm({ name: '', type: '', defaultValue: '', imports: {}, isGraphqlId: false });
        setShowParameterForm(null);
        setEditingParamIndex(null);
    };

    const deleteParameter = (functionIndex: number, paramIndex: number) => {
        const updatedFunctions = [...(type.functions || [])];
        const currentFunction = updatedFunctions[functionIndex];

        const updatedParameters = currentFunction.parameters.filter((_, i) => i !== paramIndex);

        updatedFunctions[functionIndex] = {
            ...currentFunction,
            parameters: updatedParameters
        };

        // The form edits a parameter by its index: close it if that parameter is deleted, and move it up with the
        // parameter when one before it is deleted, so it is not checked against, or saved over, another parameter.
        if (showParameterForm === functionIndex && editingParamIndex !== null) {
            if (paramIndex === editingParamIndex) {
                setShowParameterForm(null);
                setEditingParamIndex(null);
                setParameterForm({ name: '', type: '', defaultValue: '', imports: {}, isGraphqlId: false });
            } else if (paramIndex < editingParamIndex) {
                setEditingParamIndex(editingParamIndex - 1);
            }
        }

        onChange({
            ...type,
            functions: updatedFunctions
        });
    };

    return (
        <S.Container>
            <S.Header>
                <S.SectionTitle>{isGraphql ? 'Object Fields' : 'Resource Methods'}</S.SectionTitle>
                <div style={{ display: 'flex', gap: '8px' }} data-testid="function-add-button">
                    <Button appearance="icon" onClick={addFunction} tooltip={isGraphql ? 'Add Field' : 'Add Resource Method'}>
                        <Codicon name="add" />
                    </Button>
                </div>
            </S.Header>

            {type.functions?.map((func, index) => (
                <S.FunctionContainer key={index}>
                    <S.FunctionRow>
                        <S.ExpandIconButton
                            appearance="icon"
                            onClick={() => toggleFunctionExpand(index)}
                        >
                            <Codicon name={expandedFunctions.includes(index) ? "chevron-down" : "chevron-right"} />
                        </S.ExpandIconButton>
                        <IdentifierField
                            value={func.name}
                            onChange={(newName) => updateFunction(index, { name: newName })}
                            rootType={type}
                            isGraphql={isGraphql}
                            onValidationError={(hasError) => handleValidationError(index, true, hasError)}
                            onFocus={() => setActiveIndex(prev => nextActiveIndex(prev, index, duplicateFunctionIndexes))}
                            {...duplicateNameErrorProps(
                                duplicateDisplay.has(index)
                                    ? (isGraphql
                                        ? duplicateNameMessage("Field", func.name, "object")
                                        : duplicateFunctionMessage(func, "type"))
                                    : undefined,
                                duplicateDisplay.get(index)
                            )}
                            placeholder="Name"
                        />
                        {isGraphql ? (
                            <TypeField
                                fieldIndex={index}
                                type={func.returnType}
                                memberName={readGraphQLReturnType(returnTypeSource(func)).type}
                                onChange={(newType) => {
                                    const { returnsError } = readFieldReturnType(func, index);
                                    if (!newType.trim()) {
                                        setReturnsErrorWhileEmpty(prev => {
                                            const next = [...prev];
                                            next[index] = returnsError;
                                            return next;
                                        });
                                    }
                                    updateFunction(index, {
                                        returnType: writeGraphQLReturnType(returnTypeSource(func), newType, returnsError)
                                    });
                                }}
                                onUpdateImports={(imports) => handleUpdateFunctionImports(index, imports)}
                                placeholder="Type"
                                rootType={type}
                                onValidationError={(hasError) => handleValidationError(index, false, hasError)}
                                modifiers={GRAPHQL_FIELD_MODIFIERS}
                                nonNullToggle
                            />
                        ) : (
                            <TypeField
                                fieldIndex={index}
                                type={func.returnType}
                                memberName={returnTypeSource(func)}
                                onChange={(newType) => updateFunction(index, { returnType: newType })}
                                onUpdateImports={(imports) => handleUpdateFunctionImports(index, imports)}
                                placeholder="Type"
                                rootType={type}
                                onValidationError={(hasError) => handleValidationError(index, false, hasError)}
                                modifiers={TYPE_MODIFIERS}
                            />
                        )}
                        <Button appearance="icon" onClick={() => deleteFunction(index)} tooltip='Delete'>
                            <Codicon name="trash" />
                        </Button>
                    </S.FunctionRow>

                    {expandedFunctions.includes(index) && (
                        <S.ParameterContainer>

                            {isGraphql && isGraphQLScalarType(readGraphQLReturnType(returnTypeSource(func)).type) &&
                                <CheckBox
                                    label="ID Type"
                                    checked={func.isGraphqlId || false}
                                    onChange={() => updateFunction(index, { isGraphqlId: !func.isGraphqlId })}
                                    disabled={false}
                                />
                            }
                            {isGraphql && (() => {
                                const { type: fieldType, returnsError } = readFieldReturnType(func, index);
                                return (
                                    <CheckBox
                                        label={`${TYPE_MODIFIER_INFO.error.title} (on by default)`}
                                        checked={returnsError}
                                        // An empty type has nothing to hold the choice; a new field returns an
                                        // error once a type is given, and a cleared one keeps the choice it had.
                                        disabled={!fieldType.trim()}
                                        onChange={() => updateFunction(index, {
                                            returnType: writeGraphQLReturnType(
                                                returnTypeSource(func),
                                                fieldType,
                                                !returnsError
                                            )
                                        })}
                                        data-testid={`graphql-returns-error-${index}`}
                                    />
                                );
                            })()}
                            <S.AddParameterLink
                                onClick={() => openParameterForm(index)}
                            >
                                <Codicon name="add" />
                                {isGraphql ? 'Add Argument' : 'Add Parameter'}
                            </S.AddParameterLink>

                            {func.parameters && func.parameters.length > 0 && (
                                <S.ParameterList>
                                    {func.parameters.map((param, paramIndex) => (
                                        <S.ParameterItem
                                            key={paramIndex}
                                            onClick={() => openParameterForm(index, paramIndex)}
                                        >
                                            <S.ParameterInfo>
                                                <span>{String(param.name)}</span>
                                                <S.ParameterType>{String(param.type)}</S.ParameterType>
                                                {param.defaultValue && (
                                                    <S.ParameterType>= {String(param.defaultValue)}</S.ParameterType>
                                                )}
                                            </S.ParameterInfo>
                                            <Button
                                                appearance="icon"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    deleteParameter(index, paramIndex);
                                                }}
                                                tooltip='Delete'
                                            >
                                                <Codicon name="trash" />
                                            </Button>
                                        </S.ParameterItem>
                                    ))}
                                </S.ParameterList>
                            )}

                            {showParameterForm === index && (
                                // A new session mounts new fields, whose reports carry that session.
                                <S.ParameterForm key={paramFieldErrors.session}>
                                    <IdentifierField
                                        value={parameterForm.name}
                                        onChange={(newName) => setParameterForm(prev => ({ ...prev, name: newName }))}
                                        rootType={type}
                                        isGraphql={isGraphql}
                                        onValidationError={reportParamFieldError('name')}
                                        errorMsg={paramNameError || undefined}
                                        placeholder={isGraphql ? "Argument Name" : "Parameter Name"}
                                    />
                                    <TypeField
                                        fieldIndex={index}
                                        type={parameterForm.type}
                                        memberName={parameterForm.type}
                                        onChange={(newType) => setParameterForm(prev => ({ ...prev, type: newType }))}
                                        onUpdateImports={(imports) => handleUpdateParameterImports(imports)}
                                        placeholder={isGraphql ? "Argument Type" : "Parameter Type"}
                                        rootType={type}
                                        onValidationError={reportParamFieldError('type')}
                                        modifiers={isGraphql ? GRAPHQL_FIELD_MODIFIERS : VALUE_TYPE_MODIFIERS}
                                        nonNullToggle={isGraphql}
                                    />
                                    <TextField
                                        placeholder="Default Value"
                                        value={parameterForm.defaultValue}
                                        onChange={(e) => setParameterForm(prev => ({ ...prev, defaultValue: e.target.value }))}
                                    />
                                    {isGraphql && isGraphQLScalarType(parameterForm.type) &&
                                        <CheckBox
                                            label="ID Type"
                                            checked={parameterForm.isGraphqlId || false}
                                            onChange={() => setParameterForm(prev => ({ ...prev, isGraphqlId: !prev.isGraphqlId }))}
                                            disabled={false}
                                        />
                                    }
                                    <S.ButtonGroup>
                                        <Button onClick={() => {
                                            setShowParameterForm(null);
                                            setParameterForm({ name: '', type: '', defaultValue: '', imports: {}, isGraphqlId: false });
                                        }}>
                                            Cancel
                                        </Button>
                                        <Button
                                            appearance="primary"
                                            onClick={() => handleParameterSave(index)}
                                            disabled={!parameterForm.name || !parameterForm.type || hasParamFormError}
                                        >
                                            Save
                                        </Button>
                                    </S.ButtonGroup>
                                </S.ParameterForm>
                            )}
                        </S.ParameterContainer>
                    )}
                </S.FunctionContainer>
            ))}
        </S.Container>
    );
} 
