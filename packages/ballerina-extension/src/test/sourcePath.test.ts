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
 * @jest-environment node
 *
 * "Show Source" opens the current view's document. Views opened from a Language Server `lineRange` (the Service
 * Class Designer) hold a package-relative file name, which must resolve against the project, not the filesystem root.
 */

import * as path from "path";
import { resolveSourcePath } from "../views/visualizer/sourcePath";

describe("resolveSourcePath", () => {
    const projectPath = path.join(path.sep, "work", "graphql_demo");

    it.each([
        "types.bal",
        path.join("modules", "orders", "types.bal"),
    ])("resolves the relative %s inside the project", (fileName) => {
        const resolved = resolveSourcePath(fileName, projectPath);
        expect(resolved).toBe(path.join(projectPath, fileName));
        expect(path.isAbsolute(resolved!)).toBe(true);
    });

    it("keeps an absolute document as it is", () => {
        const absolute = path.join(projectPath, "main.bal");
        expect(resolveSourcePath(absolute, projectPath)).toBe(absolute);
        expect(resolveSourcePath(absolute, undefined)).toBe(absolute);
    });

    it("has nothing to open without a document, or for a relative one without a project", () => {
        expect(resolveSourcePath(undefined, projectPath)).toBeUndefined();
        expect(resolveSourcePath("", projectPath)).toBeUndefined();
        expect(resolveSourcePath("types.bal", undefined)).toBeUndefined();
    });
});
