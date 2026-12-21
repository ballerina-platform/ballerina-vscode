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

const missingConfigNames = jest.fn();
const firstEnvironment = jest.fn();

jest.mock("@wso2/ballerina-core", () => ({ __esModule: true }));
jest.mock("@wso2/wso2-platform-core", () => ({ __esModule: true }));
jest.mock("@wso2/wso2-cloud-client", () => ({ __esModule: true }));
jest.mock("../utils/cloud-auth", () => ({ __esModule: true }));
jest.mock("../features/agent-manager/bindings", () => ({ __esModule: true }));
jest.mock("../features/agent-manager/auth", () => ({
    __esModule: true,
    onCloudAgentManager: (run: (session: { instanceUrl: string; org: string }) => unknown) => Promise.resolve(run({ instanceUrl: "https://am.example.com", org: "acme" })),
}));
jest.mock("../features/agent-manager/client", () => ({ __esModule: true, api: { firstEnvironment: (...args: unknown[]) => firstEnvironment(...args) } }));
jest.mock("../features/agent-manager/github", () => ({ __esModule: true }));
jest.mock("../features/agent-manager/flows", () => ({ __esModule: true, missingConfigNames: (...args: unknown[]) => missingConfigNames(...args) }));
jest.mock("../features/agent-manager/mcp-publish", () => ({ __esModule: true }));
jest.mock("../rpc-managers/bi-diagram/rpc-manager", () => ({ __esModule: true }));
jest.mock("../stateMachine", () => ({ __esModule: true, StateMachine: {} }));

import * as vscode from "vscode";
import { unsetConfigsOf } from "../features/devant/cloud-deploy";

const UNSET = { environment: "Development", names: ["greeting"] };
const built = (commit = "abcdef1") => ({ name: "b1", status: "Succeeded", commit });
const deployed = (status: string, commit = "abcdef1") => ({ environment: "Development", status, commit });

describe("WSO2 Cloud unset configurations", () => {
    let executeCommand: jest.SpyInstance;

    beforeEach(() => {
        executeCommand = jest.spyOn(vscode.commands, "executeCommand").mockResolvedValue(UNSET as never);
        missingConfigNames.mockReset();
        firstEnvironment.mockReset().mockResolvedValue("development");
    });

    afterEach(() => executeCommand.mockRestore());

    it.each([
        ["a build that was never deployed", undefined],
        ["a deployment still starting", deployed("IN_PROGRESS")],
        ["a deployment that failed", deployed("ERROR")],
        ["a deployment of an older commit", deployed("ACTIVE", "1234567")],
    ])("asks WSO2 Integrator for an integration's names before %s runs", async (_name, deployment) => {
        expect(await unsetConfigsOf("/project", "orders", "default", { build: built(), deployment } as never)).toEqual(UNSET);
        expect(executeCommand).toHaveBeenCalledWith("wso2.integrator.cloud.integration.unsetConfigurations", { integrationId: "orders", projectId: "default" });
    });

    it.each([
        ["the build that is running", { build: built(), deployment: deployed("ACTIVE") }],
        ["a build that didn't succeed", { build: { name: "b1", status: "Failed", commit: "abcdef1" }, deployment: deployed("IN_PROGRESS") }],
    ])("doesn't ask for an integration's names for %s", async (_name, state) => {
        expect(await unsetConfigsOf("/project", "orders", "default", state as never)).toBeUndefined();
        expect(executeCommand).not.toHaveBeenCalled();
    });

    it("reads an agent's names from Agent Manager even while its deployment is active", async () => {
        missingConfigNames.mockResolvedValue(["BAL_CONFIG_VAR_GREETING"]);
        expect(await unsetConfigsOf("/project", "support-agent", "default", { build: built(), deployment: deployed("ACTIVE") } as never, true))
            .toEqual({ environment: "Development", names: ["BAL_CONFIG_VAR_GREETING"] });
        expect(missingConfigNames).toHaveBeenCalledWith("/project", expect.objectContaining({ agent: "support-agent", environment: "development" }));
        expect(executeCommand).not.toHaveBeenCalled();
    });

    it("reports nothing for an agent with every value set, or with no successful build", async () => {
        missingConfigNames.mockResolvedValue([]);
        expect(await unsetConfigsOf("/project", "support-agent", "default", { build: built(), deployment: deployed("ACTIVE") } as never, true)).toBeUndefined();
        expect(await unsetConfigsOf("/project", "support-agent", "default", { build: { name: "b1", status: "Running" } } as never, true)).toBeUndefined();
    });
});
