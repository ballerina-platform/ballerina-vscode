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

import { ExpressionProperty, PropertyModel } from "@wso2/ballerina-core";
import { FormField } from "../../Form/types";
import { assistTypes } from "./fieldKinds";
import { describeForm, keysWithin, treeFields, writeFields } from "./formFields";
import { plainText } from "./StructuredFieldAssist";
import { formVariables } from "./rowShapes";

const field = (key: string, fieldType: string, extra: Partial<FormField> = {}): FormField => ({
    key, label: key, type: fieldType, optional: false, editable: true, enabled: true, documentation: "", value: "",
    types: [{ fieldType, selected: true } as FormField["types"][number]], ...extra,
});
const property = (label: string, fieldType: string, value: string, extra: Partial<PropertyModel> = {}) =>
    ({ metadata: { label, description: "" }, types: [{ fieldType, ballerinaType: "int", selected: true }], value, editable: true, enabled: true, ...extra }) as PropertyModel;
const branch = (label: string, enabled: boolean, properties: Record<string, PropertyModel> = {}) =>
    ({ metadata: { label, description: "" }, enabled, types: [{ fieldType: "FORM", selected: true }], properties }) as unknown as PropertyModel;

// The HTTP listener chooser as the service init model gives it to the form.
const listener = field("configureListener", "CHOICE", {
    advanced: true, documentation: "Configure the HTTP listener for the service",
    choices: [
        branch("Shared Listener (Port 9090)", true),
        branch("Custom Listener", false, {
            port: property("Port", "NUMBER", "9090"),
            listenerVarName: property("Listener Name", "IDENTIFIER", "aiListener"),
        }),
    ],
});
const servicePath = field("basePath", "SERVICE_PATH", { value: "/ai-agent" });
const toProperty = (formField: FormField) => ({ types: formField.types, value: formField.value }) as ExpressionProperty;

const writer = (values: Record<string, unknown>) => ({
    getValues: () => values,
    setValue: jest.fn((key: string, value: unknown) => { values[key] = value; }),
});

