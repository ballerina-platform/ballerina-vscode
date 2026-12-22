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
import { ParameterBranch } from "../../ParameterBranch";
import { TreeChildren, TreeRow, useTreeOpen } from "../../TreeRow";
import { isAllDefaultableFields, isRequiredParam, updateFieldsSelection, resetFieldValues } from "../../utils";

export default function InclusionType(props: TypeProps) {
    const { param, depth, onChange } = props;

    const requiredParam = isRequiredParam(param) && depth > 1; // Only apply required param logic after depth 1
    const isAllIncludedParamDefaultable = isAllDefaultableFields(param.inclusionType?.fields);
    if (requiredParam && !isAllIncludedParamDefaultable) {
        param.selected = true;
    }

    const [paramSelected, setParamSelected] = useState(
        param.selected || (requiredParam && !isAllIncludedParamDefaultable)
    );
    const [open, setOpen] = useTreeOpen(param);
    const hasFields = param.inclusionType?.fields?.length > 0;

    const toggleParamCheck = () => {
        const newSelectedState = !paramSelected;
        param.selected = newSelectedState;
        param.inclusionType.selected = newSelectedState;

        // When unchecking, reset the field values
        if (!newSelectedState) {
            resetFieldValues(param);
        }

        if (hasFields) {
            updateFieldsSelection(param.inclusionType.fields, newSelectedState);
        }
        setParamSelected(newSelectedState);
        onChange();
    };

    const handleOnChange = () => {
        param.selected = param.inclusionType.selected;
        onChange();
    };

    return (
        <>
            <TreeRow
                param={param}
                checked={paramSelected}
                required={requiredParam && !isAllIncludedParamDefaultable}
                onToggle={toggleParamCheck}
                type={param.inclusionType?.typeInfo && `*${param.inclusionType.typeInfo.name}`}
                open={hasFields ? paramSelected && open : undefined}
                onOpen={(next) => paramSelected ? setOpen(next) : toggleParamCheck()}
            />
            {paramSelected && open && hasFields && (
                <TreeChildren>
                    <ParameterBranch parameters={param.inclusionType.fields} depth={depth + 1} onChange={handleOnChange} />
                </TreeChildren>
            )}
        </>
    );
}
