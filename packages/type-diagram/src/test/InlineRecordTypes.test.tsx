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

// L2: how the type diagram shows fields typed by inline records, and optional fields, from the type model the language
// server sends. A field holding inline records reads `record {…}` with the full type on hover, never every nested
// field on one line (product-integrator#374); an optional field is marked on its name and keeps its declared type
// (product-integrator#725).

import React from "react";
import { waitFor } from "@testing-library/dom";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Member, Type } from "@wso2/ballerina-core";
import { TypeDiagram } from "../Diagram";
import { formatInlineRecords } from "../utils/utils";

// Captured `typesManager/getTypes` output, copied verbatim from the language server test fixture
// get_types/config/get_all_types7.json.
import inlineRecordTypeModel from "./fixtures/inline-record-type-model.json";

const types = inlineRecordTypeModel.types as unknown as Type[];
const typeNamed = (name: string) => types.find((type) => type.name === name);
const memberOf = (type: Type, name: string) => (type.members as Member[]).find((member) => member.name === name);

async function renderDiagram() {
    const dom = render(
        <TypeDiagram
            typeModel={types}
            goToSource={jest.fn()}
            onTypeEdit={jest.fn()}
            onTypeDelete={jest.fn()}
            verifyTypeDelete={jest.fn().mockResolvedValue(true)}
        />
    );
    await waitFor(() => expect(dom.container.textContent).toContain("Output"), { timeout: 10000 });
    return dom;
}

const signatures = () => screen.queryAllByTestId("inline-record-signature").map((element) => element.textContent);

describe("Type diagram inline records", () => {
    test("the captured model has fields typed by inline records, and union and array members written as one", () => {
        expect(memberOf(typeNamed("Output"), "dtos").typeName).toMatch(/^record \{\|.*MessageGuid.*\|\}\[\]$/);
        expect(typeNamed("Payload").codedata.node).toBe("UNION");
        expect(typeNamed("Entries").codedata.node).toBe("ARRAY");
    });

    test("a field typed by inline records reads `record {…}`, with the full type laid out on hover", async () => {
        const dom = await renderDiagram();
        const dtos = memberOf(typeNamed("Output"), "dtos");

        const chips = screen.getAllByTestId("inline-record-type").map((element) => element.textContent);
        expect(chips).toEqual(["record {…}[]"]);
        expect(signatures()).toContain(formatInlineRecords(dtos.typeName));
        // No nested field is written on the node itself; they are in the tooltip only.
        const tooltipText = signatures().join("");
        expect(dom.container.textContent.replace(tooltipText, "")).not.toContain("MessageGuid");
    }, 15000);

    test("a member of a union or an array type written as an inline record reads `record {…}`", async () => {
        await renderDiagram();
        const names = screen.getAllByTestId("inline-record-name").map((element) => element.textContent);

        expect(names).toEqual(["record {…}", "record {…}", "record {…}"]);
        for (const member of [...typeNamed("Payload").members, ...typeNamed("Entries").members] as Member[]) {
            expect(signatures()).toContain(formatInlineRecords(member.name));
        }
    }, 15000);

    test("an optional field is marked on its name and keeps its declared type", async () => {
        const dom = await renderDiagram();

        expect(memberOf(typeNamed("Foo"), "name1")).toEqual(expect.objectContaining({ optional: true, typeName: "string?" }));
        expect(dom.container.textContent).toContain("name1?string?");
        expect(dom.container.textContent).toContain("name2?string");
        expect(dom.container.textContent).toContain("name3int?");
        expect(dom.container.textContent).not.toContain("|()");
    }, 15000);
});
