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

import React, { useState, useEffect, useRef } from "react";
import styled from "@emotion/styled";
import { VSCodeTextField, VSCodeButton, VSCodeCheckbox } from "@vscode/webview-ui-toolkit/react";
import { GetRecordConfigRequest, Property, TypeField, RecordSourceGenRequest, RecordSourceGenResponse, getPrimaryInputType } from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { Codicon, Typography } from "@wso2/ui-toolkit";
import { normalizeIntersections } from "../../HelperPaneNew/Components/RecordConstructView/utils/intersection";
import { getTomlPlaceholder, minifyRecordValue, toRecordFieldValues, validateTomlValue } from "./utils";
import { parseStringLiteral, toStringLiteral } from "../../HelperPaneNew/Components/RecordFormView/model";

const EditorContainer = styled.div`
    width: 100%;
    font-size: 13px;
`;

const FieldRow = styled.div<{ level: number }>`
    display: flex;
    flex-direction: column;
    margin-bottom: 12px;
    padding-left: ${(props: { level: number }) => props.level * 16}px;
`;

const FieldHeader = styled.div`
    display: flex;
    align-items: center;
    margin-bottom: 4px;
    cursor: pointer;
    user-select: none;
`;

const FieldLabel = styled.span`
    color: var(--vscode-settings-headerForeground);
    font-weight: 500;
    margin-right: 8px;
    font-size: 13px;
`;

const FieldType = styled.span`
    font-size: 13px;
    margin-left: 4px;
`;

const OptionalLabel = styled.span`
    color: var(--vscode-descriptionForeground);
    font-size: 12px;
    margin-left: 4px;
`;

const RequiredLabel = styled.span`
    color: var(--vscode-editorWarning-foreground);
    font-size: 12px;
    margin-left: 4px;
`;

const DefaultableLabel = styled.span`
    font-size: 12px;
    margin-left: 4px;
`;

const DocumentationText = styled.div`
    color: var(--vscode-descriptionForeground);
    font-size: 13px;
    margin-top: 2px;
    margin-bottom: 6px;
    line-height: 1.4;
`;

const ExpandIcon = styled(Codicon) <{ expanded: boolean }>`
    margin-right: 4px;
    transition: transform 0.2s;
    transform: ${(props: { expanded: boolean }) => props.expanded ? 'rotate(90deg)' : 'rotate(0deg)'};
`;

const NestedFieldsContainer = styled.div`
    margin-left: 16px;
    border-left: 1px solid var(--vscode-panel-border);
    padding-left: 8px;
    margin-top: 8px;
`;

const ArrayContainer = styled.div`
    margin-top: 8px;
`;

const ArrayItem = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
`;

const ArrayInputContainer = styled.div`
    flex: 1;
    max-width: 350px;
`;

const ArrayControls = styled.div`
    display: flex;
    gap: 4px;
    margin-top: 4px;
`;

const AddButton = styled(VSCodeButton)`
    font-size: 12px;
`;

const RemoveButton = styled(VSCodeButton)`
    font-size: 12px;
    min-width: 24px;
`;

const ValidationErrorText = styled.div`
    color: var(--vscode-editorError-foreground);
    font-size: 12px;
    line-height: 16px;
    margin-top: 4px;
