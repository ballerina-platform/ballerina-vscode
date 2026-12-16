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

package io.ballerina.servicemodelgenerator.extension.builder.service;

import com.google.gson.JsonArray;
import io.ballerina.compiler.syntax.tree.CaptureBindingPatternNode;
import io.ballerina.compiler.syntax.tree.CheckExpressionNode;
import io.ballerina.compiler.syntax.tree.ExplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.FunctionBodyBlockNode;
import io.ballerina.compiler.syntax.tree.FunctionDefinitionNode;
import io.ballerina.compiler.syntax.tree.ImplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.ModuleVariableDeclarationNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NodeList;
import io.ballerina.compiler.syntax.tree.ParenthesizedArgList;
import io.ballerina.compiler.syntax.tree.PositionalArgumentNode;
import io.ballerina.compiler.syntax.tree.SeparatedNodeList;
import io.ballerina.compiler.syntax.tree.ServiceDeclarationNode;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.modelgenerator.commons.IdentifierUtil;
import io.ballerina.modelgenerator.commons.ImportPrefixReader;
import io.ballerina.modelgenerator.commons.ModuleInfo;
import io.ballerina.modelgenerator.commons.trigger.models.TriggerUISchemaModel;
import io.ballerina.projects.DocumentId;
import io.ballerina.projects.Module;
import io.ballerina.projects.Project;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentRunShape;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentTriggerChannel;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentTriggerChannels;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentTriggerContext;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentTriggerKind;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.DurableHttpResources;
import io.ballerina.servicemodelgenerator.extension.connector.LocalDependencyEditUtil;
import io.ballerina.servicemodelgenerator.extension.connector.SchemaDrivenSourceGenerator;
import io.ballerina.servicemodelgenerator.extension.connector.TriggerModelReader;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.model.context.AddServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.model.request.ServiceModelRequest;
import io.ballerina.servicemodelgenerator.extension.util.FTPListenerUtil;
import io.ballerina.servicemodelgenerator.extension.util.Utils;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.LineRange;
import org.eclipse.lsp4j.TextEdit;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import static io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentTriggerContext.AGENT_KIND_PROPERTY;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.NEW_LINE;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.TWO_NEW_LINES;

/**
 * Builds a trigger that is wired to an AI agent.
 *
 * @since 1.9.0
 */
public class AgentTriggerServiceBuilder extends SchemaDrivenServiceBuilder {

    public static final String KIND = "agent-trigger";
    private static final String AGENT_NAME_PROPERTY = "agentName";
    private static final String TYPES_BAL = "types.bal";
    private static final String AGENT_ORG_PROPERTY = "agentOrg";
    private static final String BALLERINA_ORG = "ballerina";
    private static final String INDENT = "    ";
    private static final String EVENTS_FIELD = "events";
    private static final String RESPONSE_FIELD = "response";
    private static final String INPUT_TYPE_FIELD = "inputType";
    private static final String WORKFLOW_MODULE = "ballerina/workflow";

    public static boolean handles(ServiceModelRequest request) {
        return request != null && handles(request.orgName(), request.moduleName(), request.version(),
                request.isLocalRepository(), request.agentName());
    }

    public static boolean handles(ServiceInitModel initModel) {
        return initModel != null && handles(initModel.getOrgName(), initModel.getModuleName(),
                initModel.getVersion(), initModel.isLocalRepository(),
                flattenFormValues(initModel.getProperties()).get(AGENT_NAME_PROPERTY));
    }

    private static boolean handles(String orgName, String moduleName, String version, boolean isLocalRepository,
                                   String agentName) {
        return agentName != null && !agentName.isBlank()
                && AgentTriggerChannels.forModule(orgName, moduleName, version, isLocalRepository).isPresent();
    }

    @Override
    public String kind() {
        return KIND;
    }

