/**
 * Copyright (c) 2026, WSO2 LLC. (http://www.wso2.org)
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

import { ArtifactData, DIRECTORY_MAP, EditorConfig, EditorDisplayMode, FlowNode, MACHINE_VIEW, ParentMetadata } from "@wso2/ballerina-core";

/**
 * The artifact a node save in the flow diagram changes. The extension waits for the Language Server to report an
 * update to this artifact before it treats the save as done, so naming the wrong one makes the save time out even
 * though the edit applied. `undefined` leaves the choice to the extension: it falls back to the artifact the node
 * kind writes (`getArtifactDataFromNodeKind` in the BI diagram RPC manager, e.g. `FUNCTION` for a function definition
 * and `AGENT` for a `DURABLE_AGENT*` node), and only waits for any artifact update when the node kind names none.
 *
 * @param currentArtifactType the artifact type of the view location the diagram was opened at
 * @param editorConfig the form's editor config, when the save comes from a form shown over another view
 * @param parentData the metadata of the diagram's EVENT_START node
 */
export function getSaveArtifactData(
    currentArtifactType: DIRECTORY_MAP | undefined,
    editorConfig: EditorConfig | undefined,
    parentData: ParentMetadata | undefined
): ArtifactData | undefined {
    if (currentArtifactType === DIRECTORY_MAP.AGENT_DEFINITION || currentArtifactType === DIRECTORY_MAP.TYPE) {
        return { artifactType: currentArtifactType };
    }

    if (editorConfig) {
        if (editorConfig.artifactType) {
            return { artifactType: editorConfig.artifactType };
        }
        if (editorConfig.displayMode !== EditorDisplayMode.NONE && editorConfig.view === MACHINE_VIEW.DataMapper) {
            return { artifactType: DIRECTORY_MAP.DATA_MAPPER };
        }
        return undefined;
    }

    // Without an editorConfig, derive the artifact type from the EVENT_START node's metadata.
    if (!parentData) {
        return undefined;
    }
    const { kind, label, isServiceFunction, isClassFunction } = parentData;
    if (isClassFunction) {
        // A class method also carries isServiceFunction, but the class is listed apart from services: as a type (a
        // GraphQL object type's resolvers), an agent definition, or under its TCP service. Waiting on a service update
        // would never see the class's, so leave it to the node kind: a node that writes its own artifact waits on that
        // one, and any other waits on any update, which is right for all three.
        return undefined;
    }
    if (!isServiceFunction && kind === "Function") {
        if (label?.toLowerCase() === "main") {
            return { artifactType: DIRECTORY_MAP.AUTOMATION };
        }
        return { artifactType: DIRECTORY_MAP.FUNCTION };
    }
    if (isServiceFunction) {
        return { artifactType: DIRECTORY_MAP.SERVICE };
    }
    return undefined;
}

/**
 * Whether saving or deleting this node writes a durable agent's capability: a raw text edit on the agent declaration
 * that no artifact event follows, so the canvas has to keep refreshing until the recompile lands. Matches the
 * extension's own check in getSourceCode.
 */
export function isDurableAgentNode(node: FlowNode | undefined): boolean {
    const nodeKind = node?.codedata?.node;
    return typeof nodeKind === "string" && nodeKind.startsWith("DURABLE_AGENT");
}
