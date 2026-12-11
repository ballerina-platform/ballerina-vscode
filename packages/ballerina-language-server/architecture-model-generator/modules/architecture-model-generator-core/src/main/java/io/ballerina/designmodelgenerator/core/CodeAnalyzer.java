/*
 *  Copyright (c) 2024, WSO2 LLC. (http://www.wso2.com)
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

package io.ballerina.designmodelgenerator.core;

import io.ballerina.compiler.api.ModuleID;
import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.AnnotationAttachmentSymbol;
import io.ballerina.compiler.api.symbols.AnnotationSymbol;
import io.ballerina.compiler.api.symbols.ClassFieldSymbol;
import io.ballerina.compiler.api.symbols.ClassSymbol;
import io.ballerina.compiler.api.symbols.ConstantSymbol;
import io.ballerina.compiler.api.symbols.FunctionSymbol;
import io.ballerina.compiler.api.symbols.FunctionTypeSymbol;
import io.ballerina.compiler.api.symbols.MethodSymbol;
import io.ballerina.compiler.api.symbols.ModuleSymbol;
import io.ballerina.compiler.api.symbols.ObjectTypeSymbol;
import io.ballerina.compiler.api.symbols.ParameterSymbol;
import io.ballerina.compiler.api.symbols.Qualifier;
import io.ballerina.compiler.api.symbols.ResourceMethodSymbol;
import io.ballerina.compiler.api.symbols.ServiceDeclarationSymbol;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.compiler.api.symbols.TypeSymbol;
import io.ballerina.compiler.api.symbols.VariableSymbol;
import io.ballerina.compiler.api.values.ConstantValue;
import io.ballerina.compiler.syntax.tree.AssignmentStatementNode;
import io.ballerina.compiler.syntax.tree.BasicLiteralNode;
import io.ballerina.compiler.syntax.tree.BlockStatementNode;
import io.ballerina.compiler.syntax.tree.CaptureBindingPatternNode;
import io.ballerina.compiler.syntax.tree.CheckExpressionNode;
import io.ballerina.compiler.syntax.tree.ClassDefinitionNode;
import io.ballerina.compiler.syntax.tree.ClientResourceAccessActionNode;
import io.ballerina.compiler.syntax.tree.CompoundAssignmentStatementNode;
import io.ballerina.compiler.syntax.tree.DoStatementNode;
import io.ballerina.compiler.syntax.tree.ElseBlockNode;
import io.ballerina.compiler.syntax.tree.ExplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionStatementNode;
import io.ballerina.compiler.syntax.tree.FailStatementNode;
import io.ballerina.compiler.syntax.tree.FieldAccessExpressionNode;
import io.ballerina.compiler.syntax.tree.ForEachStatementNode;
import io.ballerina.compiler.syntax.tree.ForkStatementNode;
import io.ballerina.compiler.syntax.tree.FunctionArgumentNode;
import io.ballerina.compiler.syntax.tree.FunctionBodyBlockNode;
import io.ballerina.compiler.syntax.tree.FunctionCallExpressionNode;
import io.ballerina.compiler.syntax.tree.FunctionDefinitionNode;
import io.ballerina.compiler.syntax.tree.IfElseStatementNode;
import io.ballerina.compiler.syntax.tree.ImplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.ListenerDeclarationNode;
import io.ballerina.compiler.syntax.tree.LockStatementNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MatchStatementNode;
import io.ballerina.compiler.syntax.tree.MethodCallExpressionNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.ModuleVariableDeclarationNode;
import io.ballerina.compiler.syntax.tree.NameReferenceNode;
import io.ballerina.compiler.syntax.tree.NamedArgumentNode;
import io.ballerina.compiler.syntax.tree.NamedWorkerDeclarationNode;
import io.ballerina.compiler.syntax.tree.NamedWorkerDeclarator;
import io.ballerina.compiler.syntax.tree.NewExpressionNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NodeList;
import io.ballerina.compiler.syntax.tree.NodeVisitor;
import io.ballerina.compiler.syntax.tree.ObjectFieldNode;
import io.ballerina.compiler.syntax.tree.PanicStatementNode;
import io.ballerina.compiler.syntax.tree.PositionalArgumentNode;
import io.ballerina.compiler.syntax.tree.QualifiedNameReferenceNode;
import io.ballerina.compiler.syntax.tree.RemoteMethodCallActionNode;
import io.ballerina.compiler.syntax.tree.RetryStatementNode;
import io.ballerina.compiler.syntax.tree.ReturnStatementNode;
import io.ballerina.compiler.syntax.tree.RollbackStatementNode;
import io.ballerina.compiler.syntax.tree.SeparatedNodeList;
import io.ballerina.compiler.syntax.tree.ServiceDeclarationNode;
import io.ballerina.compiler.syntax.tree.SimpleNameReferenceNode;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.compiler.syntax.tree.StartActionNode;
import io.ballerina.compiler.syntax.tree.StatementNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.TemplateExpressionNode;
import io.ballerina.compiler.syntax.tree.TransactionStatementNode;
import io.ballerina.compiler.syntax.tree.VariableDeclarationNode;
import io.ballerina.compiler.syntax.tree.WhileStatementNode;
import io.ballerina.designmodelgenerator.core.model.Activity;
import io.ballerina.designmodelgenerator.core.model.AgentCall;
import io.ballerina.designmodelgenerator.core.model.Connection;
import io.ballerina.designmodelgenerator.core.model.ConnectionKind;
import io.ballerina.designmodelgenerator.core.model.Listener;
import io.ballerina.designmodelgenerator.core.model.Location;
import io.ballerina.designmodelgenerator.core.model.Workflow;
import io.ballerina.flowmodelgenerator.core.Constants;
import io.ballerina.flowmodelgenerator.core.utils.WorkflowUtil;
import io.ballerina.modelgenerator.commons.A2aExecutorTypes;
import io.ballerina.modelgenerator.commons.GraphqlTypeMapper;
import io.ballerina.modelgenerator.commons.ModuleInfo;
import io.ballerina.modelgenerator.commons.trigger.LibraryMetadataReader;
import io.ballerina.modelgenerator.commons.trigger.models.ArtifactIcon;
import io.ballerina.tools.text.LineRange;

import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Code analyzer to analyze ST and update the intermediate model.
 *
 * @since 1.0.0
 */
public class CodeAnalyzer extends NodeVisitor {

    private final SemanticModel semanticModel;
    private final IntermediateModel intermediateModel;
    private IntermediateModel.FunctionModel currentFunctionModel;
    private IntermediateModel.ServiceModel currentServiceModel;
    private boolean isGraphqlService;
    private final Path rootPath;
    private final ConnectionFinder connectionFinder;
    private IntermediateModel.ServiceClassModel currentServiceClass;
    private String serviceClassName;
    // The class whose members are being visited (any class definition), so its methods are keyed per class.
    private String currentClassName;
    private Workflow currentWorkflow;
    // Enclosing if/match/fork/loop constructs of the statement being visited, outermost first.
    private final Deque<AgentCall.Group> agentCallGroups = new ArrayDeque<>();
    private static final String SELF = "self";
    private static final Set<String> A2A_AGENT_RUNNING_METHODS = Set.of("handleSendMessage",
            "handleSendStreamingMessage");

