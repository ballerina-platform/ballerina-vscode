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

// L2: what the form actually shows for a `readonly & record` field. The dispatcher picks a
// renderer by `typeName`, so an un-normalized intersection is not just mislabelled — it is a leaf
// with no way to reach the fields inside it (product-integrator#1839). Rendered from the captured
// graphql payload with the field pre-selected, so no click is needed: jsdom trips on the
// requestAnimationFrame work that a real click would start.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";

import { TypeField } from "@wso2/ballerina-core";
import { loadFixture } from "@wso2/test-config/fixtures";

// The core barrel pulls in ESM-only LS transport modules that jest cannot load, so only what this
// tree reads from it is stubbed: `keywords` (utils/getFieldName escapes reserved field names) and
// the optionality helpers, taken from their real leaf module so the required/optional split under
// test is the shipped one.
jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    keywords: [] as string[],
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/optionality-utils"),
    // Field labels are shown in plain form (`issue\-number` as `issue-number`)
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/source-name-utils"),
}));

// Stubbed so the assertions read the rendered labels, not a toolkit abstraction over them.
jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    Button: ({ children, onClick }: any) => <button onClick={onClick}>{children}</button>,
    Codicon: (): null => null,
    Icon: (): null => null,
    Dropdown: (): null => null,
    Tooltip: ({ children }: any) => <>{children}</>,
    Typography: ({ children, className }: any) => <span className={className}>{children}</span>,
    ThemeColors: new Proxy({}, { get: () => "#000" }),
}));

jest.mock("@vscode/webview-ui-toolkit/react", () => ({
    __esModule: true,
    VSCodeCheckbox: ({ checked, onClick }: any) => <input type="checkbox" readOnly checked={!!checked} onClick={onClick} />,
}));

import { ParameterBranch } from "../../../../../../views/BI/HelperPaneNew/Components/RecordConstructView/ParameterBranch";
import { matchesQuery } from "../../../../../../views/BI/HelperPaneNew/Components/RecordConstructView/TreeRow";
import { normalizeIntersections } from "../../../../../../views/BI/HelperPaneNew/Components/RecordConstructView/utils/intersection";
import { shownFields } from "../../../../../../views/BI/HelperPaneNew/Components/RecordFormView/model";

declare global {
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const GRAPHQL_CONFIG = "graphql-resource-config.json";

/** The captured record config, with the `readonly & ServerCacheConfig` field ticked. */
function graphqlResourceConfig(): TypeField {
    const { recordConfig } = loadFixture(__dirname, "utils", "fixtures", "recordConfigs", GRAPHQL_CONFIG) as
        { recordConfig: TypeField };
    const cacheConfig = recordConfig.fields?.find((field) => field.name === "cacheConfig");
    expect(cacheConfig).toBeDefined();
    cacheConfig!.selected = true;
    return recordConfig;
}

describe("ParameterBranch on a readonly & record field", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const renderFields = (config: TypeField) => {
        act(() => {
            root.render(
                <ParameterBranch parameters={config.fields ?? []} depth={1} onChange={(): void => undefined} />
            );
        });
        return container.textContent ?? "";
    };

    it("opens the fields of the intersected record once normalized", () => {
        const text = renderFields(normalizeIntersections(graphqlResourceConfig()));

        expect(text).toContain("Cache Config");
        expect(text).toContain("ServerCacheConfig");
        ["Enabled", "Max Age", "Max Size"].forEach((field) => expect(text).toContain(field));
    });

    it("never labels a field with the `intersection` type name", () => {
        expect(renderFields(normalizeIntersections(graphqlResourceConfig()))).not.toContain("intersection");
    });

    it("is a dead end without normalization", () => {
        // Pins what the fix changes: the leaf renderer shows the raw type name and nothing opens.
        const text = renderFields(graphqlResourceConfig());

        expect(text).toContain("intersection");
        expect(text).not.toContain("Enabled");
    });
});

