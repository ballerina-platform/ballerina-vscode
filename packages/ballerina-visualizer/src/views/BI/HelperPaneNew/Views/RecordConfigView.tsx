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

import React, { useMemo } from "react";
import { TypeField } from "@wso2/ballerina-core";

import { MemoizedParameterBranch } from "../Components/RecordConstructView/ParameterBranch";
import { TreeFolded, TreeQuery } from "../Components/RecordConstructView/TreeRow";

interface ConfigureViewProps {
    recordModel: TypeField[];
    onModelChange: (updatedModel: TypeField[]) => void;
    /** Filter text; fields whose names, or whose nested fields' names, contain it stay listed. */
    query?: string;
}

export function RecordConfigView(props: ConfigureViewProps) {
    const { recordModel, onModelChange, query = "" } = props;
    const folded = useMemo(() => new WeakSet<TypeField>(), []);
    const root = recordModel[0];
    // The record is the value; the tree lists its fields, as the form does.
    const fields = recordModel.length === 1 && root?.typeName === "record" && root.fields?.length > 0 ? root.fields : undefined;

    const handleOnChange = () => {
        if (fields) {
            root.selected = true;
        }
        onModelChange(recordModel);
    };

    return (
        <TreeFolded.Provider value={folded}>
            <TreeQuery.Provider value={query.trim().toLowerCase()}>
                <MemoizedParameterBranch
                    key={JSON.stringify(recordModel)}
                    parameters={fields ?? recordModel}
                    depth={fields ? 2 : 1}
                    onChange={handleOnChange}
                />
            </TreeQuery.Provider>
        </TreeFolded.Provider>
    );
}
