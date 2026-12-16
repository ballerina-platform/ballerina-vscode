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

import React, { useContext, useEffect, useId, useRef, useState } from 'react';
import { DiagramEngine, PortModel } from '@projectstorm/react-diagrams';
import {
    Member,
    GRAPHQL_ERROR_SUFFIX,
    TypeFunctionModel,
    describeGraphqlResolverError,
    formatGraphqlFieldDefinition,
    formatInlineGraphqlArgs,
    toGraphqlArgs,
    toGraphqlName,
} from '@wso2/ballerina-core';
import { EntityModel } from '../EntityModel';
import { EntityPortWidget } from '../../EntityPort/EntityPortWidget';

import { Tooltip } from '@wso2/ui-toolkit';
import {
    AttributeContainer,
    AttributeName,
    AttributeType,
    GraphqlArgs,
    GraphqlDefinition,
    GraphqlErrorNote,
    GraphqlErrorSuffix,
    GRAPHQL_ROW_TOOLTIP_CONTAINER_SX,
    TypeSignature,
    TYPE_SIGNATURE_TOOLTIP_PROPS,
} from '../styles';
import { CtrlClickGo2Source, DiagramContext } from '../../../common';
import {
    abbreviateInlineRecords,
    formatInlineRecords,
    getAttributeType,
    hasInlineRecord,
} from '../../../../utils/utils';
import { getAttributePortName } from '../../../../utils/model-mapper/entityModelMapper';

// Pointer travel (px) beyond which a press on an operation is a node drag, not a click.
const DRAG_THRESHOLD = 4;

interface AttributeProps {
    node: EntityModel;
    engine: DiagramEngine;
    attribute: Member | TypeFunctionModel;
    isSelected: boolean;
}

// The whole type behind a label shortened by `abbreviateInlineRecords`, laid out a field per line.
// The tooltip is the shortened label's description too, so a screen reader announces the full type when the label is
// focused; it is in the document while hidden.
function TypeSignatureTooltip({ id, typeLabel }: { id: string; typeLabel: string }) {
    return <TypeSignature id={id} data-testid="inline-record-signature">{formatInlineRecords(typeLabel)}</TypeSignature>;
}

function isFunction(attribute: Member | TypeFunctionModel): attribute is TypeFunctionModel {
    return 'qualifiers' in attribute;
}

