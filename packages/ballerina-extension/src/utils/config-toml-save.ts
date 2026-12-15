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
    "Config.toml had unsaved changes of its own, so it was not saved. Save it from the editor before running.";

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
 * A file whose buffer already held unsaved changes before the edits were applied is left as it is: saving it
 * would also write the user's own changes, which they had not chosen to save.
 *
 * @param paths        the files the edits were applied to
 * @param dirtyBefore  the files whose buffer held unsaved changes before, from {@link tomlFilesWithUnsavedChanges}
 * @returns why a file was not saved, one message per reason; empty when every file was saved
 */
export async function saveTomlFiles(paths: string[], dirtyBefore: Set<string>): Promise<string[]> {
    const errors = new Set<string>();
    for (const { uri, document } of tomlDocuments(paths)) {
        if (!document?.isDirty) {
            continue;
        }
        if (dirtyBefore.has(uri)) {
            errors.add(TOML_UNSAVED_CHANGES_ERROR);
        } else if (!(await document.save())) {
            errors.add(TOML_SAVE_FAILED_ERROR);
        }
    }
    return [...errors];
}
