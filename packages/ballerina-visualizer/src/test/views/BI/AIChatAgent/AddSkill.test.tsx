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

// L2: the Import Skills panel the agent's + Skill button opens, rendered with a fake rpc client. The form uses the
// toolkit's real TextField, TextArea, DirectorySelector, Button, CheckBox, ErrorBanner and Typography; only the VS Code web components those wrap
// (vscode-text-field, vscode-button, ...) are swapped for plain elements, since jsdom defines no custom elements and the
// toolkit's ESM build does not load under Jest. The folder picker is the extension's dialog, so a picked folder comes in
// through the fake's `pickAgentSkillFolder`, as it does in VS Code.

import React from "react";
import { createRoot, Root } from "react-dom/client";
import { act } from "react-dom/test-utils";
import type {
    AgentSkillData,
    AgentSkillFolder,
    AgentSkillWriteResponse,
    FlowNode,
    InspectAgentSkillFolderResponse,
} from "@wso2/ballerina-core";

// Only the skill rules from ballerina-core: its barrel loads the LS client, which jest can't parse.
jest.mock("@wso2/ballerina-core", () => jest.requireActual("@wso2/ballerina-core/lib/utils/agent-skill-utils"));
jest.mock("@wso2/ballerina-rpc-client", () => {
    const h = require("../../../rpcHarness");
    return { __esModule: true, useRpcContext: h.useRpcContext, Context: h.TestRpcContext };
});

// Plain stand-ins for the VS Code web components the toolkit wraps. The toolkit's sources resolve their own copy of
// @vscode/webview-ui-toolkit, so that copy is mocked too.
function mockVSCodeComponents() {
    const R = jest.requireActual("react");
    const field = (tag: "input" | "textarea") => R.forwardRef(({ children, id, value, placeholder, disabled, onInput, onKeyDown }: any, ref: any) =>
        R.createElement("div", null, children, R.createElement(tag, {
            ref, id, value: value ?? "", placeholder, disabled, onKeyDown, onChange: onInput,
        })));
    // Any other component the toolkit's modules style at load time (data grids, panels, ...) is a plain div.
    const plain = R.forwardRef(({ children }: any, ref: any) => R.createElement("div", { ref }, children));
    const known: Record<string, unknown> = {
        __esModule: true,
        VSCodeTextField: field("input"),
        VSCodeTextArea: field("textarea"),
        VSCodeButton: R.forwardRef(({ children, onClick, disabled, title, className, ...rest }: any, ref: any) =>
            R.createElement("button", { ref, type: "button", onClick, disabled, title, className, "data-testid": rest["data-testid"] }, children)),
        VSCodeCheckbox: R.forwardRef(({ children, checked, disabled, onClick, value }: any, ref: any) =>
            R.createElement("label", null, R.createElement("input", {
                ref, type: "checkbox", checked: !!checked, disabled, onClick, value, onChange: (): undefined => undefined,
            }), children)),
        VSCodeProgressRing: (): null => null,
    };
    return new Proxy(known, {
        get: (target, key) => (key in target ? target[key as string] : typeof key === "string" && key.startsWith("VSCode") ? plain : undefined),
    });
}
jest.mock("@vscode/webview-ui-toolkit/react", () => mockVSCodeComponents());
jest.mock(
    require.resolve("@vscode/webview-ui-toolkit/react", {
        paths: [require("path").dirname(require.resolve("@wso2/ui-toolkit/package.json"))],
    }),
    () => mockVSCodeComponents()
);

