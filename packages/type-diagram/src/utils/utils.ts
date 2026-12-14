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

import createEngine, { DiagramEngine, NodeModel } from '@projectstorm/react-diagrams';
import {
    CMDependency,
    CMEntryPoint, CMInteraction, CMRemoteFunction, CMResourceFunction,
    CMService,
    ComponentModel,
    ComponentModelDeprecated,
    Member,
    Type,
    TypeFunctionModel
} from '@wso2/ballerina-core';
import { EntityFactory, EntityLinkFactory, EntityPortFactory } from '../components/entity-relationship';
import { OverlayLayerFactory } from '../components/OverlayLoader';
import { validate as validateUUID } from 'uuid';
import { VerticalScrollCanvasAction } from '../actions/VerticalScrollCanvasAction';
export const CELL_DIAGRAM_MIN_WIDTH = 400;
export const CELL_DIAGRAM_MAX_WIDTH = 800;
export const CELL_DIAGRAM_MIN_HEIGHT = 250;
export const CELL_DIAGRAM_MAX_HEIGHT = 600;

export function createRenderPackageObject(projectPackages: IterableIterator<string>): Map<string, boolean> {
    let packages2render: Map<string, boolean> = new Map<string, boolean>();
    let packages: string[] = Array.from(projectPackages).sort();

    packages.forEach((balPackage) => {
        packages2render.set(balPackage, true);
    })

    return packages2render;
}

export function createEntitiesEngine(): DiagramEngine {
    const diagramEngine: DiagramEngine = createEngine({
        registerDefaultPanAndZoomCanvasAction: false,
        registerDefaultZoomCanvasAction: false,
        registerDefaultDeleteItemsAction: false,
    });
    diagramEngine.getLinkFactories().registerFactory(new EntityLinkFactory());
    diagramEngine.getPortFactories().registerFactory(new EntityPortFactory());
    diagramEngine.getNodeFactories().registerFactory(new EntityFactory());
    diagramEngine.getLayerFactories().registerFactory(new OverlayLayerFactory());
    diagramEngine.getActionEventBus().registerAction(new VerticalScrollCanvasAction());
    return diagramEngine;
}

export function getAngleFromRadians(value: number): number {
    return value * 180 / Math.PI;
}

export function getRadiansFormAngle(value: number): number {
    return value * Math.PI / 180;
}

export function isVersionBelow(projectComponents: Map<string, ComponentModel | ComponentModelDeprecated>, targetVersion: number): boolean {
    const firstComponent = projectComponents.values().next().value;
    if (firstComponent?.modelVersion) {
        return parseFloat(firstComponent.modelVersion) < targetVersion;
    }
    return parseFloat(firstComponent.version) < targetVersion;
}

export function transformToV4Models(projectComponents: Map<string, ComponentModelDeprecated>): Map<string, ComponentModel> {
    const newProjectComponents = new Map<string, ComponentModel>();
    projectComponents.forEach((componentModel: ComponentModelDeprecated, key: string) => {
        const newComponentModel: ComponentModel = {
            id: componentModel.packageId.name,
            orgName: componentModel.packageId.org,
            version: componentModel.packageId.version,
            modelVersion: componentModel.version,
            services: transformToV4Services(componentModel.services, componentModel.packageId.name) as any,
            entities: componentModel.entities,
            diagnostics: componentModel.diagnostics,
            functionEntryPoint: componentModel.functionEntryPoint
                && transformToV4FunctionEntryPoint(componentModel.functionEntryPoint),
            hasCompilationErrors: componentModel.hasCompilationErrors,
            hasModelErrors: false,
            connections: deriveDependencies(componentModel),
        }

        newProjectComponents.set(key, newComponentModel);
    });

    return newProjectComponents;
}

function deriveDependencies(componentModel: ComponentModelDeprecated): CMDependency[] {
    const dependencies: CMDependency[] = [];
    Object.entries(componentModel.services).forEach(([_, service]: [string, any]) => {
        service?.dependencies.forEach((dependency: any) => {
            dependencies.push(transformToV4Dependency(dependency));
        });
    });
    componentModel.functionEntryPoint?.dependencies.forEach((dependency: any) => {
        dependencies.push(transformToV4Dependency(dependency));
    });

    return dependencies;
}

