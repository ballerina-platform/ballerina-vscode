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

package io.ballerina.servicemodelgenerator.extension.builder.service.agent;

import io.ballerina.compiler.syntax.tree.FunctionBodyBlockNode;
import io.ballerina.compiler.syntax.tree.FunctionDefinitionNode;
import io.ballerina.compiler.syntax.tree.FunctionSignatureNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.projects.DocumentId;
import io.ballerina.projects.Module;
import io.ballerina.projects.Project;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.context.AddServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.util.Utils;
import io.ballerina.servicemodelgenerator.extension.validation.GenerationRefusedException;
import org.eclipse.lsp4j.TextEdit;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

import static io.ballerina.servicemodelgenerator.extension.util.Constants.NEW_LINE;

/**
 * Runs an agent from the integration's {@code main} function, which runs once when the integration starts.
 *
 * @since 1.9.0
 */
public class AutomationChannel implements AgentTriggerChannel {

    // Not a package: the key the Add Trigger popup sends for the automation tile.
    static final String ORG_NAME = "ballerina";
    static final String MODULE_NAME = "automation";

    private static final String DEFAULT_INSTRUCTIONS = "Do the task and report the result.";

    private record Main(Path path, ModulePartNode root, FunctionDefinitionNode function) {
    }

    @Override
    public AgentTriggerKind kind() {
        return AgentTriggerKind.SCHEDULE;
    }

    @Override
    public boolean isSchemaDriven() {
        return false;
    }

    @Override
    public boolean isPackage() {
        return false;
    }

    @Override
    public Optional<ServiceInitModel> initModel(GetServiceInitModelContext context) {
        ServiceInitModel model = new ServiceInitModel(MODULE_NAME, "Automation",
                "Run the agent once when the integration starts.", context.orgName(), context.packageName(),
                MODULE_NAME, context.version(), MODULE_NAME, "");
        model.addProperty(INSTRUCTIONS, AgentTriggerChannel.instructionsField("Query",
                "Sent to the agent when the integration starts.", DEFAULT_INSTRUCTIONS));
        return Optional.of(model);
    }

    @Override
    public String serviceBlock(AgentTriggerContext context) {
        throw new UnsupportedOperationException("An automation writes a main function, not a service");
    }

    @Override
    public Optional<Map<String, List<TextEdit>>> ownEdits(AddServiceInitModelContext context,
                                                           Map<String, String> formValues, AgentRunShape runShape) {
        AgentTriggerContext agent = new AgentTriggerContext(null, null, formValues.get("agentName"),
                formValues.getOrDefault("agentOrg", ORG_NAME), formValues.get("agentKind"), formValues, null, null,
                runShape);
        String body = agent.runAndLog(
                AgentPromptBuilder.promptExpression(formValues.get(INSTRUCTIONS), DEFAULT_INSTRUCTIONS, "", List.of()),
                null);
        List<String> imports = Stream.concat(Stream.of("ballerina/log"), runShape.importRefs().stream()).toList();
        return Optional.of(findMain(context.project())
                .map(main -> fillMain(main, body, imports))
                .orElseGet(() -> addMain(context, body, imports)));
    }

    private static Map<String, List<TextEdit>> fillMain(Main main, String body, List<String> imports) {
        FunctionSignatureNode signature = main.function().functionSignature();
        if (!(main.function().functionBody() instanceof FunctionBodyBlockNode block)
                || !block.statements().isEmpty()
                || (signature.returnTypeDesc().isPresent() && !returnsError(main.function()))) {
            throw new GenerationRefusedException(null, "This integration already has an automation.");
        }
        List<TextEdit> edits = importEdits(main.root(), imports);
        if (signature.returnTypeDesc().isEmpty()) {
            edits.add(new TextEdit(Utils.toRange(signature.closeParenToken().lineRange().endLine()),
                    " returns error?"));
        }
        edits.add(new TextEdit(Utils.toRange(block.openBraceToken().lineRange().endLine()),
                NEW_LINE + AgentTriggerChannel.indent(body)));
        return Map.of(main.path().toString(), edits);
    }

    private static Map<String, List<TextEdit>> addMain(AddServiceInitModelContext context, String body,
                                                       List<String> imports) {
        ModulePartNode root = context.document().syntaxTree().rootNode();
        List<TextEdit> edits = importEdits(root, imports);
        edits.add(new TextEdit(Utils.toRange(root.lineRange().endLine()), NEW_LINE
                + "public function main() returns error? {" + NEW_LINE + AgentTriggerChannel.indent(body) + NEW_LINE
                + "}" + NEW_LINE));
        return Map.of(context.filePath(), edits);
    }

    private static boolean returnsError(FunctionDefinitionNode function) {
        return function.functionSignature().returnTypeDesc()
                .map(returns -> returns.type().toSourceCode().contains("error"))
                .orElse(false);
    }

    private static List<TextEdit> importEdits(ModulePartNode root, List<String> refs) {
        List<TextEdit> edits = new ArrayList<>();
        for (String ref : refs) {
            String path = ref.split(" as ", 2)[0];
            String[] orgAndModule = path.split("/", 2);
            if (!Utils.importExists(root, orgAndModule[0], orgAndModule[1])) {
                edits.add(new TextEdit(Utils.toRange(root.lineRange().startLine()),
                        "import " + ref + ";" + NEW_LINE));
            }
        }
        return edits;
    }

    private static Optional<Main> findMain(Project project) {
        Module module = project.currentPackage().getDefaultModule();
        for (DocumentId id : module.documentIds()) {
            ModulePartNode root = module.document(id).syntaxTree().rootNode();
            Optional<FunctionDefinitionNode> main = root.members().stream()
                    .filter(FunctionDefinitionNode.class::isInstance)
                    .map(FunctionDefinitionNode.class::cast)
                    .filter(function -> "main".equals(function.functionName().text()))
                    .findFirst();
            if (main.isPresent()) {
                return Optional.of(new Main(project.documentPath(id).orElseThrow(), root, main.get()));
            }
        }
        return Optional.empty();
    }
}
