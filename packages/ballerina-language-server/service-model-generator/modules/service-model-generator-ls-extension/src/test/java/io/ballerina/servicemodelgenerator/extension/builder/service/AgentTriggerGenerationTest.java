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

import com.google.gson.Gson;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.modelgenerator.commons.trigger.models.TriggerUISchemaModel;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentRunShape;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentTriggerChannel;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentTriggerChannels;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.AgentTriggerContext;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.HttpAgentTriggerChannel;
import io.ballerina.servicemodelgenerator.extension.builder.service.agent.VoiceAgentChannel;
import io.ballerina.servicemodelgenerator.extension.connector.SchemaDrivenSourceGenerator;
import io.ballerina.servicemodelgenerator.extension.connector.TriggerModelReader;
import io.ballerina.servicemodelgenerator.extension.connector.TriggerPropertiesRegistry;
import io.ballerina.servicemodelgenerator.extension.model.Function;
import io.ballerina.servicemodelgenerator.extension.model.FunctionReturnType;
import io.ballerina.servicemodelgenerator.extension.model.HttpResponse;
import io.ballerina.servicemodelgenerator.extension.model.Option;
import io.ballerina.servicemodelgenerator.extension.model.Parameter;
import io.ballerina.servicemodelgenerator.extension.model.PropertyType;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.TriggerBasicInfo;
import io.ballerina.servicemodelgenerator.extension.model.ValidationRule;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.validation.GenerationRefusedException;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.TextDocuments;
import org.eclipse.lsp4j.TextEdit;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * Covers {@link AgentTriggerServiceBuilder}.
 *
 * @since 1.9.0
 */
public class AgentTriggerGenerationTest {

    private static final String AGENT_NAME_PROPERTY = "agentName";
    private static final String AGENT_KIND_PROPERTY = "agentKind";
    private static final Map<String, String> DURABLE = Map.of(AGENT_KIND_PROPERTY, "durable");
    private static final String SERVICE_TYPE_PROPERTY = "serviceType";
    private static final String HANDLER_PROPERTY = "agentEventHandler";
    private static final String DURABLE_AGENT = """
            final workflow:DurableAgent claimAgent = check new ({
                systemPrompt: {role: string `Claims`, instructions: string `File claims.`},
                model: provider%s
            });
            """;
    private final Gson gson = new Gson();