export function transformToV4Services(services: Map<string, any>, packageName: string): Record<string, CMService> {
    const newServices: Record<string, CMService> = {};
    let unnamedSvcIndex = 0;
    Object.entries(services).forEach(([key, service]: [string, any]) => {
        let label = service.annotation.label || service?.path;
        if (!service.path && (!service.annotation.label || validateUUID(service.annotation.label))
            && validateUUID(service.annotation.id)) {
            [label, unnamedSvcIndex] = getLabelAndNextIndex(packageName, unnamedSvcIndex);
        }
        newServices[key] = {
            id: service.serviceId,
            label: label,
            remoteFunctions: transformToV4RemoteFunctions(service.remoteFunctions),
            resourceFunctions: transformToV4ResourceFunctions(service.resources),
            type: service.serviceType,
            dependencies: service?.dependencies?.map((dep: any) => dep?.serviceId),
            annotation: service.annotation,
            deploymentMetadata: service.deploymentMetadata,
            isNoData: service.isNoData,
            sourceLocation: service.elementLocation,
            diagnostics: service.diagnostics
        };
    });

    return newServices;
}

export function transformToV4FunctionEntryPoint(functionEntryPoint: any): CMEntryPoint {
    return {
        id: functionEntryPoint?.annotation?.id,
        label: functionEntryPoint?.annotation?.label,
        interactions: functionEntryPoint.interactions,
        parameters: functionEntryPoint.parameters,
        returns: functionEntryPoint.returns,
        annotation: functionEntryPoint.annotation,
        type: functionEntryPoint.type,
        dependencies: (functionEntryPoint as any)?.dependencies?.map((dep: any) => dep?.serviceId),
        sourceLocation: functionEntryPoint.elementLocation,
        diagnostics: functionEntryPoint.diagnostics
    };
}

export function transformToV4ResourceFunctions(resources: any[]): CMResourceFunction[] {
    return resources.map(resource => {
        return {
            id: `${resource.resourceId.serviceId}:${resource.resourceId.path}:${resource.resourceId.action}`,
            label: resource.resourceId.path,
            interactions: transformToV4Interactions(resource.interactions),
            parameters: resource.parameters,
            returns: resource.returns,
            path: resource.resourceId.path,
            sourceLocation: resource.elementLocation,
            diagnostics: resource.diagnostics
        }
    });
}

export function transformToV4RemoteFunctions(remotes: any[]): CMRemoteFunction[] {
    return remotes.map(remoteFn => {
        return {
            id: remoteFn.name,
            label: remoteFn.name,
            interactions: transformToV4Interactions(remoteFn.interactions),
            parameters: remoteFn.parameters,
            returns: remoteFn.returns,
            name: remoteFn.name,
            sourceLocation: remoteFn.elementLocation,
            diagnostics: remoteFn.diagnostics
        }
    });
}

export function transformToV4Interactions(interactions: any[]): CMInteraction[] {
    return interactions.map(interaction => {
        return {
            id: `${interaction.resourceId.serviceId}:${interaction.resourceId.path}:${interaction.resourceId.action}`,
            type: interaction.connectorType,
            serviceId: interaction.resourceId.serviceId,
            serviceLabel: interaction.serviceLabel,
            sourceLocation: interaction.elementLocation,
            diagnostics: interaction.diagnostics
        }
    });
}

export function transformToV4Dependency(dependency: any): CMDependency {
    return {
        id: dependency.serviceId,
        type: dependency.connectorType,
        serviceLabel: dependency.serviceLabel,
        sourceLocation: dependency.elementLocation,
        diagnostics: dependency.diagnostics
    };
}

function getLabelAndNextIndex(packageName: string, index: number): [string, number] {
    const label: string = `${packageName} Component${index > 0 ? index : ''}`;
    return [label, index + 1];
}

export function focusToNode(node: NodeModel, currentZoomLevel: number, diagramEngine: DiagramEngine) {
    const canvasBounds = diagramEngine?.getCanvas()?.getBoundingClientRect();
    const nodeBounds = node?.getBoundingBox();

    if (canvasBounds && nodeBounds) {
        const zoomOffset = currentZoomLevel / 100;
        const offsetX = canvasBounds.width / 2 - (nodeBounds.getTopLeft().x + nodeBounds.getWidth() / 2) * zoomOffset;
        const offsetY = canvasBounds.height / 2 - (nodeBounds.getTopLeft().y + nodeBounds.getHeight() / 2) * zoomOffset;

        diagramEngine.getModel().setOffset(offsetX, offsetY);
        diagramEngine.repaintCanvas();
    }
}

