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

// A controllable stand-in for the parts of `vscode` the recommendation touches: open documents,
// the document-open event, installed extensions, the notification and the command it runs.
const mockVscode = {
    textDocuments: [] as unknown[],
    openListeners: new Set<(document: unknown) => void>(),
    installed: [] as { packageJSON?: unknown }[],
    // The button the user picks on the next notification; undefined = closed without a choice.
    choice: undefined as string | undefined,
    showInformationMessage: jest.fn(),
    executeCommand: jest.fn(),
};

jest.mock('vscode', () => ({
    workspace: {
        get textDocuments() { return mockVscode.textDocuments; },
        onDidOpenTextDocument: (listener: (document: unknown) => void) => {
            mockVscode.openListeners.add(listener);
            return { dispose: () => mockVscode.openListeners.delete(listener) };
        },
    },
    extensions: { get all() { return mockVscode.installed; } },
    window: { showInformationMessage: (...args: unknown[]) => mockVscode.showInformationMessage(...args) },
    commands: { executeCommand: (...args: unknown[]) => mockVscode.executeCommand(...args) },
}), { virtual: true });

import {
    activate,
    hasTomlGrammar,
    RECOMMENDED_TOML_EXTENSION_ID,
    TOML_RECOMMENDATION_DISMISSED_KEY,
} from "../features/editor-support/toml-recommendation";

const manifest = require("../../package.json");

type Installed = Parameters<typeof hasTomlGrammar>[0];

function ext(grammars?: { language?: string }[]) {
    return { packageJSON: grammars === undefined ? {} : { contributes: { grammars } } };
}

function doc(path: string, languageId = "toml", scheme = "file") {
    return { languageId, uri: { scheme, fsPath: path } };
}

function fakeContext(dismissed = false) {
    const state = new Map<string, unknown>(dismissed ? [[TOML_RECOMMENDATION_DISMISSED_KEY, true]] : []);
    const subscriptions: { dispose(): unknown }[] = [];
    return {
        state,
        subscriptions,
        globalState: {
            get: (key: string) => state.get(key),
            update: (key: string, value: unknown) => { state.set(key, value); return Promise.resolve(); },
        },
        deactivate: () => subscriptions.forEach((s) => s.dispose()),
    };
}

function start(context = fakeContext()) {
    activate(context as unknown as Parameters<typeof activate>[0]);
    return context;
}

function open(document: ReturnType<typeof doc>) {
    [...mockVscode.openListeners].forEach((listener) => listener(document));
}

// Lets the notification's `.then` callback run.
const settle = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
    mockVscode.textDocuments = [];
    mockVscode.openListeners.clear();
    mockVscode.installed = [];
    mockVscode.choice = undefined;
    mockVscode.showInformationMessage.mockReset().mockImplementation(() => Promise.resolve(mockVscode.choice));
    mockVscode.executeCommand.mockReset().mockResolvedValue(undefined);
});

describe("extensions installed alongside Ballerina", () => {
    // Installing an extension that packs or depends on another publisher's extension makes VS Code
    // ask the user to trust that publisher; only the verified wso2 publisher may appear here.
    it("come only from the wso2 publisher", () => {
        const pulledIn: string[] = [...(manifest.extensionPack ?? []), ...(manifest.extensionDependencies ?? [])];
        const foreign = pulledIn.filter((id) => id.split(".")[0].toLowerCase() !== "wso2");
        expect(foreign).toEqual([]);
    });
});

describe("TOML grammar detection", () => {
    it("finds a grammar contributed for the toml language", () => {
        expect(hasTomlGrammar([ext([{ language: "yaml" }]), ext([{ language: "toml" }])])).toBe(true);
    });

    it.each<[string, Installed]>([
        ["no extensions", []],
        ["extensions without contributions", [ext(), { packageJSON: undefined }]],
        ["grammars for other languages", [ext([{ language: "ballerina" }, {}])]],
        // Ballerina registers the toml language itself but contributes no grammar for it.
        ["a toml language with no grammar", [{ packageJSON: { contributes: { languages: [{ id: "toml" }] } } }]],
    ])("reports none for %s", (_label, installed) => {
        expect(hasTomlGrammar(installed)).toBe(false);
    });

    it("reports none for this extension's own manifest", () => {
        expect(hasTomlGrammar([{ packageJSON: manifest }])).toBe(false);
    });
});

