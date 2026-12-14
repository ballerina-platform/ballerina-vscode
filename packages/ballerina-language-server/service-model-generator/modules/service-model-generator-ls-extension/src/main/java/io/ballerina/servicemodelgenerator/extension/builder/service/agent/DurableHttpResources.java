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

import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.RecordFieldNode;
import io.ballerina.compiler.syntax.tree.RecordFieldWithDefaultValueNode;
import io.ballerina.compiler.syntax.tree.RecordTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.TypeDefinitionNode;
import io.ballerina.compiler.syntax.tree.TypeReferenceNode;
import io.ballerina.modelgenerator.commons.IdentifierUtil;
import io.ballerina.servicemodelgenerator.extension.connector.SchemaDrivenSourceGenerator.HandlerParameter;
import io.ballerina.servicemodelgenerator.extension.model.Function;
import io.ballerina.servicemodelgenerator.extension.model.Parameter;
import io.ballerina.servicemodelgenerator.extension.model.PropertyType;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.validation.GenerationRefusedException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static io.ballerina.servicemodelgenerator.extension.util.Constants.HTTP_PARAM_TYPE_HEADER;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.HTTP_PARAM_TYPE_PAYLOAD;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.HTTP_PARAM_TYPE_QUERY;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.NEW_LINE;

/**
 * The HTTP resources a durable agent's triggers generate: the start endpoint with its status, result and cancel
 * endpoints, and how a request names the instance it addresses.
 *
 * @since 1.9.0
 */
public final class DurableHttpResources {

    static final String INSTANCE_ID = "instanceId";
    static final String INSTANCE_ID_SOURCE = "instanceIdSource";
    static final String INSTANCE_ID_NAME = "instanceIdName";
    static final String IF_RUNNING = "ifRunning";
    static final String RESPOND_WITH = "respondWith";
    static final String RESULT_TIMEOUT = "resultTimeout";
    static final String ADD_STATUS = "addStatusEndpoint";
    static final String ADD_RESULT = "addResultEndpoint";
    static final String ADD_CANCEL = "addCancelEndpoint";

    static final String PATH_PARAMETER = "Path Parameter";
    static final String QUERY_PARAMETER = "Query Parameter";
    static final String HEADER = "Header";
    static final String PAYLOAD_FIELD = "Payload Field";
    static final String REJECT = "Reject the Request";
    static final String USE_EXISTING = "Use the Running Instance";

    // Stands for the prompt until the resource is indented, so the prompt's own lines keep their text.
    static final String PROMPT_SLOT = "{{prompt}}";
    static final String WORKFLOW_MODULE = "ballerina/workflow";
    static final String MANAGEMENT_MODULE = "ballerina/workflow.management";

    private static final String DEFAULT_TIMEOUT = "30";
    private static final String STRING_TYPE = "string";
    // The index of "From Request" among the Instance ID choices.
    private static final int FROM_REQUEST_CHOICE = 1;
    private static final List<String> SCALAR_PAYLOADS = List.of("string", "json", "anydata", "xml", "byte[]", "int",
            "float", "decimal", "boolean");

    // A resource to emit, with the method#path it is matched on in a service.
    record Resource(String signature, String source) {
    }

    // How a request names the instance: the expression to read it, and a parameter to add when it is missing.
    record Instance(String expression, String addedParameter) {
    }

    private DurableHttpResources() {
    }

    static Map<String, Value> startFields() {
        Map<String, Value> fields = new LinkedHashMap<>();
        fields.put(INSTANCE_ID, choice("Instance ID",
                "How each run gets its instance ID, which later calls use to send data or read the result.",
                form("Generate", "A new ID is generated for each run.", Map.of()),
                form("From Request", "The caller supplies the ID, so a retried request reaches the same run.",
                        fromRequestFields())));
        fields.put(RESPOND_WITH, choice("Respond With", "What the endpoint replies with once the run starts.",
                form("Instance ID", "Replies at once with 202 Accepted. The run continues in the background.",
                        Map.of()),
                form("Agent Result", "Waits for the run to finish. Replies with 202 and the instance ID if it "
                        + "takes longer than the timeout.", Map.of(RESULT_TIMEOUT, number("Timeout (Seconds)",
                        "How long to wait for the result.", DEFAULT_TIMEOUT)))));
        fields.put(ADD_STATUS, flag("Add Status Endpoint", "Adds a GET endpoint that returns the run's status.",
                true));
        fields.put(ADD_RESULT, flag("Add Result Endpoint",
                "Adds a GET endpoint that returns the agent's answer, or 202 while the run is not done.", true));
        fields.put(ADD_CANCEL, flag("Add Cancel Endpoint", "Adds a DELETE endpoint that cancels the run.", false));
        return fields;
    }

