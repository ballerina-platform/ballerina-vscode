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

import { Uri, workspace } from "vscode";

export const TOML_SAVE_FAILED_ERROR = "Config.toml could not be saved. Save it from the editor before running.";
export const TOML_UNSAVED_CHANGES_ERROR =
    "Config.toml has unsaved changes in the editor, so nothing was written to it. Save or revert it there, then save again.";

const tomlDocuments = (paths: string[]) => paths
    .filter(path => path.endsWith(".toml"))
    .map(path => {
        const uri = (path.startsWith("file:") ? Uri.parse(path) : Uri.file(path)).toString();
        return { uri, document: workspace.textDocuments.find(doc => doc.uri.toString() === uri) };
    });

/** The .toml files among `paths` whose open buffer holds unsaved changes, as URI strings. */
export function tomlFilesWithUnsavedChanges(paths: string[]): Set<string> {
    return new Set(tomlDocuments(paths).filter(({ document }) => document?.isDirty).map(({ uri }) => uri));
}

/**
 * Writes edited .toml files to disk. Their edits are applied to the open buffer only, but the language server
 * reads Config.toml from disk: the next update's line ranges, and a run, have to see this one.
 *
 * @param paths  the files the edits were applied to
 * @returns why a file was not saved, one message per reason; empty when every file was saved
 */
export async function saveTomlFiles(paths: string[]): Promise<string[]> {
    const errors = new Set<string>();
    for (const { document } of tomlDocuments(paths)) {
        if (document?.isDirty && !(await saveDocument(document))) {
            errors.add(TOML_SAVE_FAILED_ERROR);
        }
    }
    return [...errors];
}

/** How long a save another caller started on the same buffer is given to finish. */
export const COMPETING_SAVE_WAIT_MS = 2000;
const COMPETING_SAVE_POLL_MS = 50;

/**
 * Saves one buffer. save() is also false while another save of it is in flight, or once that save is done: the
 * visualizer saves every changed document not shown in an editor, so it races this one on every update. That
 * save is given time to finish, and the buffer is saved again if it still has not been; only a buffer still
 * unsaved then has failed.
 */
async function saveDocument(document: { isDirty: boolean; save(): Thenable<boolean> }): Promise<boolean> {
    if (await document.save()) {
        return true;
    }
    for (let waited = 0; document.isDirty && waited < COMPETING_SAVE_WAIT_MS; waited += COMPETING_SAVE_POLL_MS) {
        await new Promise(resolve => setTimeout(resolve, COMPETING_SAVE_POLL_MS));
    }
    return !document.isDirty || (await document.save()) || !document.isDirty;
}

/**
 * Sends configurable value updates one after another, each once the last one has finished, since the language
 * server places an update against Config.toml as it is on disk. It stops after an update whose edits reached the
 * editor but not the disk (`saveErrorMsg`): the next one would be placed against a stale file.
 *
 * @param updates  the updates, in the order to send them
 * @param update   sends one update and resolves with its response; it never rejects
 * @returns one response per update sent, in order; an update past the last response was not sent
 */
export async function updateConfigVariablesInTurn<Update, Response extends { saveErrorMsg?: string }>(
    updates: Update[],
    update: (params: Update) => Promise<Response>
): Promise<Response[]> {
    const results: Response[] = [];
    for (const params of updates) {
        const result = await update(params);
        results.push(result);
        if (result?.saveErrorMsg) {
            break;
        }
    }
    return results;
}

/** The parts of a configurable update's response that {@link updateConfigVariable} reads or sets. */
export interface ConfigVariableUpdateResponse {
    textEdits?: Record<string, unknown[]>;
    errorMsg?: unknown;
    saveErrorMsg?: string;
}

/** What {@link updateConfigVariable} needs from the extension, passed in so it can run without one. */
export interface ConfigVariableUpdateDeps<Request, Response extends ConfigVariableUpdateResponse> {
    /** Creates the .bal file the variable lives in when it does not exist yet. */
    ensureSourceFile: (request: Request) => void;
    /** Asks the language server for the update's edits. */
    requestUpdate: (request: Request) => Promise<Response>;
    /** Applies the edits to the editor buffers (source files and .toml files alike). */
    applyEdits: (textEdits: NonNullable<Response["textEdits"]>) => Promise<unknown>;
}

/**
 * Updates one configurable variable: the language server's edits are applied and the edited .toml files saved
 * (see {@link saveTomlFiles}). It always settles, with `errorMsg` on failure: the Configurable Variables view waits
 * on it before it re-enables Save Changes, so a call that never returned would leave the whole view disabled.
 *
 * The language server may report an error (e.g. a Config.toml syntax error) and still send edits; a refused update
 * sends none. Edits that reached the editor but not the disk come back with `saveErrorMsg`, apart from the language
 * server's own `errorMsg`.
 *
 * While a .toml file the edits are for holds unsaved changes in the editor, nothing is applied and the update is
 * refused with {@link TOML_UNSAVED_CHANGES_ERROR}. The language server placed the edits against the file on disk,
 * so in that buffer they could land in the wrong place, and saving it would also write changes the user had not
 * chosen to save. The changes may be the user's own, or an earlier update's that could not be saved.
 */
export async function updateConfigVariable<Request, Response extends ConfigVariableUpdateResponse>(request: Request, deps: ConfigVariableUpdateDeps<Request, Response>): Promise<Response> {
    try {
        deps.ensureSourceFile(request);
        const response = await deps.requestUpdate(request);
        if (response?.textEdits) {
            const editedPaths = Object.keys(response.textEdits);
            if (tomlFilesWithUnsavedChanges(editedPaths).size > 0) {
                return { textEdits: {}, errorMsg: TOML_UNSAVED_CHANGES_ERROR } as Response;
            }
            await deps.applyEdits(response.textEdits);
            const saveErrors = await saveTomlFiles(editedPaths);
            if (saveErrors.length > 0) {
                return { ...response, saveErrorMsg: saveErrors.join("\n") };
            }
        }
        return response;
    } catch (error) {
        console.error(">>> Error updating config variable", error);
        return { textEdits: {}, errorMsg: error instanceof Error ? error.message : String(error) } as Response;
    }
}