jest.mock("@wso2/ui-toolkit", () => {
    const R = jest.requireActual("react");
    const src = "@wso2/ui-toolkit/src/components";
    return {
        __esModule: true,
        TextField: jest.requireActual(`${src}/TextField/TextField`).TextField,
        TextArea: jest.requireActual(`${src}/TextArea/TextArea`).TextArea,
        DirectorySelector: jest.requireActual(`${src}/DirectorySelector/DirectorySelector`).DirectorySelector,
        Button: jest.requireActual(`${src}/Button/Button`).Button,
        CheckBox: jest.requireActual(`${src}/CheckBoxGroup/CheckBoxGroup`).CheckBox,
        ErrorBanner: jest.requireActual(`${src}/Commons/ErrorBanner`).ErrorBanner,
        Typography: jest.requireActual(`${src}/Typography/Typography`).Typography,
        ThemeColors: new Proxy({}, { get: () => "#000" }),
        Codicon: ({ name }: any) => R.createElement("i", { "data-codicon": name }),
        Icon: ({ name }: any) => R.createElement("i", { "data-icon": name }),
    };
});

jest.mock("@wso2/ballerina-side-panel", () => {
    const R = jest.requireActual("react");
    return { __esModule: true, WarningBanner: ({ warningMsg }: any) => R.createElement("div", { "data-testid": "warning" }, warningMsg) };
});

// The tool-list queue and undo grouping are tested with them; here they just run the edit.
jest.mock("../../../../views/BI/AIChatAgent/utils", () => ({
    __esModule: true,
    serializeAgentToolsEdit: (run: () => Promise<unknown>) => run(),
    withUndoGroup: (_rpc: unknown, run: () => Promise<unknown>) => run(),
}));

// The LS's edit to the agent's skills list (AgentSkillsEditorTest); here it edits nothing and resolves at once.
const mockEditAgentSkills = jest.fn();

import { TestRpcContext } from "../../../rpcHarness";
import {
    duplicateSkillNameMessage,
    failedImportsMessage,
    ImportSkillForm,
    partialSkillWriteMessage,
} from "../../../../views/BI/AIChatAgent/AddSkill";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
// The jest preset compiles TSX with the classic runtime; the component is written for the automatic one.
(globalThis as any).React = React;

const PACKAGE = "/work/hr";
const PICKED = "/home/me/skills";

const agent = (skills: AgentSkillData[] = []): FlowNode => ({
    id: "agent-1",
    codedata: {
        node: "AGENT",
        lineRange: { fileName: "agents.bal", startLine: { line: 1, offset: 0 }, endLine: { line: 4, offset: 1 } },
    },
    properties: { variable: { value: "hrAgent" }, tools: { value: [] } },
    metadata: { label: "AI Agent", data: { agentInfo: { skills } } },
} as unknown as FlowNode);

const folder = (name: string, dir = `${PICKED}/${name}`, extra: Partial<AgentSkillFolder> = {}): AgentSkillFolder => ({
    dir, skillMdPath: `${dir}/SKILL.md`, name, description: `The ${name} skill`, resources: [], issues: [], ...extra,
});

const copiedTo = (name: string) => `${PACKAGE}/resources/hr/hrAgent/skills/${name}`;

const written = (name: string): AgentSkillWriteResponse => ({
    entry: { kind: "PACKAGED_SKILL_SOURCE", path: `hr/hrAgent/skills/${name}` },
    folder: folder(name, copiedTo(name)),
});

