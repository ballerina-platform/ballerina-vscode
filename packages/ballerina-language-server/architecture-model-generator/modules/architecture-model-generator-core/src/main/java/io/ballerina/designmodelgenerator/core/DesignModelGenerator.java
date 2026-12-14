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

import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.ClassSymbol;
import io.ballerina.compiler.api.symbols.FunctionSymbol;
import io.ballerina.compiler.api.symbols.FutureTypeSymbol;
import io.ballerina.compiler.api.symbols.ObjectTypeSymbol;
import io.ballerina.compiler.api.symbols.ParameterSymbol;
import io.ballerina.compiler.api.symbols.Qualifier;
import io.ballerina.compiler.api.symbols.RecordTypeSymbol;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.compiler.api.symbols.TypeSymbol;
import io.ballerina.compiler.api.symbols.VariableSymbol;
import io.ballerina.compiler.syntax.tree.BasicLiteralNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.FunctionDefinitionNode;
import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.ModuleMemberDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.ModuleVariableDeclarationNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NonTerminalNode;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.designmodelgenerator.core.model.Activity;
import io.ballerina.designmodelgenerator.core.model.AgentCall;
import io.ballerina.designmodelgenerator.core.model.Automation;
import io.ballerina.designmodelgenerator.core.model.Connection;
import io.ballerina.designmodelgenerator.core.model.ConnectionKind;
import io.ballerina.designmodelgenerator.core.model.DesignModel;
import io.ballerina.designmodelgenerator.core.model.Function;
import io.ballerina.designmodelgenerator.core.model.Listener;
import io.ballerina.designmodelgenerator.core.model.Location;
import io.ballerina.designmodelgenerator.core.model.ResourceFunction;
import io.ballerina.designmodelgenerator.core.model.Service;
import io.ballerina.designmodelgenerator.core.model.Workflow;
import io.ballerina.flowmodelgenerator.core.utils.WorkflowUtil;
import io.ballerina.modelgenerator.commons.PackageUtil;
import io.ballerina.projects.Document;
import io.ballerina.projects.Module;
import io.ballerina.projects.Package;
import io.ballerina.tools.text.LineRange;

import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Consumer;

import static io.ballerina.modelgenerator.commons.CommonUtils.CONNECTOR_TYPE;
import static io.ballerina.modelgenerator.commons.CommonUtils.PERSIST;
import static io.ballerina.modelgenerator.commons.CommonUtils.PERSIST_MODEL_FILE;
import static io.ballerina.modelgenerator.commons.CommonUtils.getPersistDatabaseIcon;
import static io.ballerina.modelgenerator.commons.CommonUtils.getPersistModelFilePath;
import static io.ballerina.modelgenerator.commons.CommonUtils.isPersistClient;

/**
 * Generate the design model for the default package.
 *
 * @since 1.0.0
 */
public class DesignModelGenerator {

    private static final Set<String> NO_APPROVAL = Set.of("()", "NoApproval");

    private final SemanticModel semanticModel;
    private final Module defaultModule;
    private final Path rootPath;
    public static final String MAIN_FUNCTION_NAME = "main";
    private static final String AUTOMATION = "automation";
    private static final String SERVICE = "Service";
    private static final String DURABLE_AGENT_CLASS_NAME = "DurableAgent";
    private final Map<String, ModulePartNode> documentMap;

    public DesignModelGenerator(Package ballerinaPackage) {
        this.defaultModule = ballerinaPackage.getDefaultModule();
        this.semanticModel =
                PackageUtil.getCompilation(ballerinaPackage).getSemanticModel(this.defaultModule.moduleId());
        this.rootPath = ballerinaPackage.project().sourceRoot();
        this.documentMap = new HashMap<>();
        this.defaultModule.documentIds().forEach(documentId -> {
            Document document = this.defaultModule.document(documentId);
            documentMap.put(document.name(), document.syntaxTree().rootNode());
        });
    }

