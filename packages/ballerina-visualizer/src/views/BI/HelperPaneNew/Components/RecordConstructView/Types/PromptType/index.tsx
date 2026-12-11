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

import { Codicon, LinkButton, Typography } from "@wso2/ui-toolkit";

import { TypeProps } from "../../ParameterBranch";
import { usePromptFieldEditor } from "../../PromptFieldEditorContext";
import { TreeChildren, TreeRow } from "../../TreeRow";
import { isRequiredParam, resetFieldValues } from "../../utils";

export default function PromptType(props: TypeProps) {
    const { param, onChange } = props;
    const promptEditor = usePromptFieldEditor();
    const requiredParam = isRequiredParam(param);
    if (requiredParam) {
        param.selected = true;
    }

    const [paramSelected, setParamSelected] = useState<boolean>(param.selected || requiredParam);

    const toggleParamCheck = () => {
        if (!requiredParam) {
            const newSelectedState = !paramSelected;
            param.selected = newSelectedState;
            if (!newSelectedState) {
                resetFieldValues(param);
            }
            setParamSelected(newSelectedState);
            onChange();
        }
    };

    return (
        <>
            <TreeRow param={param} checked={paramSelected} required={requiredParam} onToggle={toggleParamCheck} type="ai:Prompt" />
            {paramSelected && promptEditor && (
                <TreeChildren>
                    <LinkButton
                        sx={{ padding: "4px 6px", gap: "4px" }}
                        onClick={() => promptEditor.openPromptEditor(param, onChange)}
                    >
                        <Codicon name="edit" iconSx={{ fontSize: "13px" }} />
                        <Typography variant="body3">Open in Prompt Editor</Typography>
                    </LinkButton>
                </TreeChildren>
            )}
        </>
    );
}
