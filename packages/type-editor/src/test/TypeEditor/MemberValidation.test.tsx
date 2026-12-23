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

// The editors report one validation state to the form, which disables Save while it is true. These tests check that
// state, and the message on each row, for repeated names and after rows are deleted (wso2/product-integrator#3139).
// Every row of a clash is outlined; each clash shows its message under one row (the row being edited if it is in the
// clash, otherwise the clash's first row) and on hover on the others.

import React, { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { Member, Type, TypeFunctionModel } from "@wso2/ballerina-core";

// The barrel pulls in an ESM-only dependency; the editors only need the name decoder from it.
jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/source-name-utils"),
}));

/** The callback each mocked name field reports through, by its value, so a test can report after the field is gone. */
const mockNameReporters: Record<string, (e: boolean) => void> = {};

// A name field without the language server: it shows the error it is given, and a button stands in for the language
// server reporting an error on that name. Like the real field's debounced validator, it reports through the callback it
// had when it mounted.
jest.mock("../../TypeEditor/IdentifierField", () => {
    const mockReact = jest.requireActual("react");
    return {
        IdentifierField: (props: {
            value: string;
            errorMsg?: string;
            errorHint?: string;
            onChange?: (value: string) => void;
            onFocus?: () => void;
            onValidationError?: (e: boolean) => void;
        }) => {
            const report = mockReact.useRef(props.onValidationError).current;
            mockNameReporters[props.value] = report;
            return mockReact.createElement(
                "div",
                null,
                mockReact.createElement("input", {
                    "data-testid": "identifier-field",
                    value: props.value,
                    onChange: (event: { target: { value: string } }) => props.onChange?.(event.target.value),
                    onFocus: () => props.onFocus?.(),
                }),
                props.errorMsg ? mockReact.createElement("span", { "data-testid": "name-error" }, props.errorMsg) : null,
                props.errorHint ? mockReact.createElement("span", { "data-testid": "name-error-hint" }, props.errorHint) : null,
                mockReact.createElement("button", {
                    "data-testid": `report-error-${props.value}`,
                    onClick: () => report?.(true),
                })
            );
        },
    };
});

// A record field row: its name and name error, and buttons for its inline record reporting and for deleting it.
jest.mock("../../TypeEditor/FieldEditor", () => {
    const mockReact = jest.requireActual("react");
    return {
        FieldEditor: (props: {
            member: Member;
            index: number;
            onChange: (member: Member) => void;
            nameError?: string;
            nameErrorHint?: string;
            onNameFocus?: () => void;
            onDelete: () => void;
            onRecordValidation: (e: boolean) => void;
        }) =>
            mockReact.createElement(
                "div",
                null,
                mockReact.createElement("input", {
                    "data-testid": "field-name",
                    value: props.member.name,
                    onChange: (event: { target: { value: string } }) =>
                        props.onChange({ ...props.member, name: event.target.value }),
                    onFocus: () => props.onNameFocus?.(),
                }),
                mockReact.createElement("button", {
                    "data-testid": `change-type-${props.index}`,
                    onClick: () => props.onChange({ ...props.member, type: "int" }),
                }),
                props.nameError ? mockReact.createElement("span", { "data-testid": "name-error" }, props.nameError) : null,
                props.nameErrorHint
                    ? mockReact.createElement("span", { "data-testid": "name-error-hint" }, props.nameErrorHint)
                    : null,
                mockReact.createElement("button", {
                    "data-testid": `nested-error-${props.member.name}`,
                    onClick: () => props.onRecordValidation(true),
                }),
                mockReact.createElement("button", {
                    "data-testid": `nested-ok-${props.member.name}`,
                    onClick: () => props.onRecordValidation(false),
                }),
                mockReact.createElement("button", { "data-testid": `delete-${props.member.name}`, onClick: props.onDelete })
            ),
    };
});

// The toolkit ships ES modules Jest does not load; the editors only need plain buttons and inputs from it.
jest.mock("@wso2/ui-toolkit", () => {
    const mockReact = jest.requireActual("react");
    const passThrough = (tag: string) => ({ children, appearance, tooltip, sx, buttonSx, ...rest }: any) =>
        mockReact.createElement(tag, rest, children);
    return {
        __esModule: true,
        Button: passThrough("button"),
        LinkButton: passThrough("button"),
        // An icon to click on, as the expand button has no text.
        Codicon: ({ name }: { name: string }) => mockReact.createElement("i", { "data-testid": `codicon-${name}` }),
        CheckBox: (): null => null,
        TextField: (): null => null,
    };
});

