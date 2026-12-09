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

import io.ballerina.compiler.syntax.tree.CaptureBindingPatternNode;
import io.ballerina.compiler.syntax.tree.ListenerDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModuleMemberDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.ModuleVariableDeclarationNode;
import io.ballerina.projects.Project;
import io.ballerina.servicemodelgenerator.extension.connector.SchemaDrivenSourceGenerator;
import io.ballerina.servicemodelgenerator.extension.model.PropertyType;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.validation.GenerationRefusedException;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static io.ballerina.servicemodelgenerator.extension.builder.service.agent.A2aAgentCard.FIRST_PORT;

/**
 * Publishes an agent over A2A with an Agent Card and the A2A operations, over the HTTP+JSON binding (an
 * {@code a2a:RestListener}), the JSON-RPC binding (an {@code a2a:JsonRpcListener}) or both on one HTTP listener.
 *
 * @since 1.9.0
 */
public class A2aChannel implements AgentTriggerChannel {

    static final String ORG_NAME = "ballerina";
    static final String MODULE_NAME = "a2a";
    static final String AGENT_ORG_NAME = "ballerina";
    static final String AI_IMPORT = "ballerina/ai";
    static final String HTTP_IMPORT = "ballerina/http";

    static final String CARD_NAME = "cardName";
    static final String CARD_DESCRIPTION = "cardDescription";
    static final String CARD_VERSION = "cardVersion";
    static final String SKILLS = "skills";
    static final String STREAMING = "streaming";
    static final String PUSH_NOTIFICATIONS = "pushNotifications";
    static final String PROVIDER = "providerOrganization";
    static final String PROVIDER_URL = "providerUrl";
    static final String PROVIDER_EMAIL = "providerEmail";
    static final String OUTPUT_MODES = "outputModes";
    static final String TEXT_MODE = "text";
    static final String DOCUMENTATION_URL = "documentationUrl";
    static final String ICON_URL = "iconUrl";
    static final String INPUT_MODES = "inputModes";
    static final String EXISTING_EXECUTOR = "existingExecutor";
    static final String EXISTING_STORE = "existingStore";
    static final String EXISTING_PORT = "existingPort";
    static final String PORT = "port";
    static final String PUBLIC_URL = "publicUrl";
    static final String UNSUPPORTED = "unsupportedReason";
    static final String HTTP_JSON = "bindingHttpJson";
    static final String JSON_RPC = "bindingJsonRpc";
    static final String EXISTING_CARD = "existingCard";
    static final String EXISTING_HANDLER = "existingHandler";
    static final String EXISTING_HTTP_LISTENER = "existingHttpListener";
    private static final String AGENT_NAME = "agentName";

    private static final String EXECUTOR_CLASS = """

            isolated class {{executor}} {
                *{{alias}}:AgentExecutor;

                public isolated function execute({{alias}}:RequestContext context, {{alias}}:TaskUpdater updater)
                        returns {{alias}}:Message|{{alias}}:Error? {
                    check updater.working();
                    string query = string:'join(" ", ...from {{alias}}:Part part in context.message.parts
                        select part?.text ?: "");
                    string|ai:Error reply = {{agent}}.run(query, sessionId = updater.getContextId());
                    if reply is ai:Error {
                        return error {{alias}}:InternalError(reply.message(), message = reply.message());
                    }
                    check updater.addArtifact([{text: reply}]);
                    check updater.complete();
                    return;
                }
            }
            """;

    private static final String TASK_STORE_DECLARATION = """

            final {{alias}}:InMemoryTaskStore {{store}} = new;
            """;

    private static final String SERVICE_BLOCK = """
            {{storeDecl}}{{executorClass}}
            @{{alias}}:ServiceConfig {
                agentCard: {{card}}
            }
            isolated service on {{listener}} {

                private final {{alias}}:DefaultHandler handler = new (new {{executor}}(), taskStore = {{store}});
            {{resources}}}
            """;

    // Both bindings share one card and one handler, so a task made over one binding is found over the other.
    private static final String SHARED_DECLARATIONS = """
            {{storeDecl}}{{executorClass}}{{cardDecl}}{{handlerDecl}}""";

    private static final String BINDING_SERVICE = """

            @{{alias}}:ServiceConfig {
                agentCard: {{cardVar}}
            }
            isolated service {{path}} on {{listener}} {
            {{resources}}}
            """;

