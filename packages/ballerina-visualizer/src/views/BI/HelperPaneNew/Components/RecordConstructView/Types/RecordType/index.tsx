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

import React, { useState } from "react";

import { TypeProps } from "../../ParameterBranch";
import { MemoizedParameterBranch } from "../../ParameterBranch";
import { TreeChildren, TreeRow, useTreeOpen } from "../../TreeRow";
import { isRequiredParam, updateFieldsSelection, resetFieldValues } from "../../utils";
import { holdsOwnExpression } from "../../utils/unionValue";
import { typeLabel } from "../../../RecordFormView/model";

export default function RecordType(props: TypeProps) {
    const { param, depth, onChange } = props;
    const requiredParam = isRequiredParam(param) && depth > 1; // Only apply required param logic after depth 1
    if (requiredParam) {
        param.selected = true;
    }

    const [paramSelected, setParamSelected] = useState(param.selected || requiredParam);
    const [open, setOpen] = useTreeOpen(param);
    const hasFields = param.fields?.length > 0 && !holdsOwnExpression(param);

    const toggleParamCheck = () => {
        if (!requiredParam) {
            const newSelectedState = !paramSelected;
            param.selected = newSelectedState;

            // When unchecking, reset the field values
            if (!newSelectedState) {
                resetFieldValues(param);
            }

            // If the record has fields, update their selection state
            if (hasFields) {
                updateFieldsSelection(param.fields, newSelectedState);
            }

            setParamSelected(newSelectedState);
            onChange();
        }
    };

    return (
        <>
            <TreeRow
                param={param}
                checked={paramSelected}
                required={requiredParam}
                onToggle={toggleParamCheck}
                type={typeLabel(param)}
                open={hasFields ? paramSelected && open : undefined}
                onOpen={(next) => paramSelected ? setOpen(next) : toggleParamCheck()}
            />
            {paramSelected && open && hasFields && (
                <TreeChildren>
                    <MemoizedParameterBranch parameters={param.fields} depth={depth + 1} onChange={onChange} />
                </TreeChildren>
            )}
        </>
    );
}