    private static final String RUN_WORKFLOW_FN_ARG = "processFunction";
    private static final String SEND_DATA_WORKFLOW_FN_ARG = "workflow";
    private static final String SEND_DATA_NAME_ARG = "dataName";
    private static final String HUMAN_TASK_NAME_ARG = "taskName";
    private static final String CALL_ACTIVITY_FN_ARG = "activityFunction";
    private static final String CALL_ACTIVITY_ARGS_ARG = "args";
    // A durable agent is driven by methods on the agent object rather than by module functions,
    // so its method and argument names are named here alongside the workflow ones.
    private static final String AGENT_SEND_DATA_METHOD = "sendData";
    private static final String AGENT_SEND_DATA_NAME_ARG = "eventName";
    private static final String AGENT_RUN_METHOD = "run";
    private static final int SEND_DATA_NAME_ARG_INDEX = 2;
    private static final Map<String, String> BUILTIN_ACTIVITY_LABELS = Map.of(
            Constants.Workflow.BUILTIN_REST_FUNCTION, Constants.Workflow.BUILTIN_REST_LABEL,
            Constants.Workflow.BUILTIN_SOAP_FUNCTION, Constants.Workflow.BUILTIN_SOAP_LABEL,
            Constants.Workflow.BUILTIN_EMAIL_FUNCTION, Constants.Workflow.BUILTIN_EMAIL_LABEL);

    public CodeAnalyzer(SemanticModel semanticModel, IntermediateModel intermediateModel, Path rootPath,
                        ConnectionFinder connectionFinder) {
        this.semanticModel = semanticModel;
        this.intermediateModel = intermediateModel;
        this.rootPath = rootPath;
        this.connectionFinder = connectionFinder;
        this.currentFunctionModel = null;
        this.currentServiceModel = null;
        this.currentServiceClass = null;
    }

    @Override
    public void visit(ModulePartNode modulePartNode) {
        modulePartNode.members().forEach(member -> member.accept(this));
    }

    @Override
    public void visit(ClassDefinitionNode classDefinitionNode) {
        boolean isServiceClass = classDefinitionNode.classTypeQualifiers().stream()
                .anyMatch(qualifier -> qualifier.kind() == SyntaxKind.SERVICE_KEYWORD);
        if (isServiceClass || A2aExecutorTypes.isAgentExecutor(semanticModel, classDefinitionNode)) {
            serviceClassName = classDefinitionNode.className().text();
            currentServiceClass = new IntermediateModel.ServiceClassModel(serviceClassName);
            intermediateModel.serviceClassModelMap.put(serviceClassName, currentServiceClass);
        }
        currentClassName = classDefinitionNode.className().text();
        classDefinitionNode.members().forEach(member -> member.accept(this));
        currentClassName = null;
        serviceClassName = null;
        currentServiceClass = null;
    }

    @Override
    public void visit(ObjectFieldNode objectFieldNode) {
        if (currentServiceModel == null || currentFunctionModel != null || objectFieldNode.expression().isEmpty()) {
            return;
        }
        IntermediateModel.FunctionModel initializer =
                new IntermediateModel.FunctionModel(objectFieldNode.fieldName().text());
        currentFunctionModel = initializer;
        objectFieldNode.expression().get().accept(this);
        currentFunctionModel = null;
        currentServiceModel.fieldInitializers.put(objectFieldNode.fieldName().text(), initializer);
    }

    @Override
    public void visit(ServiceDeclarationNode serviceDeclarationNode) {
        Optional<Symbol> serviceSymbol = this.semanticModel.symbol(serviceDeclarationNode);
        String displayName = null;
        String serviceType = null;
        if (serviceSymbol.isPresent()) {
            ServiceDeclarationSymbol serviceDeclarationSymbol = (ServiceDeclarationSymbol) serviceSymbol.get();
            displayName = getDisplayName(serviceDeclarationSymbol.annotAttachments());
            Optional<TypeSymbol> typeDescriptor = serviceDeclarationSymbol.typeDescriptor();
            if (serviceDeclarationNode.typeDescriptor().isPresent()
                    && typeDescriptor.isPresent() && typeDescriptor.get().getModule().isPresent()
                    && serviceDeclarationSymbol.getModule().isPresent()) {
                TypeSymbol typeSymbol = typeDescriptor.get();
                serviceType = CommonUtils.getTypeSignature(typeSymbol,
                        CommonUtils.ModuleInfo.from(serviceDeclarationSymbol.getModule().get().id()));
                // A non-default module (e.g. mcp.v2 of ballerina/mcp) has no prefix of its own to derive; its
                // last segment ("v2") is not what the source imports it as, so keep the prefix it is written with.
                ModuleID typeModule = typeSymbol.getModule().get().id();
                Node typeNode = serviceDeclarationNode.typeDescriptor().get();
                if (!typeModule.moduleName().equals(typeModule.packageName())
                        && typeNode.kind() == SyntaxKind.QUALIFIED_NAME_REFERENCE) {
                    serviceType = typeNode.toSourceCode().trim();
                }
            }
        }
        String absoluteResourcePath = String.join("", serviceDeclarationNode.absoluteResourcePath()
                .stream().map(Node::toSourceCode).toList());
        LineRange lineRange = serviceDeclarationNode.lineRange();
        String sortText = lineRange.fileName() + lineRange.startLine().line();
        IntermediateModel.ServiceModel serviceModel = new IntermediateModel.ServiceModel(
                displayName, absoluteResourcePath, sortText, getLocation(lineRange));
        serviceModel.serviceType = serviceType;
        this.currentServiceModel = serviceModel;
        this.isGraphqlService = serviceSymbol.isPresent()
                && GraphqlTypeMapper.isGraphqlService((ServiceDeclarationSymbol) serviceSymbol.get());
        intermediateModel.serviceModelMap.put(String.valueOf(lineRange.hashCode()), serviceModel);

        for (ExpressionNode expressionNode : serviceDeclarationNode.expressions()) {
            if (expressionNode instanceof ExplicitNewExpressionNode explicitNewExpressionNode) {
                List<Listener.KeyValue> arguments = new ArrayList<>();
                Optional<Symbol> symbol = semanticModel.symbol(explicitNewExpressionNode.typeDescriptor());
                if (symbol.isPresent() && symbol.get() instanceof TypeSymbol typeSymbol) {
                    TypeSymbol rawType = CommonUtils.getRawType(typeSymbol);
                    if (rawType instanceof ClassSymbol classSymbol) {
                        arguments = getInitMethodParamNames(
                                classSymbol, explicitNewExpressionNode.parenthesizedArgList().arguments());
                    }
                }
                Object icon = resolveArtifactIcon(symbol);
                Listener listener = new Listener("ANON", sortText,
                        getLocation(serviceDeclarationNode.lineRange()),
                        declaredModuleType(explicitNewExpressionNode.typeDescriptor().toSourceCode(),
                                symbol.filter(TypeSymbol.class::isInstance).map(TypeSymbol.class::cast)), icon,
                        Listener.Kind.ANON, arguments);
                serviceModel.anonListeners.add(listener);
                intermediateModel.listeners.put(listener.getUuid(), listener);
            } else if (expressionNode instanceof SimpleNameReferenceNode simpleNameReferenceNode) {
                serviceModel.namedListeners.add(simpleNameReferenceNode.name().text());
            } else if (expressionNode instanceof QualifiedNameReferenceNode qualifiedNameReferenceNode) {
                String fullQualifiedName = qualifiedNameReferenceNode.modulePrefix().text() + ":"
                        + qualifiedNameReferenceNode.identifier().text();
                if (!intermediateModel.listeners.containsKey(fullQualifiedName)) {
                    Optional<Symbol> symbol = semanticModel.symbol(qualifiedNameReferenceNode);
                    if (symbol.isPresent() && symbol.get() instanceof VariableSymbol variableSymbol) {
                        TypeSymbol typeSymbol = CommonUtils.getRawType(variableSymbol.typeDescriptor());
                        String typeSignature = CommonUtils.getTypeSignature(typeSymbol,
                                CommonUtils.ModuleInfo.from(typeSymbol.getModule().get().id()));
                        Object icon = resolveArtifactIcon(Optional.of(typeSymbol));
                        Listener listener = new Listener(fullQualifiedName, sortText,
                                getLocation(serviceDeclarationNode.lineRange()),
                                typeSignature, icon,
                                Listener.Kind.IMPORTED, new ArrayList<>());
                        intermediateModel.listeners.put(fullQualifiedName, listener);
                    }
                }
                serviceModel.namedListeners.add(fullQualifiedName);
            }
        }
        serviceDeclarationNode.members().forEach(member -> member.accept(this));
        this.currentServiceModel = null;
        this.isGraphqlService = false;
    }

