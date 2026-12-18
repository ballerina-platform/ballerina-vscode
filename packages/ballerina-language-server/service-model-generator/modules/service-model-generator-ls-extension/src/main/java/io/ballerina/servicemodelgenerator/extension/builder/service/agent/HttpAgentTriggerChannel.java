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

import io.ballerina.compiler.syntax.tree.FunctionDefinitionNode;
import io.ballerina.compiler.syntax.tree.ListenerDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModuleMemberDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NodeList;
import io.ballerina.compiler.syntax.tree.ServiceDeclarationNode;
import io.ballerina.compiler.syntax.tree.Token;
import io.ballerina.projects.Document;
import io.ballerina.servicemodelgenerator.extension.connector.SchemaDrivenSourceGenerator;
import io.ballerina.servicemodelgenerator.extension.connector.SchemaDrivenSourceGenerator.HandlerParameter;
import io.ballerina.servicemodelgenerator.extension.model.Codedata;
import io.ballerina.servicemodelgenerator.extension.model.Function;
import io.ballerina.servicemodelgenerator.extension.model.HttpResponse;
import io.ballerina.servicemodelgenerator.extension.model.Parameter;
import io.ballerina.servicemodelgenerator.extension.model.PropertyType;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.ValidationRule;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.util.Constants;
import io.ballerina.servicemodelgenerator.extension.util.HttpUtil;
import io.ballerina.servicemodelgenerator.extension.util.Utils;
import io.ballerina.servicemodelgenerator.extension.validation.GenerationRefusedException;
import io.ballerina.tools.text.LineRange;
import org.eclipse.lsp4j.TextEdit;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentTriggerContext.AGENT_KIND_PROPERTY;
import static io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel.KEY_CONFIGURE_ENDPOINT;
import static io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel.KEY_EXISTING_SERVICE;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.HTTP_PARAM_TYPE_HEADER;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.HTTP_PARAM_TYPE_PAYLOAD;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.NEW_LINE;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.SPACE;

/**
 * Exposes an agent at an HTTP endpoint the user shapes: the request becomes the prompt and the agent's
 * answer becomes the response.
 *
 * @since 1.9.0
 */
public class HttpAgentTriggerChannel implements AgentTriggerChannel {

    static final String ORG_NAME = "ballerina";
    static final String MODULE_NAME = "http";
    static final String BASE_PATH = "basePath";
    static final String PORT = "port";

    private static final String LISTENER_VAR_NAME = "httpDefaultListener";
    private static final String DEFAULT_BASE_PATH = "/agent";
    private static final String DEFAULT_INSTRUCTIONS = "Answer the request.";
    private static final String SOLE_PAYLOAD_LABEL = "Request payload";
    private static final String DEFAULT_PAYLOAD_NAME = "payload";
    private static final String STRING_TYPE = "string";
    private static final String ERROR_TYPE = "error";
    private static final String BODY_FIELD = " body;";
    private static final Pattern PATH_PARAM =
            Pattern.compile("^\\[\\s*([A-Za-z_][A-Za-z0-9_:]*)\\s+([A-Za-z_][A-Za-z0-9_]*)\\s*]$");
    private static final List<String> JSON_SCALARS = List.of("json", STRING_TYPE, "int", "float", "decimal",
            "boolean");
    private static final List<String> NON_JSON_TYPES = List.of("anydata", "any", "xml", "byte", "table", "error",
            "handle", "stream", "future", "map", "readonly");
    private static final List<String> CATCH_ALL_TYPES = List.of("json", "anydata");
    private static final Pattern TYPE_NAME = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*");
    private static final String LISTENER_TYPE = MODULE_NAME + ":Listener";
    private static final String LISTENER_DECLARATION =
            "listener " + LISTENER_TYPE + " " + LISTENER_VAR_NAME + " = http:getDefaultListener();";

    private static final String SERVICE_BLOCK = """
            service {{basePath}} on {{listener}} {
            {{resource}}
            }
            """;

    private static final Pattern PARAM_NAME = Pattern.compile("\\[\\s*([^\\]\\s]+)\\s+[^\\]]*]");
    private static final String DEFAULT_SIGNATURE =
            "resource function post .(@http:Payload string payload) returns string|error ";

