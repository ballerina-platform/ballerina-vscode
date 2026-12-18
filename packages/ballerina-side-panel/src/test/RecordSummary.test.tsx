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
import { act, fireEvent, render, screen } from "@testing-library/react";
import { RecordTypeField, TypeField } from "@wso2/ballerina-core";
import { childFields, optionalFieldCount, summaryItems } from "../components/editors/RecordSummary/summaryItems";
import { RecordSummary } from "../components/editors/RecordSummary/RecordSummary";

const leaf = (name: string, typeName: string, extra: Partial<TypeField> = {}): TypeField =>
    ({ name, typeName, optional: false, defaultable: false, selected: false, ...extra });

const rows = (fields: TypeField[], key = "k") =>
    summaryItems(fields, key).map(({ label, value, depth, unset }) => `${depth}:${label}=${value || unset}`);

// MongoDB's connection: a union for the server and one for the credential, each holding a record.
const mongo = (): TypeField => leaf("ConnectionParameters", "record", {
    fields: [
        leaf("serverAddress", "union", {
            selected: true,
            members: [
                leaf("ServerAddress", "record", {
                    selected: true,
                    fields: [leaf("host", "string", { defaultable: true }), leaf("port", "int", { defaultable: true })],
                }),
                leaf(undefined, "array", { memberType: leaf("ServerAddress", "record", { fields: [leaf("host", "string")] }) }),
            ],
        }),
        leaf("auth", "union", {
            optional: true,
            selected: true,
            members: [
                leaf("BasicAuthCredential", "record", {
                    selected: true,
                    fields: [leaf("username", "string", { value: "\"admin\"" }), leaf("password", "string"), leaf("database", "string")],
                }),
                leaf("X509Credential", "record", { fields: [leaf("username", "string")] }),
            ],
        }),
        leaf("options", "record", { optional: true, fields: [leaf("retryWrites", "boolean", { optional: true })] }),
    ],
});

describe("record summary rows", () => {
    it("heads each nested record with the type chosen for it, over its required and added fields", () => {
        expect(rows(childFields(mongo()))).toEqual([
            "0:Server Address=Server Address",
            "0:Auth=Basic Auth Credential",
            "1:Username=admin",
            "1:Password=Required",
            "1:Database=Required",
        ]);
    });

    it("reads a record given as an expression as that expression", () => {
        const deliverTo = leaf("deliverTo", "record", { selected: true, value: "address", fields: [leaf("city", "string")] });
        expect(rows([leaf("orderId", "string", { value: "orderId" }), deliverTo])).toEqual(["0:Order ID=orderId", "0:Deliver To=address"]);
    });

    it("shows a string template that is one interpolation as the name it reads", () => {
        expect(rows([leaf("token", "string", { value: "string `${apiToken}`" })])).toEqual(["0:Token=apiToken"]);
    });

    it("shows an empty string as \"\", not as a field left unset", () => {
        const name = leaf("name", "string", { selected: true, value: "\"\"" });
        const label = leaf("label", "string", { optional: true, selected: true, value: "\"\"" });
        expect(rows([name, label])).toEqual(["0:Name=\"\"", "0:Label=\"\""]);
    });

    it("heads a record set to nil with None", () => {
        const proxy = leaf("proxy", "union", { selected: true, members: [
            leaf("ProxyConfig", "record", { fields: [leaf("host", "string")] }), leaf("", "()", { selected: true })] });
        expect(rows([proxy])).toContain("0:Proxy=None");
    });

    it("reads nil items of a list as None", () => {
        const nil = (): TypeField => leaf("", "union", { selected: true, value: "", members: [leaf("", "int"), leaf("", "()", { selected: true })] });
        const counts = leaf("counts", "array", { selected: true, elements: [leaf("", "int", { value: "1" }), nil()] });
        expect(rows([counts])).toContain("0:Counts=1, None");
    });

    it("says None for an empty field that takes nil, and Default for an added one left empty", () => {
        const managerId = leaf("managerId", "union", { value: "()", members: [leaf(undefined, "int"), leaf(undefined, "()")] });
        const timeout = leaf("timeout", "decimal", { defaultable: true, selected: true });
        expect(rows([managerId, timeout])).toEqual(["0:Manager ID=None", "0:Timeout=Default"]);
    });

    it("numbers list items and gives the list its size", () => {
        const item = (path: string) => leaf(undefined, "record", { name: "Rule", fields: [leaf("path", "string", { value: `"${path}"` })] });
        const rules = leaf("rules", "array", {
            selected: true,
            memberType: leaf("Rule", "record", { fields: [leaf("path", "string")] }),
            elements: [item("/a"), item("/b")],
        });
        expect(rows([rules])).toEqual(["0:Rules=2 items", "1:1=Rule", "2:Path=/a", "1:2=Rule", "2:Path=/b"]);
    });

    it("counts the optional fields a record takes, not the records that only hold more", () => {
        expect(optionalFieldCount(childFields(mongo()))).toBe(4);
    });
});

