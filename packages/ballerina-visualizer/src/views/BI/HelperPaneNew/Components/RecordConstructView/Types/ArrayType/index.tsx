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

import React, { useCallback, useRef, useState } from "react";

import { TypeField } from "@wso2/ballerina-core";

import { TypeProps } from "../../ParameterBranch";
import { MemoizedParameterBranch } from "../../ParameterBranch";
import { MemberSelect, TreeAdd, TreeChildren, TreeItem, TreeRow, useTreeOpen } from "../../TreeRow";
import { isRequiredParam, resetFieldValues, getUnionFormFieldName, cloneElement } from "../../utils";
import { isNil, resolveUnion } from "../../../RecordFormView/model";
import { typeTitle } from "../../../RecordFormView/changes";

interface ElementEntry {
    id: number;
    field: TypeField;
}

function getElementDisplayName(type: TypeField | undefined): string {
    if (!type) return "unknown";
    if (type.typeName === "array" && type.memberType) {
        return getElementDisplayName(type.memberType) + "[]";
    }
    if ((type.typeName === "union" || type.typeName === "enum")
            && (type.members?.length ?? 0) > 0) {
        // An item that can be nil offers None in its picker; the type names what else it holds.
        const names = type.members!.filter((m) => !isNil(m)).map(m => m.typeInfo?.name || m.name || m.typeName);
        return names.length > 1 ? `(${names.join("|")})` : names[0] ?? "unknown";
    }
    return type.typeInfo?.name || type.typeName || "unknown";
}

export default function ArrayType(props: TypeProps & { bodyOnly?: boolean }) {
    const { param, depth, onChange, bodyOnly } = props;

    const requiredParam = isRequiredParam(param) && depth > 1;
    if (requiredParam) {
        param.selected = true;
    }

    const [paramSelected, setParamSelected] = useState(param.selected || requiredParam);
    const [open, setOpen] = useTreeOpen(param);
    const memberType = param.memberType;
    const elementTypeName = getElementDisplayName(memberType);
    const isUnionElement = memberType?.typeName === "union" || memberType?.typeName === "enum";
    const unionMembers = isUnionElement ? memberType?.members : undefined;

    // For union arrays, track which union member is selected for the next "Add"
    const [selectedUnionMember, setSelectedUnionMember] = useState<string>(
        () => unionMembers?.[0] ? getUnionFormFieldName(unionMembers[0]) : ""
    );

    const nextId = useRef(param.elements?.length ?? 0);
    const [elements, setElements] = useState<ElementEntry[]>(() =>
        (param.elements ?? []).map((field, i) => ({ id: i, field }))
    );
    const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set(
        (param.elements ?? []).map((_, i) => i)
    ));

    const syncToParam = useCallback((newElements: ElementEntry[]) => {
        param.elements = newElements.map(e => e.field);
        // A required list emptied stays in the record as []: left out, the record is missing it.
        param.selected = newElements.length > 0 || isRequiredParam(param);
        setParamSelected(param.selected);
    }, [param]);

    const handleAddElement = () => {
        if (!memberType) return;

        let newElement: TypeField;
        if (isUnionElement && unionMembers) {
            const member = unionMembers.find(m => getUnionFormFieldName(m) === selectedUnionMember)
                || unionMembers[0];
            // An enum or a set of constants is added whole with the name picked, so it writes and offers that name.
            const isChoice = resolveUnion(memberType) === memberType;
            newElement = cloneElement(isChoice ? memberType : member);
            if (isChoice) {
                newElement.members.forEach((m, i) => { m.selected = unionMembers[i] === member; });
            }
        } else {
            newElement = cloneElement(memberType);
        }

        const id = nextId.current++;
        const newElements = [...elements, { id, field: newElement }];
        setElements(newElements);
        setExpandedIds(prev => new Set(prev).add(id));
        syncToParam(newElements);
        onChange();
    };

    const handleRemoveElement = (id: number) => {
        const newElements = elements.filter(e => e.id !== id);
        setElements(newElements);
        setExpandedIds(prev => {
            const next = new Set(prev);
            next.delete(id);
            return next;
        });
        syncToParam(newElements);
        onChange();
    };

    const toggleExpand = (id: number) => {
        setExpandedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const toggleParamCheck = () => {
        if (requiredParam) return;
        const newSelectedState = !paramSelected;
        param.selected = newSelectedState;
        if (!newSelectedState) {
            resetFieldValues(param);
            setElements([]);
            param.elements = [];
        }
        setParamSelected(newSelectedState);
        onChange();
    };

    if (!memberType) {
        return <></>;
    }

    const renderElement = ({ id, field: element }: ElementEntry, index: number) => {
        const isRecordElement = element.typeName === "record" && (element.fields?.length ?? 0) > 0;
        const isNestedArray = element.typeName === "array" && element.memberType;
        const isExpandable = isRecordElement || isNestedArray || element.typeName === "inclusion";
        const expanded = expandedIds.has(id);
        return (
            <React.Fragment key={id}>
                <TreeItem
                    label={`Item ${index + 1}`}
                    type={getElementDisplayName(element)}
                    onRemove={() => handleRemoveElement(id)}
                    open={isExpandable ? expanded : undefined}
                    onOpen={() => toggleExpand(id)}
                />
                {expanded && isRecordElement && (
                    <TreeChildren>
                        <MemoizedParameterBranch parameters={element.fields} depth={depth + 1} onChange={onChange} />
                    </TreeChildren>
                )}
                {expanded && isNestedArray && (
                    <ArrayType param={element} depth={depth + 1} onChange={onChange} bodyOnly />
                )}
                {expanded && isExpandable && !isRecordElement && !isNestedArray && (
                    <TreeChildren>
                        <MemoizedParameterBranch parameters={[element]} depth={depth + 1} onChange={onChange} />
                    </TreeChildren>
                )}
            </React.Fragment>
        );
    };

    const renderBody = () => (
        <TreeChildren>
            {elements.map(renderElement)}
            <TreeAdd label={isUnionElement ? "Add" : `Add ${elementTypeName}`} onAdd={handleAddElement}>
                {isUnionElement && unionMembers && (
                    <MemberSelect
                        aria-label="Item Type"
                        value={selectedUnionMember}
                        onChange={(event) => setSelectedUnionMember(event.target.value)}
                    >
                        {unionMembers.map((m, i) => (
                            <option key={i} value={getUnionFormFieldName(m)}>{typeTitle(m)}</option>
                        ))}
                    </MemberSelect>
                )}
            </TreeAdd>
        </TreeChildren>
    );

    // When rendered as a nested array element, skip the header (checkbox + label)
    if (bodyOnly) {
        return renderBody();
    }

    return (
        <>
            <TreeRow
                param={param}
                checked={paramSelected}
                required={requiredParam}
                onToggle={toggleParamCheck}
                type={`${elementTypeName}[]`}
                open={paramSelected && open}
                onOpen={(next) => paramSelected ? setOpen(next) : toggleParamCheck()}
            />
            {paramSelected && open && renderBody()}
        </>
    );
}