    public DesignModel generate() {
        IntermediateModel intermediateModel = new IntermediateModel();
        this.populateModuleLevelConnections(intermediateModel);
        this.populateModuleLevelActivities(intermediateModel);
        this.populateModuleLevelWorkflows(intermediateModel);
        ConnectionFinder connectionFinder = new ConnectionFinder(semanticModel, rootPath, documentMap,
                intermediateModel);
        this.defaultModule.documentIds().forEach(d -> {
            ModulePartNode rootNode = this.defaultModule.document(d).syntaxTree().rootNode();
            CodeAnalyzer codeAnalyzer = new CodeAnalyzer(semanticModel, intermediateModel, rootPath, connectionFinder);
            codeAnalyzer.visit(rootNode);
        });

        DesignModel.DesignModelBuilder builder = new DesignModel.DesignModelBuilder();

        if (intermediateModel.functionModelMap.containsKey(MAIN_FUNCTION_NAME)) {
            IntermediateModel.FunctionModel main = intermediateModel.functionModelMap.get(MAIN_FUNCTION_NAME);
            foldToolFunctionsFromConnections(intermediateModel, main);
            buildConnectionAndWorkflowGraph(intermediateModel, main, null);
            Automation automation = new Automation(AUTOMATION, main.displayName, "Z", main.location,
                    main.allDependentConnections.stream().toList(),
                    main.allDependentWorkflows.stream().toList(),
                    expandedAgentCalls(intermediateModel, main, null));
            for (String workflowUuid : main.allDependentWorkflows) {
                Workflow workflow = intermediateModel.uuidToWorkflowMap.get(workflowUuid);
                if (workflow != null) {
                    workflow.addAttachedFunction(automation.getUuid());
                }
            }
            attachSendDataEdges(intermediateModel, main.allDependentWorkflowSendData, automation.getUuid(), true);
            attachInvalidSendDataEdges(intermediateModel, main.allDependentInvalidWorkflowSendData,
                    automation.getUuid(), true);
            builder.setAutomation(automation);
        }

        for (Map.Entry<String, IntermediateModel.ServiceModel> serviceEntry :
                intermediateModel.serviceModelMap.entrySet()) {
            IntermediateModel.ServiceModel serviceModel = serviceEntry.getValue();
            Set<String> connections = new HashSet<>();
            Set<String> workflows = new HashSet<>();
            Map<String, Set<String>> serviceSendData = new HashMap<>();
            Set<String> serviceInvalidSendData = new HashSet<>();
            List<Function> functions = new ArrayList<>();
            serviceModel.otherFunctions.values().forEach(otherFunction -> {
                analyzeServiceFunction(intermediateModel, otherFunction, serviceModel, connections, workflows,
                        serviceSendData, serviceInvalidSendData);
                functions.add(new Function(otherFunction.name, otherFunction.location,
                        otherFunction.allDependentConnections, otherFunction.allDependentWorkflows,
                        otherFunction.allDependentWorkflowSendData,
                        otherFunction.allDependentInvalidWorkflowSendData,
                        expandedAgentCalls(intermediateModel, otherFunction, serviceModel),
                        otherFunction.graphqlField));
            });

            List<Function> remoteFunctions = new ArrayList<>();
            serviceRemoteFunctions(intermediateModel, serviceModel).forEach(remoteFunction -> {
                analyzeServiceFunction(intermediateModel, remoteFunction, serviceModel, connections, workflows,
                        serviceSendData, serviceInvalidSendData);
                remoteFunctions.add(new Function(remoteFunction.name, remoteFunction.location,
                        remoteFunction.allDependentConnections, remoteFunction.allDependentWorkflows,
                        remoteFunction.allDependentWorkflowSendData,
                        remoteFunction.allDependentInvalidWorkflowSendData,
                        expandedAgentCalls(intermediateModel, remoteFunction, serviceModel),
                        remoteFunction.graphqlField));
            });

            List<ResourceFunction> resourceFunctions = new ArrayList<>();
            serviceModel.resourceFunctions.forEach(resourceFunction -> {
                analyzeServiceFunction(intermediateModel, resourceFunction, serviceModel, connections, workflows,
                        serviceSendData, serviceInvalidSendData);
                resourceFunctions.add(new ResourceFunction(resourceFunction.name, resourceFunction.path,
                        resourceFunction.location, resourceFunction.allDependentConnections,
                        resourceFunction.allDependentWorkflows, resourceFunction.allDependentWorkflowSendData,
                        resourceFunction.allDependentInvalidWorkflowSendData,
                        expandedAgentCalls(intermediateModel, resourceFunction, serviceModel),
                        resourceFunction.graphqlField));
            });
            List<Listener> allAttachedListeners = serviceModel.anonListeners;
            for (String listener : serviceModel.namedListeners) {
                allAttachedListeners.add(intermediateModel.listeners.get(listener));
            }

            Service service = new Service(serviceModel.displayName, serviceModel.absolutePath, serviceModel.location,
                    serviceModel.sortText,
                    connections.stream().toList(), functions, remoteFunctions, resourceFunctions,
                    workflows.stream().toList());
            for (String workflowUuid : workflows) {
                Workflow workflow = intermediateModel.uuidToWorkflowMap.get(workflowUuid);
                if (workflow != null) {
                    workflow.addAttachedService(service.getUuid());
                }
            }
            attachSendDataEdges(intermediateModel, serviceSendData, service.getUuid(), false);
            attachInvalidSendDataEdges(intermediateModel, serviceInvalidSendData, service.getUuid(), false);
            int size = allAttachedListeners.size();
            if (size > 0) {
                Listener listener = allAttachedListeners.get(0);
                service.setIcon(listener.getIcon());
                service.setType(serviceModel.serviceType != null ? serviceModel.serviceType
                        : getServiceType(listener.getType()));
                for (int i = 0; i < size; i++) {
                    listener = allAttachedListeners.get(i);
                    listener.getAttachedServices().add(service.getUuid());
                    service.addAttachedListener(listener.getUuid());
                }
            }
            builder.addService(service);
        }

        // Resolve the connections used by each activity function
        for (Map.Entry<String, Activity> activityEntry : intermediateModel.activityMap.entrySet()) {
            IntermediateModel.FunctionModel functionModel =
                    intermediateModel.functionModelMap.get(activityEntry.getKey());
            if (functionModel != null) {
                buildConnectionAndWorkflowGraph(intermediateModel, functionModel, null);
                functionModel.allDependentConnections.forEach(activityEntry.getValue()::addConnection);
            }
        }

        linkAgentToolTargets(intermediateModel);

        return builder
                .setListeners(intermediateModel.listeners.values().stream().toList())
                .setConnections(intermediateModel.connectionMap.values().stream().toList())
                .setWorkflows(intermediateModel.workflowMap.values().stream().toList())
                .setActivities(intermediateModel.activityMap.values().stream().toList())
                .build();
    }

    // A function's agent calls in source order, each helper call replaced by the helper's own calls at the call
    // site, under the caller's constructs. A helper's own list is expanded once and memoized for the rest of
    // that entry point's expansion, so a helper called more than once from the same entry point is walked once.
    private List<AgentCall> expandedAgentCalls(IntermediateModel intermediateModel,
                                               IntermediateModel.FunctionModel functionModel,
                                               IntermediateModel.ServiceModel serviceModel) {
        return expandAgentCalls(intermediateModel, functionModel, serviceModel, new HashSet<>(), new HashMap<>());
    }

    private List<AgentCall> expandAgentCalls(IntermediateModel intermediateModel,
                                             IntermediateModel.FunctionModel functionModel,
                                             IntermediateModel.ServiceModel serviceModel,
                                             Set<IntermediateModel.FunctionModel> walking,
                                             Map<IntermediateModel.FunctionModel, List<AgentCall>> expanded) {
        if (expanded.containsKey(functionModel)) {
            return expanded.get(functionModel);
        }
        walking.add(functionModel);
        List<AgentCall> calls = new ArrayList<>(functionModel.agentCalls);
        for (IntermediateModel.HelperCall helperCall : functionModel.helperCalls) {
            IntermediateModel.FunctionModel helper = resolveHelper(intermediateModel, serviceModel, helperCall);
            if (helper == null || walking.contains(helper)) {
                continue;
            }
            for (AgentCall inner : expandAgentCalls(intermediateModel, helper, serviceModel, walking, expanded)) {
                List<AgentCall.Group> groups = new ArrayList<>(helperCall.groups());
                groups.addAll(inner.groups());
                calls.add(new AgentCall(inner.connection(), helperCall.line(), groups));
            }
        }
        walking.remove(functionModel);
        calls.sort(Comparator.comparingInt(AgentCall::line));
        expanded.put(functionModel, calls);
        return calls;
    }