describe("record summary card", () => {
    const recordTypeField = { key: "connection", property: {}, recordTypeMembers: [{ type: "ConnectionParameters" }] } as unknown as RecordTypeField;

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const renderCard = (value: string, loadRecord: jest.Mock, onOpen = jest.fn()) => render(
        <RecordSummary fieldKey="connection" recordTypeField={recordTypeField} value={value} loadRecord={loadRecord} onOpen={onOpen}>
            <span>code</span>
        </RecordSummary>
    );

    const settle = () => act(async () => {
        jest.runOnlyPendingTimers();
        for (let tick = 0; tick < 5; tick++) {
            await Promise.resolve();
        }
    });

    it("summarizes the loaded record and opens the record dialog when clicked", async () => {
        const loadRecord = jest.fn().mockResolvedValue(mongo());
        const onOpen = jest.fn();
        renderCard("{serverAddress: {}}", loadRecord, onOpen);
        await settle();
        expect(loadRecord).toHaveBeenCalledWith(recordTypeField, "{serverAddress: {}}");
        const card = screen.getByTestId("record-summary-connection");
        expect(card.textContent).toContain("Basic Auth Credential");
        fireEvent.click(card);
        expect(onOpen).toHaveBeenCalled();
    });

    it("summarizes an empty field as the new record it would hold", async () => {
        const options = leaf("options", "record", { optional: true, fields: [leaf("retryWrites", "boolean", { optional: true })] });
        const loadRecord = jest.fn().mockResolvedValue(leaf("ConnectionParameters", "record", {
            fields: [leaf("url", "string", { optional: true }), options],
        }));
        renderCard("", loadRecord);
        await settle();
        expect(loadRecord).toHaveBeenCalledWith(recordTypeField, "");
        expect(screen.getByTestId("record-summary-connection").textContent).toContain("Using defaults · 2 optional fields");
    });

    it("keeps the code when the value can't be read as the record", async () => {
        renderCard("foo()", jest.fn().mockResolvedValue(undefined));
        await settle();
        expect(screen.getByText("code")).toBeTruthy();
        expect(screen.queryByTestId("record-summary-connection")).toBeNull();
    });

    it("reads only the latest value when it changes while the last one loads", async () => {
        let release: (record: TypeField) => void;
        const loadRecord = jest.fn()
            .mockReturnValueOnce(new Promise((resolve) => { release = resolve; }))
            .mockResolvedValueOnce(leaf("R", "record", { fields: [leaf("name", "string", { value: "\"new\"" })] }));
        const { rerender } = renderCard("{name: \"old\"}", loadRecord);
        await settle();
        rerender(
            <RecordSummary fieldKey="connection" recordTypeField={recordTypeField} value={"{name: \"new\"}"} loadRecord={loadRecord} onOpen={jest.fn()}>
                <span>code</span>
            </RecordSummary>
        );
        await settle();
        await act(async () => { release(leaf("R", "record", { fields: [leaf("name", "string", { value: "\"old\"" })] })); });
        expect(screen.getByTestId("record-summary-connection").textContent).toContain("new");
        expect(screen.getByTestId("record-summary-connection").textContent).not.toContain("old");
    });

    it("reads the value again when the field's type changes", async () => {
        const loadRecord = jest.fn()
            .mockResolvedValueOnce(leaf("A", "record", { fields: [leaf("host", "string", { value: "\"a\"" })] }))
            .mockResolvedValueOnce(leaf("B", "record", { fields: [leaf("url", "string", { value: "\"b\"" })] }));
        const { rerender } = renderCard("{}", loadRecord);
        await settle();
        const other = { ...recordTypeField, recordTypeMembers: [{ type: "OtherParameters" }] } as unknown as RecordTypeField;
        rerender(
            <RecordSummary fieldKey="connection" recordTypeField={other} value="{}" loadRecord={loadRecord} onOpen={jest.fn()}>
                <span>code</span>
            </RecordSummary>
        );
        await settle();
        expect(loadRecord).toHaveBeenLastCalledWith(other, "{}");
        expect(screen.getByTestId("record-summary-connection").textContent).toContain("URL");
    });
});