    @Override
    public ServiceInitModel getServiceInitModel(GetServiceInitModelContext context) {
        Optional<AgentTriggerChannel> channel = AgentTriggerChannels.forModule(context.orgName(),
                context.moduleName(), context.version(), context.isLocalRepository());
        ServiceInitModel initModel = channel.flatMap(c -> c.initModel(context))
                .orElseGet(() -> super.getServiceInitModel(context));
        if (initModel == null) {
            return null;
        }
        initModel.addProperty(AGENT_NAME_PROPERTY, hiddenValue(context.agentName()));
        if (context.agentOrgName() != null && !context.agentOrgName().isBlank()) {
            initModel.addProperty(AGENT_ORG_PROPERTY, hiddenValue(context.agentOrgName()));
        }
        boolean durable = AgentTriggerContext.DURABLE_KIND.equals(context.agentKind());
        if (durable) {
            initModel.addProperty(AGENT_KIND_PROPERTY, hiddenValue(context.agentKind()));
        }
        if (durable && !context.isEventTrigger() && context.project() != null) {
            declaredInputType(moduleRoots(context.project()), context.agentName())
                    .ifPresent(type -> initModel.addProperty(AgentTriggerContext.AGENT_INPUT_TYPE, hiddenValue(type)));
        }
        if (context.isEventTrigger()) {
            addEventChannelValues(initModel, context);
        }
        channel.ifPresent(c -> {
            c.additionalProperties(context).forEach(initModel::addProperty);
            c.customizeInitModel(initModel, triggerModelFor(initModel).orElse(null));
        });
        return initModel;
    }

    private static void addEventChannelValues(ServiceInitModel initModel, GetServiceInitModelContext context) {
        initModel.addProperty(AgentTriggerContext.EVENT_CHANNEL_PROPERTY, hiddenValue(context.eventChannel()));
        if (context.eventResponse() != null && !context.eventResponse().isBlank()) {
            initModel.addProperty(AgentTriggerContext.EVENT_RESPONSE_PROPERTY, hiddenValue(context.eventResponse()));
        }
    }

    @Override
    public Map<String, List<TextEdit>> addServiceInitSource(AddServiceInitModelContext context) {
        ServiceInitModel filledModel = context.serviceInitModel();
        Optional<AgentTriggerChannel> channel = AgentTriggerChannels.forModule(filledModel.getOrgName(),
                filledModel.getModuleName(), filledModel.getVersion(), filledModel.isLocalRepository());
        Optional<TriggerUISchemaModel> triggerModel = triggerModelFor(filledModel);
        if (channel.isEmpty() || (channel.get().isSchemaDriven() && triggerModel.isEmpty())) {
            return super.addServiceInitSource(context);
        }
        Map<String, String> formValues = flattenFormValues(filledModel.getProperties());
        AgentRunShape runShape = AgentRunShape.of(context.semanticModel(),
                ModuleInfo.from(context.document().module().descriptor()), formValues.get(AGENT_NAME_PROPERTY));
        Optional<Map<String, List<TextEdit>>> own = channel.get().ownEdits(context, formValues, runShape);
        if (own.isPresent()) {
            return own.get();
        }
        ModulePartNode rootNode = context.document().syntaxTree().rootNode();
        Map<String, List<TextEdit>> edits = new LinkedHashMap<>(buildEdits(filledModel, triggerModel.orElse(null),
                channel.get(), rootNode, moduleRoots(context, rootNode), context.filePath(), runShape));
        if (isDurableChat(channel.get(), formValues)) {
            addChatEventDeclaration(edits, context, formValues.get(AGENT_NAME_PROPERTY));
        }
        if (filledModel.isLocalRepository()) {
            LocalDependencyEditUtil.addIfMissing(edits, context.project(), filledModel.getOrgName(),
                    filledModel.getPackageName(), filledModel.getVersion());
        }
        return edits;
    }

    /** Every file of the integration's module, with the edited file as it stands in this request. */
    private static List<ModulePartNode> moduleRoots(AddServiceInitModelContext context, ModulePartNode rootNode) {
        List<ModulePartNode> roots = new ArrayList<>();
        roots.add(rootNode);
        Module module = context.project().currentPackage().getDefaultModule();
        for (DocumentId id : module.documentIds()) {
            if (!id.equals(context.document().documentId())) {
                roots.add(module.document(id).syntaxTree().rootNode());
            }
        }
        return roots;
    }