    private static final String CARD_DECLARATION = """

            final readonly & {{alias}}:AgentCard {{cardVar}} = {{card}};
            """;

    private static final String HANDLER_DECLARATION = """

            final {{alias}}:DefaultHandler {{handlerVar}} = new (new {{executor}}(), taskStore = {{store}});
            """;

    private static final String SEND = """

                isolated resource function post message\\:send({{alias}}:Context context,
                        {{alias}}:SendMessageRequest request)
                        returns {{alias}}:Task|{{alias}}:Message|{{alias}}:Error {
                    var response = {{handler}}.handleSendMessage(context, request);
                    return response;
                }
            """;
    private static final String STREAM = """

                isolated resource function post message\\:stream({{alias}}:Context context,
                        {{alias}}:SendMessageRequest request)
                        returns stream<{{alias}}:StreamResponse, {{alias}}:Error?>|{{alias}}:Error {
                    var response = {{handler}}.handleSendStreamingMessage(context, request);
                    return response;
                }

                isolated resource function get tasks/[string id]/subscribe(
                        {{alias}}:Context context, {{alias}}:SubscribeToTaskRequest request)
                        returns stream<{{alias}}:StreamResponse, {{alias}}:Error?>|{{alias}}:Error {
                    var response = {{handler}}.handleSubscribeToTask(context, request);
                    return response;
                }
            """;
    private static final String TASKS = """

                isolated resource function get tasks/[string id]({{alias}}:Context context,
                        {{alias}}:GetTaskRequest request)
                        returns {{alias}}:Task|{{alias}}:Error {
                    var response = {{handler}}.handleGetTask(context, request);
                    return response;
                }

                isolated resource function get tasks({{alias}}:Context context, {{alias}}:ListTasksRequest request)
                        returns {{alias}}:ListTasksResponse|{{alias}}:Error {
                    var response = {{handler}}.handleListTasks(context, request);
                    return response;
                }

                isolated resource function post tasks/[string id]/cancel({{alias}}:Context context,
                        {{alias}}:CancelTaskRequest request)
                        returns {{alias}}:Task|{{alias}}:Error {
                    var response = {{handler}}.handleCancelTask(context, request);
                    return response;
                }
            """;

    private static final String PUSH = """

                isolated resource function post tasks/[string id]/pushNotificationConfigs({{alias}}:Context context,
                        {{alias}}:TaskPushNotificationConfig request)
                        returns {{alias}}:TaskPushNotificationConfig|{{alias}}:Error {
                    var response = {{handler}}.handleCreateTaskPushNotificationConfig(context, request);
                    return response;
                }

                isolated resource function get tasks/[string id]/pushNotificationConfigs/[string configId](
                        {{alias}}:Context context, {{alias}}:GetTaskPushNotificationConfigRequest request)
                        returns {{alias}}:TaskPushNotificationConfig|{{alias}}:Error {
                    var response = {{handler}}.handleGetTaskPushNotificationConfig(context, request);
                    return response;
                }

                isolated resource function get tasks/[string id]/pushNotificationConfigs(
                        {{alias}}:Context context, {{alias}}:ListTaskPushNotificationConfigsRequest request)
                        returns {{alias}}:ListTaskPushNotificationConfigsResponse|{{alias}}:Error {
                    var response = {{handler}}.handleListTaskPushNotificationConfigs(context, request);
                    return response;
                }

                isolated resource function delete tasks/[string id]/pushNotificationConfigs/[string configId](
                        {{alias}}:Context context, {{alias}}:DeleteTaskPushNotificationConfigRequest request)
                        returns {{alias}}:Error? {
                    var response = {{handler}}.handleDeleteTaskPushNotificationConfig(context, request);
                    return response;
                }
            """;

