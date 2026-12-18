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

import * as path from "path";
import { URI, Utils } from "vscode-uri";
import type { BaseArtifact } from "@wso2/ballerina-core";

/**
 * The absolute path of the file that declares an artifact.
 *
 * The Language Server reports `location.fileName` as the bare file name the compiler gives the document. For a
 * document outside the project root, such as `generated/foo.bal`, it also sends `filePath`, the document's path
 * relative to the project root, which is the one that resolves to the real file.
 */
export function resolveArtifactFilePath(artifact: Pick<BaseArtifact, "location" | "filePath">, projectPath: string): string {
    const filePath = artifact.filePath || artifact.location.fileName;
    if (path.isAbsolute(filePath)) {
        return filePath;
    }
    return Utils.joinPath(URI.file(projectPath), filePath).fsPath;
}