export function AttributeWidget(props: AttributeProps) {
    const { node, engine, attribute, isSelected } = props;
    const { setSelectedNodeId, onFunctionOpen, onOperationSelect, readonly } = useContext(DiagramContext);

    const [isHovered, setIsHovered] = useState<boolean>(false);
    const attributePorts = useRef<PortModel[]>([]);
    const pointerDownAt = useRef<{ x: number; y: number }>();

    const portName = getAttributePortName(node.entityObject, attribute);

    // The GraphQL type model carries each field's GraphQL type; show the schema the client sees. A field whose resolver
    // can return an error, which the schema cannot show, gets a muted `|error` and a note on what an error does; the
    // SDL definition stays plain SDL.
    const graphqlType = attribute.graphqlType;
    const graphqlReturnsError = !!graphqlType && 'graphqlReturnsError' in attribute && !!attribute.graphqlReturnsError;
    const attributeType: string = graphqlType ?? getAttributeType(attribute);
    const graphqlErrorNote = graphqlReturnsError
        ? describeGraphqlResolverError(graphqlType, node.isGraphqlRoot ? undefined : node.entityObject?.name)
        : undefined;
    // An inline record would print every field it holds on the one line; it is shortened to `record {…}` here, and
    // the full type, laid out field by field, is shown on hover.
    const hasInlineRecordType = !graphqlType && hasInlineRecord(attributeType);
    const attributeTypeLabel = hasInlineRecordType ? abbreviateInlineRecords(attributeType) : attributeType;
    // A member of a union or an array type is named by its type, which is shortened the same way.
    const nodeKind = node.entityObject?.codedata?.node;
    const isNamedByType = nodeKind === 'UNION' || nodeKind === 'ARRAY';
    const hasInlineRecordName = !graphqlType && isNamedByType && hasInlineRecord(attribute.name);
    const typeSignatureId = useId();
    const nameSignatureId = useId();
    const graphqlName = graphqlType ? toGraphqlName(attribute.name) : undefined;
    const graphqlArgs = graphqlType && 'parameters' in attribute ? toGraphqlArgs(attribute.parameters) : [];
    const graphqlDefinition = graphqlType
        ? formatGraphqlFieldDefinition(graphqlName, {
            args: graphqlArgs,
            type: graphqlType,
            description: 'parameters' in attribute ? attribute.description : attribute.docs,
        })
        : undefined;


    useEffect(() => {
        attributePorts.current.push(node.getPortFromID(`left-${node.getID()}/${portName}`));
        attributePorts.current.push(node.getPortFromID(`right-${node.getID()}/${portName}`));
    }, [attribute])

    const handleOnHover = (task: string) => {
        setIsHovered(task === 'SELECT' ? true : false);
        node.handleHover(attributePorts.current, task);
    }

    const onClickOnType = () => {
        if (attribute?.refs[0]) {
            setSelectedNodeId(attribute.refs[0]);
        }
    }

    const hasLinkedNode = !!attribute?.refs?.[0];

    // A class method's name opens its implementation. A resource method is named here by its symbol rather than
    // its path, so it cannot be matched to its source and stays plain text.
    const openableFunction = onFunctionOpen && node.entityObject?.codedata?.node === 'CLASS'
        && isFunction(attribute) && attribute.kind !== 'RESOURCE' ? attribute : undefined;

    const onClickOnName = (event: React.MouseEvent) => {
        // Ctrl/Cmd+click is left to the row, which goes to source.
        if (event.ctrlKey || event.metaKey) {
            return;
        }
        onFunctionOpen(node.entityObject, openableFunction);
    };

    const onKeyDownOnName = (event: React.KeyboardEvent) => {
        if (event.key !== 'Enter' && event.key !== ' ') {
            return;
        }
        // Space would otherwise scroll the canvas.
        event.preventDefault();
        onFunctionOpen(node.entityObject, openableFunction);
    };

    // GraphQL root node rows are operations; clicking one opens its flow diagram.
    const isOperation = node.isGraphqlRoot && !!onOperationSelect && !readonly;

    const onMouseDownOnOperation = (event: React.MouseEvent) => {
        pointerDownAt.current = { x: event.clientX, y: event.clientY };
    }

    const onClickOnOperation = (event: React.MouseEvent) => {
        // Ctrl/Cmd-click is go-to-source, handled by the wrapper around the row.
        if (event.ctrlKey || event.metaKey) {
            return;
        }
        // Dragging the node by this row also ends in a click; that is not a selection.
        const start = pointerDownAt.current;
        if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_THRESHOLD) {
            return;
        }
        onOperationSelect(attribute as TypeFunctionModel);
    }

    const onKeyDownOnOperation = (event: React.KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onOperationSelect(attribute as TypeFunctionModel);
        }
    }

    const typeChip = (
        <AttributeType
            data-testid={hasInlineRecordType ? "inline-record-type" : "type-field-type"}
            {...(hasInlineRecordType && { tabIndex: 0, 'aria-describedby': typeSignatureId })}
            isAnonymous={false}
            isSelected={isSelected || isHovered}
            isClickable={hasLinkedNode}
            onClick={hasLinkedNode ? onClickOnType : undefined}
        >
            {attributeTypeLabel}
            {graphqlReturnsError && <GraphqlErrorSuffix>{GRAPHQL_ERROR_SUFFIX}</GraphqlErrorSuffix>}
        </AttributeType>
    );
    const typeCell = hasInlineRecordType ? (
        <Tooltip
            content={<TypeSignatureTooltip id={typeSignatureId} typeLabel={attributeType} />}
            {...TYPE_SIGNATURE_TOOLTIP_PROPS}
        >
            {typeChip}
        </Tooltip>
    ) : typeChip;

    const row = (
        <AttributeContainer
            data-testid={graphqlType ? "graphql-field-row" : "type-field-row"}
            isSelected={isSelected || isHovered}
            onMouseOver={() => handleOnHover('SELECT')}
            onMouseLeave={() => handleOnHover('UNSELECT')}
        >
            <EntityPortWidget
                port={node.getPort(`left-${node.getID()}/${portName}`)}
                engine={engine}
            />
            <AttributeName
                data-testid="type-field-name"
                {...(isOperation ? {
                    onMouseDown: onMouseDownOnOperation,
                    onClick: onClickOnOperation,
                    onKeyDown: onKeyDownOnOperation,
                    role: 'button',
                    tabIndex: 0,
                    style: { cursor: 'pointer' },
                    'data-testid': `graphql-operation-${attribute.name}`,
                } : openableFunction ? {
                    isClickable: true,
                    onClick: onClickOnName,
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': `Open ${attribute.name}`,
                    onKeyDown: onKeyDownOnName,
                } : {})}
            >
                {hasInlineRecordName ? (
                    <Tooltip
                        content={<TypeSignatureTooltip id={nameSignatureId} typeLabel={attribute.name} />}
                        {...TYPE_SIGNATURE_TOOLTIP_PROPS}
                    >
                        <span data-testid="inline-record-name" tabIndex={0} aria-describedby={nameSignatureId}>
                            {abbreviateInlineRecords(attribute.name)}
                        </span>
                    </Tooltip>
                ) : graphqlName ?? `${attribute.name}${'optional' in attribute && attribute.optional ? '?' : ''}`}
                {graphqlArgs.length > 0 && <GraphqlArgs>{formatInlineGraphqlArgs(graphqlArgs)}</GraphqlArgs>}
            </AttributeName>
            {node.entityObject?.codedata?.node !== 'UNION' &&
                node.entityObject?.codedata?.node !== 'ENUM' &&
                node.entityObject?.codedata?.node !== 'ARRAY' &&
                typeCell
            }
            {node.entityObject?.codedata?.node === 'ENUM' && ('defaultValue' in attribute && attribute.defaultValue) &&
                <AttributeType
                    isAnonymous={false}
                    isSelected={isSelected || isHovered}
                >
                    {attribute.defaultValue}
                </AttributeType>
            }
            {/* {isHovered && attribute.sourceLocation && editingEnabled &&
                    <NodeMenuWidget
                        background={ThemeColors.SECONDARY}
                        location={attribute.sourceLocation}
                    />
                } */}
            <EntityPortWidget
                port={node.getPort(`right-${node.getID()}/${portName}`)}
                engine={engine}
            />
        </AttributeContainer>
    );

    return (
        <CtrlClickGo2Source node={node.entityObject}>
            {/* A hover-driven tooltip rather than `title`: native tooltips are dropped when the row
                re-renders on hover, so they only appeared intermittently. */}
            {graphqlDefinition ? (
                <Tooltip
                    content={
                        <>
                            <GraphqlDefinition data-testid="graphql-definition">{graphqlDefinition}</GraphqlDefinition>
                            {graphqlErrorNote && (
                                <GraphqlErrorNote data-testid="graphql-error-note">{graphqlErrorNote}</GraphqlErrorNote>
                            )}
                        </>
                    }
                    containerSx={GRAPHQL_ROW_TOOLTIP_CONTAINER_SX}
                >
                    {row}
                </Tooltip>
            ) : row}
        </CtrlClickGo2Source>
    );
}
