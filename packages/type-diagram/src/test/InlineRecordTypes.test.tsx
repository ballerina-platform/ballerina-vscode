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

// L2: how the type diagram shows each field, from the type model the language server sends. Two rules hold for every
// type in the corpus (fixtures/issue-374.json, the get_types/config/get_all_types7.json LS output, copied verbatim):
//
// 1. A label holding inline records reads `record {…}` in place of each of them, with the full type laid out on hover.
//    No node row writes an inline record's fields (product-integrator#374). A field's label is its type; a member of a
//    union or an array type is named by its type. The tooltip shows the whole type, so it never clamps it behind
//    "Show more", and it scrolls within the view's height, since a large record is taller than the view.
// 2. A field's row reads its name, with `?` when the field is optional, then its declared type as the LS sends it. Being
//    optional never adds a nil to the type (product-integrator#725).

import React from "react";
import { waitFor } from "@testing-library/dom";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Member, Type } from "@wso2/ballerina-core";
import { TypeDiagram } from "../Diagram";
import { abbreviateInlineRecords, formatInlineRecords, hasInlineRecord } from "../utils/utils";
import issue374 from "./fixtures/issue-374.json";

const types = issue374.types as unknown as Type[];
const membersOf = (type: Type) => (type.members ?? []) as Member[];
const isNamedByType = (type: Type) => type.codedata.node === "UNION" || type.codedata.node === "ARRAY";

// Each label in the corpus a node row shows: a field's type, or the name of a union or array type's member.
const labels = types.flatMap((type) => membersOf(type).map((member) => ({
    type,
    member,
    label: isNamedByType(type) ? member.name : member.typeName,
})));
const inlineRecordLabels = labels.filter(({ label }) => hasInlineRecord(label));
const plainFields = labels.filter(({ type, label }) => !isNamedByType(type) && !hasInlineRecord(label));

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
    await waitFor(() => {
        for (const type of types) {
            expect(dom.container.textContent).toContain(type.name);
        }
    }, { timeout: 10000 });
    return dom;
}

const textsOf = (testId: string) => screen.queryAllByTestId(testId).map((element) => element.textContent);

describe("Type diagram field labels (issue-374)", () => {
    // A bounded tooltip measures its text with a Range, which jsdom has no layout for.
    const rangeRect = Range.prototype.getBoundingClientRect;
    beforeAll(() => {
        Range.prototype.getBoundingClientRect = () => document.createElement("div").getBoundingClientRect();
    });
    afterAll(() => {
        Range.prototype.getBoundingClientRect = rangeRect;
    });

    test("the corpus holds inline record fields, inline record union and array members, and optional fields", () => {
        expect(inlineRecordLabels.map(({ type }) => type.codedata.node).sort()).toEqual(["ARRAY", "RECORD", "UNION", "UNION"]);
        expect(plainFields.some(({ member }) => member.optional && member.typeName.endsWith("?"))).toBe(true);
        expect(plainFields.some(({ member }) => member.optional && !member.typeName.endsWith("?"))).toBe(true);
    });

    test("every label holding inline records reads `record {…}`, with its full type on hover", async () => {
        const dom = await renderDiagram();

        const shortLabels = [...textsOf("inline-record-type"), ...textsOf("inline-record-name")].sort();
        expect(shortLabels).toEqual(inlineRecordLabels.map(({ label }) => abbreviateInlineRecords(label)).sort());
        const signatures = textsOf("inline-record-signature");
        for (const { label } of inlineRecordLabels) {
            expect(signatures).toContain(formatInlineRecords(label));
        }
        for (const signature of screen.queryAllByTestId("inline-record-signature")) {
            // The tooltip box is the nearest ancestor the toolkit sizes; it is bounded to the view and scrolls.
            let box = signature.parentElement;
            while (box && !box.style.maxHeight) {
                box = box.parentElement;
            }
            expect(box?.style.maxHeight).toMatch(/100vh/);
            expect(box?.style.overflowY).toBe("auto");
            // Nothing between them clips it to a few lines.
            for (let element = signature.parentElement; element && element !== box; element = element.parentElement) {
                expect(getComputedStyle(element).overflow).not.toBe("hidden");
            }
            expect(box?.textContent).not.toMatch(/Show (more|less)/);
        }

        // Outside the tooltips, the canvas never writes an inline record's fields.
        let canvasText = dom.container.textContent;
        for (const signature of signatures) {
            canvasText = canvasText.replace(signature, "");
        }
        expect(canvasText).not.toMatch(/record \{(?!…)/);
    }, 15000);

    test("every other field reads its name, marked when optional, then its declared type", async () => {
        const dom = await renderDiagram();

        for (const { member } of plainFields) {
            expect(dom.container.textContent).toContain(`${member.name}${member.optional ? "?" : ""}${member.typeName}`);
        }
        expect(dom.container.textContent).not.toContain("|()");
    }, 15000);
});
