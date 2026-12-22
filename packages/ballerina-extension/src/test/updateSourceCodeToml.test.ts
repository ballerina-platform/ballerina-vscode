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

// A .toml edit goes through applyBallerinaTomlEdit, apart from the source edits. A Config.toml edit VS Code declines
// has to fail the update, as a declined source edit does: callers such as the Configurable Variables view count an
// update that resolved as written, and drop the value the user staged.

import * as fs from "fs";
import * as os from "os";
import * as path from "path";

// Throws, as the real manager does, when cancelled with no batch in progress.
const mockUndoRedo = {
    inBatch: false,
    startBatchOperation() { this.inBatch = true; },
    cancelBatchOperation() {
        if (!this.inBatch) {
            throw new Error("No batch operation in progress.");
        }
        this.inBatch = false;
    },
};
jest.mock("@wso2/ballerina-core", () => ({}));
jest.mock("../stateMachine", () => ({
    StateMachine: { setEditMode: jest.fn(), setReadyMode: jest.fn(), context: () => ({}) },
    openView: jest.fn(),
    get undoRedoManager() { return mockUndoRedo; },
}));
jest.mock("../utils/project-artifacts-handler", () => ({ ArtifactsUpdated: { method: "artifactsUpdated" }, ArtifactNotificationHandler: { getInstance: jest.fn() } }));
jest.mock("../utils/project-artifacts", () => ({ refreshArtifactPositions: jest.fn() }));
jest.mock("../utils/module-pull-state", () => ({ startPullAwareTimeout: jest.fn() }));
jest.mock("../RPCLayer", () => ({ notifyCurrentWebview: jest.fn() }));
jest.mock("../rpc-managers/bi-diagram/utils", () => ({ applyBallerinaTomlEdit: jest.fn() }));

import { applyBallerinaTomlEdit } from "../rpc-managers/bi-diagram/utils";
import { updateSourceCode } from "../utils/source-utils";

const applyTomlEdit = applyBallerinaTomlEdit as jest.MockedFunction<typeof applyBallerinaTomlEdit>;

let dir: string;
let configToml: string;
const insertAtTop = { range: { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } }, newText: "port = 8080\n" };
const update = () => updateSourceCode({
    textEdits: { [configToml]: [insertAtTop] },
    artifactData: { artifactType: "CONFIGURABLE" },
    description: "Config Variable Update",
} as Parameters<typeof updateSourceCode>[0]);

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "toml-edit-"));
    configToml = path.join(dir, "Config.toml");
    fs.writeFileSync(configToml, "");
    applyTomlEdit.mockReset();
});
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe("updateSourceCode with a .toml edit", () => {
    it("fails when VS Code declines the edit", async () => {
        applyTomlEdit.mockResolvedValue(false);
        await expect(update()).rejects.toThrow("Could not apply the edits to Config.toml.");
    });

    it("fails with its own error for an artifact whose undo batch it cancels", async () => {
        applyTomlEdit.mockResolvedValue(false);
        await expect(updateSourceCode({
            textEdits: { [configToml]: [insertAtTop] },
            artifactData: { artifactType: "SERVICE" },
        } as Parameters<typeof updateSourceCode>[0])).rejects.toThrow("Could not apply the edits to Config.toml.");
        expect(mockUndoRedo.inBatch).toBe(false);
    });

    it("resolves when VS Code applies the edit", async () => {
        applyTomlEdit.mockResolvedValue(true);
        await expect(update()).resolves.toEqual([]);
        expect(applyTomlEdit).toHaveBeenCalledTimes(1);
    });
});