    private static List<ModulePartNode> moduleRoots(Project project) {
        Module module = project.currentPackage().getDefaultModule();
        return module.documentIds().stream()
                .map(id -> module.document(id).syntaxTree().<ModulePartNode>rootNode())
                .toList();
    }

    private static boolean isDurableChat(AgentTriggerChannel channel, Map<String, String> formValues) {
        // An AI platform answers each turn of a session the way a chat channel does, through the same helpers.
        return (channel.kind() == AgentTriggerKind.CHAT || channel.kind() == AgentTriggerKind.AI_PLATFORM)
                && AgentTriggerContext.DURABLE_KIND.equals(formValues.get(AGENT_KIND_PROPERTY));
    }

    private static void addChatEventDeclaration(Map<String, List<TextEdit>> edits,
                                                AddServiceInitModelContext context, String agentVarName) {
        Project project = context.project();
        Module module = project.currentPackage().getDefaultModule();
        for (DocumentId id : module.documentIds()) {
            Optional<TextEdit> edit = chatEventEdit(module.document(id).syntaxTree().rootNode(), agentVarName);
            if (edit.isPresent()) {
                Path path = project.documentPath(id).orElseThrow();
                String file = path.equals(Path.of(context.filePath())) ? context.filePath() : path.toString();
                edits.computeIfAbsent(file, key -> new ArrayList<>()).add(edit.get());
                return;
            }
        }
    }

    public static Optional<TextEdit> chatEventEdit(ModulePartNode root, String agentVarName) {
        return agentConfigOf(List.of(root), agentVarName).flatMap(AgentTriggerServiceBuilder::declareChatEvent);
    }

    /** The {@code inputType} the agent's declaration sets, as source text. */
    static Optional<String> declaredInputType(List<ModulePartNode> roots, String agentVarName) {
        return agentConfigOf(roots, agentVarName)
                .flatMap(config -> field(config, INPUT_TYPE_FIELD))
                .flatMap(SpecificFieldNode::valueExpr)
                .map(value -> value.toSourceCode().strip())
                .filter(type -> !type.isEmpty() && !"json".equals(type));
    }

    private static Optional<MappingConstructorExpressionNode> agentConfigOf(List<ModulePartNode> roots,
                                                                         String agentVarName) {
        return roots.stream()
                .flatMap(root -> root.members().stream())
                .filter(ModuleVariableDeclarationNode.class::isInstance)
                .map(ModuleVariableDeclarationNode.class::cast)
                .filter(decl -> declares(decl, agentVarName))
                .findFirst()
                .flatMap(ModuleVariableDeclarationNode::initializer)
                .flatMap(AgentTriggerServiceBuilder::agentConfig);
    }

    private static boolean declares(ModuleVariableDeclarationNode decl, String varName) {
        return decl.typedBindingPattern().bindingPattern() instanceof CaptureBindingPatternNode capture
                && capture.variableName().text().equals(varName);
    }

    private static Optional<MappingConstructorExpressionNode> agentConfig(ExpressionNode initializer) {
        ExpressionNode expr = initializer instanceof CheckExpressionNode check ? check.expression() : initializer;
        Optional<ParenthesizedArgList> args = Optional.empty();
        if (expr instanceof ImplicitNewExpressionNode implicit) {
            args = implicit.parenthesizedArgList();
        } else if (expr instanceof ExplicitNewExpressionNode explicit) {
            args = Optional.of(explicit.parenthesizedArgList());
        }
        return args.flatMap(list -> list.arguments().stream().findFirst())
                .filter(PositionalArgumentNode.class::isInstance)
                .map(arg -> ((PositionalArgumentNode) arg).expression())
                .filter(MappingConstructorExpressionNode.class::isInstance)
                .map(MappingConstructorExpressionNode.class::cast);
    }