// A type field without the language server: a button stands in for it finding the type valid.
jest.mock("../../TypeEditor/TypeField", () => {
    const mockReact = jest.requireActual("react");
    return {
        TypeField: (props: { placeholder?: string; onValidationError?: (e: boolean) => void }) =>
            mockReact.createElement("button", {
                "data-testid": `type-ok-${props.placeholder}`,
                onClick: () => props.onValidationError?.(false),
            }),
    };
});

jest.mock("@wso2/ballerina-side-panel", () => ({
    readGraphQLReturnType: () => ({ type: "", returnsError: false }),
    writeGraphQLReturnType: () => "",
    revealSyntaxTogglesOnHover: "",
    TYPE_MODIFIER_INFO: {},
    TYPE_MODIFIERS: [] as string[],
    VALUE_TYPE_MODIFIERS: [] as string[],
}));

import { EnumEditor } from "../../TypeEditor/EnumEditor";
import { RecordEditor } from "../../TypeEditor/RecordEditor";
import { SchemaRecordEditor } from "../../TypeEditor/ContextBasedTypeEditor/SchemaRecordEditor";
import { ClassEditor } from "../../TypeEditor/ClassEditor";

const typeOf = (node: string, extra: Partial<Type> = {}): Type => ({
    name: "T",
    editable: true,
    metadata: { label: "T", description: "" },
    codedata: { node } as Type["codedata"],
    properties: {},
    members: [],
    ...extra,
});

const enumMember = (name: string): Member => ({ kind: "ENUM_MEMBER", name, type: "string", refs: [] });
const field = (name: string, type: string | Type = "string"): Member => ({ kind: "FIELD", name, type, refs: [] });
const inlineRecord = (): Type => typeOf("RECORD", { name: "" });
const method = (kind: TypeFunctionModel["kind"], accessor: string, name: string): TypeFunctionModel =>
    ({ kind, accessor, name, qualifiers: [], parameters: [], refs: [] });

/** The state the editor reported last, which is what Save follows. */
const lastReport = (onValidationError: jest.Mock): boolean => onValidationError.mock.calls.at(-1)?.[0];

/** The messages shown under a field. */
const nameErrors = () => screen.queryAllByTestId("name-error").map((node) => node.textContent);
/** The messages of fields that are only outlined, shown on hover. */
const nameErrorHints = () => screen.queryAllByTestId("name-error-hint").map((node) => node.textContent);

/** The positions of the rows, found by their name inputs, that hold the given marker. */
const rowsWith = (marker: string, nameTestId: string) => screen.getAllByTestId(nameTestId)
    .map((input, index) => (input.parentElement?.querySelector(`[data-testid="${marker}"]`) ? index : -1))
    .filter((index) => index >= 0);
/** The rows showing the message under them. */
const rowsWithError = (nameTestId = "identifier-field") => rowsWith("name-error", nameTestId);
/** The rows outlined, with the message on hover. */
const rowsWithHint = (nameTestId = "identifier-field") => rowsWith("name-error-hint", nameTestId);

/** Holds the type the way the form does, so the editor's own changes (such as a delete) come back to it. */
function Stateful(props: {
    initial: Type;
    onValidationError: (e: boolean) => void;
    editor: React.ComponentType<{ type: Type; onChange: (t: Type) => void; onValidationError: (e: boolean) => void }>;
}) {
    const [type, setType] = useState(props.initial);
    const Editor = props.editor;
    return <Editor type={type} onChange={setType} onValidationError={props.onValidationError} />;
}

