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
 * An artifact's tree entry must point at the file that declares it, so a Visualize click on that file can match the
 * artifact. The Language Server reports only the bare file name, plus `filePath` for a file outside the project root,
 * such as one in the `generated` directory (wso2/product-integrator#604).
 */

import * as path from "path";
import { resolveArtifactFilePath } from "../utils/artifact-file-path";

const projectPath = path.join(path.sep, "work", "wso2test");

function artifact(fileName: string, filePath?: string) {
    const position = { line: 0, offset: 0 };
    return { location: { fileName, startLine: position, endLine: position }, filePath };
}

describe("resolveArtifactFilePath", () => {
    it("resolves a file at the project root by its file name", () => {
        expect(resolveArtifactFilePath(artifact("main.bal"), projectPath)).toBe(path.join(projectPath, "main.bal"));
    });

    it("resolves a file in the generated directory by its relative path", () => {
        expect(resolveArtifactFilePath(artifact("foo.bal", "generated/foo.bal"), projectPath))
            .toBe(path.join(projectPath, "generated", "foo.bal"));
    });

    it("resolves a nested relative path with the platform separator", () => {
        const resolved = resolveArtifactFilePath(artifact("types.bal", "modules/orders/types.bal"), projectPath);
        expect(resolved).toBe(path.join(projectPath, "modules", "orders", "types.bal"));
        expect(path.isAbsolute(resolved)).toBe(true);
    });

    it("keeps an absolute path as it is", () => {
        const absolute = path.join(projectPath, "generated", "foo.bal");
        expect(resolveArtifactFilePath(artifact("foo.bal", absolute), projectPath)).toBe(absolute);
    });
});