    private IntermediateModel.FunctionModel resolveHelper(IntermediateModel intermediateModel,
                                                          IntermediateModel.ServiceModel serviceModel,
                                                          IntermediateModel.HelperCall helperCall) {
        if (helperCall.method()) {
            return serviceModel == null ? null : serviceModel.otherFunctions.get(helperCall.name());
        }
        return intermediateModel.functionModelMap.get(helperCall.name());
    }

    /**
     * For every agent connection, resolves its tool functions' own connections and splits them into
     * {@code delegatesTo} (other agents, the agent-as-tool pattern) and {@code toolConnections} (everything
     * else, e.g. an HTTP client a tool calls) so the overview can draw both without a per-agent flow read.
     * Runs over every agent regardless of whether it is reached from an entry point, so an otherwise
     * unreachable agent still resolves its own delegation edges.
     */
    private void linkAgentToolTargets(IntermediateModel intermediateModel) {
        for (Connection connection : intermediateModel.uuidToConnectionMap.values()) {
            if (!ConnectionKind.AGENT.toString().equals(connection.getKind())) {
                continue;
            }
            for (String toolName : connection.getDependentFunctions()) {
                IntermediateModel.FunctionModel tool =
                        analyzedFunction(intermediateModel, toolFunctionKey(connection, toolName));
                if (tool != null) {
                    walkToolConnections(intermediateModel, tool, connection.getUuid(), agentUuid -> {
                        connection.addDelegatesTo(agentUuid);
                        connection.addAgentTool(toolName, agentUuid);
                    }, connection::addToolConnection);
                }
            }
        }
        for (Workflow workflow : intermediateModel.workflowMap.values()) {
            if (Workflow.KIND_DURABLE_AGENT.equals(workflow.getKind())) {
                linkDurableAgentToolTargets(intermediateModel, workflow);
            }
        }
    }

    private void linkDurableAgentToolTargets(IntermediateModel intermediateModel, Workflow agent) {
        List<String> toolNames = new ArrayList<>(agent.getTools() == null ? List.of() : agent.getTools());
        if (agent.getActivityDecls() != null) {
            agent.getActivityDecls().forEach(decl -> toolNames.add(decl.name()));
        }
        for (String toolName : toolNames) {
            IntermediateModel.FunctionModel tool = analyzedFunction(intermediateModel, toolName);
            if (tool != null) {
                // A durable agent is a workflow, not a connection, so the walk can never reach it: no owner to skip.
                walkToolConnections(intermediateModel, tool, null, agentUuid -> {
                    agent.addDelegatesTo(agentUuid);
                    agent.addAgentTool(toolName, agentUuid);
                }, agent::addToolConnection);
            }
        }
    }

    // The function-map key of an agent's tool: a bare function name, or "Class.method" for the @ai:AgentTool
    // methods of an agent definition class.
    private static String toolFunctionKey(Connection connection, String toolName) {
        String ownerClass = connection.getToolOwnerClass();
        return ownerClass == null ? toolName : IntermediateModel.methodKey(ownerClass, toolName);
    }

    private IntermediateModel.FunctionModel analyzedFunction(IntermediateModel intermediateModel, String name) {
        IntermediateModel.FunctionModel tool = intermediateModel.functionModelMap.get(name);
        if (tool != null && !tool.analyzed) {
            buildConnectionAndWorkflowGraph(intermediateModel, tool, null);
        }
        return tool;
    }

    // A tool's connections are the clients it uses itself or through the helper functions it calls
    // (tool -> helper -> agent.run(...) delegates just like a direct call); what a delegated agent uses (its
    // memory, its store, its own tools' clients) belongs on that agent's card, so the walk stops at agents.
    // ownerUuid, when given, is the agent the tool belongs to: it is skipped so the tool draws no self-edge,
    // whether it calls its own agent directly or through a helper. Hidden AI objects (providers, memories) are
    // not connections.
    private void walkToolConnections(IntermediateModel intermediateModel, IntermediateModel.FunctionModel tool,
                                     String ownerUuid, Consumer<String> onAgent, Consumer<String> onConnection) {
        Set<String> seen = new HashSet<>();
        if (ownerUuid != null) {
            seen.add(ownerUuid);
        }
        Deque<String> pending = new ArrayDeque<>(helperChainConnections(intermediateModel, tool));
        while (!pending.isEmpty()) {
            String uuid = pending.pop();
            Connection dependentConnection = intermediateModel.uuidToConnectionMap.get(uuid);
            if (dependentConnection == null || !seen.add(uuid)) {
                continue;
            }
            if (ConnectionKind.AGENT.toString().equals(dependentConnection.getKind())) {
                onAgent.accept(uuid);
                continue;
            }
            if (dependentConnection.isFlowModelEnabled()) {
                onConnection.accept(uuid);
            }
            pending.addAll(dependentConnection.getDependentConnection());
        }
    }