    @Override
    public void visit(FunctionDefinitionNode functionDefinitionNode) {
        // A method of an object constructed inside a function body (e.g. a `service object {}` returned from a
        // resource) is part of that function, not a member of the enclosing service or a function of its own.
        if (this.currentFunctionModel != null) {
            functionDefinitionNode.functionBody().accept(this);
            return;
        }
        String functionName = functionDefinitionNode.functionName().text().trim();
        this.currentFunctionModel = new IntermediateModel.FunctionModel(functionName);
        if (this.currentServiceModel != null) {
            Optional<Symbol> symbol = this.semanticModel.symbol(functionDefinitionNode);
            if (symbol.isPresent()) {
                MethodSymbol methodSymbol = (MethodSymbol) symbol.get();
                if (this.isGraphqlService) {
                    this.currentFunctionModel.graphqlField =
                            GraphqlFieldResolver.resolve(functionDefinitionNode, methodSymbol);
                }
                if (functionDefinitionNode.kind() == SyntaxKind.RESOURCE_ACCESSOR_DEFINITION) {
                    this.currentFunctionModel.path = CommonUtils.getResourcePathStr(semanticModel,
                            (ResourceMethodSymbol) methodSymbol);
                    this.currentServiceModel.resourceFunctions.add(this.currentFunctionModel);
                } else if (methodSymbol.qualifiers().contains(Qualifier.REMOTE)) {
                    this.currentServiceModel.remoteFunctions.add(this.currentFunctionModel);
                } else {
                    this.currentServiceModel.otherFunctions.put(functionName, this.currentFunctionModel);
                }
            }
        } else if (this.currentClassName != null) {
            this.currentFunctionModel.ownerClass = this.currentClassName;
            intermediateModel.functionModelMap.put(
                    IntermediateModel.methodKey(this.currentClassName, functionName), this.currentFunctionModel);
        } else {
            intermediateModel.functionModelMap.put(functionDefinitionNode.functionName().text(),
                    this.currentFunctionModel);
            this.currentWorkflow = intermediateModel.workflowMap.get(functionName);
        }
        this.currentFunctionModel.location = getLocation(functionDefinitionNode.lineRange());
        if (functionName.equals(DesignModelGenerator.MAIN_FUNCTION_NAME)) {
            Optional<Symbol> symbol = this.semanticModel.symbol(functionDefinitionNode);
            if (symbol.isPresent() && symbol.get() instanceof FunctionSymbol functionSymbol) {
                this.currentFunctionModel.displayName =
                        getDisplayName(functionSymbol.annotAttachments());
            }
        }
        functionDefinitionNode.functionBody().accept(this);
        if (currentServiceClass != null) {
            currentServiceClass.functionModels.add(this.currentFunctionModel);
        }
        this.currentFunctionModel = null;
        this.currentWorkflow = null;
    }

    @Override
    public void visit(FunctionBodyBlockNode functionBodyBlockNode) {
        functionBodyBlockNode.namedWorkerDeclarator()
                .ifPresent(namedWorkerDeclarator -> namedWorkerDeclarator.accept(this));
        for (StatementNode statement : functionBodyBlockNode.statements()) {
            statement.accept(this);
        }
    }

    @Override
    public void visit(DoStatementNode doStatementNode) {
        BlockStatementNode blockStatementNode = doStatementNode.blockStatement();
        blockStatementNode.statements().forEach(statement -> statement.accept(this));
        doStatementNode.onFailClause()
                .ifPresent(onFailClauseNode -> onFailClauseNode.blockStatement()
                        .statements()
                        .forEach(statement -> statement.accept(this)));
    }

    @Override
    public void visit(FunctionCallExpressionNode functionCallExpressionNode) {
        if (functionCallExpressionNode.functionName() instanceof QualifiedNameReferenceNode qualifiedName) {
            handleWorkflowCall(qualifiedName, functionCallExpressionNode);
            functionCallExpressionNode.arguments().forEach(arg -> arg.accept(this));
            return;
        }
        if (this.currentFunctionModel != null) {
            String functionName = functionCallExpressionNode.functionName().toSourceCode().trim();
            this.currentFunctionModel.dependentFuncs.add(functionName);
            recordHelperCall(functionName, false, functionCallExpressionNode);
        }
        functionCallExpressionNode.arguments().forEach(arg -> arg.accept(this));
    }

    private void recordHelperCall(String name, boolean method, Node callNode) {
        int line = callNode.lineRange().startLine().line();
        this.currentFunctionModel.addHelperCall(
                new IntermediateModel.HelperCall(name, method, line, List.copyOf(agentCallGroups)));
    }

