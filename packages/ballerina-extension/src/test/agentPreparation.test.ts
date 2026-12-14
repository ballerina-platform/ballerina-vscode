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

// Preparing an agent for Agent Manager adds openapi.yaml, which Agent Manager reads from the repository. Choreo Cloud
// fills its agents' schema in from the Ballerina build, so its preparation leaves the file out.

import * as cp from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

jest.mock("@wso2/ballerina-core", () => ({ __esModule: true, isSamePath: (a: string, b: string) => a === b, DIRECTORY_MAP: {} }));
jest.mock("../features/agent-manager/auth", () => ({
    __esModule: true,
    AgentManagerApiError: class extends Error {},
    getSession: jest.fn(),
    isCloudSession: jest.fn(),
    orgDisplayName: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
    signOutOfAgentManager: jest.fn(),
}));
jest.mock("../features/agent-manager/copilot", () => ({ __esModule: true, forgetCopilotMcpTokens: jest.fn() }));
jest.mock("../features/agent-manager/configurables", () => ({ __esModule: true, buildConfigFields: jest.fn(), configEnvKey: jest.fn() }));
jest.mock("../features/agent-manager/bindings", () => ({ __esModule: true, injectedEnvNames: jest.fn(), reconcileAgentConfigs: jest.fn() }));
jest.mock("../features/agent-manager/client", () => ({
    __esModule: true,
    api: {},
    MANIFEST_FILE: ".wso2/agent-manager.yaml",
    consoleUrl: jest.fn(),
    DEFAULT_ENVIRONMENT: "default",
    MAX_RESOURCE_NAME: 60,
    readLink: jest.fn(),
    readManifest: () => ({ autoInstrumentation: false }),
    removeLink: jest.fn(),
    updateManifest: jest.fn(),
    writeLink: jest.fn(),
}));
jest.mock("../BalExtensionContext", () => ({ __esModule: true, extension: {} }));
jest.mock("../stateMachine", () => ({ __esModule: true, StateMachine: {} }));
jest.mock("../features/tracing/tracer-machine", () => ({ __esModule: true, TracerMachine: {} }));
jest.mock("../features/tracing/utils", () => ({ __esModule: true, getActiveTracingProvider: jest.fn(), updateOrAddSection: jest.fn() }));
jest.mock("../utils/config", () => ({ __esModule: true, getProjectTomlValues: jest.fn() }));

import { prepareProject, readPreparation } from "../features/agent-manager/flows";

const run = (cwd: string, ...args: string[]) => cp.execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
let root: string;
let project: string;

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "agent-preparation-"));
    project = path.join(root, "agent");
    fs.mkdirSync(project);
    run(project, "init", "-q", "-b", "main");
    fs.writeFileSync(path.join(project, "main.bal"), "public function main() {}\n");
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

const spec = () => path.join(project, "openapi.yaml");

describe("agent preparation", () => {
    it("asks for openapi.yaml for an agent Agent Manager creates", async () => {
        expect((await readPreparation(project)).openApiSpec).toBe(true);
    });

    it("asks for no openapi.yaml for Choreo Cloud", async () => {
        expect((await readPreparation(project, undefined, false)).openApiSpec).toBe(false);
    });

    it("doesn't count a spec already in the project as a file Choreo Cloud builds from", async () => {
        fs.writeFileSync(spec(), "openapi: 3.0.1\n");

        expect((await readPreparation(project)).buildFiles).toContain("openapi.yaml");
        expect((await readPreparation(project, undefined, false)).buildFiles).not.toContain("openapi.yaml");
    });

    it("prepares a project for Choreo Cloud without writing openapi.yaml", async () => {
        const message = await prepareProject(project, false, false);

        expect(fs.existsSync(spec())).toBe(false);
        expect(fs.readFileSync(path.join(project, ".gitignore"), "utf-8")).toContain("target/");
        expect(message).not.toContain("openapi.yaml");
    });
});