    /**
     * The direct connections of a function and of every function it reaches through its source-level helper
     * calls: module-level functions, and {@code self.method()} calls resolved within the class of a method
     * (e.g. an {@code @ai:AgentTool} method of an agent definition class). Uses {@code helperCalls} rather than
     * {@code dependentFuncs}, which also holds the tool functions folded in from the agents a function runs (see
     * {@link #foldToolFunctionsFromConnections}); following those would cross into a delegated agent's own tools.
     * <p>
     * Known limits: calls to functions of other modules ({@code mod:helper()}) are not recorded as helper calls,
     * so they are not followed; and an agent instantiated inside a function body is not a connection, so a helper
     * that creates and runs one draws no edge.
     */
    private Set<String> helperChainConnections(IntermediateModel intermediateModel,
                                               IntermediateModel.FunctionModel root) {
        Set<String> connections = new LinkedHashSet<>();
        Set<IntermediateModel.FunctionModel> visited = new HashSet<>();
        Deque<IntermediateModel.FunctionModel> pending = new ArrayDeque<>();
        pending.push(root);
        visited.add(root);
        while (!pending.isEmpty()) {
            IntermediateModel.FunctionModel function = pending.pop();
            connections.addAll(function.connections);
            for (IntermediateModel.HelperCall call : function.helperCalls) {
                String key;
                if (!call.method()) {
                    key = call.name();
                } else if (function.ownerClass != null) {
                    key = IntermediateModel.methodKey(function.ownerClass, call.name());
                } else {
                    continue;
                }
                IntermediateModel.FunctionModel helper = intermediateModel.functionModelMap.get(key);
                if (helper != null && visited.add(helper)) {
                    pending.push(helper);
                }
            }
        }
        return connections;
    }

    /**
     * The order the service designer lists a TCP connection service class's handlers in, most used first.
     */
    private static final List<String> TCP_HANDLER_ORDER = List.of("onBytes", "onError", "onClose");

    /**
     * The remote functions of a service. For a TCP service, the connection service class's handlers come in the
     * service designer's order, with the service's own onConnect second: it only sets the connection up, so the
     * handler users work on most (usually onBytes) leads, while onConnect stays in the diagram's collapsed preview.
     */
    private static List<IntermediateModel.FunctionModel> serviceRemoteFunctions(
            IntermediateModel intermediateModel, IntermediateModel.ServiceModel serviceModel) {
        IntermediateModel.ServiceClassModel connectionServiceClass =
                intermediateModel.serviceClassModelMap.get(serviceModel.connectionServiceClass);
        if (connectionServiceClass == null) {
            return serviceModel.remoteFunctions;
        }
        // List.sort is stable, so handlers of equal rank keep their source order.
        List<IntermediateModel.FunctionModel> remoteFunctions = new ArrayList<>(connectionServiceClass.remoteFunctions);
        remoteFunctions.sort(Comparator.comparingInt(DesignModelGenerator::tcpHandlerRank));
        remoteFunctions.addAll(Math.min(1, remoteFunctions.size()), serviceModel.remoteFunctions);
        return remoteFunctions;
    }

    private static int tcpHandlerRank(IntermediateModel.FunctionModel function) {
        int index = TCP_HANDLER_ORDER.indexOf(function.name);
        return index == -1 ? TCP_HANDLER_ORDER.size() : index;
    }

    /**
     * Resolves the dependency graph of a service function and folds its connections, workflows and
     * sendData attributions into the service-level aggregates.
     */
    private void analyzeServiceFunction(IntermediateModel intermediateModel,
                                        IntermediateModel.FunctionModel functionModel,
                                        IntermediateModel.ServiceModel serviceModel,
                                        Set<String> connections, Set<String> workflows,
                                        Map<String, Set<String>> serviceSendData,
                                        Set<String> serviceInvalidSendData) {
        foldToolFunctionsFromConnections(intermediateModel, functionModel);
        buildConnectionAndWorkflowGraph(intermediateModel, functionModel, serviceModel);
        connections.addAll(functionModel.allDependentConnections);
        workflows.addAll(functionModel.allDependentWorkflows);
        mergeSendData(serviceSendData, functionModel.allDependentWorkflowSendData);
        serviceInvalidSendData.addAll(functionModel.allDependentInvalidWorkflowSendData);
    }

    /**
     * Folds a connection's own dependent functions (e.g. an agent's tool functions) into the calling
     * function's dependency walk, so a resource that only calls {@code agent.run(...)} still picks up
     * whatever connections those tool functions use.
     */
    private void foldToolFunctionsFromConnections(IntermediateModel intermediateModel,
                                                  IntermediateModel.FunctionModel functionModel) {
        functionModel.connections.forEach(connectionUuid -> {
            Connection conn = intermediateModel.uuidToConnectionMap.get(connectionUuid);
            if (conn != null) {
                conn.getDependentFunctions()
                        .forEach(toolName -> functionModel.dependentFuncs.add(toolFunctionKey(conn, toolName)));
                functionModel.allDependentConnections.addAll(
                        conn.getAllTransitiveDependentConnections(intermediateModel.uuidToConnectionMap));
            }
        });
    }

    private void mergeSendData(Map<String, Set<String>> target, Map<String, Set<String>> source) {
        source.forEach((workflowUuid, eventNames) ->
                target.computeIfAbsent(workflowUuid, k -> new HashSet<>()).addAll(eventNames));
    }

    private void attachSendDataEdges(IntermediateModel intermediateModel, Map<String, Set<String>> sendData,
                                     String senderUuid, boolean isFunction) {
        sendData.forEach((workflowUuid, eventNames) -> {
            Workflow workflow = intermediateModel.uuidToWorkflowMap.get(workflowUuid);
            if (workflow == null) {
                return;
            }
            eventNames.forEach(eventName -> {
                workflow.getEvent(eventName).ifPresent(event -> {
                    if (isFunction) {
                        event.addAttachedFunction(senderUuid);
                    } else {
                        event.addAttachedService(senderUuid);
                    }
                });
            });
        });
    }

    private void attachInvalidSendDataEdges(IntermediateModel intermediateModel, Set<String> invalidSendData,
                                            String senderUuid, boolean isFunction) {
        invalidSendData.forEach(workflowUuid -> {
            Workflow workflow = intermediateModel.uuidToWorkflowMap.get(workflowUuid);
            if (workflow == null) {
                return;
            }
            if (isFunction) {
                workflow.addInvalidSendDataFunction(senderUuid);
            } else {
                workflow.addInvalidSendDataService(senderUuid);
            }
        });
    }

