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

package io.ballerina.flowmodelgenerator.core.model.node;

import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.flowmodelgenerator.core.UserFacingException;
import io.ballerina.flowmodelgenerator.core.model.NodeKind;
import io.ballerina.flowmodelgenerator.core.model.Option;
import io.ballerina.flowmodelgenerator.core.model.Property;
import io.ballerina.flowmodelgenerator.core.model.SourceBuilder;
import io.ballerina.flowmodelgenerator.core.utils.FlowNodeUtil;
import io.ballerina.flowmodelgenerator.core.utils.WorkflowUtil;
import org.eclipse.lsp4j.TextEdit;

import java.nio.file.Path;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.AGENT_RUN_WITH_ID_DESCRIPTION;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.AGENT_RUN_WITH_ID_LABEL;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.AGENT_RUN_WITH_ID_METHOD_NAME;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.WORKFLOW_MODULE;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.WORKFLOW_ORG;

/**
 * Starts a durable agent instance under an id the caller chooses. Mirrors the driver signature
 * {@code runWithId(string instanceId, string query, json input = (), RunningInstancePolicy ifRunning = FAIL,
 * ClosedInstancePolicy ifClosed = ALLOW_DUPLICATE)} and generates
 * {@code string instanceId = check agent.runWithId(id, query, input, ifRunning = ...);}: the Run Durable Agent form
 * plus the instance id and the two policies for an id already held.
 *
 * @since 1.8.0
 */
public class DurableAgentRunWithIdBuilder extends DurableAgentStartBuilder {

    public static final String INSTANCE_ID_KEY = "instanceId";
    public static final String INSTANCE_ID_LABEL = "Instance ID";
    public static final String INSTANCE_ID_DOC = "The instance id to start the agent under, such as a ticket number";
    public static final String IF_RUNNING_KEY = "ifRunning";
    public static final String IF_RUNNING_LABEL = "If Running";
    public static final String IF_RUNNING_DOC = "What to do when an instance with this id is running";
    public static final String IF_CLOSED_KEY = "ifClosed";
    public static final String IF_CLOSED_LABEL = "If Closed";
    public static final String IF_CLOSED_DOC = "What to do when an instance with this id has closed";
    // The policies in the order the call names them; the read-back uses the same list.
    public static final List<String> POLICY_KEYS = List.of(IF_RUNNING_KEY, IF_CLOSED_KEY);

    private static final String STRING = "string";
    private static final String DEFAULT_VARIABLE = "instanceId";
    private static final String RUNNING_POLICY_TYPE = "workflow:RunningInstancePolicy";
    private static final String CLOSED_POLICY_TYPE = "workflow:ClosedInstancePolicy";
    // The module's defaults for the two policies; a policy left at its default is not written.
    private static final String RUNNING_POLICY_DEFAULT = "\"FAIL\"";
    private static final String CLOSED_POLICY_DEFAULT = "\"ALLOW_DUPLICATE\"";
    // The module's policies are string unions; their literals are what the call is written with.
    private static final List<Option> RUNNING_POLICIES = List.of(
            new Option("FAIL", "\"FAIL\""), new Option("USE_EXISTING", "\"USE_EXISTING\""));
    private static final List<Option> CLOSED_POLICIES = List.of(
            new Option("ALLOW_DUPLICATE", "\"ALLOW_DUPLICATE\""),
            new Option("ALLOW_DUPLICATE_FAILED_ONLY", "\"ALLOW_DUPLICATE_FAILED_ONLY\""),
            new Option("REJECT_DUPLICATE", "\"REJECT_DUPLICATE\""));
    private static final Map<String, String> POLICY_DEFAULTS =
            Map.of(IF_RUNNING_KEY, RUNNING_POLICY_DEFAULT, IF_CLOSED_KEY, CLOSED_POLICY_DEFAULT);
    // An empty id the workflow compiler plugin cannot read as a literal, so it does not report the unfilled field.
    private static final String UNFILLED_INSTANCE_ID = "string `${\"\"}`";