    private static final String RPC_SEND = """

                isolated remote function sendMessage({{alias}}:Context context, {{alias}}:SendMessageRequest request)
                        returns {{alias}}:Task|{{alias}}:Message|{{alias}}:Error {
                    var response = {{handler}}.handleSendMessage(context, request);
                    return response;
                }
            """;
    private static final String RPC_STREAM = """

                isolated remote function sendStreamingMessage({{alias}}:Context context,
                        {{alias}}:SendMessageRequest request)
                        returns stream<{{alias}}:StreamResponse, {{alias}}:Error?>|{{alias}}:Error {
                    var response = {{handler}}.handleSendStreamingMessage(context, request);
                    return response;
                }

                isolated remote function subscribeToTask({{alias}}:Context context,
                        {{alias}}:SubscribeToTaskRequest request)
                        returns stream<{{alias}}:StreamResponse, {{alias}}:Error?>|{{alias}}:Error {
                    var response = {{handler}}.handleSubscribeToTask(context, request);
                    return response;
                }
            """;
    private static final String RPC_TASKS = """

                isolated remote function getTask({{alias}}:Context context, {{alias}}:GetTaskRequest request)
                        returns {{alias}}:Task|{{alias}}:Error {
                    var response = {{handler}}.handleGetTask(context, request);
                    return response;
                }

                isolated remote function listTasks({{alias}}:Context context, {{alias}}:ListTasksRequest request)
                        returns {{alias}}:ListTasksResponse|{{alias}}:Error {
                    var response = {{handler}}.handleListTasks(context, request);
                    return response;
                }

                isolated remote function cancelTask({{alias}}:Context context, {{alias}}:CancelTaskRequest request)
                        returns {{alias}}:Task|{{alias}}:Error {
                    var response = {{handler}}.handleCancelTask(context, request);
                    return response;
                }
            """;
    private static final String RPC_PUSH = """

                isolated remote function createTaskPushNotificationConfig({{alias}}:Context context,
                        {{alias}}:TaskPushNotificationConfig request)
                        returns {{alias}}:TaskPushNotificationConfig|{{alias}}:Error {
                    var response = {{handler}}.handleCreateTaskPushNotificationConfig(context, request);
                    return response;
                }

                isolated remote function getTaskPushNotificationConfig({{alias}}:Context context,
                        {{alias}}:GetTaskPushNotificationConfigRequest request)
                        returns {{alias}}:TaskPushNotificationConfig|{{alias}}:Error {
                    var response = {{handler}}.handleGetTaskPushNotificationConfig(context, request);
                    return response;
                }

                isolated remote function listTaskPushNotificationConfigs({{alias}}:Context context,
                        {{alias}}:ListTaskPushNotificationConfigsRequest request)
                        returns {{alias}}:ListTaskPushNotificationConfigsResponse|{{alias}}:Error {
                    var response = {{handler}}.handleListTaskPushNotificationConfigs(context, request);
                    return response;
                }

                isolated remote function deleteTaskPushNotificationConfig({{alias}}:Context context,
                        {{alias}}:DeleteTaskPushNotificationConfigRequest request)
                        returns {{alias}}:Error? {
                    var response = {{handler}}.handleDeleteTaskPushNotificationConfig(context, request);
                    return response;
                }
            """;

    @Override
    public AgentTriggerKind kind() {
        return AgentTriggerKind.A2A;
    }

    @Override
    public boolean isSchemaDriven() {
        return false;
    }

    @Override
    public List<String> imports() {
        return List.of(AI_IMPORT);
    }

    @Override
    public List<String> imports(Map<String, String> formValues) {
        // One HTTP listener is shared only when both bindings are served.
        return Bindings.of(formValues).shared() ? List.of(AI_IMPORT, HTTP_IMPORT) : imports();
    }

    @Override
    public Optional<ServiceInitModel> initModel(GetServiceInitModelContext context) {
        return Optional.of(buildInitModel(context, A2aAgentCard.sourcesOf(context.project()),
                A2aAgentCard.configPorts(context.project())));
    }

    ServiceInitModel buildInitModel(GetServiceInitModelContext context, List<String> sources) {
        return buildInitModel(context, sources, Set.of());
    }