    private void populateModuleLevelWorkflows(IntermediateModel intermediateModel) {
        // A list, not a map: capability population below mutates fields that Workflow's hashCode is derived from.
        List<Map.Entry<Workflow, LineRange>> durableAgents = new ArrayList<>();
        for (Symbol symbol : this.semanticModel.moduleSymbols()) {
            if (symbol.getName().isEmpty() || symbol.getLocation().isEmpty()) {
                continue;
            }
            if (WorkflowUtil.isWorkflowFunction(symbol)) {
                // symbol.getLocation() points at the function name only; use the enclosing function
                // definition's range so deleting the workflow removes the whole function, not just its name.
                LineRange nameRange = symbol.getLocation().get().lineRange();
                LineRange lineRange = resolveEnclosingFunctionRange(symbol.getLocation().get(), nameRange);
                String sortText = lineRange.fileName() + lineRange.startLine().line();
                Workflow workflow = new Workflow(symbol.getName().get(), sortText, getLocation(lineRange));
                populateWorkflowEvents(workflow, (FunctionSymbol) symbol);
                intermediateModel.workflowMap.put(symbol.getName().get(), workflow);
                intermediateModel.uuidToWorkflowMap.put(workflow.getUuid(), workflow);
            } else if (isDurableAgentVariable(symbol)) {
                // A module-level `workflow:DurableAgent` declaration joins the overview's workflow
                // column as a durable agentic workflow; its identity is the variable name. As with
                // functions, the symbol location covers only the name — widen to the whole
                // declaration so deleting the agent removes the full statement.
                LineRange nameRange = symbol.getLocation().get().lineRange();
                LineRange lineRange = resolveEnclosingModuleVarDeclRange(symbol.getLocation().get(), nameRange);
                String sortText = lineRange.fileName() + lineRange.startLine().line();
                Workflow agent = new Workflow(symbol.getName().get(), sortText, getLocation(lineRange),
                        Workflow.KIND_DURABLE_AGENT);
                durableAgents.add(Map.entry(agent, lineRange));
                intermediateModel.workflowMap.put(symbol.getName().get(), agent);
                intermediateModel.uuidToWorkflowMap.put(agent.getUuid(), agent);
            }
        }
        durableAgents.forEach(entry ->
                populateAgentDeclaredCapabilities(intermediateModel, entry.getKey(), entry.getValue()));
    }

    /**
     * Checks whether the symbol is a module-level variable of the {@code workflow:DurableAgent} class.
     *
     * @param symbol the module symbol to check
     * @return {@code true} for a durable agent declaration
     */
    private boolean isDurableAgentVariable(Symbol symbol) {
        if (!(symbol instanceof VariableSymbol variableSymbol)) {
            return false;
        }
        TypeSymbol typeDescriptor = variableSymbol.typeDescriptor();
        TypeSymbol rawType = CommonUtils.getRawType(typeDescriptor);
        if (!(rawType instanceof ClassSymbol classSymbol)) {
            return false;
        }
        return classSymbol.getName().map(DURABLE_AGENT_CLASS_NAME::equals).orElse(false)
                && WorkflowUtil.isWorkflowModule(classSymbol.getModule());
    }

    /**
     * Derives the data events a workflow waits on from the workflow function's optional third parameter, a record
     * whose fields are all {@code future<T>} typed.
     */
    private void populateWorkflowEvents(Workflow workflow, FunctionSymbol functionSymbol) {
        List<ParameterSymbol> params = functionSymbol.typeDescriptor().params().orElse(List.of());
        if (params.size() < 3) {
            return;
        }
        TypeSymbol rawType = CommonUtils.getRawType(params.get(2).typeDescriptor());
        if (!(rawType instanceof RecordTypeSymbol recordTypeSymbol)) {
            return;
        }
        CommonUtils.ModuleInfo moduleInfo = functionSymbol.getModule()
                .map(module -> CommonUtils.ModuleInfo.from(module.id())).orElse(null);
        recordTypeSymbol.fieldDescriptors().forEach((fieldName, field) -> {
            TypeSymbol fieldType = CommonUtils.getRawType(field.typeDescriptor());
            if (fieldType instanceof FutureTypeSymbol futureTypeSymbol) {
                String eventType = futureTypeSymbol.typeParameter()
                        .map(typeParam -> CommonUtils.getTypeSignature(typeParam, moduleInfo))
                        .orElse("anydata");
                workflow.addEvent(new Workflow.Event(fieldName, eventType));
            }
        });
    }


    /**
     * Derives a durable agent's declared capabilities from the declaration's config literal:
     * event channels (name + request type), human tasks, and links to declared activities.
     *
     * @param intermediateModel the intermediate model holding the activity registry
     * @param agent             the agent's design node
     * @param lineRange         the agent variable symbol's line range
     */
    private void populateAgentDeclaredCapabilities(IntermediateModel intermediateModel, Workflow agent,
                                                   LineRange lineRange) {
        Optional<MappingConstructorExpressionNode> configLiteral =
                declarationAt(lineRange).flatMap(WorkflowUtil::agentConfigLiteral);
        if (configLiteral.isEmpty()) {
            return;
        }
        for (MappingFieldNode field : configLiteral.get().fields()) {
            if (field instanceof SpecificFieldNode specificField && specificField.valueExpr().isPresent()) {
                readAgentConfigField(intermediateModel, agent, specificField.fieldName().toSourceCode().trim(),
                        specificField.valueExpr().get());
            }
        }
    }

    private Optional<ModuleVariableDeclarationNode> declarationAt(LineRange lineRange) {
        ModulePartNode root = this.documentMap.get(lineRange.fileName());
        if (root == null) {
            return Optional.empty();
        }
        int line = lineRange.startLine().line();
        for (ModuleMemberDeclarationNode member : root.members()) {
            if (member instanceof ModuleVariableDeclarationNode varDecl
                    && varDecl.lineRange().startLine().line() <= line
                    && varDecl.lineRange().endLine().line() >= line) {
                return Optional.of(varDecl);
            }
        }
        return Optional.empty();
    }

