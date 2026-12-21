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

/**
 * A configurable update writes Config.toml to disk, since runs and the next update read it from there. A buffer
 * that already holds unsaved changes is saved before the language server is asked, as it reads the file from disk.
 */

// The module jest maps `vscode` to, imported by path so the stubs tests reassign stay mutable.
import { workspace } from "./__mocks__/vscode";
import type { FlowNode, UpdateConfigVariableRequestV2, UpdateConfigVariableResponseV2 } from "@wso2/ballerina-core";
import { COMPETING_SAVE_WAIT_MS } from "../features/ai/utils/project/unsaved-documents";
import {
    saveTomlFiles,
    TOML_SAVE_FAILED_ERROR,
    updateConfigVariable,
    updateConfigVariablesInTurn,
} from "../utils/config-toml-save";

const CONFIG_TOML = "/ws/sample/Config.toml";

type Response = UpdateConfigVariableResponseV2;

// An update of the configurable in module `name`, so a test can tell the updates apart.
const request = (name = ""): UpdateConfigVariableRequestV2 => ({
    configFilePath: "/ws/sample/config.bal",
    configVariable: { properties: {} } as FlowNode,
    packageName: "wso2/sample",
    moduleName: name,
});

const EDITS: Response["textEdits"] = {
    [CONFIG_TOML]: [{ range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, newText: 'apiKey = "secret"' }]
};

const openDocument = (path: string, isDirty: boolean, saves = true) => {
    const document = {
        fileName: path,
        uri: { fsPath: path, toString: () => path },
        isDirty,
        save: jest.fn(() => Promise.resolve(saves)),
    };
    workspace.textDocuments = [document];
    return document;
};

describe("saving Config.toml after a configurable update", () => {
    afterEach(() => {
        workspace.textDocuments = [];
    });

    it("saves the buffer the update edited", async () => {
        const document = openDocument(CONFIG_TOML, true);
        expect(await saveTomlFiles([CONFIG_TOML])).toEqual([]);
        expect(document.save).toHaveBeenCalled();
    });

    it("says when the buffer could not be saved, after giving any other save of it time to finish", async () => {
        jest.useFakeTimers();
        try {
            const document = openDocument(CONFIG_TOML, true, false);
            const saved = saveTomlFiles([CONFIG_TOML]);
            await jest.advanceTimersByTimeAsync(COMPETING_SAVE_WAIT_MS);
            expect(await saved).toEqual([TOML_SAVE_FAILED_ERROR]);
            expect(document.save).toHaveBeenCalledTimes(2); // tried again once the wait was over
        } finally {
            jest.useRealTimers();
        }
    });

    it("INVARIANT: waits for a save of the buffer still in flight instead of reporting it unsaved", async () => {
        // The visualizer's own save of the buffer is under way: this save() says false while it is still dirty.
        const document = openDocument(CONFIG_TOML, true, false);
        document.save.mockImplementationOnce(async () => {
            setTimeout(() => { document.isDirty = false; }, 120);
            return false;
        });
        expect(await saveTomlFiles([CONFIG_TOML])).toEqual([]);
        expect(document.save).toHaveBeenCalledTimes(1);
    });

    it("INVARIANT: counts a buffer saved by someone else meanwhile as saved, though its own save() says false", async () => {
        // The visualizer saves every changed document not shown in an editor, racing this save.
        const document = openDocument(CONFIG_TOML, true, false);
        document.save.mockImplementation(async () => { document.isDirty = false; return false; });
        expect(await saveTomlFiles([CONFIG_TOML])).toEqual([]);
    });

    it("INVARIANT: saves every update of a batch when another save of the buffer wins each time", async () => {
        const document = openDocument(CONFIG_TOML, false);
        document.save.mockImplementation(async () => { document.isDirty = false; return false; });
        const deps = {
            ensureSourceFile: jest.fn(),
            requestUpdate: jest.fn(async (): Promise<Response> => ({ textEdits: EDITS })),
            applyEdits: jest.fn(async () => { document.isDirty = true; }),
        };
        const results = await updateConfigVariablesInTurn([request("a"), request("b"), request("c")],
            update => updateConfigVariable(update, deps));
        expect(results.map(r => r.saveErrorMsg)).toEqual([undefined, undefined, undefined]);
        expect(deps.requestUpdate).toHaveBeenCalledTimes(3);
    });

    it("reports a source file it cannot create, and asks for no edits", async () => {
        const deps = {
            ensureSourceFile: jest.fn(() => { throw new Error("EACCES: permission denied, open 'config.bal'"); }),
            requestUpdate: jest.fn(async (): Promise<Response> => ({ textEdits: {} })),
            applyEdits: jest.fn(async () => undefined),
        };
        const result = await updateConfigVariable(request(), deps);
        expect(result.errorMsg).toBe("EACCES: permission denied, open 'config.bal'");
        expect(deps.requestUpdate).not.toHaveBeenCalled();
    });

    it("leaves files that are not .toml, and buffers with nothing to save", async () => {
        const document = openDocument("/ws/sample/config.bal", true);
        expect(await saveTomlFiles(["/ws/sample/config.bal"])).toEqual([]);
        expect(document.save).not.toHaveBeenCalled();

        const clean = openDocument(CONFIG_TOML, false);
        expect(await saveTomlFiles([CONFIG_TOML])).toEqual([]);
        expect(clean.save).not.toHaveBeenCalled();
    });
});