    private static final String RESOURCE = """
            {{signature}}{
                do {
                    {{answerType}} result = check {{agentRun}};
            {{return}}    } on fail error err {
                    // handle error
                    return error("unhandled error", err);
                }
            }""";

    private static final String ANSWER_SLOT = "{{answer}}";
    private static final String RESULT = "result";

    private static final String RETURN_ANSWER = "        return {{answer}};" + NEW_LINE;

    private static final String RETURN_ANSWER_AS_BODY = "        return {body: {{answer}}};" + NEW_LINE;

    private static final String INSTANCE_PARAM = "instanceId";
    private static final String EVENT_SIGNATURE =
            "resource function post [string " + INSTANCE_PARAM + "](@http:Payload string payload) returns ";
    private static final List<HandlerParameter> EVENT_PATH_PARAMETERS =
            List.of(new HandlerParameter(STRING_TYPE, INSTANCE_PARAM, true));
    private static final String EVENT_RESOURCE = """
            {{signature}}{
                do {
                    string token = check {{sendData}};
                    {{answerType}} result = check {{agent}}.waitForDataResult({{instance}}, token);
            {{return}}    } on fail error err {
                    return error("unhandled error", err);
                }
            }""";
    private static final String ACCEPTED_STATUS = "http:Accepted";
    private static final String RESPONSE_KEY = "response";
    private static final Pattern MODULE_PREFIX = Pattern.compile("\\b(workflow|management):");
    private static final String ONE_WAY_EVENT_RESOURCE = """
            {{signature}}{
                do {
                    _ = check {{sendData}};
                    return {{acknowledgement}};
                } on fail error err {
                    return error("unhandled error", err);
                }
            }""";

    private static final String RETURN_ANSWER_UNMAPPED =
            "        // TODO: map the agent's result to the declared response type and return it" + NEW_LINE
            + "        return error(\"response mapping not implemented\", result = result);" + NEW_LINE;

    @Override
    public AgentTriggerKind kind() {
        return AgentTriggerKind.HTTP;
    }

    @Override
    public AgentTriggerDeletionScope deletionScope() {
        return AgentTriggerDeletionScope.ENTRY_POINT;
    }

    @Override
    public List<String> imports() {
        return List.of();
    }

    @Override
    public boolean isSchemaDriven() {
        return false;
    }

    @Override
    public Optional<ServiceInitModel> initModel(GetServiceInitModelContext context) {
        ServiceInitModel model = new ServiceInitModel("http-agent", "HTTP Endpoint",
                "Expose the agent at a URL, so anything that can call an API can reach it.",
                context.orgName(), context.packageName(), MODULE_NAME, context.version(), "agent-http", "");
        List<String> served = servedPaths(rootNodeOf(context.document()));
        Value chooser = AgentTriggerChannel.listenerChooser(context);
        if (served.isEmpty()) {
            model.addProperty(BASE_PATH, pathField(served));
            if (chooser != null) {
                model.addProperty(ServiceInitModel.KEY_CONFIGURE_LISTENER, chooser);
            }
        } else {
            model.addProperty(KEY_CONFIGURE_ENDPOINT, endpointChoice(served, chooser));
        }
        return Optional.of(model);
    }

    public static Value pathField(List<String> served) {
        Value field = new Value.ValueBuilder()
                .metadata("Endpoint Path", "The HTTP path this endpoint is served on.")
                .setCodedata(new Codedata("SERVICE_BASE_PATH"))
                .types(List.of(PropertyType.types(Value.FieldType.SERVICE_PATH, "string")))
                .enabled(true)
                .editable(true)
                .optional(false)
                .value(DEFAULT_BASE_PATH)
                .build();
        if (!served.isEmpty()) {
            field.getTypes().getFirst().setValidations(List.of(pathIsFree(served)));
        }
        return field;
    }

    private static ValidationRule pathIsFree(List<String> served) {
        ValidationRule rule = new ValidationRule("common.validate.not.one.of");
        rule.setArgs(Map.of("values", served));
        rule.setMessage("A service already serves this path. Choose \"Use an existing service\" instead.");
        return rule;
    }

