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

package io.ballerina.flowmodelgenerator.core.model.node;

import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.NamedArgumentNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NonTerminalNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.flowmodelgenerator.core.AiUtils;
import io.ballerina.flowmodelgenerator.core.model.Codedata;
import io.ballerina.flowmodelgenerator.core.model.FlowNode;
import io.ballerina.flowmodelgenerator.core.model.NodeBuilder;
import io.ballerina.flowmodelgenerator.core.model.NodeKind;
import io.ballerina.flowmodelgenerator.core.model.Property;
import io.ballerina.flowmodelgenerator.core.model.SourceBuilder;
import io.ballerina.flowmodelgenerator.core.utils.AgentListEditor;
import io.ballerina.modelgenerator.commons.FileSystemUtils;
import io.ballerina.modelgenerator.commons.FunctionData;
import io.ballerina.projects.Document;
import io.ballerina.tools.text.LineRange;
import io.ballerina.tools.text.TextDocument;
import io.ballerina.tools.text.TextRange;
import org.eclipse.lsp4j.TextEdit;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Represents agent node in the flow model.
 *
 * @since 1.0.0
 */
public class AgentBuilder extends CallBuilder {

    private static final String AGENT_LABEL = "Agent";
    private FunctionData.Kind functionKind = FunctionData.Kind.CONNECTOR;
    public static final String PARAMS_TO_HIDE = "paramsToHide";
    public static final String MODEL = "model";
    public static final String TYPE = "type";
    public static final String TOOLS = "tools";
    public static final String LABEL = "Agent";
    public static final String DESCRIPTION = "Create new agent";
    public static final String BALLERINA = "ballerina";

    public static final Set<String> CONFIG_PARAMS_TO_HIDE =
            Set.of(AgentCallBuilder.SYSTEM_PROMPT, TOOLS, AgentCallBuilder.MEMORY);

    @Override
    protected NodeKind getFunctionNodeKind() {
        return NodeKind.AGENT;
    }

    @Override
    protected FunctionData.Kind getFunctionResultKind() {
        return functionKind;
    }

    @Override
    public void setConcreteConstData() {
        metadata().label(AGENT_LABEL);
        codedata().node(NodeKind.AGENT).symbol("init");
    }

    @Override
    public Map<Path, List<TextEdit>> toSource(SourceBuilder sourceBuilder) {
        FlowNode flowNode = sourceBuilder.flowNode;
        keepToolsListComments(sourceBuilder, flowNode);

        if (flowNode.getProperty(AgentCallBuilder.ROLE).isPresent()
                || flowNode.getProperty(AgentCallBuilder.INSTRUCTIONS).isPresent()) {
            AgentCallBuilder.writeSystemPromptFromRoleInstructions(flowNode, flowNode);
        }

        Optional<Property> scopeOpt = flowNode.getProperty(Property.SCOPE_KEY);
        boolean isServiceInitScope = scopeOpt.isPresent() && scopeOpt.get().value().equals(Property.SERVICE_INIT_SCOPE);

        if (isServiceInitScope) {
            Optional<Property> variable = sourceBuilder.getProperty(Property.VARIABLE_KEY);
            variable.ifPresent(property -> sourceBuilder.token().name(property).keyword(SyntaxKind.EQUAL_TOKEN));
        } else {
            sourceBuilder.token().keyword(SyntaxKind.FINAL_KEYWORD);
            sourceBuilder.newVariable();
        }

        sourceBuilder.checkUnlessUnchecked()
                .newExpression()
                .functionParameters(flowNode, Set.of(Property.VARIABLE_KEY, Property.TYPE_KEY,
                        Property.SCOPE_KEY, Property.CHECK_ERROR_KEY,
                        AgentCallBuilder.ROLE, AgentCallBuilder.INSTRUCTIONS), true);

        return sourceBuilder.textEdit().acceptImport().build();
    }

