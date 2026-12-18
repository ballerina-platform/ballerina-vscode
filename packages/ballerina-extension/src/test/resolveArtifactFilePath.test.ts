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

// wso2/product-integrator#604: an artifact's file is reported by name only, so its path is resolved as the language
// server's PathUtil resolves it.

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { resolveArtifactFilePath } from "../utils/artifact-file-path";

describe("resolveArtifactFilePath", () => {
    let projectPath: string;

    const write = (relativePath: string) => {
        const file = path.join(projectPath, relativePath);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, "");
    };

    beforeEach(() => {
        projectPath = fs.mkdtempSync(path.join(os.tmpdir(), "artifact-path-"));
    });

    afterEach(() => {
        fs.rmSync(projectPath, { recursive: true, force: true });
    });

    it("resolves a file at the project root", async () => {
        write("main.bal");
        await expect(resolveArtifactFilePath(projectPath, "main.bal")).resolves.toBe(path.join(projectPath, "main.bal"));
    });

    it("resolves a file in the generated directory", async () => {
        write("generated/gen_service.bal");
        await expect(resolveArtifactFilePath(projectPath, "gen_service.bal"))
            .resolves.toBe(path.join(projectPath, "generated", "gen_service.bal"));
    });

    // PathUtil checks the generated directory first. Ballerina does not load such a package, but the two must agree.
    it("prefers the generated directory, as the language server does, when both have the file", async () => {
        write("service.bal");
        write("generated/service.bal");
        await expect(resolveArtifactFilePath(projectPath, "service.bal"))
            .resolves.toBe(path.join(projectPath, "generated", "service.bal"));
    });

    it("falls back to the project root when the file is in neither", async () => {
        await expect(resolveArtifactFilePath(projectPath, "missing.bal")).resolves.toBe(path.join(projectPath, "missing.bal"));
    });

    it("does not treat a generated directory without the file as a match", async () => {
        write("generated/other.bal");
        write("main.bal");
        await expect(resolveArtifactFilePath(projectPath, "main.bal")).resolves.toBe(path.join(projectPath, "main.bal"));
    });
});