describe("ParameterBranch on a field that holds an expression of its own", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it("keeps the expression rather than pick a member for it", () => {
        const proxy: TypeField = {
            typeName: "union", name: "proxy", selected: true, value: "defaultProxy",
            members: [
                { typeName: "record", name: "ProxyConfig", fields: [{ typeName: "string", name: "host" }] },
                { typeName: "()" },
            ],
        };
        act(() => {
            root.render(<ParameterBranch parameters={[proxy]} depth={2} onChange={(): void => undefined} />);
        });
        expect(proxy.members!.some((member) => member.selected)).toBe(false);
        expect(proxy.value).toBe("defaultProxy");
    });

    it("lists no fields under a record that holds one, so none is ticked behind it", () => {
        const address: TypeField = {
            typeName: "record", name: "address", selected: true, value: "homeAddress",
            fields: [{ typeName: "string", name: "street" }],
        };
        act(() => {
            root.render(<ParameterBranch parameters={[address]} depth={2} onChange={(): void => undefined} />);
        });
        expect(container.textContent).not.toContain("Street");
        expect(address.fields![0].selected).toBeFalsy();
    });

    it("still picks a member for a union that holds none", () => {
        const proxy: TypeField = {
            typeName: "union", name: "proxy", selected: true,
            members: [
                { typeName: "record", name: "ProxyConfig", fields: [{ typeName: "string", name: "host" }] },
                { typeName: "()" },
            ],
        };
        act(() => {
            root.render(<ParameterBranch parameters={[proxy]} depth={2} onChange={(): void => undefined} />);
        });
        // A required field that takes nil starts at None, as the form shows it empty.
        expect(proxy.members!.map((member) => !!member.selected)).toEqual([false, true]);
    });
});