    private void handleWorkflowCall(QualifiedNameReferenceNode qualifiedName,
                                    FunctionCallExpressionNode functionCallExpressionNode) {
        if (this.currentFunctionModel == null) {
            return;
        }
        String methodName = qualifiedName.identifier().text();
        boolean isRun = Constants.Workflow.RUN_METHOD_NAME.equals(methodName);
        boolean isSendData = Constants.Workflow.SEND_DATA_METHOD_NAME.equals(methodName);
        if (!isRun && !isSendData) {
            return;
        }
        Optional<Symbol> calleeSymbol = semanticModel.symbol(qualifiedName);
        if (calleeSymbol.isEmpty() || !WorkflowUtil.isWorkflowModule(calleeSymbol.get().getModule())) {
            return;
        }
        SeparatedNodeList<FunctionArgumentNode> arguments = functionCallExpressionNode.arguments();
        if (arguments.isEmpty()) {
            return;
        }
        ExpressionNode workflowArg = getArgExpression(arguments, 0,
                isRun ? RUN_WORKFLOW_FN_ARG : SEND_DATA_WORKFLOW_FN_ARG);
        if (workflowArg == null) {
            return;
        }
        Optional<Symbol> workflowFnSymbol = semanticModel.symbol(workflowArg);
        if (workflowFnSymbol.isEmpty() || workflowFnSymbol.get().getName().isEmpty()) {
            return;
        }
        String workflowName = workflowFnSymbol.get().getName().get();
        Workflow workflow = intermediateModel.workflowMap.get(workflowName);
        if (workflow == null) {
            return;
        }
        if (isRun) {
            this.currentFunctionModel.workflows.add(workflow.getUuid());
            return;
        }
        // workflow:sendData(workflowFn, workflowId, dataName, data): correlate the data name with the
        // matching event declared on the workflow function's events record parameter.
        String eventName = getStringArgValue(arguments, SEND_DATA_NAME_ARG_INDEX, SEND_DATA_NAME_ARG);
        if (eventName != null && workflow.getEvent(eventName).isPresent()) {
            this.currentFunctionModel.addSentEvent(workflow.getUuid(), eventName);
        } else {
            // The data name is either not statically resolvable or does not match any event declared
            // by the workflow function (e.g. the event was renamed); track it as an invalid send
            this.currentFunctionModel.invalidWorkflowSendData.add(workflow.getUuid());
        }
    }

    private ExpressionNode getArgExpression(SeparatedNodeList<FunctionArgumentNode> arguments, int positionalIndex,
                                            String argName) {
        int position = 0;
        for (FunctionArgumentNode argument : arguments) {
            if (argument instanceof PositionalArgumentNode positionalArgumentNode) {
                if (position == positionalIndex) {
                    return positionalArgumentNode.expression();
                }
                position++;
            } else if (argument instanceof NamedArgumentNode namedArgumentNode
                    && namedArgumentNode.argumentName().name().text().equals(argName)) {
                return namedArgumentNode.expression();
            }
        }
        return null;
    }

    private String getStringArgValue(SeparatedNodeList<FunctionArgumentNode> arguments, int positionalIndex,
                                     String argName) {
        ExpressionNode argExpr = getArgExpression(arguments, positionalIndex, argName);
        if (argExpr == null) {
            return null;
        }
        if (argExpr instanceof BasicLiteralNode basicLiteralNode
                && basicLiteralNode.kind() == SyntaxKind.STRING_LITERAL) {
            String literal = basicLiteralNode.literalToken().text();
            return literal.substring(1, literal.length() - 1);
        }
        // Support string constants as event/task names
        Optional<Symbol> symbol = semanticModel.symbol(argExpr);
        if (symbol.isPresent() && symbol.get() instanceof ConstantSymbol constant) {
            Object constValue = constant.constValue();
            if (constValue instanceof ConstantValue constantValue) {
                constValue = constantValue.value();
            }
            if (constValue instanceof String value) {
                return value;
            }
        }
        return null;
    }

    @Override
    public void visit(MethodCallExpressionNode methodCallExpressionNode) {
        if (this.currentFunctionModel != null) {
            String methodName = methodCallExpressionNode.methodName().toSourceCode().trim();
            this.currentFunctionModel.dependentObjFuncs.add(methodName);
            if (SELF.equals(methodCallExpressionNode.expression().toSourceCode().trim())) {
                recordHelperCall(methodName, true, methodCallExpressionNode);
            }
            handleDurableAgentCall(methodCallExpressionNode);
            recordAgentRunningFieldCall(methodCallExpressionNode, methodName);
        }

        if (isAiMethodCall(methodCallExpressionNode.expression())) {
            handleConnectionExpr(methodCallExpressionNode.expression())
                    .ifPresent(connection -> recordAgentCallIfAgent(methodCallExpressionNode, connection));
        }

        methodCallExpressionNode.arguments().forEach(arg -> arg.accept(this));
    }

    private void recordAgentRunningFieldCall(MethodCallExpressionNode methodCallExpressionNode, String methodName) {
        if (!A2A_AGENT_RUNNING_METHODS.contains(methodName)) {
            return;
        }
        if (methodCallExpressionNode.expression() instanceof FieldAccessExpressionNode fieldAccess
                && SELF.equals(fieldAccess.expression().toSourceCode().trim())) {
            this.currentFunctionModel.usedFields.add(fieldAccess.fieldName().toSourceCode().trim());
        } else if (methodCallExpressionNode.expression() instanceof SimpleNameReferenceNode handler) {
            // A handler shared by the services of an agent served over both bindings is a module variable.
            this.currentFunctionModel.usedModuleVariables.add(handler.name().text().strip());
        }
    }

    /**
     * Draws the trigger edge for durable agent driver calls: any method call on a module-level
     * {@code workflow:DurableAgent} variable ({@code agent.run(...)}, {@code agent.sendData(...)},
     * {@code agent.waitForResult(...)}, ...) connects the caller to the agent's overview node,
     * exactly like {@code workflow:run} does for workflow functions.
     *
     * @param methodCallExpressionNode the method call to inspect
     */
    private void handleDurableAgentCall(MethodCallExpressionNode methodCallExpressionNode) {
        Optional<Symbol> targetSymbol = semanticModel.symbol(methodCallExpressionNode.expression());
        if (targetSymbol.isEmpty() || targetSymbol.get().getName().isEmpty()) {
            return;
        }
        Workflow agent = intermediateModel.workflowMap.get(targetSymbol.get().getName().get());
        if (agent == null || !Workflow.KIND_DURABLE_AGENT.equals(agent.getKind())) {
            return;
        }
        // The lookup above is keyed by name alone, so a local variable shadowing a module-level
        // agent hits the same entry. Confirm the call target itself is the agent object, otherwise
        // an unrelated `<name>.run(...)` would draw a trigger edge into the agent.
        if (!WorkflowUtil.isDurableAgentVariable(targetSymbol.get())) {
            return;
        }
        // agent.sendData(id, "channel", data): correlate with the declared event channel so the
        // overview draws the edge into the channel's in-port, like workflow:sendData does.
        String methodName = methodCallExpressionNode.methodName().toSourceCode().trim();
        if (AGENT_SEND_DATA_METHOD.equals(methodName)) {
            String eventName = getStringArgValue(methodCallExpressionNode.arguments(), 1, AGENT_SEND_DATA_NAME_ARG);
            if (eventName != null && agent.getEvent(eventName).isPresent()) {
                this.currentFunctionModel.addSentEvent(agent.getUuid(), eventName);
            } else {
                this.currentFunctionModel.invalidWorkflowSendData.add(agent.getUuid());
            }
            return;
        }
        if (!AGENT_RUN_METHOD.equals(methodName)) {
            // Read-only interactions (getResult/waitForResult/waitForDataResult/...) draw no
            // edge: like regular workflows, only run and data-event sends connect on the overview.
            return;
        }
        this.currentFunctionModel.workflows.add(agent.getUuid());
    }