    public static Value endpointChoice(List<String> served, Value listenerChooser) {
        Value choice = new Value.ValueBuilder()
                .metadata("Endpoint", "Serve the agent from a new service or one that already exists.")
                .types(List.of(PropertyType.types(Value.FieldType.CHOICE)))
                .enabled(true)
                .editable(true)
                .value("")
                .build();
        choice.setChoices(List.of(createNewChoice(served, listenerChooser), useExistingChoice(served)));
        return choice;
    }

    private static Value createNewChoice(List<String> served, Value listenerChooser) {
        Map<String, Value> properties = new LinkedHashMap<>();
        properties.put(BASE_PATH, pathField(served));
        if (listenerChooser != null) {
            properties.put(ServiceInitModel.KEY_CONFIGURE_LISTENER, listenerChooser);
        }
        return new Value.ValueBuilder()
                .metadata("Create a new service", "Serve the agent at its own path.")
                .types(List.of(PropertyType.types(Value.FieldType.FORM)))
                .enabled(true)
                .editable(true)
                .setProperties(properties)
                .build();
    }

    private static Value useExistingChoice(List<String> served) {
        Value selector = new Value.ValueBuilder()
                .metadata("Select Service", "The endpoint is added to this service, which keeps its path.")
                .types(List.of(PropertyType.types(Value.FieldType.SINGLE_SELECT)))
                .enabled(true)
                .editable(true)
                .optional(false)
                .value(served.getFirst())
                .setItems(new ArrayList<>(served))
                .build();
        return new Value.ValueBuilder()
                .metadata("Use an existing service", "Add the endpoint to a service already in this project.")
                .types(List.of(PropertyType.types(Value.FieldType.FORM)))
                .enabled(false)
                .editable(true)
                .setProperties(new LinkedHashMap<>(Map.of(KEY_EXISTING_SERVICE, selector)))
                .build();
    }

    private static String resourceSignature(Function shaped) {
        return shaped == null ? "post#." : accessor(shaped) + "#" + unescape(resourcePath(shaped));
    }

    private static List<String> declaredResources(NodeList<Node> members) {
        List<String> declared = new ArrayList<>();
        for (Node member : members) {
            if (member instanceof FunctionDefinitionNode function && isResource(function)) {
                declared.add(function.functionName().text().trim().toLowerCase(Locale.ROOT) + "#"
                        + unescape(Utils.getPath(function.relativeResourcePath())));
            }
        }
        return declared;
    }

    // Path parameter names do not tell resources apart: get [string id] and get [string claimId] clash.
    static String pathShape(String signature) {
        return PARAM_NAME.matcher(signature).replaceAll("[$1]");
    }

    private static boolean isResource(FunctionDefinitionNode function) {
        for (Token qualifier : function.qualifierList()) {
            if (Constants.RESOURCE.equals(qualifier.text().trim())) {
                return true;
            }
        }
        return false;
    }

    private static String unescape(String text) {
        return text.replace("\\", "").strip();
    }

    public static List<String> servedPaths(ModulePartNode rootNode) {
        List<String> paths = new ArrayList<>();
        if (rootNode == null) {
            return paths;
        }
        for (ModuleMemberDeclarationNode member : rootNode.members()) {
            if (!(member instanceof ServiceDeclarationNode service) || service.typeDescriptor().isPresent()) {
                continue;
            }
            String path = servedPath(service);
            if (!path.isEmpty() && !paths.contains(path)) {
                paths.add(path);
            }
        }
        return paths;
    }

    private static ModulePartNode rootNodeOf(Document document) {
        return document != null && document.syntaxTree().rootNode() instanceof ModulePartNode rootNode
                ? rootNode : null;
    }

    private static String servedPath(ServiceDeclarationNode service) {
        return unescape(Utils.getPath(service.absoluteResourcePath()));
    }

    @Override
    public Map<String, Value> additionalProperties() {
        return Map.of(INSTRUCTIONS, AgentTriggerChannel.instructionsField(
                "What the agent should do with each request.", DEFAULT_INSTRUCTIONS));
    }

    @Override
    public Map<String, Value> additionalProperties(GetServiceInitModelContext context) {
        if (context.isEventTrigger()) {
            return DurableHttpResources.eventFields();
        }
        if (!AgentTriggerContext.DURABLE_KIND.equals(context.agentKind())) {
            return additionalProperties();
        }
        Map<String, Value> fields = new LinkedHashMap<>(additionalProperties());
        fields.putAll(DurableHttpResources.startFields());
        return fields;
    }