export const getAttributeType = (attr: Member | TypeFunctionModel): string => {

    // An optional field (`T name?`) can be left out of its record, which says nothing of its type: the field's name
    // shows that, not its type.
    const type = 'returnType' in attr ? attr.returnType : (attr as Member).type;

    // Prefer the type signature the LS computed. The labels below are only derived for an older LS that does not
    // send it.
    const typeName = 'returnType' in attr ? attr.returnTypeName : (attr as Member).typeName;
    if (typeName) {
        return typeName;
    }

    if (!type) {
        return '';
    }

    if (typeof type === 'string') {
        return type;
    }

    // A union with nil is shown as written, `T?`, rather than as `T|()`. The `?` is grouped with what it decorates
    // when it would otherwise bind to a part of it: a member of a union or an intersection, or a function's return.
    const formatUnionType = (types: string[]): string => {
        const values = types.filter((t) => t !== '()');
        if (values.length === 0 || values.length === types.length) {
            return types.join('|');
        }
        const value = values.join('|');
        const isCompound = /[|&]/.test(value) || /^((isolated|transactional)\s+)*function\b/.test(value);
        return isCompound ? `(${value})?` : `${value}?`;
    };

    // Get base type representation based on node kind
    const getTypeString = (members: Member[]): string => {
        const memberTypes = members.map(member => {
            if (typeof member.type === 'string') {
                return member.type;
            }
            return getAttributeType(member);
        });

        let baseType: string;
        switch (type.codedata.node) {
            case 'ARRAY':
                const elementType = memberTypes[0];
                const elementMember = members[0];
                // A union element is grouped, unless its nil made it a `T?`, to which the `[]` already binds as a whole
                const isUnionType = typeof elementMember.type === 'object' && elementMember.type.codedata.node === 'UNION';
                const isNilable = isUnionType && (elementMember.type as Type).members.some((m) => m.type === '()');
                baseType = isUnionType && !isNilable ? `(${elementType})[]` : `${elementType}[]`;
                break;
            case 'UNION':
                baseType = formatUnionType(memberTypes);
                break;
            case 'MAP':
                baseType = `map<${memberTypes[0]}>`;
                break;
            case 'TABLE':
                const rowType = members.find(m => m.name === 'rowType');
                const keyConstraint = members.find(m => m.name === 'keyConstraintType');
                const tableType = rowType ? getAttributeType(rowType) : 'unknown';
                baseType = keyConstraint
                    ? `table<${tableType}> key<${getAttributeType(keyConstraint)}>`
                    : `table<${tableType}>`;
                break;
            case 'STREAM':
                // The language server lists the value type, then the completion type if one is declared.
                baseType = `stream<${memberTypes.join(', ')}>`;
                break;
            case 'FUTURE':
                baseType = `future<${memberTypes[0] || ''}>`;
                break;
            case 'TYPEDESC':
                baseType = `typedesc<${memberTypes[0] || ''}>`;
                break;
            case 'TUPLE':
                // The language server lists tuple members in declaration order.
                baseType = `[${memberTypes.join(', ')}]`;
                break;
            case 'RECORD':
                const recordMembers = members.map((member, i) =>
                    `${memberTypes[i]} ${member.name}${member.optional ? '?' : ''}`
                );
                baseType = `record {${recordMembers.join(', ')}}`;// TODO: Verify anonymous records representation
                break;
            case 'ERROR':
                baseType = `error`; // HACK: This is a hack to represent error till we get refs a empty
                break;
            default:
                baseType = type.name || 'unknown';
        }

        return baseType;
    };

    return getTypeString(type.members);
};

// The text a type label shows in place of an inline record's fields.
const INLINE_RECORD_LABEL = 'record {…}';

