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

// Stands in for FormTypeEditor in tests of the type popup stacks: each instance records the props and the stack
// context it was given. Instances mount in stack order, so the mount order is the level. An instance counts as open
// while its marker is in the DOM, which updates on commit; unmount effects can run later.
//
//   jest.mock("<path>/views/BI/TypeEditor", () => require("<path>/test/typeEditorProbe"));
//   jest.mock("@wso2/type-editor", () => require("<path>/test/typeEditorProbe").typeEditorModule);

import React, { useContext, useRef } from "react";

// The type editor's own default: an editor outside any provider writes nowhere.
const EditorContext = React.createContext<any>({
    stack: [], push: (): void => undefined, pop: (): void => undefined, peek: (): null => null, replaceTop: (): void => undefined,
});
export const typeEditorModule = { EditorContext };

const levels = new Map<number, { props: any; context: any }>();
let next = 0;

export function resetProbe() {
    levels.clear();
    next = 0;
}

export const level = (index: number) =>
    document.querySelector(`[data-probe="${index}"]`) ? levels.get(index) : undefined;

export function FormTypeEditor(props: any) {
    const ref = useRef<number>();
    ref.current ??= next++;
    levels.set(ref.current, { props, context: useContext(EditorContext) });
    return <i data-probe={ref.current} />;
}

export const record = (name: string, memberType: string) => ({
    name,
    editable: true,
    metadata: { label: "", description: "" },
    codedata: { node: "RECORD" },
    properties: {},
    members: [{ kind: "FIELD", name: "field", type: memberType, refs: [] as string[] }],
    includes: [] as string[],
});