    private static Optional<TextEdit> declareChatEvent(MappingConstructorExpressionNode config) {
        String chatEvent = AgentTriggerContext.CHAT_CHANNEL + ": {request: string, response: string}";
        Optional<SpecificFieldNode> events = field(config, EVENTS_FIELD);
        if (events.isEmpty()) {
            return Optional.of(appendField(config, EVENTS_FIELD + ": {" + chatEvent + "}"));
        }
        // shortcut: a list-form `events` (workflow before 0.9) is left alone; the 0.9+ library rejects it anyway.
        return events.get().valueExpr()
                .filter(MappingConstructorExpressionNode.class::isInstance)
                .map(MappingConstructorExpressionNode.class::cast)
                .flatMap(map -> field(map, AgentTriggerContext.CHAT_CHANNEL)
                        .map(AgentTriggerServiceBuilder::declareChatResponse)
                        .orElseGet(() -> Optional.of(appendField(map, chatEvent))));
    }

    // A one-way chat event has no reply for the trigger to read, so it gets a response type.
    private static Optional<TextEdit> declareChatResponse(SpecificFieldNode chat) {
        return chat.valueExpr()
                .filter(MappingConstructorExpressionNode.class::isInstance)
                .map(MappingConstructorExpressionNode.class::cast)
                .filter(spec -> field(spec, RESPONSE_FIELD).isEmpty())
                .map(spec -> appendField(spec, RESPONSE_FIELD + ": string"));
    }

    private static Optional<SpecificFieldNode> field(MappingConstructorExpressionNode mapping, String name) {
        return mapping.fields().stream()
                .filter(SpecificFieldNode.class::isInstance)
                .map(SpecificFieldNode.class::cast)
                .filter(f -> name.equals(f.fieldName().toSourceCode().strip().replace("\"", "")))
                .findFirst();
    }

    private static TextEdit appendField(MappingConstructorExpressionNode mapping, String field) {
        SeparatedNodeList<MappingFieldNode> fields = mapping.fields();
        if (fields.isEmpty()) {
            return new TextEdit(Utils.toRange(mapping.closeBrace().lineRange().startLine()), field);
        }
        MappingFieldNode last = fields.get(fields.size() - 1);
        LinePosition start = last.lineRange().startLine();
        boolean multiLine = start.line() != mapping.openBrace().lineRange().startLine().line();
        String separator = multiLine ? "," + NEW_LINE + " ".repeat(start.offset()) : ", ";
        return new TextEdit(Utils.toRange(last.lineRange().endLine()), separator + field);
    }

    private static Optional<TriggerUISchemaModel> triggerModelFor(ServiceInitModel model) {
        return TriggerModelReader.getInstance().getSchemaDrivenTriggerModel(model.getOrgName(),
                model.getModuleName(), model.getVersion(), model.isLocalRepository());
    }

    public static Map<String, List<TextEdit>> buildEdits(ServiceInitModel filledModel,
                                                         TriggerUISchemaModel triggerModel,
                                                         AgentTriggerChannel channel, ModulePartNode rootNode,
                                                         String filePath) {
        return buildEdits(filledModel, triggerModel, channel, rootNode, filePath, AgentRunShape.UNKNOWN);
    }

    public static Map<String, List<TextEdit>> buildEdits(ServiceInitModel filledModel,
                                                         TriggerUISchemaModel triggerModel,
                                                         AgentTriggerChannel channel, ModulePartNode rootNode,
                                                         String filePath, AgentRunShape runShape) {
        return buildEdits(filledModel, triggerModel, channel, rootNode, List.of(rootNode), filePath, runShape);
    }