    ServiceInitModel buildInitModel(GetServiceInitModelContext context, List<String> sources,
                                    Set<Integer> configuredPorts) {
        String agent = context.agentName();
        ProjectDeclarations declarations = ProjectDeclarations.parse(sources);
        A2aAgentCard.Defaults defaults = A2aAgentCard.derive(agent, declarations);

        ServiceInitModel model = new ServiceInitModel("a2a-server", "A2A",
                "Attach the agent to A2A so other agents can call it over the A2A protocol.",
                context.orgName(), context.packageName(), MODULE_NAME, context.version(), "agent-a2a", "");
        model.addProperty(CARD_NAME, text("Agent Name", "Shown to calling agents.", defaults.name()));
        model.addProperty(CARD_DESCRIPTION, text("Description",
                "Calling agents read this to decide whether to delegate.", defaults.description()));
        model.addProperty(CARD_VERSION, text("Version", "The version of this agent.", A2aAgentCard.DEFAULT_VERSION));
        model.addProperty(SKILLS, textSet("Skills", "What callers can ask this agent for, one per entry as "
                + "'Name: description'. The card advertises them; leave it empty to advertise none."));
        model.addProperty(INPUT_MODES, select("Input Modes", "What callers may send to the agent.",
                List.of(TEXT_MODE)));
        model.addProperty(OUTPUT_MODES, select("Output Modes", "What the agent replies with.",
                List.of(TEXT_MODE)));
        if (offersJsonRpc(context)) {
            model.addProperty(HTTP_JSON, flag("HTTP+JSON",
                    "Serve the agent over the A2A HTTP+JSON binding.", "true"));
            model.addProperty(JSON_RPC, flag("JSON-RPC",
                    "Serve the agent over the A2A JSON-RPC binding. With both bindings on, they share one port "
                            + "and one Agent Card.", "false"));
        }
        model.addProperty(STREAMING, flag("Streaming",
                "Let callers follow a task as it runs. Adds the streaming and subscribe operations.", "true"));
        model.addProperty(PUSH_NOTIFICATIONS, flag("Push notifications",
                "Let callers register a webhook that is called when a task changes. Adds the four "
                        + "pushNotificationConfigs operations.", "true"));
        model.addProperty(PORT, number("Port", "Each A2A agent needs its own port.",
                String.valueOf(A2aAgentCard.freePort(usedPorts(declarations, configuredPorts)))));
        model.addProperty(PROVIDER, advancedText("Provider",
                "The organization that publishes the agent, shown on the card."));
        model.addProperty(PROVIDER_URL, advancedText("Provider URL", "The organization's website."));
        model.addProperty(PROVIDER_EMAIL, advancedText("Provider contact email",
                "Where callers can reach the people behind the agent."));
        model.addProperty(DOCUMENTATION_URL, advancedText("Documentation URL",
                "A link to human-readable documentation."));
        model.addProperty(ICON_URL, advancedText("Icon URL", "A link to an icon for the agent."));
        model.addProperty(PUBLIC_URL, advancedText("Public URL",
                "Set when callers reach the agent through a gateway or proxy."));
        String executorClass = A2aAgentCard.classBase(agent) + "A2aExecutor";
        model.addProperty(EXISTING_EXECUTOR, hidden("Existing executor",
                String.valueOf(declarations.hasClass(executorClass))));
        model.addProperty(EXISTING_STORE, hidden("Existing task store",
                String.valueOf(declarations.hasVariable(storeVar(agent)))));
        model.addProperty(EXISTING_PORT, hidden("Existing port",
                String.valueOf(declarations.hasVariable(portVar(agent)))));
        model.addProperty(EXISTING_CARD, hidden("Existing card",
                String.valueOf(declarations.hasVariable(cardVar(agent)))));
        model.addProperty(EXISTING_HANDLER, hidden("Existing handler",
                String.valueOf(declarations.hasVariable(handlerVar(agent)))));
        model.addProperty(EXISTING_HTTP_LISTENER, hidden("Existing HTTP listener",
                String.valueOf(declarations.hasVariable(httpListenerVar(agent)))));
        String unsupported = unsupportedReason(context, declarations);
        if (unsupported != null) {
            model.addProperty(UNSUPPORTED, hidden("Unsupported", unsupported));
        }
        return model;
    }

    /**
     * Whether the form offers the JSON-RPC binding. Only a local {@code ballerina/a2a} carries
     * {@code a2a:JsonRpcListener} for now: one picked from the local repository, or one the project pins to it.
     * TODO: offer it for the released {@code ballerina/a2a} that has it, and bump the trigger's version with it.
     */
    private static boolean offersJsonRpc(GetServiceInitModelContext context) {
        return context.isLocalRepository() || pinsLocalA2a(context.project());
    }

    private static boolean pinsLocalA2a(Project project) {
        return project != null && project.currentPackage().manifest().dependencies().stream()
                .anyMatch(dependency -> ORG_NAME.equals(dependency.org().value())
                        && MODULE_NAME.equals(dependency.name().value())
                        && "local".equals(dependency.repository()));
    }