    @Override
    public void visit(RemoteMethodCallActionNode remoteMethodCallActionNode) {
        handleWorkflowContextCall(remoteMethodCallActionNode);
        handleConnectionExpr(remoteMethodCallActionNode.expression())
                .ifPresent(connection -> recordAgentCallIfAgent(remoteMethodCallActionNode, connection));
        remoteMethodCallActionNode.arguments().forEach(arg -> arg.accept(this));
    }

    private void recordAgentCallIfAgent(Node callNode, Connection connection) {
        if (!ConnectionKind.AGENT.toString().equals(connection.getKind())) {
            return;
        }
        int line = callNode.lineRange().startLine().line();
        this.currentFunctionModel.addAgentCall(new AgentCall(connection.getUuid(), line, List.copyOf(agentCallGroups)));
    }

    private void handleWorkflowContextCall(RemoteMethodCallActionNode remoteMethodCallActionNode) {
        if (this.currentWorkflow == null) {
            return;
        }
        String methodName = remoteMethodCallActionNode.methodName().name().text();
        boolean isCallActivity = Constants.Workflow.CALL_ACTIVITY_METHOD_NAME.equals(methodName);
        boolean isHumanTask = Constants.Workflow.CALL_HUMAN_TASK_METHOD_NAME.equals(methodName);
        if (!isCallActivity && !isHumanTask) {
            return;
        }
        Optional<Symbol> methodSymbol = semanticModel.symbol(remoteMethodCallActionNode);
        if (methodSymbol.isEmpty() || !WorkflowUtil.isWorkflowModule(methodSymbol.get().getModule())) {
            return;
        }
        SeparatedNodeList<FunctionArgumentNode> arguments = remoteMethodCallActionNode.arguments();
        if (isHumanTask) {
            String taskName = getStringArgValue(arguments, 0, HUMAN_TASK_NAME_ARG);
            this.currentWorkflow.addHumanTask(new Workflow.HumanTask(
                    taskName != null ? taskName : Constants.Workflow.HUMAN_TASK_LABEL,
                    getLocation(remoteMethodCallActionNode.lineRange())));
            return;
        }
        // ctx->callActivity(activityFn, ...): resolve the activity function referenced by the first argument
        ExpressionNode activityArg = getArgExpression(arguments, 0, CALL_ACTIVITY_FN_ARG);
        if (activityArg == null) {
            return;
        }
        Optional<Symbol> activityFnSymbol = semanticModel.symbol(activityArg);
        if (activityFnSymbol.isEmpty() || activityFnSymbol.get().getName().isEmpty()) {
            return;
        }
        String activityName = activityFnSymbol.get().getName().get();
        // Builtin activities are keyed by their qualified name so that a user-defined activity
        // sharing the same function name gets its own Activity entry
        boolean isBuiltin = isBuiltinActivityModule(activityFnSymbol.get());
        String activityKey = isBuiltin
                ? Constants.Workflow.ACTIVITY_MODULE + ":" + activityName : activityName;
        Activity activity = intermediateModel.activityMap.get(activityKey);
        if (activity == null && isBuiltin) {
            LineRange lineRange = remoteMethodCallActionNode.lineRange();
            activity = new Activity(BUILTIN_ACTIVITY_LABELS.getOrDefault(activityName, activityName),
                    lineRange.fileName() + lineRange.startLine().line(), getLocation(lineRange));
            intermediateModel.activityMap.put(activityKey, activity);
            intermediateModel.uuidToActivityMap.put(activity.getUuid(), activity);
        }
        if (activity != null) {
            this.currentWorkflow.addActivity(activity.getUuid());
            activity.addAttachedWorkflow(this.currentWorkflow.getUuid());
            // Connections can be passed to the activity as arguments,
            // e.g. ctx->callActivity(fetchStatus, {"apiClient": httpClient}) or {httpClient}
            Activity resolvedActivity = activity;
            ExpressionNode argsExpr = getArgExpression(arguments, 1, CALL_ACTIVITY_ARGS_ARG);
            if (argsExpr instanceof MappingConstructorExpressionNode mappingConstructor) {
                for (Node field : mappingConstructor.fields()) {
                    if (field instanceof SpecificFieldNode specificFieldNode) {
                        // Shorthand fields ({httpClient}) carry the reference in the field name
                        Node valueNode = specificFieldNode.valueExpr().map(expr -> (Node) expr)
                                .orElse(specificFieldNode.fieldName());
                        resolveConnection(valueNode)
                                .ifPresent(connection -> resolvedActivity.addConnection(connection.getUuid()));
                    }
                }
            }
        }
    }

    private Optional<Connection> resolveConnection(Node node) {
        Optional<Symbol> symbol = semanticModel.symbol(node);
        if (symbol.isEmpty() || symbol.get().getLocation().isEmpty()) {
            return Optional.empty();
        }
        String hashCode = String.valueOf(symbol.get().getLocation().get().hashCode());
        if (!intermediateModel.connectionMap.containsKey(hashCode)) {
            connectionFinder.findConnection(symbol.get(), new ArrayList<>());
        }
        return Optional.ofNullable(intermediateModel.connectionMap.get(hashCode));
    }

    private boolean isBuiltinActivityModule(Symbol symbol) {
        return symbol.getModule().isPresent()
                && Constants.Workflow.WORKFLOW_ORG.equals(symbol.getModule().get().id().orgName())
                && Constants.Workflow.ACTIVITY_MODULE.equals(symbol.getModule().get().id().moduleName());
    }

    @Override
    public void visit(ClientResourceAccessActionNode clientResourceAccessActionNode) {
        handleConnectionExpr(clientResourceAccessActionNode.expression());
        clientResourceAccessActionNode.arguments().ifPresent(parenthesizedArgList -> parenthesizedArgList.arguments()
                .forEach(expr -> expr.accept(this)));
    }

    private Optional<Connection> handleConnectionExpr(ExpressionNode expressionNode) {
        if (this.currentFunctionModel == null) {
            return Optional.empty();
        }
        Connection connection = null;
        if (expressionNode instanceof FieldAccessExpressionNode fieldAccessExpressionNode) {
            NameReferenceNode fieldName = fieldAccessExpressionNode.fieldName();
            Optional<Symbol> fieldNameSymbol = semanticModel.symbol(fieldName);
            if (fieldNameSymbol.isPresent()) {
                connectionFinder.findConnection(fieldNameSymbol.get(), new ArrayList<>());
                String hashCode = String.valueOf(fieldNameSymbol.get().getLocation().get().hashCode());
                if (intermediateModel.connectionMap.containsKey(hashCode)) {
                    connection = intermediateModel.connectionMap.get(hashCode);
                    this.currentFunctionModel.connections.add(connection.getUuid());
                }
            }
        } else {
            Optional<Symbol> symbol = this.semanticModel.symbol(expressionNode);
            if (symbol.isPresent()) {
                String symbolHash = String.valueOf(symbol.get().getLocation().hashCode());
                if (intermediateModel.connectionMap.containsKey(symbolHash)) {
                    connection = intermediateModel.connectionMap.get(symbolHash);
                    this.currentFunctionModel.connections.add(connection.getUuid());
                } else {
                    connectionFinder.findConnection(symbol.get(), new ArrayList<>());
                    String hashCode = String.valueOf(symbol.get().getLocation().get().hashCode());
                    if (intermediateModel.connectionMap.containsKey(hashCode)) {
                        connection = intermediateModel.connectionMap.get(hashCode);
                        this.currentFunctionModel.connections.add(connection.getUuid());
                    }
                }
            }
        }
        return Optional.ofNullable(connection);
    }