describe("EnumEditor", () => {
    const Enum = (p: { type: Type; onChange: (t: Type) => void; onValidationError: (e: boolean) => void }) =>
        <EnumEditor {...p} />;

    it("shows the message under the first of two members that share a name, outlines the other, and reports an error", () => {
        const onValidationError = jest.fn();
        render(<EnumEditor type={typeOf("ENUM", { members: [enumMember("Admin"), enumMember("Admin")] })}
            onChange={jest.fn()} onValidationError={onValidationError} />);

        expect(nameErrors()).toEqual(["Member 'Admin' is already used in this enum."]);
        expect(rowsWithError()).toEqual([0]);
        expect(rowsWithHint()).toEqual([1]);
        expect(lastReport(onValidationError)).toBe(true);
    });

    it("shows the message under the member being edited, even when it is the first one", () => {
        const onValidationError = jest.fn();
        render(<Stateful editor={Enum} onValidationError={onValidationError}
            initial={typeOf("ENUM", { members: [enumMember("Admin"), enumMember("Sales")] })} />);

        fireEvent.change(screen.getAllByTestId("identifier-field")[0], { target: { value: "Sales" } });
        expect(rowsWithError()).toEqual([0]);
        expect(rowsWithHint()).toEqual([1]);
        expect(lastReport(onValidationError)).toBe(true);
    });

    it("moves the message to the clashing member that takes focus", () => {
        const onValidationError = jest.fn();
        render(<EnumEditor type={typeOf("ENUM", { members: [enumMember("Admin"), enumMember("Admin")] })}
            onChange={jest.fn()} onValidationError={onValidationError} />);

        fireEvent.focus(screen.getAllByTestId("identifier-field")[0]);
        expect(rowsWithError()).toEqual([0]);
        expect(rowsWithHint()).toEqual([1]);
        fireEvent.focus(screen.getAllByTestId("identifier-field")[1]);
        expect(rowsWithError()).toEqual([1]);
        expect(rowsWithHint()).toEqual([0]);
        expect(lastReport(onValidationError)).toBe(true);
    });

    it("shows another enum's clash under its first member, not under the member edited in the previous enum, also on the way back", () => {
        const enumA = typeOf("ENUM", { name: "A", members: [enumMember("X"), enumMember("Y"), enumMember("Y")] });
        const { rerender } = render(<EnumEditor onChange={jest.fn()} onValidationError={jest.fn()} type={enumA} />);
        fireEvent.focus(screen.getAllByTestId("identifier-field")[2]);
        expect(rowsWithError()).toEqual([2]);

        rerender(<EnumEditor onChange={jest.fn()} onValidationError={jest.fn()}
            type={typeOf("ENUM", { name: "B", members: [enumMember("Z"), enumMember("Z"), enumMember("Z")] })} />);
        expect(rowsWithError()).toEqual([0]);
        expect(rowsWithHint()).toEqual([1, 2]);

        rerender(<EnumEditor onChange={jest.fn()} onValidationError={jest.fn()} type={enumA} />);
        expect(rowsWithError()).toEqual([1]);
        expect(rowsWithHint()).toEqual([2]);
    });

    it("clears the error once a member is renamed", () => {
        const onValidationError = jest.fn();
        const { rerender } = render(<EnumEditor type={typeOf("ENUM", { members: [enumMember("Admin"), enumMember("Admin")] })}
            onChange={jest.fn()} onValidationError={onValidationError} />);
        rerender(<EnumEditor type={typeOf("ENUM", { members: [enumMember("Admin"), enumMember("Sales")] })}
            onChange={jest.fn()} onValidationError={onValidationError} />);

        expect(nameErrors()).toEqual([]);
        expect(nameErrorHints()).toEqual([]);
        expect(lastReport(onValidationError)).toBe(false);
    });

    it("drops a deleted member's error, so it does not keep Save disabled", () => {
        const onValidationError = jest.fn();
        render(<Stateful editor={Enum} onValidationError={onValidationError}
            initial={typeOf("ENUM", { members: [enumMember("Admin"), enumMember("Sales"), enumMember("Ops")] })} />);

        fireEvent.click(screen.getByTestId("report-error-Ops"));
        expect(lastReport(onValidationError)).toBe(true);

        fireEvent.click(screen.getByTestId("delete-member-2"));
        expect(lastReport(onValidationError)).toBe(false);
    });
});