// The view saves its edits in one request; the language server takes one update at a time against Config.toml
// as it is on disk, so they are sent in turn, and none after one that reached the editor but not the disk.
describe("updateConfigVariablesInTurn", () => {
    it("sends each update once the last one has finished, in order, and answers each", async () => {
        let running = 0;
        const sent: string[] = [];
        const results = await updateConfigVariablesInTurn([request("a"), request("b"), request("c")], async ({ moduleName }) => {
            expect(running).toBe(0);
            running++;
            await Promise.resolve();
            sent.push(moduleName);
            running--;
            return { textEdits: { [moduleName]: [] } };
        });
        expect(sent).toEqual(["a", "b", "c"]);
        expect(results).toEqual([{ textEdits: { a: [] } }, { textEdits: { b: [] } }, { textEdits: { c: [] } }]);
    });

    it("INVARIANT: sends nothing after an update that reached the editor but not the disk", async () => {
        const update = jest.fn(async ({ moduleName }: UpdateConfigVariableRequestV2): Promise<Response> =>
            moduleName === "b" ? { textEdits: EDITS, saveErrorMsg: TOML_SAVE_FAILED_ERROR } : { textEdits: EDITS });
        const results = await updateConfigVariablesInTurn([request("a"), request("b"), request("c")], update);
        expect(update.mock.calls.map(([{ moduleName }]) => moduleName)).toEqual(["a", "b"]);
        expect(results).toEqual([{ textEdits: EDITS }, { textEdits: EDITS, saveErrorMsg: TOML_SAVE_FAILED_ERROR }]);
    });

    it("keeps going past an update the language server refused, as nothing of it reached the editor", async () => {
        const update = jest.fn(async ({ moduleName }: UpdateConfigVariableRequestV2): Promise<Response> =>
            moduleName === "a" ? { textEdits: {}, errorMsg: "not valid" } : { textEdits: EDITS });
        expect(await updateConfigVariablesInTurn([request("a"), request("b")], update)).toHaveLength(2);
    });
});

// One configurable update: the language server's edits are applied and Config.toml saved. It always settles, as the
// view keeps Save Changes disabled until it does.
describe("updateConfigVariable", () => {
    // A Config.toml buffer, clean unless said otherwise, that the applied edits make dirty, as the editor does.
    const run = (requestUpdate: () => Promise<Response>, saves = true, dirty = false) => {
        const document = openDocument(CONFIG_TOML, dirty, saves);
        const applyEdits = jest.fn(async () => { document.isDirty = true; });
        const result = updateConfigVariable(request(), {
            ensureSourceFile: jest.fn(),
            requestUpdate,
            applyEdits,
        });
        return { result, document, applyEdits };
    };

    afterEach(() => {
        workspace.textDocuments = [];
    });

    it("settles with the error when the language server throws, applying nothing", async () => {
        const { result, applyEdits } = run(() => Promise.reject(new Error("LS is not ready")));
        expect(await result).toEqual({ textEdits: {}, errorMsg: "LS is not ready" });
        expect(applyEdits).not.toHaveBeenCalled();
    });

    it("applies and saves edits sent with an error, keeping the error", async () => {
        const { result, document, applyEdits } = run(() => Promise.resolve({ textEdits: EDITS, errorMsg: "Config.toml contains syntax errors." }));
        expect(await result).toEqual({ textEdits: EDITS, errorMsg: "Config.toml contains syntax errors." });
        expect(applyEdits).toHaveBeenCalledWith(EDITS);
        expect(document.save).toHaveBeenCalled();
    });

    it("reports edits that reached the editor but not the disk with saveErrorMsg, apart from errorMsg", async () => {
        const { result } = run(() => Promise.resolve({ textEdits: EDITS }), false);
        expect(await result).toEqual({ textEdits: EDITS, saveErrorMsg: TOML_SAVE_FAILED_ERROR });
    });

    it("INVARIANT: saves a Config.toml buffer with unsaved changes before asking the language server", async () => {
        const order: string[] = [];
        const document = openDocument(CONFIG_TOML, true);
        document.save.mockImplementation(async () => {
            order.push("save");
            document.isDirty = false;
            return true;
        });
        const applyEdits = jest.fn(async () => { document.isDirty = true; });
        const result = await updateConfigVariable(request(), {
            ensureSourceFile: jest.fn(),
            requestUpdate: async () => {
                order.push("request");
                return { textEdits: EDITS };
            },
            applyEdits,
        });
        expect(result).toEqual({ textEdits: EDITS });
        expect(order.slice(0, 2)).toEqual(["save", "request"]);
        expect(applyEdits).toHaveBeenCalledWith(EDITS);
    });

    it("INVARIANT: asks for and applies nothing while a Config.toml buffer with unsaved changes can't be saved", async () => {
        jest.useFakeTimers();
        try {
            const requestUpdate = jest.fn((): Promise<Response> => Promise.resolve({ textEdits: EDITS }));
            const { result, applyEdits } = run(requestUpdate, false, true);
            await jest.advanceTimersByTimeAsync(COMPETING_SAVE_WAIT_MS);
            expect((await result).errorMsg).toBe("Config.toml has unsaved changes that could not be saved.");
            expect(requestUpdate).not.toHaveBeenCalled();
            expect(applyEdits).not.toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    });

    it("applies nothing for an update the language server refused", async () => {
        // The language server leaves textEdits out of an update it refused.
        const refused = { errorMsg: "not valid" } as Response;
        const { result, applyEdits } = run(() => Promise.resolve(refused));
        expect(await result).toEqual({ errorMsg: "not valid" });
        expect(applyEdits).not.toHaveBeenCalled();
    });
});
