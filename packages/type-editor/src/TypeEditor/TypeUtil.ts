/**
 * Following is a parser written to parse the type string into a Type object.
 * 
 * The type can be one of the following:
 * 1. <identifier>
 * 2. <identifier>[]
 * 3. <identifier>?
 * 4. <identifier>|<identifier> (union type)
 * 
 * or it can be a union of the above types.
 * 
 * The parseType function will return a Type object and a list of references.
 * 
 */

import { Member, toDisplayName, Type, TypeFunctionModel } from '@wso2/ballerina-core';

//@ts-ignore
export const parseType = (type: string): string | Type => {
    // Remove any whitespace
    type = type.trim();

    // Handle empty string
    if (!type) {
        return '';
    }

    // Split union types
    if (type.includes('|')) {
        const types = type.split('|').map(t => t.trim());
        return {
            "editable": false,
            //@ts-ignore
            "codedata": {
                "node": "UNION"
            },
            "metadata": {
                "label": '',
                "description": ""
            },
            "name": "" ,
            "properties": {},
            "members":
                types.map(t => parseType(t)).map(t => {
                    if (typeof t === 'string') {
                        return {
                            "kind": "TYPE",
                            "refs": [t],
                            "type": t,
                            "name": t
                        }
                    } else {
                        return {
                            "kind": "TYPE",
                            "refs": [t.name],
                            "type": t,
                            "name": t.name
                        }
                    }
                })

        }
    }

    // Handle array types
    if (type.endsWith('[]')) {
        const baseType = type.slice(0, -2);
        return {
            "editable": false,
            //@ts-ignore
            "codedata": {
                "node": "ARRAY"
            },
            "metadata": {
                "label": '',
                "description": ""
            },
            "name": "" ,
            "properties": {},
            "members": [
                {
                    "kind": "TYPE",
                    "refs": [
                        baseType
                    ],
                    "type": baseType,
                    "name": baseType
                }
            ]
        }
    }

    // Handle optional types
    // if (type.endsWith('?')) {
    //     const baseType = type.slice(0, -1);
    //     return {
    //         "editable": false,
    //         //@ts-ignore
    //         "codedata": {
    //             "node": "UNION"
    //         },
    //         "members": [
    //             {
    //                 "kind": "TYPE",
    //                 "refs": [],
    //                 "type": "()",
    //                 "name": "()"
    //             },
    //             {
    //                 "kind": "TYPE",
    //                 "refs": [
    //                     baseType
    //                 ],
    //                 "type": baseType,
    //                 "name": baseType
    //             }
    //         ]
    //     };
    //}

    // Base case: simple identifier
    return type;
};


const isNodeOf = (type: string | Type, ...nodes: string[]): boolean =>
    typeof type !== 'string' && nodes.includes(type.codedata.node);

// Wrap union and intersection types in parentheses where they are an operand of another type descriptor
const toParenthesizedSource = (type: string | Type): string => {
    const source = typeToSource(type);
    // `T?` is already a single operand, so `string?[]` stays as the user wrote it
    const isOptional = isNodeOf(type, 'UNION') && source.endsWith('?') && !source.includes(' | ');
    return isNodeOf(type, 'UNION', 'INTERSECTION') && !isOptional ? `(${source})` : source;
};

const intersectionMemberToSource = (member: Member): string => {
    if (isNodeOf(member.type, 'UNION')) {
        return toParenthesizedSource(member.type);
    }
    if (typeof member.type === 'string' || isNodeOf(member.type, 'ARRAY', 'MAP', 'INTERSECTION')) {
        return typeToSource(member.type);
    }
    // Inline types such as anonymous records are not rebuilt here; use the signature sent by the LS
    return member.typeName || typeToSource(member.type);
};

export const typeToSource = (type: string | Type): string => {

    if (typeof type === 'string') {
        return type;
    }

    if (type.codedata.node === 'UNION') {
        const typeString = [...type.members].reverse().map(m => isNodeOf(m.type, 'INTERSECTION')
            ? toParenthesizedSource(m.type)
            : typeToSource(m.type)).join(' | ');
        // Convert union with () to optional type notation, handling different orderings
        const optionalTypeRegex = /^\(\)\s*\|\s*(.+)$|^(.+?)\s*\|\s*\(\)$/;
        const match = typeString.match(optionalTypeRegex);
        if (match) {
            // match[1] or match[2] will contain the type (whichever group matched)
            return (match[1] || match[2]) + '?';
        }
        return typeString;
    }

    if (type.codedata.node === 'ARRAY') {
        return toParenthesizedSource(type.members[0].type) + '[]';
    }

    if (type.codedata.node === 'INTERSECTION') {
        return type.members.map(intersectionMemberToSource).join(' & ');
    }

    if (type.codedata.node === 'MAP') {
        const valueType = type.members?.[0]?.type;
        return valueType ? `map<${typeToSource(valueType)}>` : 'map<anydata>';
    }

    return type.codedata.node;
};