    /**
     * The bindings a filled form asks for. A form without the binding fields, one the library does not offer
     * JSON-RPC for, asks for HTTP+JSON alone.
     *
     * @param httpJson whether the agent is served over the HTTP+JSON binding
     * @param jsonRpc  whether the agent is served over the JSON-RPC binding
     */
    record Bindings(boolean httpJson, boolean jsonRpc) {

        static Bindings of(Map<String, String> formValues) {
            boolean jsonRpc = "true".equalsIgnoreCase(String.valueOf(formValues.get(JSON_RPC)).strip());
            return new Bindings(enabled(formValues.get(HTTP_JSON)), jsonRpc);
        }

        /** Both bindings are served from one HTTP listener, so they need one port and one card. */
        boolean shared() {
            return httpJson && jsonRpc;
        }
    }

    private static Set<Integer> usedPorts(ProjectDeclarations declarations, Set<Integer> configuredPorts) {
        Set<Integer> used = new HashSet<>(declarations.usedPorts());
        used.addAll(configuredPorts);
        return used;
    }

    private static String unsupportedReason(GetServiceInitModelContext context, ProjectDeclarations declarations) {
        if (declarations.serves(listenerVar(context.agentName()))
                || declarations.serves(jsonRpcListenerVar(context.agentName()))) {
            return "This agent is already attached to A2A. Open its A2A service to change it.";
        }
        if (AgentTriggerContext.DURABLE_KIND.equals(context.agentKind())) {
            return "Durable agents can't be attached to A2A yet.";
        }
        String org = context.agentOrgName();
        if (org != null && !org.isBlank() && !AGENT_ORG_NAME.equals(org)) {
            return "Agents from other libraries can't be attached to A2A yet.";
        }
        return null;
    }

    @Override
    public Optional<SchemaDrivenSourceGenerator.ResolvedListener> listener(ModulePartNode rootNode, String alias,
                                                                          Map<String, String> formValues) {
        String agent = formValues.get(AGENT_NAME);
        Bindings bindings = checked(Bindings.of(formValues));
        String listenerVar = listenerVar(agent);
        if (declares(rootNode, listenerVar)) {
            return Optional.of(new SchemaDrivenSourceGenerator.ResolvedListener(listenerVar, null));
        }
        String port = formValues.getOrDefault(PORT, String.valueOf(FIRST_PORT));
        String publicUrl = formValues.get(PUBLIC_URL);
        publicUrl = publicUrl == null ? null : A2aAgentCard.plainText(publicUrl);
        String portDeclaration = "true".equals(formValues.get(EXISTING_PORT)) ? ""
                : "configurable int " + portVar(agent) + " = " + port.strip() + ";\n";
        String publicUrlArgument = publicUrl == null || publicUrl.isBlank() ? ""
                : ", publicUrl = " + A2aAgentCard.quote(publicUrl.strip());
        StringBuilder declaration = new StringBuilder(portDeclaration);
        if (bindings.shared()) {
            String httpListener = httpListenerVar(agent);
            if (!"true".equals(formValues.get(EXISTING_HTTP_LISTENER))) {
                declaration.append("final http:Listener ").append(httpListener).append(" = check new (")
                        .append(portVar(agent)).append(");\n");
            }
            String arguments = httpListener + publicUrlArgument;
            declaration.append("listener ").append(alias).append(":RestListener ").append(listenerVar)
                    .append(" = new (").append(arguments).append(");\n");
            declaration.append("listener ").append(alias).append(":JsonRpcListener ")
                    .append(jsonRpcListenerVar(agent)).append(" = new (").append(arguments).append(");");
        } else {
            String type = bindings.jsonRpc() ? ":JsonRpcListener " : ":RestListener ";
            declaration.append("listener ").append(alias).append(type)
                    .append(listenerVar).append(" = new (").append(portVar(agent)).append(publicUrlArgument)
                    .append(");");
        }
        return Optional.of(new SchemaDrivenSourceGenerator.ResolvedListener(listenerVar, declaration.toString()));
    }

    private static Bindings checked(Bindings bindings) {
        if (!bindings.httpJson() && !bindings.jsonRpc()) {
            throw new GenerationRefusedException(HTTP_JSON, "Choose at least one binding.");
        }
        return bindings;
    }