const IDENTIFIER_CHAR = /[\w']/;

/** Returns the index just past the string literal opening at `start`, or `start` if none opens there. */
const skipStringLiteral = (text: string, start: number): number => {
    if (text[start] !== '"') {
        return start;
    }
    let i = start + 1;
    while (i < text.length && text[i] !== '"') {
        i += text[i] === '\\' ? 2 : 1;
    }
    return i + 1;
};

/** Returns the index of the `{` of an inline record whose `record` keyword starts at `start`, or -1. */
const recordBraceAt = (text: string, start: number): number => {
    if (!text.startsWith('record', start) || (start > 0 && IDENTIFIER_CHAR.test(text[start - 1]))) {
        return -1;
    }
    let i = start + 'record'.length;
    while (i < text.length && /\s/.test(text[i])) {
        i++;
    }
    return text[i] === '{' ? i : -1;
};

/** Returns the index of the `}` that closes the `{` at `open`, or the end of the text if it is never closed. */
const closingBrace = (text: string, open: number): number => {
    let depth = 0;
    let i = open;
    while (i < text.length) {
        if (text[i] === '"') {
            i = skipStringLiteral(text, i);
            continue;
        }
        if (text[i] === '{') {
            depth++;
        } else if (text[i] === '}' && --depth === 0) {
            return i;
        }
        i++;
    }
    return text.length - 1;
};

/**
 * Whether a type label holds an inline (anonymous) record, such as `record {|string id;|}[]`. A record named by a
 * type definition is referred to by its name and does not count.
 */
export const hasInlineRecord = (typeLabel: string): boolean => {
    for (let i = 0; i < typeLabel.length; i++) {
        if (typeLabel[i] === '"') {
            i = skipStringLiteral(typeLabel, i) - 1;
        } else if (recordBraceAt(typeLabel, i) !== -1) {
            return true;
        }
    }
    return false;
};

/**
 * Shortens each inline record in a type label to `record {…}`, keeping what is written around it, so that
 * `record {|string id; record {|int n;|} data;|}[]` reads `record {…}[]`. The full type goes in a tooltip.
 */
export const abbreviateInlineRecords = (typeLabel: string): string => {
    let result = '';
    let i = 0;
    while (i < typeLabel.length) {
        if (typeLabel[i] === '"') {
            const end = skipStringLiteral(typeLabel, i);
            result += typeLabel.slice(i, end);
            i = end;
            continue;
        }
        const open = recordBraceAt(typeLabel, i);
        if (open !== -1) {
            result += INLINE_RECORD_LABEL;
            i = closingBrace(typeLabel, open) + 1;
            continue;
        }
        result += typeLabel[i];
        i++;
    }
    return result;
};

/**
 * Lays out a type label over several lines, one field of each inline record per line, indented by how deeply the
 * record is nested. Separators inside other brackets, such as those of a `map<…>` or a tuple, stay on their line.
 */
export const formatInlineRecords = (typeLabel: string, indent = '    '): string => {
    // An open bracket of each kind still unclosed, innermost last: `record` for an inline record's brace.
    const brackets: ('record' | 'other')[] = [];
    let depth = 0;
    let result = '';
    const newLine = () => {
        result = result.trimEnd() + '\n' + indent.repeat(depth);
    };
    const skipSpaces = (from: number): number => {
        let i = from;
        while (i < typeLabel.length && /\s/.test(typeLabel[i])) {
            i++;
        }
        return i;
    };

    let i = 0;
    while (i < typeLabel.length) {
        const char = typeLabel[i];
        const inRecord = brackets[brackets.length - 1] === 'record';
        if (char === '"') {
            const end = skipStringLiteral(typeLabel, i);
            result += typeLabel.slice(i, end);
            i = end;
            continue;
        }
        const open = recordBraceAt(typeLabel, i);
        if (open !== -1) {
            const sealed = typeLabel[open + 1] === '|';
            result += sealed ? 'record {|' : 'record {';
            brackets.push('record');
            depth++;
            newLine();
            i = skipSpaces(open + (sealed ? 2 : 1));
            continue;
        }
        if (inRecord && (char === '}' || (char === '|' && typeLabel[i + 1] === '}'))) {
            brackets.pop();
            depth--;
            newLine();
            result += char === '|' ? '|}' : '}';
            i += char === '|' ? 2 : 1;
            continue;
        }
        if (inRecord && (char === ';' || char === ',')) {
            result += char;
            newLine();
            i = skipSpaces(i + 1);
            continue;
        }
        if ('{<[('.includes(char)) {
            brackets.push('other');
        } else if ('}>])'.includes(char)) {
            brackets.pop();
        }
        result += char;
        i++;
    }
    return result.trimEnd();
};
