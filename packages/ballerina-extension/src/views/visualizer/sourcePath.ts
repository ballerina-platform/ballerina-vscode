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

import * as path from 'path';

/**
 * The file "Show Source" opens for the current view. Most views hold an absolute `documentUri`, but some, like the
 * Service Class Designer, hold the Language Server's `lineRange.fileName`, which is relative to the package. Those
 * resolve against the project path, as `joinProjectPath` does for the view itself.
 *
 * @returns the absolute path, or `undefined` when there is no document or a relative one cannot be resolved
 */
export function resolveSourcePath(documentUri: string | undefined, projectPath: string | undefined): string | undefined {
    if (!documentUri) {
        return undefined;
    }
    if (path.isAbsolute(documentUri)) {
        return documentUri;
    }
    return projectPath ? path.join(projectPath, documentUri) : undefined;
}
