/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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
import styled from "@emotion/styled";
import { Button, Codicon, Confirm } from "@wso2/ui-toolkit";
import { FunctionModel } from "@wso2/ballerina-core";
import { ResourceAccordion, getColorByMethod } from "./components/ResourceAccordion";
import { GROUP_ORDER, OTHER, describeA2aOperation } from "./a2aOperationNames";

const Groups = styled.div`
    padding-top: 14px;
    display: flex;
    flex-direction: column;
    gap: 18px;
`;

const GroupTitle = styled.div`
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 0 2px 6px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--vscode-descriptionForeground);
`;

const Count = styled.span`
    font-weight: 400;
    letter-spacing: 0;
`;

const DeleteButton = styled(Button)`
    margin-left: auto;
    text-transform: none;
    letter-spacing: 0;
`;

const Rows = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
`;

// The operations of a group belong together, so they are deleted together: there is no delete on a single row.
function GroupDelete(props: { group: string; count: number; shared: boolean; onConfirm: () => void }) {
    const { group, count, shared, onConfirm } = props;
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);

    return (
        <>
            <DeleteButton
                id={`bi-delete-group-${group}`}
                appearance="icon"
                tooltip={`Delete the ${group} operations`}
                onClick={(e: React.MouseEvent<HTMLElement | SVGSVGElement>) => setAnchor(e.currentTarget as HTMLElement)}
            >
                <Codicon name="trash" sx={{ width: "16px" }} />
            </DeleteButton>
            <Confirm
                isOpen={anchor !== null}
                onConfirm={(confirmed: boolean) => {
                    setAnchor(null);
                    if (confirmed) {
                        onConfirm();
                    }
                }}
                confirmText="Delete"
                message={`Are you sure you want to delete the "${group}" group (${count} ${count === 1 ? "operation" : "operations"})?${
                    shared ? " It is also deleted from the agent's other binding, since both publish one Agent Card." : ""}`}
                anchorEl={anchor}
                anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
            />
        </>
    );
}

interface A2aOperationsProps {
    handlers: FunctionModel[];
    /** `shared` is whether the agent has another service on the same listener, which the group is deleted from too. */
    onDeleteGroup: (models: FunctionModel[], group: string) => void;
    shared?: boolean;
    onImplement: (model: FunctionModel) => void;
}

export function A2aOperations(props: A2aOperationsProps) {
    const { handlers, onDeleteGroup, onImplement, shared = false } = props;
    const rows = handlers.map((model) => ({ model, ...describeA2aOperation(model.accessor?.value, model.name?.value) }));
    const groups = [...GROUP_ORDER, OTHER]
        .map((group) => ({ group, rows: rows.filter((row) => row.group === group).sort((a, b) => a.order - b.order) }))
        .filter((entry) => entry.rows.length > 0);

    return (
        <Groups>
            {groups.map(({ group, rows: inGroup }) => (
                <div key={group}>
                    <GroupTitle>
                        {group}<Count>{inGroup.length}</Count>
                        {!inGroup.some((row) => row.core) && (
                            <GroupDelete
                                group={group}
                                count={inGroup.length}
                                shared={shared}
                                onConfirm={() => onDeleteGroup(inGroup.map((row) => row.model), group)}
                            />
                        )}
                    </GroupTitle>
                    <Rows>
                        {inGroup.map(({ model, title, method, path }) => (
                            <ResourceAccordion
                                key={path + method}
                                functionModel={model}
                                method={method}
                                badgeColor={getColorByMethod(method)}
                                title={title}
                                subtitle={path}
                                goToSource={() => { }}
                                onResourceImplement={onImplement}
                            />
                        ))}
                    </Rows>
                </div>
            ))}
        </Groups>
    );
}

export default A2aOperations;