    @Override
    public List<String> imports(Map<String, String> formValues) {
        boolean durable = AgentTriggerContext.DURABLE_KIND.equals(formValues.get(AGENT_KIND_PROPERTY));
        boolean durableStart = durable
                && formValues.getOrDefault(AgentTriggerContext.EVENT_CHANNEL_PROPERTY, "").isBlank();
        return durableStart ? DurableHttpResources.startImports(formValues) : imports();
    }

    @Override
    public Optional<SchemaDrivenSourceGenerator.ResolvedListener> listener(ModulePartNode rootNode, String alias,
                                                                          Map<String, String> formValues) {
        String port = formValues.get(PORT);
        String customName = formValues.get(ServiceInitModel.KEY_LISTENER_VAR_NAME);
        if (port != null && !port.isBlank() && customName != null && !customName.isBlank()) {
            return Optional.of(new SchemaDrivenSourceGenerator.ResolvedListener(customName.strip(),
                    "listener " + LISTENER_TYPE + " " + customName.strip() + " = new (" + port.strip() + ");"));
        }
        for (ModuleMemberDeclarationNode member : rootNode.members()) {
            if (member instanceof ListenerDeclarationNode declaration
                    && declaration.toSourceCode().contains(LISTENER_TYPE)) {
                return Optional.of(new SchemaDrivenSourceGenerator.ResolvedListener(
                        declaration.variableName().text().strip(), null));
            }
        }
        return Optional.of(new SchemaDrivenSourceGenerator.ResolvedListener(LISTENER_VAR_NAME,
                LISTENER_DECLARATION));
    }

    @Override
    public Optional<List<TextEdit>> appendToExistingService(ModulePartNode rootNode,
                                                            AgentTriggerContext context) {
        String wanted = context.formValue(KEY_EXISTING_SERVICE).strip();
        if (wanted.isEmpty()) {
            return Optional.empty();
        }
        for (ModuleMemberDeclarationNode member : rootNode.members()) {
            if (!(member instanceof ServiceDeclarationNode service) || service.typeDescriptor().isPresent()
                    || !wanted.equals(servedPath(service))) {
                continue;
            }
            NodeList<Node> members = service.members();
            List<String> declared = declaredResources(members).stream().map(HttpAgentTriggerChannel::pathShape)
                    .toList();
            List<DurableHttpResources.Resource> resources = resources(context);
            for (DurableHttpResources.Resource resource : resources) {
                if (declared.contains(pathShape(resource.signature()))) {
                    throw new GenerationRefusedException(KEY_EXISTING_SERVICE, wanted
                            + " already has a '" + resource.signature().replace('#', ' ')
                            + "' resource. Change the HTTP method or the resource path.");
                }
            }
            LineRange lastMember = members.isEmpty() ? service.openBraceToken().lineRange()
                    : members.get(members.size() - 1).lineRange();
            return Optional.of(List.of(new TextEdit(Utils.toRange(lastMember.endLine()),
                    NEW_LINE + NEW_LINE + joined(resources))));
        }
        return Optional.empty();
    }

    @Override
    public String serviceBlock(AgentTriggerContext context) {
        return context.fill(SERVICE_BLOCK)
                .replace("{{basePath}}", context.servicePath(BASE_PATH, DEFAULT_BASE_PATH))
                .replace("{{resource}}", joined(resources(context)));
    }

    // Each resource with the signature it is matched on in an existing service.
    private static List<DurableHttpResources.Resource> resources(AgentTriggerContext context) {
        Function shaped = context.initForm().getResource();
        DurableHttpResources.requestIdVariable(context).ifPresent(variable -> dropPathParameter(shaped, variable));
        if (context.isDurable() && !context.isEventTrigger()) {
            String prompt = durablePrompt(context, shaped);
            return durableResources(context, shaped).stream()
                    .map(resource -> new DurableHttpResources.Resource(unescape(resource.signature()),
                            withModulePrefixes(context, AgentTriggerChannel.indent(resource.source()))
                                    .replace(DurableHttpResources.PROMPT_SLOT, prompt)))
                    .toList();
        }
        String source = context.isEventTrigger() ? withModulePrefixes(context, eventResource(context, shaped))
                : shaped == null ? defaultResource(context) : shapedResource(context, shaped);
        return List.of(new DurableHttpResources.Resource(resourceSignature(shaped), source));
    }

