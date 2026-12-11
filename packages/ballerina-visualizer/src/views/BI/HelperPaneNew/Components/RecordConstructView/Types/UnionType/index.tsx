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

import React, { useRef, useState, useEffect } from "react";

import { TypeField } from "@wso2/ballerina-core";

import { TypeProps } from "../../ParameterBranch";
import { ParameterBranch } from "../../ParameterBranch";
import { MemberSelect, TreeChildren, TreeRow, useTreeOpen } from "../../TreeRow";
import {
    getSelectedUnionMember,
    isRequiredParam,
    resetFieldValues,
    selectUnionMember,
    unionMemberName,
    updateFieldsSelection,
} from "../../utils";
import { holdsOwnExpression } from "../../utils/unionValue";
import { fieldKind, typeLabel } from "../../../RecordFormView/model";

export default function UnionType(props: TypeProps) {
    const { param, depth, onChange } = props;

    const requiredParam = isRequiredParam(param) && depth > 1; // Only apply required param logic after depth 1
    if (requiredParam) {
        param.selected = true;
    }
    const initSelectedMember = getSelectedUnionMember(param);

    const [paramSelected, setParamSelected] = useState(param.selected || requiredParam);
    const [selectedMemberType, setSelectedMemberType] = useState(unionMemberName(initSelectedMember));
    const [parameter, setParameter] = useState<TypeField>(initSelectedMember);
    const [open, setOpen] = useTreeOpen(param);
    const isInitialized = useRef(false);
    // A member the user picks clears the union's own expression (handleMemberType).
    const ownExpression = holdsOwnExpression(param);

    const pick = (name: string) => {
        const member = selectUnionMember(param, name);
        if (member) {
            setSelectedMemberType(name);
            setParameter(member);
        }
        return member;
    };

    // Initialize union member selection when param becomes selected
    const initializeUnionMember = () => {
        if (!param.members || param.members.length === 0) {
            return false;
        }
        if (param.members.some(member => member.selected === true) || ownExpression) {
            return true; // Already initialized
        }
        const value = param.value;
        const picked = pick(unionMemberName(initSelectedMember || param.members[0]));
        // Initializing keeps the value a member pick would clear.
        param.value = value;
        return !!picked;
    };

    // Initialize: Always ensure a member is selected if union param is selected
    useEffect(() => {
        if (isInitialized.current) {
            return;
        }
        isInitialized.current = true;
        if (paramSelected && param.members && param.members.length > 0) {
            initializeUnionMember();
        }
    }, []);

    useEffect(() => {
        // If param becomes selected but we haven't initialized the member yet
        if (param.selected && !isInitialized.current && param.members && param.members.length > 0) {
            isInitialized.current = initializeUnionMember();
        }
    }, [param.selected]);

    if (!(param.members && param.members.length > 0)) {
        return <></>;
    }

    const handleMemberType = (type: string) => {
        if (!type) {
            return;
        }
        if (!pick(type)) {
            return;
        }
        setParamSelected(true);
        onChange();
    };

    const toggleParamCheck = () => {
        const newSelectedState = !paramSelected;
        param.selected = newSelectedState;

        if (newSelectedState) {
            if (!isInitialized.current) {
                initializeUnionMember();
                isInitialized.current = true;
            }
            const value = param.value;
            pick(selectedMemberType);
            param.value = value;
        } else {
            // When unchecking, reset values and clear all member selections
            resetFieldValues(param);
            param.members.forEach((field) => {
                field.selected = false;
                if (field.fields && field.fields.length > 0) {
                    updateFieldsSelection(field.fields, false);
                }
            });
        }

        setParamSelected(newSelectedState);
        onChange();
    };

    // A set of constants is one value, picked in the form; other unions pick a member here.
    const isChoice = fieldKind(param) === "choice";
    const type = isChoice || param.members.length < 2 ? typeLabel(param) : (
        <MemberSelect
            aria-label={`${param.name} Type`}
            value={selectedMemberType}
            onChange={(event) => handleMemberType(event.target.value)}
            data-testid="arg-dropdown"
        >
            {param.members.map((member, index) => (
                <option key={index} value={unionMemberName(member)}>{typeLabel(member)}</option>
            ))}
        </MemberSelect>
    );
    // A record member's fields hang off the union itself.
    const children = isChoice || !parameter || ownExpression ? [] :
        parameter.typeName === "record" ? parameter.fields ?? [] : [parameter];
    const hasChildren = children.length > 0;

    return (
        <div data-testid="union-arg">
            <TreeRow
                param={param}
                checked={paramSelected}
                required={requiredParam}
                onToggle={toggleParamCheck}
                type={type}
                open={hasChildren ? paramSelected && open : undefined}
                onOpen={(next) => paramSelected ? setOpen(next) : toggleParamCheck()}
                checkTestId="arg-check"
            />
            {paramSelected && open && hasChildren && (
                <TreeChildren>
                    <ParameterBranch parameters={children} depth={depth + 1} onChange={onChange} />
                </TreeChildren>
            )}
        </div>
    );
}

export const getUnionParamName = unionMemberName;
