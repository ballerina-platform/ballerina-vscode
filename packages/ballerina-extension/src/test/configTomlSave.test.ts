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
 * that already held the user's own unsaved changes is left alone: saving it would write those changes too.
 */

// The module jest maps `vscode` to, imported by path so the stubs tests reassign stay mutable.
import { workspace } from "./__mocks__/vscode";
import {
    saveTomlFiles,
    TOML_SAVE_FAILED_ERROR,
    TOML_UNSAVED_CHANGES_ERROR,
    tomlFilesWithUnsavedChanges,
} from "../utils/config-toml-save";

const CONFIG_TOML = "/ws/sample/Config.toml";

const openDocument = (path: string, isDirty: boolean, saves = true) => {
    const document = {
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
        const before = tomlFilesWithUnsavedChanges([CONFIG_TOML]);
        const document = openDocument(CONFIG_TOML, true);
        expect(await saveTomlFiles([CONFIG_TOML], before)).toEqual([]);
        expect(document.save).toHaveBeenCalled();
    });

    it("INVARIANT: leaves a buffer that held unsaved changes before the update, and says so", async () => {
        const document = openDocument(CONFIG_TOML, true);
        const before = tomlFilesWithUnsavedChanges([CONFIG_TOML]);
        expect(await saveTomlFiles([CONFIG_TOML], before)).toEqual([TOML_UNSAVED_CHANGES_ERROR]);
        expect(document.save).not.toHaveBeenCalled();
    });

    it("says when the buffer could not be saved", async () => {
        const before = tomlFilesWithUnsavedChanges([CONFIG_TOML]);
        openDocument(CONFIG_TOML, true, false);
        expect(await saveTomlFiles([CONFIG_TOML], before)).toEqual([TOML_SAVE_FAILED_ERROR]);
    });

    it("leaves files that are not .toml, and buffers with nothing to save", async () => {
        const document = openDocument("/ws/sample/config.bal", true);
        expect(await saveTomlFiles(["/ws/sample/config.bal"], new Set())).toEqual([]);
        expect(document.save).not.toHaveBeenCalled();

        const clean = openDocument(CONFIG_TOML, false);
        expect(await saveTomlFiles([CONFIG_TOML], new Set())).toEqual([]);
        expect(clean.save).not.toHaveBeenCalled();
    });
});