// The schema record editor (context-based type editor) keeps the edited field the same way as the record editor.
describe.each([
    ["RecordEditor", RecordEditor],
    ["SchemaRecordEditor", SchemaRecordEditor],
] as const)("%s", (_name, RecordLike) => {
    const Record = (p: { type: Type; onChange: (t: Type) => void; onValidationError: (e: boolean) => void }) =>
        <RecordLike isAnonymous={false} {...p} />;
    const renderRecord = (names: string[], onValidationError = jest.fn()) => {
        render(<Stateful editor={Record} onValidationError={onValidationError}
            initial={typeOf("RECORD", { members: names.map((name) => field(name)) })} />);
        return onValidationError;
    };
    const nameInput = (index: number) => screen.getAllByTestId("field-name")[index];

    it("shows the message under the first of two fields that share a name, outlines the other, and reports an error", () => {
        const onValidationError = renderRecord(["name1", "'name1"]);

        expect(nameErrors()).toEqual(["Field 'name1' is already used in this record."]);
        expect(rowsWithError("field-name")).toEqual([0]);
        expect(rowsWithHint("field-name")).toEqual([1]);
        expect(lastReport(onValidationError)).toBe(true);
    });

    it("shows the message under the field renamed into a clash, and keeps it after blur", () => {
        const onValidationError = renderRecord(["name1", "name2"]);

        fireEvent.change(nameInput(1), { target: { value: "name1" } });
        expect(rowsWithError("field-name")).toEqual([1]);
        expect(rowsWithHint("field-name")).toEqual([0]);
        // The message stays when the field loses focus, so the rows below do not move as the user clicks away.
        fireEvent.blur(nameInput(1));
        expect(rowsWithError("field-name")).toEqual([1]);
        expect(lastReport(onValidationError)).toBe(true);
    });

    it("moves the message to the clashing field that takes focus", () => {
        renderRecord(["name1", "name1"]);

        fireEvent.focus(nameInput(1));
        expect(rowsWithError("field-name")).toEqual([1]);
        fireEvent.focus(nameInput(0));
        expect(rowsWithError("field-name")).toEqual([0]);
        expect(rowsWithHint("field-name")).toEqual([1]);
    });

    it("keeps the message on the edited clash when a unique name takes focus or another field's type changes", () => {
        renderRecord(["a", "a", "b"]);
        fireEvent.focus(nameInput(1));
        expect(rowsWithError("field-name")).toEqual([1]);

        fireEvent.focus(nameInput(2));
        expect(rowsWithError("field-name")).toEqual([1]);
        fireEvent.click(screen.getByTestId("change-type-2"));
        expect(rowsWithError("field-name")).toEqual([1]);
    });

    it("shows a clash that does not include the edited field under its own first field", () => {
        renderRecord(["x", "a", "a"]);
        fireEvent.focus(nameInput(0));

        expect(rowsWithError("field-name")).toEqual([1]);
        expect(rowsWithHint("field-name")).toEqual([2]);
    });

    it("shows another type's clash under its first field, not under the row edited in the previous type, also on the way back", () => {
        const props = { isAnonymous: false, onChange: jest.fn(), onValidationError: jest.fn() };
        const typeA = typeOf("RECORD", { name: "A", members: [field("x"), field("a"), field("a")] });
        const { rerender } = render(<RecordLike {...props} type={typeA} />);
        fireEvent.focus(nameInput(2));
        expect(rowsWithError("field-name")).toEqual([2]);

        rerender(<RecordLike {...props}
            type={typeOf("RECORD", { name: "B", members: [field("b"), field("b"), field("b")] })} />);
        expect(rowsWithError("field-name")).toEqual([0]);
        expect(rowsWithHint("field-name")).toEqual([1, 2]);

        // Back to the first type: the row edited in it before is not brought back.
        rerender(<RecordLike {...props} type={typeA} />);
        expect(rowsWithError("field-name")).toEqual([1]);
        expect(rowsWithHint("field-name")).toEqual([2]);
    });

    it("keeps the message on the edited field when a field above it is deleted", () => {
        const onValidationError = renderRecord(["x", "a", "a"]);

        fireEvent.focus(nameInput(2));
        expect(rowsWithError("field-name")).toEqual([2]);

        fireEvent.click(screen.getByTestId("delete-x"));
        expect(rowsWithError("field-name")).toEqual([1]);
        expect(rowsWithHint("field-name")).toEqual([0]);
        expect(lastReport(onValidationError)).toBe(true);
    });

    it("keeps one inline record's error when another inline record is valid", () => {
        const onValidationError = jest.fn();
        render(<RecordLike isAnonymous={false} type={typeOf("RECORD", { members: [field("a", inlineRecord()), field("b", inlineRecord())] })}
            onChange={jest.fn()} onValidationError={onValidationError} />);

        fireEvent.click(screen.getByTestId("nested-error-a"));
        fireEvent.click(screen.getByTestId("nested-ok-b"));
        expect(lastReport(onValidationError)).toBe(true);
    });

    it("drops a deleted inline record's error", () => {
        const onValidationError = jest.fn();
        render(<Stateful editor={Record} onValidationError={onValidationError}
            initial={typeOf("RECORD", { members: [field("a", inlineRecord()), field("b", inlineRecord())] })} />);

        fireEvent.click(screen.getByTestId("nested-error-a"));
        expect(lastReport(onValidationError)).toBe(true);

        fireEvent.click(screen.getByTestId("delete-a"));
        expect(lastReport(onValidationError)).toBe(false);
    });

    it("ignores the error of a field that is no longer an inline record", () => {
        const onValidationError = jest.fn();
        const { rerender } = render(<RecordLike isAnonymous={false} type={typeOf("RECORD", { members: [field("a", inlineRecord())] })}
            onChange={jest.fn()} onValidationError={onValidationError} />);
        fireEvent.click(screen.getByTestId("nested-error-a"));
        expect(lastReport(onValidationError)).toBe(true);

        rerender(<RecordLike isAnonymous={false} type={typeOf("RECORD", { members: [field("a", "string")] })}
            onChange={jest.fn()} onValidationError={onValidationError} />);
        expect(lastReport(onValidationError)).toBe(false);
    });
});

