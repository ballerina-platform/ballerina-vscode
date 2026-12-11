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

import io.ballerina.designmodelgenerator.core.model.Activity;
import io.ballerina.designmodelgenerator.core.model.AgentCall;
import io.ballerina.designmodelgenerator.core.model.Connection;
import io.ballerina.designmodelgenerator.core.model.GraphqlField;
import io.ballerina.designmodelgenerator.core.model.Listener;
import io.ballerina.designmodelgenerator.core.model.Location;
import io.ballerina.designmodelgenerator.core.model.Workflow;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Intermediate model to store the intermediate representation of the code.
 *
 * @since 1.0.0
 */
public class IntermediateModel {

    protected final Map<String, FunctionModel> functionModelMap;
    protected final Map<String, ServiceModel> serviceModelMap;
    protected final Map<String, Listener> listeners;
    protected final Map<String, Connection> connectionMap;
    protected final Map<String, Connection> uuidToConnectionMap;
    protected final Map<String, ServiceClassModel> serviceClassModelMap;
    // the initializers of module-level A2A handlers, by variable name, so a service that calls one is linked to the
    // agent its executor runs
    protected final Map<String, FunctionModel> moduleHandlerInitializers;
    protected final Map<String, Workflow> workflowMap;
    protected final Map<String, Workflow> uuidToWorkflowMap;
    protected final Map<String, Activity> activityMap;
    protected final Map<String, Activity> uuidToActivityMap;

    public IntermediateModel() {
        this.functionModelMap = new HashMap<>();
        this.serviceModelMap = new HashMap<>();
        this.listeners = new HashMap<>();
        this.connectionMap = new HashMap<>();
        this.uuidToConnectionMap = new HashMap<>();
        this.serviceClassModelMap = new HashMap<>();
        this.moduleHandlerInitializers = new HashMap<>();
        this.workflowMap = new HashMap<>();
        this.uuidToWorkflowMap = new HashMap<>();
        this.activityMap = new HashMap<>();
        this.uuidToActivityMap = new HashMap<>();
    }

    public static class ServiceModel {
        protected List<FunctionModel> remoteFunctions;
        protected List<FunctionModel> resourceFunctions;
        protected Map<String, FunctionModel> otherFunctions;
        protected Location location;
        protected String absolutePath;
        protected String displayName;
        protected String sortText;
        protected String serviceType;
        protected final List<String> namedListeners = new ArrayList<>();
        protected final List<Listener> anonListeners = new ArrayList<>();
        protected final Map<String, FunctionModel> fieldInitializers = new HashMap<>();

        public ServiceModel(String displayName, String absolutePath, String sortText, Location location) {
            this.displayName = displayName;
            this.absolutePath = absolutePath;
            this.sortText = sortText;
            this.location = location;
            this.remoteFunctions = new ArrayList<>();
            this.resourceFunctions = new ArrayList<>();
            this.otherFunctions = new HashMap<>();
        }
    }

    /**
     * A call from one function to another in the same package, recorded so the callee's agent calls can be spliced
     * in where it was called.
     *
     * @param name   the callee's bare name
     * @param method true for a call on {@code self}, resolved against the enclosing service's own functions
     * @param line   the call site's line
     * @param groups the constructs enclosing the call, outermost first, inherited by the callee's agent calls
     */
    /**
     * Key of a class method in {@link #functionModelMap}. Module-level functions are keyed by their bare name;
     * methods are qualified with their class so methods with the same name in different classes (and a module
     * function of that name) do not overwrite each other.
     *
     * @param className  the class the method is defined in
     * @param methodName the method name
     * @return the map key for the method
     */
    public static String methodKey(String className, String methodName) {
        return className + "." + methodName;
    }

    public record HelperCall(String name, boolean method, int line, List<AgentCall.Group> groups) {
    }

    public static class FunctionModel {
        protected final String name;
        protected final Set<String> dependentFuncs;
        protected final Set<String> dependentObjFuncs = new HashSet<>();
        protected boolean analyzed;
        protected boolean visited;
        protected final Set<String> allDependentConnections;
        protected final Set<String> allDependentWorkflows;
        protected Location location;
        protected String path;
        protected String displayName;
        protected GraphqlField graphqlField;
        protected final Set<String> connections = new HashSet<>();
        protected final Set<String> workflows = new HashSet<>();
        protected final Set<String> usedClasses = new HashSet<>();
        protected final Set<String> usedFields = new HashSet<>();
        // module-level variables whose A2A handler runs the agent, by name
        protected final Set<String> usedModuleVariables = new HashSet<>();
        // workflow uuid -> data event names sent via workflow:sendData
        protected final Map<String, Set<String>> workflowSendData = new HashMap<>();
        protected final Map<String, Set<String>> allDependentWorkflowSendData = new HashMap<>();
        // workflow uuids targeted by workflow:sendData calls whose data event name is unknown
        // or does not match any event declared by the workflow function
        protected final Set<String> invalidWorkflowSendData = new HashSet<>();
        protected final Set<String> allDependentInvalidWorkflowSendData = new HashSet<>();
        protected final List<AgentCall> agentCalls = new ArrayList<>();
        // Calls to local functions and to this service's own methods, in source order with the agent calls,
        // so a helper's agent calls can be spliced in where the helper was called.
        protected final List<HelperCall> helperCalls = new ArrayList<>();
        // The class a method belongs to (null for a module-level function), so `self.helper()` calls in the
        // method resolve to that class's own methods.
        protected String ownerClass;

        protected void addSentEvent(String workflowUuid, String eventName) {
            this.workflowSendData.computeIfAbsent(workflowUuid, k -> new HashSet<>()).add(eventName);
        }

        // Belt-and-suspenders against a node being visited twice (see the FunctionBodyBlockNode
        // traversal note in CodeAnalyzer): a duplicate call to the same connection on the same line is dropped.
        protected void addAgentCall(AgentCall agentCall) {
            boolean alreadyRecorded = agentCalls.stream().anyMatch(existing -> existing.line() == agentCall.line()
                    && existing.connection().equals(agentCall.connection()));
            if (!alreadyRecorded) {
                agentCalls.add(agentCall);
            }
        }

        protected void addHelperCall(HelperCall helperCall) {
            if (!helperCalls.contains(helperCall)) {
                helperCalls.add(helperCall);
            }
        }

        public FunctionModel(String name) {
            this.name = name;
            this.dependentFuncs = new HashSet<>();
            this.analyzed = false;
            this.visited = false;
            this.allDependentConnections = new HashSet<>();
            this.allDependentWorkflows = new HashSet<>();
        }
    }

    public static class ServiceClassModel {
        protected final String name;
        protected final Set<FunctionModel> functionModels;

        public ServiceClassModel(String name) {
            this.name = name;
            this.functionModels = new HashSet<>();
        }
    }
}