    private void readAgentConfigField(IntermediateModel intermediateModel, Workflow agent, String fieldName,
                                      ExpressionNode valueExpr) {
        switch (fieldName) {
            case "systemPrompt" -> agent.setRole(roleFromSystemPrompt(valueExpr));
            case "model" -> linkAgentModelProvider(intermediateModel, agent, valueExpr);
            case "events" -> populateAgentEvents(agent, valueExpr);
            case "humanTasks" -> populateAgentHumanTasks(agent, valueExpr);
            case "activities" -> linkAgentActivities(intermediateModel, agent, valueExpr);
            case "tools" -> populateAgentTools(agent, valueExpr);
            case "peers" -> populateAgentPeers(intermediateModel, agent, valueExpr);
            default -> {
            }
        }
    }

    private static String roleFromSystemPrompt(ExpressionNode systemPrompt) {
        if (!(systemPrompt instanceof MappingConstructorExpressionNode prompt)) {
            return null;
        }
        return stringLiteralValue(getMappingFieldExpr(prompt, "role"));
    }

    private void populateAgentEvents(Workflow agent, ExpressionNode events) {
        for (WorkflowUtil.CapabilityEntry entry : WorkflowUtil.capabilityEntries(events)) {
            String requestType = getMappingRawField(entry.config(), "request");
            agent.addEvent(new Workflow.Event(entry.name(), requestType == null ? "anydata" : requestType));
        }
    }

    private void populateAgentHumanTasks(Workflow agent, ExpressionNode tasks) {
        for (WorkflowUtil.CapabilityEntry entry : WorkflowUtil.capabilityEntries(tasks)) {
            agent.addHumanTask(new Workflow.HumanTask(entry.name(), getLocation(entry.node().lineRange()),
                    rolesOf(entry.config()), getMappingStringField(entry.config(), "title")));
        }
    }

    private void populateAgentTools(Workflow agent, ExpressionNode tools) {
        if (!(tools instanceof ListConstructorExpressionNode list)) {
            return;
        }
        for (Node item : list.expressions()) {
            if (ConnectionFinder.isMcpToolKit(this.semanticModel, item)) {
                agent.addMcpToolKit(ConnectionFinder.mcpToolKitLabel(item));
                continue;
            }
            String toolName = item instanceof MappingConstructorExpressionNode config
                    ? getMappingRawField(config, "tool") : referenceName(item);
            if (toolName != null) {
                agent.addTool(toolName);
            }
        }
    }

    private void populateAgentPeers(IntermediateModel intermediateModel, Workflow agent, ExpressionNode peers) {
        if (!(peers instanceof ListConstructorExpressionNode list)) {
            return;
        }
        for (Node item : list.expressions()) {
            if (!(item instanceof MappingConstructorExpressionNode config)) {
                continue;
            }
            String targetName = getMappingRawField(config, "agent");
            Workflow target = targetName == null ? null : intermediateModel.workflowMap.get(targetName);
            if (target == null) {
                continue;
            }
            agent.addPeer(new Workflow.PeerDecl(getMappingStringField(config, "name"), target.getUuid(),
                    isGated(config), rolesOf(config)));
            agent.addDelegatesTo(target.getUuid());
        }
    }

    private static List<String> rolesOf(MappingConstructorExpressionNode config) {
        ExpressionNode value = config == null ? null : getMappingFieldExpr(config, "userRoles");
        if (value == null) {
            return null;
        }
        Iterable<? extends Node> items = value instanceof ListConstructorExpressionNode list
                ? list.expressions() : List.of(value);
        List<String> roles = new ArrayList<>();
        for (Node item : items) {
            String role = stringLiteralValue(item);
            if (role != null) {
                roles.add(role);
            }
        }
        return roles.isEmpty() ? null : roles;
    }

    // workflow 0.10+ gates with an approvalPolicy, under any module prefix; earlier versions used requiresApproval.
    private static boolean isGated(MappingConstructorExpressionNode config) {
        if (config == null) {
            return false;
        }
        String policy = getMappingRawField(config, "approvalPolicy");
        return "true".equals(getMappingRawField(config, "requiresApproval"))
                || policy != null && !NO_APPROVAL.contains(policy.strip().replaceFirst("^[\\w']+:", ""));
    }

    private static String referenceName(Node item) {
        return item.kind() == SyntaxKind.SIMPLE_NAME_REFERENCE ? item.toSourceCode().trim() : null;
    }

    private static String stringLiteralValue(Node node) {
        if (node instanceof BasicLiteralNode literal && literal.kind() == SyntaxKind.STRING_LITERAL) {
            return stripQuotes(literal.literalToken().text());
        }
        return null;
    }

    // The agent's `model: <var>` config field references a module-level model-provider client;
    // resolve the variable to its overview connection (keyed by the symbol location, same as
    // populateModuleLevelConnections) and record the edge on the agent.
    private void linkAgentModelProvider(IntermediateModel intermediateModel, Workflow agent,
                                        ExpressionNode valueExpr) {
        if (valueExpr.kind() != SyntaxKind.SIMPLE_NAME_REFERENCE) {
            return;
        }
        String providerVarName = valueExpr.toSourceCode().trim();
        for (Symbol symbol : this.semanticModel.moduleSymbols()) {
            if (!(symbol instanceof VariableSymbol) || symbol.getName().isEmpty()
                    || !providerVarName.equals(symbol.getName().get()) || symbol.getLocation().isEmpty()) {
                continue;
            }
            Connection connection = intermediateModel.connectionMap
                    .get(String.valueOf(symbol.getLocation().get().hashCode()));
            if (connection != null) {
                agent.addConnection(connection.getUuid());
            }
            return;
        }
    }

    // Declared activity functions link the agent to the shared activities column, exactly like
    // ctx->callActivity does for workflow functions.
    private void linkAgentActivities(IntermediateModel intermediateModel, Workflow agent,
                                     ExpressionNode activities) {
        if (!(activities instanceof ListConstructorExpressionNode list)) {
            return;
        }
        for (Node item : list.expressions()) {
            MappingConstructorExpressionNode config =
                    item instanceof MappingConstructorExpressionNode mapping ? mapping : null;
            String activityName = config == null ? referenceName(item) : getMappingRawField(config, "activity");
            if (activityName == null) {
                continue;
            }
            agent.addActivityDecl(new Workflow.ActivityDecl(activityName, isGated(config), rolesOf(config)));
            Activity activity = intermediateModel.activityMap.get(activityName);
            if (activity != null) {
                agent.addActivity(activity.getUuid());
                activity.addAttachedWorkflow(agent.getUuid());
            }
        }
    }