    @Override
    public void visit(ReturnStatementNode returnStatementNode) {
        returnStatementNode.expression().ifPresent(expr -> expr.accept(this));
    }

    @Override
    public void visit(IfElseStatementNode ifElseStatementNode) {
        // Every branch of an if/else-if/else chain shares one group id (the outermost statement's
        // line range), so agent calls in different branches are recognised as alternatives.
        String chainId = String.valueOf(ifElseStatementNode.lineRange().hashCode());
        ifElseStatementNode.condition().accept(this);
        visitIfChainBranch(ifElseStatementNode.condition().toSourceCode().strip(), chainId,
                ifElseStatementNode.ifBody());
        ifElseStatementNode.elseBody().ifPresent(elseBody -> analyzeElseChain(elseBody, chainId));
    }

    private void visitIfChainBranch(String label, String chainId, BlockStatementNode body) {
        visitInAgentCallGroup(new AgentCall.Group("if", chainId, label), body.statements());
    }

    private void visitInAgentCallGroup(AgentCall.Group group, NodeList<StatementNode> statements) {
        this.agentCallGroups.addLast(group);
        statements.forEach(statement -> statement.accept(this));
        this.agentCallGroups.removeLast();
    }

    private void analyzeElseChain(Node elseBody, String chainId) {
        switch (elseBody) {
            case ElseBlockNode elseBlockNode -> analyzeElseChain(elseBlockNode.elseBody(), chainId);
            case IfElseStatementNode nestedIf -> {
                nestedIf.condition().accept(this);
                visitIfChainBranch(nestedIf.condition().toSourceCode().strip(), chainId, nestedIf.ifBody());
                nestedIf.elseBody().ifPresent(inner -> analyzeElseChain(inner, chainId));
            }
            case BlockStatementNode blockStatementNode -> visitIfChainBranch("else", chainId, blockStatementNode);
            // Grammar allows only the two cases above; this is belt-and-suspenders for an error-recovery tree
            // mid-edit. Fall back to a plain visit rather than throwing, as the pre-existing code did.
            default -> elseBody.accept(this);
        }
    }

    @Override
    public void visit(ImplicitNewExpressionNode implicitNewExpressionNode) {
        implicitNewExpressionNode.parenthesizedArgList()
                .ifPresent(parenthesizedArgList -> parenthesizedArgList.arguments()
                        .forEach(expr -> expr.accept(this)));
        if (currentFunctionModel != null) {
            semanticModel.symbol(implicitNewExpressionNode).ifPresent(symbol -> {
                if (symbol instanceof ClassSymbol classSymbol) {
                    classSymbol.getName().ifPresent(name -> currentFunctionModel.usedClasses.add(name));
                }
            });
        }
    }

    @Override
    public void visit(ExplicitNewExpressionNode explicitNewExpressionNode) {
        explicitNewExpressionNode.parenthesizedArgList().arguments().forEach(expr -> expr.accept(this));
        if (currentFunctionModel != null) {
            currentFunctionModel.usedClasses.add(explicitNewExpressionNode.typeDescriptor().toSourceCode().trim());
        }
    }

    @Override
    public void visit(TemplateExpressionNode templateExpressionNode) {
        templateExpressionNode.content().forEach(expr -> expr.accept(this));
    }

    @Override
    public void visit(VariableDeclarationNode variableDeclarationNode) {
        variableDeclarationNode.initializer().ifPresent(expr -> expr.accept(this));
    }

    @Override
    public void visit(ListenerDeclarationNode listenerDeclarationNode) {
        List<Listener.KeyValue> arguments = new ArrayList<>();
        Optional<TypeSymbol> typeSymbol;
        String typeName;
        Node initializer = listenerDeclarationNode.initializer();

        if (listenerDeclarationNode.typeDescriptor().isPresent()) {
            // If explicit type descriptor is present, use it to get the type symbol and name
            Optional<Symbol> symbol = semanticModel.symbol(listenerDeclarationNode.typeDescriptor().get());
            typeSymbol = symbol.filter(s -> s instanceof TypeSymbol).map(s -> (TypeSymbol) s);
            typeName = listenerDeclarationNode.typeDescriptor().get().toSourceCode().strip();
        } else if (initializer instanceof ExplicitNewExpressionNode explicitNewExpressionNode) {
            // If inferred type from explicit new expression
            Optional<Symbol> symbol = semanticModel.symbol(explicitNewExpressionNode.typeDescriptor());
            typeSymbol = symbol.filter(s -> s instanceof TypeSymbol).map(s -> (TypeSymbol) s);
            typeName = explicitNewExpressionNode.typeDescriptor().toSourceCode().strip();
        } else {
            // Fallback to getting the type from the initializer expression
            typeSymbol = semanticModel.typeOf(initializer);
            typeName = typeSymbol.map(TypeSymbol::signature).orElse("");
        }

        if (initializer instanceof NewExpressionNode newExpressionNode) {
            if (typeSymbol.isPresent()) {
                TypeSymbol rawType = CommonUtils.getRawType(typeSymbol.get());
                if (rawType instanceof ClassSymbol classSymbol) {
                    arguments = getInitMethodParamNames(classSymbol, connectionFinder.getArgList(newExpressionNode));
                }
            }
        }

        Object icon = resolveArtifactIcon(typeSymbol.map(symbol -> (Symbol) symbol));
        LineRange lineRange = listenerDeclarationNode.lineRange();
        String sortText = lineRange.fileName() + lineRange.startLine().line();

        this.intermediateModel.listeners.put(listenerDeclarationNode.variableName().text(),
                new Listener(listenerDeclarationNode.variableName().text(), sortText,
                        getLocation(listenerDeclarationNode.lineRange()),
                        declaredModuleType(typeName, typeSymbol),
                        icon, Listener.Kind.NAMED, arguments, true));
    }

    /**
     * Names a listener type after the module that declares it, so a module imported under another prefix, as in
     * {@code import ballerina/a2a as a2a2;}, still gives the service type {@code a2a:Service}.
     */
    private static String declaredModuleType(String typeName, Optional<TypeSymbol> typeSymbol) {
        int separator = typeName.indexOf(':');
        Optional<ModuleSymbol> module = typeSymbol.flatMap(TypeSymbol::getModule);
        if (separator < 0 || separator != typeName.lastIndexOf(':') || module.isEmpty()) {
            return typeName;
        }
        String moduleName = module.get().id().moduleName();
        return moduleName.substring(moduleName.lastIndexOf('.') + 1) + typeName.substring(separator);
    }

