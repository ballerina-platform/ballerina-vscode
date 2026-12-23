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

// L2: the "Imported libraries" tree of the Configurable Variables view. Every module the LS
// returns for an imported library must be reachable from the tree — issue 2738 was the
// submodules of ballerina/workflow being returned but never listed.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import fixture from "./fixtures/issue-2738.json";

jest.mock("@wso2/ballerina-core", () => ({
    __esModule: true,
    isSamePath: (a: string, b: string) => a === b,
    getPrimaryInputType: (types?: unknown[]) => types?.[0],
}));

jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

// The real TreeView/TreeViewItem are kept: their nesting and styles are what the tree is made of.
// They come from the toolkit's source because its lib/ is ESM. The rest is chrome around the tree.
jest.mock("@wso2/ui-toolkit", () => ({
    __esModule: true,
    TreeView: jest.requireActual("@wso2/ui-toolkit/src/components/TreeView/TreeView").TreeView,
    TreeViewItem: jest.requireActual("@wso2/ui-toolkit/src/components/TreeView/TreeViewItem").TreeViewItem,
    Typography: ({ children, sx }: any) => <p style={sx}>{children}</p>,
    Button: ({ children, onClick, disabled, id }: any) => <button id={id} disabled={disabled} onClick={onClick}>{children}</button>,
    Codicon: ({ name }: any) => <i data-codicon={name} />,
    Dropdown: ({ onValueChange }: any) => {
        // Counts mounts: a remount is how the view resets what the web component shows.
        React.useEffect(() => { dropdownMounts++; }, []);
        return <button data-testid="to-tests" onClick={() => onValueChange("Test")} />;
    },
    ErrorBanner: (): null => null,
    Icon: (): null => null,
    TextField: ({ value, onTextChange }: any) => (
        <input data-testid="search" value={value} onChange={e => onTextChange(e.target.value)} />
    ),
    Tooltip: ({ children }: any) => <>{children}</>,
    SplitView: ({ children }: any) => <div>{children}</div>,
    View: ({ children }: any) => <div>{children}</div>,
    ViewContent: ({ children }: any) => <div>{children}</div>,
}));

jest.mock("../../../../../components/TopNavigationBar", () => ({ __esModule: true, TopNavigationBar: (): null => null }));
jest.mock("../../../../../components/TitleBar", () => ({ __esModule: true, TitleBar: ({ actions }: any) => <div>{actions}</div> }));
jest.mock("../../../../../components/RelativeLoader", () => ({ __esModule: true, RelativeLoader: (): null => null }));
jest.mock("../../../../../views/BI/Configurables/AddConfigurableVariables", () => ({ __esModule: true, AddForm: (): null => null }));
let dropdownMounts = 0;

// Each item's latest props, by variable name, so a test can edit a value the way the real item reports it.
const items: Record<string, any> = {};
jest.mock("../../../../../views/BI/Configurables/ConfigurableItem", () => ({
    __esModule: true,
    default: (props: any) => {
        items[props.variable.properties.variable.value] = props;
        return <div data-testid="config-item">{props.variable.properties.variable.value}</div>;
    },
}));

import { TestRpcContext } from "../../../../rpcHarness";
import { ViewConfigurableVariables } from "../../../../../views/BI/Configurables/ViewConfigurableVariables/index";