    @Override
    public void setConcreteConstData() {
        metadata().label(AGENT_RUN_WITH_ID_LABEL).description(AGENT_RUN_WITH_ID_DESCRIPTION);
        codedata()
                .node(NodeKind.DURABLE_AGENT_RUN_WITH_ID)
                .org(WORKFLOW_ORG)
                .module(WORKFLOW_MODULE)
                .symbol(AGENT_RUN_WITH_ID_METHOD_NAME);
    }

    @Override
    public void setConcreteTemplateData(TemplateContext context) {
        super.setConcreteTemplateData(context);

        properties().custom()
                .metadata()
                    .label(INSTANCE_ID_LABEL)
                    .description(INSTANCE_ID_DOC)
                    .stepOut()
                // Text and expression, the same two modes the node offers when it is read back from source.
                .type().fieldType(Property.ValueType.TEXT).ballerinaType(STRING).selected(true).stepOut()
                .type().fieldType(Property.ValueType.EXPRESSION).ballerinaType(STRING).selected(false).stepOut()
                .placeholder("\"\"")
                .value("")
                .editable(true)
                .stepOut()
                .addProperty(INSTANCE_ID_KEY);
        addPolicyProperty(IF_RUNNING_KEY, IF_RUNNING_LABEL, IF_RUNNING_DOC, RUNNING_POLICY_TYPE, RUNNING_POLICIES,
                RUNNING_POLICY_DEFAULT);
        addPolicyProperty(IF_CLOSED_KEY, IF_CLOSED_LABEL, IF_CLOSED_DOC, CLOSED_POLICY_TYPE, CLOSED_POLICIES,
                CLOSED_POLICY_DEFAULT);

        Map<String, Property> properties = properties().build();
        // A form opened on an existing statement is asked for with that statement's codedata, which names the agent
        // it drives; preselect it so the dropdown does not open blank.
        String targetAgent = context.codedata() == null ? null : context.codedata().parentSymbol();
        Property agent = properties.get(AGENT_KEY);
        if (agent != null && targetAgent != null && !targetAgent.isBlank()) {
            properties.put(AGENT_KEY, Property.Builder.copyFrom(agent).value(targetAgent).build());
        }
        // The id follows the agent it is for; the policies are advanced and come before the variable.
        WorkflowUtil.reorderProperties(properties, AGENT_KEY, INSTANCE_ID_KEY, QUERY_KEY, INPUT_KEY,
                IF_RUNNING_KEY, IF_CLOSED_KEY, Property.VARIABLE_KEY);
    }

    private void addPolicyProperty(String key, String label, String doc, String type, List<Option> options,
                                   String defaultValue) {
        properties().custom()
                .metadata()
                    .label(label)
                    .description(doc)
                    .stepOut()
                .type()
                    .fieldType(Property.ValueType.SINGLE_SELECT)
                    .ballerinaType(type)
                    .options(options)
                    .selected(true)
                    .stepOut()
                .placeholder(defaultValue)
                .value("")
                .optional(true)
                .advanced(true)
                .editable(true)
                .stepOut()
                .addProperty(key);
    }

