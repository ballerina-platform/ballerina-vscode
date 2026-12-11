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
import React, { useContext } from "react";

import { TypeField } from "@wso2/ballerina-core";

import { isModelProviderField, isOptionalParam, isPromptField, isRequiredParam } from "./utils";
import { matchesQuery, TreeQuery } from "./TreeRow";

import * as Types from "./Types";
import PromptType from "./Types/PromptType";
import ModelProviderType from "./Types/ModelProviderType";

export interface ParameterBranchProps {
    parameters: TypeField[];
    depth: number;
    onChange: () => void;
}

export interface TypeProps {
    param: TypeField;
    depth: number;
    onChange: () => void;
}

function typeComponent(param: TypeField): React.ComponentType<TypeProps> {
    if (isPromptField(param)) {
        return PromptType;
    }
    if (isModelProviderField(param)) {
        return ModelProviderType;
    }
    return (Types as any)[param.typeName] ?? Types.custom;
}

export function ParameterBranch(props: ParameterBranchProps) {
    const { parameters, depth, onChange } = props;
    const query = useContext(TreeQuery);
    const shown = (parameters ?? []).filter((param) => matchesQuery(param, query));
    // Required fields first, then defaultable, then optional ones.
    const rank = (param: TypeField) => isRequiredParam(param) ? 0 : isOptionalParam(param) ? 2 : 1;
    const ordered = [0, 1, 2].flatMap((tier) => shown.filter((param) => rank(param) === tier));

    return (
        <div data-testid="parameter-branch" style={{ display: "flex", flexDirection: "column", gap: "1px" }}>
            {ordered.map((param) => {
                const TypeComponent = typeComponent(param);
                return <TypeComponent key={parameters.indexOf(param)} param={param} depth={depth} onChange={onChange} />;
            })}
        </div>
    );
}

export const MemoizedParameterBranch = React.memo(ParameterBranch);