declare global {
    // eslint-disable-next-line no-var
    var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PROJECT_PATH = "/ws/sample";
const INTEGRATION = "wso2/sample";
type Fixture = Record<string, Record<string, { properties: { variable: { value: string } } }[]>>;
const CONFIG_VARIABLES = fixture.configVariables as Fixture;

// What the view tells the extension, and how the extension asks it before leaving, running or debugging.
const setUnsavedChanges = jest.fn();
let confirmUnsavedChanges: ((params: { action: string }) => Promise<{ proceed: boolean; hasUnsavedChanges: boolean }>) | undefined;

const rpcClient = {
    getBIDiagramRpcClient: () => ({
        getProjectStructure: () => Promise.resolve({ projects: [{ projectPath: PROJECT_PATH, projectName: "sample" }] }),
        getConfigVariablesV2: () => Promise.resolve({ configVariables: CONFIG_VARIABLES }),
    }),
    getVisualizerRpcClient: () => ({ setUnsavedChanges }),
    onProjectContentUpdated: (): void => undefined,
    onConfirmUnsavedChanges: (handler: typeof confirmUnsavedChanges) => {
        confirmUnsavedChanges = handler;
        return () => { if (confirmUnsavedChanges === handler) { confirmUnsavedChanges = undefined; } };
    },
};

describe("ViewConfigurableVariables imported libraries", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(async () => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        await act(async () => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient }}>
                    <ViewConfigurableVariables projectPath={PROJECT_PATH} fileName="config.bal" org="wso2"
                        testsConfigTomlPath={`${PROJECT_PATH}/tests/Config.toml`} />
                </TestRpcContext.Provider>
            );
        });
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const libraryTree = () => container.querySelector("#package-treeview") as HTMLElement; // TreeView ids never reach the DOM
    const row = (text: string) => Array.from(libraryTree().querySelectorAll("p"))
        .find(el => el.textContent === text) as HTMLElement;
    const shownVariables = () => Array.from(container.querySelectorAll("[data-testid='config-item']"))
        .map(el => el.textContent);
    const click = async (el: Element) => {
        await act(async () => {
            el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
    };
    const chevronOf = (text: string) => row(text).parentElement.previousElementSibling?.querySelector("i.codicon");
    const search = async (text: string) => {
        const input = container.querySelector("[data-testid='search']") as HTMLInputElement;
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
    };

    // One line per row: indent per TreeView level, ▾/▸ for an expanded/collapsed node, * for the marked row.
    const outline = () => Array.from(libraryTree().querySelectorAll("p")).map(p => {
        let depth = 0;
        for (let el = p.parentElement.parentElement; el && el !== libraryTree(); el = el.parentElement) {
            // A TreeView's children div follows its header, whose first child holds the chevron.
            if (el.previousElementSibling?.firstElementChild?.firstElementChild?.querySelector(":scope > i.codicon")) {
                depth++;
            }
        }
        const chevron = chevronOf(p.textContent)?.className.includes("chevron-down") ? "▾ "
            : chevronOf(p.textContent) ? "▸ " : "  ";
        const warnings = p.parentElement.querySelector("span")?.textContent;
        return "  ".repeat(depth) + chevron + p.textContent + (warnings ? ` ⚠${warnings}` : "")
            + (p.style.fontWeight === "bold" ? " *" : "");
    }).join("\n");

    const libraries = Object.keys(CONFIG_VARIABLES).filter(category => category !== INTEGRATION);

    it.each(libraries)("reaches every module of %s from the tree", async (library) => {
        await click(row(library));
        for (const [module, variables] of Object.entries(CONFIG_VARIABLES[library])) {
            const moduleCount = Object.keys(CONFIG_VARIABLES[library]).length;
            await click(row(module === "" || moduleCount === 1 ? library : module));
            expect(shownVariables()).toEqual(variables.map(v => v.properties.variable.value));
        }
    });

    it("opens the first submodule from the library row when the default module has none", async () => {
        await click(row("wso2/messaging"));
        expect(shownVariables()).toEqual(["bootstrapServers"]);
    });

    it("keeps a library expanded while a search selects one of its submodules", async () => {
        await search("maxPageSize");
        expect(chevronOf("ballerina/workflow").className).toContain("chevron-down");
        expect(row("management").style.fontWeight).toBe("bold");
        expect(shownVariables()).toEqual(["maxPageSize"]);
    });

    it("expands every library with a matching submodule while searching", async () => {
        await search("s"); // maxPageSize in workflow.management, bootstrapServers and host in wso2/messaging
        expect(row("management")).toBeTruthy();
        expect(row("kafka")).toBeTruthy();
        expect(row("rabbitmq")).toBeTruthy();
        await search("");
        expect(row("kafka")).toBeUndefined();
    });

    it("marks a collapsed library that holds the selected submodule", async () => {
        await click(row("ballerina/workflow"));
        await click(row("management.rest"));
        await click(chevronOf("ballerina/workflow"));
        expect(row("management.rest")).toBeUndefined();
        expect(row("ballerina/workflow").style.fontWeight).toBe("bold");
    });

    it("collapses a library from its chevron, not its label", async () => {
        await click(row("ballerina/workflow"));
        expect(chevronOf("ballerina/workflow").className).toContain("chevron-down");
        await click(chevronOf("ballerina/workflow"));
        expect(row("management")).toBeUndefined();
    });

    it("keeps the selected submodule's library expanded after switching to the Test environment", async () => {
        await click(row("ballerina/workflow"));
        await click(row("management.rest"));
        await click(container.querySelector("[data-testid='to-tests']"));
        expect(row("management.rest")?.style.fontWeight).toBe("bold");
    });

    it("starts libraries collapsed", () => {
        expect(chevronOf("ballerina/workflow").className).toContain("chevron-right");
        expect(row("management")).toBeUndefined();
    });

    it("lays out the library tree", async () => {
        await click(row("ballerina/workflow"));
        await click(row("management.rest"));
        expect(outline()).toMatchSnapshot();
    });
});

