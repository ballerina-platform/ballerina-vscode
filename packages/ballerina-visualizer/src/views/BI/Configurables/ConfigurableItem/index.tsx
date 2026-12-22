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

import React, { ReactNode, useMemo, useState } from "react";
import styled from "@emotion/styled";
import { ConfigVariable } from "@wso2/ballerina-core";
import { AutoResizeTextArea, Button, Codicon } from "@wso2/ui-toolkit";
import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import EditForm from "../EditConfigurableVariables";
import type { EditOutcome } from "../EditConfigurableVariables";
import ConfigObjectEditor from "./ConfigObjectEditor";
import {
    getConfigurableErrorMessages,
    getTomlPlaceholder,
    isRecordConfigType,
    isSameRecordValue,
    isSingleLineTomlType,
    toConfigValue,
    toConfigValueText,
    validateStoredTomlValue,
    validateTomlValue
} from "./utils";

const Container = styled.div`
    padding: 12px 14px 18px;
    &:hover {
        background-color: var(--vscode-settings-rowHoverBackground);
        
        .action-button-container {
            display: block !important;
        }
    }
`;

const ConfigNameTitle = styled.div`
    font-size: 13px;
    font-weight: 700;
    height: 20px;
    color: var(--vscode-settings-headerForeground);
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 5px;
`;

const ButtonWrapper = styled.div`
    display: flex;
    justify-content: center;
    align-items: center;
    flex-direction: row;
    font-size: 10px;
    width: auto;
    margin-left: 15px;
`;

const ConfigValueField = styled.div`
    display: flex;
`;

const ValueInputWrapper = styled.div`
    position: relative;
    width: 100%;
    max-width: 600px;
`;

// Grows from one line with the text (newlines and wrapping), then scrolls.
const VALUE_GROW_RANGE = { start: 1, offset: 7 };

const Overlay = styled.div`
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-color: var(--vscode-settings-rowHoverBackground);
    z-index: 1000;
`;

export interface SidePanelProps {
    id?: string;
    className?: string;
    isOpen?: boolean;
    overlay?: boolean;
    children?: React.ReactNode;
    alignment?: "left" | "right";
    width?: number;
    sx?: any;
    onClose?: (event?: React.MouseEvent<HTMLElement, MouseEvent>) => void;
    subPanel?: ReactNode;
    subPanelWidth?: number;
    isSubPanelOpen?: boolean;
}

interface ConfigurableItemProps {
    variable: ConfigVariable;
    integrationCategory: string;
    packageName: string;
    moduleName: string;
    index: number;
    fileName: string;
    isTestsContext?: boolean;
    /** The edited, not yet saved value; undefined when the stored value is shown. */
    pendingValue?: string;
    /** True while the view writes pending edits to Config.toml. */
    isSaving?: boolean;
    /** Bumped when pending edits are discarded, so the record editor reloads the stored value. */
    resetToken?: number;
    /**
     * Reports an edit: undefined value once it is back to the stored one; error is its validation message.
     * isText says the value was typed as text and checked against the variable's type, so the view can check
     * it again when that type changes; a record value is checked field by field instead.
     */
    onValueChange: (variable: ConfigVariable, value: string | undefined, error: string, isText?: boolean) => void;
    /** Reports while the record editor builds a value that is not staged yet, so Save can wait for it. */
    onBusyChange?: (variable: ConfigVariable, busy: boolean) => void;
    /** Reports why the record editor's fields are not what Save would write, '' once they are. */
    /** resetToken is the one the reporting editor was made with: an editor the view has since reset is stale. */
    onRecordErrorChange?: (variable: ConfigVariable, error: string, resetToken?: number) => void;
    /** The record error the view holds for this variable, kept when its editor went away with an invalid field. */
    recordError?: string;
    onDeleteConfigVariable?: (index: number) => void;
    /** Called after the Edit form saved the variable, with its name as saved (it may have been renamed). */
    onFormSubmit: (savedName?: string, outcome?: EditOutcome) => void;
}