    /**
     * Builds the trigger's edits with every file of the module in view, so a channel can find a listener or a
     * service the integration declares in another file.
     */
    public static Map<String, List<TextEdit>> buildEdits(ServiceInitModel filledModel,
                                                         TriggerUISchemaModel triggerModel,
                                                         AgentTriggerChannel channel, ModulePartNode rootNode,
                                                         List<ModulePartNode> moduleRoots, String filePath,
                                                         AgentRunShape runShape) {
        String emitAlias = SchemaDrivenSourceGenerator.resolveEmitAlias(rootNode, filledModel, triggerModel);
        Map<String, String> formValues = flattenFormValues(filledModel.getProperties());
        reclaimChannelKeys(formValues, filledModel, channel);
        formValues.remove(AgentTriggerContext.AGENT_INPUT_TYPE);
        declaredInputType(moduleRoots, formValues.get(AGENT_NAME_PROPERTY))
                .ifPresent(type -> formValues.put(AgentTriggerContext.AGENT_INPUT_TYPE, type));
        DurableHttpResources.idFieldType(filledModel.getResource(), formValues, moduleRoots)
                .ifPresent(type -> formValues.put(AgentTriggerContext.ID_FIELD_TYPE, type));
        ImportPrefixReader.existingImportPrefix(rootNode, BALLERINA_ORG, "workflow")
                .ifPresent(prefix -> formValues.put(AgentTriggerContext.WORKFLOW_PREFIX, prefix));
        ImportPrefixReader.existingImportPrefix(rootNode, BALLERINA_ORG, "workflow.management")
                .ifPresent(prefix -> formValues.put(AgentTriggerContext.MANAGEMENT_PREFIX, prefix));
        List<TextEdit> edits = new ArrayList<>();
        List<String> moduleRefs = new ArrayList<>(channel.imports(formValues));
        moduleRefs.addAll(runShape.importRefs());
        if (isDurableChat(channel, formValues)) {
            moduleRefs.add(WORKFLOW_MODULE);
        }
        String imports = SchemaDrivenSourceGenerator.buildImports(filledModel, triggerModel, rootNode, emitAlias,
                moduleRefs);
        if (!imports.isEmpty()) {
            edits.add(new TextEdit(Utils.toRange(rootNode.lineRange().startLine()), imports));
        }
        SchemaDrivenSourceGenerator.ResolvedListener listener = channel
                .listener(rootNode, moduleRoots, emitAlias, formValues)
                .orElseGet(() -> SchemaDrivenSourceGenerator.resolveListener(filledModel, emitAlias));
        AgentTriggerContext channelContext = new AgentTriggerContext(emitAlias, listener.varName(),
                formValues.get(AGENT_NAME_PROPERTY), formValues.getOrDefault(AGENT_ORG_PROPERTY, BALLERINA_ORG),
                formValues.get(AGENT_KIND_PROPERTY), formValues, filledModel, triggerModel, runShape);

        Optional<List<TextEdit>> appended = channel.appendToExistingService(rootNode, moduleRoots, channelContext);
        if (appended.isPresent()) {
            edits.addAll(appended.get());
            return withAuxiliaryEdits(filePath, edits, channelContext, moduleRoots);
        }

        Optional<ServiceDeclarationNode> existing = listener.declaration() != null ? Optional.empty()
                : findService(rootNode, listener.varName(), channelContext.serviceDescriptor(),
                channelContext.basePath());
        Optional<AgentTriggerChannel.HandlerBinding> binding = channel.handlerBinding(channelContext);
        if (existing.isPresent()) {
            if (binding.isEmpty()) {
                throw new IllegalStateException("A " + channelContext.serviceDescriptor()
                        + " service is already attached to listener '" + listener.varName()
                        + "'. Create the trigger on its own listener.");
            }
            edits.addAll(mergeIntoService(existing.get(), binding.get()));
            return withAuxiliaryEdits(filePath, edits, channelContext, moduleRoots);
        }

        StringBuilder block = new StringBuilder(NEW_LINE);
        if (listener.declaration() != null) {
            block.append(listener.declaration()).append(NEW_LINE);
        }
        block.append(channel.serviceBlock(channelContext));
        edits.add(new TextEdit(Utils.toRange(rootNode.lineRange().endLine()), block.toString()));
        return withAuxiliaryEdits(filePath, edits, channelContext, moduleRoots);
    }