    static Map<String, Value> eventFields() {
        Map<String, Value> fields = new LinkedHashMap<>();
        fields.put(INSTANCE_ID_SOURCE, select("Instance ID Source", "Where the request carries the ID of the run "
                + "that receives the data.", List.of(PATH_PARAMETER, QUERY_PARAMETER, HEADER, PAYLOAD_FIELD),
                PATH_PARAMETER));
        fields.put(INSTANCE_ID_NAME, text("Instance ID Name",
                "The parameter, header or payload field that carries the ID.", INSTANCE_ID));
        return fields;
    }

    private static Map<String, Value> fromRequestFields() {
        Map<String, Value> fields = new LinkedHashMap<>();
        fields.put(INSTANCE_ID_SOURCE, select("Source", "Where the request carries the ID.",
                List.of(QUERY_PARAMETER, PATH_PARAMETER, HEADER, PAYLOAD_FIELD), QUERY_PARAMETER));
        fields.put(INSTANCE_ID_NAME, text("Name", "The parameter, header or payload field that carries the ID.",
                INSTANCE_ID));
        fields.put(IF_RUNNING, select("If Already Running", "What happens when a run with this ID is running.",
                List.of(REJECT, USE_EXISTING), REJECT));
        return fields;
    }

    /** The modules the start trigger's resources use, besides {@code ballerina/http}. */
    static List<String> startImports(Map<String, String> formValues) {
        List<String> modules = new ArrayList<>();
        if (rejectsRunning(formValues) || waitsForResult(formValues) || isOn(formValues, ADD_STATUS)
                || isOn(formValues, ADD_RESULT)) {
            modules.add(WORKFLOW_MODULE);
        }
        if (isOn(formValues, ADD_CANCEL)) {
            modules.add(MANAGEMENT_MODULE);
        }
        return modules;
    }

    /** The start endpoint, first, and the status, result and cancel endpoints the form asked for. */
    static List<Resource> startResources(AgentTriggerContext context, String method, String path, String parameters,
                                         String input, Function shaped) {
        boolean fromRequest = context.formValues().containsKey(INSTANCE_ID_SOURCE);
        Instance instance = fromRequest ? fromRequest(context, shaped) : null;
        String signatureParams = instance == null ? parameters : withParameter(parameters, instance.addedParameter());
        List<Resource> resources = new ArrayList<>();
        resources.add(new Resource(method + "#" + path,
                startEndpoint(context, method, path, signatureParams, input, instance)));
        boolean idInPath = fromRequest && PATH_PARAMETER.equals(source(context, QUERY_PARAMETER));
        resources.addAll(readEndpoints(context, idInPath ? path : underPath(path), idInPath
                ? instance.expression() : INSTANCE_ID));
        return resources;
    }

    private static Instance fromRequest(AgentTriggerContext context, Function shaped) {
        try {
            return instance(context, shaped, QUERY_PARAMETER,
                    shaped == null ? List.of() : HttpAgentTriggerChannel.pathParameters(shaped));
        } catch (GenerationRefusedException refused) {
            throw refused.under(INSTANCE_ID + ".choices." + FROM_REQUEST_CHOICE);
        }
    }

    private static String underPath(String path) {
        String idSegment = "[string " + INSTANCE_ID + "]";
        return ".".equals(path) ? idSegment : path + "/" + idSegment;
    }