    private static String getMappingStringField(
            MappingConstructorExpressionNode mapping, String fieldName) {
        return stripQuotes(getMappingRawField(mapping, fieldName));
    }

    private static String stripQuotes(String raw) {
        if (raw != null && raw.length() >= 2 && raw.startsWith("\"") && raw.endsWith("\"")) {
            return raw.substring(1, raw.length() - 1);
        }
        return raw;
    }

    private static String getMappingRawField(
            MappingConstructorExpressionNode mapping, String fieldName) {
        ExpressionNode value = getMappingFieldExpr(mapping, fieldName);
        return value == null ? null : value.toSourceCode().trim();
    }

    // Some capability entries (a bare name with no `{...}` config) have no mapping to read.
    private static ExpressionNode getMappingFieldExpr(MappingConstructorExpressionNode mapping, String fieldName) {
        if (mapping == null) {
            return null;
        }
        for (MappingFieldNode field : mapping.fields()) {
            if (field instanceof SpecificFieldNode specificField
                    && fieldName.equals(specificField.fieldName().toSourceCode().trim())
                    && specificField.valueExpr().isPresent()) {
                return specificField.valueExpr().get();
            }
        }
        return null;
    }

    private void populateModuleLevelActivities(IntermediateModel intermediateModel) {
        for (Symbol symbol : this.semanticModel.moduleSymbols()) {
            if (!WorkflowUtil.isActivityFunction(symbol)
                    || symbol.getName().isEmpty() || symbol.getLocation().isEmpty()) {
                continue;
            }
            LineRange lineRange = symbol.getLocation().get().lineRange();
            String sortText = lineRange.fileName() + lineRange.startLine().line();
            Activity activity = new Activity(symbol.getName().get(), sortText, getLocation(lineRange));
            intermediateModel.activityMap.put(symbol.getName().get(), activity);
            intermediateModel.uuidToActivityMap.put(activity.getUuid(), activity);
        }
    }

    private void populateModuleLevelConnections(IntermediateModel intermediateModel) {
        for (Symbol symbol : this.semanticModel.moduleSymbols()) {
            if (symbol instanceof VariableSymbol variableSymbol) {
                TypeSymbol variableType = io.ballerina.modelgenerator.commons.CommonUtils.getConstructedType(
                        semanticModel, variableSymbol.getLocation()
                                .map(location -> documentMap.get(location.lineRange().fileName())).orElse(null),
                        variableSymbol);
                TypeSymbol typeSymbol = CommonUtils.getRawType(variableType);
                if (typeSymbol instanceof ObjectTypeSymbol objectTypeSymbol) {
                    boolean isHiddenAiClass = CommonUtils.isHiddenAiClass(objectTypeSymbol);
                    if (objectTypeSymbol.qualifiers().contains(Qualifier.CLIENT) || isHiddenAiClass) {
                        LineRange lineRange = variableSymbol.getLocation().get().lineRange();
                        String sortText = lineRange.fileName() + lineRange.startLine().line();
                        String icon = CommonUtils.generateIcon(variableType);
                        boolean showConnection = !isHiddenAiClass; // Hide AI non-client classes
                        ClassSymbol persistClassSymbol = null;
                        if (objectTypeSymbol instanceof ClassSymbol cs &&
                                isPersistClient(cs, semanticModel)) {
                            persistClassSymbol = cs;
                            icon = getPersistDatabaseIcon(cs).orElse(icon);
                        }
                        ConnectionKind kind = CommonUtils.getConnectionKind(objectTypeSymbol);
                        Connection connection = new Connection(variableSymbol.getName().get(), sortText,
                                getLocation(lineRange), Connection.Scope.GLOBAL, icon, showConnection, kind);
                        if (kind == ConnectionKind.AGENT || kind == ConnectionKind.MODEL_PROVIDER) {
                            connection.setTypeName(CommonUtils.getTypeName(objectTypeSymbol));
                        }
                        if (persistClassSymbol != null) {
                            connection.addMetadata(CONNECTOR_TYPE, PERSIST);
                            getPersistModelFilePath(rootPath, persistClassSymbol)
                                    .ifPresent(modelFile -> connection.addMetadata(PERSIST_MODEL_FILE, modelFile));
                        }
                        intermediateModel.connectionMap.put(
                                String.valueOf(variableSymbol.getLocation().get().hashCode()), connection);
                        intermediateModel.uuidToConnectionMap.put(connection.getUuid(), connection);
                    }
                }
            }
        }
    }

