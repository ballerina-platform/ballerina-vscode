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

// L2: renaming a configurable an existing connection's record field already uses, in the Record Configuration modal
// (a Salesforce client's `config`). The modal opens on the configurables' values, and renaming one asks first, then
// renames it across the project at once; the modal and the connection form then use the new name.
//
// The modal runs as it does in the connection form, with its RPCs answered by a small stand-in for the language
// server: the record model and source follow the record's text, and the configurables preview reports, as the
// language server does, a reference to a declared configurable as one the connection already uses.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import type {
    ConnectionConfigurableChoices,
    ConnectionConfigurablePreview,
    ConnectionConfigurablesResponse,
    FormDiagnostics,
    RecordTypeField,
    TypeField
} from "@wso2/ballerina-core";

jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    keywords: [] as string[],
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/optionality-utils"),
    ...jest.requireActual("@wso2/ballerina-core/lib/utils/source-name-utils"),
    getPrimaryInputType: (): undefined => undefined,
    getSecondaryInputType: (): undefined => undefined,
}));

jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    HelperPane: { Body: ({ children }: any) => <div>{children}</div> },
    Button: ({ children, onClick }: any) => <button type="button" onClick={onClick}>{children}</button>,
    LinkButton: ({ children, onClick }: any) => <button type="button" onClick={onClick}>{children}</button>,
    Codicon: ({ name }: any) => <i data-codicon={name} />,
    Icon: ({ name }: any) => <i data-icon={name} />,
    Tooltip: ({ children }: any) => <>{children}</>,
    Typography: ({ children }: any) => <span>{children}</span>,
    ErrorBanner: ({ errorMsg, action }: any) => <span>{errorMsg}{action}</span>,
    ProgressRing: () => <span data-testid="progress-ring" />,
    Dropdown: (): null => null,
    SearchBox: ({ value, onChange, placeholder }: any) => (
        <input placeholder={placeholder} value={value ?? ""} onChange={(event) => onChange(event.target.value)} />
    ),
    TextField: ({ id, value, onTextChange }: any) => (
        <input data-testid={id} value={value ?? ""} onChange={(event) => onTextChange(event.target.value)} />
    ),
    Confirm: ({ message, confirmText, onConfirm }: any) => (
        <div role="dialog">
            <span>{message}</span>
            <button type="button" onClick={() => onConfirm(false)}>Cancel</button>
            <button type="button" onClick={() => onConfirm(true)}>{confirmText}</button>
        </div>
    ),
    ThemeColors: new Proxy({}, { get: () => "#000" }),
}));

jest.mock("@vscode/webview-ui-toolkit/react", () => ({
    __esModule: true,
    VSCodeCheckbox: ({ checked, onChange, onClick, ...rest }: any) => (
        <input type="checkbox" checked={!!checked} onChange={onChange ?? (() => undefined)} onClick={onClick}
            data-testid={rest["data-testid"]} />
    ),
}));

jest.mock("@wso2/ballerina-side-panel", () => {
    const React = jest.requireActual("react");
    // Text mode's config, without CodeMirror's ES modules: a string literal or template shows as its text.
    class StringTemplateEditorConfig {
        getIsValueCompatible(value: string) {
            return !value || /^("(?:[^"\\]|\\.)*"|string `[^`]*`)$/.test(value.trim());
        }
        serializeValue(value: string) {
            const trimmed = value.trim();
            return trimmed.startsWith("string `") ? trimmed.slice(8, -1) : trimmed.startsWith("\"") ? JSON.parse(trimmed) : value;
        }
        deserializeValue(text: string) {
            return text ? `string \`${text}\`` : text;
        }
    }
    const Context = React.createContext(null);
    const FieldAssistContext = React.createContext(null);
    return {
        __esModule: true,
        ...jest.requireActual("../../../../../../../ballerina-side-panel/src/utils/formatMethodName.ts"),
        Context,
        FieldProvider: ({ children }: any) => <>{children}</>,
        // The Copilot assist around the code view's editor: a test applies a value as Copilot would.
        FieldAssistContext,
        DialogFieldAssist: ({ children, onApply, fieldChanges }: any) => {
            mockApplyAssist = onApply;
            mockFieldChanges = fieldChanges;
            return <FieldAssistContext.Provider value={{ open: (): undefined => undefined, isOpen: false, fix: mockAssistFix }}>{children}</FieldAssistContext.Provider>;
        },
        FixButton: ({ onClick }: any) => <button type="button" onClick={onClick}>Fix</button>,
        // A text field's editor as an input of its text; the code view's editor as a text box the test types code into.
        ChipExpressionEditorComponent: ({ value, onChange, configuration }: any) => (mockFormContext = React.useContext(Context)) && configuration instanceof StringTemplateEditorConfig ? (
            <input value={configuration.serializeValue(value ?? "")}
                onChange={(event) => onChange(configuration.deserializeValue(event.target.value), 0)} />
        ) : (
            <textarea data-testid="code-editor" value={value ?? ""} onChange={(event) => onChange(event.target.value, 0)} />
        ),
        ExpandedEditor: (): null => null,
        HeaderButton: ({ active, ...props }: any) => <button {...props} />,
        RecordConfigExpressionEditorConfig: class { },
        StringTemplateEditorConfig,
        getPropertyFromFormField: () => ({}),
        TypeChip: ({ label }: any) => <span>{label}</span>,
        ModeToggle: ({ secondary, onChange, testId }: any) => (
            <span data-testid={testId} data-secondary={String(secondary)}>
                <button type="button" data-testid={`${testId}-primary`} onClick={() => onChange(false)} />
                <button type="button" data-testid={`${testId}-secondary`} onClick={() => onChange(true)} />
            </span>
        ),
        get InputMode() {
            return jest.requireActual(
                "../../../../../../../ballerina-side-panel/src/components/editors/MultiModeExpressionEditor/ChipExpressionEditor/types.ts"
            ).InputMode;
        },
    };
});