    /** Whether the file declares a listener or a module variable with this name. */
    private static boolean declares(ModulePartNode rootNode, String name) {
        for (ModuleMemberDeclarationNode member : rootNode.members()) {
            if (member instanceof ListenerDeclarationNode declaration
                    && declaration.variableName().text().strip().equals(name)) {
                return true;
            }
            if (member instanceof ModuleVariableDeclarationNode variable
                    && variable.typedBindingPattern().bindingPattern() instanceof CaptureBindingPatternNode capture
                    && capture.variableName().text().strip().equals(name)) {
                return true;
            }
        }
        return false;
    }

    @Override
    public String serviceBlock(AgentTriggerContext context) {
        checkProvider(context);
        Bindings bindings = checked(Bindings.of(context.formValues()));
        String agent = context.agentVarName();
        String name = text(context, CARD_NAME);
        boolean streaming = enabled(context.formValue(STREAMING));
        boolean push = enabled(context.formValue(PUSH_NOTIFICATIONS));
        String executorClass = "true".equals(context.formValue(EXISTING_EXECUTOR)) ? "" : EXECUTOR_CLASS;
        String storeDecl = "true".equals(context.formValue(EXISTING_STORE)) ? "" : TASK_STORE_DECLARATION;
        String executor = A2aAgentCard.classBase(agent) + "A2aExecutor";
        String cardName = name.isBlank() ? A2aAgentCard.humanize(agent) : name;
        String version = valueOr(text(context, CARD_VERSION), A2aAgentCard.DEFAULT_VERSION);
        List<A2aAgentCard.Skill> skills = A2aAgentCard.skillsFromLines(context.formList(SKILLS));

        if (bindings.shared()) {
            String card = A2aAgentCard.cardLiteral(cardName, text(context, CARD_DESCRIPTION), version, skills,
                    extras(context), "");
            String cardDecl = "true".equals(context.formValue(EXISTING_CARD)) ? ""
                    : CARD_DECLARATION.replace("{{cardVar}}", cardVar(agent)).replace("{{card}}", card);
            String handlerDecl = "true".equals(context.formValue(EXISTING_HANDLER)) ? ""
                    : HANDLER_DECLARATION.replace("{{handlerVar}}", handlerVar(agent));
            String shared = SHARED_DECLARATIONS.replace("{{storeDecl}}", storeDecl)
                    .replace("{{executorClass}}", executorClass).replace("{{cardDecl}}", cardDecl)
                    .replace("{{handlerDecl}}", handlerDecl);
            String rpc = BINDING_SERVICE.replace("{{path}}", "/rpc")
                    .replace("{{listener}}", jsonRpcListenerVar(agent))
                    .replace("{{resources}}", jsonRpcResources(streaming, push));
            String rest = BINDING_SERVICE.replace("{{path}}", "/rest")
                    .replace("{{listener}}", context.listenerVarName())
                    .replace("{{resources}}", restResources(streaming, push));
            return context.fill((shared + rpc + rest).replace("{{cardVar}}", cardVar(agent))
                    .replace("{{handlerVar}}", handlerVar(agent)).replace("{{handler}}", handlerVar(agent))
                    .replace("{{executor}}", executor).replace("{{store}}", storeVar(agent))
                    .replace("{{agent}}", agent));
        }
        String card = A2aAgentCard.cardLiteral(cardName, text(context, CARD_DESCRIPTION), version, skills,
                extras(context), "    ");
        String resources = bindings.jsonRpc() ? jsonRpcResources(streaming, push) : restResources(streaming, push);
        return context.fill(SERVICE_BLOCK)
                .replace("{{storeDecl}}", storeDecl)
                .replace("{{executorClass}}", executorClass)
                .replace("{{store}}", storeVar(agent))
                .replace("{{resources}}", resources)
                .replace("{{handler}}", "self.handler")
                .replace("{{executor}}", executor)
                .replace("{{agent}}", agent)
                .replace("{{alias}}", context.emitAlias())
                .replace("{{card}}", card);
    }

    private static String restResources(boolean streaming, boolean push) {
        return SEND + (streaming ? STREAM : "") + TASKS + (push ? PUSH : "");
    }

    private static String jsonRpcResources(boolean streaming, boolean push) {
        return RPC_SEND + (streaming ? RPC_STREAM : "") + RPC_TASKS + (push ? RPC_PUSH : "");
    }