    private static List<Resource> readEndpoints(AgentTriggerContext context, String base, String idVar) {
        String agent = context.agentVarName();
        Map<String, String> values = context.formValues();
        List<Resource> resources = new ArrayList<>();
        if (isOn(values, ADD_STATUS)) {
            resources.add(new Resource("get#" + base, statusEndpoint(agent, base, idVar)));
        }
        if (isOn(values, ADD_RESULT)) {
            resources.add(new Resource("get#" + base + "/result", resultEndpoint(agent, base + "/result", idVar)));
        }
        if (isOn(values, ADD_CANCEL)) {
            resources.add(new Resource("delete#" + base, cancelEndpoint(base, idVar)));
        }
        return resources;
    }

    private static String startEndpoint(AgentTriggerContext context, String method, String path, String parameters,
                                        String input, Instance instance) {
        boolean rejects = rejectsRunning(context.formValues());
        boolean waits = waitsForResult(context.formValues());
        String run = runCall(context.agentVarName(), input, instance, instance != null && !rejects);
        StringBuilder body = new StringBuilder(rejects ? rejectingStart(run, instance, waits)
                : "string " + (waits ? "started" : "result") + " = check " + run + ";" + NEW_LINE);
        body.append(waits ? waitForAnswer(context) : "return <http:Accepted>{body: {instanceId: "
                + (rejects ? "check result" : "result") + "}};");
        String returns = (waits ? "json|" : "") + "http:Accepted|" + (rejects ? "http:Conflict|" : "") + "error";
        return "resource function " + method + " " + path + parameters + " returns " + returns + " {" + NEW_LINE
                + "    do {" + NEW_LINE
                + indentBy(body.toString(), "        ") + NEW_LINE
                + "    } on fail error err {" + NEW_LINE
                + "        // handle error" + NEW_LINE
                + "        return error(\"unhandled error\", err);" + NEW_LINE
                + "    }" + NEW_LINE
                + "}";
    }

    private static String runCall(String agent, String input, Instance instance, boolean useExisting) {
        String inputArg = input == null ? "" : ", " + input;
        if (instance == null) {
            return agent + ".run(" + PROMPT_SLOT + inputArg + ")";
        }
        return agent + ".runWithId(" + instance.expression() + ", " + PROMPT_SLOT + inputArg
                + (useExisting ? ", ifRunning = workflow:USE_EXISTING" : "") + ")";
    }

    // Not "instanceId" for the started run: the request's own ID parameter may already have that name.
    private static String rejectingStart(String run, Instance instance, boolean waits) {
        return "string|error result = " + run + ";" + NEW_LINE
                + "if result is workflow:InstanceAlreadyExistsError {" + NEW_LINE
                + "    return <http:Conflict>{body: {instanceId: " + instance.expression()
                + ", message: result.message()}};" + NEW_LINE
                + "}" + NEW_LINE
                + (waits ? "string started = check result;" + NEW_LINE : "");
    }

    private static String waitForAnswer(AgentTriggerContext context) {
        return "json|error answer = " + context.agentVarName() + ".waitForResult(started, timeout = {seconds: "
                + timeout(context) + "});" + NEW_LINE
                + "if answer is workflow:WorkflowInProgressError {" + NEW_LINE
                + "    return <http:Accepted>{body: {instanceId: started}};" + NEW_LINE
                + "}" + NEW_LINE
                + "return check answer;";
    }

    private static String statusEndpoint(String agent, String path, String idVar) {
        return "resource function get " + path + "() returns json|http:NotFound|error {" + NEW_LINE
                + "    workflow:InstanceStatus|error status = " + agent + ".getStatus(" + idVar + ");" + NEW_LINE
                + "    if status is workflow:InstanceNotFoundError {" + NEW_LINE
                + "        return http:NOT_FOUND;" + NEW_LINE
                + "    }" + NEW_LINE
                + "    return {instanceId: " + idVar + ", status: check status};" + NEW_LINE
                + "}";
    }

    private static String resultEndpoint(String agent, String path, String idVar) {
        return "resource function get " + path + "() returns json|http:Accepted|http:NotFound|error {" + NEW_LINE
                + "    json|error result = " + agent + ".getResult(" + idVar + ");" + NEW_LINE
                + "    if result is workflow:WorkflowInProgressError {" + NEW_LINE
                + "        return <http:Accepted>{body: {instanceId: " + idVar + "}};" + NEW_LINE
                + "    }" + NEW_LINE
                + "    if result is workflow:InstanceNotFoundError {" + NEW_LINE
                + "        return http:NOT_FOUND;" + NEW_LINE
                + "    }" + NEW_LINE
                + "    return result;" + NEW_LINE
                + "}";
    }