    @Override
    public Map<Path, List<TextEdit>> toSource(SourceBuilder sourceBuilder) {
        // A statement read back from source carries the agent it drives in its codedata as well, so that is the
        // fallback when the form leaves the field out.
        String agent = propertyValue(sourceBuilder, AGENT_KEY)
                .orElseGet(() -> sourceBuilder.flowNode.codedata().parentSymbol());
        if (agent == null || agent.isBlank()) {
            throw new UserFacingException("A durable agent must be selected");
        }
        Optional<String> instanceId = sourceValue(sourceBuilder, INSTANCE_ID_KEY);
        if (instanceId.isEmpty() && !sourceBuilder.isForDiagnostics()) {
            throw new UserFacingException("Enter an id in the " + INSTANCE_ID_LABEL + " field");
        }
        String query = requireValue(sourceBuilder, QUERY_KEY, "The query is required");
        Optional<String> input = sourceValue(sourceBuilder, INPUT_KEY);

        StringBuilder arguments = new StringBuilder(instanceId.orElse(UNFILLED_INSTANCE_ID)).append(", ").append(query);
        input.ifPresent(value -> arguments.append(", ").append(value));
        // The policies are defaultable and the input may be left out, so they are written by name. A
        // dropdown always shows a choice, so a policy left at its default is not written.
        for (String policy : POLICY_KEYS) {
            sourceValue(sourceBuilder, policy)
                    .filter(value -> !value.equals(POLICY_DEFAULTS.get(policy)))
                    .ifPresent(value -> arguments.append(", ").append(policy).append(" = ").append(value));
        }

        // A call already in the source keeps the statement it is in, which may assign an existing variable, return
        // the id or discard it: only its arguments are rewritten.
        if (isExistingCall(sourceBuilder.flowNode.codedata())) {
            return DurableAgentRunBuilder.replaceCallArguments(sourceBuilder,
                    sourceBuilder.flowNode.codedata().parentSymbol(), AGENT_RUN_WITH_ID_METHOD_NAME,
                    arguments.toString());
        }

        startAssignment(sourceBuilder);
        sourceBuilder.token()
                .name(agent + "." + AGENT_RUN_WITH_ID_METHOD_NAME)
                .keyword(SyntaxKind.OPEN_PAREN_TOKEN)
                .name(arguments.toString())
                .keyword(SyntaxKind.CLOSE_PAREN_TOKEN)
                .endOfStatement();

        return sourceBuilder
                .textEdit()
                .acceptImport(WORKFLOW_ORG, WORKFLOW_MODULE)
                .build();
    }

    // Writes `<type> <variable> = check ` for the started instance's id. A new node is written as
    // `string instanceId = check `; a node read back from source carries its declared type and whether the call
    // was checked, so re-saving keeps both. An unchecked call gets `|error` back to keep the statement compiling,
    // except under `var`, which already infers the error and cannot take a union.
    private static void startAssignment(SourceBuilder sourceBuilder) {
        String variableName = propertyValue(sourceBuilder, Property.VARIABLE_KEY).orElse(DEFAULT_VARIABLE);
        String type = propertyValue(sourceBuilder, Property.TYPE_KEY).orElse(SyntaxKind.STRING_KEYWORD.stringValue());
        boolean checked = sourceBuilder.getProperty(Property.CHECK_ERROR_KEY)
                .map(p -> Boolean.TRUE.equals(p.value()))
                .orElse(true);
        String errorType = SyntaxKind.ERROR_KEYWORD.stringValue();
        boolean inferred = SyntaxKind.VAR_KEYWORD.stringValue().equals(type);
        if (!checked && !inferred
                && Arrays.stream(type.split("\\|")).map(String::trim).noneMatch(errorType::equals)) {
            type = type + "|" + errorType;
        }
        SourceBuilder.TokenBuilder tokens = sourceBuilder.token()
                .name(type)
                .whiteSpace()
                .name(variableName)
                .whiteSpace()
                .keyword(SyntaxKind.EQUAL_TOKEN);
        if (checked) {
            tokens.keyword(FlowNodeUtil.checkKeyword(sourceBuilder.flowNode));
        }
    }

    // A filled argument as the call is written with it, read the way the parent reads the query: a plain string
    // template becomes its string literal. Empty when the property is absent or blank; the blank check comes first
    // because toSourceCode falls back to the placeholder.
    private static Optional<String> sourceValue(SourceBuilder sourceBuilder, String key) {
        return sourceBuilder.getProperty(key)
                .filter(p -> p.value() != null && !p.value().toString().isBlank())
                .map(p -> p.toSourceCode().trim());
    }

    // A property's trimmed value, empty when the property is absent or blank.
    private static Optional<String> propertyValue(SourceBuilder sourceBuilder, String key) {
        return sourceBuilder.getProperty(key)
                .map(p -> p.value() == null ? "" : p.value().toString().trim())
                .filter(value -> !value.isBlank());
    }
}
