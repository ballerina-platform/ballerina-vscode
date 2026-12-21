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

import * as fs from 'fs';
import { TextDocument, workspace } from 'vscode';
// The core barrel can't be loaded under jest; checkpointUtils imports the same way.
import { isPathInside, isSamePath } from '@wso2/ballerina-core/lib/utils/path-utils';

export const unsavedChangesError = (filePath: string) =>
    `'${filePath}' has unsaved changes in the editor that could not be saved. Ask the user to save or discard them, then retry.`;

/** A tab left open on a deleted file (e.g. by Revert) is not a project file: saving would bring it back. */
function isUnsavedFile(document: TextDocument): boolean {
    return document.uri.scheme === 'file' && document.isDirty && fs.existsSync(document.uri.fsPath);
}

/** How long a save another caller started on the same document is given to finish. */
export const COMPETING_SAVE_WAIT_MS = 2000;
const COMPETING_SAVE_POLL_MS = 50;

async function trySave(document: Pick<TextDocument, 'isDirty' | 'save'>): Promise<boolean> {
    try {
        return (await document.save()) || !document.isDirty;
    } catch {
        return !document.isDirty;
    }
}

/**
 * Saves one document. `save()` is also false while another save of it is in flight, or once that save is done:
 * the visualizer saves every changed document not shown in an editor, so it races the extension's own saves. That
 * save is given time to finish, and the document is saved again if it still has not been; only a document still
 * unsaved then has failed.
 */
export async function saveDocument(document: Pick<TextDocument, 'isDirty' | 'save'>): Promise<boolean> {
    if (await trySave(document)) {
        return true;
    }
    for (let waited = 0; document.isDirty && waited < COMPETING_SAVE_WAIT_MS; waited += COMPETING_SAVE_POLL_MS) {
        await new Promise(resolve => setTimeout(resolve, COMPETING_SAVE_POLL_MS));
    }
    return !document.isDirty || trySave(document);
}

/** Returns the paths that are still unsaved. */
export async function saveUnsavedDocuments(root: string): Promise<string[]> {
    const unsaved = workspace.textDocuments.filter(
        (document) => isUnsavedFile(document) && isPathInside(root, document.uri.fsPath)
    );
    const failed: string[] = [];
    for (const document of unsaved) {
        if (!(await saveDocument(document))) {
            failed.push(document.uri.fsPath);
        }
    }
    return failed;
}

function findUnsaved(absolutePath: string): TextDocument | undefined {
    return workspace.textDocuments.find(
        (doc) => isUnsavedFile(doc) && isSamePath(doc.uri.fsPath, absolutePath)
    );
}

export function hasUnsavedChanges(absolutePath: string): boolean {
    return findUnsaved(absolutePath) !== undefined;
}

/** Returns false only when the file is open with unsaved changes that could not be saved. */
export async function saveIfUnsaved(absolutePath: string): Promise<boolean> {
    const document = findUnsaved(absolutePath);
    return document ? saveDocument(document) : true;
}