    // Generated code names the workflow modules by their default prefixes; the file may import them under others.
    private static String withModulePrefixes(AgentTriggerContext context, String source) {
        Map<String, String> prefixes = Map.of(
                "workflow", context.formValues().getOrDefault(AgentTriggerContext.WORKFLOW_PREFIX, "workflow"),
                "management", context.formValues().getOrDefault(AgentTriggerContext.MANAGEMENT_PREFIX, "management"));
        return MODULE_PREFIX.matcher(source)
                .replaceAll(match -> Matcher.quoteReplacement(prefixes.get(match.group(1)) + ":"));
    }

    private static String joined(List<DurableHttpResources.Resource> resources) {
        return resources.stream().map(DurableHttpResources.Resource::source)
                .collect(Collectors.joining(NEW_LINE + NEW_LINE));
    }

    private static List<DurableHttpResources.Resource> durableResources(AgentTriggerContext context,
                                                                       Function shaped) {
        String parameters = shaped == null ? "(@http:Payload string " + DEFAULT_PAYLOAD_NAME + ")"
                : signatureParameters(context, shaped);
        String payload = payloadName(shaped);
        boolean typed = hasTypedInput(context, payload);
        if (typed) {
            requireInputTypedPayload(context, shaped);
        }
        return DurableHttpResources.startResources(context, shaped == null ? "post" : accessor(shaped),
                shaped == null ? "." : resourcePath(shaped), parameters, typed ? payload : null, shaped);
    }

    // The agent validates its input against the declared type, so the payload must already be that type.
    private static void requireInputTypedPayload(AgentTriggerContext context, Function shaped) {
        String declared = context.formValue(AgentTriggerContext.AGENT_INPUT_TYPE).strip();
        String payloadType = shaped == null ? STRING_TYPE
                : DurableHttpResources.payloadParameter(shaped).map(p -> valueOf(p.getType())).orElse(null);
        if (!declared.equals(payloadType)) {
            throw new GenerationRefusedException(DEFAULT_PAYLOAD_NAME, context.agentVarName() + " takes "
                    + declared + " input. Set the payload type to " + declared + ".");
        }
    }

    // An agent that declares its input type takes the payload as that input, so the prompt is the instructions alone.
    private static String durablePrompt(AgentTriggerContext context, Function shaped) {
        List<HandlerParameter> carried = shaped == null
                ? List.of(new HandlerParameter(STRING_TYPE, DEFAULT_PAYLOAD_NAME, true)) : promptParameters(shaped);
        return AgentPromptBuilder.promptExpression(context.formValue(INSTRUCTIONS), DEFAULT_INSTRUCTIONS,
                SOLE_PAYLOAD_LABEL, hasTypedInput(context, payloadName(shaped)) ? List.of() : carried);
    }

    private static boolean hasTypedInput(AgentTriggerContext context, String payload) {
        return payload != null && !context.formValue(AgentTriggerContext.AGENT_INPUT_TYPE).isBlank();
    }

    static String payloadName(Function shaped) {
        if (shaped == null) {
            return DEFAULT_PAYLOAD_NAME;
        }
        return DurableHttpResources.payloadParameter(shaped).map(parameter -> valueOf(parameter.getName()))
                .orElse(null);
    }

    // The parameter list of the shaped signature: its return type is the durable trigger's own.
    private static String signatureParameters(AgentTriggerContext context, Function shaped) {
        String signature = shapedSignature(context, shaped);
        return signature.substring(0, parametersEnd(signature) + 1);
    }

    private static String shapedResource(AgentTriggerContext context, Function shaped) {
        // A durable `run` returns the instance id, not the answer, so it can't be mapped to the shaped response.
        return body(context, shapedHeader(context, shaped), answer(shaped), promptParameters(shaped));
    }

    private static String shapedHeader(AgentTriggerContext context, Function shaped) {
        return "resource function " + accessor(shaped) + SPACE + resourcePath(shaped)
                + shapedSignature(context, shaped);
    }

