/*
 *  Copyright (c) 2025, WSO2 LLC. (http://www.wso2.com)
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
package io.ballerina.flowmodelgenerator.extension.request;

import io.ballerina.flowmodelgenerator.core.AgentSkillsEditor.NewEntry;
import io.ballerina.flowmodelgenerator.core.AgentSkillsEditor.RemovedEntry;

import java.util.List;

/**
 * A request to change an agent's skills list: add skill folders, remove one entry, or both.
 *
 * @param filePath  the agent's file
 * @param agentName the agent's variable, such as {@code supportAgent} or {@code self.agent}
 * @param line      the line where the designer last saw the agent, to tell agents with the same name apart; may be
 *                  out of date or {@code null}
 * @param add       the skill folders to add
 * @param remove    the entry to remove, or {@code null}
 * @since 1.9.0
 */
public record EditAgentSkillsRequest(String filePath, String agentName, Integer line, List<NewEntry> add,
                                     RemovedEntry remove) {
}
