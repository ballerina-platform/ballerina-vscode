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

import { FlowNode, Property } from "@wso2/ballerina-core";
import { cloneDeep } from "lodash";

/**
 * Brings a panel's copy of an agent up to date with the agent as the source has it now: its tools, its skills and
 * where it is. The panel writes the whole agent back, so a stale list would bring back a tool or skill removed since
 * it opened. Changes `node` in place; false (and no change) when `latest` isn't the same kind of agent.
 */
export function copyLatestAgentLists(node: FlowNode, latest: FlowNode | undefined | null): boolean {
    if (latest?.codedata?.node !== "AGENT" || !latest.properties?.tools || !node.properties?.tools) {
        return false;
    }
    node.properties.tools.value = cloneDeep(latest.properties.tools.value);
    const latestSkills = (latest.properties as Record<string, Property>).skills;
    const nodeSkills = (node.properties as Record<string, Property>).skills;
    if (latestSkills && nodeSkills) {
        nodeSkills.value = cloneDeep(latestSkills.value);
    }
    if (latest.codedata.lineRange) {
        node.codedata.lineRange = latest.codedata.lineRange;
    }
    return true;
}
