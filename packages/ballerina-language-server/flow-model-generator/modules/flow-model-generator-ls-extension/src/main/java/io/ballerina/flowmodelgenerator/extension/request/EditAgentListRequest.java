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

package io.ballerina.flowmodelgenerator.extension.request;

import io.ballerina.tools.text.LinePosition;

import java.util.List;
import java.util.Map;

/**
 * Represents a request to add entries to or remove entries from a list an agent is declared with.
 *
 * @param filePath  file that declares the agent
 * @param startLine where the agent's declaration starts
 * @param endLine   where the agent's declaration ends
 * @param field     the list to edit, {@code tools} or {@code skills}
 * @param add       entries to add, as source
 * @param remove    entries to remove, as source
 * @param imports   modules the added entries need, keyed by prefix, each as {@code org/module}
 * @param nodes     nodes to write in the same response, such as a new toolkit
 * @since 1.0.0
 */
public record EditAgentListRequest(String filePath, LinePosition startLine, LinePosition endLine, String field,
                                   List<String> add, List<String> remove, Map<String, String> imports,
                                   List<FlowModelSourceGeneratorRequest> nodes) {
}