    private static String cancelEndpoint(String path, String idVar) {
        return "resource function delete " + path + "() returns http:Accepted|error {" + NEW_LINE
                + "    check management:cancelWorkflow(" + idVar + ", \"\");" + NEW_LINE
                + "    return http:ACCEPTED;" + NEW_LINE
                + "}";
    }

    /** Reads the instance ID from where the form says the request carries it. */
    static Instance instance(AgentTriggerContext context, Function shaped, String defaultSource,
                             List<HandlerParameter> inPath) {
        String name = unquote(context.formValue(INSTANCE_ID_NAME));
        String wanted = name.isEmpty() ? INSTANCE_ID : name;
        return switch (source(context, defaultSource)) {
            case QUERY_PARAMETER -> queryInstance(shaped, wanted);
            case HEADER -> headerInstance(shaped, wanted);
            case PAYLOAD_FIELD -> payloadFieldInstance(context, shaped, wanted);
            default -> pathInstance(inPath, wanted, name.isEmpty() || INSTANCE_ID.equals(name));
        };
    }

    private static String source(AgentTriggerContext context, String defaultSource) {
        String source = unquote(context.formValue(INSTANCE_ID_SOURCE));
        return source.isEmpty() ? defaultSource : source;
    }

    private static Instance pathInstance(List<HandlerParameter> inPath, String wanted, boolean anyWillDo) {
        Optional<HandlerParameter> named = inPath.stream().filter(p -> wanted.equals(p.name())).findFirst();
        // The default name falls back to the path's first parameter, as event endpoints did before naming one.
        Optional<HandlerParameter> found = named.isPresent() || !anyWillDo ? named : inPath.stream().findFirst();
        return found.map(p -> idOf(p.name(), p.type()))
                .orElseThrow(() -> new GenerationRefusedException(INSTANCE_ID_NAME, "Add a path parameter named "
                        + wanted + " to the resource path, such as [string " + wanted + "]."));
    }

    private static Instance queryInstance(Function shaped, String queryName) {
        String variable = variable(QUERY_PARAMETER, queryName);
        return parameterInstance(shaped, HTTP_PARAM_TYPE_QUERY, variable, "string " + variable);
    }

    private static Instance headerInstance(Function shaped, String headerName) {
        String variable = variable(HEADER, headerName);
        return parameterInstance(shaped, HTTP_PARAM_TYPE_HEADER, variable,
                "@http:Header {name: \"" + headerName + "\"} string " + variable);
    }

    /** The variable a query or header instance ID is read into. */
    static Optional<String> requestIdVariable(AgentTriggerContext context) {
        if (!context.formValues().containsKey(INSTANCE_ID_SOURCE)) {
            return Optional.empty();
        }
        String source = source(context, PATH_PARAMETER);
        String name = unquote(context.formValue(INSTANCE_ID_NAME));
        return QUERY_PARAMETER.equals(source) || HEADER.equals(source)
                ? Optional.of(variable(source, name.isEmpty() ? INSTANCE_ID : name)) : Optional.empty();
    }

    private static String variable(String source, String name) {
        return HEADER.equals(source) ? IdentifierUtil.escapeIdentifierIfNeeded(identifier(name))
                : IdentifierUtil.toSourceIdentifier(name);
    }

    private static Instance parameterInstance(Function shaped, String httpParamType, String variable,
                                              String declaration) {
        return parameterNamed(shaped, httpParamType, variable)
                .map(found -> idOf(variable, HttpAgentTriggerChannel.valueOf(found.getType())))
                .orElseGet(() -> new Instance(variable, declaration));
    }