jest.mock(
    "@wso2/ballerina-side-panel/lib/components/editors/MultiModeExpressionEditor/ChipExpressionEditor/components/FloatingButtonIcons",
    () => ({ __esModule: true, MinimizeIcon: (): null => null })
);
jest.mock(
    "@wso2/ballerina-side-panel/lib/components/editors/MultiModeExpressionEditor/ChipExpressionEditor/ChipExpressionDefaultConfig",
    () => ({ __esModule: true, ChipExpressionEditorDefaultConfiguration: class { } })
);

jest.mock("react-markdown", () => ({ __esModule: true, default: (): null => null }));
jest.mock("../../../../../components/Skeletons", () => ({
    __esModule: true,
    RecordFormSkeleton: () => <div data-testid="record-form-skeleton" />,
}));

/**
 * The connection form's diagnostics. Like the form's, the requests share one debounce: only the last one asked for
 * answers, when the test says so, unless every request is answered straight away.
 */
let DIAGNOSTICS: FormDiagnostics["diagnostics"] = [];
/** The record's own diagnostics, when they differ from its fields'. */
let RECORD_DIAGNOSTICS: FormDiagnostics["diagnostics"] | undefined;
/** Whether the checks fail, as the forms report a language server call that failed. */
let checksFail = false;
let answerEveryDiagnosticsRequest = true;
let lastDiagnosticsRequest: (() => void) | undefined;
/** The property each check last sent, by key. */
let checkedProperties: Record<string, { imports?: Record<string, string> }> = {};
/** Applies a value as the modal's Copilot does. */
let mockApplyAssist: ((expression: string, imports?: Record<string, string>) => void) | undefined;
/** How the modal's Copilot asks for a value's changes, field by field, to review. */
let mockFieldChanges: ((before: string, after: string) => Promise<{ path?: string; revert: () => void }[] | undefined>) | undefined;
/** The property each completion request sent. */
let completionProperties: { types?: { ballerinaType?: string }[] }[] = [];
/** What the modal's Copilot was asked to fix. */
const mockAssistFix = jest.fn();
/** The form context the modal gives its fields' editors, which the data browser reports imports to. */
let mockFormContext: { updateImports: (key: string, imports: Record<string, string>) => void } | undefined;
const getExpressionFormDiagnostics: FormExpressionEditorProps["getExpressionFormDiagnostics"] =
    async (_show, _expression, key, property, setDiagnosticsInfo) => {
        checkedProperties[key] = property;
        lastDiagnosticsRequest = () => setDiagnosticsInfo(checksFail ? { key, diagnostics: [], checkFailed: true }
            : { key, diagnostics: key === "expression" ? RECORD_DIAGNOSTICS ?? DIAGNOSTICS : DIAGNOSTICS });
        if (answerEveryDiagnosticsRequest) {
            lastDiagnosticsRequest();
        }
    };

const rpcClient = {
    getCommonRpcClient: () => ({ getCurrentProjectTomlValues: async () => ({}) }),
    getBIDiagramRpcClient: () => ({
        getRecordModelFromSource: async ({ expr }: { expr: string }) => ({ recordConfig: modelOf(expr) }),
        getRecordSource: async ({ type }: { type: TypeField }) => ({ recordValue: sourceOf(type) }),
    }),
};
jest.mock("@wso2/ballerina-rpc-client", () => ({ __esModule: true, useRpcContext: () => ({ rpcClient }) }));

import { ConfigureRecordPage, RecordConfigurablesSupport } from "../../../../../views/BI/HelperPaneNew/Views/RecordConfigModal";
import type { ConfigurableRenameRequest } from "../../../../../views/BI/HelperPaneNew/Components/RecordFormView/configurables";
import type { FormExpressionEditorProps } from "@wso2/ballerina-side-panel";

