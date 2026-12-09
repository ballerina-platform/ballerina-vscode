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
import io.ballerina.projects.directory.BuildProject;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.servicemodelgenerator.extension.builder.service.AgentTriggerServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.connector.TriggerPropertiesRegistry;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.TriggerProperty;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.validation.GenerationRefusedException;
import io.ballerina.tools.text.TextDocuments;
import org.eclipse.lsp4j.TextEdit;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Covers {@link A2aChannel} and {@link A2aAgentCard}.
 *
 * @since 1.9.0
 */
public class A2aChannelTest {

    private static final String AGENTS = """
            import ballerina/ai;

            final ai:Agent tripPlanner = check new (
                systemPrompt = {role: "Trip Planner",
                    instructions: string `Plan a short, one-day itinerary for the city the user names. Be brief.`},
                model = check ai:getDefaultModelProvider(),
                tools = [weatherAgentTool]
            );

            # Delegates a query to weatherAgent.
            # + query - The request to send.
            @ai:AgentTool
            isolated function weatherAgentTool(string query) returns string|error {
                return "ok";
            }
            """;

    private final A2aChannel channel = new A2aChannel();

    private GetServiceInitModelContext context(String agent, String agentOrg, String agentKind) {
        return new GetServiceInitModelContext("ballerina", "a2a", "a2a", "0.1.0", null, null, null, false,
                agent, agentOrg, agentKind);
    }

    private ServiceInitModel form(String agent, List<String> sources) {
        ServiceInitModel model = channel.buildInitModel(context(agent, "ballerina", null), sources);
        model.addProperty("agentName", new Value.ValueBuilder().enabled(true).editable(false).setHidden(true)
                .value(agent).build());
        return model;
    }

    private static void set(ServiceInitModel model, String key, String value) {
        model.getProperties().get(key).setValue(value);
    }

    private static String render(Map<String, List<TextEdit>> edits) {
        StringBuilder source = new StringBuilder();
        edits.values().forEach(fileEdits -> fileEdits.forEach(edit -> source.append(edit.getNewText())));
        return source.toString().replace("\r\n", "\n");
    }

    private String generate(ServiceInitModel model, String existing) {
        ModulePartNode root = (ModulePartNode) SyntaxTree.from(TextDocuments.from(existing)).rootNode();
        return render(AgentTriggerServiceBuilder.buildEdits(model, null, channel, root, "main.bal"));
    }

    @Test
    public void testTheFormIsMadeOfTheFieldsOtherTriggersUse() {
        Map<String, Value> properties = form("tripPlanner", List.of(AGENTS)).getProperties();
        Assert.assertEquals(properties.get(A2aChannel.STREAMING).getTypes().getFirst().fieldType(),
                Value.FieldType.FLAG);
        Assert.assertEquals(properties.get(A2aChannel.PUSH_NOTIFICATIONS).getTypes().getFirst().fieldType(),
                Value.FieldType.FLAG);
        Assert.assertEquals(properties.get(A2aChannel.PORT).getTypes().getFirst().fieldType(),
                Value.FieldType.NUMBER);
        Value skills = properties.get(A2aChannel.SKILLS);
        Assert.assertEquals(skills.getTypes().getFirst().fieldType(), Value.FieldType.TEXT_SET);
        Assert.assertTrue(skills.isEditable());
        Assert.assertFalse(skills.isHidden());
        for (String key : List.of(A2aChannel.PROVIDER, A2aChannel.PROVIDER_URL, A2aChannel.PROVIDER_EMAIL,
                A2aChannel.DOCUMENTATION_URL, A2aChannel.ICON_URL, A2aChannel.PUBLIC_URL)) {
            Assert.assertTrue(properties.get(key).isAdvanced(), key + " is an advanced option");
        }
        Assert.assertFalse(properties.get(A2aChannel.CARD_NAME).isAdvanced());
        Assert.assertFalse(properties.get(A2aChannel.PORT).isAdvanced());
    }

    @Test
    public void testTheTriggerHasNoMinimumVersionSoTheConnectorUpgradeAdvisorLeavesItAlone() {
        // The advisor treats an entry with a minimum version as a schema-driven connector, which needs trigger
        // metadata the library does not publish, and then asks for an upgrade on every A2A service page.
        Optional<TriggerProperty> entry = TriggerPropertiesRegistry.getInstance().forModule("ballerina", "a2a");
        Assert.assertTrue(entry.isPresent());
        Assert.assertNull(entry.get().minSupportedVersion());
    }