    private void buildConnectionAndWorkflowGraph(IntermediateModel intermediateModel,
                                                 IntermediateModel.FunctionModel functionModel,
                                                 IntermediateModel.ServiceModel serviceModel) {
        Set<String> connections = new HashSet<>();
        Set<String> workflows = new HashSet<>();
        Map<String, Set<String>> workflowSendData = new HashMap<>();
        Set<String> invalidWorkflowSendData = new HashSet<>();
        Set<String> dependentServiceClasses = new HashSet<>();
        if (!functionModel.visited && !functionModel.analyzed) {
            functionModel.visited = true;
            functionModel.usedClasses.forEach(usedClass -> {
                IntermediateModel.ServiceClassModel serviceClassModel = intermediateModel.serviceClassModelMap
                        .get(usedClass);
                if (serviceClassModel != null) {
                    serviceClassModel.functionModels.forEach(serviceClassFunctionModel -> {
                        if (!serviceClassFunctionModel.analyzed) {
                            buildConnectionAndWorkflowGraph(intermediateModel, serviceClassFunctionModel, serviceModel);
                        }
                        extractFieldsFromFunctionModel(serviceClassFunctionModel, connections,
                                workflows, workflowSendData, invalidWorkflowSendData, dependentServiceClasses);
                    });
                }
            });
            functionModel.dependentFuncs.forEach(dependentFunc -> {
                IntermediateModel.FunctionModel dependentFunctionModel = intermediateModel.functionModelMap
                        .get(dependentFunc);
                if (dependentFunctionModel == null) {
                    return;
                }
                if (!dependentFunctionModel.analyzed) {
                    buildConnectionAndWorkflowGraph(intermediateModel, dependentFunctionModel, serviceModel);
                }
                extractFieldsFromFunctionModel(dependentFunctionModel, connections, workflows, workflowSendData,
                        invalidWorkflowSendData, dependentServiceClasses);
            });

            functionModel.usedFields.forEach(usedField -> {
                IntermediateModel.FunctionModel initializer = serviceModel == null ? null
                        : serviceModel.fieldInitializers.get(usedField);
                if (initializer == null) {
                    return;
                }
                if (!initializer.analyzed) {
                    buildConnectionAndWorkflowGraph(intermediateModel, initializer, serviceModel);
                }
                extractFieldsFromFunctionModel(initializer, connections, workflows, workflowSendData,
                        invalidWorkflowSendData, dependentServiceClasses);
            });

            functionModel.dependentObjFuncs.forEach(dependentObjFunc -> {
                if (serviceModel == null) {
                    return;
                }
                IntermediateModel.FunctionModel dependentFunctionModel = serviceModel.otherFunctions
                        .get(dependentObjFunc);
                if (dependentFunctionModel == null) {
                    return;
                }
                if (!dependentFunctionModel.analyzed) {
                    buildConnectionAndWorkflowGraph(intermediateModel, dependentFunctionModel, serviceModel);
                }
                extractFieldsFromFunctionModel(dependentFunctionModel, connections, workflows, workflowSendData,
                        invalidWorkflowSendData, dependentServiceClasses);
            });
        }
        functionModel.visited = true;
        functionModel.allDependentConnections.addAll(functionModel.connections);
        functionModel.allDependentWorkflows.addAll(functionModel.workflows);
        mergeSendData(functionModel.allDependentWorkflowSendData, functionModel.workflowSendData);
        functionModel.allDependentInvalidWorkflowSendData.addAll(functionModel.invalidWorkflowSendData);
        functionModel.usedClasses.addAll(dependentServiceClasses);
        // Also add transitive dependent connections
        for (String connectionUuid : functionModel.connections) {
            Connection connection = intermediateModel.uuidToConnectionMap.get(connectionUuid);
            if (connection != null) {
                functionModel.allDependentConnections.addAll(
                        connection.getAllTransitiveDependentConnections(intermediateModel.uuidToConnectionMap));
            }
        }
        functionModel.allDependentConnections.addAll(connections);
        functionModel.allDependentWorkflows.addAll(workflows);
        mergeSendData(functionModel.allDependentWorkflowSendData, workflowSendData);
        functionModel.allDependentInvalidWorkflowSendData.addAll(invalidWorkflowSendData);
        functionModel.analyzed = true;
    }

    private void extractFieldsFromFunctionModel(IntermediateModel.FunctionModel functionModel, Set<String> connections,
                                                Set<String> workflows,
                                                Map<String, Set<String>> workflowSendData,
                                                Set<String> invalidWorkflowSendData,
                                                Set<String> dependentServiceClasses) {
        connections.addAll(functionModel.allDependentConnections);
        connections.addAll(functionModel.connections);
        workflows.addAll(functionModel.allDependentWorkflows);
        workflows.addAll(functionModel.workflows);
        mergeSendData(workflowSendData, functionModel.allDependentWorkflowSendData);
        mergeSendData(workflowSendData, functionModel.workflowSendData);
        invalidWorkflowSendData.addAll(functionModel.allDependentInvalidWorkflowSendData);
        invalidWorkflowSendData.addAll(functionModel.invalidWorkflowSendData);
        dependentServiceClasses.addAll(functionModel.usedClasses);
    }

    public Location getLocation(LineRange lineRange) {
        Path filePath = rootPath.resolve(lineRange.fileName());
        return new Location(filePath.toAbsolutePath().toString(), lineRange.startLine(),
                lineRange.endLine());
    }

    /**
     * Resolves the full function-definition range enclosing a symbol location. A function symbol's
     * location covers only the function name, so callers that need the whole declaration (e.g. deleting
     * the workflow) must widen it to the enclosing {@link FunctionDefinitionNode}. Falls back to the
     * given name range when the node cannot be resolved.
     */
    private LineRange resolveEnclosingFunctionRange(io.ballerina.tools.diagnostics.Location symbolLocation,
                                                    LineRange nameRange) {
        ModulePartNode modulePartNode = documentMap.get(nameRange.fileName());
        if (modulePartNode == null) {
            return nameRange;
        }
        NonTerminalNode node = modulePartNode.findNode(symbolLocation.textRange());
        while (node != null && !(node instanceof FunctionDefinitionNode)) {
            node = node.parent();
        }
        return node != null ? node.lineRange() : nameRange;
    }

    /**
     * Resolves the full module-variable-declaration range enclosing a symbol location. A durable
     * agent variable's symbol location covers only the variable name, so deletion needs the whole
     * declaration. Falls back to the given name range when the node cannot be resolved.
     */
    private LineRange resolveEnclosingModuleVarDeclRange(io.ballerina.tools.diagnostics.Location symbolLocation,
                                                         LineRange nameRange) {
        ModulePartNode modulePartNode = documentMap.get(nameRange.fileName());
        if (modulePartNode == null) {
            return nameRange;
        }
        NonTerminalNode node = modulePartNode.findNode(symbolLocation.textRange());
        while (node != null && node.kind() != SyntaxKind.MODULE_VAR_DECL) {
            node = node.parent();
        }
        return node != null ? node.lineRange() : nameRange;
    }

    public String getServiceType(String listenerType) {
        return listenerType.split(SyntaxKind.COLON_TOKEN.stringValue())[0]
                + SyntaxKind.COLON_TOKEN.stringValue() + SERVICE;
    }
}