describe("ClassEditor", () => {
    const classOf = (functions: TypeFunctionModel[]) => typeOf("CLASS", { functions });

    it("names a resource method by accessor and path, and marks only the methods that clash", () => {
        const onValidationError = jest.fn();
        render(<ClassEditor isGraphql={false} onChange={jest.fn()} onValidationError={onValidationError}
            type={classOf([method("RESOURCE", "get", "users"), method("RESOURCE", "post", "users"), method("RESOURCE", "get", "users")])} />);

        expect(rowsWithError()).toEqual([0]);
        expect(rowsWithHint()).toEqual([2]);
        expect(nameErrors()).toEqual(["Resource method 'get users' is already used in this type."]);
        expect(nameErrorHints()).toEqual(["Resource method 'get users' is already used in this type."]);
        expect(lastReport(onValidationError)).toBe(true);
    });

    it("names a remote and a plain method by their kind, under the method that takes focus", () => {
        render(<ClassEditor isGraphql={false} onChange={jest.fn()} onValidationError={jest.fn()}
            type={classOf([method("REMOTE", "", "send"), method("FUNCTION", "", "send")])} />);

        fireEvent.focus(screen.getAllByTestId("identifier-field")[1]);
        expect(nameErrors()).toEqual(["Method 'send' is already used in this type."]);
        expect(nameErrorHints()).toEqual(["Remote method 'send' is already used in this type."]);
    });

    it("keeps a clash's message under its first method when a method outside the clash takes focus", () => {
        render(<ClassEditor isGraphql={false} onChange={jest.fn()} onValidationError={jest.fn()}
            type={classOf([method("REMOTE", "", "send"), method("REMOTE", "", "receive"), method("REMOTE", "", "send")])} />);

        fireEvent.focus(screen.getAllByTestId("identifier-field")[1]);
        expect(rowsWithError()).toEqual([0]);
        expect(rowsWithHint()).toEqual([2]);
    });

    it("calls a clashing GraphQL field a field", () => {
        render(<ClassEditor isGraphql={true} onChange={jest.fn()} onValidationError={jest.fn()}
            type={classOf([method("RESOURCE", "get", "books"), method("RESOURCE", "get", "books")])} />);

        expect(nameErrors()).toEqual(["Field 'books' is already used in this object."]);
        expect(nameErrorHints()).toEqual(["Field 'books' is already used in this object."]);
    });

    it("shows another class's clash under its first method, not under the method edited in the previous class, also on the way back", () => {
        const classA = { ...classOf([method("REMOTE", "", "a"), method("REMOTE", "", "b"), method("REMOTE", "", "b")]), name: "A" };
        const { rerender } = render(<ClassEditor isGraphql={false} onChange={jest.fn()} onValidationError={jest.fn()}
            type={classA} />);
        fireEvent.focus(screen.getAllByTestId("identifier-field")[2]);
        expect(rowsWithError()).toEqual([2]);

        rerender(<ClassEditor isGraphql={false} onChange={jest.fn()} onValidationError={jest.fn()}
            type={{ ...classOf([method("REMOTE", "", "c"), method("REMOTE", "", "c"), method("REMOTE", "", "c")]), name: "B" }} />);
        expect(rowsWithError()).toEqual([0]);
        expect(rowsWithHint()).toEqual([1, 2]);

        rerender(<ClassEditor isGraphql={false} onChange={jest.fn()} onValidationError={jest.fn()} type={classA} />);
        expect(rowsWithError()).toEqual([1]);
        expect(rowsWithHint()).toEqual([2]);
    });

    it("clears the error once a method is renamed", () => {
        const onValidationError = jest.fn();
        const { rerender } = render(<ClassEditor isGraphql={false} onChange={jest.fn()} onValidationError={onValidationError}
            type={classOf([method("REMOTE", "", "send"), method("REMOTE", "", "send")])} />);
        expect(lastReport(onValidationError)).toBe(true);

        rerender(<ClassEditor isGraphql={false} onChange={jest.fn()} onValidationError={onValidationError}
            type={classOf([method("REMOTE", "", "send"), method("REMOTE", "", "receive")])} />);
        expect(nameErrors()).toEqual([]);
        expect(nameErrorHints()).toEqual([]);
        expect(lastReport(onValidationError)).toBe(false);
    });

    describe("parameter form", () => {
        const param = (name: string) =>
            ({ kind: "PARAMETER", name, type: "int", refs: [] }) as TypeFunctionModel["parameters"][number];
        const withParam = (...names: string[]): TypeFunctionModel => ({
            ...method("REMOTE", "", "send"),
            parameters: (names.length ? names : ["id"]).map(param),
        });

        /** A form like TypeCreatorTab: it keeps the reported state and passes a new callback on every render. */
        function Form({ initial }: { initial: Type }) {
            const [type, setType] = useState(initial);
            const [hasError, setHasError] = useState(false);
            return (
                <>
                    <span data-testid="form-error">{String(hasError)}</span>
                    <ClassEditor isGraphql={false} type={type} onChange={setType}
                        onValidationError={(isError: boolean) => setHasError(isError)} />
                </>
            );
        }

        const openParam = (name: string) => {
            fireEvent.click(screen.getByTestId("codicon-chevron-right"));
            fireEvent.click(screen.getByText(name));
        };
        const formError = () => screen.getByTestId("form-error").textContent;
        const paramSave = () => screen.getByText("Save").closest("button");

        it("keeps a parameter field's error, so Save on the form and on the parameter stay disabled", () => {
            render(<Form initial={classOf([withParam()])} />);
            openParam("id");
            expect(paramSave()).not.toBeDisabled();

            fireEvent.click(screen.getByTestId("report-error-id"));

            expect(formError()).toBe("true");
            expect(paramSave()).toBeDisabled();
        });

        it("keeps the name error when the type field reports it is valid", () => {
            render(<Form initial={classOf([withParam()])} />);
            openParam("id");

            fireEvent.click(screen.getByTestId("report-error-id"));
            fireEvent.click(screen.getByTestId("type-ok-Parameter Type"));

            expect(formError()).toBe("true");
        });

        it("drops the parameter form's error when the form is closed or opened again", () => {
            render(<Form initial={classOf([withParam()])} />);
            openParam("id");
            fireEvent.click(screen.getByTestId("report-error-id"));

            fireEvent.click(screen.getByText("Cancel"));
            expect(formError()).toBe("false");

            fireEvent.click(screen.getByText("id"));
            expect(formError()).toBe("false");
            expect(paramSave()).not.toBeDisabled();
        });

        it("ignores a report that arrives after its form was closed and opened for another parameter", () => {
            render(<Form initial={classOf([withParam("id", "count")])} />);
            openParam("id");
            const lateReport = mockNameReporters.id;

            fireEvent.click(screen.getByText("Cancel"));
            fireEvent.click(screen.getByText("count"));
            act(() => lateReport(true));

            expect(formError()).toBe("false");
            expect(paramSave()).not.toBeDisabled();
        });

        it("does not count a collapsed method's form, and counts it again once the method is expanded", () => {
            render(<Form initial={classOf([withParam()])} />);
            openParam("id");
            fireEvent.click(screen.getByTestId("report-error-id"));

            fireEvent.click(screen.getByTestId("codicon-chevron-down"));
            expect(screen.queryByText("Cancel")).toBeNull();
            expect(formError()).toBe("false");

            fireEvent.click(screen.getByTestId("codicon-chevron-right"));
            expect(screen.getByText("Cancel")).toBeTruthy();
            expect(formError()).toBe("true");
        });

        it("closes the form and drops its error when its method is deleted", () => {
            render(<Form initial={classOf([withParam(), method("REMOTE", "", "receive")])} />);
            fireEvent.click(screen.getAllByTestId("codicon-chevron-right")[0]);
            fireEvent.click(screen.getByText("id"));
            fireEvent.click(screen.getByTestId("report-error-id"));

            // The first trash icon is the method's own; the ones after it are its parameters'.
            fireEvent.click(screen.getAllByTestId("codicon-trash")[0]);

            expect(screen.queryByText("Cancel")).toBeNull();
            expect(formError()).toBe("false");
        });

        it("keeps the form, and its error, on its method when an earlier method is deleted", () => {
            render(<Form initial={classOf([method("REMOTE", "", "receive"), withParam()])} />);
            fireEvent.click(screen.getAllByTestId("codicon-chevron-right")[1]);
            fireEvent.click(screen.getByText("id"));
            fireEvent.click(screen.getByTestId("report-error-id"));

            fireEvent.click(screen.getAllByTestId("codicon-trash")[0]);

            expect(screen.getAllByTestId("identifier-field").map((input) => (input as HTMLInputElement).value))
                .toEqual(["send", "id"]);
            expect(formError()).toBe("true");
        });

        it("counts a parameter name its method already has against the form's Save", () => {
            render(<Form initial={classOf([withParam()])} />);
            fireEvent.click(screen.getByTestId("codicon-chevron-right"));
            fireEvent.click(screen.getByText("Add Parameter"));
            const nameInput = () => screen.getAllByTestId("identifier-field").at(-1);

            fireEvent.change(nameInput(), { target: { value: "id" } });
            expect(nameErrors()).toEqual(["Parameter 'id' is already used in this method."]);
            expect(formError()).toBe("true");

            fireEvent.change(nameInput(), { target: { value: "key" } });
            expect(nameErrors()).toEqual([]);
            expect(formError()).toBe("false");
        });

        it("disables both Saves for a parameter renamed to a name its method already has", () => {
            render(<Form initial={classOf([withParam("id", "count")])} />);
            openParam("count");
            const nameInput = () => screen.getAllByTestId("identifier-field").at(-1);
            expect(paramSave()).not.toBeDisabled();

            fireEvent.change(nameInput(), { target: { value: "id" } });
            expect(nameErrors()).toEqual(["Parameter 'id' is already used in this method."]);
            expect(paramSave()).toBeDisabled();
            expect(formError()).toBe("true");

            fireEvent.change(nameInput(), { target: { value: "key" } });
            expect(nameErrors()).toEqual([]);
            expect(paramSave()).not.toBeDisabled();
            expect(formError()).toBe("false");
        });

        it("keeps editing the same parameter when one before it is deleted", () => {
            render(<Form initial={classOf([withParam("id", "count")])} />);
            openParam("count");

            // Trash icons: the method's, then one per parameter.
            fireEvent.click(screen.getAllByTestId("codicon-trash")[1]);

            expect(nameErrors()).toEqual([]);
            expect(paramSave()).not.toBeDisabled();
            expect(formError()).toBe("false");

            fireEvent.change(screen.getAllByTestId("identifier-field").at(-1), { target: { value: "total" } });
            fireEvent.click(paramSave());
            expect(screen.getAllByText(/^(total|count|id)$/).map((node) => node.textContent)).toEqual(["total"]);
        });

        it("closes the form when the parameter it edits is deleted", () => {
            render(<Form initial={classOf([withParam("id", "count")])} />);
            openParam("count");

            fireEvent.click(screen.getAllByTestId("codicon-trash")[2]);

            expect(screen.queryByText("Cancel")).toBeNull();
            expect(screen.getByText("id")).toBeTruthy();
            expect(formError()).toBe("false");
        });

        it("counts the errors of a parameter opened while another one's form is open", () => {
            render(<Form initial={classOf([withParam("id", "count")])} />);
            openParam("id");

            fireEvent.click(screen.getByText("count"));
            fireEvent.click(screen.getByTestId("report-error-count"));

            expect(formError()).toBe("true");
            expect(paramSave()).toBeDisabled();
        });
    });
});