    private static String shapedSignature(AgentTriggerContext context, Function shaped) {
        List<String> newTypeDefinitions = new ArrayList<>();
        Map<String, String> importsForMainBal = new LinkedHashMap<>();
        String signature = HttpUtil.generateHttpResourceSignature(shaped, newTypeDefinitions, importsForMainBal,
                context.auxiliaryImports(), true);
        context.auxiliaryTypes().addAll(newTypeDefinitions);
        if (!newTypeDefinitions.isEmpty()) {
            // Each definition includes an `http:` status-code record.
            context.auxiliaryImports().put(MODULE_NAME, "ballerina/" + MODULE_NAME);
        }
        return signature;
    }

    private static String eventResource(AgentTriggerContext context, Function shaped) {
        boolean oneWay = context.eventResponse().isEmpty();
        String header = shaped == null ? EVENT_SIGNATURE + (oneWay ? "http:Accepted" : context.eventResponse())
                + "|error " : shapedHeader(context, shaped);
        DurableHttpResources.Instance resolved = DurableHttpResources.instance(context, shaped,
                DurableHttpResources.PATH_PARAMETER, shaped == null ? EVENT_PATH_PARAMETERS : pathParameters(shaped));
        header = DurableHttpResources.withParameter(header, resolved.addedParameter());
        String instance = resolved.expression();
        String sendData = "%s.sendData(%s, \"%s\", %s)".formatted(context.agentVarName(), instance,
                context.eventChannel(), dataExpression(shaped));
        if (oneWay) {
            return AgentTriggerChannel.indent(ONE_WAY_EVENT_RESOURCE)
                    .replace("{{acknowledgement}}", acknowledgement(shaped))
                    .replace("{{signature}}", header)
                    .replace("{{sendData}}", sendData);
        }
        Answer answer = shaped == null ? Answer.of(context.eventResponse(), false) : answer(shaped);
        return AgentTriggerChannel.indent(EVENT_RESOURCE.replace("{{return}}", returnStatement(answer))
                        .replace(ANSWER_SLOT, RESULT))
                .replace("{{signature}}", header)
                .replace("{{answerType}}", answer.type())
                .replace("{{agent}}", context.agentVarName())
                .replace("{{instance}}", instance)
                .replace("{{sendData}}", sendData);
    }

    // The closing parenthesis of a signature's parameter list.
    static int parametersEnd(String signature) {
        int returns = signature.lastIndexOf(") returns ");
        return returns < 0 ? signature.lastIndexOf(')') : returns;
    }

    private static String dataExpression(Function shaped) {
        if (shaped == null) {
            return DEFAULT_PAYLOAD_NAME;
        }
        List<Parameter> parameters = shaped.getParameters() == null ? List.of() : shaped.getParameters();
        List<Parameter> carrying = parameters.stream()
                .filter(parameter -> parameter.isEnabled() && valueOf(parameter.getName()) != null
                        && !HTTP_PARAM_TYPE_HEADER.equals(parameter.getHttpParamType()))
                .toList();
        return carrying.stream()
                .filter(parameter -> HTTP_PARAM_TYPE_PAYLOAD.equals(parameter.getHttpParamType()))
                .findFirst()
                .or(() -> carrying.stream().findFirst())
                .map(parameter -> valueOf(parameter.getName()))
                .orElseThrow(() -> new GenerationRefusedException(DEFAULT_PAYLOAD_NAME,
                        "Add a payload parameter to carry the data sent on the channel."));
    }

    private static String defaultResource(AgentTriggerContext context) {
        List<HandlerParameter> parameters = List.of(new HandlerParameter(STRING_TYPE, DEFAULT_PAYLOAD_NAME, true));
        return body(context, DEFAULT_SIGNATURE, Answer.text(false), parameters);
    }

    private static String body(AgentTriggerContext context, String header, Answer answer,
                               List<HandlerParameter> parameters) {
        Answer bound = context.typedAnswer() ? typedAnswer(answer, context.runShape()) : answer;
        boolean asText = context.typedAnswer() && STRING_TYPE.equals(answer.type());
        String resource = RESOURCE.replace("{{return}}", returnStatement(bound))
                .replace(ANSWER_SLOT, asText ? RESULT + ".toString()" : RESULT);
        String promptExpression = AgentPromptBuilder.promptExpression(context.formValue(INSTRUCTIONS),
                DEFAULT_INSTRUCTIONS, SOLE_PAYLOAD_LABEL, parameters);
        return context.withAgentAnswer(AgentTriggerChannel.indent(resource)
                .replace("{{signature}}", header)
                .replace("{{answerType}}", bound.type()), promptExpression);
    }