`;

interface ObjectEditorProps {
    fileName: string;
    configValue: string | object;
    typeValue: Property;
    onChange: (value: string) => void;
    disabled?: boolean;
    /** Reports while a field change is being turned into the record value, which onChange then delivers. */
    onGeneratingChange?: (generating: boolean) => void;
    /**
     * Reports why the value last delivered through onChange is not what the fields show, '' once it is again:
     * a field holds an invalid value, which is never delivered, or the value could not be generated.
     */
    onErrorChange?: (error: string) => void;
    /**
     * The error the view still holds for this value from an earlier editor, e.g. one left with an invalid field
     * when the user switched module. That field's input went with it, so the error stands until a field changes.
     */
    keptError?: string;
}

export const INVALID_RECORD_FIELD_ERROR = 'A field has an invalid value.';
export const RECORD_VALUE_GENERATION_ERROR = 'Could not prepare the value. Change a field to try again.';
export const UNREADABLE_RECORD_VALUE_ERROR = 'The value in Config.toml could not be read, so it cannot be edited here. Edit it in Config.toml.';
export const LEFT_UNBUILT_RECORD_VALUE_ERROR = 'Your last change to this record was still being prepared when you left it, so it was not kept. Change a field to continue, or discard the changes.';
export const LEFT_INVALID_RECORD_FIELD_ERROR = 'A field held an invalid value when you left this record, and that input was not kept. Change a field to continue, or discard the changes.';

interface TypeFieldRendererProps {
    field: TypeField;
    level: number;
    onFieldChange: (field: TypeField, newValue: any) => void;
    /** Reports the field's validation error, '' when it is valid or gone. */
    onValidityChange?: (field: TypeField, error: string) => void;
    disabled?: boolean;
}

function TypeFieldRenderer(props: TypeFieldRendererProps) {
    const { field, level, onFieldChange, onValidityChange, disabled } = props;
    const [isExpanded, setIsExpanded] = useState<boolean>(true);
    const [fieldValue, setFieldValue] = useState<string>(field.value !== undefined && field.value !== null ? String(field.value) : '');
    const [boolValue, setBoolValue] = useState<boolean>(field.value === true || field.value === 'true');
    const [arrayItems, setArrayItems] = useState<any[]>([]);
    const [validationError, setValidationError] = useState<string>('');
    const [arrayValidationErrors, setArrayValidationErrors] = useState<{ [index: number]: string }>({});

    // Check field type
    const isArrayType = field.typeName === 'array' || field.typeName?.endsWith('[]');
    const isBooleanType = field.typeName === 'boolean';
    const isNumericType = field.typeName === 'int' || field.typeName === 'byte' || field.typeName === 'float' || field.typeName === 'decimal';
    const isStringType = field.typeName === 'string';

    // Update field value when the field prop changes
    useEffect(() => {
        if (isBooleanType) {
            setBoolValue(field.value === true || field.value === 'true');
        } else if (isStringType && field.value !== undefined && field.value !== null) {
            // The field holds a string literal; the box shows the text it stands for, as the value box does
            setFieldValue(parseStringLiteral(String(field.value)) ?? String(field.value).replace(/^"|"$/g, ''));
        } else if (isArrayType && field.value !== undefined && field.value !== null) {
            // Parse array value
            try {
                let parsedArray;
                if (typeof field.value === 'string') {
                    parsedArray = JSON.parse(field.value);
                } else if (Array.isArray(field.value)) {
                    parsedArray = field.value;
                } else {
                    parsedArray = [];
                }
                setArrayItems(parsedArray);
            } catch (e) {
                setArrayItems([]);
            }
        } else if (isArrayType) {
            // Array type with no value (null/undefined)
            setArrayItems([]);
        } else {
            setFieldValue(field.value !== undefined && field.value !== null ? String(field.value) : '');
        }
        setValidationError('');
        setArrayValidationErrors({});
    }, [field.value, isArrayType, isBooleanType, isStringType]);

    // Initialize empty array if no value exists
    useEffect(() => {
        if (isArrayType && arrayItems.length === 0 && field.value === undefined) {
            setArrayItems([]);
        }
    }, [isArrayType, field.value]);

    // An invalid input is shown but never handed on, so the editor is told about it separately.
    const fieldError = validationError || Object.values(arrayValidationErrors).find(Boolean) || '';
    useEffect(() => {
        onValidityChange?.(field, fieldError);
    }, [fieldError]);
    useEffect(() => () => onValidityChange?.(field, ''), []);

    const hasNestedFields = field.fields && field.fields.length > 0;
    const isRecordType = field.typeName === 'record';

    const getValueForValidation = (value: any, type: string) => {
        if (type === 'string' && typeof value === 'string' && !/^".*"$/.test(value)) {
            return `"${value}"`;
        }
        return String(value);
    };

    const getArrayValidationErrors = (items: any[]) => {
        const errors: { [index: number]: string } = {};
        const memberTypeName = field.memberType?.typeName || '';

        items.forEach((item, index) => {
            const error = validateTomlValue(getValueForValidation(item, memberTypeName), memberTypeName);
            if (error) {
                errors[index] = error;
            }
        });

        return errors;
    };

    const handleValueChange = (e: any) => {
        let newValue = e.target.value;
        setFieldValue(newValue);

        // A string field holds the typed text as a string literal, escaped, quotes and backslashes included
        if (isStringType) {
            newValue = toStringLiteral(newValue);
        } else if (isNumericType) {
            // For numeric types, don't wrap with quotes
            // No action needed for numeric types; leave newValue unchanged.
        }

        const currentValidationError = validateTomlValue(String(newValue), String(field.typeName || ''));
        setValidationError(currentValidationError);
        if (currentValidationError) {
            return;
        }

        field.value = newValue;
        onFieldChange(field, newValue);
    };

    const handleBooleanChange = (e: any) => {
        const newValue = e.target.checked;
        setBoolValue(newValue);
        field.value = newValue;
        onFieldChange(field, newValue);
    };

    const handleNumericChange = (e: any) => {
        const value = e.target.value;
        setFieldValue(value);

        const currentValidationError = validateTomlValue(value, String(field.typeName || ''));
        setValidationError(currentValidationError);
        if (currentValidationError) {
            return;
        }

        field.value = value;
        onFieldChange(field, value);
    };

    const handleArrayItemChange = (index: number, value: any) => {
        const newArrayItems = [...arrayItems];

        // Handle based on member type
        const memberTypeName = field.memberType?.typeName;
        if (memberTypeName === 'string') {
            // For strings, wrap in quotes if not already wrapped
            newArrayItems[index] = value;
        } else if (memberTypeName === 'boolean') {
            newArrayItems[index] = value;
        } else if (memberTypeName === 'int' || memberTypeName === 'byte' || memberTypeName === 'float' || memberTypeName === 'decimal') {
            newArrayItems[index] = value;
        } else {
            newArrayItems[index] = value;
        }

        setArrayItems(newArrayItems);

        const currentValidationErrors = getArrayValidationErrors(newArrayItems);
        setArrayValidationErrors(currentValidationErrors);
        if (Object.keys(currentValidationErrors).length > 0) {
            return;
        }

        // Update the field with the new array value
        // If all items are empty, set to empty array []
        const filteredItems = newArrayItems.filter(item => item !== '');
        const arrayValue = filteredItems.length > 0 ? JSON.stringify(newArrayItems) : '[]';
        field.value = arrayValue;
        onFieldChange(field, arrayValue);
    };

    const addArrayItem = () => {
        // Determine default value based on member type
        const memberTypeName = field.memberType?.typeName;
        let defaultValue: any = '';

        if (memberTypeName === 'boolean') {
            defaultValue = false;
        } else if (memberTypeName === 'int' || memberTypeName === 'byte' || memberTypeName === 'float' || memberTypeName === 'decimal') {
            defaultValue = '';
        } else if (memberTypeName === 'string') {
            defaultValue = '';
        }

        const newArrayItems = [...arrayItems, defaultValue];
        setArrayItems(newArrayItems);
        const currentValidationErrors = getArrayValidationErrors(newArrayItems);
        setArrayValidationErrors(currentValidationErrors);
        if (Object.keys(currentValidationErrors).length > 0) {
            return;
        }

        // Update field value and trigger change
        field.value = JSON.stringify(newArrayItems);
        onFieldChange(field, JSON.stringify(newArrayItems));
    };

    const removeArrayItem = (index: number) => {
        const newArrayItems = arrayItems.filter((_, i) => i !== index);
        setArrayItems(newArrayItems);
        const currentValidationErrors = getArrayValidationErrors(newArrayItems);
        setArrayValidationErrors(currentValidationErrors);
        if (Object.keys(currentValidationErrors).length > 0) {
            return;
        }

        // If no items left, set value to empty array []
        if (newArrayItems.length === 0) {
            field.value = '[]';
            onFieldChange(field, '[]');
        } else {
            const arrayValue = JSON.stringify(newArrayItems);
            field.value = arrayValue;
            onFieldChange(field, arrayValue);
        }
    };

    const toggleExpand = () => {
        if (hasNestedFields || isArrayType) {
            setIsExpanded(!isExpanded);
        }
    };

    return (
        <FieldRow level={level}>
            <FieldHeader onClick={isBooleanType ? undefined : toggleExpand} style={{ cursor: isBooleanType ? 'default' : 'pointer' }}>
                {(hasNestedFields || isArrayType) && (
                    <ExpandIcon
                        name="chevron-right"
                        expanded={isExpanded}
                    />
                )}
                <FieldLabel>{field.name || field.displayName}</FieldLabel>
                {field.typeName && (
                    <FieldType>{field.typeName}</FieldType>
                )}
                {field.optional && (
                    <OptionalLabel>(Optional)</OptionalLabel>
                )}
                {/* Marks a field that must be given a value; it stays once a value is typed or saved */}
                {!field.optional && !field.defaultable && field.typeName !== "record" && (
                    <RequiredLabel>(Required)</RequiredLabel>
                )}
                {field.defaultable && (
                    <DefaultableLabel>(Has Default)</DefaultableLabel>
                )}
            </FieldHeader>

            {/* Show documentation below header */}
            {field.documentation && (
                <DocumentationText>
                    {field.documentation}
                </DocumentationText>
            )}

            {/* Array type rendering */}
            {isArrayType && isExpanded && (
                <ArrayContainer>
                    {arrayItems.length === 0 ? (
                        <Typography variant="body3" sx={{ color: 'var(--vscode-descriptionForeground)', marginBottom: '8px' }}>
                            No items ([])
                        </Typography>
                    ) : (
                        arrayItems.map((item, index) => {
                            const memberTypeName = field.memberType?.typeName;
                            return (
                                <ArrayItem key={index}>
                                    {memberTypeName === 'boolean' ? (
                                        <VSCodeCheckbox
                                            checked={item === true || item === 'true'}
                                            disabled={disabled}
                                            onChange={(e: any) => handleArrayItemChange(index, e.target.checked)}
                                        >
                                            Item {index + 1}
                                        </VSCodeCheckbox>
                                    ) : memberTypeName === 'int' || memberTypeName === 'byte' || memberTypeName === 'float' || memberTypeName === 'decimal' ? (
                                        <ArrayInputContainer>
                                            <VSCodeTextField
                                                value={typeof item === 'string' ? item : String(item)}
                                                disabled={disabled}
                                                style={{
                                                    width: '100%'
                                                }}
                                                onInput={(e: any) => handleArrayItemChange(index, e.target.value)}
                                                placeholder={getTomlPlaceholder(memberTypeName || '')}
                                            />
                                            {arrayValidationErrors[index] && (
                                                <ValidationErrorText>{arrayValidationErrors[index]}</ValidationErrorText>
                                            )}
                                        </ArrayInputContainer>
                                    ) : (
                                        <ArrayInputContainer>
                                            <VSCodeTextField
                                                value={typeof item === 'string' ? item : JSON.stringify(item)}
                                                disabled={disabled}
                                                style={{
                                                    width: '100%'
                                                }}
                                                onInput={(e: any) => handleArrayItemChange(index, e.target.value)}
                                                placeholder={`Item ${index + 1}${memberTypeName ? ` (${memberTypeName})` : ''}`}
                                            />
                                            {arrayValidationErrors[index] && (
                                                <ValidationErrorText>{arrayValidationErrors[index]}</ValidationErrorText>
                                            )}
                                        </ArrayInputContainer>
                                    )}
                                    <RemoveButton
                                        appearance="icon"
                                        disabled={disabled}
                                        onClick={() => removeArrayItem(index)}
                                        title="Remove item"
                                    >
                                        <Codicon name="trash" />
                                    </RemoveButton>
                                </ArrayItem>
                            );
                        })
                    )}
                    <ArrayControls>
                        <AddButton
                            appearance="secondary"
                            disabled={disabled}
                            onClick={addArrayItem}
                        >
                            <Codicon name="add" sx={{ marginRight: '4px' }} />
                            Add Item
                        </AddButton>
                    </ArrayControls>
                </ArrayContainer>
            )}

            {/* Boolean field rendering */}
            {isBooleanType && (
                <VSCodeCheckbox
                    checked={boolValue}
                    disabled={disabled}
                    onChange={handleBooleanChange}
                >
                    {boolValue ? 'Enabled' : 'Disabled'}
                </VSCodeCheckbox>
            )}

            {/* Numeric field rendering */}
            {isNumericType && !isArrayType && (
                <VSCodeTextField
                    value={fieldValue}
                    disabled={disabled}
                    style={{
                        width: '100%',
                        maxWidth: '400px'
                    }}
                    onInput={handleNumericChange}
                    placeholder={getTomlPlaceholder(field.typeName || '', field.defaultValue)}
                />
            )}
            {isNumericType && !isArrayType && validationError && (
                <ValidationErrorText>{validationError}</ValidationErrorText>
            )}

            {/* String field rendering */}
            {isStringType && !isArrayType && (
                <VSCodeTextField
                    value={fieldValue}
                    disabled={disabled}
                    style={{
                        width: '100%',
                        maxWidth: '400px'
                    }}
                    onInput={handleValueChange}
                    placeholder={getTomlPlaceholder(field.typeName || '', field.defaultValue)}
                />
            )}
            {isStringType && !isArrayType && validationError && (
                <ValidationErrorText>{validationError}</ValidationErrorText>
            )}

            {/* Other types field rendering */}
            {!isBooleanType && !isNumericType && !isStringType && !isRecordType && !hasNestedFields && !isArrayType && (
                <VSCodeTextField
                    value={fieldValue}
                    disabled={disabled}
                    style={{
                        width: '100%',
                        maxWidth: '400px'
                    }}
                    onInput={handleValueChange}
                    placeholder={getTomlPlaceholder(field.typeName || '', field.defaultValue)}
                />
            )}
            {!isBooleanType && !isNumericType && !isStringType && !isRecordType && !hasNestedFields && !isArrayType && validationError && (
                <ValidationErrorText>{validationError}</ValidationErrorText>
            )}

            {/* Nested fields rendering. Collapsed, they stay mounted but hidden: an invalid field that went away
                reported itself valid, and Save turned on with the last valid value. */}
            {hasNestedFields && !isArrayType && (
                <NestedFieldsContainer style={isExpanded ? undefined : { display: 'none' }}>
                    {field.fields.map((nestedField, index) => (
                        <TypeFieldRenderer
                            key={`${nestedField.name}-${index}`}
                            field={nestedField}
                            level={level + 1}
                            onFieldChange={onFieldChange}
                            onValidityChange={onValidityChange}
                            disabled={disabled}
                        />
                    ))}
                </NestedFieldsContainer>
            )}
        </FieldRow>
    );
}

export function ConfigObjectEditor(props: ObjectEditorProps) {
    const { fileName, configValue, typeValue, onChange, disabled: parentDisabled, onGeneratingChange, onErrorChange, keptError } = props;

    const [recordConfig, setRecordConfig] = useState<TypeField | null>(null);
    // Package coordinates of the configurable's type, captured when building the getRecordConfig
    // request and reused for the generateValue (getRecordSource) call so the backend can resolve imports.
    const codedataRef = useRef<RecordSourceGenRequest["codedata"]>(undefined);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    // Values being generated. Only the latest one's result is used: a field changes on every keystroke, and an
    // earlier request can answer after a later one.
    const [generatingCount, setGeneratingCount] = useState<number>(0);
    const latestGenerationRef = useRef<number>(0);
    const [error, setError] = useState<string>('');
    // Cleared once the editor is gone, e.g. remounted when the view discards its edits: a value still being
    // generated then belongs to nothing and must not come back as an edit.
    const mountedRef = useRef<boolean>(true);
    // Builds started and not yet ended. An editor that goes away mid-build (a module switch or a search hides
    // its row) drops the result, so it leaves an error with the view instead: the value staged before is not
    // what the fields last held, and Save must not write it.
    const pendingBuildsRef = useRef<number>(0);
    // The fields Config.toml holds a value for.
    const storedFieldsRef = useRef(new Set<TypeField>());
    useEffect(() => () => {
        mountedRef.current = false;
        if (pendingBuildsRef.current > 0) {
            onErrorChangeRef.current?.(LEFT_UNBUILT_RECORD_VALUE_ERROR);
        }
    }, []);

    // Fields holding an invalid value, and whether the last value could not be generated.
    const fieldErrorsRef = useRef(new Map<TypeField, string>());
    const [hasInvalidField, setHasInvalidField] = useState<boolean>(false);
    const [generationError, setGenerationError] = useState<string>('');
    const handleFieldValidity = (field: TypeField, fieldError: string) => {
        if (fieldError) {
            fieldErrorsRef.current.set(field, fieldError);
        } else {
            fieldErrorsRef.current.delete(field);
        }
        setHasInvalidField(fieldErrorsRef.current.size > 0);
    };
    const valueError = generationError || (hasInvalidField ? INVALID_RECORD_FIELD_ERROR : '');
    const onErrorChangeRef = useRef(onErrorChange);
    onErrorChangeRef.current = onErrorChange;
    // Reported when it changes, and never on unmount: an editor that goes away with an invalid field (a module
    // switch or a search hides its row) leaves its error with the view, so Save cannot write the last valid value
    // in its place. A new editor starts with no invalid field and so does not report that, as it would clear the
    // kept error; until it reports, the kept error is shown instead.
    const [hasReported, setHasReported] = useState<boolean>(false);
    const isFirstReportRef = useRef<boolean>(true);
    const reportError = (error: string) => {
        setHasReported(true);
        onErrorChangeRef.current?.(error);
    };
    useEffect(() => {
        if (isFirstReportRef.current) {
            isFirstReportRef.current = false;
            if (!valueError) {
                return;
            }
        }
        reportError(valueError);
    }, [valueError]);

    const { rpcClient } = useRpcContext();

    // Derive a stable string key so loadRecordConfig only fires when the actual
    // type or file changes — not when the parent passes a new typeValue object reference
    // on every re-render (which would reset the form mid-edit).
    const typeKey = `${fileName}::${String(typeValue?.value)}`;

    useEffect(() => {
        loadRecordConfig();
    }, [typeKey]);

    const loadRecordConfig = async () => {
        setIsLoading(true);
        setError('');
        storedFieldsRef.current = new Set();
        try {
            const typeInfo = getPrimaryInputType(typeValue.types)?.typeMembers?.find(m => typeValue.value.toString().includes(m.type));
            if (!typeInfo) {
                setError('Type information not found');
                setIsLoading(false);
                return;
            }
            const parts = typeInfo.packageInfo.split(':');
            let orgName = '';
            let moduleName = '';
            let version = '';
            let packageName = '';
            if (parts.length === 3) {
                [orgName, moduleName, version] = parts;
                packageName = typeInfo.packageName;
            }
            const request: GetRecordConfigRequest = {
                filePath: fileName,
                codedata: {
                    org: orgName,
                    module: moduleName,
                    version: version,
                    packageName: packageName,
                },
                typeConstraint: typeValue.value as string,
            };
            codedataRef.current = request.codedata;
            const response = await rpcClient.getBIDiagramRpcClient().getRecordConfig(request);
            console.log('recordConfig', response);

            if (response.recordConfig) {
                const configWithName: TypeField = {
                    name: typeValue.value as string,
                    ...normalizeIntersections(response.recordConfig)
                };
                // Set all fields and nested fields' selected to true recursively
                function setAllValuesTrue(field: TypeField) {
                    field.selected = true;
                    if (field.fields && field.fields.length > 0) {
                        field.fields.forEach(setAllValuesTrue);
                    }
                }
                setAllValuesTrue(configWithName);

                // If there's an existing config value, read it into the fields. Its strings stay string literals
                // at every depth: a nested field handed on unquoted made the generated value invalid TOML.
                if (configValue) {
                    const parsedValue = typeof configValue === 'string' ? toRecordFieldValues(configValue) : configValue;
                    if (parsedValue) {
                        mergeValuesIntoConfig(configWithName, parsedValue);
                    } else {
                        // Not the value itself, which can be a secret. Its fields would show empty, and the next
                        // edit would save them over the stored value: the record is not editable here.
                        console.error('Error parsing the stored config value');
                        setError(UNREADABLE_RECORD_VALUE_ERROR);
                        return;
                    }
                }

                setRecordConfig(configWithName);
            }
        } catch (err) {
            console.error('Error loading record config:', err);
            setError('Failed to load record configuration');
        } finally {
            setIsLoading(false);
        }
    };

    // A cleared string field holds "", which would be written as name = "": it is left out, as if never filled,
    // unless Config.toml holds a value for it.
    const isClearedNewString = (field: TypeField) => field.value === '""' && !storedFieldsRef.current.has(field);

    const withOnlyFilledFields = (config: TypeField): TypeField => {
        const clone = { ...config };
        if (clone.fields) {
            clone.fields = clone.fields
                .filter(field => !isClearedNewString(field))
                .map(withOnlyFilledFields)
                .filter(f => {
                    if (f.fields && f.fields.length > 0) return true;
                    return f.value !== undefined && f.value !== null && f.value !== '' && f.value !== '[]';
                });
        }
        return clone;
    };

    const mergeValuesIntoConfig = (config: TypeField, values: any) => {
        if (config.fields && typeof values === 'object' && values !== null) {
            config.fields.forEach(field => {
                if (field.name && values[field.name] !== undefined) {
                    if (field.fields && field.fields.length > 0 && typeof values[field.name] === 'object') {
                        mergeValuesIntoConfig(field, values[field.name]);
                    } else {
                        field.value = values[field.name];
                        storedFieldsRef.current.add(field);
                    }
                }
            });
        }
    };

    const handleFieldChange = async (field: TypeField, newValue: any) => {
        // Update the field value in the recordConfig
        field.value = newValue;

        // Generate source code from the updated recordConfig. The fields stay enabled meanwhile: a field disabled
        // under the user's click would drop its focus, and the next keystroke has to reach it. The view keeps Save
        // off until the value is generated, so a stale one is never saved.
        if (recordConfig) {
            const generation = ++latestGenerationRef.current;
            const isLatest = () => mountedRef.current && generation === latestGenerationRef.current;
            setGeneratingCount(count => count + 1);
            pendingBuildsRef.current++;
            onGeneratingChange?.(true);
            try {
                // The configurable's type (the type the generated value is assigned to) is sent
                // as the optional typeConstraint so the backend can derive the correct value.
                const typeConstraint = typeValue?.value as string;
                const request: RecordSourceGenRequest = {
                    filePath: fileName,
                    type: withOnlyFilledFields(recordConfig),
                    ...(typeConstraint ? { typeConstraint } : {}),
                    ...(codedataRef.current ? { codedata: codedataRef.current } : {})
                };
                const response: RecordSourceGenResponse = await rpcClient.getBIDiagramRpcClient().getRecordSource(request);
                if (!isLatest()) {
                    return;
                }
                if (response.recordValue !== undefined) {
                    setGenerationError('');
                    if (fieldErrorsRef.current.size === 0) {
                        // Every field holds a valid value again, so an error kept from an earlier editor is over
                        reportError('');
                    }
                    // Format the recordValue as a minified single line, its strings as they are
                    if (response.recordValue && typeof response.recordValue === 'string') {
                        onChange(minifyRecordValue(response.recordValue));
                    } else {
                        onChange(response.recordValue);
                    }
                } else {
                    // The language server reports a value it could not build with an errorMessage and no value
                    setGenerationError(RECORD_VALUE_GENERATION_ERROR);
                }
            } catch (err) {
                console.error('Error generating record source:', err);
                if (isLatest()) {
                    setGenerationError(RECORD_VALUE_GENERATION_ERROR);
                }
            } finally {
                pendingBuildsRef.current--;
                if (mountedRef.current) {
                    setGeneratingCount(count => count - 1);
                }
                onGeneratingChange?.(false);
            }
        }
    };

    if (isLoading) {
        return (
            <EditorContainer>
                <Typography variant="body3">Loading record configuration...</Typography>
            </EditorContainer>
        );
    }

    if (error) {
        return (
            <EditorContainer>
                <Typography variant="body3" sx={{ color: 'var(--vscode-errorForeground)' }}>
                    {error}
                </Typography>
            </EditorContainer>
        );
    }

    if (!recordConfig || !recordConfig.fields || recordConfig.fields.length === 0) {
        return (
            <EditorContainer>
                <Typography variant="body3">No record fields available</Typography>
            </EditorContainer>
        );
    }

    const isDisabled = !!parentDisabled;
    const isGenerating = generatingCount > 0;

    return (
        <EditorContainer style={{ position: 'relative', opacity: isDisabled ? 0.6 : 1 }}>
            {/* Show the documentation of the record */}
            {recordConfig.documentation && (
                <DocumentationText>
                    {recordConfig.documentation}
                </DocumentationText>
            )}
            <div style={{ marginLeft: '16px', marginTop: '16px' }} >
                {recordConfig.fields.map((field, index) => (
                    <TypeFieldRenderer
                        key={`${field.name}-${index}`}
                        field={field}
                        level={0}
                        onFieldChange={handleFieldChange}
                        onValidityChange={handleFieldValidity}
                        disabled={isDisabled}
                    />
                ))}
            </div>
            {generationError && (
                <ValidationErrorText style={{ marginLeft: '16px' }} data-testid="record-value-error">
                    {generationError}
                </ValidationErrorText>
            )}
            {!hasReported && keptError && (
                <ValidationErrorText style={{ marginLeft: '16px' }} data-testid="record-value-error">
                    {keptError === LEFT_UNBUILT_RECORD_VALUE_ERROR ? keptError : LEFT_INVALID_RECORD_FIELD_ERROR}
                </ValidationErrorText>
            )}
            {(isDisabled || isGenerating) && (
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    marginTop: '8px',
                    marginLeft: '16px',
                    color: 'var(--vscode-descriptionForeground)',
                    fontSize: '12px'
                }}>
                    {/* No label: nothing is written here, and a label read like a save in progress. */}
                    <span
                        className="codicon codicon-loading codicon-modifier-spin"
                        style={{ fontSize: '14px' }}
                        aria-label="Preparing value"
                        data-testid="record-value-busy"
                    />
                </div>
            )}
        </EditorContainer>
    );
};

export default ConfigObjectEditor;