    private static Map<String, List<TextEdit>> withAuxiliaryEdits(String filePath, List<TextEdit> edits,
                                                                 AgentTriggerContext context,
                                                                 List<ModulePartNode> moduleRoots) {
        Map<String, List<TextEdit>> byFile = new LinkedHashMap<>();
        byFile.put(filePath, edits);
        if (context.auxiliaryTypes().isEmpty()) {
            return byFile;
        }
        Optional<ModulePartNode> typesRoot = moduleRoots.stream()
                .filter(root -> TYPES_BAL.equals(root.syntaxTree().filePath()))
                .findFirst();
        String imports = context.auxiliaryImports().values().stream()
                .map(moduleId -> moduleId.split(":")[0].split("/"))
                .filter(parts -> parts.length >= 2)
                .filter(parts -> typesRoot.isEmpty() || !Utils.importExists(typesRoot.get(), parts[0], parts[1]))
                .map(parts -> Utils.getImportStmt(parts[0], parts[1]))
                .distinct()
                .collect(Collectors.joining());
        String types = NEW_LINE + String.join(TWO_NEW_LINES, context.auxiliaryTypes()) + NEW_LINE;
        List<TextEdit> typesEdits = byFile.computeIfAbsent(
                Path.of(filePath).resolveSibling(TYPES_BAL).toString(), file -> new ArrayList<>());
        // Imports lead the file and the types follow its last declaration, so neither lands among the other.
        LinePosition end = typesRoot.map(root -> root.lineRange().endLine()).orElse(LinePosition.from(0, 0));
        if (!imports.isEmpty()) {
            typesEdits.add(new TextEdit(Utils.toRange(LinePosition.from(0, 0)), imports));
        }
        typesEdits.add(new TextEdit(Utils.toRange(end), types));
        return byFile;
    }

    /**
     * The service of the same type already attached to the listener. When the trigger has a base path, only a
     * service on that same path counts: services of one type on different paths of a listener are separate
     * endpoints (e.g. two agents behind one Agent Manager listener), so the new one gets its own service.
     */
    private static Optional<ServiceDeclarationNode> findService(ModulePartNode rootNode, String listenerVarName,
                                                                String descriptor, String basePath) {
        return rootNode.members().stream()
                .filter(ServiceDeclarationNode.class::isInstance)
                .map(ServiceDeclarationNode.class::cast)
                .filter(service -> FTPListenerUtil.isServiceAttachedToListener(service, listenerVarName)
                        && descriptor.equals(service.typeDescriptor().map(Node::toSourceCode).orElse("").strip())
                        && (basePath == null || basePath.isBlank() || samePath(service, basePath)))
                .findFirst();
    }

    private static boolean samePath(ServiceDeclarationNode service, String basePath) {
        return plainPath(Utils.getPath(service.absoluteResourcePath())).equals(plainPath(basePath));
    }

    // A path compared by its plain segments, so `/`, an absent path and a trailing slash all mean the root.
    private static String plainPath(String path) {
        String plain = path == null ? "" : IdentifierUtil.toPlainPath(path.strip());
        while (plain.endsWith("/")) {
            plain = plain.substring(0, plain.length() - 1);
        }
        return plain.startsWith("/") ? plain : "/" + plain;
    }