    private static Instance payloadFieldInstance(AgentTriggerContext context, Function shaped, String field) {
        Parameter payload = payloadParameter(shaped)
                .orElseThrow(() -> new GenerationRefusedException(INSTANCE_ID_SOURCE,
                        "Add a payload that carries the " + field + " field, or choose another Source."));
        String type = HttpAgentTriggerChannel.valueOf(payload.getType());
        if (type == null || SCALAR_PAYLOADS.contains(type)) {
            throw new GenerationRefusedException(INSTANCE_ID_SOURCE,
                    "A payload field needs a record payload type. Change the payload type, or choose another "
                            + "Source.");
        }
        String fieldType = context.formValues().get(AgentTriggerContext.ID_FIELD_TYPE);
        if (fieldType != null && fieldType.isEmpty()) {
            throw new GenerationRefusedException(INSTANCE_ID_NAME, type + " has no field named " + field + ".");
        }
        return idOf(HttpAgentTriggerChannel.valueOf(payload.getName()) + "."
                + IdentifierUtil.toSourceIdentifier(field), fieldType == null ? "anydata" : fieldType);
    }

    /** The declared type of the payload field named as the instance ID, when the payload is a module record. */
    public static Optional<String> idFieldType(Function shaped, Map<String, String> formValues,
                                               List<ModulePartNode> roots) {
        if (!PAYLOAD_FIELD.equals(unquote(formValues.getOrDefault(INSTANCE_ID_SOURCE, "")))) {
            return Optional.empty();
        }
        String name = unquote(formValues.getOrDefault(INSTANCE_ID_NAME, ""));
        String field = IdentifierUtil.toPlainName(name.isEmpty() ? INSTANCE_ID : name);
        return payloadParameter(shaped)
                .map(p -> HttpAgentTriggerChannel.valueOf(p.getType()))
                .flatMap(type -> recordNamed(roots, type))
                .flatMap(record -> fieldType(record, field));
    }

    private static Optional<RecordTypeDescriptorNode> recordNamed(List<ModulePartNode> roots, String typeName) {
        return roots.stream()
                .flatMap(root -> root.members().stream())
                .filter(TypeDefinitionNode.class::isInstance)
                .map(TypeDefinitionNode.class::cast)
                .filter(definition -> definition.typeName().text().equals(typeName))
                .findFirst()
                .map(TypeDefinitionNode::typeDescriptor)
                .filter(RecordTypeDescriptorNode.class::isInstance)
                .map(RecordTypeDescriptorNode.class::cast);
    }

    // Empty when the record lacks the field; unknown when an included type may declare it.
    private static Optional<String> fieldType(RecordTypeDescriptorNode record, String field) {
        for (Node member : record.fields()) {
            if (member instanceof RecordFieldNode declared
                    && field.equals(IdentifierUtil.toPlainName(declared.fieldName().text()))) {
                return Optional.of(declared.typeName().toSourceCode().strip()
                        + (declared.questionMarkToken().isPresent() ? "?" : ""));
            }
            if (member instanceof RecordFieldWithDefaultValueNode defaulted
                    && field.equals(IdentifierUtil.toPlainName(defaulted.fieldName().text()))) {
                return Optional.of(defaulted.typeName().toSourceCode().strip());
            }
        }
        boolean includes = record.fields().stream().anyMatch(TypeReferenceNode.class::isInstance);
        return includes ? Optional.empty() : Optional.of("");
    }

    // runWithId takes a string, and an ID the request may leave out cannot name a run.
    private static Instance idOf(String expression, String type) {
        if (type != null && (type.endsWith("?") || type.contains("()"))) {
            throw new GenerationRefusedException(INSTANCE_ID_NAME, "The ID must always be present. Make "
                    + expression + " required, or choose another field.");
        }
        return new Instance(type == null || STRING_TYPE.equals(type) ? expression : expression + ".toString()",
                null);
    }

    private static Optional<Parameter> parameterNamed(Function shaped, String httpParamType, String variable) {
        String plain = IdentifierUtil.toPlainName(variable);
        return parameters(shaped).stream()
                .filter(p -> p.isEnabled() && httpParamType.equals(p.getHttpParamType()))
                .filter(p -> plain.equals(IdentifierUtil.toPlainName(HttpAgentTriggerChannel.valueOf(p.getName()))))
                .findFirst();
    }

    static Optional<Parameter> payloadParameter(Function shaped) {
        return parameters(shaped).stream()
                .filter(p -> p.isEnabled() && HTTP_PARAM_TYPE_PAYLOAD.equals(p.getHttpParamType()))
                .findFirst();
    }

