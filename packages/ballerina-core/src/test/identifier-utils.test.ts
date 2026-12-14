/*
 *  Copyright (c) 2026, WSO2 LLC. (http://www.wso2.com)
 *
 *  WSO2 LLC. licenses this file to you under the Apache License,
 *  Version 2.0 (the "License"); you may not use this file except
 *  in compliance with the License.
 *  You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 *  Unless required by applicable law or agreed to in writing,
 *  software distributed under the License is distributed on an
 *  "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 *  KIND, either express or implied.  See the License for the
 *  specific language governing permissions and limitations
 *  under the License.
 */

import { DevantScopes } from "@wso2/wso2-platform-core";
import { DIRECTORY_MAP, ProjectStructure } from "../interfaces/bi";
import { SCOPE } from "../interfaces/shared-types";
import { findDevantScope, findServiceDevantScope } from "../rpc-types/platform-ext/utils";
import { findScope, findServiceScope, hasWorkflowArtifacts } from "../utils/identifier-utils";

describe("metadata-driven integration scope", () => {
    it.each([
        ["event", SCOPE.EVENT_INTEGRATION],
        ["file", SCOPE.FILE_INTEGRATION],
        ["http", SCOPE.INTEGRATION_AS_API],
        ["graphql", SCOPE.INTEGRATION_AS_API],
        ["ai", SCOPE.AI_AGENT],
        ["mcp", SCOPE.MCP],
    ])("maps a new %s connector without a module allowlist", (triggerKind, expected) => {
        expect(findScope(triggerKind, "new.connector.not.in.any.allowlist")).toBe(expected);
    });

    it("keeps module fallback behavior for legacy responses", () => {
        expect(findScope(undefined, "kafka")).toBe(SCOPE.EVENT_INTEGRATION);
        expect(findScope(undefined, "ftp")).toBe(SCOPE.FILE_INTEGRATION);
        expect(findScope(undefined, "tcp")).toBe(SCOPE.INTEGRATION_AS_API);
    });

    it.each([
        ["event", DevantScopes.EVENT_INTEGRATION],
        ["file", DevantScopes.FILE_INTEGRATION],
        ["http", DevantScopes.INTEGRATION_AS_API],
    ])("routes a new %s connector for deployment using only triggerKind", (triggerKind, expected) => {
        expect(findDevantScope(triggerKind, "new.connector.not.in.any.allowlist")).toBe(expected);
    });
});

// Every service deploys as some type, and the desktop and Devant deploys agree on it. A service the
// extension cannot otherwise place, such as one on ballerinax/trigger.quickbooks (no trigger metadata,
// absent from the module lists; wso2/product-integrator issue 1705), gets Event Integration, the kind
// the Add Artifact page gives a trigger without metadata.
describe("service deployment type", () => {
    const API = SCOPE.INTEGRATION_AS_API;
    const EVENT = SCOPE.EVENT_INTEGRATION;
    const FILE = SCOPE.FILE_INTEGRATION;
    // Responses the deploy sees (a declared triggerKind or legacy kind, or only a module name), each with
    // the type it must deploy as.
    const services: Array<[string | undefined, string, SCOPE]> = [
        ["event", "new.connector", EVENT], ["file", "new.connector", FILE], ["http", "new.connector", API],
        ["graphql", "new.connector", API], ["ai", "new.connector", SCOPE.AI_AGENT], ["mcp", "new.connector", SCOPE.MCP],
        [undefined, "http", API], [undefined, "graphql", API], [undefined, "tcp", API],
        [undefined, "websocket", API], [undefined, "grpc", API], [undefined, "websub", API], [undefined, "udp", API],
        [undefined, "ai", SCOPE.AI_AGENT], [undefined, "mcp", SCOPE.MCP],
        [undefined, "kafka", EVENT], [undefined, "trigger.github", EVENT], [undefined, "salesforce", EVENT],
        [undefined, "solace", EVENT], [undefined, "aws.sqs", EVENT], [undefined, "email", EVENT],
        [undefined, "ftp", FILE], [undefined, "file", FILE], [undefined, "smb", FILE],
        [undefined, "azure.storage.files", FILE],
        [undefined, "trigger.quickbooks", EVENT], [undefined, "acme.listener", EVENT],
        ["listener", "trigger.quickbooks", EVENT],
    ];

    it.each(services)("deploys a %s service on %s as %s", (triggerKind, moduleName, expected) => {
        expect(findServiceScope(triggerKind, moduleName)).toBe(expected);
    });

    // DevantScopes and SCOPE share their string values, so the two deploys agree when the values match.
    it.each(services)("gives a %s service on %s the same type on desktop and Devant", (triggerKind, moduleName) => {
        expect(String(findServiceDevantScope(triggerKind, moduleName)))
            .toBe(String(findServiceScope(triggerKind, moduleName)));
        expect(findDevantScope(triggerKind, moduleName)).toBe(findScope(triggerKind, moduleName));
    });
});

describe("hasWorkflowArtifacts", () => {
    const project = (directoryMap: Record<string, unknown[]>): ProjectStructure =>
        ({ projectName: "approvalagent", directoryMap } as ProjectStructure);
    const workflow = { id: "w1", name: "expenseApproval", path: "", type: DIRECTORY_MAP.WORKFLOW };
    const aiAgent = { id: "a1", name: "chatAgent", path: "", type: DIRECTORY_MAP.AGENT };
    // Listed under AGENT so the explorer shows it in the Agents section; `kind` keeps what it is.
    const durableAgent = {
        id: "a2", name: "expenseApproval", path: "", type: DIRECTORY_MAP.AGENT, kind: DIRECTORY_MAP.DURABLE_AGENT,
    };

    it.each<[string, boolean, ProjectStructure | undefined]>([
        ["a plain workflow", true, project({ [DIRECTORY_MAP.WORKFLOW]: [workflow] })],
        ["a durable agent alone", true, project({ [DIRECTORY_MAP.AGENT]: [durableAgent] })],
        ["a durable agent beside an AI agent", true, project({ [DIRECTORY_MAP.AGENT]: [aiAgent, durableAgent] })],
        ["a plain AI agent", false, project({ [DIRECTORY_MAP.AGENT]: [aiAgent] })],
        ["a service only", false, project({ [DIRECTORY_MAP.SERVICE]: [{ id: "s1" }] })],
        ["no artifacts", false, project({})],
        ["no project", false, undefined],
    ])("%s counts as a workflow: %s", (_label, expected, structure) => {
        expect(hasWorkflowArtifacts(structure)).toBe(expected);
    });
});