    private static List<TextEdit> mergeIntoService(ServiceDeclarationNode service,
                                                   AgentTriggerChannel.HandlerBinding binding) {
        NodeList<Node> members = service.members();
        Optional<FunctionBodyBlockNode> body = members.stream()
                .filter(FunctionDefinitionNode.class::isInstance)
                .map(FunctionDefinitionNode.class::cast)
                .filter(fn -> fn.functionName().text().equals(binding.handlerName()))
                .map(FunctionDefinitionNode::functionBody)
                .filter(FunctionBodyBlockNode.class::isInstance)
                .map(FunctionBodyBlockNode.class::cast)
                .findFirst();
        LineRange lastMember = members.isEmpty() ? service.openBraceToken().lineRange()
                : members.get(members.size() - 1).lineRange();
        boolean replyMethodExists = hasMethod(members, binding.replyMethodName());
        if (body.isEmpty()) {
            String appended = replyMethodExists ? binding.handler()
                    : binding.handler() + TWO_NEW_LINES + binding.replyMethod();
            return List.of(new TextEdit(Utils.toRange(lastMember.endLine()), TWO_NEW_LINES + appended));
        }
        if (body.get().toSourceCode().contains(offloadCall(binding))) {
            return List.of();
        }
        List<TextEdit> edits = new ArrayList<>();
        edits.add(new TextEdit(Utils.toRange(body.get().closeBraceToken().lineRange().startLine()),
                INDENT + binding.offload() + NEW_LINE + INDENT));
        if (!replyMethodExists) {
            edits.add(new TextEdit(Utils.toRange(lastMember.endLine()),
                    TWO_NEW_LINES + binding.replyMethod()));
        }
        return edits;
    }

    private static String offloadCall(AgentTriggerChannel.HandlerBinding binding) {
        return "start self." + binding.replyMethodName() + "(";
    }

    private static boolean hasMethod(NodeList<Node> members, String name) {
        return members.stream()
                .filter(FunctionDefinitionNode.class::isInstance)
                .map(FunctionDefinitionNode.class::cast)
                .anyMatch(fn -> fn.functionName().text().equals(name));
    }

    private static Value hiddenValue(String value) {
        return new Value.ValueBuilder()
                .enabled(true)
                .editable(false)
                .setHidden(true)
                .value(value)
                .build();
    }

    private static Map<String, Value> selectedBranch(Value field) {
        Map<String, Value> properties = field.getProperties();
        if (properties == null || properties.isEmpty() || !properties.containsKey(field.getValue())) {
            return properties;
        }
        Value branch = properties.get(field.getValue());
        return branch == null ? null : branch.getProperties();
    }

    private static void reclaimChannelKeys(Map<String, String> flat, ServiceInitModel model,
                                          AgentTriggerChannel channel) {
        Map<String, Value> properties = model.getProperties();
        if (properties == null) {
            return;
        }
        Set<String> owned = new LinkedHashSet<>(channel.additionalProperties().keySet());
        owned.add(AGENT_NAME_PROPERTY);
        owned.add(AGENT_ORG_PROPERTY);
        owned.add(AGENT_KIND_PROPERTY);
        owned.add(AgentTriggerContext.EVENT_CHANNEL_PROPERTY);
        owned.add(AgentTriggerContext.EVENT_RESPONSE_PROPERTY);
        for (String key : owned) {
            Value field = properties.get(key);
            String value = field == null ? null : field.getValue();
            if (value != null && !value.isBlank()) {
                flat.put(key, value);
            }
        }
    }

    private static Map<String, String> flattenFormValues(Map<String, Value> properties) {
        Map<String, String> flat = new LinkedHashMap<>();
        collect(properties, flat);
        return flat;
    }

    private static void collect(Map<String, Value> properties, Map<String, String> flat) {
        if (properties == null) {
            return;
        }
        for (Map.Entry<String, Value> entry : properties.entrySet()) {
            Value field = entry.getValue();
            if (field == null) {
                continue;
            }
            String value = field.getValue();
            if (value != null && !value.isBlank()) {
                flat.putIfAbsent(entry.getKey(), value);
            }
            List<String> listed = field.getValues();
            if (listed != null && !listed.isEmpty()) {
                // A list is also kept whole, since joining it into `value` loses where one item ends.
                JsonArray items = new JsonArray();
                listed.forEach(items::add);
                flat.putIfAbsent(entry.getKey() + AgentTriggerContext.LIST_SUFFIX, items.toString());
            }
            collect(selectedBranch(field), flat);
            List<Value> choices = field.getChoices();
            if (choices == null) {
                continue;
            }
            for (Value choice : choices) {
                if (choice != null && choice.isEnabled()) {
                    collect(choice.getProperties(), flat);
                }
            }
        }
    }
}