    @Override
    public void visit(ModuleVariableDeclarationNode moduleVariableDeclarationNode) {
        moduleVariableDeclarationNode.initializer().ifPresent(expr -> expr.accept(this));
        recordModuleHandler(moduleVariableDeclarationNode);
        Optional<Symbol> symbol = this.semanticModel.symbol(moduleVariableDeclarationNode);
        if (symbol.isPresent()) {
            io.ballerina.tools.diagnostics.Location location = symbol.get().getLocation().get();
            String hashCode = String.valueOf(location.hashCode());
            if (this.intermediateModel.connectionMap.containsKey(hashCode)) {
                Connection connection = this.intermediateModel.connectionMap.get(hashCode);
                connection.setLocation(getLocation(moduleVariableDeclarationNode.lineRange()));
                TypeSymbol rawType = CommonUtils.getRawType(((VariableSymbol) symbol.get()).typeDescriptor());
                if (rawType instanceof ClassSymbol) {
                    Optional<ExpressionNode> initializer = moduleVariableDeclarationNode.initializer();
                    if (initializer.isEmpty()) {
                        return;
                    }
                    ExpressionNode expressionNode = initializer.get();
                    if (expressionNode instanceof CheckExpressionNode checkExpressionNode) {
                        expressionNode = checkExpressionNode.expression();
                    }
                    if (expressionNode instanceof NewExpressionNode newExpressionNode) {
                        SeparatedNodeList<FunctionArgumentNode> argList =
                                connectionFinder.getArgList(newExpressionNode);
                        connectionFinder.extractAgentConfig(connection, argList, rawType);
                        List<ExpressionNode> argExprs = connectionFinder.getInitMethodArgExprs(argList);
                        for (ExpressionNode argExpr : argExprs) {
                            connectionFinder.handleInitMethodArgs(connection, argExpr);
                        }
                    }
                }
            }
        }
    }

    /**
     * Records the initializer of a module-level variable that is an {@code a2a:DefaultHandler}, visiting it as the
     * initializer of a service field is visited, so the executor it creates is found.
     */
    private void recordModuleHandler(ModuleVariableDeclarationNode moduleVariableDeclarationNode) {
        Optional<ExpressionNode> initializer = moduleVariableDeclarationNode.initializer();
        if (initializer.isEmpty() || currentFunctionModel != null
                || !(moduleVariableDeclarationNode.typedBindingPattern().bindingPattern()
                instanceof CaptureBindingPatternNode capture)
                || !isA2aDefaultHandler(moduleVariableDeclarationNode)) {
            return;
        }
        String name = capture.variableName().text().strip();
        IntermediateModel.FunctionModel handlerInitializer = new IntermediateModel.FunctionModel(name);
        currentFunctionModel = handlerInitializer;
        initializer.get().accept(this);
        currentFunctionModel = null;
        intermediateModel.moduleHandlerInitializers.put(name, handlerInitializer);
    }

    private boolean isA2aDefaultHandler(ModuleVariableDeclarationNode moduleVariableDeclarationNode) {
        Optional<Symbol> symbol = semanticModel.symbol(moduleVariableDeclarationNode);
        if (symbol.isEmpty() || !(symbol.get() instanceof VariableSymbol variable)) {
            return false;
        }
        TypeSymbol raw = CommonUtils.getRawType(variable.typeDescriptor());
        return raw instanceof ClassSymbol classSymbol && classSymbol.nameEquals("DefaultHandler")
                && classSymbol.getModule().map(module -> "a2a".equals(module.id().moduleName())).orElse(false);
    }

    @Override
    public void visit(AssignmentStatementNode assignmentStatementNode) {
        assignmentStatementNode.expression().accept(this);
    }

    @Override
    public void visit(CompoundAssignmentStatementNode compoundAssignmentStatementNode) {
        compoundAssignmentStatementNode.rhsExpression().accept(this);
        compoundAssignmentStatementNode.lhsExpression().accept(this);
    }

    @Override
    public void visit(BlockStatementNode blockStatementNode) {
        blockStatementNode.statements().forEach(statement -> statement.accept(this));
    }

    @Override
    public void visit(FailStatementNode failStatementNode) {
        failStatementNode.expression().accept(this);
    }

    @Override
    public void visit(ExpressionStatementNode expressionStatementNode) {
        expressionStatementNode.expression().accept(this);
    }

    @Override
    public void visit(WhileStatementNode whileStatementNode) {
        whileStatementNode.condition().accept(this);
        visitLoopBody("while", whileStatementNode.lineRange(), whileStatementNode.condition().toSourceCode().strip(),
                whileStatementNode.whileBody());
        whileStatementNode.onFailClause().ifPresent(onFailClauseNode -> onFailClauseNode.blockStatement()
                .statements().forEach(statement -> statement.accept(this)));
    }

    private void visitLoopBody(String kind, LineRange loopRange, String label, BlockStatementNode body) {
        String id = String.valueOf(loopRange.hashCode());
        visitInAgentCallGroup(new AgentCall.Group(kind, id, label), body.statements());
    }

    @Override
    public void visit(PanicStatementNode panicStatementNode) {
        panicStatementNode.expression().accept(this);
    }

    @Override
    public void visit(CheckExpressionNode checkExpressionNode) {
        checkExpressionNode.expression().accept(this);
    }

    @Override
    public void visit(StartActionNode startActionNode) {
        startActionNode.expression().accept(this);
    }

    @Override
    public void visit(LockStatementNode lockStatementNode) {
        lockStatementNode.blockStatement().statements().forEach(statement -> statement.accept(this));
    }

    @Override
    public void visit(ForkStatementNode forkStatementNode) {
        forkStatementNode.namedWorkerDeclarations().forEach(namedWorkerDeclaration -> {
            namedWorkerDeclaration.accept(this);
        });
    }

    @Override
    public void visit(NamedWorkerDeclarationNode namedWorkerDeclarationNode) {
        // A worker's enclosing construct is either a `fork { }` block or, for a bare function-level
        // worker, the NamedWorkerDeclarator; both read as "fork" (parallel) on the overview.
        LineRange idRange = switch (namedWorkerDeclarationNode.parent()) {
            case ForkStatementNode forkStatementNode -> forkStatementNode.lineRange();
            case NamedWorkerDeclarator namedWorkerDeclarator -> namedWorkerDeclarator.lineRange();
            default -> namedWorkerDeclarationNode.lineRange();
        };
        String id = String.valueOf(idRange.hashCode());
        visitInAgentCallGroup(new AgentCall.Group("fork", id, namedWorkerDeclarationNode.workerName().text()),
                namedWorkerDeclarationNode.workerBody().statements());
        namedWorkerDeclarationNode.onFailClause().ifPresent(onFailClauseNode -> onFailClauseNode.blockStatement()
                .statements().forEach(statement -> statement.accept(this)));
    }