describe("form fields for the Copilot", () => {
    it("lists the fields of a choice not selected, with the choice they need", () => {
        const tree = treeFields([servicePath, listener]);
        expect(tree.map((entry) => entry.field.key)).toEqual(["basePath", "configureListener", "port", "listenerVarName"]);
        expect(tree[2].when).toEqual([{ path: "configureListener", values: ["Custom Listener"] }]);
    });

    it("offers a choice by its labels and reads the selected one", () => {
        const { slots } = describeForm(treeFields([listener]), {}, toProperty);
        expect(slots[0].value).toBe("Shared Listener (Port 9090)");
        expect(slots[0].property.types[0]).toMatchObject({ fieldType: "SINGLE_SELECT", options: [{ value: "Shared Listener (Port 9090)" }, { value: "Custom Listener" }] });
        expect(describeForm(treeFields([listener]), { configureListener: 1 }, toProperty).slots[0].value).toBe("Custom Listener");
        expect(slots[1]).toMatchObject({ path: "port", value: "9090", property: { types: [{ fieldType: "EXPRESSION", ballerinaType: "int" }] } });
    });

    it("switches to the choice a written field needs, then writes it", () => {
        const values: Record<string, unknown> = { configureListener: 0 };
        const form = writer(values);
        expect(writeFields(treeFields([listener]), { port: "9099" }, form)).toEqual(["configureListener", "port"]);
        expect(values).toEqual({ configureListener: 1, port: "9099" });
        expect(form.setValue).toHaveBeenCalledWith("port", "9099", { shouldDirty: true, shouldValidate: true });
    });

    it("writes a choice as its index and a conditional checkbox as a boolean", () => {
        const conditional = field("useAuth", "CONDITIONAL_FIELDS", {
            choices: [branch("on", true, { token: property("Token", "EXPRESSION", "") }), branch("off", false)],
        });
        const values: Record<string, unknown> = { useAuth: false };
        writeFields(treeFields([listener, conditional]), { configureListener: "Custom Listener", token: "apiToken" }, writer(values));
        expect(values).toEqual({ configureListener: 1, useAuth: true, token: "apiToken" });
    });

    it("flattens sections and keeps one field per key, merging branches of the same choice", () => {
        const options = field("existingListener", "DROPDOWN_CHOICE", {
            dynamicFormFields: { a: [field("host", "EXPRESSION")], b: [field("host", "EXPRESSION")] },
        });
        const section = field("settings", "GROUP_SECTION", { advanceProps: [options, field("timeout", "EXPRESSION")] });
        const tree = treeFields([section]);
        expect(tree.map((entry) => entry.field.key)).toEqual(["existingListener", "host", "timeout"]);
        expect(tree[1].when).toEqual([{ path: "existingListener", values: ["a", "b"] }]);
    });

    it("counts the fields a choice nests as within its section", () => {
        expect(keysWithin([listener])).toEqual(["configureListener", "port", "listenerVarName"]);
    });

    it("offers a list as rows and writes the rows back as the list its editor holds", () => {
        const origins = field("allowOrigins", "EXPRESSION_SET", {
            types: [{ fieldType: "EXPRESSION_SET", ballerinaType: "string[]", selected: true } as FormField["types"][number]],
        });
        const tree = treeFields([origins]);
        const values: Record<string, unknown> = { allowOrigins: ["\"https://a.com\"", ""] };
        const { slots, groups } = describeForm(tree, values, toProperty);
        expect(slots).toEqual([]);
        expect(groups).toMatchObject([{
            id: "allowOrigins", rows: [{ value: "\"https://a.com\"" }],
            item: [{ key: "value", property: { types: [{ fieldType: "EXPRESSION", ballerinaType: "string" }] } }],
        }]);
        writeFields(tree, { allowOrigins: [{ value: "\"https://a.com\"" }, { value: "\"https://b.com\"" }] }, writer(values));
        expect(values.allowOrigins).toEqual(["\"https://a.com\"", "\"https://b.com\""]);
    });

    it("writes maps, headers and picks in the shape their editors hold", () => {
        const typedAs = (fieldType: string, extra: object = {}) => ({ types: [{ fieldType, selected: true, ...extra } as FormField["types"][number]] });
        const headers = field("headers", "HEADER_SET", { items: ["string", "int"] });
        const config = field("schemaRegistryConfig", "REPEATABLE_MAP", typedAs("REPEATABLE_MAP", { ballerinaType: "map<string>" }));
        const scopes = field("scopes", "MULTIPLE_SELECT", { items: ["read", "write"] });
        const values: Record<string, unknown> = { headers: [{ name: "X-Id", type: "string", optional: false }], schemaRegistryConfig: { url: { value: "\"http://r\"" } }, scopes: "read" };
        const tree = treeFields([headers, config, scopes]);
        expect(describeForm(tree, values, toProperty).groups.map((group) => group.rows)).toEqual([
            [{ name: "X-Id", type: "string", optional: "false" }],
            [{ key: "url", value: "\"http://r\"" }],
            [{ value: "read" }],
        ]);
        writeFields(tree, {
            headers: [{ name: "X-Id", type: "string", optional: "false" }, { name: "X-Limit", type: "int", optional: "true" }],
            schemaRegistryConfig: [],
            scopes: [{ value: "read" }, { value: "write" }],
        }, writer(values));
        expect(values).toEqual({
            headers: [{ name: "X-Id", type: "string", optional: false }, { name: "X-Limit", type: "int", optional: true }],
            schemaRegistryConfig: "",
            scopes: ["read", "write"],
        });
    });

    it("writes parameter rows as the parameter editor keeps them, keeping an edited parameter", () => {
        const person = { id: 0, key: "person", value: "Person person", icon: "", identifierEditable: false, identifierRange: { startLine: { line: 1, offset: 2 } }, formValues: { type: "Person", variable: "person", required: true } };
        const params = field("parameters", "PARAM_MANAGER", {
            editable: false,
            value: [person],
            paramManagerProps: {
                paramValues: [person],
                formFields: [field("type", "TYPE"), field("variable", "IDENTIFIER"), field("required", "FLAG", { optional: true })],
                inScope: true,
                handleParameter: (param: any) => ({ ...param, key: param.formValues.variable, value: `${param.formValues.type} ${param.formValues.variable}` }),
            },
        } as Partial<FormField>);
        const tree = treeFields([params]);
        expect(describeForm(tree, {}, toProperty).groups[0]).toMatchObject({
            rowField: "parameters",
            rowLabel: "Parameter",
            declares: { name: "variable", type: "type" },
            rows: [{ type: "Person", variable: "person", required: "true" }],
            item: [{ key: "type", property: { types: [{ fieldType: "TYPE" }] } }, { key: "variable" }, { key: "required", property: { optional: true } }],
        });
        const values: Record<string, unknown> = { parameters: [person] };
        writeFields(tree, { parameters: [{ type: "Person", variable: "person" }, { type: "string", variable: "reason", required: "true" }] }, writer(values));
        expect(values.parameters).toMatchObject([
            // A part the row leaves out keeps its value.
            { id: 0, key: "person", identifierRange: person.identifierRange, formValues: { type: "Person", variable: "person", required: true } },
            { id: 1, key: "reason", value: "string reason", identifierEditable: true, formValues: { type: "string", variable: "reason", required: true } },
        ]);
    });

    it("offers parameters as the form's variables only when the form puts them in scope", () => {
        const param = { id: 0, key: "path", value: "string path", icon: "", formValues: { type: "string", variable: "path" } };
        const params = (inScope?: boolean) => field("parameters", "PARAM_MANAGER", {
            value: [param],
            paramManagerProps: { paramValues: [param], formFields: [field("type", "TYPE"), field("variable", "IDENTIFIER")], inScope },
        } as unknown as Partial<FormField>);
        expect(formVariables([params(true)], { parameters: [param] })).toEqual([{ name: "path", type: "string" }]);
        expect(formVariables([params()], { parameters: [param] })).toEqual([]);
        const unfinished = { ...param, formValues: { type: "string", variable: "a[b" } };
        expect(formVariables([params(true)], { parameters: [unfinished] })).toEqual([]);
        expect(describeForm(treeFields([params()]), {}, toProperty).groups[0].declares).toBeUndefined();
    });

    it("keeps a hidden parameter in its place", () => {
        const hidden = { id: 0, key: "caller", value: "http:Caller caller", icon: "", hidden: true, formValues: { type: "http:Caller", variable: "caller" } };
        const shown = { id: 1, key: "id", value: "string id", icon: "", formValues: { type: "string", variable: "id" } };
        const params = field("parameters", "PARAM_MANAGER", {
            value: [hidden, shown],
            paramManagerProps: { paramValues: [hidden, shown], formFields: [field("type", "TYPE"), field("variable", "IDENTIFIER")] },
        } as unknown as Partial<FormField>);
        const values: Record<string, unknown> = { parameters: [hidden, shown] };
        writeFields(treeFields([params]), { parameters: [{ type: "string", variable: "id" }, { type: "int", variable: "count" }] }, writer(values));
        expect((values.parameters as { key: string }[]).map((param) => param.key)).toEqual(["caller", "id", ""]);
    });

    it("offers a tool's approval as on or off", () => {
        const approval = field("requiresApproval", "AGENT_TOOL_APPROVAL", { value: false });
        const values: Record<string, unknown> = { requiresApproval: false };
        expect(describeForm(treeFields([approval]), values, toProperty).slots[0]).toMatchObject({ value: "false", property: { types: [{ fieldType: "FLAG" }] } });
        writeFields(treeFields([approval]), { requiresApproval: "true" }, writer(values));
        expect(values.requiresApproval).toBe(true);
    });

    it("offers a field in Text mode by its expression type and opens that mode for a value text can't hold", () => {
        const topics = field("topics", "TEXT", {
            value: "\"myTopic\"",
            types: [
                { fieldType: "TEXT", ballerinaType: "string", selected: true },
                { fieldType: "REPEATABLE_LIST", ballerinaType: "string[]", selected: false },
                { fieldType: "EXPRESSION", ballerinaType: "string|string[]", selected: false },
            ] as FormField["types"],
        });
        expect(assistTypes(topics).find((type) => type.selected)).toMatchObject({ fieldType: "TEXT", ballerinaType: "string|string[]" });
        expect(topics.types[0].selected).toBe(true);

        writeFields(treeFields([topics]), { topics: "\"orders\"" }, writer({}));
        expect(topics.types.map((type) => type.selected)).toEqual([true, false, false]);
        writeFields(treeFields([topics]), { topics: "[\"orders\", \"refunds\"]" }, writer({}));
        expect(topics.types.map((type) => type.selected)).toEqual([false, false, true]);
    });

    it("treats a variable's action-or-expression mode as its expression mode and keeps the text mode's type when that mode has none", () => {
        const note = field("expression", "TEXT", {
            types: [
                { fieldType: "TEXT", ballerinaType: "string", selected: true },
                { fieldType: "ACTION_OR_EXPRESSION", selected: false },
            ] as FormField["types"],
        });
        expect(assistTypes(note).find((type) => type.selected)).toMatchObject({ fieldType: "TEXT", ballerinaType: "string" });

        writeFields(treeFields([note]), { expression: "order.note" }, writer({}));
        expect(note.types.map((type) => type.selected)).toEqual([false, true]);
    });

    it("keeps a field's types when it has no expression mode to switch to", () => {
        const name = field("name", "TEXT", { types: [{ fieldType: "TEXT", ballerinaType: "string", selected: true }] as FormField["types"] });
        expect(assistTypes(name)).toBe(name.types);
        writeFields(treeFields([name]), { name: "orderId" }, writer({}));
        expect(name.types[0].selected).toBe(true);
    });

    it("leaves out hidden, disabled and read-only fields and kinds not offered yet", () => {
        const tree = treeFields([
            field("hiddenOne", "EXPRESSION", { hidden: true }),
            field("off", "EXPRESSION", { enabled: false }),
            field("readOnly", "EXPRESSION", { editable: false }),
            field("connection", "CONNECTION"),
            field("kept", "TEXTAREA"),
        ]);
        expect(tree.map((entry) => entry.field.key)).toEqual(["kept"]);
    });
});

describe("plainText", () => {
    it("takes the text of a string literal or of a template with nothing interpolated", () => {
        expect(plainText(`"Review the pull request.\\nThen reply."`)).toBe("Review the pull request.\nThen reply.");
        expect(plainText("string `Summarize the change.`")).toBe("Summarize the change.");
        expect(plainText("`Plain template`")).toBe("Plain template");
    });

    it("refuses a value that needs the flow", () => {
        expect(plainText("string `Hello ${name}`")).toBeUndefined();
        expect(plainText("prefix + \" text\"")).toBeUndefined();
        expect(plainText("order.note")).toBeUndefined();
    });
});