    /** The card's provider needs both an organization and its URL; the contact email goes with them. */
    private static void checkProvider(AgentTriggerContext context) {
        boolean organization = !isBlank(text(context, PROVIDER));
        boolean url = !isBlank(text(context, PROVIDER_URL));
        boolean email = !isBlank(text(context, PROVIDER_EMAIL));
        if (!organization && (url || email)) {
            throw new GenerationRefusedException(PROVIDER,
                    "Set the provider as well, or clear the provider URL and contact email.");
        }
        if (organization && !url) {
            throw new GenerationRefusedException(PROVIDER_URL,
                    "A provider needs a URL. Set the provider URL, or clear the provider.");
        }
    }

    /**
     * A text field as the user typed it. The form sends a text field as a Ballerina expression, a quoted string or a
     * string template, and the card needs the text itself.
     */
    private static String text(AgentTriggerContext context, String key) {
        String value = context.formValue(key);
        return value == null ? "" : A2aAgentCard.plainText(value);
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    private static boolean enabled(String value) {
        return value == null || !"false".equalsIgnoreCase(value.strip());
    }

    private static A2aAgentCard.Extras extras(AgentTriggerContext context) {
        return new A2aAgentCard.Extras(text(context, PROVIDER), text(context, PROVIDER_URL),
                text(context, DOCUMENTATION_URL), text(context, ICON_URL), text(context, INPUT_MODES),
                text(context, PROVIDER_EMAIL), text(context, OUTPUT_MODES));
    }

    static String listenerVar(String agent) {
        return agent + "A2aListener";
    }

    static String jsonRpcListenerVar(String agent) {
        return agent + "A2aJsonRpcListener";
    }

    static String httpListenerVar(String agent) {
        return agent + "A2aHttpListener";
    }

    static String cardVar(String agent) {
        return agent + "A2aCard";
    }

    static String handlerVar(String agent) {
        return agent + "A2aHandler";
    }

    static String portVar(String agent) {
        return agent + "A2aPort";
    }

    static String storeVar(String agent) {
        return agent + "A2aTaskStore";
    }

    private static String valueOr(String value, String fallback) {
        return value == null || value.isBlank() ? fallback : value;
    }

    private static Value text(String label, String description, String value) {
        return field(label, description, Value.FieldType.TEXT, "string", false, false, value);
    }

    private static Value advancedText(String label, String description) {
        Value value = field(label, description, Value.FieldType.TEXT, "string", true, false, "");
        value.setAdvanced(true);
        return value;
    }

    private static Value select(String label, String description, List<String> choices) {
        List<PropertyType> types = new ArrayList<>();
        types.add(PropertyType.types(Value.FieldType.SINGLE_SELECT, "string"));
        List<String> items = new ArrayList<>(choices);
        return new Value.ValueBuilder()
                .metadata(label, description)
                .types(types)
                .enabled(true)
                .editable(true)
                .optional(false)
                .setItems(new ArrayList<Object>(items))
                .value(choices.get(0))
                .build();
    }

    private static Value textSet(String label, String description) {
        List<PropertyType> types = new ArrayList<>();
        types.add(PropertyType.types(Value.FieldType.TEXT_SET, "string"));
        return new Value.ValueBuilder()
                .metadata(label, description)
                .types(types)
                .enabled(true)
                .editable(true)
                .optional(true)
                .setValues(new ArrayList<Object>())
                .build();
    }

    private static Value flag(String label, String description, String value) {
        return field(label, description, Value.FieldType.FLAG, "boolean", false, false, value);
    }

    private static Value number(String label, String description, String value) {
        return field(label, description, Value.FieldType.NUMBER, "int", false, false, value);
    }

    private static Value hidden(String label, String value) {
        return field(label, label, Value.FieldType.TEXT, "string", true, true, value);
    }

    private static Value field(String label, String description, Value.FieldType type, String ballerinaType,
                               boolean optional, boolean hidden, String value) {
        List<PropertyType> types = new ArrayList<>();
        types.add(PropertyType.types(type, ballerinaType));
        return new Value.ValueBuilder()
                .metadata(label, description)
                .types(types)
                .enabled(true)
                .editable(true)
                .optional(optional)
                .setHidden(hidden)
                .value(value)
                .build();
    }
}
