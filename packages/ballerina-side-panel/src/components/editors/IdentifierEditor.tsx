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

import React, { useCallback, useState, useRef } from "react";
import { FormField } from "../Form/types";
import { Button, ErrorBanner, TextField, Typography, Icon, ProgressRing, ThemeColors } from "@wso2/ui-toolkit";
import { useFormContext } from "../../context";
import styled from "@emotion/styled";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { debounce } from "lodash";
import { AssistSlot } from "./FieldAssist/AssistSlot";
import { toSourceIdentifier } from "@wso2/ballerina-core";
import { buildRequiredRule, fetchIdentifierDiagnostics, getFriendlyIdentifierMessage, getPropertyFromFormField, requiresSourceFormName, toEditableName } from "./utils";
import { buildValidate } from "../Form/validationRules";
import { renameEditsFromTextEdits } from "./identifierRenames";
import { FieldTypeChip } from "./FieldTypeChip";

const EditRow = styled.div`
    display: flex;
    gap: 8px;
    align-items: flex-start;
    width: 100%;
`;

const InputWrapper = styled.div`
    position: relative;
    width: 100%;
    display: flex;
    gap: 8px;
    align-items: flex-start;
`;

const TextFieldWrapper = styled.div`
    flex: 1;
`;

// Centred on the input row, which is the bottom of the field once its label and description stack above it; errors render below the row.
const EditButton = styled(Button)`
    align-self: flex-end;
    display: flex;
    align-items: center;
    min-height: calc(var(--input-height) * 1px);
`;

const ButtonGroup = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
    align-self: flex-end;
    height: calc(var(--input-height) * 1px);
`;

const StyledButton = styled(Button)`
    font-size: 14px;
`;

const WarningText = styled(Typography)`
    color: var(--vscode-textLink-foreground);
    font-size: 12px;
    margin-top: 4px;
`;

const EditableRow = styled.div`
    display: flex;
    align-items: flex-start;
    width: 100%;
    flex-direction: column;