function fakeRpc(overrides: Record<string, jest.Mock> = {}) {
    const ai = {
        resolveAgentSkills: jest.fn(async () => ({ skills: [] as unknown[] })),
        inspectAgentSkillFolder: jest.fn(async (): Promise<InspectAgentSkillFolderResponse> => ({ folders: [] })),
        importAgentSkill: jest.fn(async ({ sourceDir }: { sourceDir: string }) => written(sourceDir.split("/").pop()!)),
        pickAgentSkillFolder: jest.fn(async () => ({ path: PICKED })),
        editAgentSkills: mockEditAgentSkills,
        ...overrides,
    };
    const rpcClient = {
        getAIAgentRpcClient: () => ai,
        getVisualizerRpcClient: () => ({ joinProjectPath: async ({ segments }: { segments: string[] }) => ({ filePath: `${PACKAGE}/${segments[0]}` }) }),
    };
    return { ai, rpcClient };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    mockEditAgentSkills.mockReset().mockResolvedValue({});
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

/** Lets pending promises (the RPC fakes, the agent write) and the renders they cause finish. */
const settle = async () => {
    for (let i = 0; i < 5; i++) {
        await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    }
};

async function renderWith(ui: React.ReactElement, rpcClient: object) {
    act(() => root.render(<TestRpcContext.Provider value={{ rpcClient }}>{ui}</TestRpcContext.Provider>));
    await settle();
}

const byTestId = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = () => container.textContent ?? "";
const click = (element: Element | null) => act(() => { (element as HTMLElement).click(); });
const importButton = () => byTestId("import-skill") as HTMLButtonElement;
const checkbox = (name: string) => byTestId(`skill-folder-${name}`)?.querySelector("input[type=checkbox]") as HTMLInputElement;

/** A skill the agent already has: ticked, locked, badged Added, its name left as it is, and listed after the rest. */
function expectAdded(name: string) {
    const row = byTestId(`skill-folder-${name}`);
    expect(checkbox(name).checked).toBe(true);
    expect(checkbox(name).disabled).toBe(true);
    expect(byTestId(`skill-folder-added-${name}`)?.textContent).toBe("Added");
    expect(row?.textContent).not.toContain("already added");
    const rows = Array.from(container.querySelectorAll("[data-testid^='skill-folder-']:not([data-testid^='skill-folder-added-'])"));
    const firstAdded = rows.findIndex((r) => r.getAttribute("data-added") === "true");
    expect(rows.slice(firstAdded).every((r) => r.getAttribute("data-added") === "true")).toBe(true);
}

async function browse() {
    click(byTestId("directory-selector-btn"));
    await settle();
}

/** Opens the panel and clicks Browse; the fake picks PICKED, and the folder reads as `inspected`. */
async function renderImport(inspected: InspectAgentSkillFolderResponse, node = agent(), overrides: Record<string, jest.Mock> = {}) {
    const rpc = fakeRpc({ inspectAgentSkillFolder: jest.fn(async () => inspected), ...overrides });
    const onSave = jest.fn();
    await renderWith(<ImportSkillForm agentNode={node} onSave={onSave} />, rpc.rpcClient);
    await browse();
    return { onSave, ...rpc };
}

describe("Import Skills: picking a folder", () => {
    it("opens the folder dialog only when Browse is clicked", async () => {
        const rpc = fakeRpc();
        await renderWith(<ImportSkillForm agentNode={agent()} onSave={jest.fn()} />, rpc.rpcClient);
        expect(rpc.ai.pickAgentSkillFolder).not.toHaveBeenCalled();
        expect(importButton().disabled).toBe(true);
        await browse();
        expect(rpc.ai.pickAgentSkillFolder).toHaveBeenCalledTimes(1);
    });

    it("starts the folder dialog in this agent's skills folder, and reads the folder picked", async () => {
        const { ai } = await renderImport({ folders: [folder("tone")] });
        expect(ai.pickAgentSkillFolder).toHaveBeenCalledTimes(1);
        expect(ai.pickAgentSkillFolder).toHaveBeenCalledWith(expect.objectContaining({ filePath: `${PACKAGE}/agents.bal`, agentName: "hrAgent" }));
        expect(ai.inspectAgentSkillFolder).toHaveBeenCalledWith({ filePath: `${PACKAGE}/agents.bal`, path: PICKED, agentName: "hrAgent" });
    });

    it("doesn't open the dialog again by itself when it re-renders", async () => {
        const { ai } = await renderImport({ folders: [folder("tone")] });
        click(checkbox("tone"));
        await settle();
        expect(ai.pickAgentSkillFolder).toHaveBeenCalledTimes(1);
    });

    it("waits when the dialog is cancelled, and opens it again on Browse", async () => {
        const pickAgentSkillFolder = jest.fn().mockResolvedValueOnce({}).mockResolvedValue({ path: PICKED });
        const { ai } = await renderImport({ folders: [folder("tone")] }, agent(), { pickAgentSkillFolder });
        expect(ai.inspectAgentSkillFolder).not.toHaveBeenCalled();
        expect(importButton().disabled).toBe(true);
        click(byTestId("directory-selector-btn"));
        await settle();
        expect(pickAgentSkillFolder).toHaveBeenCalledTimes(2);
        expect(byTestId("skill-folder-tone")).not.toBeNull();
    });

    it("says when the folder has no skills", async () => {
        await renderImport({ folders: [] });
        expect(text()).toContain("No skills here.");
        expect(importButton().disabled).toBe(true);
    });

    it("shows the folder's read error", async () => {
        await renderImport({ folders: [], error: "The folder can't be read" });
        expect(text()).toContain("The folder can't be read");
        expect(importButton().disabled).toBe(true);
    });
});

describe("Import Skills: the list of skills", () => {
    it("lists one skill, from a skill folder, with its description and files", async () => {
        await renderImport({ isSkill: true, folders: [folder("tone", "/home/me/tone", { resources: ["references/style.md"] })] });
        expect(byTestId("skill-folder-tone")?.textContent).toContain("The tone skill");
        expect(byTestId("skill-folder-tone")?.textContent).toContain("1 file in references/ and assets/");
        expect(checkbox("tone").checked).toBe(true);
        expect(importButton().textContent).toBe("Import Skill");
    });

    it("ticks every skill that can be imported and names the count on the button", async () => {
        await renderImport({ folders: [folder("tone"), folder("leave"), folder("travel")] });
        expect(importButton().textContent).toBe("Import 3 Skills");
        click(checkbox("travel"));
        expect(importButton().textContent).toBe("Import 2 Skills");
        click(checkbox("leave"));
        expect(importButton().textContent).toBe("Import Skill");
        click(checkbox("tone"));
        expect(importButton().disabled).toBe(true);
    });

    it("shows a skill with an error, and does not offer it", async () => {
        const broken = folder("broken", undefined, { issues: [{ severity: "error", message: "SKILL.md has no description" }] });
        await renderImport({ folders: [broken, folder("tone")] });
        expect(byTestId("skill-folder-broken")?.textContent).toContain("SKILL.md has no description");
        expect(checkbox("broken").disabled).toBe(true);
        expect(importButton().textContent).toBe("Import Skill");
    });

    it("shows a warning on a skill, and still offers it", async () => {
        const warned = folder("tone", undefined, { issues: [{ severity: "warning", message: "The name differs from the folder" }] });
        await renderImport({ folders: [warned] });
        expect(byTestId("skill-folder-tone")?.textContent).toContain("The name differs from the folder");
        expect(checkbox("tone").disabled).toBe(false);
        expect(importButton().disabled).toBe(false);
    });

    it("shows a skill the agent already loads from this folder as added, and does not offer it", async () => {
        const tone = folder("tone", copiedTo("tone"), { resourcePath: "hr/hrAgent/skills/tone" });
        const node = agent([{ kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/tone" }]);
        await renderImport({ folders: [tone, folder("leave", copiedTo("leave"))] }, node);
        expectAdded("tone");
        expect(importButton().textContent).toBe("Import Skill");
    });

    it("shows a skill still being added to the agent as added, so it isn't imported twice", async () => {
        const tone = folder("tone", copiedTo("tone"), { resourcePath: "hr/hrAgent/skills/tone" });
        const rpc = fakeRpc({ inspectAgentSkillFolder: jest.fn(async () => ({ folders: [tone, folder("leave", copiedTo("leave"))] })) });
        const pending = (): AgentSkillData[] => [{ kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/tone", pending: true }];
        const node = agent();
        const onSave = jest.fn();
        const ui = () => <ImportSkillForm agentNode={node} onSave={onSave} pending={pending()} />;
        await renderWith(ui(), rpc.rpcClient);
        await browse();
        expectAdded("tone");
        // Hosts build the pending list on every render: a new list with the same paths must not reset the ticks.
        click(checkbox("leave"));
        expect(importButton().disabled).toBe(true);
        await renderWith(ui(), rpc.rpcClient);
        expect(importButton().disabled).toBe(true);
    });

    it("disables a skill whose name the agent already has", async () => {
        const existing: AgentSkillData = { kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/tone" };
        const resolveAgentSkills = jest.fn(async () => ({ skills: [{ entry: existing, folders: [folder("tone", copiedTo("tone"))], packaged: true }] }));
        await renderImport({ folders: [folder("tone"), folder("leave")] }, agent([existing]), { resolveAgentSkills });
        expect(resolveAgentSkills).toHaveBeenCalledWith({ filePath: `${PACKAGE}/agents.bal`, agentName: "hrAgent", skills: [existing] });
        expect(byTestId("skill-folder-tone")?.textContent).toContain(duplicateSkillNameMessage("tone"));
        expect(duplicateSkillNameMessage("tone")).toBe("A skill named tone is already added; the agent would skip this one");
        expect(checkbox("tone").disabled).toBe(true);
        expect(importButton().textContent).toBe("Import Skill");
    });

    it("disables a skill named like an inline skill of the agent", async () => {
        await renderImport({ folders: [folder("tone")] }, agent([{ kind: "INLINE_SKILL", name: "tone" }]));
        expect(byTestId("skill-folder-tone")?.textContent).toContain(duplicateSkillNameMessage("tone"));
        expect(importButton().disabled).toBe(true);
    });

    it("disables the second of two skills here with the same name", async () => {
        await renderImport({ folders: [folder("tone", "/x/a/tone"), folder("tone", "/x/b/tone"), folder("leave")] });
        const rows = Array.from(container.querySelectorAll('[data-testid="skill-folder-tone"]'));
        expect(rows).toHaveLength(2);
        expect(rows[0].textContent).not.toContain(duplicateSkillNameMessage("tone"));
        expect(rows[1].textContent).toContain(duplicateSkillNameMessage("tone"));
        expect((rows[1].querySelector("input[type=checkbox]") as HTMLInputElement).disabled).toBe(true);
        expect(importButton().textContent).toBe("Import 2 Skills");
    });
});

describe("Import Skills: importing", () => {
    it("copies each ticked skill, then adds them all to the agent in one edit", async () => {
        const { onSave, ai } = await renderImport({ folders: [folder("tone"), folder("leave"), folder("travel")] });
        click(checkbox("leave"));
        click(importButton());
        await settle();
        expect(ai.importAgentSkill.mock.calls.map(([request]) => request)).toEqual([
            { filePath: `${PACKAGE}/agents.bal`, agentName: "hrAgent", sourceDir: `${PICKED}/tone` },
            { filePath: `${PACKAGE}/agents.bal`, agentName: "hrAgent", sourceDir: `${PICKED}/travel` },
        ]);
        expect(mockEditAgentSkills).toHaveBeenCalledTimes(1);
        const added = [
            { kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/tone" },
            { kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/travel" },
        ];
        expect(mockEditAgentSkills.mock.calls[0][0].add).toEqual(added);
        expect(onSave).toHaveBeenCalledTimes(1);
        // The saved entries go to the host, which draws them at once while the flow model is fetched again.
        expect(onSave.mock.calls[0][1]).toEqual(added);
    });

    it("imports once however often Import is clicked while it saves", async () => {
        let finish!: (value: AgentSkillWriteResponse) => void;
        const importAgentSkill = jest.fn(() => new Promise<AgentSkillWriteResponse>((resolve) => { finish = resolve; }));
        const { onSave } = await renderImport({ folders: [folder("tone")] }, agent(), { importAgentSkill });
        act(() => { importButton().click(); importButton().click(); });
        click(importButton());
        expect(importAgentSkill).toHaveBeenCalledTimes(1);
        await act(async () => finish(written("tone")));
        await settle();
        expect(onSave).toHaveBeenCalledTimes(1);
    });

    it("never imports a skill it doesn't offer", async () => {
        const { ai } = await renderImport({ folders: [folder("tone")] }, agent([{ kind: "INLINE_SKILL", name: "tone" }]));
        click(importButton());
        await settle();
        expect(ai.importAgentSkill).not.toHaveBeenCalled();
    });

    it("adds the skills that copied when another fails, has the agent draw them, keeps the panel open, and shows them as added", async () => {
        const importAgentSkill = jest.fn(async ({ sourceDir }: { sourceDir: string }) => sourceDir.endsWith("leave")
            ? { error: "A skill folder named leave already exists for this agent" } : written(sourceDir.split("/").pop()!));
        const { onSave } = await renderImport({ folders: [folder("tone"), folder("leave")] }, agent(), { importAgentSkill });
        click(importButton());
        await settle();
        expect(mockEditAgentSkills.mock.calls[0][0].add).toEqual([{ kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/tone" }]);
        // The saved skill goes to the host at once, with the panel kept open: the agent draws it while the error shows.
        expect(onSave).toHaveBeenCalledTimes(1);
        expect(onSave.mock.calls[0][1]).toEqual([{ kind: "PACKAGED_SKILL_SOURCE", path: "hr/hrAgent/skills/tone" }]);
        expect(onSave.mock.calls[0][2]).toBe(true);
        expect(text()).toContain(failedImportsMessage([{ name: "leave", error: "A skill folder named leave already exists for this agent" }]));
        expect(failedImportsMessage([{ name: "leave", error: "it exists" }])).toBe("leave wasn't imported: it exists.");
        expectAdded("tone");
        // What failed can be tried again; what was added can't be added twice.
        expect(importButton().textContent).toBe("Import Skill");
    });

    it("says where the folders were copied when they can't be added to the agent", async () => {
        mockEditAgentSkills.mockRejectedValue(new Error("the file changed"));
        const { onSave } = await renderImport({ folders: [folder("tone"), folder("leave")] });
        click(importButton());
        await settle();
        expect(text()).toContain(partialSkillWriteMessage([copiedTo("tone"), copiedTo("leave")], new Error("the file changed")));
        expect(partialSkillWriteMessage([copiedTo("tone")], new Error("the file changed"))).toBe(
            `The skill folder was copied to ${copiedTo("tone")}, but couldn't be added to the agent: the file changed. `
            + "Import it again from there to add it.");
        expect(onSave).not.toHaveBeenCalled();
        expect(importButton().disabled).toBe(false);
    });

    it("never rewrites skills set from an expression, and says the folder is there", async () => {
        mockEditAgentSkills.mockResolvedValue({ error: "This agent's skills are set in code (skills = mySkills)" });
        const { onSave } = await renderImport({ folders: [folder("tone")] });
        click(importButton());
        await settle();
        expect(text()).toContain("The skill folder was copied to");
        expect(text()).toContain("skills = mySkills");
        expect(onSave).not.toHaveBeenCalled();
    });
});

// An agent built in a class's init is `self.agent`, which can't be a folder name; the Definition page passes the class's
// name instead, and the form must use it for the skills folder and every skill RPC.
describe("an agent defined in a class", () => {
    it("picks, inspects and imports for the class", async () => {
        const node = agent();
        (node.properties as any).variable = { ...(node.properties as any).variable, value: "self.agent" };
        const rpc = fakeRpc({ inspectAgentSkillFolder: jest.fn(async () => ({ folders: [folder("tone")] })) });
        await renderWith(<ImportSkillForm agentNode={node} agentName="HrAgent" onSave={jest.fn()} />, rpc.rpcClient);
        await browse();
        expect(text()).toContain("resources/<package>/HrAgent/skills/");
        click(importButton());
        await settle();
        for (const call of [rpc.ai.pickAgentSkillFolder, rpc.ai.inspectAgentSkillFolder, rpc.ai.importAgentSkill]) {
            expect(call).toHaveBeenCalledWith(expect.objectContaining({ agentName: "HrAgent" }));
        }
    });
});