    @Test
    public void testTheSkillsStartEmpty() {
        Value skills = form("tripPlanner", List.of(AGENTS)).getProperties().get(A2aChannel.SKILLS);
        Assert.assertTrue(skills.getValuesAsObjects().isEmpty());
        String code = generate(form("tripPlanner", List.of(AGENTS)), "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("skills: []"), code);
    }

    @Test
    public void testTheSkillsTheUserWroteGoOnTheCard() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        model.getProperties().get(A2aChannel.SKILLS).setValues(List.of(
                "Trip planning: Plans a one-day itinerary, with meals, for a city you name",
                "  ",
                "Weather check"));
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("id: \"trip-planning\""), code);
        Assert.assertTrue(code.contains("name: \"Trip planning\""), code);
        Assert.assertTrue(code.contains(
                "description: \"Plans a one-day itinerary, with meals, for a city you name\""), code);
        Assert.assertTrue(code.contains("id: \"weather-check\""), code);
        Assert.assertEquals(code.split("id: \"").length - 1, 2, "the blank entry is skipped: " + code);
    }

    @Test
    public void testTheSkillsAreReadFromTheExpressionsTheFormKeeps() {
        List<A2aAgentCard.Skill> skills = A2aAgentCard.skillsFromLines(List.of(
                "string `Weekend planning: Plans a weekend`",
                "`Weather: Forecasts for a city`",
                "\"Greeting: Says \\\"hi\\\"\"",
                "string `Quotes: Handles ${\"`\"}ticks${\"`\"}`"));
        Assert.assertEquals(skills.size(), 4);
        Assert.assertEquals(skills.get(0).name(), "Weekend planning");
        Assert.assertEquals(skills.get(0).description(), "Plans a weekend");
        Assert.assertEquals(skills.get(1).name(), "Weather");
        Assert.assertEquals(skills.get(2).description(), "Says \"hi\"");
        Assert.assertEquals(skills.get(3).description(), "Handles `ticks`");
    }

    @Test
    public void testASkillLineIsNameThenDescriptionAtTheFirstColon() {
        List<A2aAgentCard.Skill> skills = A2aAgentCard.skillsFromLines(List.of(
                "Currency: converts: USD to EUR, at today's rate", "Greeting", ": no name", ""));
        Assert.assertEquals(skills.size(), 2);
        Assert.assertEquals(skills.get(0).name(), "Currency");
        Assert.assertEquals(skills.get(0).description(), "converts: USD to EUR, at today's rate");
        Assert.assertEquals(skills.get(1).name(), "Greeting");
        Assert.assertEquals(skills.get(1).description(), "Greeting");
    }

    @Test
    public void testInputAndOutputModesAreDropdownsOfWhatTheAgentSupports() {
        Map<String, Value> properties = form("tripPlanner", List.of(AGENTS)).getProperties();
        for (String key : List.of(A2aChannel.INPUT_MODES, A2aChannel.OUTPUT_MODES)) {
            Value modes = properties.get(key);
            Assert.assertTrue(modes.isEditable(), key);
            Assert.assertFalse(modes.isHidden(), key);
            Assert.assertEquals(modes.getTypes().getFirst().fieldType(), Value.FieldType.SINGLE_SELECT);
            Assert.assertEquals(modes.getItems(), List.of("text"));
            Assert.assertEquals(modes.getValue(), "text");
        }
        String code = generate(form("tripPlanner", List.of(AGENTS)), "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("defaultInputModes: [\"text\"]"), code);
        Assert.assertTrue(code.contains("defaultOutputModes: [\"text\"]"), code);
    }

    @Test
    public void testTheContactEmailGoesWithTheProviderOnTheCard() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        set(model, A2aChannel.PROVIDER, "Example Co");
        set(model, A2aChannel.PROVIDER_URL, "https://example.com");
        set(model, A2aChannel.PROVIDER_EMAIL, "agents@example.com");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(code.contains(
                "provider: {organization: \"Example Co\", url: \"https://example.com\", "
                        + "contactEmail: \"agents@example.com\"},"), code);
    }

    @Test
    public void testTheCardIsDerivedFromTheAgentsRoleNotItsInstructions() {
        A2aAgentCard.Defaults defaults = A2aAgentCard.derive("tripPlanner", List.of(AGENTS));
        Assert.assertEquals(defaults.name(), "Trip Planner Agent");
        Assert.assertEquals(defaults.description(), "An agent that works as Trip Planner.");
        Assert.assertFalse(defaults.description().contains("itinerary"),
                "the card is public: " + defaults.description());
    }

    @Test
    public void testAgentsThatDifferOnlyInCaseOrUnderscoresGetTheirOwnExecutor() {
        Assert.assertEquals(A2aAgentCard.classBase("tripPlanner"), "TripPlanner");
        Assert.assertEquals(A2aAgentCard.classBase("trip_planner"), "Trip_planner");
        Assert.assertNotEquals(A2aAgentCard.classBase("trip_planner"), A2aAgentCard.classBase("tripPlanner"));
    }

    @Test
    public void testPlaceholdersInTheUsersCardTextAreKept() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        set(model, A2aChannel.CARD_DESCRIPTION, "Plans trips; {{alias}} and {{agent}} stay as typed");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("Plans trips; {{alias}} and {{agent}} stay as typed"), code);
    }

    @Test
    public void testAnAgentWeCannotReadStillGetsACard() {
        A2aAgentCard.Defaults defaults = A2aAgentCard.derive("assistantAgent", List.of());
        Assert.assertEquals(defaults.name(), "Assistant Agent");
    }

    @Test
    public void testThePortSkipsPortsTheProjectUses() {
        Assert.assertEquals(A2aAgentCard.freePort(List.of()), 9096);
        Assert.assertEquals(A2aAgentCard.freePort(
                List.of("listener http:Listener l = new (9096);", "configurable int p = 9097;")), 9098);
    }

    @Test
    public void testTheGeneratedServerShape() {
        String code = generate(form("tripPlanner", List.of(AGENTS)), "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("import ballerina/a2a;"), code);
        Assert.assertTrue(code.contains("configurable int tripPlannerA2aPort = 9096;"), code);
        Assert.assertTrue(code.contains(
                "listener a2a:RestListener tripPlannerA2aListener = new (tripPlannerA2aPort);"), code);
        Assert.assertTrue(code.contains("isolated class TripPlannerA2aExecutor {"), code);
        Assert.assertFalse(code.contains("A2aRun"), "the executor runs the agent itself: " + code);
        Assert.assertTrue(code.contains("check updater.working();"), code);
        Assert.assertTrue(code.contains("tripPlanner.run(query, sessionId = updater.getContextId())"), code);
        Assert.assertTrue(code.contains("check updater.addArtifact([{text: reply}]);"), code);
        Assert.assertTrue(code.contains("check updater.complete();"), code);
        Assert.assertTrue(code.contains("final a2a:InMemoryTaskStore tripPlannerA2aTaskStore = new;"), code);
        Assert.assertTrue(code.contains(
                "new (new TripPlannerA2aExecutor(), taskStore = tripPlannerA2aTaskStore);"), code);
        Assert.assertTrue(code.contains("@a2a:ServiceConfig {"), code);
        Assert.assertTrue(code.contains("name: \"Trip Planner Agent\""), code);
        Assert.assertTrue(code.contains("isolated service on tripPlannerA2aListener {"), code);
        Assert.assertTrue(code.contains("post message\\:send("), code);
        Assert.assertTrue(code.contains("post message\\:stream("), code);
        Assert.assertTrue(code.contains("get tasks/[string id]/subscribe("), code);
        Assert.assertTrue(code.contains("handleCancelTask"), code);
    }

    @Test
    public void testEachResourceCallsTheHandlerThenReturnsItsResult() {
        String code = generate(form("tripPlanner", List.of(AGENTS)), "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("var response = self.handler.handleSendMessage(context, request);\n"
                + "        return response;"), code);
        Assert.assertEquals(code.split("var response = self\\.handler\\.handle").length - 1,
                code.split("return response;").length - 1, code);
        Assert.assertFalse(code.contains("return self.handler."), code);
    }

    @Test
    public void testTheGeneratedCodeParsesCleanly() {
        String code = generate(form("tripPlanner", List.of(AGENTS)), "import ballerina/ai;\n");
        SyntaxTree tree = SyntaxTree.from(TextDocuments.from("import ballerina/ai;\n" + code));
        Assert.assertFalse(tree.hasDiagnostics(), code);
    }

    @Test
    public void testStreamingOffLeavesOutTheStreamingResources() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        set(model, A2aChannel.STREAMING, "false");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("post message\\:send("), code);
        Assert.assertFalse(code.contains("message\\:stream"), code);
        Assert.assertFalse(code.contains("/subscribe"), code);
    }

    @Test
    public void testPushNotificationsAddTheWholeGroupOfFourResources() {
        String code = generate(form("tripPlanner", List.of(AGENTS)), "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("post tasks/[string id]/pushNotificationConfigs("), code);
        Assert.assertTrue(code.contains("get tasks/[string id]/pushNotificationConfigs/[string configId]("), code);
        Assert.assertTrue(code.contains("get tasks/[string id]/pushNotificationConfigs("), code);
        Assert.assertTrue(code.contains("delete tasks/[string id]/pushNotificationConfigs/[string configId]("), code);
        Assert.assertEquals(code.split("pushNotificationConfigs", -1).length - 1, 4, code);
    }

    @Test
    public void testPushNotificationsOffLeavesOutAllFour() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        set(model, A2aChannel.PUSH_NOTIFICATIONS, "false");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertFalse(code.contains("pushNotificationConfigs"), code);
        Assert.assertTrue(code.contains("get tasks/[string id]("), code);
    }

    @Test
    public void testTheGeneratedCodeWithPushStillParsesCleanly() {
        String code = generate(form("tripPlanner", List.of(AGENTS)), "import ballerina/ai;\n");
        SyntaxTree tree = SyntaxTree.from(TextDocuments.from("import ballerina/ai;\n" + code));
        Assert.assertFalse(tree.hasDiagnostics(), code);
    }

    @Test
    public void testInputModesDefaultToTextAndFollowTheForm() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        String plain = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(plain.contains("defaultInputModes: [\"text\"]"), plain);
        set(model, A2aChannel.INPUT_MODES, "text, application/json");
        String both = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(both.contains("defaultInputModes: [\"text\", \"application/json\"]"), both);
    }

    @Test
    public void testProviderAndLinksAppearOnTheCardOnlyWhenGiven() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        String plain = generate(model, "import ballerina/ai;\n");
        Assert.assertFalse(plain.contains("provider:"), plain);
        Assert.assertFalse(plain.contains("documentationUrl"), plain);
        set(model, A2aChannel.PROVIDER, "Example Co");
        set(model, A2aChannel.PROVIDER_URL, "https://example.com");
        set(model, A2aChannel.DOCUMENTATION_URL, "https://example.com/docs");
        set(model, A2aChannel.ICON_URL, "https://example.com/icon.png");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(code.contains(
                "provider: {organization: \"Example Co\", url: \"https://example.com\"}"), code);
        Assert.assertTrue(code.contains("documentationUrl: \"https://example.com/docs\""), code);
        Assert.assertTrue(code.contains("iconUrl: \"https://example.com/icon.png\""), code);
    }

    @Test
    public void testThePublicUrlGoesOnTheListener() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        set(model, A2aChannel.PUBLIC_URL, "https://agents.example.com/trip");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(code.contains(
                "new (tripPlannerA2aPort, publicUrl = \"https://agents.example.com/trip\");"), code);
    }

    @Test
    public void testQuotesAndBackslashesInTheCardAreEscaped() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        set(model, A2aChannel.CARD_NAME, "Say \"hi\" \\ bye");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("name: \"Say \\\"hi\\\" \\\\ bye\""), code);
    }

    @Test
    public void testPublishedAgentsListenerIsReusedNotDeclaredTwice() {
        String existing = "import ballerina/a2a;\nlistener a2a:RestListener tripPlannerA2aListener = new (9096);\n";
        String code = generate(form("tripPlanner", List.of(AGENTS)), existing);
        Assert.assertFalse(code.contains("listener a2a:RestListener"), code);
    }

    @Test
    public void testDurableAndLibraryAgentsAreRefused() {
        ServiceInitModel durable = channel.buildInitModel(context("flow", "ballerina", "durable"), List.of());
        Assert.assertTrue(durable.getProperties().containsKey(A2aChannel.UNSUPPORTED));
        ServiceInitModel library = channel.buildInitModel(context("shared", "acme", null), List.of());
        Assert.assertTrue(library.getProperties().containsKey(A2aChannel.UNSUPPORTED));
        ServiceInitModel plain = channel.buildInitModel(context("tripPlanner", "ballerina", null), List.of(AGENTS));
        Assert.assertFalse(plain.getProperties().containsKey(A2aChannel.UNSUPPORTED));
    }

    @Test
    public void testAnAgentAlreadyPublishedOverA2aIsRefusedASecondTime() {
        String published = generate(form("tripPlanner", List.of(AGENTS)), "import ballerina/ai;\n");
        ServiceInitModel again = channel.buildInitModel(context("tripPlanner", "ballerina", null),
                List.of(AGENTS, published));
        Assert.assertTrue(again.getProperties().containsKey(A2aChannel.UNSUPPORTED));
        Assert.assertTrue(again.getProperties().get(A2aChannel.UNSUPPORTED).getValue().contains("already attached"));
    }

    @Test
    public void testAddingTheTriggerAgainAfterADeleteReusesWhatWasLeftBehind() {
        String published = generate(form("tripPlanner", List.of(AGENTS)), "import ballerina/ai;\n");
        String leftover = published.substring(0, published.indexOf("@a2a:ServiceConfig"))
                .replaceAll("(?m)^listener .*\\n", "");
        Assert.assertTrue(leftover.contains("configurable int tripPlannerA2aPort"), leftover);
        Assert.assertTrue(leftover.contains("isolated class TripPlannerA2aExecutor"), leftover);

        ServiceInitModel again = form("tripPlanner", List.of(AGENTS, leftover));
        Assert.assertFalse(again.getProperties().containsKey(A2aChannel.UNSUPPORTED));
        Assert.assertEquals(again.getProperties().get(A2aChannel.EXISTING_EXECUTOR).getValue(), "true");
        Assert.assertEquals(again.getProperties().get(A2aChannel.EXISTING_PORT).getValue(), "true");

        String code = generate(again, "import ballerina/ai;\n" + leftover);
        Assert.assertFalse(code.contains("configurable int tripPlannerA2aPort"), code);
        Assert.assertFalse(code.contains("isolated class TripPlannerA2aExecutor"), code);
        Assert.assertFalse(code.contains("final a2a:InMemoryTaskStore"), "the store was left behind too: " + code);
        Assert.assertTrue(code.contains("listener a2a:RestListener tripPlannerA2aListener"), code);
        Assert.assertTrue(code.contains("isolated service on tripPlannerA2aListener"), code);
        SyntaxTree tree = SyntaxTree.from(TextDocuments.from("import ballerina/ai;\n" + leftover + code));
        Assert.assertFalse(tree.hasDiagnostics(), code);
    }

    @Test
    public void testAFreshAgentGetsEverythingGenerated() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        Assert.assertEquals(model.getProperties().get(A2aChannel.EXISTING_EXECUTOR).getValue(), "false");
        Assert.assertEquals(model.getProperties().get(A2aChannel.EXISTING_PORT).getValue(), "false");
    }

    @Test
    public void testAProviderWithoutAUrlOrAUrlWithoutAProviderIsRefused() {
        ServiceInitModel noProvider = form("tripPlanner", List.of(AGENTS));
        set(noProvider, A2aChannel.PROVIDER_URL, "https://example.com");
        GenerationRefusedException missingProvider = Assert.expectThrows(GenerationRefusedException.class,
                () -> generate(noProvider, "import ballerina/ai;\n"));
        Assert.assertEquals(missingProvider.toValidationResult().propertyPath(), A2aChannel.PROVIDER);

        ServiceInitModel emailOnly = form("tripPlanner", List.of(AGENTS));
        set(emailOnly, A2aChannel.PROVIDER_EMAIL, "agents@example.com");
        Assert.expectThrows(GenerationRefusedException.class, () -> generate(emailOnly, "import ballerina/ai;\n"));

        ServiceInitModel noUrl = form("tripPlanner", List.of(AGENTS));
        set(noUrl, A2aChannel.PROVIDER, "Example Co");
        GenerationRefusedException missingUrl = Assert.expectThrows(GenerationRefusedException.class,
                () -> generate(noUrl, "import ballerina/ai;\n"));
        Assert.assertEquals(missingUrl.toValidationResult().propertyPath(), A2aChannel.PROVIDER_URL);
    }

    @Test
    public void testTheCardNeverHasAnEmptyProviderUrl() {
        String card = A2aAgentCard.cardLiteral("A", "B", "1.0.0", List.of(),
                new A2aAgentCard.Extras("Example Co", "", "", "", "", "", ""), "");
        Assert.assertFalse(card.contains("provider:"), card);
    }

    @Test
    public void testSkillsWhoseNamesGiveTheSameIdGetANumberedId() {
        List<A2aAgentCard.Skill> skills = A2aAgentCard.skillsFromLines(List.of(
                "Book Flights: Books a flight", "book flights!: Books another", "Book-Flights: And a third"));
        Assert.assertEquals(skills.stream().map(A2aAgentCard.Skill::id).toList(),
                List.of("book-flights", "book-flights-2", "book-flights-3"));
    }

    @Test
    public void testCodeInCommentsIsNotTakenForADeclaration() {
        String commented = """
                // isolated class TripPlannerA2aExecutor {}
                // final a2a:InMemoryTaskStore tripPlannerA2aTaskStore = new;
                // configurable int tripPlannerA2aPort = 9096;
                // service on tripPlannerA2aListener {}
                """;
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS, commented));
        Assert.assertEquals(model.getProperties().get(A2aChannel.EXISTING_EXECUTOR).getValue(), "false");
        Assert.assertEquals(model.getProperties().get(A2aChannel.EXISTING_STORE).getValue(), "false");
        Assert.assertEquals(model.getProperties().get(A2aChannel.EXISTING_PORT).getValue(), "false");
        Assert.assertFalse(model.getProperties().containsKey(A2aChannel.UNSUPPORTED));
        Assert.assertEquals(A2aAgentCard.freePort(List.of(commented)), 9096);
    }

    @Test
    public void testTheRoleCanComeFromAStringConstant() {
        String source = """
                import ballerina/ai;
                const ROLE = "Weather Reporter";
                final ai:Agent weather = check new (systemPrompt = {role: ROLE, instructions: "Report."},
                    model = check ai:getDefaultModelProvider());
                """;
        Assert.assertEquals(A2aAgentCard.derive("weather", List.of(source)).name(), "Weather Reporter Agent");
    }

    @Test
    public void testThePortSkipsListenersWrittenInlineOrWithANamedPort() {
        Assert.assertEquals(A2aAgentCard.freePort(List.of(
                "import ballerina/http;\nservice on new http:Listener(9096) {}\n",
                "import ballerina/http;\nlistener http:Listener l = new (port = 9097);\n",
                "const int P = 9098;\nlistener http:Listener m = new (P);\n")), 9099);
    }

    @Test
    public void testThePortSkipsPortsSetInConfigToml() {
        Set<Integer> ports = A2aAgentCard.configPorts("""
                tripPlannerA2aPort = 9096
                [mypkg]
                httpPort = 9097
                timeout = 30
                """);
        Assert.assertEquals(ports, Set.of(9096, 9097));
        ServiceInitModel model = channel.buildInitModel(context("tripPlanner", "ballerina", null), List.of(AGENTS),
                ports);
        Assert.assertEquals(model.getProperties().get(A2aChannel.PORT).getValue(), "9098");
    }

    @Test
    public void testTextTheFormSendsAsExpressionsGoesOnTheCardAsText() {
        ServiceInitModel model = form("tripPlanner", List.of(AGENTS));
        set(model, A2aChannel.CARD_NAME, "\"Trip Planner Agent\"");
        set(model, A2aChannel.CARD_DESCRIPTION, "string `Plans day trips.`");
        set(model, A2aChannel.CARD_VERSION, "\"2.0.0\"");
        set(model, A2aChannel.PROVIDER, "\"Example Co\"");
        set(model, A2aChannel.PROVIDER_URL, "\"https://example.com\"");
        set(model, A2aChannel.PUBLIC_URL, "\"https://agents.example.com\"");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("name: \"Trip Planner Agent\","), code);
        Assert.assertTrue(code.contains("description: \"Plans day trips.\","), code);
        Assert.assertTrue(code.contains("version: \"2.0.0\","), code);
        Assert.assertTrue(code.contains(
                "provider: {organization: \"Example Co\", url: \"https://example.com\"}"), code);
        Assert.assertTrue(code.contains("publicUrl = \"https://agents.example.com\""), code);
        Assert.assertFalse(code.contains("\\\""), "no quotes inside the values: " + code);
    }

    @Test
    public void testTheChannelIsRegisteredAndListedAsA2a() {
        Assert.assertTrue(AgentTriggerChannels.forModule("ballerina", "a2a").isPresent());
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerina", "a2a", "agent-a2a"), "A2A");
    }

    private ServiceInitModel localForm(String agent, boolean httpJson, boolean jsonRpc) {
        GetServiceInitModelContext local = new GetServiceInitModelContext("ballerina", "a2a", "a2a", "0.1.0", null,
                null, null, true, agent, "ballerina", null);
        ServiceInitModel model = channel.buildInitModel(local, List.of(AGENTS));
        model.addProperty("agentName", new Value.ValueBuilder().enabled(true).editable(false).setHidden(true)
                .value(agent).build());
        set(model, A2aChannel.HTTP_JSON, String.valueOf(httpJson));
        set(model, A2aChannel.JSON_RPC, String.valueOf(jsonRpc));
        return model;
    }

    @Test
    public void testTheBindingsAreOfferedOnlyWhereTheLibraryHasJsonRpc() {
        Map<String, Value> released = form("tripPlanner", List.of(AGENTS)).getProperties();
        Assert.assertFalse(released.containsKey(A2aChannel.HTTP_JSON));
        Assert.assertFalse(released.containsKey(A2aChannel.JSON_RPC));

        GetServiceInitModelContext local = new GetServiceInitModelContext("ballerina", "a2a", "a2a", "0.1.0", null,
                null, null, true, "tripPlanner", "ballerina", null);
        Map<String, Value> properties = channel.buildInitModel(local, List.of(AGENTS)).getProperties();
        Assert.assertEquals(properties.get(A2aChannel.HTTP_JSON).getTypes().getFirst().fieldType(),
                Value.FieldType.FLAG);
        Assert.assertEquals(properties.get(A2aChannel.HTTP_JSON).getValue(), "true");
        Assert.assertEquals(properties.get(A2aChannel.JSON_RPC).getTypes().getFirst().fieldType(),
                Value.FieldType.FLAG);
        Assert.assertEquals(properties.get(A2aChannel.JSON_RPC).getValue(), "false");
    }

    @Test
    public void testHttpJsonAloneIsWhatTheFormGeneratedBefore() {
        String code = generate(localForm("tripPlanner", true, false), "import ballerina/ai;\n");
        Assert.assertTrue(code.contains(
                "listener a2a:RestListener tripPlannerA2aListener = new (tripPlannerA2aPort);"), code);
        Assert.assertTrue(code.contains("isolated service on tripPlannerA2aListener {"), code);
        Assert.assertTrue(code.contains("isolated resource function post message\\:send("), code);
        Assert.assertTrue(code.contains("private final a2a:DefaultHandler handler"), code);
        Assert.assertFalse(code.contains("JsonRpc"), code);
        Assert.assertFalse(code.contains("ballerina/http"), code);
    }

    @Test
    public void testJsonRpcAloneGetsAJsonRpcListenerAndRemoteFunctions() {
        String code = generate(localForm("tripPlanner", false, true), "import ballerina/ai;\n");
        Assert.assertTrue(code.contains(
                "listener a2a:JsonRpcListener tripPlannerA2aListener = new (tripPlannerA2aPort);"), code);
        Assert.assertTrue(code.contains("isolated service on tripPlannerA2aListener {"), code);
        for (String operation : List.of("sendMessage", "sendStreamingMessage", "subscribeToTask", "getTask",
                "listTasks", "cancelTask", "createTaskPushNotificationConfig", "getTaskPushNotificationConfig",
                "listTaskPushNotificationConfigs", "deleteTaskPushNotificationConfig")) {
            Assert.assertTrue(code.contains("isolated remote function " + operation + "("), operation + "\n" + code);
        }
        Assert.assertFalse(code.contains("resource function"), code);
        Assert.assertTrue(code.contains("self.handler.handleSendMessage(context, request)"), code);
        Assert.assertFalse(code.contains("ballerina/http"), code);
    }

    @Test
    public void testJsonRpcFollowsTheStreamingAndPushChoices() {
        ServiceInitModel model = localForm("tripPlanner", false, true);
        set(model, A2aChannel.STREAMING, "false");
        set(model, A2aChannel.PUSH_NOTIFICATIONS, "false");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("isolated remote function sendMessage("), code);
        Assert.assertTrue(code.contains("isolated remote function cancelTask("), code);
        Assert.assertFalse(code.contains("sendStreamingMessage"), code);
        Assert.assertFalse(code.contains("subscribeToTask"), code);
        Assert.assertFalse(code.contains("PushNotificationConfig"), code);
    }

    @Test
    public void testBothBindingsShareOneHttpListenerOneCardAndOneHandler() {
        ServiceInitModel model = localForm("tripPlanner", true, true);
        set(model, A2aChannel.PUBLIC_URL, "\"https://agents.example.com\"");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertTrue(code.contains("import ballerina/http;"), code);
        Assert.assertTrue(code.contains(
                "final http:Listener tripPlannerA2aHttpListener = check new (tripPlannerA2aPort);"), code);
        Assert.assertTrue(code.contains("listener a2a:RestListener tripPlannerA2aListener = new "
                + "(tripPlannerA2aHttpListener, publicUrl = \"https://agents.example.com\");"), code);
        Assert.assertTrue(code.contains("listener a2a:JsonRpcListener tripPlannerA2aJsonRpcListener = new "
                + "(tripPlannerA2aHttpListener, publicUrl = \"https://agents.example.com\");"), code);
        Assert.assertTrue(code.contains("final readonly & a2a:AgentCard tripPlannerA2aCard = {"), code);
        Assert.assertTrue(code.contains("final a2a:DefaultHandler tripPlannerA2aHandler = new (new "
                + "TripPlannerA2aExecutor(), taskStore = tripPlannerA2aTaskStore);"), code);
        Assert.assertTrue(code.contains("isolated service /rpc on tripPlannerA2aJsonRpcListener {"), code);
        Assert.assertTrue(code.contains("isolated service /rest on tripPlannerA2aListener {"), code);
        Assert.assertEquals(code.split("agentCard: tripPlannerA2aCard", -1).length - 1, 2, code);
        Assert.assertFalse(code.contains("self.handler"), code);
        Assert.assertEquals(code.split("tripPlannerA2aHandler\\.handleSendMessage", -1).length - 1, 2, code);
        Assert.assertEquals(code.split("a2a:DefaultHandler ", -1).length - 1, 1, code);
    }

    @Test
    public void testBothBindingsReuseWhatAnEarlierServiceLeftBehind() {
        ServiceInitModel model = localForm("tripPlanner", true, true);
        set(model, A2aChannel.EXISTING_CARD, "true");
        set(model, A2aChannel.EXISTING_HANDLER, "true");
        set(model, A2aChannel.EXISTING_HTTP_LISTENER, "true");
        String code = generate(model, "import ballerina/ai;\n");
        Assert.assertFalse(code.contains("final readonly & a2a:AgentCard"), code);
        Assert.assertFalse(code.contains("final a2a:DefaultHandler"), code);
        Assert.assertFalse(code.contains("final http:Listener"), code);
        Assert.assertTrue(code.contains("isolated service /rpc on tripPlannerA2aJsonRpcListener {"), code);
    }

    @Test
    public void testAtLeastOneBindingMustBeChosen() {
        GenerationRefusedException refused = Assert.expectThrows(GenerationRefusedException.class,
                () -> generate(localForm("tripPlanner", false, false), "import ballerina/ai;\n"));
        Assert.assertTrue(refused.getMessage().contains("at least one binding"), refused.getMessage());
    }

    @Test
    public void testAnAgentAlreadyOnTheJsonRpcListenerIsAlreadyAttached() {
        String attached = AGENTS + """

                listener a2a:JsonRpcListener tripPlannerA2aJsonRpcListener = new (9090);
                service on tripPlannerA2aJsonRpcListener {
                }
                """;
        ServiceInitModel model = channel.buildInitModel(context("tripPlanner", "ballerina", null),
                List.of(attached));
        Assert.assertTrue(model.getProperties().containsKey(A2aChannel.UNSUPPORTED));
    }

    @Test
    public void testAProjectThatPinsALocalA2aIsOfferedTheBindings() throws Exception {
        java.nio.file.Path root = java.nio.file.Files.createTempDirectory("a2a-binding");
        java.nio.file.Files.writeString(root.resolve("Ballerina.toml"), """
                [package]
                org = "example"
                name = "pinned"
                version = "0.1.0"

                [[dependency]]
                org = "ballerina"
                name = "a2a"
                version = "1.1.0"
                repository = "local"
                """);
        java.nio.file.Files.writeString(root.resolve("main.bal"), AGENTS);
        GetServiceInitModelContext pinned = new GetServiceInitModelContext("ballerina", "a2a", "a2a", "0.8.0",
                BuildProject.load(root), null, null, false, "tripPlanner", "ballerina", null);
        Map<String, Value> properties = channel.buildInitModel(pinned, List.of(AGENTS)).getProperties();
        Assert.assertTrue(properties.containsKey(A2aChannel.JSON_RPC));

        java.nio.file.Files.writeString(root.resolve("Ballerina.toml"), """
                [package]
                org = "example"
                name = "pinned"
                version = "0.1.0"
                """);
        GetServiceInitModelContext released = new GetServiceInitModelContext("ballerina", "a2a", "a2a", "0.8.0",
                BuildProject.load(root), null, null, false, "tripPlanner", "ballerina", null);
        Assert.assertFalse(channel.buildInitModel(released, List.of(AGENTS)).getProperties()
                .containsKey(A2aChannel.JSON_RPC));
    }
}