export const defaultAnonymousRecordType = {
    "editable": false,
    "codedata": {
        "node": "RECORD"
    },
    "properties": {
    },
    "members": [
        {
            "kind": "FIELD",
            //@ts-ignore
            "refs": [],
            "type": "string",
            "name": "name",
            "docs": ""
        }
    ],
    //@ts-ignore
    "includes": []
}

export const isGraphQLScalarType = (type: string | Type): boolean => {
    // If type is an object (complex type), it's not a scalar
    if (typeof type !== 'string') {
        return false;
    }

    // List of Ballerina types that can be GraphQL scalars
    const scalarTypes = [
        'string',
        'int',
        'float',
        'decimal',
    ];

    const isScalarOrArrayOfScalar = (t: string): boolean => {
        let cleanType = t.trim().replace(/\?$/, '');

        if (cleanType.endsWith('[]')) {
            const baseType = cleanType.slice(0, -2).trim();
            return isScalarOrArrayOfScalar(baseType);
        }

        if (cleanType.startsWith('(') && cleanType.endsWith(')')) {
            cleanType = cleanType.slice(1, -1).trim();
            if (cleanType.includes('|')) {
                const unionParts = cleanType.split('|').map(part => part.trim());
                return unionParts.every(part => isScalarOrArrayOfScalar(part));
            }
        }

        return scalarTypes.includes(cleanType.toLowerCase());
    };

    let cleanType = type.trim().replace(/\?$/, '');

    if (cleanType.endsWith('[]') && cleanType.includes('(') && cleanType.includes('|')) {
        const baseType = cleanType.slice(0, -2).trim();
        return isScalarOrArrayOfScalar(baseType);
    }

    if (cleanType.includes('|')) {
        const unionParts = cleanType.split('|').map(part => part.trim());
        return unionParts.every(part => isScalarOrArrayOfScalar(part));
    }

    if (cleanType.endsWith('[]')) {
        const baseType = cleanType.slice(0, -2).trim();
        return isScalarOrArrayOfScalar(baseType);
    }

    return isScalarOrArrayOfScalar(cleanType);
};

/**
 * The default name for a new field or function: `name<n>`, numbered after both the number of existing names and the
 * highest `name<n>` a sibling already has (a leading `'` is ignored). Counting alone repeats a name once a field is
 * deleted; numbering past the highest one never repeats a name and never goes back down (`name3` is followed by
 * `name4`, not `name2`).
 */