export function ConfigurableItem(props: ConfigurableItemProps) {
    const {
        variable,
        integrationCategory,
        packageName,
        moduleName,
        index,
        fileName,
        pendingValue,
        isSaving,
        resetToken,
        onValueChange,
        onBusyChange,
        onRecordErrorChange,
        recordError,
        onDeleteConfigVariable,
        onFormSubmit
    } = props;
    const [isEditConfigVariableFormOpen, setEditConfigVariableFormOpen] = useState<boolean>(false);

    const activeValueKey = props.isTestsContext ? 'testConfigValue' : 'configValue';
    const type = String(variable?.properties?.type?.value || '');
    const rawStoredValue = variable?.properties?.[activeValueKey]?.value;
    const storedValue = rawStoredValue ? String(rawStoredValue) : '';
    const isDirty = pendingValue !== undefined;
    // The value on screen: the edit while one is pending, else what Config.toml holds.
    const currentValue = isDirty ? pendingValue : storedValue;
    // The edited variable, as the header, the record editor and the edit form see it.
    const configVariable: ConfigVariable = isDirty
        ? {
            ...variable,
            properties: {
                ...variable.properties,
                [activeValueKey]: { ...variable.properties?.[activeValueKey], value: pendingValue }
            }
        }
        : variable;

    const isRequired = !variable?.properties?.defaultValue?.value;

    const validationError = useMemo(
        () => isDirty ? validateTomlValue(currentValue, type) : validateStoredTomlValue(currentValue, type),
        [isDirty, currentValue, type]
    );

    const handleEditConfigVariableFormOpen = () => {
        setEditConfigVariableFormOpen(true);
    };

    const stageValue = (value: string) => {
        if (value === currentValue) {
            return;
        }
        // Typing back the stored value leaves nothing to save.
        onValueChange(variable, value === storedValue ? undefined : value, validateTomlValue(value, type), true);
    };

    const handleTextAreaChange = (text: string) => {
        // The ui-toolkit TextArea calls onTextChange for both input and change events (see TextArea.handleChange);
        // stageValue drops the repeat because it matches the value already on screen.
        // Emptying the box of a variable with no stored value puts back the stored (missing) value, though the
        // text reads as "" for a string type: staged as "", it would stay an edit that writes an empty string.
        stageValue(text === '' && storedValue === '' ? '' : toConfigValue(text, type));
    };

    const handleTextAreaKeyDown = (e: React.KeyboardEvent) => {
        // A newline is never part of a valid scalar value; keep Enter from inserting one.
        if (e.key === 'Enter' && isSingleLineTomlType(type)) {
            e.preventDefault();
        }
    };

    // The record editor checks its own fields and only reports values it could generate.
    // The editor writes a Ballerina mapping and Config.toml holds a TOML table, so the two are compared as values:
    // putting the fields back the way they are stored leaves nothing to save. With nothing stored, that is a record
    // with no field filled.
    const handleRecordValueChange = (value: string) => {
        if (isSameRecordValue(value, currentValue)) {
            return;
        }
        const isStored = isSameRecordValue(value, storedValue !== '' ? storedValue : '{}');
        onValueChange(variable, isStored ? undefined : value, '', false);
    };

    const handleFormClose = () => {
        setEditConfigVariableFormOpen(false);
    };


    const sanitizeConfigValue = () => {
        const variableName = configVariable?.properties?.variable?.value;
        const configValue = configVariable?.properties?.[activeValueKey]?.value;
        if (configValue && typeof configValue === 'string') {
            // Check if configValue already looks like an object or JSON (starts with '{' and ends with '}')
            const trimmed = configValue.trim();
            if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                return trimmed;
            } else {
                // Otherwise, remove the leading "variableName = " if present
                const sanitizedConfigValue = configValue.replace(new RegExp(`^${variableName}\\s*=\\s*`, 'g'), '');
                return sanitizedConfigValue;
            }
        }
        return configValue;
    }

    const isRecordType = () => isRecordConfigType(configVariable?.properties?.type);


    return (
        <Container id={`${String(variable?.properties?.variable?.value)}-variable`}>
            {isEditConfigVariableFormOpen && <Overlay data-testid="config-overlay" />}
            <ConfigNameTitle>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                    {
                        typeof configVariable?.properties?.variable?.value === 'string' ?
                            configVariable?.properties?.variable?.value : ''
                    }:
                    <span
                        style={{
                            paddingLeft: '5px',
                            fontWeight: 500,
                            color: 'var(--vscode-foreground)'
                        }}>
                        {String(configVariable?.properties?.type?.value)}
                    </span>
                    {configVariable?.properties?.defaultValue?.value && <span
                        className="default-value-container"
                        style={{
                            paddingLeft: '5px',
                            fontWeight: 200,
                            fontSize: '12px',
                            fontStyle: 'italic'
                        }}>
                        {configVariable?.properties?.defaultValue?.value &&
                            ` (Defaults to: ${String(configVariable?.properties?.defaultValue?.value)})`}
                    </span>}
                    {/* A variable with no default is marked Required whatever its value, in the warning colour
                        record fields use for (Required); the warning icon shows only while the value is empty. */}
                    {isRequired && (
                        <ButtonWrapper data-testid={currentValue === '' ? 'configurable-required-missing' : 'configurable-required'}>
                            {currentValue === '' && (
                                <Button
                                    appearance="icon"
                                    buttonSx={{
                                        background: "transparent"
                                    }}
                                >
                                    <Codicon
                                        name="warning"
                                        sx={{
                                            paddingTop: '2px',
                                            color: 'var(--vscode-editorWarning-foreground)'
                                        }}
                                        iconSx={{ font: "normal normal normal 13px/1 codicon" }}
                                    />
                                </Button>
                            )}
                            <span style={{
                                color: 'var(--vscode-editorWarning-foreground)',
                                fontSize: '12px',
                                whiteSpace: 'nowrap',
                                fontWeight: 400
                            }}>
                                Required
                            </span>
                        </ButtonWrapper>
                    )}
                </div>
                {packageName === integrationCategory && (
                    <div className="action-button-container" style={{ display: 'none' }}>
                        <div style={{ display: 'flex', gap: '5px' }}>
                            <div className="edit-icon-container">
                                <Button
                                    appearance="icon"
                                    onClick={() => handleEditConfigVariableFormOpen()}
                                    tooltip="Edit Configurable Variable"
                                >
                                    <Codicon name="edit" />
                                </Button>
                            </div>
                            <div className="delete-button-container">
                                <Button
                                    appearance="icon"
                                    onClick={() => onDeleteConfigVariable(index)}
                                    tooltip="Delete Configurable Variable"
                                >
                                    <Codicon name="trash" />
                                </Button>
                            </div>
                        </div>
                    </div>
                )}
            </ConfigNameTitle>
            {getConfigurableErrorMessages(variable).map((message) => (
                <ButtonWrapper key={message} role="alert" data-testid="configurable-error" style={{ justifyContent: "flex-start", marginLeft: 0 }}>
                    <Codicon
                        name="error"
                        sx={{
                            paddingTop: '2px',
                            color: 'var(--vscode-errorForeground)'
                        }}
                        iconSx={{ font: "normal normal normal 13px/1 codicon" }}
                    />
                    <span style={{
                        color: 'var(--vscode-errorForeground)',
                        fontSize: '12px',
                        fontWeight: 400
                    }}>
                        {message}
                    </span>
                </ButtonWrapper>
            ))}
            {configVariable?.properties?.documentation?.value &&
                <div
                    style={{
                        fontSize: '13px',
                        marginBottom: '10px',
                        color: 'var(--vscode-descriptionForeground)'
                    }}
                >
                    <ReactMarkdown remarkPlugins={[remarkBreaks]}>
                        {String(configVariable?.properties?.documentation?.value)}
                    </ReactMarkdown>
                </div>
            }
            <ConfigValueField>
                {isRecordType() && <ConfigObjectEditor
                    // It reads the value only when mounted, so another environment's value needs a new editor
                    key={`${resetToken}-${activeValueKey}`}
                    fileName={fileName}
                    configValue={sanitizeConfigValue()}
                    typeValue={configVariable?.properties?.type}
                    onChange={handleRecordValueChange}
                    onGeneratingChange={(busy: boolean) => onBusyChange?.(variable, busy)}
                    onErrorChange={(error: string) => onRecordErrorChange?.(variable, error, resetToken)}
                    keptError={recordError}
                    disabled={isSaving}
                />}
                {!isRecordType() && <ValueInputWrapper>
                    <style>{`
                        vscode-text-area::part(control) {
                            padding: 5px !important;
                            min-height: 20px !important;
                        }
                        vscode-text-area[data-testid^="config-value-"]::part(label) {
                            display: none;
                        }
                    `}</style>
                    <AutoResizeTextArea
                        name={`${String(variable?.properties?.variable?.value)}-config-value`}
                        aria-label={`${String(variable?.properties?.variable?.value)} value`}
                        data-testid={`config-value-${String(variable?.properties?.variable?.value)}`}
                        growRange={VALUE_GROW_RANGE}
                        resize="none"
                        value={currentValue ? toConfigValueText(currentValue, type) : ''}
                        placeholder={getTomlPlaceholder(
                            String(configVariable?.properties?.type?.value || ''),
                            configVariable?.properties?.defaultValue?.value
                        )}
                        sx={{ width: '100%' }}
                        style={{
                            width: '100%',
                            opacity: isSaving ? 0.6 : 1
                        }}
                        disabled={isSaving}
                        onTextChange={handleTextAreaChange}
                        onKeyDown={handleTextAreaKeyDown}
                    />
                    {validationError && (
                        <div style={{
                            color: 'var(--vscode-editorError-foreground)',
                            fontSize: '12px',
                            lineHeight: '16px',
                            marginTop: '4px'
                        }}>
                            {validationError}
                        </div>
                    )}
                </ValueInputWrapper>}
            </ConfigValueField>
            {isEditConfigVariableFormOpen &&
                <EditForm
                    isOpen={isEditConfigVariableFormOpen}
                    onClose={handleFormClose}
                    onSubmit={onFormSubmit}
                    // The stored variable, not the edited one: a rename writes the value it carries to Config.toml,
                    // and a pending edit must only be written by Save Changes.
                    variable={variable}
                    title={`Edit Configurable Variable`}
                    filename={props.fileName}
                    packageName={packageName}
                    moduleName={moduleName}
                />
            }
        </Container>
    );
}

export default ConfigurableItem;