    // A From Request start replies 409 to a duplicate ID unless the form reuses the running instance.
    private static boolean rejectsRunning(Map<String, String> formValues) {
        return formValues.containsKey(INSTANCE_ID_SOURCE) && !USE_EXISTING.equals(formValues.get(IF_RUNNING));
    }

    private static boolean waitsForResult(Map<String, String> formValues) {
        return formValues.containsKey(RESULT_TIMEOUT);
    }

    private static List<Parameter> parameters(Function shaped) {
        return shaped == null || shaped.getParameters() == null ? List.of() : shaped.getParameters();
    }

    /** A header such as {@code x-claim-id} as a variable name, {@code xClaimId}. */
    static String identifier(String headerName) {
        StringBuilder variable = new StringBuilder();
        boolean upper = false;
        for (char c : headerName.toCharArray()) {
            if (!Character.isLetterOrDigit(c) && c != '_') {
                upper = variable.length() > 0;
                continue;
            }
            variable.append(upper ? Character.toUpperCase(c) : c);
            upper = false;
        }
        return variable.isEmpty() || Character.isDigit(variable.charAt(0)) ? "_" + variable : variable.toString();
    }

    // A text field's value arrives as a string literal.
    private static String unquote(String value) {
        String text = value.strip();
        return text.length() >= 2 && text.startsWith("\"") && text.endsWith("\"")
                ? text.substring(1, text.length() - 1).strip() : text;
    }

    static String withParameter(String signature, String added) {
        if (added == null) {
            return signature;
        }
        int open = signature.indexOf('(');
        int close = HttpAgentTriggerChannel.parametersEnd(signature);
        String inner = signature.substring(open + 1, close).strip();
        return signature.substring(0, open + 1) + (inner.isEmpty() ? added : inner + ", " + added)
                + signature.substring(close);
    }

    private static String timeout(AgentTriggerContext context) {
        String seconds = unquote(context.formValue(RESULT_TIMEOUT));
        return seconds.matches("\\d+") ? seconds : DEFAULT_TIMEOUT;
    }

    private static boolean isOn(Map<String, String> formValues, String key) {
        return Boolean.parseBoolean(formValues.get(key));
    }

    private static String indentBy(String source, String indent) {
        return indent + source.replace(NEW_LINE, NEW_LINE + indent);
    }

    private static Value choice(String label, String description, Value... choices) {
        Value field = new Value.ValueBuilder()
                .metadata(label, description)
                .types(List.of(PropertyType.types(Value.FieldType.CHOICE)))
                .enabled(true)
                .editable(true)
                .value("")
                .build();
        choices[0].setEnabled(true);
        field.setChoices(List.of(choices));
        return field;
    }

    private static Value form(String label, String description, Map<String, Value> properties) {
        return new Value.ValueBuilder()
                .metadata(label, description)
                .types(List.of(PropertyType.types(Value.FieldType.FORM)))
                .enabled(false)
                .editable(true)
                .setProperties(new LinkedHashMap<>(properties))
                .build();
    }

    private static Value select(String label, String description, List<String> items, String selected) {
        return leaf(label, description, Value.FieldType.SINGLE_SELECT, null, false, selected)
                .setItems(new ArrayList<>(items))
                .build();
    }

    private static Value text(String label, String description, String value) {
        return leaf(label, description, Value.FieldType.TEXT, STRING_TYPE, false, value).build();
    }

    private static Value number(String label, String description, String value) {
        return leaf(label, description, Value.FieldType.NUMBER, "int", false, value).build();
    }

    private static Value flag(String label, String description, boolean on) {
        return leaf(label, description, Value.FieldType.FLAG, "boolean", true, String.valueOf(on)).build();
    }

    private static Value.ValueBuilder leaf(String label, String description, Value.FieldType type, String ballerinaType,
                                           boolean optional, String value) {
        PropertyType fieldType = ballerinaType == null ? PropertyType.types(type)
                : PropertyType.types(type, ballerinaType);
        return new Value.ValueBuilder()
                .metadata(label, description)
                .types(List.of(fieldType))
                .enabled(true)
                .editable(true)
                .optional(optional)
                .value(value);
    }
}