describe("ParameterBranch row names", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    it("names a union's types in words in its picker, as the form does", () => {
        const proxy: TypeField = {
            typeName: "union", name: "proxy", selected: true,
            members: [
                { typeName: "record", name: "ProxyConfig", typeInfo: { name: "ProxyConfig", orgName: "ballerina", moduleName: "http" }, fields: [], selected: true },
                { typeName: "()" },
            ],
        };
        act(() => {
            root.render(<ParameterBranch parameters={[proxy]} depth={2} onChange={(): void => undefined} />);
        });
        const picker = container.querySelector("select[aria-label='proxy Type']") as HTMLSelectElement;
        expect(Array.from(picker.options).map((option) => option.textContent)).toEqual(["Proxy Config", "None"]);
    });

    it("lists a record's fields in the form's order: required first, records of fields last", () => {
        // time:Civil as the language server lists it: its own optional fields before those of the records it includes.
        const civil: TypeField[] = [
            { typeName: "record", name: "utcOffset", optional: true, selected: true, fields: [{ typeName: "int", name: "hours", selected: true }] },
            { typeName: "string", name: "timeAbbrev", optional: true, selected: true },
            { typeName: "int", name: "year", selected: true },
            { typeName: "int", name: "month", selected: true },
            { typeName: "decimal", name: "second", defaultable: true, selected: true },
        ] as TypeField[];
        act(() => {
            root.render(<ParameterBranch parameters={civil} depth={2} onChange={(): void => undefined} />);
        });
        const rows = Array.from(container.querySelectorAll("[aria-label^='Include '], [aria-label$=' is required']"))
            .map((row) => row.getAttribute("aria-label").replace(/^Include | is required$/g, ""));
        expect(rows).toEqual(["Year", "Month", "Second", "Time Abbrev", "Utc Offset", "Hours"]);
        expect(shownFields({ typeName: "record", name: "Civil", fields: civil } as TypeField).map((field) => field.name))
            .toEqual(["year", "month", "second", "timeAbbrev", "utcOffset"]);
    });

    it("shows the type of a value a nilable field holds, not None", () => {
        const doc: TypeField = { typeName: "union", name: "doc", selected: true, value: "xml `<a/>`",
            members: [{ typeName: "xml" }, { typeName: "()" }] };
        act(() => {
            root.render(<ParameterBranch parameters={[doc]} depth={2} onChange={(): void => undefined} />);
        });
        expect((container.querySelector("select[aria-label='doc Type']") as HTMLSelectElement).value).toBe("xml");
    });

    it("tick an optional record to fill it in, not to set it to ()", () => {
        const keepAlive: TypeField = {
            typeName: "union", name: "keepAlive", optional: true,
            members: [{ typeName: "()" }, { typeName: "record", name: "KeepAliveConfig", fields: [] }],
        };
        act(() => {
            root.render(<ParameterBranch parameters={[keepAlive]} depth={2} onChange={(): void => undefined} />);
        });
        act(() => (container.querySelector("button[title='keepAlive']") as HTMLButtonElement).click());
        expect(keepAlive.members!.map((member) => !!member.selected)).toEqual([false, true]);
    });

    it("tick an optional field from its name, and leave unticking, which clears its value, to its box", () => {
        const host: TypeField = { typeName: "string", name: "host", optional: true, selected: false };
        const name = () => container.querySelector("button[title='host']") as HTMLButtonElement;
        act(() => {
            root.render(<ParameterBranch parameters={[host]} depth={2} onChange={(): void => undefined} />);
        });
        act(() => name().click());
        expect(host.selected).toBe(true);
        act(() => name().click());
        expect(host.selected).toBe(true);
        act(() => (container.querySelector("[aria-label='Include Host']") as HTMLButtonElement).click());
        expect(host.selected).toBe(false);
    });

    it("keeps a list in a filtered tree when one of its items holds a matching field", () => {
        const servers: TypeField = {
            typeName: "array", name: "servers", selected: true, memberType: { typeName: "record", fields: [] },
            elements: [{ typeName: "record", selected: true, fields: [{ typeName: "string", name: "host", selected: true }] }],
        };
        expect(matchesQuery(servers, "host")).toBe(true);
        expect(matchesQuery(servers, "port")).toBe(false);
    });

    it("folds a record from a button the keyboard reaches, which says whether it is open", () => {
        const auth: TypeField = { typeName: "record", name: "auth", selected: true, fields: [{ typeName: "string", name: "token", selected: true }] };
        act(() => {
            root.render(<ParameterBranch parameters={[auth]} depth={1} onChange={(): void => undefined} />);
        });
        const fold = container.querySelector("[aria-label='Collapse Auth']") as HTMLButtonElement;
        expect(fold.tabIndex).toBe(0);
        expect(fold.getAttribute("aria-expanded")).toBe("true");
    });

    it("keep a required list as [] when its last item is removed, and leave an optional one out", () => {
        const list = (optional: boolean): TypeField => ({
            typeName: "array", name: optional ? "tags" : "filters", optional, selected: true,
            memberType: { typeName: "string" }, elements: [{ typeName: "string", value: "\"a\"", selected: true }],
        });
        const filters = list(false);
        const tags = list(true);
        act(() => {
            root.render(<ParameterBranch parameters={[filters, tags]} depth={1} onChange={(): void => undefined} />);
        });
        for (let i = 0; i < 2; i++) {
            act(() => (container.querySelector("[aria-label='Remove Item 1']") as HTMLElement).click());
        }
        expect([filters.selected, filters.elements]).toEqual([true, []]);
        expect([tags.selected, tags.elements]).toEqual([false, []]);
    });

    it("add an enum list's item as the enum with the picked name, so the item writes that name", () => {
        const levels: TypeField = {
            typeName: "array", name: "levels", optional: true, selected: true, elements: [],
            memberType: { typeName: "enum", members: [{ typeName: "LOW", name: "LOW" }, { typeName: "HIGH", name: "HIGH" }] },
        };
        act(() => {
            root.render(<ParameterBranch parameters={[levels]} depth={1} onChange={(): void => undefined} />);
        });
        const add = Array.from(container.querySelectorAll("button")).find((button) => button.textContent!.trim() === "Add")!;
        act(() => add.click());
        expect(levels.elements![0].typeName).toBe("enum");
        expect(levels.elements![0].members!.map((member) => !!member.selected)).toEqual([true, false]);
    });
});

// The picked member has no field name of its own, so a row for it read as a bare `*`.
describe("ParameterBranch on a union of a value and a list of values", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const scopes = (picked: number): TypeField => ({
        typeName: "union", name: "scopes", optional: true, selected: true,
        members: [
            { typeName: "string", selected: picked === 0 },
            { typeName: "array", memberType: { typeName: "string" }, selected: picked === 1 },
        ],
    });
    const render = (field: TypeField) => act(() => {
        root.render(<ParameterBranch parameters={[field]} depth={2} onChange={(): void => undefined} />);
    });
    const bareStar = () => Array.from(container.querySelectorAll("*"))
        .some((el) => el.children.length === 0 && el.textContent === "*");

    it("adds the list's items right under the union's row, with no row for the member", () => {
        render(scopes(1));
        expect(container.textContent).toContain("Add string");
        expect(bareStar()).toBe(false);
    });

    it("shows nothing under the union's row for a plain value", () => {
        render(scopes(0));
        expect(container.querySelectorAll('[data-testid="parameter-branch"]')).toHaveLength(1);
        expect(bareStar()).toBe(false);
    });
});
