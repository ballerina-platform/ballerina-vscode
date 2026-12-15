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

import React from "react";
import { waitFor } from "@testing-library/dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import {
    GRAPHQL_ERROR_SUFFIX,
    Member,
    Type,
    TypeFunctionModel,
    describeGraphqlResolverError,
    formatInlineGraphqlArgs,
    toGraphqlArgs,
} from "@wso2/ballerina-core";
import { TypeDiagram } from "../Diagram";

// Captured `typesManager/getGraphqlType` output, copied verbatim from the language server test
// fixture get_graphql_type/config/get_gql_service_class_with_annotation.json.
import graphqlTypeModel from "./fixtures/graphql-type-model.json";

const rootService = graphqlTypeModel.type as unknown as Type;
const refs = graphqlTypeModel.refs as unknown as Type[];

async function renderGraphqlDiagram(service: Type = rootService, types: Type[] = refs) {
    const dom = render(
        <TypeDiagram
            typeModel={types}
            rootService={service}
            isGraphql={true}
            goToSource={jest.fn()}
            onTypeEdit={jest.fn()}
            onTypeDelete={jest.fn()}
            verifyTypeDelete={jest.fn().mockResolvedValue(true)}
        />
    );
    await waitFor(() => expect(dom.container.textContent).toContain(rootService.functions[0].name), {
        timeout: 10000,
    });
    return dom;
}

const rowText = (operation: TypeFunctionModel) =>
    operation.name + formatInlineGraphqlArgs(toGraphqlArgs(operation.parameters)) + operation.graphqlType;

// The field row showing exactly `name(args)` then the type.
function findFieldRow(text: string): Element | undefined {
    return screen.queryAllByTestId("graphql-field-row").find((row) => row.textContent === text);
}

function findDefinition(name: string): HTMLElement | undefined {
    return screen.queryAllByTestId("graphql-definition").find(
        (element) => element.textContent.startsWith(`${name}:`) || element.textContent.startsWith(`${name}(`)
    );
}

const operations = rootService.functions as TypeFunctionModel[];
const objectFields = refs.flatMap((ref) => (ref.members ?? []) as Member[]).filter((member) => member.graphqlType);

describe("GraphQL diagram", () => {
    test("the captured model covers operations, arguments and object fields", () => {
        expect(operations.every((operation) => operation.graphqlType)).toBe(true);
        expect(operations.some((operation) => operation.parameters?.some((param) => param.graphqlType))).toBe(true);
        expect(objectFields.length).toBeGreaterThan(0);
    });

    test("every operation shows its GraphQL type and arguments, with the SDL definition on hover", async () => {
        await renderGraphqlDiagram();
        for (const operation of operations) {
            expect(findFieldRow(rowText(operation))).toBeDefined();
            expect(findDefinition(operation.name)).toHaveTextContent(`: ${operation.graphqlType}`);
        }
    }, 15000);

    test("every object field shows its GraphQL type, never an unformatted one", async () => {
        const dom = await renderGraphqlDiagram();
        for (const field of objectFields) {
            expect(findFieldRow(field.name + field.graphqlType)).toBeDefined();
        }
        expect(dom.container.textContent).not.toContain("[object Object]");
    }, 15000);

    test("each row's tooltip shows on hover, also when moving straight from another row", async () => {
        await renderGraphqlDiagram();
        const [first, second] = operations;
        const firstRow = findFieldRow(rowText(first));
        const secondRow = findFieldRow(rowText(second));

        // Real timers: the tooltip shows after the pointer rests 500 ms. Fake timers would also stall the
        // diagram's own layout timers.
        fireEvent.mouseMove(firstRow);
        await waitFor(() => expect(findDefinition(first.name)).toBeVisible());

        fireEvent.mouseLeave(firstRow.parentElement);
        fireEvent.mouseMove(secondRow);
        await waitFor(() => expect(findDefinition(second.name)).toBeVisible());
        expect(findDefinition(first.name)).not.toBeVisible();
    }, 15000);

    describe("a field whose resolver can return an error", () => {
        const errorNotes = () => screen.queryAllByTestId("graphql-error-note").map((note) => note.textContent);

        // Hover the row and wait for its tooltip, so the note is checked as the user sees it.
        async function revealErrorNote(row: Element) {
            fireEvent.mouseMove(row);
            await waitFor(() => expect(screen.getByTestId("graphql-error-note")).toBeVisible());
        }

        test("shows a muted |error after its type, keeps its SDL definition plain, and says what an error does",
            async () => {
                const failing = { ...operations[0], graphqlReturnsError: true };
                await renderGraphqlDiagram({ ...rootService, functions: [failing, ...operations.slice(1)] });

                const row = findFieldRow(rowText(failing) + GRAPHQL_ERROR_SUFFIX);
                expect(row).toBeDefined();
                expect(within(row as HTMLElement).getByText(GRAPHQL_ERROR_SUFFIX).tagName).toBe("SPAN");
                expect(findDefinition(failing.name).textContent).not.toContain("error");
                await revealErrorNote(row);
                expect(errorNotes()).toEqual([describeGraphqlResolverError(failing.graphqlType)]);
                for (const operation of operations.slice(1)) {
                    expect(findFieldRow(rowText(operation))).toBeDefined();
                }
            }, 15000);

        test("on a nullable root field, says the error stays on the field", async () => {
            const failing = { ...operations[0], graphqlType: operations[0].graphqlType.replace(/!$/, ""),
                graphqlReturnsError: true };
            await renderGraphqlDiagram({ ...rootService, functions: [failing, ...operations.slice(1)] });
            await revealErrorNote(findFieldRow(rowText(failing) + GRAPHQL_ERROR_SUFFIX));
            expect(errorNotes()).toEqual([describeGraphqlResolverError(failing.graphqlType)]);
            expect(errorNotes()[0]).toContain("The field is then null");
        }, 15000);

        test("on an object field, names the object an error nulls", async () => {
            const owner = refs.find((ref) => ref.functions?.some((fn) => (fn as TypeFunctionModel).graphqlType));
            const [field, ...rest] = owner.functions as TypeFunctionModel[];
            const failingOwner = { ...owner, functions: [{ ...field, graphqlReturnsError: true }, ...rest] };
            await renderGraphqlDiagram(rootService, refs.map((ref) => ref === owner ? failingOwner : ref));

            const row = findFieldRow(field.name + field.graphqlType + GRAPHQL_ERROR_SUFFIX);
            expect(row).toBeDefined();
            await revealErrorNote(row);
            expect(errorNotes()).toEqual([describeGraphqlResolverError(field.graphqlType, owner.name)]);
        }, 15000);
    });

    test("an older language server without GraphQL types still renders every field with its Ballerina type", async () => {
        const strip = (value: unknown) => JSON.parse(JSON.stringify(value), (key, v) => key === "graphqlType" ? undefined : v);
        const dom = await renderGraphqlDiagram(strip(rootService), strip(refs));
        for (const operation of operations) {
            expect(dom.container.textContent).toContain(operation.name);
        }
        expect(screen.queryAllByTestId("graphql-definition")).toHaveLength(0);
        expect(dom.container.textContent).not.toContain("!");
    }, 15000);
});