export const nextAvailableName = (existingNames: (string | undefined)[]): string => {
    // In Ballerina, 'name2 and name2 are the same identifier.
    const highestSuffix = existingNames.reduce((highest, name) => {
        const match = /^'?name(\d+)$/.exec(name ?? "");
        return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0);
    return `name${Math.max(existingNames.length, highestSuffix) + 1}`;
};

/**
 * A name as Ballerina compares it: `'type` and `type`, `issue\-number` and `issue-number` are the same identifier.
 * Names are case-sensitive. An empty name gives an empty key.
 */
export const identifierKey = (name: string | undefined): string => toDisplayName((name ?? "").trim());

/**
 * The clashes among the items: each group holds, in order, the positions of the items that share a key. An item with
 * an empty key never clashes, as a missing name is the field's own error.
 */
export const findDuplicateGroups = <T>(items: T[], keyOf: (item: T) => string | undefined): number[][] => {
    const positionsByKey = new Map<string, number[]>();
    items.forEach((item, index) => {
        const key = keyOf(item);
        if (key) {
            positionsByKey.set(key, [...(positionsByKey.get(key) ?? []), index]);
        }
    });
    return [...positionsByKey.values()].filter((positions) => positions.length > 1);
};

/**
 * The positions of the items whose key another item also has; every item of a clash is included, not only the later
 * ones. An item with an empty key never clashes, as a missing name is the field's own error.
 */
export const findDuplicateIndexes = <T>(items: T[], keyOf: (item: T) => string | undefined): Set<number> =>
    new Set(findDuplicateGroups(items, keyOf).flat());

/** How a row of a clash shows it: the message under the row, or a red outline with the message on hover. */
export type DuplicateDisplay = "message" | "hint";

/**
 * How each row of each clash shows it. Every clash shows its message under one row, so the reason Save is disabled is
 * always on screen: the row being edited when it is in the clash, otherwise the clash's first row. The other rows of
 * the clash are outlined and show the message on hover, so the rows below them do not move.
 */
export const duplicateErrorDisplay = (groups: number[][], activeIndex?: number): Map<number, DuplicateDisplay> => {
    const display = new Map<number, DuplicateDisplay>();
    groups.forEach((positions) => {
        const shown = activeIndex !== undefined && positions.includes(activeIndex) ? activeIndex : positions[0];
        positions.forEach((position) => display.set(position, position === shown ? "message" : "hint"));
    });
    return display;
};

/** The props a name field takes for how its row shows a clash, as {@link duplicateErrorDisplay} gives it. */
export const duplicateNameErrorProps = (
    message: string | undefined,
    display: DuplicateDisplay | undefined
): { errorMsg?: string; errorHint?: string } =>
    display === "message" ? { errorMsg: message } : { errorHint: display === "hint" ? message : undefined };

/**
 * The row being edited after the name of the row at `index` takes focus or is changed (callers do not call it for a
 * change to another part of a row, such as its type). It moves to that row only when the row's name clashes, so
 * focusing a unique name leaves the message on the clash the user was working on. `duplicates` are the clashing
 * positions after the change.
 */
export const nextActiveIndex = (current: number | undefined, index: number, duplicates: Set<number>): number | undefined =>
    duplicates.has(index) ? index : current;

/** The positions of the names another name in the list repeats, compared as Ballerina compares identifiers. */
export const findDuplicateNames = (names: (string | undefined)[]): Set<number> =>
    findDuplicateIndexes(names, identifierKey);

/**
 * The key two methods of a class clash on. Resource methods are told apart by accessor and path (`get users` and
 * `post users` can both exist); remote and plain methods share one namespace, by name.
 */
export const functionKey = (fn: TypeFunctionModel): string => {
    const name = identifierKey(fn.name);
    if (!name) {
        return "";
    }
    return fn.kind === "RESOURCE" ? `resource ${fn.accessor ?? ""} ${name}` : `method ${name}`;
};

/** The error for a name a sibling already has, e.g. `Field 'name1' is already used in this record.` */
export const duplicateNameMessage = (what: string, name: string | undefined, where: string): string =>
    `${what} '${identifierKey(name)}' is already used in this ${where}.`;

/**
 * The error for a method that clashes with a sibling, named by its kind. A resource method is named with its accessor,
 * as that is what it clashes on: `Resource method 'get users' is already used in this type.`
 */
export const duplicateFunctionMessage = (fn: TypeFunctionModel, where: string): string => {
    if (fn.kind === "RESOURCE") {
        const accessor = fn.accessor?.trim();
        const path = accessor ? `${accessor} ${identifierKey(fn.name)}` : identifierKey(fn.name);
        return `Resource method '${path}' is already used in this ${where}.`;
    }
    return duplicateNameMessage(fn.kind === "REMOTE" ? "Remote method" : "Method", fn.name, where);
};

/**
 * A row's entries with the entry at `index` taken out, so the rows after it keep their own entries. Used when a row is
 * deleted, so an error the deleted row reported does not stay behind on the row that takes its place.
 */
export const withoutIndex = <T>(items: T[], index: number): T[] => [...items.slice(0, index), ...items.slice(index + 1)];

/**
 * Where a row pointer such as the active row is once the row at `deleted` is removed: a row after it moves up by one,
 * and the deleted row itself is gone.
 */
export const indexAfterDelete = (index: number | undefined, deleted: number): number | undefined => {
    if (index === undefined || index === deleted) {
        return undefined;
    }
    return index > deleted ? index - 1 : index;
};

/** Whether a field's type is a record written in place (`record { ... } address`), which has fields of its own. */
export const isInlineRecord = (type: string | Type | undefined): type is Type =>
    typeof type === "object" && type !== null && type.codedata?.node === "RECORD";
