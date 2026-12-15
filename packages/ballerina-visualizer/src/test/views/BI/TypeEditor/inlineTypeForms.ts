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

// The rule for inline type forms opened from a type form's field, shared by the hosts that pass `FormTypeEditor` a
// `getNewTypeCreateForm(fieldIndex, typeName)`. When a field's type names a type that does not exist, its helper offers
// "Add Type: <name>" and asks the host for an inline form through that callback. After every request in the fixture:
//   - the newest inline form opens with the name the field asked for, or the host's own default when none was asked
//     (an empty name counts as none: the helper sends one for text that is not a type name)
//   - its breadcrumb names every inline form open so far, in order, as "NewType" when a form has no name yet
// Each host's test renders the host and stubs its modal, breadcrumb and type form to this DOM contract:
//   - an inline form's modal: `[data-testid="nested-type-modal"]` with `data-title` set to its title
//   - the type form in it: an element with `data-name` set to its type's name
//   - each breadcrumb item: `[data-testid="crumb"]`
// FlowNodeForm and ArtifactForm seed the name too, through `getDefaultValue` and `defaultType`, but are too heavy to
// render in jsdom.

import { act } from "react-dom/test-utils";
import issue494 from "./fixtures/issue-494.json";

export type NestRequest = { fieldIndex: number; typeName?: string };
export type NewTypeCreateForm = (fieldIndex?: number, typeName?: string) => void;

export const inlineTypeFormSequences: Array<{ name: string; requests: NestRequest[] }> = issue494.sequences;

const INLINE_FORM_TITLE = "Create New Type";

export const settle = async () => {
    for (let i = 0; i < 5; i++) {
        await act(async () => undefined);
    }
};

// Makes each request through the newest form's callback and checks the rule after it. `defaultName` is the name the
// host gives an inline form when the field asked for none.
export async function expectInlineFormsFollowRequests(
    container: HTMLElement,
    requests: NestRequest[],
    defaultName: string,
    newestGetNewTypeCreateForm: () => NewTypeCreateForm | undefined
) {
    const inlineForms = () => [
        ...container.querySelectorAll(`[data-testid="nested-type-modal"][data-title="${INLINE_FORM_TITLE}"]`),
    ];
    expect(inlineForms()).toHaveLength(0);

    const expectedNames: string[] = [];
    for (const [index, request] of requests.entries()) {
        const at = `request ${index + 1} (${JSON.stringify(request)})`;
        const getNewTypeCreateForm = newestGetNewTypeCreateForm();
        expect(getNewTypeCreateForm).toBeDefined();
        await act(async () => getNewTypeCreateForm(request.fieldIndex, request.typeName));
        await settle();
        expectedNames.push(request.typeName || defaultName);

        const forms = inlineForms();
        const newest = forms[forms.length - 1];
        expect({
            at,
            open: forms.length,
            name: newest?.querySelector("[data-name]")?.getAttribute("data-name"),
            breadcrumb: [...(newest?.querySelectorAll('[data-testid="crumb"]') ?? [])].map((crumb) => crumb.textContent),
        }).toEqual({
            at,
            open: index + 1,
            name: expectedNames[index],
            breadcrumb: expectedNames.map((name) => name || "NewType"),
        });
    }
}