describe("TOML extension recommendation", () => {
    it("is shown at most once per session, however many TOML files open", () => {
        mockVscode.textDocuments = [doc("/p/Ballerina.toml")];
        start();
        open(doc("/p/Config.toml"));
        open(doc("/p/Cloud.toml"));

        expect(mockVscode.showInformationMessage).toHaveBeenCalledTimes(1);
    });

    it("is shown for a TOML file that opens after activation", () => {
        start();
        expect(mockVscode.showInformationMessage).not.toHaveBeenCalled();

        open(doc("/p/Config.toml"));
        expect(mockVscode.showInformationMessage).toHaveBeenCalledTimes(1);
    });

    it.each([
        ["a Ballerina file", doc("/p/main.bal", "ballerina")],
        ["a TOML file that is not on disk", doc("/p/Ballerina.toml", "toml", "git")],
    ])("ignores %s and waits for a local TOML file", (_label, other) => {
        start();
        open(other);
        expect(mockVscode.showInformationMessage).not.toHaveBeenCalled();

        open(doc("/p/Config.toml"));
        expect(mockVscode.showInformationMessage).toHaveBeenCalledTimes(1);
    });

    it("is not shown when an installed extension already highlights TOML", () => {
        mockVscode.installed = [ext([{ language: "toml" }])];
        start();
        open(doc("/p/Config.toml"));

        expect(mockVscode.showInformationMessage).not.toHaveBeenCalled();
    });

    it("opens the recommended extension's page on View Extension", async () => {
        mockVscode.choice = "View Extension";
        const context = start();
        open(doc("/p/Config.toml"));
        await settle();

        expect(mockVscode.executeCommand).toHaveBeenCalledWith("extension.open", RECOMMENDED_TOML_EXTENSION_ID);
        expect(context.state.get(TOML_RECOMMENDATION_DISMISSED_KEY)).toBeUndefined();
    });

    it("stays off in later sessions after Don't Show Again", async () => {
        mockVscode.choice = "Don't Show Again";
        const context = start();
        open(doc("/p/Config.toml"));
        await settle();

        expect(context.state.get(TOML_RECOMMENDATION_DISMISSED_KEY)).toBe(true);
        expect(mockVscode.executeCommand).not.toHaveBeenCalled();

        // A new session that keeps the stored preference.
        mockVscode.showInformationMessage.mockClear();
        mockVscode.openListeners.clear();
        mockVscode.textDocuments = [doc("/p/Ballerina.toml")];
        start(context);
        open(doc("/p/Config.toml"));

        expect(mockVscode.showInformationMessage).not.toHaveBeenCalled();
        expect(mockVscode.openListeners.size).toBe(0);
    });

    it("shows again in a later session when closed without a choice", async () => {
        const context = start();
        open(doc("/p/Config.toml"));
        await settle();
        expect(context.state.get(TOML_RECOMMENDATION_DISMISSED_KEY)).toBeUndefined();

        mockVscode.showInformationMessage.mockClear();
        start(fakeContext());
        open(doc("/p/Config.toml"));
        expect(mockVscode.showInformationMessage).toHaveBeenCalledTimes(1);
    });

    it("stops listening when the extension deactivates", () => {
        const context = start();
        expect(mockVscode.openListeners.size).toBe(1);

        context.deactivate();
        expect(mockVscode.openListeners.size).toBe(0);
    });

    it("stops listening once it has been shown", () => {
        start();
        open(doc("/p/Config.toml"));

        expect(mockVscode.openListeners.size).toBe(0);
    });
});
