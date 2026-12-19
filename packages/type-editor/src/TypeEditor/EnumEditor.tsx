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

import React, { useState, useEffect, useMemo } from "react";
import { TextField, Button, Codicon } from "@wso2/ui-toolkit";
import styled from "@emotion/styled";
import { Type, Member } from "@wso2/ballerina-core";
import { IdentifierField } from "./IdentifierField";
import {
    duplicateErrorDisplay,
    duplicateNameMessage,
    duplicateNameErrorProps,
    findDuplicateGroups,
    findDuplicateNames,
    identifierKey,
    indexAfterDelete,
    nextActiveIndex,
    withoutIndex
} from "./TypeUtil";
import { useActiveRow } from "./useActiveRow";

namespace S {
    export const Container = styled.div`
        display: flex;
        flex-direction: column;
    `;

    export const MemberRow = styled.div`
        display: flex;
        gap: 8px;
        justify-content: flex-start;
        margin-bottom: 8px;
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

    export const AddButton = styled(Button)`
        margin-top: 8px;
    `;

    export const DeleteButton = styled(Button)`
        min-width: 32px;
        height: 32px;
        padding: 0;
    `;

    export const ExpandIconButton = styled(Button)`
        padding: 4px;
        &:hover {
            background: transparent;
        }
    `;

    export const ConstantExpressionContainer = styled.div`
        display: flex;
        flex-direction: column;
        gap: 8px;
        border: 1px solid var(--vscode-welcomePage-tileBorder);
        margin-left: 25px;
        margin-bottom: 10px;
        padding: 8px;
        border-radius: 4px;
    `;

    export const ValidationMessage = styled.div`
        color: var(--vscode-errorForeground);
        font-size: 12px;
        margin-top: 8px;
    `;
}

interface EnumEditorProps {
    type: Type;
    onChange: (type: Type) => void;
    onValidationError?: (isError: boolean) => void;
}

export function EnumEditor({ type, onChange, onValidationError }: EnumEditorProps) {
    const [expandedFunctions, setExpandedFunctions] = useState<number[]>([]);
    const [notEnoughMembers, setNotEnoughMembers] = useState<boolean>(false);
    const [fieldValidationErrors, setFieldValidationErrors] = useState<boolean[]>([]);
    // The member being edited: the last member whose name took focus or was changed while it clashed. Every member in
    // a clash is outlined; each clash shows its message under this member if it is in the clash, otherwise under the
    // clash's first member, and on hover on the others.
    const [activeIndex, setActiveIndex] = useActiveRow(type.name);

    // Initialize with at least one member if none exist
    useEffect(() => {
        let shouldUpdateType = false;
        let updatedMembers: Member[] = [...(type.members || [])];

        if (!type.members || type.members.length < 1) {
            shouldUpdateType = true;

            updatedMembers.push({
                kind: "ENUM_MEMBER",
                name: "",
                type: "string",
                refs: []
            });
        }

        // Update the validation state
        setNotEnoughMembers(updatedMembers.length < 1);

        // Only update the type if we made changes
        if (shouldUpdateType) {
            onChange({
                ...type,
                members: updatedMembers
            });
        }
    }, [type.members?.length]);

    // Validate that there is at least one member
    const validateMemberCount = (count: number) => {
        setNotEnoughMembers(count < 1);
    };

    const onFieldValidation = (index: number, hasError: boolean) => {
        setFieldValidationErrors(prev => {
            if (prev[index] === hasError) {
                return prev;
            }
            const next = [...prev];
            next[index] = hasError;
            return next;
        });
    };

    // Two members with one name do not compile. Worked out from the members on every change, so it holds as soon as
    // a name is typed and after a member is deleted.
    const duplicateMemberGroups = useMemo(
        () => findDuplicateGroups((type.members ?? []).map((member) => member.name), identifierKey),
        [type.members]
    );
    const duplicateMemberIndexes = useMemo(() => new Set(duplicateMemberGroups.flat()), [duplicateMemberGroups]);
    const hasDuplicateMembers = duplicateMemberGroups.length > 0;
    const duplicateDisplay = useMemo(
        () => duplicateErrorDisplay(duplicateMemberGroups, activeIndex),
        [duplicateMemberGroups, activeIndex]
    );

    // Combine all validation errors and notify parent, from one place so no error is reported from stale state
    useEffect(() => {
        const hasFieldErrors = fieldValidationErrors.some(error => error);
        onValidationError?.(notEnoughMembers || hasFieldErrors || hasDuplicateMembers);
    }, [fieldValidationErrors, notEnoughMembers, hasDuplicateMembers, onValidationError]);

    const toggleFunctionExpand = (index: number) => {
        setExpandedFunctions(prev =>
            prev.includes(index)
                ? prev.filter(i => i !== index)
                : [...prev, index]
        );
    };

    const addMember = () => {
        const newMember: Member = {
            kind: "ENUM_MEMBER",
            name: "",
            type: "string",
            refs: []
        };

        const updatedMembers = [...type.members, newMember];
        onChange({
            ...type,
            members: updatedMembers
        });

        validateMemberCount(updatedMembers.length);
    };

    const updateMember = (index: number, name: string) => {
        const updatedMembers = [...type.members];
        updatedMembers[index] = {
            ...updatedMembers[index],
            name
        };
        const duplicates = findDuplicateNames(updatedMembers.map((member) => member.name));
        setActiveIndex(prev => nextActiveIndex(prev, index, duplicates));

        onChange({
            ...type,
            members: updatedMembers
        });
    };

    const deleteMember = (index: number) => {
        const updatedMembers = type.members.filter((_, i) => i !== index);
        // The members after it move up; drop the deleted member's entry so its error does not land on the one below.
        setFieldValidationErrors(prev => withoutIndex(prev, index));
        setActiveIndex(prev => indexAfterDelete(prev, index));
        onChange({
            ...type,
            members: updatedMembers
        });

        validateMemberCount(updatedMembers.length);
    };

    const handleMemberDefaultValueChange = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
        const updatedMembers = [...type.members];
        updatedMembers[index] = {
            ...updatedMembers[index],
            defaultValue: e.target.value
        };

        onChange({
            ...type,
            members: updatedMembers
        });
    };


    return (
        <S.Container>
            <S.Header>
                <S.SectionTitle>Members</S.SectionTitle>
                <div style={{ display: 'flex', gap: '8px' }} data-testid="add-member-button">
                    <Button appearance="icon" onClick={addMember} tooltip='Add Member'>
                        <Codicon name="add" />
                    </Button>
                </div>
            </S.Header>
            {type.members.map((member, index) => (
                <>
                    <S.MemberRow>
                        <S.ExpandIconButton
                            appearance="icon"
                            onClick={() => toggleFunctionExpand(index)}
                        >
                            <Codicon name={expandedFunctions.includes(index) ? "chevron-down" : "chevron-right"} />
                        </S.ExpandIconButton>
                        <div style={{ flexGrow: 1 }}>
                            <IdentifierField
                                value={member.name}
                                onChange={(value) => updateMember(index, value)}
                                placeholder="Enum member name"
                                rootType={type}
                                autoFocus={true}
                                onValidationError={(hasError) => onFieldValidation(index, hasError)}
                                onFocus={() => setActiveIndex(prev => nextActiveIndex(prev, index, duplicateMemberIndexes))}
                                {...duplicateNameErrorProps(
                                    duplicateDisplay.has(index)
                                        ? duplicateNameMessage("Member", member.name, "enum")
                                        : undefined,
                                    duplicateDisplay.get(index)
                                )}
                            />
                        </div>
                        <Button
                            appearance="icon"
                            data-testid={`delete-member-${index}`}
                            onClick={() => deleteMember(index)}
                            disabled={type.members.length <= 1}
                            tooltip={type.members.length <= 1 ? "Enum must have at least one member" : "Remove member"}

                        >
                            <Codicon
                                name="trash"
                                sx={{
                                    cursor: type.members.length <= 1 ? "not-allowed" : "pointer"
                                }}
                            />
                        </Button>
                    </S.MemberRow>
                    {expandedFunctions.includes(index) && (
                        <S.ConstantExpressionContainer>
                            <TextField
                                label='Constant Expression'
                                value={member.defaultValue}
                                onChange={(e) => handleMemberDefaultValueChange(index, e)}
                                style={{ width: '180px' }}
                            />
                        </S.ConstantExpressionContainer>
                    )}
                </>
            ))}
            {notEnoughMembers && type.members.length < 1 && (
                <S.ValidationMessage>
                    Enum type must have at least one member
                </S.ValidationMessage>
            )}
        </S.Container>
    );
} 
