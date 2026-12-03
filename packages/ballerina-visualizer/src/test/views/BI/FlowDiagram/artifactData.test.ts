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

// The barrel re-exports an ESM-only WS package jest can't load, so take the real enums from their own modules.
jest.mock("@wso2/ballerina-core", () => ({
    DIRECTORY_MAP: jest.requireActual("@wso2/ballerina-core/lib/interfaces/bi").DIRECTORY_MAP,
    MACHINE_VIEW: jest.requireActual("@wso2/ballerina-core/lib/state-machine-types").MACHINE_VIEW,
    EditorDisplayMode: jest.requireActual("@wso2/ballerina-core/lib/interfaces/common").EditorDisplayMode,
}));

import { DIRECTORY_MAP, EditorDisplayMode, MACHINE_VIEW } from "@wso2/ballerina-core";
import type { FlowNode, NodeKind, ParentMetadata } from "@wso2/ballerina-core";
import { getSaveArtifactData, isDurableAgentNode } from "../../../../views/BI/FlowDiagram/artifactData";

// The EVENT_START metadata the Language Server sends for each kind of method a flow diagram can show.
const classMethods: Record<string, ParentMetadata> = {
    "GraphQL object type resolver": { kind: "Resource", label: "name", accessor: "get", isServiceFunction: true, isClassFunction: true },
    "class remote method": { kind: "Remote Function", label: "onBytes", isServiceFunction: true, isClassFunction: true },
    "class plain method": { kind: "Function", label: "helper", isServiceFunction: true, isClassFunction: true },
};

const serviceMethods: Record<string, ParentMetadata> = {
    "service resolver": { kind: "Resource", label: "greeting", accessor: "get", isServiceFunction: true },
    "service remote method": { kind: "Remote Function", label: "onMessage", isServiceFunction: true },
};

describe("getSaveArtifactData", () => {
    it.each(Object.entries(classMethods))(
        "does not wait on a service update for a %s, whose class is not listed as a service",
        (_, parentData) => {
            expect(getSaveArtifactData(undefined, undefined, parentData)).toBeUndefined();
            // A location carried over from the service view must not make it wait on the service either.
            expect(getSaveArtifactData(DIRECTORY_MAP.SERVICE, undefined, parentData)).toBeUndefined();
        }
    );

    it.each(Object.entries(serviceMethods))("waits on the service for a %s", (_, parentData) => {
        expect(getSaveArtifactData(undefined, undefined, parentData)).toEqual({ artifactType: DIRECTORY_MAP.SERVICE });
    });

    it("keeps treating a service function as a service when an older Language Server omits isClassFunction", () => {
        const parentData: ParentMetadata = { kind: "Resource", label: "name", isServiceFunction: true };
        expect(getSaveArtifactData(undefined, undefined, parentData)).toEqual({ artifactType: DIRECTORY_MAP.SERVICE });
    });

    it.each([DIRECTORY_MAP.TYPE, DIRECTORY_MAP.AGENT_DEFINITION])(
        "uses the %s the view was opened as, over any metadata",
        (artifactType) => {
            for (const parentData of [...Object.values(classMethods), ...Object.values(serviceMethods)]) {
                expect(getSaveArtifactData(artifactType, undefined, parentData)).toEqual({ artifactType });
            }
        }
    );

    it("maps module-level functions by name", () => {
        expect(getSaveArtifactData(undefined, undefined, { kind: "Function", label: "main", isServiceFunction: false }))
            .toEqual({ artifactType: DIRECTORY_MAP.AUTOMATION });
        expect(getSaveArtifactData(undefined, undefined, { kind: "Function", label: "transform", isServiceFunction: false }))
            .toEqual({ artifactType: DIRECTORY_MAP.FUNCTION });
    });

    it("takes the artifact type from the editor config when the save comes from a form", () => {
        const fromForm = { view: MACHINE_VIEW.BIFunctionForm, displayMode: EditorDisplayMode.POPUP, artifactType: DIRECTORY_MAP.CONNECTION };
        expect(getSaveArtifactData(undefined, fromForm, serviceMethods["service resolver"]))
            .toEqual({ artifactType: DIRECTORY_MAP.CONNECTION });
        const dataMapper = { view: MACHINE_VIEW.DataMapper, displayMode: EditorDisplayMode.POPUP };
        expect(getSaveArtifactData(undefined, dataMapper, undefined)).toEqual({ artifactType: DIRECTORY_MAP.DATA_MAPPER });
    });
});

describe("isDurableAgentNode", () => {
    const node = (kind: NodeKind) => ({ codedata: { node: kind } }) as FlowNode;

    // A durable-agent capability write gets no artifact event, so only these keep refreshing after the save; every
    // other node refreshes the diagram once, or the Flow|Sequence switch flickers on each extra reload.
    it.each<NodeKind>([
        "DURABLE_AGENT",
        "DURABLE_AGENT_ADD_ACTIVITY",
        "DURABLE_AGENT_HUMAN_TASK",
        "DURABLE_AGENT_PEER",
        "DURABLE_AGENT_REGISTER_EVENT",
        "DURABLE_AGENT_REGISTER_TOOL",
        "DURABLE_AGENT_RUN",
        "DURABLE_AGENT_UPDATE",
        "DURABLE_AGENT_START",
    ])("is true for %s", (kind) => {
        expect(isDurableAgentNode(node(kind))).toBe(true);
    });

    it.each<NodeKind>(["VARIABLE", "RETURN", "IF", "REMOTE_ACTION_CALL", "AGENT_CALL", "ACTIVITY_CALL"])(
        "is false for %s",
        (kind) => {
            expect(isDurableAgentNode(node(kind))).toBe(false);
        }
    );

    it("is false without a node", () => {
        expect(isDurableAgentNode(undefined)).toBe(false);
    });
});