    // A typed agent's run returns its own type, which a declared response takes only when it is that type or wider.
    private static Answer typedAnswer(Answer declared, AgentRunShape runShape) {
        String type = declared.type();
        boolean fits = STRING_TYPE.equals(type) || type.equals(runShape.answerType()) || "anydata".equals(type)
                || "json".equals(type) && runShape.json();
        return new Answer(runShape.answerType(), declared.wrapped(), declared.deliverable() && fits);
    }

    private record Answer(String type, boolean wrapped, boolean deliverable) {

        static Answer text(boolean wrapped) {
            return new Answer(STRING_TYPE, wrapped, true);
        }

        // `run` is dependently typed, so the declared type binds the answer — but only a subtype of `json`.
        static Answer of(String declared, boolean wrapped) {
            if (declared == null || declared.isBlank()) {
                return text(wrapped);
            }
            String type = declared.strip();
            return isJsonBindable(type) ? new Answer(type, wrapped, true)
                    : new Answer(STRING_TYPE, wrapped, false);
        }

        static Answer union(List<Answer> members) {
            return new Answer(String.join("|", members.stream().map(Answer::type).distinct().toList()), false, true);
        }
    }

    private static String returnStatement(Answer answer) {
        if (!answer.deliverable()) {
            return RETURN_ANSWER_UNMAPPED;
        }
        return answer.wrapped() ? RETURN_ANSWER_AS_BODY : RETURN_ANSWER;
    }

    private static String accessor(Function shaped) {
        Value accessor = shaped.getAccessor();
        String value = accessor == null ? null : accessor.getValue();
        return value == null || value.isBlank() ? "post" : value.strip().toLowerCase(Locale.ROOT);
    }

    private static String resourcePath(Function shaped) {
        Value name = shaped.getName();
        String value = name == null ? null : name.getValue();
        return value == null || value.isBlank() ? "." : value.strip();
    }

    private static Answer answer(Function shaped) {
        List<HttpResponse> responses = narrowed(successFirst(answerResponses(shaped)));
        if (responses.isEmpty()) {
            return Answer.text(false);
        }
        List<Answer> candidates = responses.stream().map(response -> answerFor(response, shaped)).toList();
        // A status-code record is not `anydata`, and one unbindable member would poison the whole union.
        boolean unionable = candidates.size() > 1
                && candidates.stream().noneMatch(candidate -> candidate.wrapped() || !candidate.deliverable());
        return unionable ? Answer.union(candidates) : candidates.getFirst();
    }

    // A 4xx or 5xx body describes a failure, so it carries the answer only when no 2xx response is declared.
    private static List<HttpResponse> successFirst(List<HttpResponse> responses) {
        List<HttpResponse> success = responses.stream()
                .filter(response -> valueOf(response.getStatusCode()).startsWith("2"))
                .toList();
        return success.isEmpty() ? responses : success;
    }

    // A catch-all subsumes every specific member, leaving it unreachable, so it yields to them; a response
    // without a body cannot carry the answer, so it yields to both.
    private static List<HttpResponse> narrowed(List<HttpResponse> responses) {
        List<HttpResponse> bodied = responses.stream()
                .filter(response -> valueOf(response.getBody()) != null)
                .toList();
        List<HttpResponse> specific = bodied.stream()
                .filter(response -> !CATCH_ALL_TYPES.contains(valueOf(response.getBody())))
                .toList();
        if (!specific.isEmpty()) {
            return specific;
        }
        return bodied.isEmpty() ? responses : bodied;
    }

    private static Answer answerFor(HttpResponse response, Function shaped) {
        String emitted = HttpUtil.getStatusCodeResponse(response, new ArrayList<>(), new LinkedHashMap<>(),
                new LinkedHashMap<>(), defaultStatusCode(shaped));
        String body = valueOf(response.getBody());
        if (emitted != null && body != null && !emitted.equals(body) && emitted.contains(BODY_FIELD)) {
            return Answer.of(body, true);
        }
        return Answer.of(emitted != null && !emitted.isBlank() ? emitted : body, false);
    }

