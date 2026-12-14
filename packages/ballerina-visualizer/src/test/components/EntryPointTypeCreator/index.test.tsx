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

// L2: inline type forms in the entry point type creator (payload, databind and trigger handler forms, and the data
// mapper's "create type"). A type form's field that names a missing type asks the creator for an inline form through
// `getNewTypeCreateForm(fieldIndex, typeName)`; the rule and corpus are shared with the other hosts and live beside
// FormTypeEditor (see ../../views/BI/TypeEditor/inlineTypeForms.ts). This host names an unnamed form "NewType".

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    ThemeColors: { PRIMARY: "#000", ON_SURFACE: "#000" },
}));
jest.mock("@wso2/type-editor", () => {
    const react = require("react");
    return { __esModule: true, EditorContext: react.createContext({}) };
});
// A modal shows its title, so the test can tell an inline form's modal from the creator's own.
jest.mock("../../../components/Modal", () => ({
    __esModule: true,
    default: ({ children, title, openState }: any) =>
        openState ? <div data-testid="nested-type-modal" data-title={title}>{children}</div> : null,
}));
jest.mock("../../../views/BI/Forms/FlowNodeForm", () => ({
    __esModule: true,
    BreadcrumbContainer: ({ children }: any) => <div>{children}</div>,
    BreadcrumbItem: ({ children }: any) => <span data-testid="crumb">{children}</span>,
    BreadcrumbSeparator: ({ children }: any) => <span>{children}</span>,
}));
// Every type form shows the name of the type it was given; the newest one's callback nests a form from inside it.
let capturedNewestGetNewTypeCreateForm: ((fieldIndex?: number, typeName?: string) => void) | undefined;
jest.mock("../../../views/BI/TypeEditor", () => ({
    __esModule: true,
    FormTypeEditor: ({ type, getNewTypeCreateForm }: any) => {
        capturedNewestGetNewTypeCreateForm = getNewTypeCreateForm;
        return <div data-testid="type-form" data-name={type?.name ?? ""} />;
    },
}));

import { expectInlineFormsFollowRequests, inlineTypeFormSequences, settle } from "../../views/BI/TypeEditor/inlineTypeForms";
import { EntryPointTypeCreator } from "../../../components/EntryPointTypeCreator/index";

(global as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("EntryPointTypeCreator inline type forms (issue-494)", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        capturedNewestGetNewTypeCreateForm = undefined;
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it.each(inlineTypeFormSequences)("seeds each inline form with the requested name: $name", async ({ requests }) => {
        await act(async () => {
            root.render(
                <EntryPointTypeCreator
                    isOpen={true}
                    onClose={jest.fn()}
                    onTypeCreate={jest.fn()}
                    modalTitle="Define Payload"
                    initialTypeName="Payload"
                />
            );
        });
        await settle();

        await expectInlineFormsFollowRequests(container, requests, "NewType", () => capturedNewestGetNewTypeCreateForm);
    });
});