    /** The org publishing {@code moduleName} in the trigger picker, so tests can name a module alone. */
    private static String orgNameOf(String moduleName) {
        return TriggerPropertiesRegistry.getInstance().byId().values().stream()
                .filter(property -> moduleName.equals(property.name()) || moduleName.equals(property.packageName()))
                .map(property -> property.orgName())
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("No trigger property for " + moduleName));
    }

    private ServiceInitModel initForm(String moduleName) {
        ServiceInitModel cached = TriggerModelReader.getInstance()
                .getSchemaDrivenServiceInitModel(orgNameOf(moduleName), moduleName)
                .orElseThrow();
        return gson.fromJson(gson.toJsonTree(cached), ServiceInitModel.class);
    }

    private TriggerUISchemaModel triggerModel(String moduleName) {
        return TriggerModelReader.getInstance().getSchemaDrivenTriggerModel(orgNameOf(moduleName), moduleName)
                .orElseThrow();
    }

    private AgentTriggerChannel channel(String moduleName) {
        return channel(orgNameOf(moduleName), moduleName);
    }

    private AgentTriggerChannel channel(String orgName, String moduleName) {
        return AgentTriggerChannels.forModule(orgName, moduleName).orElseThrow();
    }

    private ModulePartNode rootOf(String source) {
        return (ModulePartNode) SyntaxTree.from(TextDocuments.from(source)).rootNode();
    }

    private String render(Map<String, List<TextEdit>> edits) {
        StringBuilder source = new StringBuilder();
        edits.values().forEach(fileEdits -> fileEdits.forEach(edit -> source.append(edit.getNewText())));
        return normalized(source.toString());
    }

    /**
     * The generator joins lines with {@code System.lineSeparator()}, so on Windows every assertion
     * spanning a line break would have to spell {@code \r\n}. Assert the shape, not the host.
     */
    private static String normalized(String source) {
        return source.replace("\r\n", "\n");
    }

    private String generateForAgent(String moduleName, String agentVarName, String agentOrgName) {
        return generateForAgent(moduleName, agentVarName, agentOrgName, Map.of());
    }

    private String generateForAgent(String moduleName, String agentVarName, String agentOrgName,
                                    Map<String, String> channelValues) {
        return generateForAgent(moduleName, agentVarName, agentOrgName, channelValues, AgentRunShape.UNKNOWN);
    }

    private String generateForAgent(String moduleName, String agentVarName, String agentOrgName,
                                    Map<String, String> channelValues, AgentRunShape runShape) {
        ServiceInitModel form = initForm(moduleName);
        form.addProperty(AGENT_NAME_PROPERTY, new Value.ValueBuilder()
                .enabled(true).editable(false).value(agentVarName).build());
        if (agentOrgName != null) {
            form.addProperty("agentOrg", new Value.ValueBuilder()
                    .enabled(true).editable(false).value(agentOrgName).build());
        }
        channelValues.forEach((key, value) -> form.addProperty(key, new Value.ValueBuilder()
                .enabled(true).editable(true).value(value).build()));
        AgentTriggerChannel channel = channel(moduleName);
        return render(AgentTriggerServiceBuilder.buildEdits(form, triggerModel(moduleName), channel,
                rootOf("\n"), "main.bal", runShape));
    }

    @Test
    public void testWhatsAppServiceIsWiredToTheAgent() {
        String src = generateForAgent("whatsapp.business", "mathTutorAgent", null);

        Assert.assertTrue(src.contains("remote function onMessages(business:MessagesNotification notification)"),
                "the handler must be emitted, not left to an off-by-default schema function: " + src);
        Assert.assertTrue(src.contains("_ = start self.replyToWhatsAppMessages(notification);"),
                "handler should offload rather than block the webhook: " + src);
        Assert.assertTrue(src.contains("mathTutorAgent.run(text, sessionId = \"whatsapp:\" + message.'from)"),
                "agent call should use the bound agent, its ballerina/ai operator and a namespaced session: " + src);
    }

    @Test
    public void testWhatsAppServiceOwnsItsClientAndReplyMethod() {
        String src = generateForAgent("whatsapp.business", "mathTutorAgent", null);

        int serviceStart = src.indexOf("service business:WhatsAppService");
        Assert.assertTrue(serviceStart >= 0, "expected a WhatsApp service: " + src);
        Assert.assertTrue(src.indexOf("final business:Client whatsappClient;") > serviceStart,
                "the reply client should be a service field, not a module-level variable: " + src);
        Assert.assertTrue(src.contains("self.whatsappClient = check new "),
                "the client should be initialised in the service's init(): " + src);
        Assert.assertTrue(src.indexOf("function replyToWhatsAppMessages(") > serviceStart,
                "the reply logic should be a service method, not a module-level function: " + src);
        Assert.assertTrue(src.contains("self.whatsappClient->sendMessage(notification.phoneNumberId, payload)"),
                "the reply should go back out through the service's own client: " + src);
    }

    @Test
    public void testTelegramServiceIsWiredToTheAgent() {
        String src = generateForAgent("telegram", "supportAgent", null);

        Assert.assertTrue(src.contains("_ = start self.replyToTelegramMessage(message);"),
                "handler should offload: " + src);
        Assert.assertTrue(src.contains("supportAgent.run(text, sessionId = \"telegram:\" "
                        + "+ message.chat.id.toString())"),
                "session should key on the conversation: " + src);
        Assert.assertTrue(src.contains("self.telegramClient->sendMessage(message.chat.id, replyText)"),
                "reply should go back out through the service's own client: " + src);
        // telegram:ConnectionConfig is a closed record whose only required field is accessToken.
        Assert.assertTrue(src.contains("self.telegramClient = check new ({accessToken: "),
                "the client must be built with the connector's accessToken field: " + src);
        Assert.assertFalse(src.contains("({token: "),
                "telegram:ConnectionConfig has no token field, so this would not compile: " + src);
    }

    /** Renders from a hand-built context, since the voice schema needs newer stdlibs than this suite ships. */
    private String generateForVoiceAgent(String agentKind) {
        ServiceInitModel form = new ServiceInitModel("ai-wso2-integration", "Voice Chat", "",
                "ballerinax", "ai.wso2.integration", "ai.wso2.integration", "1.1.0", "ai", "");
        AgentTriggerContext context = new AgentTriggerContext("integration", "voiceListener", "supportAgent",
                "ballerina", agentKind, Map.of(), form, null);
        return normalized(new VoiceAgentChannel().serviceBlock(context));
    }

    @Test
    public void testVoiceAgentServiceIsWiredToTheAgent() {
        String src = generateForVoiceAgent(null);

        Assert.assertTrue(src.contains("isolated service integration:VoiceService on voiceListener {"),
                "VoiceService is an isolated service type, so the service must be isolated too: " + src);
        Assert.assertTrue(src.contains("isolated remote function onChatMessage(integration:ChatMessage message) "
                        + "returns string|error"),
                "the handler should implement the VoiceService contract: " + src);
        Assert.assertTrue(src.contains("string response = check supportAgent.run(message.message, "
                        + "sessionId = message.sessionId);\n        return response;"),
                "the agent call should be its own statement, so the flow diagram draws it as an agent node: " + src);
    }

    @Test
    public void testVoiceAgentKeepsADurableAgentsHelpersIsolated() {
        String src = generateForVoiceAgent(AgentTriggerContext.DURABLE_KIND);

        Assert.assertTrue(src.contains("isolated function durableTurn(string sessionKey, string text)")
                        && src.contains("isolated function instanceFor(string sessionKey)"),
                "an isolated service can only call isolated methods: " + src);
        Assert.assertTrue(src.contains("string response = check self.durableTurn(message.sessionId, "
                        + "message.message);"),
                "a durable agent should answer through the session's instance: " + src);
    }

    /** Renders from a hand-built context, since the Foundry schema ships only with ai.azure 1.6.0 and later. */
    private String generateForFoundry(String agentKind, AgentRunShape runShape) {
        ServiceInitModel form = new ServiceInitModel("ai-azure", "Microsoft Foundry", "",
                "ballerinax", "ai.azure", "ai.azure", "1.6.0", "ai", "");
        AgentTriggerContext context = new AgentTriggerContext("azure", "foundryListener", "supportAgent",
                "ballerina", agentKind, Map.of(), form, null, runShape);
        return normalized(AgentTriggerChannels.forModule("ballerinax", "ai.azure").orElseThrow()
                .serviceBlock(context));
    }

    @Test
    public void testFoundryServiceServesTheInvocationsProtocolAtTheRoot() {
        String src = generateForFoundry(null, AgentRunShape.UNKNOWN);

        Assert.assertTrue(src.contains("service azure:FoundryInvocationService on foundryListener {"),
                "Foundry calls /invocations and /readiness at the root, so the service has no base path: " + src);
        Assert.assertTrue(src.contains("resource function get readiness() returns json {"),
                "the listener rejects a service without the readiness probe: " + src);
        Assert.assertTrue(src.contains("resource function post invocations(@http:Payload json payload, "
                        + "azure:FoundryContext ctx)"),
                "the invocation handler should take the payload and the platform context: " + src);
    }

    @Test
    public void testFoundryRunsTheAgentPerSession() {
        String src = generateForFoundry(null, AgentRunShape.UNKNOWN);

        Assert.assertTrue(src.contains("string reply = check supportAgent.run(message, sessionId = ctx.sessionId);"),
                "each Foundry session should keep its own conversation, in its own statement so the flow "
                        + "diagram draws it as an agent node: " + src);
        Assert.assertTrue(src.contains("return {reply: reply, sessionId: ctx.sessionId, "
                        + "invocationId: ctx.invocationId};"),
                "the reply should carry the IDs Foundry correlates it with: " + src);
        String readiness = src.substring(src.indexOf("get readiness"), src.indexOf("post invocations"));
        Assert.assertFalse(readiness.contains("supportAgent"),
                "Foundry probes readiness often, so the probe must never call the model: " + src);
    }

    @Test
    public void testFoundryAnswersAsDurableAgentsSession() {
        String src = generateForFoundry(AgentTriggerContext.DURABLE_KIND, AgentRunShape.UNKNOWN);

        Assert.assertTrue(src.contains("string reply = check self.durableTurn(ctx.sessionId, message);"),
                "a durable agent should answer through the session's instance: " + src);
        Assert.assertTrue(src.contains("function durableTurn(string sessionKey, string text)"),
                "the durable helpers should be emitted into the service: " + src);
    }

    @Test
    public void testFoundryReturnsATypedJsonAnswerAsIs() {
        AgentRunShape typed = new AgentRunShape(false, AgentRunShape.Answer.VALUE, "Verdict", true, Map.of());
        String src = generateForFoundry(null, typed);

        Assert.assertTrue(src.contains("Verdict reply = check supportAgent.run(message, sessionId = ctx.sessionId);"),
                "a typed agent keeps its own answer type: " + src);
        Assert.assertTrue(src.contains("return {reply: reply, sessionId"),
                "an answer that is already JSON goes back as JSON, not as its string form: " + src);

        AgentRunShape notJson = new AgentRunShape(false, AgentRunShape.Answer.VALUE, "Handle", false, Map.of());
        Assert.assertTrue(generateForFoundry(null, notJson).contains("return {reply: reply.toString(), sessionId"),
                "an answer that is not JSON is returned as text");
    }

    @Test
    public void testFoundryImportsHttpForThePayloadAnnotation() {
        Assert.assertTrue(AgentTriggerChannels.forModule("ballerinax", "ai.azure").orElseThrow().imports()
                        .contains("ballerina/http"),
                "@http:Payload needs the http module imported");
    }

    /** Renders from a hand-built context, since the Agent Manager schema ships only with amp 1.2.1 and later. */
    private String generateForAgentManager(String agentKind, AgentRunShape runShape, Map<String, String> formValues) {
        ServiceInitModel form = new ServiceInitModel("amp", "Choreo Agent Manager", "",
                "ballerinax", "amp", "amp", "1.2.1", "ai", "");
        AgentTriggerContext context = new AgentTriggerContext("amp", "agentManagerListener", "supportAgent",
                "ballerina", agentKind, formValues, form, null, runShape);
        return normalized(AgentTriggerChannels.forModule("ballerinax", "amp").orElseThrow()
                .serviceBlock(context));
    }

    @Test
    public void testAgentManagerServesTheChatEndpointAtTheRoot() {
        String src = generateForAgentManager(null, AgentRunShape.UNKNOWN, Map.of());

        Assert.assertTrue(src.contains("service amp:ChatService / on agentManagerListener {"),
                "Agent Manager calls /chat at the root of the agent's endpoint, so that is the default: " + src);
        Assert.assertTrue(src.contains("resource function post chat(@http:Payload amp:ChatRequest request)"),
                "the chat request is read from the JSON body only with @http:Payload: " + src);
        Assert.assertTrue(src.contains("returns amp:ChatResponse|error {"),
                "the resource must match amp:ChatService's chat signature: " + src);
    }

    /** The add-trigger form and trigger model synthesized from amp 1.2.1's own L1/L2 trigger metadata. */
    private <T> T agentManagerFixture(String name, Class<T> type) {
        try (InputStream in = getClass().getClassLoader().getResourceAsStream("agent_trigger/" + name)) {
            return gson.fromJson(new String(Objects.requireNonNull(in, name).readAllBytes(),
                    StandardCharsets.UTF_8), type);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** The form as submitted for an agent, with the defaults Agent Manager's trigger metadata gives it. */
    private ServiceInitModel agentManagerForm() {
        ServiceInitModel form = agentManagerFixture("amp_init_model.json", ServiceInitModel.class);
        form.addProperty(AGENT_NAME_PROPERTY, new Value.ValueBuilder()
                .enabled(true).editable(false).value("supportAgent").build());
        return form;
    }

    private Map<String, List<TextEdit>> addAgentManagerTrigger(String existingSource) {
        return addAgentManagerTrigger(existingSource, null);
    }

    /** Adds the trigger to {@code main.bal}, with the port entered (if any) and the module's other files. */
    private Map<String, List<TextEdit>> addAgentManagerTrigger(String existingSource, String port,
                                                               String... otherFiles) {
        ServiceInitModel form = agentManagerForm();
        if (port != null) {
            form.getProperties().get("listenOn").setValue(port);
        }
        ModulePartNode main = rootOf(existingSource);
        List<ModulePartNode> moduleRoots = new ArrayList<>(List.of(main));
        for (String other : otherFiles) {
            moduleRoots.add(rootOf(other));
        }
        return AgentTriggerServiceBuilder.buildEdits(form,
                agentManagerFixture("amp_trigger_model.json", TriggerUISchemaModel.class),
                channel("ballerinax", "amp"), main, moduleRoots, "main.bal", AgentRunShape.UNKNOWN);
    }

    private static final String AGENT_MANAGER_SERVICE = """
            import ballerina/http;
            import ballerinax/amp;

            listener amp:Listener agentManagerListener = new (listenOn = 8000);

            service amp:ChatService / on agentManagerListener {

                resource function post chat(@http:Payload amp:ChatRequest request)
                        returns amp:ChatResponse|error {
                    string reply = check orderAgent.run(request.message, sessionId = request.sessionId);
                    return {response: reply};
                }
            }
            """;

    @Test
    public void testAgentManagerFormAsksOnlyForTheListener() {
        Assert.assertEquals(List.copyOf(agentManagerForm().getProperties().keySet()),
                List.of("listenerVarName", "listenOn", AGENT_NAME_PROPERTY),
                "Agent Manager serves one agent at the root of one listener, so the form offers no service path "
                        + "and no existing listener to attach to");
    }

    @Test
    public void testAgentManagerDeclaresItsListenerAndServesAtTheRoot() {
        String src = render(addAgentManagerTrigger(""));

        Assert.assertTrue(src.contains("listener amp:Listener agentManagerListener = new ();"),
                "the agent should get its own listener; a port left empty uses amp:Listener's default, 8000, "
                        + "which is what Agent Manager calls: " + src);
        Assert.assertTrue(src.contains("service amp:ChatService / on agentManagerListener {"),
                "Agent Manager calls /chat at the root of the agent's endpoint: " + src);
    }

    @Test
    public void testAgentManagerReusesTheIntegrationsListener() {
        String src = render(addAgentManagerTrigger("""
                import ballerinax/amp;

                listener amp:Listener amListener = new (listenOn = 9000);
                """));

        Assert.assertFalse(src.contains("listener amp:Listener agentManagerListener"),
                "a second amp:Listener on the same port would fail to start: " + src);
        Assert.assertTrue(src.contains("service amp:ChatService / on amListener {"),
                "the service should be served on the listener the integration already declares: " + src);
    }

    @Test
    public void testAgentManagerRefusesASecondAgent() {
        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> addAgentManagerTrigger(AGENT_MANAGER_SERVICE));

        Assert.assertTrue(thrown.getMessage().contains("one agent per integration"),
                "the refusal should say why a second Agent Manager trigger is not added: " + thrown.getMessage());
        Assert.assertEquals(thrown.toValidationResult().propertyPath(), "",
                "no field can fix a second agent, so the refusal should go to the form's banner, not a field");
    }

    // The trigger always writes a typed listener and the service to main.bal, so the cases below do not arise
    // from the designer. They cover hand-written code, or code an AI assistant wrote in another file.

    @Test
    public void testAgentManagerRefusesASecondAgentInAnotherFile() {
        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> addAgentManagerTrigger("", null, AGENT_MANAGER_SERVICE));

        Assert.assertTrue(thrown.getMessage().contains("one agent per integration"), thrown.getMessage());
    }

    @Test
    public void testAgentManagerReusesAListenerInAnotherFile() {
        String src = render(addAgentManagerTrigger("", null, """
                import ballerinax/amp as am;

                listener am:Listener amListener = new ();
                """));

        Assert.assertFalse(src.contains("listener amp:Listener"),
                "a second amp:Listener on the same port would fail to start: " + src);
        Assert.assertTrue(src.contains("service amp:ChatService / on amListener {"),
                "the service should be served on the listener another file declares, whatever its prefix: "
                        + src);
    }

    @Test
    public void testAgentManagerReusesAnUntypedListener() {
        String src = render(addAgentManagerTrigger("""
                import ballerinax/amp;

                listener amListener = new amp:Listener(8000);
                """));

        Assert.assertFalse(src.contains("listener amp:Listener"),
                "a second amp:Listener on the same port would fail to start: " + src);
        Assert.assertTrue(src.contains("service amp:ChatService / on amListener {"), src);
    }

    @Test
    public void testAgentManagerRefusesAPortTheExistingListenerIsNotOn() {
        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> addAgentManagerTrigger("""
                        import ballerinax/amp;

                        listener amp:Listener amListener = new (listenOn = 9000);
                        """, "8000"));

        Assert.assertEquals(thrown.toValidationResult().propertyPath(), "listenOn",
                "the entered port is what conflicts, so the refusal belongs on it");
        Assert.assertTrue(thrown.getMessage().contains("on port 9000"), thrown.getMessage());
    }

    @Test
    public void testAgentManagerAcceptsThePortTheExistingListenerIsOn() {
        String src = render(addAgentManagerTrigger("""
                import ballerinax/amp;

                listener amp:Listener amListener = new ();
                """, "8000"));

        Assert.assertTrue(src.contains("service amp:ChatService / on amListener {"),
                "a listener left on amp:Listener's default port is on 8000: " + src);
    }

    @Test
    public void testAgentManagerRunsTheAgentPerSession() {
        String src = generateForAgentManager(null, AgentRunShape.UNKNOWN, Map.of());

        Assert.assertTrue(src.contains("string reply = check supportAgent.run(request.message, "
                        + "sessionId = request.sessionId);"),
                "each Agent Manager session should keep its own conversation, in its own statement so the flow "
                        + "diagram draws it as an agent node: " + src);
        Assert.assertTrue(src.contains("return {response: reply};"),
                "the reply should go back in the response field the console reads: " + src);
    }

    @Test
    public void testAgentManagerAnswersAsDurableAgentsSession() {
        String src = generateForAgentManager(AgentTriggerContext.DURABLE_KIND, AgentRunShape.UNKNOWN, Map.of());

        Assert.assertTrue(src.contains("string reply = check self.durableTurn(request.sessionId, request.message);"),
                "a durable agent should answer through the session's instance: " + src);
        Assert.assertTrue(src.contains("function durableTurn(string sessionKey, string text)"),
                "the durable helpers should be emitted into the service: " + src);
    }

    @Test
    public void testAgentManagerReturnsATypedAnswerAsText() {
        AgentRunShape typed = new AgentRunShape(false, AgentRunShape.Answer.VALUE, "Verdict", true, Map.of());
        String src = generateForAgentManager(null, typed, Map.of());

        Assert.assertTrue(src.contains("Verdict reply = check supportAgent.run(request.message, "
                        + "sessionId = request.sessionId);"),
                "a typed agent keeps its own answer type: " + src);
        Assert.assertTrue(src.contains("return {response: reply.toString()};"),
                "the console reads the response as text, so a typed answer goes back in its string form: " + src);
    }

    @Test
    public void testAgentManagerImportsHttpForThePayloadAnnotation() {
        Assert.assertTrue(AgentTriggerChannels.forModule("ballerinax", "amp").orElseThrow().imports()
                        .contains("ballerina/http"),
                "@http:Payload needs the http module imported");
    }

    /** Renders from a hand-built context, since the AgentCore schema ships only with ai.aws.bedrock 1.1.0 and later. */
    private String generateForAgentCore(String agentKind, AgentRunShape runShape) {
        ServiceInitModel form = new ServiceInitModel("ai-aws-bedrock-agentcore", "Amazon Bedrock AgentCore", "",
                "ballerinax", "ai.aws.bedrock", "ai.aws.bedrock.agentcore", "1.1.0", "ai", "");
        AgentTriggerContext context = new AgentTriggerContext("agentcore", "agentCoreListener", "supportAgent",
                "ballerina", agentKind, Map.of(), form, null, runShape);
        return normalized(AgentTriggerChannels.forModule("ballerinax", "ai.aws.bedrock.agentcore").orElseThrow()
                .serviceBlock(context));
    }

    @Test
    public void testAgentCoreServiceServesTheHttpProtocolAtTheRoot() {
        String src = generateForAgentCore(null, AgentRunShape.UNKNOWN);

        Assert.assertTrue(src.contains("service agentcore:InvocationService on agentCoreListener {"),
                "AgentCore calls /invocations and /ping at the root, so the service has no base path: " + src);
        Assert.assertTrue(src.contains("resource function get ping() returns agentcore:PingStatus => "
                        + "agentcore:HEALTHY;"),
                "the compiler plugin rejects a service without the ping health check: " + src);
        Assert.assertTrue(src.contains("resource function post invocations(@http:Payload json payload, "
                        + "agentcore:Context ctx)"),
                "the invocation handler should take the payload and the AgentCore context: " + src);
        Assert.assertTrue(src.contains("string message = check payload.prompt;"),
                "the prompt is read from the field the AgentCore SDKs send: " + src);
    }

    @Test
    public void testAgentCoreRunsTheAgentPerSession() {
        String src = generateForAgentCore(null, AgentRunShape.UNKNOWN);

        Assert.assertTrue(src.contains("string sessionId = ctx.sessionId ?: ctx.requestId;"),
                "a call without a session ID should get a conversation of its own: " + src);
        Assert.assertTrue(src.contains("string reply = check supportAgent.run(message, sessionId = sessionId);"),
                "each AgentCore session should keep its own conversation, in its own statement so the flow "
                        + "diagram draws it as an agent node: " + src);
        Assert.assertTrue(src.contains("return {response: reply, sessionId};"),
                "the reply should carry the session it belongs to: " + src);
        String ping = src.substring(src.indexOf("get ping"), src.indexOf("post invocations"));
        Assert.assertFalse(ping.contains("supportAgent"),
                "AgentCore health-checks the ping every few seconds, so it must never call the model: " + src);
    }

    @Test
    public void testAgentCoreAnswersAsDurableAgentsSession() {
        String src = generateForAgentCore(AgentTriggerContext.DURABLE_KIND, AgentRunShape.UNKNOWN);

        Assert.assertTrue(src.contains("string reply = check self.durableTurn(sessionId, message);"),
                "a durable agent should answer through the session's instance: " + src);
        Assert.assertTrue(src.contains("function durableTurn(string sessionKey, string text)"),
                "the durable helpers should be emitted into the service: " + src);
    }

    @Test
    public void testAgentCoreReturnsATypedJsonAnswerAsIs() {
        AgentRunShape typed = new AgentRunShape(false, AgentRunShape.Answer.VALUE, "Verdict", true, Map.of());
        String src = generateForAgentCore(null, typed);

        Assert.assertTrue(src.contains("Verdict reply = check supportAgent.run(message, sessionId = sessionId);"),
                "a typed agent keeps its own answer type: " + src);
        Assert.assertTrue(src.contains("return {response: reply, sessionId};"),
                "an answer that is already JSON goes back as JSON, not as its string form: " + src);

        AgentRunShape notJson = new AgentRunShape(false, AgentRunShape.Answer.VALUE, "Handle", false, Map.of());
        Assert.assertTrue(generateForAgentCore(null, notJson).contains("return {response: reply.toString(), "
                        + "sessionId};"),
                "an answer that is not JSON is returned as text");
    }

    @Test
    public void testAgentCoreImportsHttpForThePayloadAnnotation() {
        Assert.assertTrue(AgentTriggerChannels.forModule("ballerinax", "ai.aws.bedrock.agentcore").orElseThrow()
                        .imports().contains("ballerina/http"),
                "@http:Payload needs the http module imported");
    }

    @Test
    public void testWhatsAppProcessesABatchSerially() {
        String src = generateForAgent("whatsapp.business", "mathTutorAgent", null);

        Assert.assertEquals(src.split("start self.replyToWhatsAppMessages", -1).length - 1, 1,
                "exactly one strand should be spawned per notification: " + src);
        Assert.assertTrue(src.indexOf("foreach business:InboundMessage") > src.indexOf("function replyTo"),
                "the per-message loop belongs inside the reply method, not the handler: " + src);
    }

    @Test
    public void testAgentOrgDecidesTheInvocationOperator() {
        String src = generateForAgent("telegram", "typedAgent", "ballerinax");

        Assert.assertTrue(src.contains("typedAgent->run(text"),
                "a non-ballerina agent should be called remotely: " + src);
    }

    @Test
    public void testChannelImportsAreEmitted() {
        String src = generateForAgent("whatsapp.business", "mathTutorAgent", null);
        Assert.assertTrue(src.contains("import ballerina/log;"),
                "the channel's own imports should be added: " + src);
    }


    private static final String GITHUB = "trigger.github";
    private static final String INSTRUCTIONS = "Triage this issue and suggest a priority label.";

    private String generateForGitHub(String instructions) {
        return generateForAgent(GITHUB, "triageAgent", null, Map.of("instructions", instructions));
    }

    private String generateForGitHubEvent(String serviceType, String handlerName) {
        return generateForEvent(GITHUB, "triageAgent", serviceType, handlerName, false);
    }

    private String generateForEvent(String moduleName, String agentVarName, String serviceType,
                                    String handlerName, boolean selectChannel) {
        ServiceInitModel form = initForm(moduleName);
        AgentTriggerChannel channel = channel(moduleName);
        channel.customizeInitModel(form, triggerModel(moduleName));
        form.addProperty(AGENT_NAME_PROPERTY, new Value.ValueBuilder()
                .enabled(true).editable(false).value(agentVarName).build());
        form.addProperty("instructions", new Value.ValueBuilder()
                .enabled(true).editable(true).value(INSTRUCTIONS).build());
        selectEvent(form, serviceType, handlerName, selectChannel);
        return render(AgentTriggerServiceBuilder.buildEdits(form, triggerModel(moduleName), channel,
                rootOf("\n"), "main.bal"));
    }

    private void selectEvent(ServiceInitModel form, String serviceType, String handlerName,
                             boolean selectChannel) {
        Value descriptor = form.getProperties().get(SERVICE_TYPE_PROPERTY);
        if (descriptor == null || descriptor.getProperties() == null
                || !descriptor.getProperties().containsKey(serviceType)) {
            form.getProperties().get(HANDLER_PROPERTY).setValue(handlerName);
            return;
        }
        if (selectChannel) {
            descriptor.setValue(serviceType);
        }
        descriptor.getProperties().get(serviceType).getProperties().get(HANDLER_PROPERTY).setValue(handlerName);
    }

    @Test
    public void testTheChannelsPrimaryEventRunsTheAgent() {
        String src = generateForGitHub(INSTRUCTIONS);

        Assert.assertTrue(src.contains("service github:IssuesService on githubListener"),
                "the selected event channel should be the service type: " + src);
        Assert.assertTrue(src.contains("_ = start self.runAgentOnOpened(payload);"),
                "the primary handler should offload to the agent: " + src);
        Assert.assertTrue(src.contains("function runAgentOnOpened(github:IssuesEvent payload)"),
                "the reply method should take the handler's own payload type: " + src);
    }

    @Test
    public void testTheRemainingHandlersAreEmitted() {
        String src = generateForGitHub(INSTRUCTIONS);

        Assert.assertTrue(src.contains("remote function onClosed(github:IssuesEvent payload) returns error? {"),
                "sibling handlers should be present: " + src);
        Assert.assertEquals(src.split("start self\\.runAgent", -1).length - 1, 1,
                "only the primary handler should call the agent: " + src);
        Assert.assertEquals(src.split("remote function ", -1).length - 1, 18,
                "the channel's whole handler surface should be emitted: " + src);
    }

    @Test
    public void testInstructionsAndTheEventBecomeThePrompt() {
        String src = generateForGitHub(INSTRUCTIONS);

        Assert.assertTrue(src.contains("triageAgent.run(string `" + INSTRUCTIONS),
                "the user's instructions should open the prompt, inline as the argument: " + src);
        Assert.assertTrue(src.contains("${payload.toJsonString()}`)"),
                "the whole event should be appended: " + src);
        Assert.assertFalse(src.contains("string prompt ="),
                "the prompt is not a separate declaration: " + src);
    }

    @Test
    public void testAnEventRunCarriesNoSession() {
        Assert.assertFalse(generateForGitHub(INSTRUCTIONS).contains("sessionId"),
                "an event trigger should not share a memory session across events");
    }

    @Test
    public void testInstructionsAreEscapedForTheTemplate() {
        String src = generateForGitHub("Use `code` and ${placeholders} verbatim.");

        Assert.assertTrue(src.contains("Use ${\"`\"}code${\"`\"} and ${\"$\"}{placeholders} verbatim."),
                "backticks and interpolations should be escaped: " + src);
    }

    @Test
    public void testTheAgentsAnswerIsLeftToTheUser() {
        String src = generateForGitHub(INSTRUCTIONS);

        Assert.assertTrue(src.contains("// TODO: replace this with what should happen with the agent's answer"),
                "a comment renders as a note in the flow diagram, so the unfinished step is visible: " + src);
        Assert.assertTrue(src.contains("log:printInfo(\"Agent result\", result = result);"),
                "the placeholder should be worth keeping while a webhook is wired up: " + src);
    }

    @Test
    public void testShopifyRunsOnItsPrimaryEvent() {
        String src = generateForAgent("trigger.shopify", "orderAgent", null,
                Map.of("instructions", "Flag orders that look fraudulent."));

        Assert.assertTrue(src.contains("service shopify:OrdersService on shopifyListener"),
                "the default event channel should be the service type: " + src);
        Assert.assertTrue(src.contains("_ = start self.runAgentOnOrdersCreate(event);"),
                "the primary handler should offload, using the schema's own payload name: " + src);
        Assert.assertTrue(src.contains("function runAgentOnOrdersCreate(shopify:OrderEvent event)"),
                "the reply method should take the handler's own payload type: " + src);
        Assert.assertTrue(src.contains("${event.toJsonString()}`)"),
                "the whole event should be appended to the prompt: " + src);
    }

    @Test
    public void testHubSpotRunsOnItsPrimaryEvent() {
        String src = generateForAgent("trigger.hubspot", "crmAgent", null,
                Map.of("instructions", "Summarise the new company."));

        Assert.assertTrue(src.contains("service hubspot:CompanyService on hubspotListener"),
                "the default event channel should be the service type: " + src);
        Assert.assertTrue(src.contains("_ = start self.runAgentOnCompanyCreation(event);"),
                "the primary handler should offload: " + src);
        Assert.assertTrue(src.contains("function runAgentOnCompanyCreation(hubspot:WebhookEvent event)"),
                "the reply method should take the handler's own payload type: " + src);
        Assert.assertEquals(src.split("start self\\.runAgent", -1).length - 1, 1,
                "only the primary handler should call the agent: " + src);
    }

    @Test
    public void testSalesforceRunsOnItsPrimaryEvent() {
        String src = generateForAgent("salesforce", "cdcAgent", null,
                Map.of("instructions", "Explain what changed."));

        Assert.assertTrue(src.contains("_ = start self.runAgentOnCreate(payload);"),
                "the primary handler should offload: " + src);
        Assert.assertTrue(src.contains("function runAgentOnCreate(salesforce:EventData payload)"),
                "the reply method should take the handler's own payload type: " + src);
    }

    @Test
    public void testSalesforceKeepsItsChannelPath() {
        ServiceInitModel form = initForm("salesforce");
        form.getProperties().get("basePath").setValue("/data/ChangeEvents");
        form.addProperty(AGENT_NAME_PROPERTY, new Value.ValueBuilder()
                .enabled(true).editable(false).value("cdcAgent").build());
        form.addProperty("instructions", new Value.ValueBuilder()
                .enabled(true).editable(true).value("Explain what changed.").build());
        AgentTriggerChannel channel = channel("salesforce");
        String src = render(AgentTriggerServiceBuilder.buildEdits(form, triggerModel("salesforce"), channel,
                rootOf("\n"), "main.bal"));

        Assert.assertTrue(src.contains("service salesforce:CdcService /data/ChangeEvents on salesforceListener"),
                "the subscribed channel path must survive, or the service listens to nothing: " + src);
    }

    @Test
    public void testTheChosenEventRunsTheAgentInsteadOfTheFirst() {
        String src = generateForGitHubEvent("github:IssuesService", "onClosed");

        Assert.assertTrue(src.contains("remote function onClosed(github:IssuesEvent payload) returns error? {\n"
                        + "        _ = start self.runAgentOnClosed(payload);"),
                "the chosen handler should offload to the agent: " + src);
        Assert.assertTrue(src.contains("function runAgentOnClosed(github:IssuesEvent payload)"),
                "the reply method should be named for the chosen handler: " + src);
        Assert.assertEquals(src.split("start self\\.runAgent", -1).length - 1, 1,
                "only the chosen handler should call the agent: " + src);
        Assert.assertTrue(src.contains("remote function onOpened(github:IssuesEvent payload) returns error? {\n    }"),
                "the schema's first handler should now be emitted empty: " + src);
        Assert.assertEquals(src.split("remote function ", -1).length - 1, 18,
                "the channel's whole handler surface should still be emitted: " + src);
    }

    @Test
    public void testAnEventChosenUnderAnotherChannelIsIgnored() {
        String src = generateForGitHubEvent("github:PushService", "onPush");

        Assert.assertTrue(src.contains("_ = start self.runAgentOnOpened(payload);"),
                "only the selected channel's branch may be read, or every branch races to supply the event: " + src);
    }

    @Test
    public void testAnUnknownEventFallsBackToTheChannelsPrimary() {
        String src = generateForAgent(GITHUB, "triageAgent", null,
                Map.of("instructions", INSTRUCTIONS, "agentEventHandler", "onNoSuchEvent"));

        Assert.assertTrue(src.contains("_ = start self.runAgentOnOpened(payload);"),
                "an unrecognised handler must not produce a service that calls nothing: " + src);
    }

    @Test
    public void testTheFormTheWizardAsksForCarriesTheEventChoice() {
        ServiceInitModel form = initForm(GITHUB);
        TriggerUISchemaModel resolved = TriggerModelReader.getInstance()
                .getSchemaDrivenTriggerModel(form.getOrgName(), form.getModuleName(), form.getVersion(),
                        form.isLocalRepository())
                .orElse(null);
        Assert.assertNotNull(resolved, "the builder resolves the schema off the init form's own identity; "
                + "a miss here silently leaves the form without its event choice");

        channel(GITHUB).customizeInitModel(form, resolved);
        Value descriptor = form.getProperties().get("serviceType");
        Assert.assertNotNull(descriptor.getProperties(),
                "the event channel dropdown reached the wizard without its per-channel events");
        Assert.assertTrue(descriptor.getProperties().containsKey("github:IssuesService"),
                "expected a branch per event channel: " + descriptor.getProperties().keySet());
    }



    @Test
    public void testEachEventChannelOffersItsOwnEvents() {
        ServiceInitModel form = initForm(GITHUB);
        channel(GITHUB).customizeInitModel(form, triggerModel(GITHUB));

        Value descriptor = form.getProperties().get("serviceType");
        Map<String, Value> perChannel = descriptor.getProperties();
        Assert.assertNotNull(perChannel, "the event channel dropdown should carry a branch per channel");

        Value issues = perChannel.get("github:IssuesService").getProperties().get("agentEventHandler");
        List<Option> options = issues.getTypes().getFirst().options();
        Assert.assertEquals(options.stream().map(Option::value).toList(),
                List.of("onReopened", "onTransferred", "onUnpinned", "onAssigned", "onMilestoned", "onLabeled",
                        "onOpened", "onPinned", "onTyped", "onEdited", "onUntyped", "onDemilestoned", "onLocked",
                        "onUnassigned", "onUnlocked", "onUnlabeled", "onClosed", "onDeleted"),
                "Issues should offer exactly its own events: " + options);
        Assert.assertEquals(issues.getValue(), "onOpened", "the channel's primary event should be preselected");

        Value push = perChannel.get("github:PushService").getProperties().get("agentEventHandler");
        Assert.assertEquals(push.getTypes().getFirst().options().stream().map(Option::value).toList(),
                List.of("onPush"), "Push has one event, and must not be offered the Issues events");
    }

    private String existingIssuesService() {
        return generateForGitHubEvent("github:IssuesService", "onOpened");
    }

    private String mergeIntoExisting(String serviceType, String handlerName, String existingSource) {
        return mergeIntoExisting(GITHUB, "triageAgent", serviceType, handlerName, "githubListener", existingSource);
    }

    private String mergeIntoExisting(String moduleName, String agentVarName, String serviceType,
                                     String handlerName, String listenerVarName, String existingSource) {
        ServiceInitModel form = initForm(moduleName);
        AgentTriggerChannel channel = channel(moduleName);
        channel.customizeInitModel(form, triggerModel(moduleName));
        form.addProperty(AGENT_NAME_PROPERTY, new Value.ValueBuilder()
                .enabled(true).editable(false).value(agentVarName).build());
        form.addProperty("instructions", new Value.ValueBuilder()
                .enabled(true).editable(true).value(INSTRUCTIONS).build());
        selectEvent(form, serviceType, handlerName, true);
        List<Value> choices = form.getProperties().get("listener").getChoices();
        choices.forEach(choice -> choice.setEnabled(false));
        Value existingBranch = choices.get(1);
        existingBranch.setEnabled(true);
        existingBranch.getProperties().get("existingListener").setValue(listenerVarName);
        return applyEdits(existingSource, AgentTriggerServiceBuilder.buildEdits(form, triggerModel(moduleName),
                channel, rootOf(existingSource), "main.bal"));
    }

    private String applyEdits(String source, Map<String, List<TextEdit>> edits) {
        List<TextEdit> ordered = new ArrayList<>(edits.values().iterator().next());
        ordered.sort(Comparator
                .comparingInt((TextEdit edit) -> edit.getRange().getStart().getLine())
                .thenComparingInt(edit -> edit.getRange().getStart().getCharacter())
                .reversed());
        List<String> lines = new ArrayList<>(List.of(source.split("\n", -1)));
        for (TextEdit edit : ordered) {
            int line = edit.getRange().getStart().getLine();
            int character = edit.getRange().getStart().getCharacter();
            String target = lines.get(line);
            lines.set(line, target.substring(0, character) + edit.getNewText() + target.substring(character));
        }
        return normalized(String.join("\n", lines));
    }


    @Test
    public void testASecondEventIsWiredIntoTheServiceThatAlreadyExists() {
        String src = mergeIntoExisting("github:IssuesService", "onAssigned", existingIssuesService());

        Assert.assertEquals(src.split("service github:IssuesService", -1).length - 1, 1,
                "a second service on the listener would never be dispatched to: " + src);
        Assert.assertTrue(src.contains("    remote function onAssigned(github:IssuesEvent payload) returns error? {"
                        + "\n        _ = start self.runAgentOnAssigned(payload);\n    }"),
                "the chosen handler should offload to the agent, indented into its body: " + src);
        Assert.assertTrue(src.contains("    function runAgentOnAssigned(github:IssuesEvent payload) {"),
                "the reply method should join the service it is called from: " + src);
        Assert.assertTrue(src.contains("_ = start self.runAgentOnOpened(payload);"),
                "the event that was already wired must survive: " + src);
    }

    @Test
    public void testWiringTheSameEventTwiceChangesNothing() {
        String src = mergeIntoExisting("github:IssuesService", "onOpened", existingIssuesService());

        Assert.assertEquals(src, existingIssuesService(),
                "the event already runs the agent, so there is nothing to add: " + src);
    }

    @Test
    public void testAnEventChannelWithNoServiceYetStillGetsOne() {
        String src = mergeIntoExisting("github:PushService", "onPush", existingIssuesService());

        Assert.assertTrue(src.contains("service github:PushService on githubListener"),
                "a different event channel needs its own service on the same listener: " + src);
    }

    @Test
    public void testTwilioRunsOnItsPrimaryEvent() {
        String src = generateForAgent("trigger.twilio", "callAgent", null,
                Map.of("instructions", "Summarise the call status change."));

        Assert.assertTrue(src.contains("service twilio:CallStatusService on twilioListener"),
                "the default event channel should be the service type: " + src);
        Assert.assertTrue(src.contains("_ = start self.runAgentOnQueued(event);"),
                "the primary handler should offload: " + src);
        Assert.assertTrue(src.contains("function runAgentOnQueued(twilio:CallStatusEventWrapper event)"),
                "the reply method should take the handler's own payload type: " + src);
        Assert.assertEquals(src.split("start self\\.runAgent", -1).length - 1, 1,
                "only the primary handler should call the agent: " + src);
    }

    private static final Map<String, String> GOOGLE_CHAT_AUDIENCE =
            Map.of("endpointUrl", "\"https://chat.example.com\"");

    private String generateForGoogleChat(String agentVarName, String agentOrgName) {
        return generateForAgent("googleapis.chat", agentVarName, agentOrgName, GOOGLE_CHAT_AUDIENCE);
    }

    /** The form exactly as the channel declares it, with the audience choice set to {@code branch}. */
    private String generateForGoogleChatForm(int branch, String audienceValue) {
        ServiceInitModel form = initForm("googleapis.chat");
        form.addProperty(AGENT_NAME_PROPERTY, new Value.ValueBuilder()
                .enabled(true).editable(false).value("mathTutorAgent").build());
        Value audience = channel("googleapis.chat").additionalProperties().get("authenticationAudience");
        for (int i = 0; i < audience.getChoices().size(); i++) {
            Value choice = audience.getChoices().get(i);
            choice.setEnabled(i == branch);
            // Both branches carry a value, as a form does after switching: only the enabled one may count.
            choice.getProperties().values().forEach(field -> field.setValue(audienceValue));
        }
        form.addProperty("authenticationAudience", audience);
        return render(AgentTriggerServiceBuilder.buildEdits(form, triggerModel("googleapis.chat"),
                channel("googleapis.chat"), rootOf("\n"), "main.bal", AgentRunShape.UNKNOWN));
    }

    @Test
    public void testGoogleChatServiceIsWiredToTheAgent() {
        String src = generateForGoogleChat("mathTutorAgent", null);

        Assert.assertTrue(src.contains("service chat:ChatService on chatListener"),
                "the chat service should be attached to the channel's listener: " + src);
        Assert.assertTrue(src.contains("remote function onMessage(chat:MessageEvent event, "
                        + "chat:MessageCaller caller)"),
                "the handler must be emitted, not left to an off-by-default schema function: " + src);
        Assert.assertTrue(src.contains("mathTutorAgent.run(text, sessionId = \"googlechat:\" "
                        + "+ (event.space?.name ?: \"unknown\"))"),
                "session should key on the space so a conversation keeps its memory: " + src);
    }

    @Test
    public void testGoogleChatServiceCarriesTheRequiredServiceConfig() {
        String src = generateForAgent("googleapis.chat", "mathTutorAgent", null,
                Map.of("endpointUrl", "\"https://chat.example.com\""));

        // googleapis.chat's Listener.attach rejects a service without @chat:ServiceConfig, so a
        // service generated without it fails as soon as the integration starts.
        int annotation = src.indexOf("@chat:ServiceConfig {");
        int service = src.indexOf("service chat:ChatService on chatListener");
        Assert.assertTrue(annotation >= 0 && annotation < service,
                "the service must be annotated with @chat:ServiceConfig: " + src);
        Assert.assertTrue(src.contains("endpointUrl: \"https://chat.example.com\""),
                "requests are verified against the endpoint URL from the form: " + src);
    }

    @Test
    public void testGoogleChatServiceCanVerifyByProjectNumber() {
        String src = generateForAgent("googleapis.chat", "mathTutorAgent", null,
                Map.of("projectNumber", "\"1234567890\""));

        int annotation = src.indexOf("@chat:ServiceConfig {");
        int service = src.indexOf("service chat:ChatService on chatListener");
        Assert.assertTrue(annotation >= 0 && annotation < service,
                "the service must be annotated with @chat:ServiceConfig: " + src);
        Assert.assertTrue(src.contains("projectNumber: \"1234567890\""),
                "a project-number audience is verified against the project number from the form: " + src);
        Assert.assertFalse(src.contains("endpointUrl:"),
                "the annotation is a union, so only the chosen audience may be set: " + src);
    }

    @Test
    public void testGoogleChatAnnotationFollowsTheSelectedBranchOfTheRealForm() {
        // The audience fields sit under the choice, and only the enabled branch reaches the form values.
        String byProject = generateForGoogleChatForm(1, "\"1234567890\"");
        Assert.assertTrue(byProject.contains("projectNumber: \"1234567890\""),
                "the enabled project-number branch is the one generated: " + byProject);
        Assert.assertFalse(byProject.contains("endpointUrl:"),
                "the disabled branch's value must not leak into the annotation: " + byProject);

        String byUrl = generateForGoogleChatForm(0, "\"https://chat.example.com\"");
        Assert.assertTrue(byUrl.contains("endpointUrl: \"https://chat.example.com\""), byUrl);
        Assert.assertFalse(byUrl.contains("projectNumber:"), byUrl);
    }

    @Test
    public void testGoogleChatRefusesABlankAudience() {
        // `endpointUrl: ""` compiles and starts, then the listener rejects every request.
        GenerationRefusedException refused = Assert.expectThrows(GenerationRefusedException.class,
                () -> generateForAgent("googleapis.chat", "mathTutorAgent", null));
        Assert.assertEquals(refused.toValidationResult().propertyPath(), "authenticationAudience");
    }

    @Test
    public void testGoogleChatAsksForEitherAudience() {
        Value audience = channel("googleapis.chat").additionalProperties().get("authenticationAudience");

        Assert.assertNotNull(audience, "the form must ask how requests are verified");
        Assert.assertEquals(audience.getChoices().size(), 2, "endpoint URL or project number");
        Value byUrl = audience.getChoices().get(0);
        Value byProject = audience.getChoices().get(1);
        Assert.assertTrue(byUrl.isEnabled(), "the endpoint URL, Google's recommended audience, is the default");
        Assert.assertFalse(byProject.isEnabled());
        Assert.assertFalse(byUrl.getProperties().get("endpointUrl").isOptional(),
                "the listener cannot verify requests without it");
        Assert.assertFalse(byProject.getProperties().get("projectNumber").isOptional(),
                "the listener cannot verify requests without it");
    }

    @Test
    public void testGoogleChatReleasesTheWebhookBeforeRunningTheAgent() {
        String src = generateForGoogleChat("mathTutorAgent", null);

        int respond = src.indexOf("check caller->respond();");
        int offload = src.indexOf("_ = start self.replyToChatMessage(event, caller);");
        Assert.assertTrue(respond >= 0 && offload > respond,
                "the dispatcher blocks up to 28s for respond(), so it must be released first: " + src);
        Assert.assertTrue(src.indexOf("caller->sendMessage(reply)") > offload,
                "the reply belongs on the offloaded strand, not the handler: " + src);
    }

    @Test
    public void testGoogleChatRepliesInTheOriginatingThread() {
        String src = generateForGoogleChat("mathTutorAgent", null);

        Assert.assertTrue(src.contains("chat:ChatThread? thread = event.message.thread;")
                        && src.contains("if thread is chat:ChatThread {"),
                "thread is an optional field, so it cannot be set unconditionally: " + src);
        Assert.assertTrue(src.contains("reply.thread = thread;"),
                "the answer should land under the question, not loose in the space: " + src);
    }

    private String generateForAgentChat(String basePath, String existingSource) {
        return generateForAgentChat(basePath, existingSource, Map.of());
    }

    private String generateForAgentChat(String basePath, String existingSource, Map<String, String> formValues) {
        AgentTriggerChannel channel = channel("ballerina", "ai");
        ServiceInitModel form = channel.initModel(new GetServiceInitModelContext("ballerina", "ai", "ai",
                "1.0.0", null, null, null, false, "mathTutorAgent", null)).orElseThrow();
        form.addProperty(AGENT_NAME_PROPERTY, new Value.ValueBuilder()
                .enabled(true).editable(false).value("mathTutorAgent").build());
        form.getProperties().get("basePath").setValue(basePath);
        formValues.forEach((key, value) -> form.addProperty(key,
                new Value.ValueBuilder().enabled(true).value(value).build()));
        return render(AgentTriggerServiceBuilder.buildEdits(form, null, channel,
                rootOf(existingSource), "main.bal"));
    }

    @Test
    public void testAgentChatServiceIsWiredToTheAgent() {
        String src = generateForAgentChat("/math", "\n");

        Assert.assertTrue(src.contains("service /math on agentChatListener"),
                "the user's path should be the service path: " + src);
        Assert.assertTrue(src.contains("resource function post chat(@http:Payload ai:ChatReqMessage request)"),
                "the chat endpoint should be the built-in ai:ChatReqMessage contract: " + src);
        Assert.assertTrue(src.contains("check mathTutorAgent.run(request.message, sessionId = request.sessionId)"),
                "the agent should be called with the request's own message and session: " + src);
        Assert.assertTrue(src.contains("import ballerina/ai;") && src.contains("import ballerina/http;"),
                "both modules the chat service needs should be imported: " + src);
    }

    @Test
    public void testAgentChatEscapesHyphensInThePath() {
        String src = generateForAgentChat("/math-tutor-agent", "\n");

        Assert.assertTrue(src.contains("service /math\\-tutor\\-agent on agentChatListener"),
                "'-' is not an identifier character in Ballerina, so the path must escape it: " + src);
    }

    @Test
    public void testAgentChatDeclaresAListenerWhenTheProjectHasNone() {
        String src = generateForAgentChat("/math", "\n");

        Assert.assertTrue(src.contains(
                        "listener ai:Listener agentChatListener = new (listenOn = check http:getDefaultListener());"),
                "the first chat service should bring its own listener: " + src);
    }

    @Test
    public void testAgentChatReusesTheProjectsExistingListener() {
        String src = generateForAgentChat("/support", """
                import ballerina/ai;

                listener ai:Listener sharedChatListener = new (listenOn = check http:getDefaultListener());
                """);

        Assert.assertTrue(src.contains("service /support on sharedChatListener"),
                "every chat service shares one listener: " + src);
        Assert.assertFalse(src.contains("listener ai:Listener agentChatListener"),
                "a second listener would take a second port for no reason: " + src);
    }

    @Test
    public void testAgentChatPathIsAlwaysAbsolute() {
        Assert.assertTrue(generateForAgentChat("support", "\n").contains("service /support on"),
                "a path typed without a leading slash must not emit invalid source");
    }

    @Test
    public void testAgentChatCreatesACustomPortListener() {
        String src = generateForAgentChat("/math", "\n",
                Map.of("port", "9091", ServiceInitModel.KEY_LISTENER_VAR_NAME, "mathTutorListener"));

        Assert.assertTrue(src.contains("listener ai:Listener mathTutorListener = new (listenOn = 9091);"),
                "a chosen port should produce its own ai:Listener, not the default one: " + src);
        Assert.assertTrue(src.contains("service /math on mathTutorListener"),
                "the service should attach to the custom listener: " + src);
    }

    @Test
    public void testAgentChatCustomPortOverridesAnExistingListener() {
        String src = generateForAgentChat("/support", """
                import ballerina/ai;

                listener ai:Listener sharedChatListener = new (listenOn = check http:getDefaultListener());
                """,
                Map.of("port", "9091", ServiceInitModel.KEY_LISTENER_VAR_NAME, "supportListener"));

        Assert.assertTrue(src.contains("listener ai:Listener supportListener = new (listenOn = 9091);"),
                "an explicit port is a deliberate choice and must not be silently folded into an unrelated "
                        + "listener: " + src);
        Assert.assertTrue(src.contains("service /support on supportListener"));
    }

    private ServiceInitModel httpForm(String basePath, String instructions) {
        AgentTriggerChannel channel = channel("ballerina", "http");
        ServiceInitModel form = channel.initModel(new GetServiceInitModelContext("ballerina", "http", "http",
                "2.14.1", null, null, null, false, "issueTriageAgent", null)).orElseThrow();
        form.addProperty(AGENT_NAME_PROPERTY, new Value.ValueBuilder()
                .enabled(true).editable(false).value("issueTriageAgent").build());
        channel.additionalProperties().forEach(form::addProperty);
        form.getProperties().get("basePath").setValue(basePath);
        form.getProperties().get("instructions").setValue(instructions);
        return form;
    }

    private String generateForHttp(String basePath, String instructions, String existingSource) {
        return render(AgentTriggerServiceBuilder.buildEdits(httpForm(basePath, instructions), null,
                channel("ballerina", "http"), rootOf(existingSource), "main.bal"));
    }

    private static final String ORDERS_SERVICE = """
            listener http:Listener httpListener = new (9090);

            service /orders on httpListener {

                resource function get .() returns string|error {
                    return "ok";
                }
            }
            """;

    /** The form as the wizard submits it when the user picked "Use an existing service". */
    private ServiceInitModel reuseForm(String basePath) {
        ServiceInitModel form = httpForm("/ownService", "Triage this issue.");
        form.addProperty(ServiceInitModel.KEY_EXISTING_SERVICE,
                new Value.ValueBuilder().enabled(true).value(basePath).build());
        return form;
    }

    private String generateReusing(String basePath, String existingSource) {
        return render(AgentTriggerServiceBuilder.buildEdits(reuseForm(basePath), null,
                channel("ballerina", "http"), rootOf(existingSource), "main.bal"));
    }

    @Test
    public void testHttpEndpointJoinsTheSelectedService() {
        String src = generateReusing("/orders", ORDERS_SERVICE);

        Assert.assertFalse(src.contains("service /orders"),
                "the service is already there; a second one on the same path compiles and then fails to "
                        + "start: " + src);
        Assert.assertTrue(src.contains("resource function post ."),
                "the endpoint should arrive as a member of the service that exists: " + src);
        Assert.assertTrue(src.contains("issueTriageAgent.run("),
                "a joined resource still has to call the agent: " + src);
    }

    @Test
    public void testSelectingAServiceOverridesTheListenerChooser() {
        ServiceInitModel form = reuseForm("/orders");
        form.addProperty("port", new Value.ValueBuilder().enabled(true).value("8080").build());
        form.addProperty(ServiceInitModel.KEY_LISTENER_VAR_NAME,
                new Value.ValueBuilder().enabled(true).value("ordersListener").build());

        String src = render(AgentTriggerServiceBuilder.buildEdits(form, null, channel("ballerina", "http"),
                rootOf(ORDERS_SERVICE), "main.bal"));

        Assert.assertFalse(src.contains("ordersListener"),
                "naming a service names its listener too, so a stale listener choice must not split the "
                        + "endpoint into a second service: " + src);
        Assert.assertTrue(src.contains("resource function post ."),
                "the endpoint should join the selected service: " + src);
    }

    @Test
    public void testHttpEndpointDeclaresItsOwnServiceWhenCreatingNew() {
        String src = generateForHttp("/triage", "Triage this issue.", ORDERS_SERVICE);

        Assert.assertTrue(src.contains("service /triage on"),
                "a path nothing serves yet should still get its own service: " + src);
    }

    @Test
    public void testJoiningRefusesToDuplicateAResourceThatExists() {
        String source = """
                listener http:Listener httpListener = new (9090);

                service /orders on httpListener {

                    resource function post .(@http:Payload string payload) returns string|error {
                        return "ok";
                    }
                }
                """;

        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> AgentTriggerServiceBuilder.buildEdits(reuseForm("/orders"), null,
                        channel("ballerina", "http"), rootOf(source), "main.bal"));

        Assert.assertTrue(thrown.getMessage().contains("post ."),
                "two resources with the same accessor and path do not compile, so the message has to name "
                        + "the one that clashes: " + thrown.getMessage());
        Assert.assertEquals(thrown.toValidationResult().propertyPath(), "existingService",
                "the failure has to land on a field the user can see, or the form closes on a submit that "
                        + "wrote nothing");
        Assert.assertTrue(thrown.toValidationResult().isError(),
                "a warning would not stop generation");
    }

    @Test
    public void testJoiningAllowsADifferentMethodOnTheSamePath() {
        String source = """
                listener http:Listener httpListener = new (9090);

                service /orders on httpListener {

                    resource function get .() returns string|error {
                        return "ok";
                    }
                }
                """;

        Assert.assertTrue(render(AgentTriggerServiceBuilder.buildEdits(reuseForm("/orders"), null,
                        channel("ballerina", "http"), rootOf(source), "main.bal"))
                        .contains("resource function post ."),
                "only the accessor and path together identify a resource");
    }

    @Test
    public void testHttpEndpointJoinsAKebabPathThroughItsEscape() {
        String src = generateReusing("/order-tracker", """
                listener http:Listener httpListener = new (9090);

                service /order\\-tracker on httpListener {
                }
                """);

        Assert.assertFalse(src.contains("service /order"),
                "the escape is source syntax, so the typed URL and the declared path are the same "
                        + "service: " + src);
        Assert.assertTrue(src.contains("resource function post ."),
                "the endpoint should join it: " + src);
    }

    @Test
    public void testHttpEndpointDoesNotJoinAServiceOfAnotherKind() {
        String src = generateReusing("/orders", """
                service graphql:Service /orders on httpListener {
                }
                """);

        Assert.assertTrue(src.contains("service /ownService on"),
                "a service that declares a type descriptor is not somewhere an HTTP resource can go, so "
                        + "the endpoint falls back to declaring its own: " + src);
    }

    @Test
    public void testAnEmptyProjectIsNotAskedToChoose() {
        ServiceInitModel form = httpForm("/agent", "Triage this issue.");

        Assert.assertNull(form.getProperties().get(ServiceInitModel.KEY_CONFIGURE_ENDPOINT),
                "with nothing to reuse there is no choice to make, so the radio must not appear");
        Assert.assertNull(HttpAgentTriggerChannel.pathField(List.of()).getTypes().getFirst().validations(),
                "and the path carries no collision rule, because nothing can collide");
    }

    @Test
    public void testATakenPathIsRefusedWhenCreatingNew() {
        Value path = HttpAgentTriggerChannel.endpointChoice(List.of("/orders"), null)
                .getChoices().getFirst().getProperties().get("basePath");
        ValidationRule rule = path.getTypes().getFirst().validations().getFirst();

        Assert.assertEquals(rule.getRule(), "common.validate.not.one.of");
        Assert.assertEquals(rule.getArgs().get("values"), List.of("/orders"),
                "the rule has to carry the paths that are actually taken");
        Assert.assertNotNull(rule.getMessage(), "a generic rule message would not tell the user what to do");
    }

    @Test
    public void testReusingAServiceIsNotAskedAboutListeners() {
        Value chooser = new Value.ValueBuilder()
                .metadata("Listener Configuration", "")
                .types(List.of(PropertyType.types(Value.FieldType.CHOICE)))
                .enabled(true).editable(true).build();
        List<Value> branches = HttpAgentTriggerChannel.endpointChoice(List.of("/orders"), chooser).getChoices();

        Assert.assertTrue(branches.getFirst().getProperties()
                        .containsKey(ServiceInitModel.KEY_CONFIGURE_LISTENER),
                "creating a service is where the listener is decided");
        Assert.assertFalse(branches.get(1).getProperties()
                        .containsKey(ServiceInitModel.KEY_CONFIGURE_LISTENER),
                "the chosen service already has a listener, so the question does not apply");
    }

    @Test
    public void testAnExistingServiceIsOfferedForReuse() {
        List<Value> branches = HttpAgentTriggerChannel.endpointChoice(List.of("/orders"), null).getChoices();

        Assert.assertTrue(branches.getFirst().isEnabled(), "creating a new service stays the default");
        Assert.assertFalse(branches.get(1).isEnabled(), "reuse is opt-in");
        Value selector = branches.get(1).getProperties().get(ServiceInitModel.KEY_EXISTING_SERVICE);
        Assert.assertEquals(selector.getTypes().getFirst().fieldType(), Value.FieldType.SINGLE_SELECT,
                "reuse is a plain select box, not a free-text field");
        Assert.assertNull(selector.getTypes().getFirst().options(),
                "options route a SINGLE_SELECT to the expression editor, which renders it as an enum with "
                        + "a 'No Selection' entry instead of a plain dropdown");
        Assert.assertEquals(selector.getItems(), List.of("/orders"));
        Assert.assertEquals(selector.getValue(), "/orders", "the first service is preselected");
    }

    @Test
    public void testOnlyJoinableServicesAreOfferedAsPaths() {
        List<String> paths = HttpAgentTriggerChannel.servedPaths(rootOf("""
                service /orders on httpListener {
                }

                service /order\\-tracker on httpListener {
                }

                service graphql:Service /graph on httpListener {
                }

                service telegram:TelegramService on telegramListener {
                }
                """));

        Assert.assertEquals(paths, List.of("/orders", "/order-tracker"),
                "the list must offer exactly what appendToExistingService can join, and offer it as a URL "
                        + "rather than as source: " + paths);
    }

    @Test
    public void testNoDocumentOffersNoPaths() {
        Assert.assertTrue(HttpAgentTriggerChannel.servedPaths(null).isEmpty(),
                "a missing document must degrade to 'declare a new service', not fail");
    }

    @Test
    public void testHttpEndpointIsWiredToTheAgent() {
        String src = generateForHttp("/issue-triage", "Triage this issue.", "\n");

        Assert.assertTrue(src.contains("service /issue\\-triage on httpDefaultListener"),
                "the user's path should be the service path, with '-' escaped: " + src);
        Assert.assertTrue(src.contains("resource function post ."),
                "one endpoint should be one URL, so the resource sits on the base path: " + src);
        Assert.assertTrue(src.contains("issueTriageAgent.run(string `Triage this issue."),
                "the agent should be called with the assembled prompt, inline as the argument: " + src);
        Assert.assertFalse(src.contains("string prompt ="),
                "the prompt is not a separate declaration: " + src);
        Assert.assertTrue(src.contains("import ballerina/http;"),
                "the endpoint needs ballerina/http: " + src);
    }

    private String generateForShapedHttp(String accessor, String path, List<Parameter> parameters,
                                         String... responseBodyTypes) {
        return generateForHttpResponding(accessor, path, parameters, "200", responseBodyTypes);
    }

    /** The status code the creation form seeds, so nothing is wrapped in a status-code record. */
    private String generateForUnwrappedHttp(String accessor, String... responseBodyTypes) {
        return generateForHttpResponding(accessor, ".", List.of(),
                "post".equalsIgnoreCase(accessor) ? "201" : "200", responseBodyTypes);
    }

    private String generateForHttpResponding(String accessor, String path, List<Parameter> parameters,
                                             String statusCode, String... responseBodyTypes) {
        return generateForHttpResponding(AgentRunShape.UNKNOWN, accessor, path, parameters, statusCode,
                responseBodyTypes);
    }

    private String generateForHttpResponding(AgentRunShape runShape, String accessor, String path,
                                             List<Parameter> parameters, String statusCode,
                                             String... responseBodyTypes) {
        return generateForHttpResponses(runShape, accessor, path, parameters, Arrays.stream(responseBodyTypes)
                .map(body -> response(statusCode, body)).toList());
    }

    private static HttpResponse response(String statusCode, String body) {
        return new HttpResponse(
                new Value.ValueBuilder().enabled(true).value(statusCode).build(),
                new Value.ValueBuilder().enabled(true).value(body).build(),
                null, null, new Value.ValueBuilder().enabled(false).value("").build(), null, true, true);
    }

    private String generateForHttpResponses(AgentRunShape runShape, String accessor, String path,
                                            List<Parameter> parameters, List<HttpResponse> responses) {
        ModulePartNode main = rootOf("\n");
        return render(httpEdits(runShape, accessor, path, parameters, responses, main, List.of(main)));
    }

    private Map<String, List<TextEdit>> httpEdits(AgentRunShape runShape, String accessor, String path,
                                                  List<Parameter> parameters, List<HttpResponse> responses,
                                                  ModulePartNode main, List<ModulePartNode> moduleRoots) {
        ServiceInitModel form = httpForm("/triage", "Triage it.");
        FunctionReturnType returnType = new FunctionReturnType(
                new Value.ValueBuilder().enabled(true).value("").build());
        returnType.setResponses(responses);
        Function shaped = new Function.FunctionBuilder()
                .kind("RESOURCE")
                .accessor(new Value.ValueBuilder().enabled(true).value(accessor).build())
                .name(new Value.ValueBuilder().enabled(true).value(path).build())
                .parameters(new ArrayList<>(parameters))
                .returnType(returnType)
                .enabled(true)
                .build();
        form.setResource(shaped);

        return AgentTriggerServiceBuilder.buildEdits(form, null, channel("ballerina", "http"), main, moduleRoots,
                "main.bal", runShape);
    }

    private static Parameter param(String httpParamType, String type, String name) {
        return new Parameter(null, "REQUIRED",
                new Value.ValueBuilder().enabled(true).value(type).build(),
                new Value.ValueBuilder().enabled(true).value(name).build(),
                null, null, true, true, false, false, httpParamType, false, null, false);
    }

    @Test
    public void testShapedHttpEndpointKeepsTheUsersSignature() {
        String src = generateForShapedHttp("GET", "issues/[string owner]",
                List.of(param("QUERY", "string", "priority")), "string");

        Assert.assertTrue(src.contains("resource function get issues/[string owner]"),
                "the method and path the user chose should be the resource's own: " + src);
        Assert.assertTrue(src.contains("priority"),
                "a query parameter the user declared should reach the signature: " + src);
    }

    @Test
    public void testShapedHttpEndpointLeavesAnUndeliverableAnswerToTheUser() {
        String src = generateForShapedHttp("POST", ".", List.of(), "xml");

        Assert.assertTrue(src.contains("string result = check issueTriageAgent.run(string `Triage it.`);"),
                "xml is not a subtype of json, so run cannot bind it: " + src);
        Assert.assertTrue(src.contains("// TODO: map the agent's result to the declared response type"),
                "the mapping is the user's and has to be visible: " + src);
        Assert.assertTrue(src.contains("return error(\"response mapping not implemented\", result = result);"),
                "the placeholder still has to compile, so it returns an error rather than the answer: " + src);
        Assert.assertFalse(src.contains("return {body: result};"),
                "a body field the answer cannot fill must not be generated: " + src);
    }

    @Test
    public void testShapedHttpEndpointBindsTheAnswerToADeclaredRecordType() {
        String src = generateForShapedHttp("POST", ".", List.of(), "IssueSummary");

        Assert.assertTrue(src.contains("IssueSummary result = check issueTriageAgent.run(string `Triage it.`);"),
                "run is dependently typed, so a json-compatible record binds the answer directly: " + src);
        Assert.assertTrue(src.contains("return {body: result};"),
                "the bound answer fills the status code record's body: " + src);
        Assert.assertFalse(src.contains("// TODO:"),
                "nothing is left for the user to map: " + src);
    }

    @Test
    public void testShapedHttpEndpointBindsTheAnswerToADeclaredArrayType() {
        String src = generateForShapedHttp("POST", ".", List.of(), "IssueSummary[]");

        Assert.assertTrue(src.contains("IssueSummary[] result = check issueTriageAgent.run(string `Triage it.`);"),
                "an array of a json-compatible type binds too: " + src);
        Assert.assertFalse(src.contains("// TODO:"), src);
    }

    @Test
    public void testShapedHttpEndpointBindsTheUnionOfEverySuccessResponse() {
        String src = generateForUnwrappedHttp("POST", "OpportunityRecord", "AccountRecord");

        Assert.assertTrue(src.contains(
                        "OpportunityRecord|AccountRecord result = check issueTriageAgent.run(string `Triage it.`);"),
                "run derives an anyOf schema from a union, so every declared response is reachable: " + src);
        Assert.assertFalse(src.contains("// TODO:"), src);
    }

    @Test
    public void testACatchAllResponseYieldsToTheSpecificOnesItWouldSubsume() {
        String src = generateForUnwrappedHttp("POST", "json", "OpportunityRecord", "AccountRecord");

        Assert.assertTrue(src.contains(
                        "OpportunityRecord|AccountRecord result = check issueTriageAgent.run(string `Triage it.`);"),
                "json matches any payload first, so binding it would make the records unreachable: " + src);
        Assert.assertTrue(src.contains("returns error|json|OpportunityRecord|AccountRecord"),
                "the declared contract still offers every response the user added: " + src);
    }

    @Test
    public void testACatchAllResponseIsStillBoundWhenItIsTheOnlyKind() {
        String src = generateForUnwrappedHttp("POST", "json", "json");

        Assert.assertTrue(src.contains("json result = check issueTriageAgent.run(string `Triage it.`);"),
                "with nothing specific to yield to, the catch-all is the answer type: " + src);
    }

    @Test
    public void testAnUnbindableSiblingLeavesTheUnionAlone() {
        String src = generateForUnwrappedHttp("POST", "OpportunityRecord", "xml");

        Assert.assertTrue(src.contains("OpportunityRecord result = check issueTriageAgent.run(string `Triage it.`);"),
                "one member run cannot bind would poison the whole union, so the first response wins: " + src);
        Assert.assertFalse(src.contains("|xml result"), "xml must not reach the binding: " + src);
    }

    @Test
    public void testABodilessResponseYieldsToOneThatCarriesTheAnswer() {
        String src = generateForHttpResponses(AgentRunShape.UNKNOWN, "POST", ".", List.of(),
                List.of(response("201", "json"), response("404", "")));

        Assert.assertTrue(src.contains("json result = check issueTriageAgent.run(string `Triage it.`);"),
                "a response without a body cannot carry the answer: " + src);
        Assert.assertTrue(src.contains("http:NotFound"), "the declared contract keeps the 404: " + src);
    }

    @Test
    public void testOnlyBodilessResponsesLeaveTheAnswerToTheUser() {
        String src = generateForHttpResponses(AgentRunShape.UNKNOWN, "POST", ".", List.of(),
                List.of(response("404", "")));

        Assert.assertTrue(src.contains("returns error|http:NotFound"), src);
        Assert.assertTrue(src.contains("// TODO: map the agent's result to the declared response type"), src);
    }

    @Test
    public void testAReusableResponseFollowsTypesBalAndImportsHttp() {
        HttpResponse notFound = response("404", "");
        notFound.setName(new Value.ValueBuilder().enabled(true).editable(true).value("NotFoundResponse").build());
        ModulePartNode main = rootOf("\n");
        ModulePartNode types = (ModulePartNode) SyntaxTree.from(
                TextDocuments.from("import ballerina/time;\n\npublic type Stamp time:Utc;\n"), "types.bal").rootNode();

        List<TextEdit> typesEdits = httpEdits(AgentRunShape.UNKNOWN, "POST", ".", List.of(),
                List.of(response("201", "json"), notFound), main, List.of(main, types)).get("types.bal");

        Assert.assertNotNull(typesEdits, "the reusable response belongs in types.bal");
        Assert.assertEquals(typesEdits.size(), 2, typesEdits.toString());
        Assert.assertEquals(typesEdits.get(0).getRange().getStart().getLine(), 0);
        Assert.assertTrue(typesEdits.get(0).getNewText().contains("import ballerina/http;"),
                "the status-code record needs http: " + typesEdits);
        Assert.assertEquals(typesEdits.get(1).getRange().getStart().getLine(), 2,
                "the type goes after the existing declarations, not above the imports: " + typesEdits);
        Assert.assertTrue(typesEdits.get(1).getNewText().contains("public type NotFoundResponse record {|"),
                typesEdits.toString());
    }

    @Test
    public void testAReusableResponseSkipsAnImportWithoutAnOrg() {
        HttpResponse notFound = new HttpResponse(
                new Value.ValueBuilder().enabled(true).value("404").build(),
                new Value.ValueBuilder().enabled(true).value("Missing").setImports(Map.of("missing", "missing"))
                        .build(),
                null, new Value.ValueBuilder().enabled(true).editable(true).value("NotFoundResponse").build(),
                new Value.ValueBuilder().enabled(false).value("").build(), null, true, true);
        ModulePartNode main = rootOf("\n");

        List<TextEdit> typesEdits = httpEdits(AgentRunShape.UNKNOWN, "POST", ".", List.of(),
                List.of(response("201", "json"), notFound), main, List.of(main)).get("types.bal");

        Assert.assertNotNull(typesEdits, "the reusable response belongs in types.bal");
        String imports = typesEdits.get(0).getNewText();
        Assert.assertTrue(imports.contains("import ballerina/http;"), imports);
        Assert.assertFalse(imports.contains("missing"), "a module id without an org has no import: " + imports);
    }

    @Test
    public void testAnErrorStatusBodyYieldsToASuccessResponse() {
        String src = generateForHttpResponses(AgentRunShape.UNKNOWN, "POST", ".", List.of(),
                List.of(response("201", "json"), response("404", "string")));

        Assert.assertTrue(src.contains("json result = check issueTriageAgent.run(string `Triage it.`);"),
                "the answer belongs in the success response, not the 404: " + src);
        Assert.assertTrue(src.contains("return result;"), src);
    }

    @Test
    public void testAnErrorStatusBodyCarriesTheAnswerWhenItIsTheOnlyOne() {
        String src = generateForHttpResponses(AgentRunShape.UNKNOWN, "POST", ".", List.of(),
                List.of(response("404", "string")));

        Assert.assertTrue(src.contains("string result = check issueTriageAgent.run(string `Triage it.`);"), src);
        Assert.assertTrue(src.contains("return {body: result};"), src);
    }

    @Test
    public void testStatusCodeWrappedSuccessResponsesAreNotUnioned() {
        String src = generateForShapedHttp("POST", ".", List.of(), "OpportunityRecord", "AccountRecord");

        Assert.assertTrue(src.contains("OpportunityRecord result = check issueTriageAgent.run(string `Triage it.`);"),
                "a status code record carries http:Status, an object, so run cannot bind it: " + src);
        Assert.assertTrue(src.contains("return {body: result};"), src);
    }

    @Test
    public void testShapedHttpEndpointDoesNotBindAnydata() {
        String src = generateForShapedHttp("POST", ".", List.of(), "anydata");

        Assert.assertTrue(src.contains("string result = check issueTriageAgent.run(string `Triage it.`);"),
                "anydata admits xml and byte[], so it is not a json subtype and fails at request time: " + src);
        Assert.assertTrue(src.contains("// TODO: map the agent's result to the declared response type"), src);
    }

    @Test
    public void testShapedHttpEndpointDeliversTheAnswerWhenTheDeclaredTypeAcceptsIt() {
        String src = generateForShapedHttp("POST", ".", List.of(), "string");

        Assert.assertTrue(src.contains("string result = check issueTriageAgent.run(string `Triage it.`);"), src);
        Assert.assertTrue(src.contains("return {body: result};"),
                "a string body takes the answer directly, wrapped by the status code record: " + src);
        Assert.assertFalse(src.contains("// TODO:"),
                "nothing is left for the user to map: " + src);
    }

    @Test
    public void testHttpEndpointHandlesTheAgentFailureInsteadOfReturningIt() {
        String src = generateForShapedHttp("POST", ".", List.of(), "string");

        Assert.assertTrue(src.contains("do {"), "the resource wraps its body like every other http resource: " + src);
        Assert.assertTrue(src.contains("} on fail error err {"), src);
        Assert.assertTrue(src.contains("return error(\"unhandled error\", err);"),
                "the agent's own error must not reach the caller verbatim: " + src);
    }

    @Test
    public void testShapedHttpEndpointPromptsWithPathParameters() {
        String src = generateForShapedHttp("GET", "accounts/[string owner]/[int year]",
                List.of(param("QUERY", "string", "region")), "string");

        Assert.assertTrue(src.contains("resource function get accounts/[string owner]/[int year]"),
                "the path the user typed should be the resource path: " + src);
        Assert.assertTrue(src.contains("owner:") && src.contains("${owner}"),
                "a path parameter is request data and belongs in the prompt: " + src);
        Assert.assertTrue(src.contains("year:") && src.contains("${year.toJsonString()}"),
                "a non-string path parameter is rendered as json: " + src);
        Assert.assertTrue(src.indexOf("owner:") < src.indexOf("region:"),
                "path parameters come first, matching their order in the signature: " + src);
    }

    @Test
    public void testShapedHttpEndpointReturnsTheBodyWhenTheStatusCodeWrapsIt() {
        String src = generateForShapedHttp("POST", "process", List.of(), "json");

        Assert.assertTrue(src.contains("json result = check issueTriageAgent.run(string `Triage it.`);"), src);
        Assert.assertTrue(src.contains("return {body: result};"),
                "a wrapped return puts the answer in the body field: " + src);
    }

    @Test
    public void testShapedHttpEndpointPromptsWithEveryDeclaredParameter() {
        String src = generateForShapedHttp("POST", ".",
                List.of(param("QUERY", "string", "region"), param("PAYLOAD", "json", "issue")), "string");

        Assert.assertTrue(src.contains("region:") && src.contains("${region}"),
                "a string parameter interpolates as itself: " + src);
        Assert.assertTrue(src.contains("issue:") && src.contains("${issue.toJsonString()}"),
                "a non-string parameter is rendered as json: " + src);
    }

    @Test
    public void testShapedHttpEndpointExcludesHeadersFromThePrompt() {
        String src = generateForShapedHttp("POST", ".",
                List.of(param("HEADER", "string", "authorization"), param("QUERY", "string", "region")), "string");

        Assert.assertTrue(src.contains("@http:Header string authorization"),
                "the header should still reach the resource signature: " + src);
        Assert.assertFalse(src.contains("${authorization}"),
                "a header is transport metadata, not agent input, and must not reach the prompt: " + src);
        Assert.assertTrue(src.contains("${region}"),
                "a query parameter should still reach the prompt: " + src);
    }

    @Test
    public void testHttpEndpointDoesNotOffloadTheAgentCall() {
        String src = generateForHttp("/issue-triage", "Triage this issue.", "\n");

        Assert.assertFalse(src.contains("start self."),
                "a caller is waiting for the answer, so the run must not be offloaded: " + src);
        Assert.assertTrue(src.contains("return"),
                "the agent's answer is the HTTP response: " + src);
    }

    @Test
    public void testHttpEndpointCarriesTheUsersInstructions() {
        String src = generateForHttp("/triage", "Suggest a priority label.", "\n");

        Assert.assertTrue(src.contains("issueTriageAgent.run(string `Suggest a priority label."),
                "the instructions should open the prompt: " + src);
        Assert.assertTrue(src.contains("Request payload:"),
                "a single carried parameter gets a heading rather than its own name: " + src);
    }

    @Test
    public void testHttpEndpointReusesTheProjectsExistingListener() {
        String src = generateForHttp("/triage", "Triage.", """
                import ballerina/http;

                listener http:Listener sharedListener = http:getDefaultListener();
                """);

        Assert.assertTrue(src.contains("service /triage on sharedListener"),
                "endpoints should share one listener: " + src);
        Assert.assertFalse(src.contains("listener http:Listener httpDefaultListener"),
                "a second listener would take a second port for no reason: " + src);
    }

    @Test
    public void testNoAgentLeavesTheTriggerUntouched() {
        ServiceInitModel form = initForm("whatsapp.business");
        Assert.assertFalse(AgentTriggerServiceBuilder.handles(form),
                "a form with no agent must not route to the agent-trigger builder");

        String src = render(SchemaDrivenSourceGenerator.buildAddServiceEditsForTrigger(
                form, triggerModel("whatsapp.business"), rootOf("\n"), "main.bal"));
        Assert.assertFalse(src.contains("start "), "no agent bound -> no reply strand: " + src);
        Assert.assertFalse(src.contains("whatsappClient"), "no agent bound -> no reply client: " + src);
        Assert.assertFalse(src.contains(".run("), "no agent bound -> no agent call: " + src);
    }

    @Test
    public void testACatalogOnlyConnectorReachesTheAgent() {
        String src = generateForEvent("kafka", "streamAgent", "Service", "onConsumerRecord", true);

        Assert.assertTrue(src.contains("service kafka:Service on kafkaListener"),
                "a connector with a single service type should still name it: " + src);
        Assert.assertTrue(src.contains("remote function onConsumerRecord(kafka:AnydataConsumerRecord[] records)"),
                "the payload type is composed from the schema's binding template, not left as anydata: " + src);
        Assert.assertTrue(src.contains("_ = start self.runAgentOnConsumerRecord(records);"),
                "the handler should offload rather than block the consumer: " + src);
        Assert.assertTrue(src.contains("function runAgentOnConsumerRecord(kafka:AnydataConsumerRecord[] records)"),
                "the reply method should take the handler's own parameters: " + src);
    }

    @Test
    public void testACatalogHandlerNobodyChoseIsNotEmitted() {
        String src = generateForEvent("kafka", "streamAgent", "Service", "onConsumerRecord", true);

        Assert.assertEquals(src.split("remote function ", -1).length - 1, 1,
                "a catalog handler is opt-in, so emitting the siblings would turn on behaviour "
                        + "the connector deliberately leaves off: " + src);
        Assert.assertFalse(src.contains("onError"), "onError was not chosen: " + src);
    }

    @Test
    public void testABrokerServiceKeepsItsQueueBinding() {
        String src = generateForEvent("rabbitmq", "orderAgent", "Service", "onMessage", true);

        Assert.assertTrue(src.contains("@rabbitmq:ServiceConfig"),
                "a broker binds its queue through a service annotation; without it the service "
                        + "compiles and consumes nothing: " + src);
        Assert.assertTrue(src.contains("queueName"), "the queue the form asked for should reach the source: " + src);
        Assert.assertTrue(src.indexOf("@rabbitmq:ServiceConfig") < src.indexOf("service rabbitmq:Service"),
                "an annotation attaches above the declaration it annotates: " + src);
    }

    @Test
    public void testChangeDataCapturePreselectsACreate() {
        ServiceInitModel form = initForm("mysql");
        channel("mysql").customizeInitModel(form, triggerModel("mysql"));

        Value handler = form.getProperties().get(HANDLER_PROPERTY);
        Assert.assertNotNull(handler, "a connector with one service type has no channel dropdown to nest "
                + "the event choice under, so it belongs on the form itself");
        Assert.assertEquals(handler.getValue(), "onCreate",
                "onRead fires once per pre-existing row of the initial snapshot -- an agent run per row "
                        + "of the table, on the first start");
        Assert.assertEquals(handler.getTypes().getFirst().options().stream().map(Option::value).toList(),
                List.of("onRead", "onCreate", "onUpdate", "onDelete", "onError"),
                "only the default moves; every event stays on offer");
    }

    @Test
    public void testEveryPayloadTheHandlerCarriesReachesThePrompt() {
        String src = generateForEvent("mysql", "auditAgent", "cdc:Service", "onUpdate", true);

        Assert.assertTrue(src.contains("_ = start self.runAgentOnUpdate(before, after);"),
                "a row update hands over both versions of the row: " + src);
        Assert.assertTrue(src.contains("${before.toJsonString()}") && src.contains("${after.toJsonString()}"),
                "a prompt built from the first parameter alone would silently drop half the event: " + src);
    }

    @Test
    public void testAListenerSuppliedHandleIsPassedOnButNotPrompted() {
        String src = generateForEvent("solace", "queueAgent", "Service", "onMessage", true);

        Assert.assertTrue(src.contains("_ = start self.runAgentOnMessage(message, caller);"),
                "the reply method has to be callable with what the handler was given: " + src);
        Assert.assertTrue(src.contains("function runAgentOnMessage(solace:Message message, solace:Caller caller)"),
                "a caller the listener supplies stays in the signature: " + src);
        Assert.assertFalse(src.contains("${caller"),
                "a caller carries no event, so there is nothing in it for the agent to read: " + src);
    }

    @Test
    public void testAnEventSourceIsOfferedToAnAgentWithoutBeingRegistered() {
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerinax", "kafka", "event"), "EVENT",
                "every event source is served by the generic channel; naming them one by one is what "
                        + "kept the picker to a curated few");
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerinax", "whatsapp.business", "event"), "CHAT",
                "a chat channel owns its reply path, so it keeps its own implementation");
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerinax", "ai.wso2.integration", "ai"), "CHAT",
                "the voice chat replies in the conversation, so it is offered beside the chat channels");
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerinax", "ai.azure", "ai"), "AI_PLATFORM",
                "a Foundry hosted agent is run by an AI platform, so it is offered apart from the chat channels");
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerinax", "amp", "ai"), "AI_PLATFORM",
                "an agent served to Choreo Agent Manager is offered with the AI platforms, beside Foundry");
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerinax", "ai.aws.bedrock.agentcore", "ai"),
                "AI_PLATFORM",
                "an AgentCore agent is run by an AI platform, so it is offered beside Microsoft Foundry");
    }

    @Test
    public void testAFileTriggerReachesTheAgentThroughTheSameGenericChannel() {
        String src = generateForEvent("ftp", "watcherAgent", "Service", "onFileJson", true);

        Assert.assertTrue(src.contains("service ftp:Service on"),
                "a file connector with a single service type should still name it: " + src);
        Assert.assertTrue(src.contains("remote function onFileJson(json content)"),
                "the content payload is composed from the schema's binding template, just as an event's is: "
                        + src);
        Assert.assertTrue(src.contains("_ = start self.runAgentOnFileJson(content);"),
                "the handler should offload rather than block the listener: " + src);
        Assert.assertTrue(src.contains("function runAgentOnFileJson(json content)"),
                "the reply method should take the handler's own parameters: " + src);
        Assert.assertFalse(src.contains("ftp:FileInfo") || src.contains("ftp:Caller"),
                "fileInfo/caller are opt-in flags, off by default, same mechanism as solace's caller: " + src);
    }

    @Test
    public void testAFileTriggerIsOfferedToAnAgentAsItsOwnKind() {
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerina", "ftp", "file"), "FILE",
                "file integration reuses the same generic channel as event sources, distinguished only by kind");
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerina", "smb", "file"), "FILE");
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerina", "file", "file"), "FILE");
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerinax", "azure.storage.files", "file"), "FILE");
    }

    @Test
    public void testOnlyAnHttpEndpointIsDeletableOnItsOwn() {
        Assert.assertEquals(stamped("ballerina", "http", "agent-http").deletionScope(), "ENTRY_POINT",
                "an http resource returns the answer inline, so it owns no reply method to orphan");
        Assert.assertEquals(stamped("ballerinax", "telegram", "event").deletionScope(), "SERVICE",
                "a chat channel's handler offloads to a reply method and a client field in the same service");
        Assert.assertEquals(stamped("ballerinax", "kafka", "event").deletionScope(), "ENTRY_POINT_BODY",
                "an event handler is required by its service type, so removing the agent empties it instead");
        Assert.assertEquals(stamped("ballerinax", "trigger.github", "event").deletionScope(), "ENTRY_POINT_BODY",
                "one wired handler among required siblings must not take the whole service with it");
        Assert.assertEquals(stamped("ballerina", "ftp", "file").deletionScope(), "ENTRY_POINT_BODY",
                "a file trigger is handled the same way an event source is: the handler is required by its "
                        + "service type, so removing the agent empties it instead");
    }

    private static TriggerBasicInfo stamped(String orgName, String moduleName, String type) {
        return AgentTriggerChannels.withAgentKind(new TriggerBasicInfo(0, moduleName, orgName, moduleName,
                moduleName, "1.0.0", type, moduleName, "", moduleName, "", type));
    }

    @Test
    public void testAConnectorThatIsNeitherAnEventNorFileSourceIsNotOffered() {
        Assert.assertNull(AgentTriggerChannels.kindOf("ballerina", "mcp", "mcp"),
                "an MCP service is consumed by agents, not a caller of one, and has not been taken on");
        Assert.assertTrue(AgentTriggerChannels.forModule("ballerina", "mcp").isEmpty(),
                "the listing and the builder must agree on what is offerable");
    }

    @Test
    public void testASecondEventJoinsACatalogOnlyServiceAsANewHandler() {
        String existing = generateForEvent("mysql", "auditAgent", "cdc:Service", "onCreate", true);
        String src = mergeIntoExisting("mysql", "auditAgent", "cdc:Service", "onDelete", "mysqlCdcListener",
                existing);

        Assert.assertTrue(src.contains("remote function onDelete("),
                "a connector that emits no empty siblings has nothing to splice into, so the second "
                        + "event has to arrive as a whole handler: " + src);
        Assert.assertTrue(src.contains("_ = start self.runAgentOnDelete("),
                "the added handler should offload like the first: " + src);
        Assert.assertTrue(src.contains("_ = start self.runAgentOnCreate("),
                "the event already wired must survive: " + src);
        Assert.assertEquals(src.split("service cdc:Service", -1).length - 1, 1,
                "a second service on the same listener fails to start: " + src);
    }


    private ServiceInitModel durableForm(String orgName, String moduleName, String basePath) {
        AgentTriggerChannel channel = channel(orgName, moduleName);
        ServiceInitModel form = channel.initModel(new GetServiceInitModelContext(orgName, moduleName, moduleName,
                "1.0.0", null, null, null, false, "claimAgent", null, "durable")).orElseThrow();
        form.addProperty(AGENT_NAME_PROPERTY, new Value.ValueBuilder()
                .enabled(true).editable(false).value("claimAgent").build());
        form.addProperty(AGENT_KIND_PROPERTY, new Value.ValueBuilder()
                .enabled(true).editable(false).value("durable").build());
        channel.additionalProperties().forEach(form::addProperty);
        form.getProperties().get("basePath").setValue(basePath);
        return form;
    }

    private static void assertDurableChat(String src, String turn) {
        Assert.assertTrue(src.contains(turn), "the chat turn should go through the session's instance: " + src);
        Assert.assertTrue(src.contains("private map<string> durableSessions = {};"),
                "the service should keep one instance per session: " + src);
        Assert.assertTrue(src.contains("string token = check claimAgent.sendData(instanceId, \"chat\", text);")
                        && src.contains("return claimAgent.waitForDataResult(instanceId, token);"),
                "a turn is a sendData on the chat channel awaited through its token: " + src);
        Assert.assertEquals(src.split("\\.run\\(", -1).length - 1, 1, "run() starts the instance, once: " + src);
        Assert.assertTrue(src.contains("claimAgent.run(\"\")"),
                "an empty prompt makes the instance wait for the first chat message: " + src);
        Assert.assertTrue(src.contains("claimAgent.getResult(existing, string) is workflow:AgentBusyError")
                        && src.contains("import ballerina/workflow;"),
                "a session whose conversation ended should get a new instance: " + src);
        Assert.assertTrue(src.indexOf(".run(") > src.indexOf("function instanceFor(string sessionKey)"),
                "the one run() belongs to instanceFor: " + src);
        Assert.assertFalse(src.contains("sessionId ="), "DurableAgent.run takes no sessionId: " + src);
    }

    @Test
    public void testDurableAgentChatTurnsThroughAnInstance() {
        String src = render(AgentTriggerServiceBuilder.buildEdits(durableForm("ballerina", "ai", "/claims"), null,
                channel("ballerina", "ai"), rootOf("\n"), "main.bal"));

        assertDurableChat(src, "check self.durableTurn(request.sessionId, request.message)");
    }

    @Test
    public void testDurableGoogleChatTurnsThroughAnInstance() {
        Map<String, String> values = new HashMap<>(DURABLE);
        values.putAll(GOOGLE_CHAT_AUDIENCE);
        String src = generateForAgent("googleapis.chat", "claimAgent", null, values);

        assertDurableChat(src, "self.durableTurn(\"googlechat:\" + (event.space?.name ?: \"unknown\"), text)");
    }

    @Test
    public void testDurableEventRunLogsTheInstanceId() {
        String src = generateForAgent("trigger.shopify", "claimAgent", null, DURABLE);

        Assert.assertTrue(src.contains("string|error result = claimAgent.run("),
                "an event starts an instance with a plain run: " + src);
        Assert.assertTrue(src.contains("log:printInfo(\"Agent started\", instanceId = result);"),
                "the result of a durable run is the instance id, and the log should say so: " + src);
        Assert.assertFalse(src.contains("durableSessions"), "an event run needs no session map: " + src);
    }

    @Test
    public void testDurableHttpAcknowledgesWithTheInstanceId() {
        ServiceInitModel form = durableForm("ballerina", "http", "/claims");
        form.getProperties().get("instructions").setValue("File the claim.");
        String src = render(AgentTriggerServiceBuilder.buildEdits(form, null, channel("ballerina", "http"),
                rootOf("\n"), "main.bal"));

        Assert.assertTrue(src.contains("returns http:Accepted|error"),
                "a durable run is what a caller must not block on, so the endpoint acknowledges: " + src);
        Assert.assertTrue(src.contains("return <http:Accepted>{body: {instanceId: result}};"),
                "the acknowledgement carries the instance id: " + src);
        Assert.assertFalse(src.contains("sessionId ="), "DurableAgent.run takes no sessionId: " + src);
    }

    @Test
    public void testDurableChatFormAsksWhatThePlainFormAsks() {
        AgentTriggerServiceBuilder builder = new AgentTriggerServiceBuilder();
        ServiceInitModel durable = builder.getServiceInitModel(new GetServiceInitModelContext("ballerina", "ai",
                "ai", "1.0.0", null, null, null, false, "claimAgent", null, "durable"));
        ServiceInitModel plain = builder.getServiceInitModel(new GetServiceInitModelContext("ballerina", "ai",
                "ai", "1.0.0", null, null, null, false, "mathTutorAgent", null));

        Assert.assertEquals(visibleFields(durable), visibleFields(plain),
                "a durable agent's chat form should ask for nothing more than an AI agent's");
        Assert.assertEquals(durable.getProperties().get(AGENT_KIND_PROPERTY).getValue(), "durable");
    }

    private static List<String> visibleFields(ServiceInitModel form) {
        return form.getProperties().entrySet().stream()
                .filter(entry -> !entry.getValue().isHidden())
                .map(Map.Entry::getKey)
                .toList();
    }

    private String withChatEvent(String source) {
        TextEdit edit = AgentTriggerServiceBuilder.chatEventEdit(rootOf(source), "claimAgent").orElseThrow();
        int offset = TextDocuments.from(source).textPositionFrom(LinePosition.from(
                edit.getRange().getStart().getLine(), edit.getRange().getStart().getCharacter()));
        return normalized(source.substring(0, offset) + edit.getNewText() + source.substring(offset));
    }

    @Test
    public void testDurableChatDeclaresTheChatEvent() {
        String src = withChatEvent(DURABLE_AGENT.formatted(""));

        Assert.assertTrue(src.contains(
                        "    model: provider,\n    events: {chat: {request: string, response: string}}\n"),
                "every chat turn is sent on `chat`, so the agent has to declare it: " + src);
    }

    @Test
    public void testDurableChatAddsToTheDeclaredEvents() {
        String src = withChatEvent(DURABLE_AGENT.formatted(",\n    events: {shipping: {request: string}}"));

        Assert.assertTrue(src.contains(
                        "events: {shipping: {request: string}, chat: {request: string, response: string}}"),
                "the chat event joins the agent's other events: " + src);
    }

    @Test
    public void testDurableChatGivesAOneWayChatEventAResponse() {
        String src = withChatEvent(DURABLE_AGENT.formatted(",\n    events: {chat: {request: string}}"));

        Assert.assertTrue(src.contains("events: {chat: {request: string, response: string}}"),
                "a one-way chat event has no reply to read, so it needs a response type: " + src);
    }

    @Test
    public void testDurableChatKeepsADeclaredChatEvent() {
        String source = DURABLE_AGENT.formatted(",\n    events: {chat: {request: string, response: string}}");

        Assert.assertTrue(AgentTriggerServiceBuilder.chatEventEdit(rootOf(source), "claimAgent").isEmpty(),
                "an agent that already declares `chat` needs no edit");
        Assert.assertTrue(AgentTriggerServiceBuilder.chatEventEdit(rootOf(source), "otherAgent").isEmpty(),
                "another agent's declaration is not touched");
    }


    private static GetServiceInitModelContext eventContext(String channel, String response) {
        return new GetServiceInitModelContext("ballerina", "http", "http", "1.0.0", null, null, null, false,
                "claimAgent", null, "durable", channel, response);
    }

    private ServiceInitModel eventForm(String channel, String response, Function shaped) {
        ServiceInitModel form = new AgentTriggerServiceBuilder().getServiceInitModel(eventContext(channel, response));
        form.getProperties().get("basePath").setValue("/claim-agent");
        form.setResource(shaped);
        return form;
    }

    private static Function eventEndpoint(String path, List<Parameter> parameters, String statusCode, String body) {
        FunctionReturnType returnType = new FunctionReturnType(
                new Value.ValueBuilder().enabled(true).value("").build());
        returnType.setResponses(List.of(new HttpResponse(
                new Value.ValueBuilder().enabled(true).value(statusCode).build(),
                new Value.ValueBuilder().enabled(true).value(body).build(),
                null, null, new Value.ValueBuilder().enabled(false).value("").build(), null, true, true)));
        return new Function.FunctionBuilder()
                .kind("RESOURCE")
                .accessor(new Value.ValueBuilder().enabled(true).value("POST").build())
                .name(new Value.ValueBuilder().enabled(true).value(path).build())
                .parameters(new ArrayList<>(parameters))
                .returnType(returnType)
                .enabled(true)
                .build();
    }

    private String generateForEvent(String channel, String response, Function shaped) {
        return render(AgentTriggerServiceBuilder.buildEdits(eventForm(channel, response, shaped), null,
                channel("ballerina", "http"), rootOf("\n"), "main.bal"));
    }

    @Test
    public void testEventTriggerSendsTheRequestToTheInstanceAndAwaitsTheReply() {
        String src = generateForEvent("chat", "string", eventEndpoint("[string instanceId]/chat",
                List.of(param("PAYLOAD", "string", "payload")), "201", "string"));

        Assert.assertTrue(src.contains("resource function post [string instanceId]/chat(@http:Payload string payload)"
                + " returns error|string {"), "the endpoint keeps the shape the form gave it: " + src);
        Assert.assertTrue(src.contains("string token = check claimAgent.sendData(instanceId, \"chat\", payload);"),
                "the payload is sent on the channel to the instance the path names: " + src);
        Assert.assertTrue(src.contains("string result = check claimAgent.waitForDataResult(instanceId, token);")
                && src.contains("return result;"), "the channel's reply is awaited and returned: " + src);
        Assert.assertFalse(src.contains(".run("), "a data event never starts an instance: " + src);
        Assert.assertFalse(src.contains("string prompt"), "a data event carries the request, not a prompt: " + src);
    }

    @Test
    public void testEventTriggerOnAOneWayChannelOnlyAcknowledges() {
        String src = generateForEvent("shipping", null, eventEndpoint("[string instanceId]/shipping",
                List.of(param("PAYLOAD", "string", "payload")), "202", ""));

        Assert.assertTrue(src.contains("_ = check claimAgent.sendData(instanceId, \"shipping\", payload);"),
                "a one-way channel's correlation token is discarded, as the compiler plugin requires: " + src);
        Assert.assertTrue(src.contains("return http:ACCEPTED;"), "the send is acknowledged: " + src);
        Assert.assertFalse(src.contains("waitForDataResult"), "a one-way channel has no reply to await: " + src);
    }

    @Test
    public void testEventTriggerOnAOneWayChannelRepliesWithTheEndpointsStatus() {
        String src = generateForEvent("shipping", null, eventEndpoint("[string instanceId]/shipping",
                List.of(param("PAYLOAD", "string", "payload")), "201", ""));

        Assert.assertTrue(src.contains("http:Created {"), src);
        Assert.assertTrue(src.contains("return <http:Created>{};"), src);
    }

    @Test
    public void testEventTriggerFormCarriesTheChannelAndAsksForNoInstructions() {
        ServiceInitModel form = new AgentTriggerServiceBuilder().getServiceInitModel(eventContext("chat", "string"));

        Assert.assertEquals(form.getProperties().get("eventChannel").getValue(), "chat");
        Assert.assertEquals(form.getProperties().get("eventResponse").getValue(), "string");
        Assert.assertNull(form.getProperties().get("instructions"), "the request is sent as-is; nothing to instruct");
    }

    @Test
    public void testEventTriggerRefusesAnEndpointWithoutAnInstancePathParameter() {
        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> generateForEvent("chat", "string", eventEndpoint(".",
                        List.of(param("PAYLOAD", "string", "payload")), "201", "string")));

        Assert.assertTrue(thrown.getMessage().contains("path parameter"), thrown.getMessage());
    }

    private static final AgentRunShape FIXED_RECORD = new AgentRunShape(false, AgentRunShape.Answer.VALUE,
            "postsummarizer:PostSummary", true, Map.of("postsummarizer", "danniles/postsummarizer"));

    private static String voiceService(String agentVarName, String agentOrgName, AgentRunShape runShape) {
        ServiceInitModel form = new ServiceInitModel("ai-wso2-integration", "Voice Chat", "",
                "ballerinax", "ai.wso2.integration", "ai.wso2.integration", "1.1.0", "ai", "");
        AgentTriggerContext context = new AgentTriggerContext("integration", "voiceListener", agentVarName,
                agentOrgName, null, Map.of(), form, null, runShape);
        return normalized(new VoiceAgentChannel().serviceBlock(context));
    }

    @Test
    public void testAFixedTypedAnswerKeepsItsTypeAndBecomesTextInTheReply() {
        String src = voiceService("supportAgent", "ballerina", FIXED_RECORD);

        Assert.assertTrue(src.contains("postsummarizer:PostSummary response = check supportAgent.run(message.message, "
                        + "sessionId = message.sessionId);\n        return response.toString();"),
                "the call stays a plain agent call, and only the reply turns the answer into text: " + src);
    }

    @Test
    public void testATextOrBoundAnswerIsUsedAsIs() {
        for (AgentRunShape runShape : List.of(new AgentRunShape(false, AgentRunShape.Answer.TEXT, "string", true,
                Map.of()), AgentRunShape.UNKNOWN)) {
            String src = voiceService("supportAgent", "ballerina", runShape);
            Assert.assertTrue(src.contains("string response = check supportAgent.run(message.message, "
                    + "sessionId = message.sessionId);\n        return response;"), src);
        }
    }

    @Test
    public void testAMessagingReplyRendersAFixedTypedAnswer() {
        String src = generateForAgent("telegram", "postSummarizerAgent", null, Map.of(), FIXED_RECORD);

        Assert.assertTrue(src.contains("postsummarizer:PostSummary|error result = postSummarizerAgent.run(text"), src);
        Assert.assertTrue(src.contains("replyText = result.toString();"), src);
        Assert.assertTrue(src.contains("import danniles/postsummarizer;"),
                "the answer's type names its module, so the trigger's file has to import it: " + src);
    }

    @Test
    public void testAnEventSourceLeavesAFixedTypedAnswerToTheUser() {
        String src = generateForAgent(GITHUB, "postSummarizerAgent", null,
                Map.of("instructions", INSTRUCTIONS), FIXED_RECORD);

        Assert.assertTrue(src.contains("postsummarizer:PostSummary|error result = postSummarizerAgent.run("), src);
        Assert.assertFalse(src.contains(".toString()"), "an event source only logs the answer: " + src);
    }

    @Test
    public void testAFixedTypedAnswerFillsAJsonResponseDirectly() {
        String src = generateForHttpResponding(FIXED_RECORD, "POST", ".", List.of(), "200", "json");

        Assert.assertTrue(src.contains("postsummarizer:PostSummary result = check issueTriageAgent.run("), src);
        Assert.assertFalse(src.contains("// TODO:"), "a json-compatible answer fills a json response: " + src);
    }

    @Test
    public void testAFixedTypedAnswerFillsATextResponseAsText() {
        String src = generateForHttpResponding(FIXED_RECORD, "POST", ".", List.of(), "200", "string");

        Assert.assertTrue(src.contains("postsummarizer:PostSummary result = check issueTriageAgent.run(")
                && src.contains("result.toString()"), src);
    }

    @Test
    public void testAnotherDeclaredResponseTypeIsLeftForTheUserToMap() {
        String src = generateForHttpResponding(FIXED_RECORD, "POST", ".", List.of(), "200", "IssueSummary");

        Assert.assertTrue(src.contains("postsummarizer:PostSummary result = check issueTriageAgent.run("), src);
        Assert.assertTrue(src.contains("// TODO: map the agent's result to the declared response type"),
                "the agent's type is not the declared one, so the mapping is the user's: " + src);
    }

    @Test
    public void testTheRunMethodDecidesTheInvocationOperatorOverTheOrg() {
        Assert.assertTrue(voiceService("typedAgent", "ballerinax", FIXED_RECORD).contains("= check typedAgent.run("),
                "a typed agent's run is a plain method whatever its org");
        Assert.assertTrue(voiceService("clientAgent", "ballerina", new AgentRunShape(true, AgentRunShape.Answer.TEXT,
                "string", true, Map.of())).contains("clientAgent->run("));
    }

    private static GetServiceInitModelContext durableStartContext() {
        return new GetServiceInitModelContext("ballerina", "http", "http", "1.0.0", null, null, null, false,
                "claimAgent", null, "durable");
    }

    /** A durable start trigger's form, with the Instance ID and Respond With choices picked by index. */
    private ServiceInitModel durableStartForm(Function shaped, int instanceChoice, int respondChoice,
                                              Map<String, String> values) {
        ServiceInitModel form = new AgentTriggerServiceBuilder().getServiceInitModel(durableStartContext());
        form.getProperties().get("basePath").setValue("/claims");
        form.setResource(shaped);
        pick(form.getProperties().get("instanceId"), instanceChoice);
        pick(form.getProperties().get("respondWith"), respondChoice);
        values.forEach((key, value) -> findField(form.getProperties(), key).setValue(value));
        return form;
    }

    private static void pick(Value choiceField, int index) {
        for (int i = 0; i < choiceField.getChoices().size(); i++) {
            choiceField.getChoices().get(i).setEnabled(i == index);
        }
    }

    private static Value findField(Map<String, Value> properties, String key) {
        if (properties.containsKey(key)) {
            return properties.get(key);
        }
        return properties.values().stream()
                .filter(field -> field.getChoices() != null)
                .flatMap(field -> field.getChoices().stream())
                .filter(choice -> choice.getProperties() != null && choice.getProperties().containsKey(key))
                .map(choice -> choice.getProperties().get(key))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("No field " + key));
    }

    private String generateDurableStart(ServiceInitModel form, String existingSource) {
        return render(AgentTriggerServiceBuilder.buildEdits(form, null, channel("ballerina", "http"),
                rootOf(existingSource), "main.bal"));
    }

    private static Function startEndpoint(String path, List<Parameter> parameters) {
        return eventEndpoint(path, parameters, "202", "");
    }

    @Test
    public void testDurableStartFormAsksForTheInstanceIdAndResponse() {
        ServiceInitModel form = new AgentTriggerServiceBuilder().getServiceInitModel(durableStartContext());

        Assert.assertEquals(form.getProperties().get("instanceId").getChoices().size(), 2);
        Assert.assertEquals(form.getProperties().get("respondWith").getChoices().size(), 2);
        Assert.assertEquals(form.getProperties().get("addStatusEndpoint").getValue(), "true");
        Assert.assertEquals(form.getProperties().get("addCancelEndpoint").getValue(), "false");
        Assert.assertNotNull(form.getProperties().get("instructions"), "the run still takes the user's instructions");
    }

    @Test
    public void testDurableStartDefaultsAddStatusAndResultEndpoints() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 0, 0, Map.of()), "\n");

        Assert.assertTrue(src.contains("string result = check claimAgent.run(string `"), src);
        Assert.assertTrue(src.contains("returns http:Accepted|error {"), src);
        Assert.assertTrue(src.contains("return <http:Accepted>{body: {instanceId: result}};"), src);
        Assert.assertTrue(src.contains("resource function get [string instanceId]() returns json|http:NotFound|error"),
                "the status endpoint sits under the start path: " + src);
        Assert.assertTrue(src.contains("claimAgent.getStatus(instanceId)"), src);
        Assert.assertTrue(src.contains("resource function get [string instanceId]/result()"), src);
        Assert.assertTrue(src.contains("import ballerina/workflow;"), "the read endpoints name workflow types: " + src);
        Assert.assertFalse(src.contains("response mapping not implemented"), src);
        Assert.assertFalse(src.contains("cancelWorkflow"), "cancel is off by default: " + src);
    }

    @Test
    public void testDurableStartReadsTheInstanceIdFromAQueryParameter() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 1, 0,
                Map.of("addStatusEndpoint", "false", "addResultEndpoint", "false")), "\n");

        Assert.assertTrue(src.contains("resource function post .(@http:Payload string payload, string instanceId)"),
                "a missing query parameter is added to the signature: " + src);
        Assert.assertTrue(src.contains("string|error result = claimAgent.runWithId(instanceId, string `"), src);
        Assert.assertTrue(src.contains("if result is workflow:InstanceAlreadyExistsError {"), src);
        Assert.assertTrue(src.contains("returns http:Accepted|http:Conflict|error"), src);
        Assert.assertTrue(src.contains("return <http:Accepted>{body: {instanceId: check result}};"), src);
    }

    @Test
    public void testDurableStartJoinsARunningInstanceWhenAsked() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 1, 0,
                Map.of("ifRunning", "Use the Running Instance", "addStatusEndpoint", "false",
                        "addResultEndpoint", "false")), "\n");

        Assert.assertTrue(src.contains(", ifRunning = workflow:USE_EXISTING);"), src);
        Assert.assertFalse(src.contains("http:Conflict"), "joining never conflicts: " + src);
    }

    @Test
    public void testDurableStartReadsTheInstanceIdFromAHeader() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 1, 0,
                Map.of("instanceIdSource", "Header", "instanceIdName", "x-claim-id",
                        "addStatusEndpoint", "false", "addResultEndpoint", "false")), "\n");

        Assert.assertTrue(src.contains("@http:Header {name: \"x-claim-id\"} string xClaimId"), src);
        Assert.assertTrue(src.contains("claimAgent.runWithId(xClaimId, "), src);
    }

    @Test
    public void testDurableStartReadsTheInstanceIdFromAPayloadField() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "ExpenseClaim", "claim"))), 1, 0,
                Map.of("instanceIdSource", "Payload Field", "instanceIdName", "claimId",
                        "addStatusEndpoint", "false", "addResultEndpoint", "false")), CLAIM_RECORD);

        Assert.assertTrue(src.contains("claimAgent.runWithId(claim.claimId, "), src);
    }

    @Test
    public void testDurableStartRefusesAPayloadFieldOfAScalarPayload() {
        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> generateDurableStart(durableStartForm(startEndpoint(".",
                        List.of(param("PAYLOAD", "string", "payload"))), 1, 0,
                        Map.of("instanceIdSource", "Payload Field", "instanceIdName", "claimId")), "\n"));

        Assert.assertTrue(thrown.getMessage().contains("record payload type"), thrown.getMessage());
    }

    @Test
    public void testDurableStartWithTheIdInThePathServesStatusOnThatPath() {
        String src = generateDurableStart(durableStartForm(startEndpoint("[string claimId]",
                List.of(param("PAYLOAD", "string", "payload"))), 1, 0,
                Map.of("instanceIdSource", "Path Parameter", "instanceIdName", "claimId",
                        "addCancelEndpoint", "true")), "\n");

        Assert.assertTrue(src.contains("resource function post [string claimId](@http:Payload string payload)"), src);
        Assert.assertTrue(src.contains("resource function get [string claimId]() returns"), src);
        Assert.assertTrue(src.contains("resource function get [string claimId]/result() returns"), src);
        Assert.assertTrue(src.contains("resource function delete [string claimId]() returns "
                + "http:Accepted|http:NotFound|error"), src);
        Assert.assertTrue(src.contains("check management:cancelWorkflow(claimId, \"\");"), src);
        Assert.assertTrue(src.contains("import ballerina/workflow.management;"), src);
    }

    @Test
    public void testDurableStartCancelsOnlyTheAgentsOwnRuns() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 0, 0, Map.of("addStatusEndpoint", "false",
                "addResultEndpoint", "false", "addCancelEndpoint", "true")), "\n");

        String cancel = src.substring(src.indexOf("resource function delete"));
        Assert.assertTrue(cancel.contains("workflow:InstanceStatus|error status = claimAgent.getStatus(instanceId);"
                + "\n        if status is workflow:InstanceNotFoundError {\n            return http:NOT_FOUND;"), src);
        Assert.assertTrue(cancel.indexOf("_ = check status;") < cancel.indexOf("management:cancelWorkflow"), src);
        Assert.assertTrue(src.contains("import ballerina/workflow;"), "the guard needs the workflow module: " + src);
    }

    @Test
    public void testDurableStartRefusesAMissingPathParameter() {
        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> generateDurableStart(durableStartForm(startEndpoint(".",
                        List.of(param("PAYLOAD", "string", "payload"))), 1, 0,
                        Map.of("instanceIdSource", "Path Parameter", "instanceIdName", "claimId")), "\n"));

        Assert.assertTrue(thrown.getMessage().contains("[string claimId]"), thrown.getMessage());
    }

    @Test
    public void testDurableStartCanWaitForTheResult() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 0, 1,
                Map.of("resultTimeout", "45", "addStatusEndpoint", "false", "addResultEndpoint", "false")), "\n");

        Assert.assertTrue(src.contains("returns json|http:Accepted|error {"), src);
        Assert.assertTrue(src.contains("string started = check claimAgent.run("), src);
        Assert.assertTrue(src.contains("claimAgent.waitForResult(started, timeout = {seconds: 45});"), src);
        Assert.assertTrue(src.contains("if answer is workflow:WorkflowInProgressError {"), src);
    }

    @Test
    public void testDurableStartPassesThePayloadAsTheDeclaredInput() {
        String agent = """
                import ballerina/workflow;

                final workflow:DurableAgent claimAgent = check new ({
                    systemPrompt: {role: string `Claims`, instructions: string `File claims.`},
                    model: provider,
                    inputType: ExpenseClaim
                });
                """;
        ServiceInitModel form = durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "ExpenseClaim", "claim"))), 0, 0,
                Map.of("instructions", "Review the claim.", "addStatusEndpoint", "false",
                        "addResultEndpoint", "false"));
        String src = generateDurableStart(form, agent);

        Assert.assertTrue(src.contains("claimAgent.run(string `Review the claim.`, claim)"),
                "the payload goes as the typed input, not into the prompt: " + src);
    }

    @Test
    public void testDurableStartRefusesAStatusEndpointTheServiceAlreadyHas() {
        String existing = """
                listener http:Listener httpListener = new (9090);

                service /claims on httpListener {

                    resource function get [string instanceId]() returns string {
                        return "x";
                    }
                }
                """;
        ServiceInitModel form = durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 0, 0, Map.of());
        form.addProperty(ServiceInitModel.KEY_EXISTING_SERVICE,
                new Value.ValueBuilder().enabled(true).value("/claims").build());

        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> generateDurableStart(form, existing));
        Assert.assertTrue(thrown.getMessage().contains("get [string instanceId]"), thrown.getMessage());
    }

    @Test
    public void testDurableStartRefusesAStatusEndpointThatOnlyRenamesTheParameter() {
        String existing = """
                listener http:Listener httpListener = new (9090);

                service /claims on httpListener {

                    resource function get [string claimId]() returns string {
                        return "x";
                    }
                }
                """;
        ServiceInitModel form = durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 0, 0, Map.of());
        form.addProperty(ServiceInitModel.KEY_EXISTING_SERVICE,
                new Value.ValueBuilder().enabled(true).value("/claims").build());

        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> generateDurableStart(form, existing));
        Assert.assertTrue(thrown.getMessage().contains("get [string instanceId]"), thrown.getMessage());
    }

    @Test
    public void testEventTriggerReadsTheInstanceIdFromAHeader() {
        ServiceInitModel form = eventForm("bill", null, eventEndpoint("bill",
                List.of(param("PAYLOAD", "string", "payload")), "202", ""));
        form.getProperties().get("instanceIdSource").setValue("Header");
        form.getProperties().get("instanceIdName").setValue("x-claim-id");
        String src = render(AgentTriggerServiceBuilder.buildEdits(form, null, channel("ballerina", "http"),
                rootOf("\n"), "main.bal"));

        Assert.assertTrue(src.contains("@http:Header {name: \"x-claim-id\"} string xClaimId"), src);
        Assert.assertTrue(src.contains("claimAgent.sendData(xClaimId, \"bill\", payload);"), src);
    }

    @Test
    public void testEventTriggerDropsThePathParameterAQueryIdReplaces() {
        String src = generateEventWithSource("[string instanceId]/bill", "Query Parameter", "instanceId");
        String other = generateEventWithSource("[string orderId]/bill", "Query Parameter", "instanceId");

        Assert.assertTrue(src.contains("resource function post bill(@http:Payload string payload, string instanceId)"),
                src);
        Assert.assertTrue(src.contains("claimAgent.sendData(instanceId, \"bill\", payload);"), src);
        Assert.assertTrue(other.contains("post [string orderId]/bill(@http:Payload string payload, "
                + "string instanceId)"), other);
    }

    @Test
    public void testEventTriggerDropsThePathParameterAHeaderIdReplaces() {
        String src = generateEventWithSource("[string instanceId]/bill", "Header", "instanceId");

        Assert.assertTrue(src.contains("resource function post bill(@http:Payload string payload, "
                + "@http:Header {name: \"instanceId\"} string instanceId)"), src);
    }

    @Test
    public void testDurableStartDropsThePathParameterAQueryIdReplaces() {
        String src = generateFromRequest("[string instanceId]", List.of(param("PAYLOAD", "string", "payload")),
                "Query Parameter", "instanceId", "\n");

        Assert.assertTrue(src.contains("resource function post .(@http:Payload string payload, string instanceId)"),
                src);
        Assert.assertTrue(src.contains("resource function get [string instanceId]()"), src);
        Assert.assertTrue(src.contains("resource function delete [string instanceId]()"), src);
    }

    @Test
    public void testDurableStartImportsWorkflowWhenItReusesARunningInstance() {
        String src = generateFromRequestWith(".", Map.of("instanceIdSource", "Query Parameter",
                "ifRunning", "Use the Running Instance", "addStatusEndpoint", "false", "addResultEndpoint", "false"));

        Assert.assertTrue(src.contains("ifRunning = workflow:USE_EXISTING"), src);
        Assert.assertTrue(src.contains("import ballerina/workflow;"), src);
    }

    @Test
    public void testDurableStartRefusesAStatusEndpointOnTheStartRoute() {
        Function getStart = startEndpoint("[string claimId]", List.of(param("PAYLOAD", "string", "payload")));
        getStart.getAccessor().setValue("GET");
        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> generateDurableStart(durableStartForm(getStart, 1, 0,
                        Map.of("instanceIdSource", "Path Parameter", "instanceIdName", "claimId")), "\n"));

        Assert.assertEquals(thrown.toValidationResult().propertyPath(), "addStatusEndpoint");
        Assert.assertTrue(thrown.getMessage().contains("get [string claimId]"), thrown.getMessage());
    }

    @Test
    public void testDurableStartGivesTheReadEndpointsAnIdThePathDoesNotUse() {
        String src = generateDurableStart(durableStartForm(startEndpoint("[string instanceId]",
                List.of(param("PAYLOAD", "string", "payload"))), 0, 0, Map.of()), "\n");

        Assert.assertTrue(src.contains("resource function get [string instanceId]/[string instanceId2]()"), src);
        Assert.assertTrue(src.contains("claimAgent.getStatus(instanceId2)"), src);
    }

    @Test
    public void testDurableStartKeepsItsLocalsApartFromTheRequestParameters() {
        String query = generateFromRequestWith(".", Map.of("instanceIdSource", "Query Parameter",
                "instanceIdName", "result", "resultTimeout", "30"));
        String path = generateDurableStart(durableStartForm(startEndpoint("[string status]",
                List.of(param("PAYLOAD", "string", "payload"))), 1, 0,
                Map.of("instanceIdSource", "Path Parameter", "instanceIdName", "status")), "\n");

        Assert.assertTrue(query.contains("string|error result2 = claimAgent.runWithId(result, "), query);
        Assert.assertTrue(query.contains("string started = check result2;"), query);
        Assert.assertTrue(path.contains("workflow:InstanceStatus|error status2 = claimAgent.getStatus(status);"),
                path);
    }

    @Test
    public void testDurableStartMatchesAHeaderByItsWireName() {
        Parameter other = param("HEADER", "string", "xClaimId");
        other.setHeaderName(new Value.ValueBuilder().enabled(true).value("x-other-id").build());
        Parameter same = param("HEADER", "string", "claim");
        same.setHeaderName(new Value.ValueBuilder().enabled(true).value("X-Claim-Id").build());

        String clash = generateFromRequest(".", List.of(param("PAYLOAD", "string", "payload"), other), "Header",
                "x-claim-id", "\n");
        String reuse = generateFromRequest(".", List.of(param("PAYLOAD", "string", "payload"), same), "Header",
                "x-claim-id", "\n");

        Assert.assertTrue(clash.contains("@http:Header {name: \"x-claim-id\"} string xClaimId2"), clash);
        Assert.assertTrue(clash.contains("claimAgent.runWithId(xClaimId2, "), clash);
        Assert.assertTrue(reuse.contains("claimAgent.runWithId(claim, "), reuse);
        Assert.assertFalse(reuse.contains("{name: \"x-claim-id\"}"), reuse);
    }

    @Test
    public void testDurableStartResolvesAPayloadFieldThroughIncludedRecords() {
        String records = "type Ids record {\n    string claimId;\n};\n\ntype Claim record {\n    *Ids;\n};\n";
        String included = generateFromRequest(".", List.of(param("PAYLOAD", "Claim", "claim")), "Payload Field",
                "claimId", records);
        GenerationRefusedException array = refusedFromRequest(".",
                List.of(param("PAYLOAD", "string[]", "claims")), "Payload Field", "claimId");

        Assert.assertTrue(included.contains("claimAgent.runWithId(claim.claimId, "), included);
        Assert.assertEquals(array.toValidationResult().propertyPath(), "instanceId.choices.1.instanceIdSource");
    }

    @Test
    public void testDurableStartRefusesAPayloadThatIsNotTheDeclaredInput() {
        String agent = "import ballerina/workflow;\n\nfinal workflow:DurableAgent claimAgent = check new ({\n"
                + "    systemPrompt: {role: string `C`, instructions: string `C`},\n    model: provider,\n"
                + "    inputType: ExpenseClaim\n});\n";
        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> generateDurableStart(durableStartForm(startEndpoint(".",
                        List.of(param("PAYLOAD", "string", "payload"))), 0, 0, Map.of()), agent));

        Assert.assertTrue(thrown.getMessage().contains("Set the payload type to ExpenseClaim."), thrown.getMessage());
    }

    @Test
    public void testEventTriggerOnAOneWayChannelRefusesAResponseBody() {
        GenerationRefusedException thrown = Assert.expectThrows(GenerationRefusedException.class,
                () -> generateForEvent("shipping", null, eventEndpoint("[string instanceId]/shipping",
                        List.of(param("PAYLOAD", "string", "payload")), "201", "string")));

        Assert.assertTrue(thrown.getMessage().contains("Remove the body type"), thrown.getMessage());
    }

    @Test
    public void testDurableStartUsesTheWorkflowPrefixTheFileImports() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 0, 0, Map.of("addCancelEndpoint", "true")),
                "import ballerina/workflow as wf;\nimport ballerina/workflow.management as mgmt;\n");

        Assert.assertTrue(src.contains("wf:InstanceStatus|error status"), src);
        Assert.assertTrue(src.contains("check mgmt:cancelWorkflow(instanceId, \"\");"), src);
        Assert.assertFalse(src.contains("workflow:"), src);
    }

    @Test
    public void testDurableStartSwapsPrefixesThatNameEachOther() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 0, 0, Map.of("addCancelEndpoint", "true")),
                "import ballerina/workflow as management;\nimport ballerina/workflow.management as workflow;\n");

        Assert.assertTrue(src.contains("management:InstanceStatus|error status"), src);
        Assert.assertTrue(src.contains("check workflow:cancelWorkflow(instanceId, \"\");"), src);
    }

    private String generateFromRequestWith(String path, Map<String, String> values) {
        return generateDurableStart(durableStartForm(startEndpoint(path,
                List.of(param("PAYLOAD", "string", "payload"))), 1, values.containsKey("resultTimeout") ? 1 : 0,
                values), "\n");
    }

    private String generateEventWithSource(String path, String source, String name) {
        ServiceInitModel form = eventForm("bill", null, eventEndpoint(path,
                List.of(param("PAYLOAD", "string", "payload")), "202", ""));
        form.getProperties().get("instanceIdSource").setValue(source);
        form.getProperties().get("instanceIdName").setValue(name);
        return render(AgentTriggerServiceBuilder.buildEdits(form, null, channel("ballerina", "http"),
                rootOf("\n"), "main.bal"));
    }

    @Test
    public void testDurableStartTakesTheIdNameAsTheFormQuotesIt() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 1, 0,
                Map.of("instanceIdName", "\"claimId\"", "addStatusEndpoint", "false", "addResultEndpoint", "false")),
                "\n");

        Assert.assertTrue(src.contains("(@http:Payload string payload, string claimId)"), src);
        Assert.assertTrue(src.contains("claimAgent.runWithId(claimId, "), src);
    }

    @Test
    public void testDurableStartKeepsTheMultiLinePromptUnindented() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 0, 0,
                Map.of("addStatusEndpoint", "false", "addResultEndpoint", "false")), "\n");

        Assert.assertTrue(src.contains("Answer the request.\n\nRequest payload:\n${payload}`"),
                "the prompt's lines are text, not code, so indenting the resource must not change them: " + src);
    }

    @Test
    public void testDurableStartWaitsWithAnIdParameterNamedInstanceId() {
        String src = generateDurableStart(durableStartForm(startEndpoint(".",
                List.of(param("PAYLOAD", "string", "payload"))), 1, 1,
                Map.of("addStatusEndpoint", "false", "addResultEndpoint", "false")), "\n");

        Assert.assertFalse(src.contains("string instanceId ="), "the ID parameter must not be redeclared: " + src);
        Assert.assertTrue(src.contains("string started = check result;"), src);
    }

    private static final String CLAIM_RECORD = "type ExpenseClaim record {\n    string claimId;\n    string? ref;\n"
            + "    string note?;\n};\n";

    private String generateFromRequest(String path, List<Parameter> parameters, String source, String name,
                                       String existingSource) {
        return generateDurableStart(durableStartForm(startEndpoint(path, parameters), 1, 0,
                Map.of("instanceIdSource", source, "instanceIdName", name, "addCancelEndpoint", "true")),
                existingSource);
    }

    private GenerationRefusedException refusedFromRequest(String path, List<Parameter> parameters, String source,
                                                          String name) {
        return Assert.expectThrows(GenerationRefusedException.class,
                () -> generateFromRequest(path, parameters, source, name, CLAIM_RECORD));
    }

    @Test
    public void testDurableStartConvertsANonStringIdToAString() {
        String path = generateFromRequest("[int claimId]", List.of(param("PAYLOAD", "string", "payload")),
                "Path Parameter", "claimId", "\n");
        Parameter claimHeader = param("HEADER", "int", "xClaimId");
        claimHeader.setHeaderName(new Value.ValueBuilder().enabled(true).value("x-claim-id").build());
        String header = generateFromRequest(".", List.of(param("PAYLOAD", "string", "payload"), claimHeader),
                "Header", "x-claim-id", "\n");

        Assert.assertTrue(path.contains("claimAgent.runWithId(claimId.toString(), "), path);
        Assert.assertTrue(path.contains("claimAgent.getStatus(claimId.toString())"), path);
        Assert.assertTrue(path.contains("management:cancelWorkflow(claimId.toString(), \"\")"), path);
        Assert.assertTrue(header.contains("claimAgent.runWithId(xClaimId.toString(), "), header);
    }

    @Test
    public void testDurableStartEscapesAQueryNameThatIsNotAnIdentifier() {
        String hyphen = generateFromRequest(".", List.of(param("PAYLOAD", "string", "payload")),
                "Query Parameter", "claim-id", "\n");
        String keyword = generateFromRequest(".", List.of(param("PAYLOAD", "string", "payload")),
                "Query Parameter", "type", "\n");

        Assert.assertTrue(hyphen.contains("string claim\\-id)"), hyphen);
        Assert.assertTrue(hyphen.contains("claimAgent.runWithId(claim\\-id, "), hyphen);
        Assert.assertTrue(keyword.contains("string 'type)"), keyword);
    }

    @Test
    public void testDurableStartRefusesAnOptionalId() {
        GenerationRefusedException query = refusedFromRequest(".", List.of(param("PAYLOAD", "string", "payload"),
                param("QUERY", "string?", "claimId")), "Query Parameter", "claimId");
        GenerationRefusedException optional = refusedFromRequest(".",
                List.of(param("PAYLOAD", "ExpenseClaim", "claim")), "Payload Field", "ref");
        GenerationRefusedException absent = refusedFromRequest(".",
                List.of(param("PAYLOAD", "ExpenseClaim", "claim")), "Payload Field", "note");

        Assert.assertEquals(query.toValidationResult().propertyPath(), "instanceId.choices.1.instanceIdName");
        Assert.assertTrue(query.getMessage().contains("must always be present"), query.getMessage());
        Assert.assertTrue(optional.getMessage().contains("claim.ref"), optional.getMessage());
        Assert.assertTrue(absent.getMessage().contains("claim.note"), absent.getMessage());
    }

    @Test
    public void testDurableStartRefusesAFieldThePayloadRecordLacks() {
        GenerationRefusedException refused = refusedFromRequest(".",
                List.of(param("PAYLOAD", "ExpenseClaim", "claim")), "Payload Field", "nope");

        Assert.assertEquals(refused.toValidationResult().propertyPath(), "instanceId.choices.1.instanceIdName");
        Assert.assertEquals(refused.getMessage(), "ExpenseClaim has no field named nope.");
    }

    @Test
    public void testDurableStartReadsAStringFieldOfAModuleRecordAsIs() {
        String src = generateFromRequest(".", List.of(param("PAYLOAD", "ExpenseClaim", "claim")), "Payload Field",
                "claimId", CLAIM_RECORD);

        Assert.assertTrue(src.contains("claimAgent.runWithId(claim.claimId, "), src);
    }
}