// L2: the project's own package is named the way the overview names it — its title, else its package
// name — never a generic "Integration", which is wrong for a library (issue product-integrator#1522).
describe("ViewConfigurableVariables project package name", () => {
    let container: HTMLDivElement;
    let root: Root;

    const mount = async (project: { projectName: string; projectTitle?: string; isLibrary?: boolean }) => {
        const client = {
            ...rpcClient,
            getBIDiagramRpcClient: () => ({
                ...rpcClient.getBIDiagramRpcClient(),
                getProjectStructure: () => Promise.resolve({ projects: [{ projectPath: PROJECT_PATH, ...project }] }),
            }),
        };
        await act(async () => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient: client }}>
                    <ViewConfigurableVariables projectPath={PROJECT_PATH} fileName="config.bal" org="wso2"
                        testsConfigTomlPath={`${PROJECT_PATH}/tests/Config.toml`} />
                </TestRpcContext.Provider>
            );
        });
    };

    beforeEach(() => {
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const projectRow = () => container.querySelector("#package-treeview p") as HTMLElement; // listed first
    const heading = () => container.querySelector("#TitleDiv p")?.textContent;

    it.each([
        ["an integration's title", { projectName: "sample", projectTitle: "Order Sync" }, "Order Sync"],
        ["a library's title", { projectName: "sample", projectTitle: "LibTest", isLibrary: true }, "LibTest"],
        ["the package name when there is no title", { projectName: "sample" }, "sample"],
    ])("names the project's package by %s", async (_, project, name) => {
        await mount(project);
        expect(projectRow().textContent).toBe(name);
        expect(projectRow().parentElement.title).toBe(name); // full name on hover when the row truncates
        expect(heading()).toBe(name);
        expect(container.textContent).not.toContain("Integration");
    });

    it("names the project's package in the Test environment too", async () => {
        await mount({ projectName: "sample", projectTitle: "LibTest", isLibrary: true });
        await act(async () => {
            container.querySelector("[data-testid='to-tests']").dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
        expect(heading()).toBe("Tests : LibTest");
        expect(container.textContent).not.toContain("Integration");
    });
});

// L2: the Save Changes flow. Edits are written to Config.toml only on Save, from a button no search or
// module selection can hide, and a navigation that would leave edits behind asks first (product-integrator#2011).
describe("ViewConfigurableVariables save changes", () => {
    let container: HTMLDivElement;
    let root: Root;
    let updateConfigVariablesV2: jest.Mock;
    // The one request a save sends. Like the extension, it sends each update in turn and stops after one that
    // reached the editor but not the disk; each update is answered by updateConfigVariablesV2.
    let updateConfigVariablesV2Batch: jest.Mock;
    // The extension's content-updated notification, and the number of reloads the view asked for.
    let contentUpdated: () => void;
    let reloads: number;
    // What the language server returns; a test changes it to stand for an edit made elsewhere.
    let served: Fixture;
    // Makes the next reloads fail.
    let failReload: boolean;
    // Makes the next reloads answer with this error and no variables, as the language server does for a project
    // it cannot load.
    let reloadError: string | undefined;
    let deleteConfigVariableV2: jest.Mock;
    let saveConfigTomlFiles: jest.Mock;

    const mount = async () => {
        const client = {
            ...rpcClient,
            getBIDiagramRpcClient: () => ({
                ...rpcClient.getBIDiagramRpcClient(),
                getConfigVariablesV2: () => {
                    reloads++;
                    if (reloadError) {
                        return Promise.resolve({ errorMsg: reloadError });
                    }
                    return failReload
                        ? Promise.reject(new Error("reload failed"))
                        : Promise.resolve({ configVariables: served });
                },
                updateConfigVariablesV2,
                updateConfigVariablesV2Batch,
                deleteConfigVariableV2,
                saveConfigTomlFiles,
            }),
            onProjectContentUpdated: (handler: () => void) => { contentUpdated = handler; },
            OpenConfigTomlRequest: jest.fn(),
        };
        await act(async () => {
            root.render(
                <TestRpcContext.Provider value={{ rpcClient: client }}>
                    <ViewConfigurableVariables projectPath={PROJECT_PATH} fileName="config.bal" org="wso2"
                        testsConfigTomlPath={`${PROJECT_PATH}/tests/Config.toml`} />
                </TestRpcContext.Provider>
            );
        });
    };

    beforeEach(async () => {
        updateConfigVariablesV2 = jest.fn().mockResolvedValue({ textEdits: { "/ws/sample/Config.toml": [{ newText: "x" }] } });
        updateConfigVariablesV2Batch = jest.fn(async ({ updates }: { updates: unknown[] }) => {
            const results: { saveErrorMsg?: string }[] = [];
            for (const update of updates) {
                const result = await updateConfigVariablesV2(update);
                results.push(result);
                if (result?.saveErrorMsg) {
                    break;
                }
            }
            return { results };
        });
        reloads = 0;
        served = CONFIG_VARIABLES;
        failReload = false;
        reloadError = undefined;
        deleteConfigVariableV2 = jest.fn().mockResolvedValue({ textEdits: { "/ws/sample/config.bal": [{ newText: "" }] } });
        saveConfigTomlFiles = jest.fn().mockResolvedValue({});
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        await mount();
    });

    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const saveButton = () => container.querySelector("#save-changes-btn") as HTMLButtonElement;
    const saveLabel = () => saveButton().textContent;
    const button = (text: string) => Array.from(container.querySelectorAll("button"))
        .find(el => el.textContent === text) as HTMLButtonElement;
    const prompt = () => container.querySelector("[data-testid='unsaved-config-changes']");
    const heading = () => container.querySelector("#TitleDiv p")?.textContent;
    const click = async (el: Element) => {
        await act(async () => {
            el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
    };
    const edit = async (name: string, value: string | undefined, error = "") => {
        await act(async () => items[name].onValueChange(items[name].variable, value, error));
    };
    const libraryRow = (text: string) => Array.from(container.querySelectorAll("#package-treeview p"))
        .find(el => el.textContent === text) as HTMLElement;
    const savedValues = () => updateConfigVariablesV2.mock.calls.map(([request]) => request.configVariable.properties.configValue);
    const toTests = () => click(container.querySelector("[data-testid='to-tests']"));
    const search = async (text: string) => {
        const input = container.querySelector("[data-testid='search']") as HTMLInputElement;
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
    };

    it("writes nothing until Save, and offers Save only while there is an edit", async () => {
        expect(saveButton().disabled).toBe(true);

        await edit("apiKey", '"secret"');
        expect(items.apiKey.pendingValue).toBe('"secret"');
        expect(saveButton().disabled).toBe(false);
        expect(updateConfigVariablesV2).not.toHaveBeenCalled();

        // Typing back the stored value leaves nothing to save.
        await edit("apiKey", undefined);
        expect(saveButton().disabled).toBe(true);
    });

    it("saves each edit once on Save, then clears it", async () => {
        await edit("apiKey", '"secret"');
        await click(saveButton());

        expect(savedValues()).toEqual([expect.objectContaining({ value: '"secret"', modified: true })]);
        expect(updateConfigVariablesV2.mock.calls[0][0]).toEqual(expect.objectContaining({
            configFilePath: "config.bal", packageName: INTEGRATION, moduleName: "",
        }));
        expect(items.apiKey.pendingValue).toBeUndefined();
        expect(saveButton().disabled).toBe(true);
    });

    it("saves every edit, across modules, in one request and reloads once after it", async () => {
        // Each write tells the view the project changed, as the extension does when it does not hold that back.
        updateConfigVariablesV2.mockImplementation(async () => {
            contentUpdated();
            return { textEdits: { "/ws/sample/Config.toml": [{ newText: "x" }] } };
        });
        await edit("apiKey", '"secret"');
        await click(libraryRow("ballerina/log"));
        await edit("level", '"DEBUG"');
        const reloadsBefore = reloads;
        await click(saveButton());

        expect(updateConfigVariablesV2Batch).toHaveBeenCalledTimes(1);
        expect(updateConfigVariablesV2Batch.mock.calls[0][0].updates
            .map((update: any) => update.configVariable.properties.configValue.value)).toEqual(['"secret"', '"DEBUG"']);
        expect(reloads - reloadsBefore).toBe(1);
        expect(items.level.pendingValue).toBeUndefined();
        expect(saveLabel()).toBe("Saved");
    });

    it("never shows how many edits are pending on the button", async () => {
        await edit("apiKey", '"secret"');
        await click(libraryRow("ballerina/log"));
        await edit("level", '"DEBUG"');
        expect(saveLabel()).toBe("Save Changes");
    });

    it("keeps every edit, and says so, when the save request itself fails", async () => {
        updateConfigVariablesV2Batch.mockRejectedValue(new Error("connection lost"));
        await edit("apiKey", '"secret"');
        await click(saveButton());

        expect(items.apiKey.pendingValue).toBe('"secret"');
        expect(saveButton().disabled).toBe(false);
        expect(container.querySelector("[data-codicon='error']")).not.toBeNull();
    });

    it("confirms a save on the button for a moment, then goes back to Save Changes", async () => {
        jest.useFakeTimers();
        try {
            await edit("apiKey", '"secret"');
            await click(saveButton());
            expect(saveLabel()).toBe("Saved");
            expect(saveButton().querySelector("[data-codicon='check']")).not.toBeNull();
            expect(container.querySelector("[data-testid='save-status']").textContent).toBe("Changes saved");

            await act(async () => { jest.advanceTimersByTime(2000); });
            expect(saveLabel()).toBe("Save Changes");
            expect(container.querySelector("[data-testid='save-status']").textContent).toBe("");
        } finally {
            jest.useRealTimers();
        }
    });

    it("drops the confirmation as soon as there is a new edit", async () => {
        await edit("apiKey", '"secret"');
        await click(saveButton());
        await edit("apiKey", '"other"');
        expect(saveLabel()).toBe("Save Changes");
        expect(saveButton().disabled).toBe(false);
    });

    it("does not confirm a save the language server refused", async () => {
        updateConfigVariablesV2.mockResolvedValue({ errorMsg: "Config.toml is not valid" });
        await edit("apiKey", '"secret"');
        await click(saveButton());
        expect(saveLabel()).toBe("Save Changes");
    });

    it("keeps an edit when its variable is renamed, and saves it under the new name", async () => {
        await edit("apiKey", '"secret"');
        served = { ...CONFIG_VARIABLES, [INTEGRATION]: { "": [{ properties: { variable: { value: "token" } } }] } };
        await act(async () => items.apiKey.onFormSubmit("token"));

        expect(items.token.pendingValue).toBe('"secret"');
        await click(saveButton());
        expect(updateConfigVariablesV2.mock.calls.map(([request]) => request.configVariable.properties.variable.value))
            .toEqual(["token"]);
        expect(savedValues()).toEqual([expect.objectContaining({ value: '"secret"' })]);
    });

    it("shows why an Edit form update failed, after its reload, though the form has closed", async () => {
        await act(async () => items.apiKey.onFormSubmit(undefined, { error: "Config.toml has unsaved changes that could not be saved." }));
        expect(container.querySelector("[data-codicon='error']")).not.toBeNull();
    });

    it("INVARIANT: keeps asking about an Edit form update that reached Config.toml in the editor but not the disk", async () => {
        await act(async () => items.apiKey.onFormSubmit("apiKey", {
            error: "Config.toml could not be saved.",
            unsavedTomlPaths: ["/ws/sample/Config.toml"],
        }));
        expect(saveButton().disabled).toBe(false);
        await askFromExtension("navigate");
        expect(prompt()).not.toBeNull();
        await click(button("Save"));
        expect(saveConfigTomlFiles).toHaveBeenCalledWith({ paths: ["/ws/sample/Config.toml"] });
    });

    it("does not confirm a save that wrote nothing", async () => {
        await edit("apiKey", '"secret"');
        served = { ...CONFIG_VARIABLES, [INTEGRATION]: { "": [] } }; // deleted elsewhere
        await act(async () => items.apiKey.onFormSubmit());
        await click(saveButton());

        expect(updateConfigVariablesV2).not.toHaveBeenCalled();
        expect(saveLabel()).toBe("Save Changes");
    });

    it("keeps a value the language server wrote nowhere, and says so", async () => {
        updateConfigVariablesV2.mockResolvedValue({ textEdits: {} });
        await edit("apiKey", '"secret"');
        await click(saveButton());

        expect(items.apiKey.pendingValue).toBe('"secret"');
        expect(saveLabel()).toBe("Save Changes");
        expect(container.querySelector("[data-codicon='error']")).not.toBeNull();
    });

    it("counts clearing a value Config.toml never held as saved, though nothing is written", async () => {
        updateConfigVariablesV2.mockResolvedValue({ textEdits: {} });
        await edit("apiKey", '""');
        await click(saveButton());

        expect(items.apiKey.pendingValue).toBeUndefined();
        expect(saveLabel()).toBe("Save Changes"); // no Saved: nothing was written
    });

    it("finishes a save in the Test environment, and moves on, even when the reload fails", async () => {
        await toTests();
        await edit("apiKey", '"secret"');
        failReload = true;
        const answer = await askFromExtension("navigate");
        await click(button("Save"));

        await expect(answer()).resolves.toEqual({ proceed: true, hasUnsavedChanges: false });
        expect(items.apiKey.pendingValue).toBeUndefined();
        expect(saveButton()).not.toBeNull(); // not hidden behind the loader
    });

    it("says when the values could not be refreshed after a save", async () => {
        await edit("apiKey", '"secret"');
        failReload = true;
        await click(saveButton());
        expect(container.querySelector("[data-codicon='error']")).not.toBeNull();
    });

    it("keeps the variables and their unsaved values when a reload fails, and still saves them", async () => {
        await edit("apiKey", '"secret"');
        failReload = true;
        await act(async () => items.apiKey.onFormSubmit()); // a reload that fails
        expect(items.apiKey.pendingValue).toBe('"secret"');

        await click(saveButton());
        expect(savedValues()).toEqual([expect.objectContaining({ value: '"secret"' })]);
    });

    it.each([
        ["Application", async (): Promise<void> => undefined, "configValue"],
        ["Test", () => toTests(), "testConfigValue"],
    ])("INVARIANT: keeps the %s variables and their unsaved values when a reload answers with only an error, and still saves them", async (_environment, open, valueKey) => {
        await open();
        await edit("apiKey", '"secret"');
        reloadError = "Failed to load the project";
        await act(async () => items.apiKey.onFormSubmit()); // a reload that fails
        expect(items.apiKey.pendingValue).toBe('"secret"');
        expect(container.querySelector("[data-codicon='error']")).not.toBeNull();

        await click(saveButton());
        expect(updateConfigVariablesV2.mock.calls.map(([request]) => request.configVariable.properties[valueKey]))
            .toEqual([expect.objectContaining({ value: '"secret"' })]);
    });

    it("says when the Test values could not be refreshed after a save", async () => {
        await toTests();
        await edit("apiKey", '"secret"');
        failReload = true;
        await click(saveButton());
        expect(container.querySelector("[data-codicon='error']")).not.toBeNull();
    });

    it("drops a deleted variable's unsaved value once the delete went through", async () => {
        await edit("apiKey", '"secret"');
        await act(async () => items.apiKey.onDeleteConfigVariable(items.apiKey.index));
        expect(deleteConfigVariableV2).toHaveBeenCalled();
        expect(items.apiKey.pendingValue).toBeUndefined();
    });

    it.each([
        ["with no answer", {}],
        ["settled with an error and no edits", { textEdits: {}, errorMsg: "Could not apply the edits to Config.toml." }],
    ])("keeps a variable's unsaved value when its delete fails, %s", async (_case, response) => {
        deleteConfigVariableV2.mockResolvedValue(response);
        await edit("apiKey", '"secret"');
        await act(async () => items.apiKey.onDeleteConfigVariable(items.apiKey.index));
        expect(items.apiKey.pendingValue).toBe('"secret"');
    });

    it("counts a value as saved when the language server wrote it despite reporting an error", async () => {
        updateConfigVariablesV2.mockResolvedValue({
            errorMsg: "Config.toml contains syntax errors.",
            textEdits: { "/ws/sample/Config.toml": [{ newText: 'apiKey = "secret"' }] },
        });
        await edit("apiKey", '"secret"');
        await click(saveButton());

        expect(items.apiKey.pendingValue).toBeUndefined();
        expect(saveLabel()).toBe("Saved"); // written, so saved, with the warning beside it
        expect(container.querySelector("[data-codicon='error']")).not.toBeNull();
    });

    it("fails a save whose value reached the editor but not Config.toml on disk, and holds the values after it", async () => {
        updateConfigVariablesV2.mockResolvedValueOnce({
            saveErrorMsg: "Config.toml could not be saved.",
            textEdits: { "/ws/sample/Config.toml": [{ newText: 'apiKey = "secret"' }] },
        });
        await edit("apiKey", '"secret"');
        await click(libraryRow("ballerina/log"));
        await edit("level", '"DEBUG"');
        await askFromExtension("navigate");
        await click(button("Save"));

        expect(prompt()).not.toBeNull(); // the navigation waits
        expect(savedValues()).toEqual([expect.objectContaining({ value: '"secret"' })]); // sent once, and alone
        expect(items.level.pendingValue).toBe('"DEBUG"');
        expect(saveLabel()).toBe("Save Changes");
        expect(container.querySelector("[data-codicon='error']")).not.toBeNull();
    });

    it("INVARIANT: is not done with a value that reached the editor but not the disk: the next Save saves Config.toml, without sending the value again", async () => {
        updateConfigVariablesV2.mockResolvedValueOnce({
            saveErrorMsg: "Config.toml could not be saved.",
            textEdits: { "/ws/sample/Config.toml": [{ newText: 'apiKey = "secret"' }] },
        });
        await edit("apiKey", '"secret"'); // the last, and only, edit
        const answer = await askFromExtension("navigate");
        let answered = false;
        void answer().then(() => { answered = true; });
        await click(button("Save"));
        expect(items.apiKey.pendingValue).toBeUndefined(); // applied: it must not be sent again
        expect(prompt()).not.toBeNull();

        saveConfigTomlFiles.mockResolvedValueOnce({ errorMsg: "Config.toml could not be saved." });
        await click(button("Save")); // still failing
        expect(prompt()).not.toBeNull();
        expect(answered).toBe(false);

        await click(button("Save"));
        await expect(answer()).resolves.toEqual({ proceed: true, hasUnsavedChanges: false });
        expect(saveConfigTomlFiles).toHaveBeenCalledTimes(2);
        expect(saveConfigTomlFiles).toHaveBeenLastCalledWith({ paths: ["/ws/sample/Config.toml"] });
        expect(savedValues()).toHaveLength(1);
    });

    it("keeps asking before leaving while a saved value is not on disk, Discard included, and reloads once Save writes it", async () => {
        updateConfigVariablesV2.mockResolvedValueOnce({
            saveErrorMsg: "Config.toml could not be saved.",
            textEdits: { "/ws/sample/Config.toml": [{ newText: 'apiKey = "secret"' }] },
        });
        await edit("apiKey", '"secret"');
        await click(saveButton());
        expect(items.apiKey.pendingValue).toBeUndefined();
        expect(saveButton().disabled).toBe(false);

        const answer = await askFromExtension("navigate");
        expect(prompt()).not.toBeNull();
        await click(button("Cancel"));
        await expect(answer()).resolves.toEqual({ proceed: false, hasUnsavedChanges: true });

        // Discard drops the view's edits; the value is in the Config.toml buffer, so the view still asks.
        const discarded = await askFromExtension("navigate");
        await click(button("Discard"));
        await expect(discarded()).resolves.toMatchObject({ proceed: true });
        await askFromExtension("navigate");
        expect(prompt()).not.toBeNull();
        await click(button("Cancel"));

        // Saved to disk, the row reloads to show it.
        const reloadsBefore = reloads;
        await click(saveButton());
        expect(saveConfigTomlFiles).toHaveBeenCalledTimes(1);
        expect(reloads - reloadsBefore).toBe(1);
        expect(saveButton().disabled).toBe(true);
    });

    it("INVARIANT: keeps a refused value's error through the reload that follows the save, until an edit or Discard", async () => {
        // Writing Config.toml makes the extension notify the view, whose reload cleared the error meanwhile.
        updateConfigVariablesV2.mockImplementation(async (request: any) =>
            request.configVariable.properties.variable.value === "level"
                ? { errorMsg: "The value of level is not valid" }
                : { textEdits: { "/ws/sample/Config.toml": [{ newText: "x" }] } });
        await edit("apiKey", '"secret"');
        await click(libraryRow("ballerina/log"));
        await edit("level", "DEBUG");
        await click(saveButton());
        const error = () => container.querySelector("[data-codicon='error']");
        expect(error()).not.toBeNull();

        await act(async () => contentUpdated()); // the reload after the write
        expect(error()).not.toBeNull();
        expect(items.level.pendingValue).toBe("DEBUG");

        await edit("level", '"DEBUG"');
        expect(error()).toBeNull();
    });

    it("clears a failed save's error once a later save succeeds, in the Test environment too", async () => {
        await toTests();
        updateConfigVariablesV2.mockResolvedValueOnce({ errorMsg: "Config.toml is not valid" });
        await edit("apiKey", '"secret"');
        await click(saveButton());
        expect(container.querySelector("[data-codicon='error']")).not.toBeNull();

        await click(saveButton());
        expect(container.querySelector("[data-codicon='error']")).toBeNull();
    });

    it("holds Save while a record value is still being built", async () => {
        await edit("apiKey", '"secret"');
        await act(async () => items.apiKey.onBusyChange(items.apiKey.variable, true));
        expect(saveButton().disabled).toBe(true);

        await act(async () => items.apiKey.onBusyChange(items.apiKey.variable, false));
        expect(saveButton().disabled).toBe(false);
    });

    it("holds Save until every overlapping build of a record value has finished", async () => {
        await edit("apiKey", '"secret"');
        const busy = (on: boolean) => act(async () => items.apiKey.onBusyChange(items.apiKey.variable, on));
        await busy(true); // e.g. the build of an editor that was discarded
        await busy(true); // and the build of the editor that replaced it
        await busy(false); // the old one finishes first
        expect(saveButton().disabled).toBe(true);
        expect(setUnsavedChanges).toHaveBeenLastCalledWith({ hasUnsavedChanges: true });

        await busy(false);
        expect(saveButton().disabled).toBe(false);
    });

    it("keeps Save off while a record editor's fields are not what Save would write", async () => {
        await edit("apiKey", '"secret"');
        await act(async () => items.apiKey.onRecordErrorChange(items.apiKey.variable, "A field has an invalid value."));
        expect(saveButton().disabled).toBe(true);

        await act(async () => items.apiKey.onRecordErrorChange(items.apiKey.variable, ""));
        expect(saveButton().disabled).toBe(false);
    });

    it("keeps a record editor's error when a module switch hides its row, and hands it to the row", async () => {
        await edit("apiKey", '"secret"');
        await act(async () => items.apiKey.onRecordErrorChange(items.apiKey.variable, "A field has an invalid value."));
        expect(items.apiKey.recordError).toBe("A field has an invalid value.");

        await click(libraryRow("ballerina/log"));
        expect(heading()).toBe("ballerina/log");
        expect(saveButton().disabled).toBe(true);
    });

    it("INVARIANT: keeps Save off for a record editor that went away mid-build, and ignores one Discard reset", async () => {
        const UNBUILT = "Your last change to this record was still being prepared when you left it, so it was not kept.";
        await edit("apiKey", '"808"');
        const { variable, resetToken } = items.apiKey;
        await act(async () => items.apiKey.onRecordErrorChange(variable, UNBUILT, resetToken)); // a module switch
        expect(saveButton().disabled).toBe(true);

        await toTests();
        await click(button("Discard"));
        expect(items.apiKey.recordError).toBeUndefined();
        // The editor Discard reset goes away mid-build after the Discard: its error went with the edits
        await act(async () => items.apiKey.onRecordErrorChange(variable, UNBUILT, resetToken));
        expect(items.apiKey.recordError).toBeUndefined();
    });

    it("drops a kept record error on Discard", async () => {
        await edit("apiKey", '"secret"');
        await act(async () => items.apiKey.onRecordErrorChange(items.apiKey.variable, "A field has an invalid value."));
        await toTests();
        await click(button("Discard"));
        expect(items.apiKey.recordError).toBeUndefined();

        await edit("apiKey", '"other"');
        expect(saveButton().disabled).toBe(false);
    });

    it("keeps a record error when its variable is renamed", async () => {
        await edit("apiKey", '"secret"');
        await act(async () => items.apiKey.onRecordErrorChange(items.apiKey.variable, "A field has an invalid value."));
        const type = { value: "Server", types: [{ typeMembers: [{ type: "Server", kind: "RECORD_TYPE" }] }] };
        const token = { properties: { variable: { value: "token" }, type } };
        served = { ...CONFIG_VARIABLES, [INTEGRATION]: { "": [token] } };
        await act(async () => items.apiKey.onFormSubmit("token"));

        expect(items.token.recordError).toBe("A field has an invalid value.");
        expect(saveButton().disabled).toBe(true);
    });

    it("drops a kept record error once its variable is gone", async () => {
        await edit("apiKey", '"secret"');
        await act(async () => items.apiKey.onRecordErrorChange(items.apiKey.variable, "A field has an invalid value."));
        served = { ...CONFIG_VARIABLES, [INTEGRATION]: { "": [] } };
        await act(async () => items.apiKey.onDeleteConfigVariable(items.apiKey.index));
        await click(libraryRow("ballerina/log"));
        await edit("level", '"DEBUG"');
        expect(saveButton().disabled).toBe(false);
    });

    it("drops a kept record error once its variable's type has no record editor, and keeps it while it has one", async () => {
        const typed = (type: object): Fixture => ({ ...CONFIG_VARIABLES, [INTEGRATION]: { "": CONFIG_VARIABLES[INTEGRATION][""].map(v => ({
            ...v, properties: { ...v.properties, type },
        })) } } as Fixture);
        const reload = () => act(async () => items.apiKey.onFormSubmit());
        served = typed({ value: "Server", types: [{ typeMembers: [{ type: "Server", kind: "RECORD_TYPE" }] }] });
        await reload();
        await act(async () => items.apiKey.onRecordErrorChange(items.apiKey.variable, "A field has an invalid value."));
        await reload();
        expect(items.apiKey.recordError).toBe("A field has an invalid value."); // still a record

        served = typed({ value: "int" });
        await reload();
        await edit("apiKey", "5");
        expect(items.apiKey.recordError).toBeUndefined();
        expect(saveButton().disabled).toBe(false);
    });

    it("asks before leaving or switching environment while a record error is kept, and Discard clears it", async () => {
        // An invalid record field stages nothing, so there is no pending edit, only the kept error.
        await act(async () => items.apiKey.onRecordErrorChange(items.apiKey.variable, "A field has an invalid value."));
        expect(setUnsavedChanges).toHaveBeenLastCalledWith({ hasUnsavedChanges: true });

        await toTests();
        expect(prompt()).not.toBeNull();
        await click(button("Discard"));
        expect(items.apiKey.recordError).toBeUndefined();
        expect(setUnsavedChanges).toHaveBeenLastCalledWith({ hasUnsavedChanges: false });
    });

    it("names the variables a disabled Save is waiting on", async () => {
        const reason = () => container.querySelector("[data-testid='save-changes-reason']").getAttribute("title");
        expect(reason()).toBeNull();

        await edit("apiKey", "abc", "Enter a valid value for int.");
        await click(libraryRow("ballerina/log"));
        await act(async () => items.level.onRecordErrorChange(items.level.variable, "A field has an invalid value."));
        expect(saveButton().disabled).toBe(true);
        expect(reason()).toBe("Save is off until these values are valid: apiKey, level");
    });

    it("asks before switching environment while a record value is still being built", async () => {
        await act(async () => items.apiKey.onBusyChange(items.apiKey.variable, true));
        expect(setUnsavedChanges).toHaveBeenLastCalledWith({ hasUnsavedChanges: true });
        await toTests();
        expect(prompt()).not.toBeNull();
    });

    it("checks unsaved text values again when the source changes their type, rows out of view included", async () => {
        const typed = (type: string): Fixture => ({
            ...CONFIG_VARIABLES,
            [INTEGRATION]: { "": CONFIG_VARIABLES[INTEGRATION][""].map(v => ({
                ...v, properties: { ...v.properties, type: { value: type } },
            })) },
        } as Fixture);
        const reload = () => act(async () => items.apiKey.onFormSubmit());
        served = typed("int");
        await reload();
        await act(async () => items.apiKey.onValueChange(items.apiKey.variable, "256", "", true));
        await search("no-such-variable"); // the row is out of view
        expect(saveButton().disabled).toBe(false);

        served = typed("byte");
        await reload();
        expect(saveButton().disabled).toBe(true); // 256 is no byte

        served = typed("int");
        await reload();
        expect(saveButton().disabled).toBe(false);
    });

    it("leaves a record value's check to its editor, unless the type changes to one without a record editor", async () => {
        const typed = (type: object): Fixture => ({ ...CONFIG_VARIABLES, [INTEGRATION]: { "": CONFIG_VARIABLES[INTEGRATION][""].map(v => ({
            ...v, properties: { ...v.properties, type },
        })) } } as Fixture);
        const reload = () => act(async () => items.apiKey.onFormSubmit());
        const record = { value: "Server", types: [{ typeMembers: [{ type: "Server", kind: "RECORD_TYPE" }] }] };
        served = typed(record);
        await reload();
        await act(async () => items.apiKey.onValueChange(items.apiKey.variable, "{port:1}", "", false));
        expect(saveButton().disabled).toBe(false);

        served = typed({ value: "int" });
        await reload();
        expect(saveButton().disabled).toBe(true); // no editor is left to check it, and {port:1} is no int

        served = typed(record);
        await reload();
        expect(saveButton().disabled).toBe(false);
    });

    it("keeps Save off while an edit is invalid", async () => {
        await edit("apiKey", "1x", "Not a valid value");
        expect(saveButton().disabled).toBe(true);
    });

    it("keeps an edit that the language server refused", async () => {
        updateConfigVariablesV2.mockResolvedValue({ errorMsg: "Config.toml is not valid" });
        await edit("apiKey", '"secret"');
        await click(saveButton());
        expect(items.apiKey.pendingValue).toBe('"secret"');
        expect(saveButton().disabled).toBe(false);
    });

    it("keeps the Save Changes label and icon after an edit", async () => {
        expect(saveLabel()).toBe("Save Changes");
        expect(saveButton().querySelector("[data-codicon='save']")).not.toBeNull();
        await edit("apiKey", '"secret"');
        expect(saveLabel()).toBe("Save Changes");
    });

    it("keeps an edit across a module switch, without asking, and saves it from any module", async () => {
        await edit("apiKey", '"secret"');
        await click(libraryRow("ballerina/log"));
        expect(prompt()).toBeNull();
        expect(heading()).toBe("ballerina/log");

        await click(saveButton());
        expect(savedValues()).toEqual([expect.objectContaining({ value: '"secret"' })]);
    });

    it("keeps Save reachable while a search matches nothing", async () => {
        await edit("apiKey", '"secret"');
        await search("no-such-variable");
        expect(container.textContent).toContain("No configurable variables found");
        expect(saveButton().disabled).toBe(false);
    });

    it("asks before leaving an edit behind, and stays on Cancel", async () => {
        await edit("apiKey", '"secret"');
        await toTests();
        expect(prompt()).not.toBeNull();

        const mountsBeforeCancel = dropdownMounts;
        await click(button("Cancel"));
        expect(prompt()).toBeNull();
        expect(heading()).toBe("sample");
        expect(dropdownMounts).toBe(mountsBeforeCancel + 1); // shows Application again, not the refused Test
        expect(items.apiKey.pendingValue).toBe('"secret"');
    });

    it("takes focus, and cancels on Escape", async () => {
        await edit("apiKey", '"secret"');
        await toTests();
        expect(document.activeElement).toBe(prompt());

        await act(async () => {
            prompt().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        });
        expect(prompt()).toBeNull();
        expect(heading()).toBe("sample");
        expect(items.apiKey.pendingValue).toBe('"secret"');
    });

    it("drops the edit and moves on Discard", async () => {
        await edit("apiKey", '"secret"');
        const resetToken = items.apiKey.resetToken;
        await toTests();
        await click(button("Discard"));

        expect(prompt()).toBeNull();
        expect(heading()).toBe("Tests : sample");
        expect(updateConfigVariablesV2).not.toHaveBeenCalled();
        expect(saveButton().disabled).toBe(true);
        expect(items.apiKey.pendingValue).toBeUndefined();
        expect(items.apiKey.resetToken).not.toBe(resetToken); // record editors reload the stored value
    });

    it("saves the edit and moves on Save", async () => {
        await edit("apiKey", '"secret"');
        await toTests();
        await click(button("Save"));

        expect(savedValues()).toEqual([expect.objectContaining({ value: '"secret"' })]);
        expect(prompt()).toBeNull();
        expect(heading()).toBe("Tests : sample");
    });

    it("explains a failed save in the prompt, and stays", async () => {
        updateConfigVariablesV2.mockResolvedValue({ errorMsg: "Config.toml is not valid" });
        await edit("apiKey", '"secret"');
        await toTests();
        await click(button("Save"));

        expect(prompt()).not.toBeNull();
        expect(container.querySelector("[data-testid='unsaved-config-changes-error']").textContent)
            .toContain("Config.toml is not valid");
        expect(heading()).toBe("sample");
    });

    it("tells the extension whether there are unsaved edits", async () => {
        expect(setUnsavedChanges).toHaveBeenLastCalledWith({ hasUnsavedChanges: false });
        await edit("apiKey", '"secret"');
        expect(setUnsavedChanges).toHaveBeenLastCalledWith({ hasUnsavedChanges: true });
        await click(saveButton());
        expect(setUnsavedChanges).toHaveBeenLastCalledWith({ hasUnsavedChanges: false });
    });

    it("lets the extension leave at once when nothing is edited", async () => {
        let answer: unknown;
        await act(async () => { answer = await confirmUnsavedChanges({ action: "navigate" }); });
        expect(answer).toEqual({ proceed: true, hasUnsavedChanges: false });
        expect(prompt()).toBeNull();
    });

    // The extension asks before back, home, opening another view, run and debug.
    const askFromExtension = async (action: string) => {
        let answer: Promise<unknown>;
        await act(async () => { answer = confirmUnsavedChanges({ action }); });
        return () => answer;
    };

    it("asks before the extension navigates away, and keeps the edit on Cancel", async () => {
        await edit("apiKey", '"secret"');
        const answer = await askFromExtension("navigate");
        expect(prompt()).not.toBeNull();

        await click(button("Cancel"));
        await expect(answer()).resolves.toEqual({ proceed: false, hasUnsavedChanges: true });
        expect(items.apiKey.pendingValue).toBe('"secret"');
    });

    it("keeps Tab and Shift+Tab inside the prompt", async () => {
        await edit("apiKey", '"secret"');
        await askFromExtension("navigate");
        const tab = (shiftKey = false) => act(async () => {
            document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true }));
        });
        const promptButtons = Array.from(prompt().querySelectorAll("button"));
        const first = promptButtons[0];
        const last = promptButtons[promptButtons.length - 1];

        await tab(true); // from the dialog itself, backwards
        expect(document.activeElement).toBe(last);
        await tab(); // past the last one
        expect(document.activeElement).toBe(first);
        await tab(true); // back past the first one
        expect(document.activeElement).toBe(last);
    });

    it("gives focus back when the prompt closes", async () => {
        await edit("apiKey", '"secret"');
        saveButton().focus();
        await askFromExtension("navigate");
        expect(document.activeElement).toBe(prompt());

        await click(button("Cancel"));
        expect(document.activeElement).toBe(saveButton());
    });

    it("lets the extension navigate after Discard, with the edit gone", async () => {
        await edit("apiKey", '"secret"');
        const answer = await askFromExtension("navigate");
        await click(button("Discard"));
        await expect(answer()).resolves.toEqual({ proceed: true, hasUnsavedChanges: false });
        expect(items.apiKey.pendingValue).toBeUndefined();
    });

    it("saves, then lets the extension run", async () => {
        await edit("apiKey", '"secret"');
        const answer = await askFromExtension("run");
        expect(button("Save and Run")).toBeDefined();
        await click(button("Save and Run"));
        expect(savedValues()).toEqual([expect.objectContaining({ value: '"secret"' })]);
        await expect(answer()).resolves.toEqual({ proceed: true, hasUnsavedChanges: false });
    });

    it("runs without saving and keeps the edit", async () => {
        await edit("apiKey", '"secret"');
        const answer = await askFromExtension("run");
        await click(button("Run Without Saving"));
        await expect(answer()).resolves.toEqual({ proceed: true, hasUnsavedChanges: true });
        expect(updateConfigVariablesV2).not.toHaveBeenCalled();
        expect(items.apiKey.pendingValue).toBe('"secret"');
    });

    it("words the prompt for debugging", async () => {
        await edit("apiKey", '"secret"');
        await askFromExtension("debug");
        expect(button("Save and Debug")).toBeDefined();
        expect(button("Debug Without Saving")).toBeDefined();
    });

    it("lets the extension go ahead when the view closes mid-question", async () => {
        await edit("apiKey", '"secret"');
        const answer = await askFromExtension("navigate");
        act(() => root.unmount());
        await expect(answer()).resolves.toEqual({ proceed: true, hasUnsavedChanges: false });
        expect(setUnsavedChanges).toHaveBeenLastCalledWith({ hasUnsavedChanges: false });
        root = createRoot(container); // afterEach unmounts again
    });

    it("asks before switching environment with an edit", async () => {
        await edit("apiKey", '"secret"');
        await click(container.querySelector("[data-testid='to-tests']"));
        expect(prompt()).not.toBeNull();
        expect(heading()).toBe("sample");
    });

    it("INVARIANT: leaves an open prompt to be answered first, and does nothing, when the extension asks meanwhile", async () => {
        await edit("apiKey", '"secret"');
        await toTests();
        expect(prompt()).not.toBeNull();

        const run = await askFromExtension("run");
        await expect(run()).resolves.toEqual({ proceed: false, hasUnsavedChanges: true });
        expect(button("Save and Run")).toBeUndefined(); // still the environment switch's prompt

        await click(button("Discard"));
        expect(prompt()).toBeNull();
        expect(heading()).toBe("Tests : sample"); // the switch went ahead
    });
});
