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
// server's PathUtil resolves it. Each layout in the fixture is checked against that rule.

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { resolveArtifactFilePath } from "../utils/artifact-file-path";
import issue604 from "./fixtures/generated-artifact-path/issue-604.json";

describe("resolveArtifactFilePath", () => {
    let projectPath: string;

    beforeEach(() => {
        projectPath = fs.mkdtempSync(path.join(os.tmpdir(), "artifact-path-"));
    });

    afterEach(() => {
        fs.rmSync(projectPath, { recursive: true, force: true });
    });

    // INVARIANT: the extension resolves an artifact's file to the path the language server's PathUtil resolves it to.
    it.each(issue604.cases.map((c) => [c.name, c] as const))("INVARIANT: %s resolves as PathUtil does", (_name, c) => {
        c.files.forEach((file) => {
            const filePath = path.join(projectPath, ...file.split("/"));
            fs.mkdirSync(path.dirname(filePath), { recursive: true });
            fs.writeFileSync(filePath, "");
        });
        expect(resolveArtifactFilePath(projectPath, c.fileName)).toBe(path.join(projectPath, ...c.expected.split("/")));
    });
});
