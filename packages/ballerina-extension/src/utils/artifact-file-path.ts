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

import * as fs from "fs";
import { URI, Utils } from "vscode-uri";

/** The directory of a package's default module that holds generated sources, as `ProjectConstants.GENERATED_MODULES_ROOT`. */
export const GENERATED_DIR = "generated";

/**
 * The path of the default-module file an artifact is in. The language server reports only the file name, so the path
 * is resolved as its `PathUtil.getPathFromLocation` does: the file in the `generated` directory when it exists there,
 * otherwise the file at the project root. Ballerina does not load a package that has the same file name in both, so the
 * order only keeps the two resolutions the same.
 *
 * The check is synchronous on purpose: an artifact entry is built and committed to the project structure without
 * yielding, so a later notification (such as the artifact's deletion) cannot be applied in between, and a full rebuild
 * has all its entries when its artifact traversal returns. It is one `stat` per artifact, of the generated path only.
 */
export function resolveArtifactFilePath(projectPath: string, fileName: string): string {
    const projectUri = URI.file(projectPath);
    const generatedFile = Utils.joinPath(projectUri, GENERATED_DIR, fileName).fsPath;
    return fs.existsSync(generatedFile) ? generatedFile : Utils.joinPath(projectUri, fileName).fsPath;
}
