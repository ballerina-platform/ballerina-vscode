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

/**
 * Returns the path an archive entry extracts to under `root`, or undefined if the entry
 * would land outside `root`, for example through `../` or an absolute path.
 */
export function resolveArchiveEntryPath(root: string, entryPath: string): string | undefined {
    const base = path.resolve(root);
    const target = path.resolve(base, entryPath);
    const prefix = base.endsWith(path.sep) ? base : base + path.sep;
    return target === base || target.startsWith(prefix) ? target : undefined;
}