    @Override
    public void visit(TransactionStatementNode transactionStatementNode) {
        transactionStatementNode.blockStatement().statements().forEach(statement -> statement.accept(this));
        transactionStatementNode.onFailClause().ifPresent(onFailClauseNode -> onFailClauseNode.blockStatement()
                .statements().forEach(statement -> statement.accept(this)));
    }

    @Override
    public void visit(ForEachStatementNode forEachStatementNode) {
        forEachStatementNode.actionOrExpressionNode().accept(this);
        String label = forEachStatementNode.typedBindingPattern().bindingPattern().toSourceCode().strip() + " in "
                + forEachStatementNode.actionOrExpressionNode().toSourceCode().strip();
        visitLoopBody("foreach", forEachStatementNode.lineRange(), label, forEachStatementNode.blockStatement());
    }

    @Override
    public void visit(RollbackStatementNode rollbackStatementNode) {
        rollbackStatementNode.expression().ifPresent(expr -> expr.accept(this));
    }

    @Override
    public void visit(RetryStatementNode retryStatementNode) {
        retryStatementNode.retryBody().accept(this);
        retryStatementNode.onFailClause().ifPresent(onFailClauseNode -> onFailClauseNode.blockStatement()
                .statements().forEach(statement -> statement.accept(this)));
    }

    @Override
    public void visit(MatchStatementNode matchStatementNode) {
        matchStatementNode.condition().accept(this);
        String id = String.valueOf(matchStatementNode.lineRange().hashCode());
        matchStatementNode.matchClauses().forEach(matchClause -> {
            String label = matchClause.matchPatterns().stream()
                    .map(pattern -> pattern.toSourceCode().strip())
                    .collect(Collectors.joining("|"));
            if (matchClause.matchGuard().isPresent()) {
                label += " " + matchClause.matchGuard().get().toSourceCode().strip();
            }
            visitInAgentCallGroup(new AgentCall.Group("match", id, label), matchClause.blockStatement().statements());
        });
        matchStatementNode.onFailClause().ifPresent(onFailClauseNode -> onFailClauseNode.blockStatement()
                .statements().forEach(statement -> statement.accept(this)));
    }

    @Override
    public void visit(MappingConstructorExpressionNode mappingConstructorExpressionNode) {
        mappingConstructorExpressionNode.fields().forEach(field -> field.accept(this));
    }

    @Override
    public void visit(ListConstructorExpressionNode listConstructorExpressionNode) {
        listConstructorExpressionNode.expressions().forEach(expr -> expr.accept(this));
    }

    private String getDisplayName(List<AnnotationAttachmentSymbol> annotationAttachmentSymbols) {
        return annotationAttachmentSymbols
                .stream()
                .filter(annotationAttachmentSymbol -> {
                    AnnotationSymbol annotationSymbol = annotationAttachmentSymbol.typeDescriptor();
                    if (annotationSymbol.getName().isPresent()) {
                        return annotationSymbol.getName().get().equals("display");
                    }
                    return false;
                })
                .findAny()
                .map(annotationAttachmentSymbol -> annotationAttachmentSymbol
                        .attachmentValue()
                        .map(ConstantValue::value))
                .flatMap(v -> ((Optional<?>) v))
                .map(m -> ((Map<?, ?>) m).get("label"))
                .map(v -> ((ConstantValue) v).value().toString())
                .orElse(null);
    }

    public Location getLocation(LineRange lineRange) {
        Path filePath = rootPath.resolve(lineRange.fileName());
        return new Location(filePath.toAbsolutePath().toString(), lineRange.startLine(),
                lineRange.endLine());
    }

    private List<Listener.KeyValue> getInitMethodParamNames(ClassSymbol classSymbol,
                                                            SeparatedNodeList<FunctionArgumentNode> argumentNodes) {
        Optional<MethodSymbol> methodSymbol = classSymbol.initMethod();
        List<Listener.KeyValue> keyValues = new ArrayList<>();
        if (methodSymbol.isPresent()) {
            FunctionTypeSymbol functionTypeSymbol = methodSymbol.get().typeDescriptor();
            List<ParameterSymbol> parameterSymbols = functionTypeSymbol.params().get();
            for (int argIdx = 0; argIdx < argumentNodes.size() && argIdx < parameterSymbols.size(); argIdx++) {
                Node argument = argumentNodes.get(argIdx);
                if (argument == null) {
                    return Collections.emptyList();
                }
                SyntaxKind argKind = argument.kind();
                if (argKind == SyntaxKind.NAMED_ARG) {
                    argument = ((NamedArgumentNode) argument).expression();
                } else if (argKind == SyntaxKind.POSITIONAL_ARG) {
                    argument = ((PositionalArgumentNode) argument).expression();
                } else {
                    return Collections.emptyList();
                }
                ParameterSymbol parameterSymbol = parameterSymbols.get(argIdx);
                String paramName = parameterSymbol.getName().orElse("");
                keyValues.add(new Listener.KeyValue(paramName, argument.toSourceCode()));
            }
        }
        return keyValues;
    }

    private boolean isAiMethodCall(ExpressionNode expressionNode) {

        if (expressionNode instanceof FieldAccessExpressionNode fieldAccessExpressionNode) {
            // Check if agent is defined at service scope
            if (fieldAccessExpressionNode.expression().toSourceCode().trim().equals(SELF)) {
                NameReferenceNode fieldName = fieldAccessExpressionNode.fieldName();
                Optional<Symbol> fieldSymbol = semanticModel.symbol(fieldName);

                if (fieldSymbol.isPresent() && fieldSymbol.get() instanceof ClassFieldSymbol classFieldSymbol) {
                    TypeSymbol rawType = CommonUtils.getRawType(classFieldSymbol.typeDescriptor());
                    if (rawType instanceof ObjectTypeSymbol objectTypeSymbol) {
                        return CommonUtils.isHiddenAiClass(objectTypeSymbol);
                    }
                }
            }
        }

        Optional<Symbol> symbol = semanticModel.symbol(expressionNode);
        if (symbol.isPresent() && symbol.get() instanceof VariableSymbol variableSymbol) {
            TypeSymbol rawType = CommonUtils.getRawType(variableSymbol.typeDescriptor());
            if (rawType instanceof ObjectTypeSymbol objectTypeSymbol) {
                return CommonUtils.isHiddenAiClass(objectTypeSymbol);
            }
        }

        return false;
    }

    private Object resolveArtifactIcon(Optional<Symbol> symbol) {
        return symbol.flatMap(Symbol::getModule).<Object>map(module -> {
            ModuleInfo moduleInfo = ModuleInfo.from(module.id());
            String fallback = CommonUtils.generateIcon(module.id());
            LibraryMetadataReader reader = LibraryMetadataReader.getInstance();
            return reader.getArtifactInfo(moduleInfo)
                    .<Object>map(info -> ArtifactIcon.from(fallback, null, info))
                    .orElse(fallback);
        }).orElse("");
    }
}