    @Override
    public void setConcreteTemplateData(TemplateContext context) {
        if (context == null || context.codedata() == null) {
            throw new IllegalArgumentException("Context or codedata cannot be null");
        }
        Codedata codedata = context.codedata();
        if (codedata.packageName() == null && codedata.module() != null) {
            String packageName = codedata.module().split("\\.", 2)[0];
            codedata = new Codedata.Builder<>(null).from(codedata).packageName(packageName).build();
            context = new TemplateContext(context.workspaceManager(), context.filePath(), context.position(),
                    codedata, context.lsClientLogger());
        }
        if (context.codedata().org().equals(BALLERINA)) {
            functionKind = FunctionData.Kind.CLASS_INIT;
        }
        properties().reserveProperty(AgentCallBuilder.ROLE).reserveProperty(AgentCallBuilder.INSTRUCTIONS);
        super.setConcreteTemplateData(context);
        properties().scope(Property.GLOBAL_SCOPE);

        metadata().addData(PARAMS_TO_HIDE, List.of(TOOLS, TYPE));
        hideAgentConfigProperties(this);
        AgentCallBuilder.setAdditionalAgentProperties(this, null, false);
        AiUtils.setOptionalPropertiesAdvanced(this);
    }

    @Override
    protected void setReturnTypeProperties(FunctionData functionData, TemplateContext context,
                                           String label, String doc, boolean hidden) {
        properties()
                .type(functionData.returnType(), false, functionData.importStatements(), hidden,
                        Property.RESULT_TYPE_LABEL)
                .data(functionData.returnType(), context.getAllVisibleSymbolNames(), "Agent Name",
                        "Name of the agent", true);
    }

    public static void hideAgentConfigProperties(NodeBuilder nodeBuilder) {
        Map<String, Property> props = nodeBuilder.properties().build();
        for (String key : CONFIG_PARAMS_TO_HIDE) {
            Property property = props.get(key);
            if (property != null) {
                AiUtils.addPropertyFromTemplate(nodeBuilder, key, property, null, true);
            }
        }
    }

    private static Optional<ListConstructorExpressionNode> findToolsList(Node node) {
        if (node instanceof NamedArgumentNode argument && TOOLS.equals(argument.argumentName().name().text())) {
            return argument.expression() instanceof ListConstructorExpressionNode list
                    ? Optional.of(list) : Optional.empty();
        }
        if (node instanceof NonTerminalNode parent) {
            for (Node child : parent.children()) {
                Optional<ListConstructorExpressionNode> found = findToolsList(child);
                if (found.isPresent()) {
                    return found;
                }
            }
        }
        return Optional.empty();
    }

    // The tools list is rebuilt from its entries, which loses the comments written in it. When the agent already
    // has a list with comments, the list is written from the entries it had instead.
    private static void keepToolsListComments(SourceBuilder sourceBuilder, FlowNode flowNode) {
        Codedata codedata = flowNode.codedata();
        LineRange range = codedata.lineRange();
        Property tools = flowNode.properties().get(TOOLS);
        if (range == null || Boolean.TRUE.equals(codedata.isNew()) || tools == null
                || !(tools.value() instanceof List<?> items)) {
            return;
        }
        List<String> entries = items.stream()
                .filter(Map.class::isInstance)
                .map(item -> String.valueOf(((Map<?, ?>) item).get("value")))
                .toList();
        try {
            Document document = FileSystemUtils.getDocument(sourceBuilder.workspaceManager, sourceBuilder.filePath);
            SyntaxTree syntaxTree = document.syntaxTree();
            TextDocument textDocument = syntaxTree.textDocument();
            int start = textDocument.textPositionFrom(range.startLine());
            int end = textDocument.textPositionFrom(range.endLine());
            ModulePartNode root = syntaxTree.rootNode();
            NonTerminalNode declaration = root.findNode(TextRange.from(start, Math.max(end - start, 0)), true);
            // A stale range can reach past the declaration, where the list found would be another agent's.
            if (declaration.kind() == SyntaxKind.MODULE_PART || declaration.textRange().startOffset() != start) {
                return;
            }
            Optional<ListConstructorExpressionNode> list = findToolsList(declaration);
            if (list.isEmpty()) {
                return;
            }
            AgentListEditor.withEntries(list.get(), entries).ifPresent(source ->
                    flowNode.properties().put(TOOLS, AiUtils.createUpdatedProperty(tools, source)));
        } catch (RuntimeException e) {
            // The list is written as usual, which keeps the code valid.
        }
    }
}