declare global {
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
// The modal is written for the automatic JSX runtime the webview build uses; this suite compiles JSX to React calls.
(globalThis as unknown as { React: typeof React }).React = React;

/** Where each configurable is declared, by name: the module's configurables as the source declares them. */
let DECLARATIONS: Record<string, { filePath: string; line: number; offset: number }>;
const declared = () => ({
    salesforceClientBaseUrl1: { filePath: "/project/config.bal", line: 8, offset: 20 },
    salesforceClientAuthToken1: { filePath: "/project/config.bal", line: 9, offset: 20 },
});
/** Config.toml: the configurables' values, by name. */
const CONFIG_TOML: Record<string, string> = {
    salesforceClientBaseUrl1: "\"https://sss.com\"",
    salesforceClientAuthToken1: "\"12345\"",
};
const PATHS = ["baseUrl", "auth.token"];
const SOURCE = "{baseUrl: salesforceClientBaseUrl1, auth: {token: salesforceClientAuthToken1}}";

/** The record's two string fields as the text gives them: `baseUrl` and `auth.token`. */
function valuesOf(source: string): Record<string, string> {
    return {
        baseUrl: /baseUrl:\s*([^,}]+)/.exec(source)?.[1].trim() ?? "",
        "auth.token": /token:\s*([^,}]+)/.exec(source)?.[1].trim() ?? "",
    };
}

function modelOf(source: string): TypeField {
    const values = valuesOf(source);
    return {
        typeName: "record", name: "ConnectionConfig", selected: true,
        fields: [
            { typeName: "string", name: "baseUrl", selected: true, value: values.baseUrl },
            {
                typeName: "record", name: "auth", selected: true, typeInfo: { orgName: "ballerina", moduleName: "http", name: "BearerTokenConfig" },
                fields: [{ typeName: "string", name: "token", selected: true, value: values["auth.token"] }],
            },
        ],
    } as TypeField;
}

function sourceOf(record: TypeField): string {
    const baseUrl = record.fields![0].value;
    const token = record.fields![1].fields![0].value;
    return `{baseUrl: ${baseUrl}, auth: {token: ${token}}}`;
}

/**
 * The language server's preview of the connection: a field referring to a declared configurable uses it, with its
 * value from Config.toml; a literal becomes the configurable the user's choice names (the generated name otherwise).
 */
/**
 * The init parameter the record is given for, as the language server names it, and the key of its property in the
 * form. A parameter named as a flow node's own property (a MongoDB client's `connection`) is keyed `$connection`.
 */
let PARAMETER: { name: string; key: string };

function languageServerPreview(recordValue: string, choices: ConnectionConfigurableChoices): ConnectionConfigurablesResponse {
    const values = valuesOf(recordValue);
    const shown: Record<string, string> = {};
    const configurables = PATHS.flatMap((path): ConnectionConfigurablePreview[] => {
        const value = values[path];
        // An empty value, and one Config.toml can't hold (a bell), stay in source, with no configurable.
        if (value === "" || value.includes("\\u{7") || value.includes("\u0007")) {
            shown[path] = value;
            return [];
        }
        if (DECLARATIONS[value]) {
            shown[path] = value;
            return [{
                parameter: PARAMETER.name, key: PARAMETER.key, fieldPath: path, name: value, type: "string",
                exists: true, kept: false,
                existing: true, value: CONFIG_TOML[value], declaration: DECLARATIONS[value],
            } as ConnectionConfigurablePreview];
        }
        const name = choices[path]?.name ?? `salesforceClient${path === "baseUrl" ? "BaseUrl" : "AuthToken"}`;
        // A value the user keeps stays in source; its line still shows the name it would get.
        if (choices[path]?.keep) {
            shown[path] = value;
            return [{
                parameter: PARAMETER.name, key: PARAMETER.key, fieldPath: path, name, type: "string", exists: false,
                kept: true, existing: false,
            } as ConnectionConfigurablePreview];
        }
        shown[path] = name;
        const existing = !!choices[path]?.existing && !!DECLARATIONS[name];
        return [{
            parameter: PARAMETER.name, key: PARAMETER.key, fieldPath: path, name, type: "string", exists: existing,
            kept: false, existing,
            declaration: existing ? DECLARATIONS[name] : undefined,
        } as ConnectionConfigurablePreview];
    });
    return {
        configurables,
        arguments: {
            [PARAMETER.key]: `{baseUrl: ${shown.baseUrl}, auth: {token: ${shown["auth.token"]}}}`
        },
    } as ConnectionConfigurablesResponse;
}

const RECORD_TYPE_FIELD = {
    key: "config",
    property: { metadata: { label: "Config" }, optional: false, types: [] },
    recordTypeMembers: [{ type: "ConnectionConfig", kind: "RECORD_TYPE", packageInfo: "ballerinax:salesforce:8.0.0", selected: true }],
} as unknown as RecordTypeField;

const flush = async () => {
    for (let i = 0; i < 5; i++) {
        await act(async () => { await Promise.resolve(); });
    }
};