`;

export namespace S {
    export const Container = styled.div({
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        fontFamily: 'var(--font-family)',
    });

    export const TitleContainer = styled.div`
        display: flex;
        align-items: center;
        gap: 8px;
    `;

    export const LabelContainer = styled.div({
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
    });

    export const HeaderContainer = styled.div({
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        marginBottom: '4px',
    });

    export const Header = styled.div({
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
    });

    export const Label = styled.label`
        color: var(--vscode-foreground);
        font-family: GilmerMedium;
        font-size: 14px;
        line-height: 1.4;
    `;

    export const Description = styled.div`
        color: var(--vscode-descriptionForeground);
        font-family: GilmerRegular;
        font-size: 12px;
        line-height: 1.4;
    `;
}

interface IdentifierEditorProps {
    field: FormField;
    handleOnFieldFocus?: (key: string) => void;
    autoFocus?: boolean;
    showWarning?: boolean;
    onEditingStateChange?: (isEditing: boolean) => void;
}

export function IdentifierEditor(props: IdentifierEditorProps) {
    const { field, handleOnFieldFocus, autoFocus, showWarning, onEditingStateChange } = props;
    const { form, nodeInfo, renameLog } = useFormContext();
    const { rpcClient } = useRpcContext();
    const { register, setValue, getValues } = form;
    const [isEditing, setIsEditing] = useState(false);
    // A name whose writer does not escape it is shown as written and checked strictly
    const sourceForm = requiresSourceFormName(field, nodeInfo?.kind);
    // The name is edited plain (issue-number); the form keeps the source form (issue\-number) the source has
    const [tempValue, setTempValue] = useState(String(toEditableName(String(field.value || ""), sourceForm)));
    const [identifierErrorMsg, setIdentifierErrorMsg] = useState<string>(field.diagnostics?.map((diagnostic) => getFriendlyIdentifierMessage(diagnostic.message, field.label)).join("\n"));
    const [isIdentifierValid, setIsIdentifierValid] = useState<boolean>(true);
    const [isSaving, setIsSaving] = useState(false);
    const saveButtonClicked = useRef(false);

    const errorMsg = field.diagnostics?.map((diagnostic) => getFriendlyIdentifierMessage(diagnostic.message, field.label)).join("\n");

    // A rename rewrites every reference, so a proposed name waits in the field for its own Save.
    const stageRename = (name: string) => {
        setTempValue(name);
        saveButtonClicked.current = false;
        setIsEditing(true);
        onEditingStateChange?.(true);
    };

    const startEditing = () => stageRename(String(toEditableName(String(getValues(field.key) || field.value || ""), sourceForm)));

    const cancelEditing = () => {
        if (typeof field.value === 'string' && !saveButtonClicked.current) {
            validateIdentifierName(field.value);
        }
        setTempValue("");
        saveButtonClicked.current = false;
        setIsEditing(false);
        onEditingStateChange?.(false);
    };

    const saveEdit = async () => {
        saveButtonClicked.current = true;
        if (!tempValue || tempValue === toEditableName(String(field.value ?? ""), sourceForm)) {
            cancelEditing();
            return;
        }

        setIsSaving(true);
        // The range was read when the form loaded; an earlier rename on the same line (the
        // function's name, or a parameter before this one) has since moved the identifier.
        const lineRange = renameLog?.current(field.lineRange) ?? field.lineRange;
        // The source still has the old name: keep editing rather than show, log or keep (on
        // cancel) a name the source does not have.
        const failRename = (reason = "") => {
            saveButtonClicked.current = false;
            setIdentifierErrorMsg(`Could not rename ${field.label ?? "the identifier"}.${reason}`);
        };
        // An earlier rename changed the source in a way the form could not follow, so the range may now be on
        // another identifier: renaming there could rename the wrong one.
        if (renameLog && !renameLog.isTrusted(field.lineRange)) {
            failRename(" The source changed after the form was opened; reopen the form to rename it.");
            setIsSaving(false);
            return;
        }
        // Another identifier's rename is still being applied: until its edits are known, this range may be where
        // the identifier was before it, so renaming there could rename another one across the project.
        if (renameLog?.isRenaming()) {
            failRename(" Another rename is still being applied; try again once it is done.");
            setIsSaving(false);
            return;
        }
        // The rename takes its place in the log before the source changes: a host that reads the source
        // again while it is in flight passes a range the rename has already moved.
        const slot = renameLog?.begin() ?? -1;
        // How the rename ended, for a slot not completed with its edits: nothing changed (the LS found nothing to
        // rename), or the source may have changed in ways the form cannot follow (an error after the edit was
        // applied, or a rename that came back with no edits to follow).
        let sourceUnchanged = false;
        try {
            const response = await rpcClient.getBIDiagramRpcClient().renameIdentifier({
                fileName: lineRange?.fileName,
                position: {
                    line: lineRange?.startLine?.line,
                    character: lineRange?.startLine?.offset
                },
                newName: String(tempValue)
            });
            // The LS found nothing to rename.
            if (!response?.renamed) {
                sourceUnchanged = true;
                failRename();
                return;
            }
            // The extension host writes every rename through toSourceIdentifier; keep the form value in step with it
            const sourceName = toSourceIdentifier(String(tempValue));
            // The rename's edits move every range the form read before it, references on the same line and
            // lines the formatting joined or split included. Without them, fall back to the one edit at the
            // identifier. Either way, edits the host says leave out some of what changed (the LS's alone, without
            // the formatting) make those ranges untrusted.
            const exact = response.exact !== false;
            const edits = renameEditsFromTextEdits(lineRange?.fileName, response.textEdits);
            if (edits.length > 0) {
                renameLog?.complete(slot, edits, exact);
            } else if (lineRange?.startLine && typeof field.value === "string") {
                // Both names as the source has them (issue\-number), so the shift matches the edit
                renameLog?.complete(slot, {
                    fileName: lineRange.fileName,
                    line: lineRange.startLine.line,
                    offset: lineRange.startLine.offset,
                    delta: sourceName.length - field.value.length
                }, exact);
            }

            setValue(field.key, sourceName);
            field.value = sourceName;
            setIsEditing(false);
            onEditingStateChange?.(false);
        } catch (error) {
            console.error('Error renaming identifier:', error);
            failRename();
        } finally {
            // Every begun rename completes, so the next one may start. One that may have changed the source without
            // saying how leaves the form's ranges untrusted until it is opened again.
            if (renameLog?.isPending(slot)) {
                renameLog.complete(slot, [], sourceUnchanged);
            }
            setIsSaving(false);
        }
    };

    const validateIdentifierName = useCallback(debounce(async (value: string) => {
        if (saveButtonClicked.current || !isEditing) {
            return;
        }

        // Rules the form attaches to the field (e.g. the GraphQL name rule) run before the language server check
        const localError = Object.values(buildValidate(field))
            .map((check) => check(value))
            .find((result): result is string => typeof result === "string");
        if (localError) {
            setIdentifierErrorMsg(localError);
            setIsIdentifierValid(false);
            return;
        }

        const lineRange = renameLog?.current(field.lineRange) ?? field.lineRange;
        const { first } = await fetchIdentifierDiagnostics(rpcClient, {
            filePath: lineRange?.fileName,
            startLine: {
                line: lineRange?.startLine?.line,
                offset: lineRange?.startLine?.offset
            },
            value,
            property: getPropertyFromFormField(field),
            codedata: field.codedata,
            label: field.label,
            nodeKind: nodeInfo?.kind,
            sourceForm,
        });

        if (first) {
            setIdentifierErrorMsg(first.message);
            setIsIdentifierValid(false);
        } else {
            setIdentifierErrorMsg("");
            setIsIdentifierValid(true);
        }
    }, 250), [rpcClient, field, isEditing, nodeInfo?.kind, sourceForm, renameLog]);

    const handleOnBlur = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!saveButtonClicked.current) {
            validateIdentifierName(e.target.value);
        }
    }

    const handleOnFocus = (e: React.ChangeEvent<HTMLInputElement>) => {
        validateIdentifierName(e.target.value);
    }

    const handleOnChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setTempValue(e.target.value);
        validateIdentifierName(e.target.value);
    }


    return (
        <>
            <AssistSlot field={field} kind="IDENTIFIER" onApply={stageRename} />
            {!field.editable && !isEditing && (
                <EditableRow>
                    <InputWrapper>
                        <TextFieldWrapper>
                            <TextField
                                id={field.key}
                                name={field.key}
                                {...register(field.key, {
                                    required: buildRequiredRule({ isRequired: !field.optional, label: field.label }),
                                    value: field.value
                                })}
                                label={field.label}
                                labelAdornment={<FieldTypeChip types={field.types} />}
                                required={!field.optional}
                                description={field.documentation}
                                placeholder={field.placeholder}
                                readOnly={!field.editable}
                                value={String(toEditableName(String(getValues(field.key) ?? field.value ?? ""), sourceForm))}
                                onFocus={() => handleOnFieldFocus?.(field.key)}
                                autoFocus={autoFocus}
                            />
                        </TextFieldWrapper>
                        <EditButton appearance="icon" onClick={startEditing} tooltip="Rename" data-testid={`${field.key}-rename`}>
                            <Icon name="bi-edit" sx={{ width: 18, height: 18, fontSize: 18 }} />
                        </EditButton>
                    </InputWrapper>
                    {errorMsg && <ErrorBanner errorMsg={errorMsg} />}
                </EditableRow>
            )}
            {isEditing && (
                <>
                    <EditableRow>
                        <EditRow>
                            <TextFieldWrapper>
                                <TextField
                                    id={field.key}
                                    data-testid={`${field.key}-rename-input`}
                                    label={field.label}
                                    labelAdornment={<FieldTypeChip types={field.types} />}
                                    value={tempValue}
                                    onChange={(e) => handleOnChange(e)}
                                    description={field.documentation}
                                    required={!field.optional}
                                    placeholder={field.placeholder}
                                    onBlur={(e) => handleOnBlur(e)}
                                    onFocus={(e) => handleOnFocus(e)}
                                    autoFocus
                                />
                            </TextFieldWrapper>
                            <ButtonGroup>
                                <StyledButton
                                    appearance="secondary"
                                    onClick={cancelEditing}
                                    disabled={isSaving}
                                >
                                    Cancel
                                </StyledButton>
                                <StyledButton
                                    appearance="primary"
                                    data-testid={`${field.key}-rename-save`}
                                    onClick={saveEdit}
                                    disabled={!tempValue || !isIdentifierValid || isSaving}
                                >
                                    {isSaving ? <Typography variant="progress">Saving...</Typography> : "Save"}
                                </StyledButton>
                            </ButtonGroup>
                        </EditRow>
                        {identifierErrorMsg && <ErrorBanner errorMsg={identifierErrorMsg} />}

                        <WarningText variant="body3">
                            Note: Renaming will update all references across the project
                        </WarningText>
                    </EditableRow>
                </>
            )}
        </>
    );
}
