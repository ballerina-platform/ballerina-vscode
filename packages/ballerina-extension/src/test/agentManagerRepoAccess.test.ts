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
    readManifest: () => ({}),
    removeLink: jest.fn(),
    updateManifest: jest.fn(),
    writeLink: jest.fn(),
}));
jest.mock("../BalExtensionContext", () => ({ __esModule: true, extension: {} }));
jest.mock("../stateMachine", () => ({ __esModule: true, StateMachine: {} }));
jest.mock("../features/tracing/tracer-machine", () => ({ __esModule: true, TracerMachine: {} }));
jest.mock("../features/tracing/utils", () => ({ __esModule: true, getActiveTracingProvider: jest.fn(), updateOrAddSection: jest.fn() }));
jest.mock("../utils/config", () => ({ __esModule: true, getProjectTomlValues: jest.fn() }));
import * as vscode from "vscode";
import { checkPushed, isSignInFailure, pushToRemote, repoDetails } from "../features/agent-manager/github";

const GITHUB_URL = "https://github.com/acme/agent.git";
const run = (cwd: string, ...args: string[]) => cp.execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
let root: string;
let project: string;
let remote: string;

// Keeps git off the network: the GitHub remote then fails at once, as it does on a machine with no credential.
beforeAll(() => {
    process.env.GIT_ALLOW_PROTOCOL = "file";
});

afterAll(() => {
    delete process.env.GIT_ALLOW_PROTOCOL;
});

beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "repo-access-"));
    remote = path.join(root, "remote.git");
    project = path.join(root, "agent");
    run(root, "init", "-q", "--bare", "-b", "main", remote);
    fs.mkdirSync(project);
    run(project, "init", "-q", "-b", "main");
    run(project, "config", "user.email", "test@example.com");
    run(project, "config", "user.name", "Test");
    run(project, "remote", "add", "origin", GITHUB_URL);
    fs.writeFileSync(path.join(project, "Ballerina.toml"), "[package]\n");
    run(project, "add", "-A");
    run(project, "commit", "-q", "-m", "Initial");
    run(project, "push", "-q", remote, "main", "main:feature");
    global.fetch = jest.fn(async () => ({ ok: false, status: 404 })) as unknown as typeof fetch;
});

afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
});

// Stands in for VS Code's Git extension, which signs in to GitHub with the VS Code account.
function withGitExtension(push: jest.Mock, rootPath = project) {
    stubGitApi(() => ({ getRepository: () => ({ rootUri: { fsPath: rootPath }, push }) }));
}

function stubGitApi(getAPI: () => unknown) {
    const getExtension = vscode.extensions.getExtension;
    jest.spyOn(vscode.extensions, "getExtension").mockImplementation((id: string) => (id === "vscode.git"
        ? { activate: async () => ({ getAPI }) } as never
        : getExtension(id)));
}

describe("Agent Manager repository access", () => {
    it("still reports a private repository when its branches can't be read", async () => {
        const details = await repoDetails(project, "origin");
        expect(details).toMatchObject({ branches: [], isPrivate: true, error: "Couldn't read the branches of acme/agent." });
    });

    it("blocks a deploy when the branch can't be fetched for a reason other than signing in", async () => {
        expect(await checkPushed(project, "origin", "main", "/", [])).toEqual({ ok: false, message: "Couldn't fetch main from acme/agent." });
    });

    it.each([
        "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
        "fatal: Cannot prompt because user interactivity has been disabled.",
        "remote: Repository not found.\nfatal: repository 'https://github.com/acme/agent.git/' not found",
        "fatal: Authentication failed for 'https://github.com/acme/agent.git/'",
    ])("counts %s as a sign-in failure", (stderr) => expect(isSignInFailure(stderr)).toBe(true));

    it.each([
        "fatal: couldn't find remote ref refs/heads/main",
        "fatal: unable to access 'https://github.com/acme/agent.git/': Could not resolve host: github.com",
    ])("doesn't count %s as a sign-in failure", (stderr) => expect(isSignInFailure(stderr)).toBe(false));

    it("pushes through VS Code's Git extension, so the VS Code GitHub sign-in is used", async () => {
        const push = jest.fn(async () => run(project, "update-ref", "refs/remotes/origin/main", "HEAD"));
        withGitExtension(push);
        expect(await pushToRemote(project, "origin", "main", true, 1000)).toMatchObject({ status: 0 });
        expect(push).toHaveBeenCalledWith("origin", "HEAD:main", true);
    });

    it("reports a push the Git extension returned without pushing, as after a declined fork", async () => {
        withGitExtension(jest.fn(async () => undefined));
        expect(await pushToRemote(project, "origin", "main", false, 1000)).toMatchObject({ status: 1, stderr: "origin/main doesn't have the commit." });
    });

    it("reports the Git extension's push error", async () => {
        withGitExtension(jest.fn(async () => Promise.reject({ stderr: "Authentication failed" })));
        expect(await pushToRemote(project, "origin", "main", false, 1000)).toMatchObject({ status: 1, stderr: "Authentication failed" });
    });

    it("gives up on a push that doesn't finish in time, saying it may still go through", async () => {
        withGitExtension(jest.fn(() => new Promise(() => undefined)));
        expect(await pushToRemote(project, "origin", "main", false, 50)).toMatchObject({ status: 1, stderr: "it didn't finish in time and may still go through" });
    });

    it("counts a push to a branch the fetch refspecs don't track as landed, as in a --single-branch clone", async () => {
        run(project, "config", "remote.origin.fetch", "+refs/heads/main:refs/remotes/origin/main");
        withGitExtension(jest.fn(async () => undefined));
        expect(await pushToRemote(project, "origin", "feature", true, 1000)).toMatchObject({ status: 0 });
    });

    it("pushes with git when the Git extension's open repository encloses the project's own", async () => {
        const push = jest.fn(async () => undefined);
        withGitExtension(push, root);
        expect((await pushToRemote(project, "origin", "main", false, 1000)).stderr).toContain("transport 'https' not allowed");
        expect(push).not.toHaveBeenCalled();
    });

    it("pushes with git when the Git extension is turned off", async () => {
        stubGitApi(() => {
            throw new Error("Git model not found");
        });
        expect((await pushToRemote(project, "origin", "main", false, 1000)).stderr).toContain("transport 'https' not allowed");
    });
});