describe.each([
    { parameter: { name: "config", key: "config" }, fieldKey: "config" },
    // The language server names the parameter, and keys its property apart from a flow node's own `connection`.
    { parameter: { name: "connection", key: "$connection" }, fieldKey: "$connection" },
])("configurables in the Record Configuration modal, for the parameter $parameter.name", ({ parameter, fieldKey }) => {
    let container: HTMLDivElement;
    let root: Root;
    let support: RecordConfigurablesSupport;
    let sent: ConnectionConfigurableChoices;
    let languageServerRename: jest.Mock<Promise<boolean>, [ConfigurableRenameRequest]>;
    let onChange: jest.Mock<void, [string, boolean?]>;

    beforeEach(async () => {
        jest.useFakeTimers();
        PARAMETER = parameter;
        DECLARATIONS = declared();
        sent = {};
        onChange = jest.fn();
        DIAGNOSTICS = [];
        RECORD_DIAGNOSTICS = undefined;
        checksFail = false;
        answerEveryDiagnosticsRequest = true;
        lastDiagnosticsRequest = undefined;
        checkedProperties = {};
        completionProperties = [];
        languageServerRename = jest.fn(async ({ from, to }: ConfigurableRenameRequest) => {
            // The source now declares and uses the configurable by its new name; Config.toml is left as it was.
            DECLARATIONS[to] = DECLARATIONS[from];
            delete DECLARATIONS[from];
            return true;
        });
        support = {
            initialChoices: {},
            preview: async (recordValue, choices) => languageServerPreview(recordValue, choices),
            onChoicesChange: (choices) => { sent = choices; },
            rename: (request) => languageServerRename(request),
            newConnection: true,
        };
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        openModal(SOURCE);
        await flush();
    });

    /** Opens the modal on the record's source, in a form that checks diagnostics unless told otherwise. */
    const openModal = (currentValue: string, diagnostics = true) => act(() => root.render(
        <ConfigureRecordPage
            fileName="/project/connections.bal"
            targetLineRange={{ startLine: { line: 30, offset: 0 }, endLine: { line: 35, offset: 3 } } as any}
            onChange={onChange}
            currentValue={currentValue}
            recordTypeField={{ ...RECORD_TYPE_FIELD, key: fieldKey }}
            onClose={() => undefined}
            getHelperPane={() => null}
            triggerCharacters={[]}
            configurables={support}
            formContext={{
                expressionEditor: {
                    rpcManager: { getExpressionTokens: async (): Promise<number[]> => [] },
                    getExpressionFormDiagnostics: diagnostics ? getExpressionFormDiagnostics : undefined,
                    retrieveCompletions: async (_value: string, property: { types?: { ballerinaType?: string }[] }) => {
                        completionProperties.push(property);
                    },
                } as any,
                popupManager: { addPopup: () => undefined, removeLastPopup: () => undefined, closePopup: () => undefined },
                nodeInfo: { kind: "NEW_CONNECTION" },
            }}
        />
    ));

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        jest.useRealTimers();
    });

    const byTestId = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
    const fieldInput = (path: string) => byTestId(`record-form-${path}`)?.querySelector("input") as HTMLInputElement;
    const button = (label: string) => Array.from(container.querySelectorAll("button"))
        .find((element) => element.textContent === label || element.getAttribute("aria-label") === label)!;

    const rename = (path: string, name: string) => {
        act(() => byTestId(`record-form-configurable-rename-${path}`)!.click());
        const input = byTestId(`record-form-configurable-name-input-${path}`) as HTMLInputElement;
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, name);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        act(() => button("Done").click());
    };

    it("gives the parent a value typed just before the modal closes", async () => {
        const input = fieldInput("baseUrl");
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "https://closing");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        onChange.mockClear();
        // Closed before the form's pause for typing is over.
        act(() => root.unmount());
        await flush();
        expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining("https://closing"), true);
    });

    it("gives the parent an edit whose source failed to generate when the modal closes", async () => {
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
        const original = rpcClient.getBIDiagramRpcClient;
        let fail = true;
        rpcClient.getBIDiagramRpcClient = () => ({
            ...original(),
            getRecordSource: async (request: { type: TypeField }) => {
                if (fail) {
                    throw new Error("connection lost");
                }
                return original().getRecordSource(request);
            },
        });
        try {
            const input = fieldInput("baseUrl");
            act(() => {
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "https://failed");
                input.dispatchEvent(new Event("input", { bubbles: true }));
            });
            await act(async () => { jest.advanceTimersByTime(500); });
            await flush();
            onChange.mockClear();
            fail = false;
            act(() => root.unmount());
            await flush();
            expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining("https://failed"), true);
        } finally {
            rpcClient.getBIDiagramRpcClient = original;
            consoleError.mockRestore();
        }
    });

    it("gives the parent an edit typed while an earlier one's source was generated, when the modal closes", async () => {
        const typeUrl = (url: string) => {
            const input = fieldInput("baseUrl");
            act(() => {
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, url);
                input.dispatchEvent(new Event("input", { bubbles: true }));
            });
        };
        const original = rpcClient.getBIDiagramRpcClient;
        let releaseFirst: (() => void) | undefined;
        let delayed = true;
        rpcClient.getBIDiagramRpcClient = () => ({
            ...original(),
            getRecordSource: (request: { type: TypeField }) => {
                const answer = original().getRecordSource(request);
                if (!delayed) {
                    return answer;
                }
                delayed = false;
                return new Promise((resolve) => { releaseFirst = () => resolve(answer); });
            },
        });
        try {
            typeUrl("https://first");
            await act(async () => { jest.advanceTimersByTime(300); });
            typeUrl("https://second");
            await act(async () => { releaseFirst!(); });
            await flush();
            onChange.mockClear();
            act(() => root.unmount());
            await flush();
            expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining("https://second"), true);
        } finally {
            rpcClient.getBIDiagramRpcClient = original;
        }
    });

    // Without the module, the language server cannot import it to find a union member the value must name.
    it("writes the source of a record opened from its value with the module of its type", async () => {
        const original = rpcClient.getBIDiagramRpcClient;
        const requests: { codedata?: object }[] = [];
        rpcClient.getBIDiagramRpcClient = () => ({
            ...original(),
            getRecordSource: (request: { type: TypeField; codedata?: object }) => {
                requests.push(request);
                return original().getRecordSource(request);
            },
        });
        try {
            const input = fieldInput("baseUrl");
            act(() => {
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "https://edited");
                input.dispatchEvent(new Event("input", { bubbles: true }));
            });
            await act(async () => { jest.advanceTimersByTime(500); });
            await flush();
            expect(requests.at(-1)?.codedata).toMatchObject({ org: "ballerinax", module: "salesforce", version: "8.0.0" });
        } finally {
            rpcClient.getBIDiagramRpcClient = original;
        }
    });

    const typeCode = (code: string) => {
        const editor = byTestId("code-editor") as HTMLTextAreaElement;
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(editor, code);
            editor.dispatchEvent(new Event("input", { bubbles: true }));
        });
    };

    it("leaves a model brought in from code alone when the opening preview answers after it", async () => {
        act(() => root.unmount());
        root = createRoot(container);
        let release: () => void = () => undefined;
        let calls = 0;
        support = {
            ...support,
            preview: (recordValue, choices) => {
                calls++;
                const answer = languageServerPreview(recordValue, choices);
                return calls === 1 ? new Promise((resolve) => { release = () => resolve(answer); }) : Promise.resolve(answer);
            },
        };
        openModal(SOURCE);
        await flush();
        act(() => byTestId("record-view-switch")!.click());
        typeCode("{baseUrl: \"https://code\", auth: {token: \"t\"}}");
        // The form waits for the opening preview, which answers only now, about the model the code replaced.
        act(() => byTestId("record-view-switch")!.click());
        await flush();
        await act(async () => { release(); });
        await flush();
        expect(fieldInput("baseUrl").value).toBe("https://code");
    });

    it("brings code into the form's model in a form that checks no diagnostics", async () => {
        act(() => root.unmount());
        root = createRoot(container);
        openModal(SOURCE, false);
        await flush();
        act(() => byTestId("record-view-switch")!.click());
        typeCode("{baseUrl: \"https://code\", auth: {token: salesforceClientAuthToken1}}");
        act(() => byTestId("record-view-switch")!.click());
        await flush();
        expect(fieldInput("baseUrl").value).toBe("https://code");
    });

    it("stays on code with errors rather than show the form on the model it can't become", async () => {
        act(() => byTestId("record-view-switch")!.click());
        const start = { line: 0, character: 0 };
        DIAGNOSTICS = [{ range: { start, end: start }, severity: 1, message: "missing value" }];
        typeCode("{baseUrl: , auth: {token: salesforceClientAuthToken1}}");
        act(() => byTestId("record-view-switch")!.click());
        await flush();
        expect(byTestId("record-view-switch")?.getAttribute("aria-pressed")).toBe("true");
        expect(byTestId("record-form-skeleton")).toBeNull();
    });

    it("stays on code whose model couldn't be read, and reads it again on the next switch", async () => {
        const original = rpcClient.getBIDiagramRpcClient;
        let fail = true;
        rpcClient.getBIDiagramRpcClient = () => ({
            ...original(),
            getRecordModelFromSource: async (request: { expr: string }) => {
                if (fail) {
                    throw new Error("connection lost");
                }
                return original().getRecordModelFromSource(request);
            },
        });
        try {
            act(() => byTestId("record-view-switch")!.click());
            typeCode("{baseUrl: \"https://retry\", auth: {token: salesforceClientAuthToken1}}");
            act(() => byTestId("record-view-switch")!.click());
            await flush();
            expect(byTestId("record-view-switch")?.getAttribute("aria-pressed")).toBe("true");

            fail = false;
            act(() => byTestId("record-view-switch")!.click());
            await flush();
            expect(byTestId("record-view-switch")?.getAttribute("aria-pressed")).toBe("false");
            expect(fieldInput("baseUrl").value).toBe("https://retry");
        } finally {
            rpcClient.getBIDiagramRpcClient = original;
        }
    });

    it("shows the form once code reaches the model, though its own diagnostics request was dropped", async () => {
        act(() => byTestId("record-view-switch")!.click());
        answerEveryDiagnosticsRequest = false;
        typeCode("{baseUrl: \"https://typed\", auth: {token: salesforceClientAuthToken1}}");
        act(() => byTestId("record-view-switch")!.click());
        expect(byTestId("record-form-skeleton")).not.toBeNull();
        // The display's request for the same code comes later and replaces the sync's, which never answers.
        await act(async () => { jest.advanceTimersByTime(300); });
        await act(async () => { lastDiagnosticsRequest!(); });
        await flush();
        expect(byTestId("record-form-skeleton")).toBeNull();
        expect(byTestId("record-view-switch")?.getAttribute("aria-pressed")).toBe("false");
        expect(fieldInput("baseUrl").value).toBe("https://typed");
    });

    it("stays on code whose diagnostics never come, and tries again on the next switch", async () => {
        act(() => byTestId("record-view-switch")!.click());
        answerEveryDiagnosticsRequest = false;
        typeCode("{baseUrl: \"https://typed\", auth: {token: salesforceClientAuthToken1}}");
        act(() => byTestId("record-view-switch")!.click());
        await act(async () => { jest.advanceTimersByTime(5000); });
        await flush();
        expect(byTestId("record-view-switch")?.getAttribute("aria-pressed")).toBe("true");

        answerEveryDiagnosticsRequest = true;
        act(() => byTestId("record-view-switch")!.click());
        await flush();
        expect(byTestId("record-view-switch")?.getAttribute("aria-pressed")).toBe("false");
        expect(fieldInput("baseUrl").value).toBe("https://typed");
    });

    it("keeps code typed while the form's last edit was still being written", async () => {
        const original = rpcClient.getBIDiagramRpcClient;
        let releaseFirst: (() => void) | undefined;
        let delayed = true;
        rpcClient.getBIDiagramRpcClient = () => ({
            ...original(),
            getRecordSource: (request: { type: TypeField }) => {
                const answer = original().getRecordSource(request);
                if (!delayed) {
                    return answer;
                }
                delayed = false;
                return new Promise((resolve) => { releaseFirst = () => resolve(answer); });
            },
        });
        try {
            const input = fieldInput("baseUrl");
            act(() => {
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "https://form");
                input.dispatchEvent(new Event("input", { bubbles: true }));
            });
            // Switching writes the form's edit; the user types code before that write answers.
            act(() => byTestId("record-view-switch")!.click());
            typeCode("{baseUrl: \"https://code\", auth: {token: salesforceClientAuthToken1}}");
            await act(async () => { releaseFirst!(); });
            await flush();
            expect((byTestId("code-editor") as HTMLTextAreaElement).value).toContain("https://code");
            // A user edit, with no imports to bring in.
            expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining("https://code"), true, true, undefined);
        } finally {
            rpcClient.getBIDiagramRpcClient = original;
        }
    });

    it("opens on the configurables the record uses, with their values", () => {
        expect(byTestId("record-form-configurable-name-auth.token")?.textContent).toBe("salesforceClientAuthToken1");
        expect(byTestId("record-form-configurable-name-baseUrl")?.textContent).toBe("salesforceClientBaseUrl1");
        expect(fieldInput("auth.token").value).toBe("12345");
        expect(fieldInput("baseUrl").value).toBe("https://sss.com");
    });

    it("shows the configurables' names in the code view, and each name's value beside it", async () => {
        // The preview of the values the form opened on, before the code view shows what saving writes.
        for (let step = 0; step < 3; step++) {
            await act(async () => { jest.advanceTimersByTime(500); });
            await flush();
        }
        act(() => byTestId("record-view-switch")!.click());
        await flush();
        expect((byTestId("code-editor") as HTMLTextAreaElement).value)
            .toBe("{baseUrl: salesforceClientBaseUrl1, auth: {token: salesforceClientAuthToken1}}");
        const entries = Array.from(byTestId("record-code-configurables")!.querySelectorAll("span"))
            .map((span) => span.textContent);
        expect(entries.join(" ")).toContain("salesforceClientBaseUrl1 = \"https://sss.com\"");
        expect(entries.join(" ")).toContain("salesforceClientAuthToken1 = \"12345\"");
    });

    it("shows the values in the code view until a preview of the choices just made says which names saving writes", async () => {
        for (let step = 0; step < 3; step++) {
            await act(async () => { jest.advanceTimersByTime(500); });
            await flush();
        }
        // Unchecked, then straight to the code view, before the next preview answers.
        act(() => byTestId("record-form-configurable-toggle-baseUrl")!.click());
        act(() => byTestId("record-view-switch")!.click());
        const code = (byTestId("code-editor") as HTMLTextAreaElement).value;
        expect(code).toContain("\"https://sss.com\"");
        expect(code).not.toContain("salesforceClientBaseUrl1");
    });

    it("keeps an edited connection's literal in the code view until the user makes it configurable", async () => {
        // An edited connection: baseUrl is a literal in its source, the token a configurable it already uses.
        act(() => root.unmount());
        root = createRoot(container);
        support = { ...support, newConnection: false };
        openModal("{baseUrl: \"https://lit\", auth: {token: salesforceClientAuthToken1}}");
        await flush();
        const settle = async () => {
            for (let step = 0; step < 3; step++) {
                await act(async () => { jest.advanceTimersByTime(500); });
                await flush();
            }
        };
        await settle();
        expect((byTestId("record-form-configurable-toggle-baseUrl") as HTMLInputElement).checked).toBe(false);
        act(() => byTestId("record-view-switch")!.click());
        expect((byTestId("code-editor") as HTMLTextAreaElement).value)
            .toBe("{baseUrl: \"https://lit\", auth: {token: salesforceClientAuthToken1}}");

        act(() => byTestId("record-view-switch")!.click());
        await flush();
        act(() => byTestId("record-form-configurable-toggle-baseUrl")!.click());
        await settle();
        act(() => byTestId("record-view-switch")!.click());
        expect((byTestId("code-editor") as HTMLTextAreaElement).value)
            .toBe("{baseUrl: salesforceClientBaseUrl, auth: {token: salesforceClientAuthToken1}}");
        expect(sent).toEqual({ baseUrl: {}, "auth.token": { name: "salesforceClientAuthToken1", existing: true } });
    });

    it("keeps a field switched to its expression mode as it is, rather than make it configurable", async () => {
        for (let step = 0; step < 3; step++) {
            await act(async () => { jest.advanceTimersByTime(500); });
            await flush();
        }
        act(() => byTestId("record-form-mode-baseUrl-secondary")!.click());
        await act(async () => { jest.advanceTimersByTime(500); });
        await flush();
        expect(sent.baseUrl).toEqual({ keep: true });
        expect(sent["auth.token"]).toEqual({ name: "salesforceClientAuthToken1", existing: true });
    });

    const typeBaseUrl = async (text: string) => {
        const input = fieldInput("baseUrl");
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        // The form's pause for typing, then the preview's, each followed by the request it makes.
        for (let step = 0; step < 3; step++) {
            await act(async () => { jest.advanceTimersByTime(500); });
            await flush();
        }
    };

    it("shows no configurable line for a value the language server keeps in source", async () => {
        await typeBaseUrl("bell\u0007");
        expect(byTestId("record-form-configurable-baseUrl")).toBeNull();
        expect(byTestId("record-form-configurable-name-auth.token")?.textContent).toBe("salesforceClientAuthToken1");
    });

    it("keeps a field's line while a value typed into it waits for its preview", async () => {
        await typeBaseUrl("");
        // The preview of the typed value never answers, so the line rests on the empty value's preview alone.
        support.preview = () => new Promise(() => undefined);
        await typeBaseUrl("https://new");
        expect(byTestId("record-form-configurable-baseUrl")).not.toBeNull();
    });

    it("keeps an empty required field's line checked, so it can be left out of Config.toml before typing", async () => {
        await typeBaseUrl("");
        expect(byTestId("record-form-configurable-baseUrl")).not.toBeNull();
        expect((byTestId("record-form-configurable-toggle-baseUrl") as HTMLInputElement).checked).toBe(true);
    });

    it("gives the connection form a valid name still in its box when the modal closes", async () => {
        // A value of the connection's own, which saving makes a configurable it doesn't use yet.
        act(() => root.unmount());
        root = createRoot(container);
        openModal("{baseUrl: \"https://new\", auth: {token: salesforceClientAuthToken1}}");
        await flush();
        for (let step = 0; step < 3; step++) {
            await act(async () => { jest.advanceTimersByTime(500); });
            await flush();
        }
        expect(byTestId("record-form-configurable-name-baseUrl")?.textContent).toBe("salesforceClientBaseUrl");
        act(() => byTestId("record-form-configurable-rename-baseUrl")!.click());
        const name = byTestId("record-form-configurable-name-input-baseUrl") as HTMLInputElement;
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "salesforceUrl");
            name.dispatchEvent(new Event("input", { bubbles: true }));
        });
        act(() => root.unmount());
        expect(sent.baseUrl).toEqual({ name: "salesforceUrl" });
        expect(sent["auth.token"]).toEqual({ name: "salesforceClientAuthToken1", existing: true });
    });

    it("undoes one of Copilot's changes from the value it proposed, before that value reaches the form", async () => {
        // The proposal's diagnostics never come, so the code sync never puts it in the form.
        answerEveryDiagnosticsRequest = false;
        const after = "{baseUrl: \"https://copilot\", auth: {token: \"copilot-token\"}}";
        act(() => mockApplyAssist!(after));
        let changes: { path?: string; revert: () => void }[] = [];
        await act(async () => { changes = (await mockFieldChanges!(SOURCE, after))!; });
        act(() => changes.find((change) => change.path === "baseUrl")!.revert());
        await flush();
        expect(fieldInput("auth.token").value).toBe("copilot-token");
    });

    it("checks a field with the modules a Copilot value imports", async () => {
        const value = "{baseUrl: \"https://example.com/\" + time:utcToString(time:utcNow()), auth: {token: salesforceClientAuthToken1}}";
        act(() => mockApplyAssist!(value, { time: "ballerina/time" }));
        await act(async () => { jest.advanceTimersByTime(500); });
        await flush();
        expect(checkedProperties[`${fieldKey}__baseUrl`]?.imports).toEqual({ time: "ballerina/time" });
    });

    it("checks and saves a field with the module of a function the data browser adds", async () => {
        act(() => mockFormContext!.updateImports("baseUrl", { uuid: "ballerina/uuid" }));
        const input = fieldInput("baseUrl");
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "${uuid:createType4AsString()}");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => { jest.advanceTimersByTime(500); });
        await flush();
        expect(checkedProperties[`${fieldKey}__baseUrl`]?.imports).toEqual({ uuid: "ballerina/uuid" });
        expect(onChange.mock.calls[onChange.mock.calls.length - 1]).toEqual(
            [expect.stringContaining("uuid:createType4AsString()"), true, true, { uuid: "ballerina/uuid" }]);
    });

    it("asks for completions with the field's type, which the language server needs", () => {
        const input = fieldInput("baseUrl");
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "https://");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        expect(completionProperties[completionProperties.length - 1]?.types).toEqual(
            [expect.objectContaining({ fieldType: "EXPRESSION", ballerinaType: "string" })]);
    });

    it("offers Fix on a field's errors, which asks the modal's Copilot about that field", async () => {
        mockAssistFix.mockClear();
        DIAGNOSTICS = [{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, severity: 1, message: "missing double quote" }];
        const input = fieldInput("baseUrl");
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "https://");
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await flush();
        expect(container.textContent).toContain("missing double quote");
        act(() => button("Fix").click());
        expect(mockAssistFix).toHaveBeenCalledWith(["baseUrl: missing double quote"]);
    });

    const typeInto = async (path: string, value: string) => {
        const input = fieldInput(path);
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => { jest.advanceTimersByTime(500); });
        await flush();
    };
    const error = (message: string) => ({ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, severity: 1 as const, message });

    it("keeps a field's errors when its check fails, rather than read the value as valid", async () => {
        DIAGNOSTICS = [error("missing double quote")];
        await typeInto("baseUrl", "https://");
        expect(container.textContent).toContain("missing double quote");
        checksFail = true;
        await typeInto("baseUrl", "https://x");
        expect(container.textContent).toContain("missing double quote");
    });

    it("shows the record's diagnostics that no field shows, beside a field's own error", async () => {
        DIAGNOSTICS = [error("missing double quote")];
        RECORD_DIAGNOSTICS = [error("missing double quote"), error("missing required field 'clientId'")];
        await typeInto("baseUrl", "https://");
        expect(container.textContent).toContain("missing required field 'clientId'");
        expect(container.textContent?.split("missing double quote").length).toBe(2);
    });

    it("asks before renaming, and changes nothing when the user cancels", () => {
        rename("auth.token", "salesforceToken");
        expect(container.querySelector("[role=dialog]")?.textContent).toContain(
            "Rename configurable? Renaming salesforceClientAuthToken1 to salesforceToken will update all references "
            + "across the project.");
        act(() => button("Cancel").click());
        expect(container.querySelector("[role=dialog]")).toBeNull();
        expect(languageServerRename).not.toHaveBeenCalled();
    });

    it("renames across the project once the user agrees; the modal and the form then use the new name", async () => {
        rename("auth.token", "salesforceToken");
        act(() => button("Rename").click());
        await flush();

        expect(languageServerRename).toHaveBeenCalledWith({
            from: "salesforceClientAuthToken1",
            to: "salesforceToken",
            declaration: { filePath: "/project/config.bal", line: 9, offset: 20 },
        });
        expect(byTestId("record-form-configurable-name-auth.token")?.textContent).toBe("salesforceToken");
        // What saving the connection sends: the configurable by its new name, as one the connection already uses.
        await act(async () => { jest.advanceTimersByTime(500); });
        await flush();
        expect(sent["auth.token"]).toEqual({ name: "salesforceToken", existing: true });
        expect(sent.baseUrl).toEqual({ name: "salesforceClientBaseUrl1", existing: true });
    });

    it("shows that the rename is running, until it is done", async () => {
        let finish: (renamed: boolean) => void = () => undefined;
        languageServerRename.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
        rename("auth.token", "salesforceToken");
        act(() => button("Rename").click());
        await flush();

        expect(byTestId("record-form-configurable-renaming-auth.token")).not.toBeNull();
        expect((byTestId("record-form-configurable-name-input-auth.token") as HTMLInputElement).disabled).toBe(true);
        expect(container.textContent).toContain("Renaming and updating all references across the project…");

        DECLARATIONS.salesforceToken = DECLARATIONS.salesforceClientAuthToken1;
        await act(async () => { finish(true); });
        await flush();
        expect(byTestId("record-form-configurable-renaming-auth.token")).toBeNull();
        expect(byTestId("record-form-configurable-name-auth.token")?.textContent).toBe("salesforceToken");
    });
});