    private static boolean isJsonBindable(String declared) {
        String element = elementType(declared);
        // A named type is taken on trust: only the semantic model can tell whether its fields are json-compatible.
        return JSON_SCALARS.contains(element)
                || TYPE_NAME.matcher(element).matches() && !NON_JSON_TYPES.contains(element);
    }

    private static String elementType(String declared) {
        String element = declared.strip();
        while (true) {
            if (element.endsWith("[]")) {
                element = element.substring(0, element.length() - 2).strip();
            } else if (element.endsWith("?")) {
                element = element.substring(0, element.length() - 1).strip();
            } else {
                return element;
            }
        }
    }

    private static List<HttpResponse> answerResponses(Function shaped) {
        if (shaped.getReturnType() == null || shaped.getReturnType().getResponses() == null) {
            return List.of();
        }
        return shaped.getReturnType().getResponses().stream()
                .filter(HttpResponse::isEnabled)
                .filter(response -> !ERROR_TYPE.equals(valueOf(response.getBody()))
                        && !ERROR_TYPE.equals(valueOf(response.getType())))
                .filter(response -> Objects.nonNull(valueOf(response.getStatusCode())))
                .toList();
    }

    // A one-way event replies with the endpoint's own success status, which need not be 202, and no body.
    private static String acknowledgement(Function shaped) {
        Optional<String> status = (shaped == null ? List.<HttpResponse>of() : answerResponses(shaped)).stream()
                .findFirst()
                .map(response -> HttpUtil.getStatusCodeResponse(response, new ArrayList<>(), new LinkedHashMap<>(),
                        new LinkedHashMap<>(), defaultStatusCode(shaped)));
        if (status.isPresent() && !status.get().startsWith("http:")) {
            throw new GenerationRefusedException(RESPONSE_KEY, "This event has no reply, so its success response "
                    + "carries no body. Remove the body type from the response.");
        }
        return status.filter(code -> !ACCEPTED_STATUS.equals(code)).map(code -> "<" + code + ">{}")
                .orElse("http:ACCEPTED");
    }

    private static int defaultStatusCode(Function shaped) {
        return "post".equals(accessor(shaped)) ? 201 : 200;
    }

    private static List<HandlerParameter> promptParameters(Function shaped) {
        List<HandlerParameter> parameters = new ArrayList<>(pathParameters(shaped));
        for (Parameter parameter : shaped.getParameters() == null ? List.<Parameter>of() : shaped.getParameters()) {
            if (!parameter.isEnabled() || HTTP_PARAM_TYPE_HEADER.equals(parameter.getHttpParamType())) {
                continue;
            }
            String type = valueOf(parameter.getType());
            String name = valueOf(parameter.getName());
            if (type == null || name == null) {
                continue;
            }
            parameters.add(new HandlerParameter(type, name, true));
        }
        return parameters;
    }

    // The ID now comes from a query or header of the same name, so a path parameter would declare it twice.
    private static void dropPathParameter(Function shaped, String variable) {
        if (shaped == null || shaped.getName() == null) {
            return;
        }
        String kept = Arrays.stream(resourcePath(shaped).split("/"))
                .filter(segment -> !isPathParameterNamed(segment, variable))
                .collect(Collectors.joining("/"));
        shaped.getName().setValue(kept.isEmpty() ? "." : kept);
    }

    private static boolean isPathParameterNamed(String segment, String variable) {
        Matcher matcher = PATH_PARAM.matcher(segment.strip());
        return matcher.matches() && matcher.group(2).equals(variable);
    }

    static List<HandlerParameter> pathParameters(Function shaped) {
        List<HandlerParameter> parameters = new ArrayList<>();
        for (String segment : resourcePath(shaped).split("/")) {
            Matcher matcher = PATH_PARAM.matcher(segment.strip());
            if (matcher.matches()) {
                parameters.add(new HandlerParameter(matcher.group(1), matcher.group(2), true));
            }
        }
        return parameters;
    }

    static String valueOf(Value value) {
        if (value == null || value.getValue() == null || value.getValue().isBlank()) {
            return null;
        }
        return value.getValue().strip();
    }

}
