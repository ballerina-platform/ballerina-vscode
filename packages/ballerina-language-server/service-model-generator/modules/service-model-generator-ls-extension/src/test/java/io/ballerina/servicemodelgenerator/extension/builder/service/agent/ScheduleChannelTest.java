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

import io.ballerina.compiler.syntax.tree.ListenerDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.projects.directory.SingleFileProject;
import io.ballerina.servicemodelgenerator.extension.builder.service.AgentTriggerServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.model.context.AddServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.validation.GenerationRefusedException;
import io.ballerina.tools.text.TextDocuments;
import org.eclipse.lsp4j.TextEdit;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;

/**
 * Covers {@link ScheduleChannel}.
 *
 * @since 1.9.0
 */
public class ScheduleChannelTest {

    // Thursday 2026-11-12, 10:00 at UTC+05:30.
    private static final ZonedDateTime NOW = ZonedDateTime.of(2026, 11, 12, 10, 0, 0, 0,
            ZoneOffset.ofHoursMinutes(5, 30));

    private final ScheduleChannel channel = new ScheduleChannel();

    private ServiceInitModel form(String agentKind) {
        ServiceInitModel model = channel.initModel(new GetServiceInitModelContext("ballerina", "task", "task",
                "2.11.4", null, null, null, false, "aiAgent", "ballerina", agentKind)).orElseThrow();
        model.addProperty("agentName", new Value.ValueBuilder().enabled(true).editable(false).setHidden(true)
                .value("aiAgent").build());
        return model;
    }

    private static void choose(ServiceInitModel model, String key, String label) {
        model.getProperties().get(key).getChoices().forEach(choice ->
                choice.setEnabled(choice.getMetadata().label().equals(label)));
    }

    private static Value branchField(ServiceInitModel model, String choiceKey, String label, String key) {
        return model.getProperties().get(choiceKey).getChoices().stream()
                .filter(choice -> choice.getMetadata().label().equals(label))
                .findFirst().orElseThrow().getProperties().get(key);
    }

    private String generate(ServiceInitModel model) {
        ModulePartNode root = (ModulePartNode) SyntaxTree.from(TextDocuments.from("import ballerina/ai;\n"))
                .rootNode();
        StringBuilder source = new StringBuilder();
        AgentTriggerServiceBuilder.buildEdits(model, null, channel, root, "main.bal")
                .values().forEach(edits -> edits.forEach(edit -> source.append(edit.getNewText())));
        return source.toString().replace("\r\n", "\n");
    }

    @Test
    public void testDailyStartsAtTheNextOccurrenceOfTheTime() {
        Assert.assertEquals(ScheduleChannel.nextStart(LocalTime.of(9, 0), null, NOW),
                LocalDateTime.of(2026, 11, 13, 9, 0));
        Assert.assertEquals(ScheduleChannel.nextStart(LocalTime.of(18, 30), null, NOW),
                LocalDateTime.of(2026, 11, 12, 18, 30));
    }

    @Test
    public void testWeeklyStartsOnTheNextDay() {
        Assert.assertEquals(ScheduleChannel.nextStart(LocalTime.of(9, 0), DayOfWeek.MONDAY, NOW),
                LocalDateTime.of(2026, 11, 16, 9, 0));
        Assert.assertEquals(ScheduleChannel.nextStart(LocalTime.of(9, 0), DayOfWeek.THURSDAY, NOW),
                LocalDateTime.of(2026, 11, 19, 9, 0));
    }

    @Test
    public void testDailyFieldsCarryTheOffsetAndDefaultPolicies() {
        List<String> fields = ScheduleChannel.triggerFields("task", Map.of(ScheduleChannel.DAILY_TIME, "09:00"),
                NOW);
        Assert.assertEquals(fields, List.of("interval: 86400",
                "startTime: {year: 2026, month: 11, day: 13, hour: 9, minute: 0, second: 0, "
                        + "utcOffset: {hours: 5, minutes: 30}}",
                "taskPolicy: {errorPolicy: task:LOG_AND_CONTINUE, waitingPolicy: task:LOG_AND_IGNORE}"));
    }

    @Test
    public void testIntervalEndsAndRetries() {
        List<String> fields = ScheduleChannel.triggerFields("task", Map.of(ScheduleChannel.INTERVAL, "1.5",
                ScheduleChannel.INTERVAL_UNIT, "Hours", ScheduleChannel.MAX_COUNT, "4",
                ScheduleChannel.ERROR_POLICY, "Log and Stop Schedule", ScheduleChannel.WAITING_POLICY, "Wait for It",
                ScheduleChannel.RETRY_ATTEMPTS, "3", ScheduleChannel.RETRY_BACKOFF, "Exponential"), NOW);
        Assert.assertEquals(fields, List.of("interval: 5400", "maxCount: 4",
                "taskPolicy: {errorPolicy: task:LOG_AND_TERMINATE, waitingPolicy: task:WAIT}",
                "retryConfig: {maxAttempts: 3, retryInterval: 30, backoffStrategy: task:EXPONENTIAL}"));
    }

    @Test
    public void testANegativeOffsetKeepsItsSignOnBothParts() {
        ZonedDateTime newfoundland = NOW.withZoneSameLocal(ZoneOffset.ofHoursMinutes(-3, -30));
        String start = ScheduleChannel.triggerFields("task", Map.of(ScheduleChannel.END_DATE, "2026-12-31",
                ScheduleChannel.DAILY_TIME, "09:00"), newfoundland).get(2);
        Assert.assertEquals(start, "endTime: {year: 2026, month: 12, day: 31, hour: 23, minute: 59, second: 0, "
                + "utcOffset: {hours: -3, minutes: -30}}");
    }

    @Test
    public void testTheEndDateIsReadFromTheFormsStringTemplate() {
        String end = ScheduleChannel.triggerFields("task", Map.of(ScheduleChannel.END_DATE, "string `2026-12-31`"),
                NOW).get(1);
        Assert.assertTrue(end.startsWith("endTime: {year: 2026, month: 12, day: 31,"), end);
    }

    @Test
    public void testAMalformedEndDateIsRefused() {
        GenerationRefusedException refusal = Assert.expectThrows(GenerationRefusedException.class,
                () -> ScheduleChannel.triggerFields("task", Map.of(ScheduleChannel.END_DATE, "31/12/2026"), NOW));
        Assert.assertEquals(refusal.toValidationResult().propertyPath(), "ends.choices.1.endDate");
    }

    @Test
    public void testTheDefaultFormRunsDailyAndLogsTheAnswer() {
        String code = generate(form(null));
        Assert.assertTrue(code.contains("import ballerina/task;"), code);
        Assert.assertTrue(code.contains("listener task:Listener aiAgentSchedule = new (trigger = {"), code);
        Assert.assertTrue(code.contains("interval: 86400,"), code);
        Assert.assertTrue(code.contains("service on aiAgentSchedule {"), code);
        Assert.assertTrue(code.contains("isolated function execute() returns error? {"), code);
        Assert.assertTrue(code.contains("string answer = check aiAgent.run(string `Do the scheduled task and "
                + "report the result.`);"), code);
        Assert.assertTrue(code.contains("log:printInfo(\"Agent answer\", answer = answer);"), code);
    }

    @Test
    public void testContinuePreviousRunsKeepsOneSession() {
        ServiceInitModel model = form(null);
        model.getProperties().get(ScheduleChannel.CONVERSATION).setValue(ScheduleChannel.CONTINUE_PREVIOUS_RUNS);
        choose(model, ScheduleChannel.REPEAT, "Every Interval");
        String code = generate(model);
        Assert.assertTrue(code.contains("sessionId = \"aiAgentSchedule\""), code);
        Assert.assertTrue(code.contains("interval: 900,"), code);
        Assert.assertFalse(code.contains("startTime"), code);
    }

    @Test
    public void testWeeklyUsesTheChosenDay() {
        ServiceInitModel model = form(null);
        choose(model, ScheduleChannel.REPEAT, "Weekly");
        branchField(model, ScheduleChannel.REPEAT, "Weekly", ScheduleChannel.WEEKLY_DAY).setValue("Friday");
        String code = generate(model);
        Assert.assertTrue(code.contains("interval: 604800,"), code);
        Assert.assertTrue(code.contains("startTime: {"), code);
    }

    @Test
    public void testADurableAgentHasNoConversationChoice() {
        Assert.assertNull(form("durable").getProperties().get(ScheduleChannel.CONVERSATION));
        Assert.assertNotNull(form(null).getProperties().get(ScheduleChannel.CONVERSATION));
    }

    @Test
    public void testTheFailureAndRetrySettingsAreAdvanced() {
        Map<String, Value> properties = form(null).getProperties();
        for (String key : List.of(ScheduleChannel.ERROR_POLICY, ScheduleChannel.WAITING_POLICY,
                ScheduleChannel.RETRY_ATTEMPTS, ScheduleChannel.RETRY_INTERVAL, ScheduleChannel.RETRY_BACKOFF)) {
            Assert.assertTrue(properties.get(key).isAdvanced(), key);
        }
        Assert.assertFalse(properties.get(ScheduleChannel.REPEAT).isAdvanced());
    }

    @Test
    public void testTheTriggerIsListedForAgents() {
        Assert.assertEquals(AgentTriggerChannels.kindOf("ballerina", "task", "agent-schedule"), "SCHEDULE");
    }

    private static AddServiceInitModelContext contextOf(SingleFileProject project) {
        return new AddServiceInitModelContext(null, null, project, null, null, null);
    }

    private static ListenerDeclarationNode listenerIn(String source) {
        ModulePartNode root = (ModulePartNode) SyntaxTree.from(TextDocuments.from(source)).rootNode();
        return (ListenerDeclarationNode) root.members().stream()
                .filter(ListenerDeclarationNode.class::isInstance).findFirst().orElseThrow();
    }

    private static String declared(Map<String, String> values) {
        return "listener task:Listener s = new (trigger = {" + String.join(", ",
                ScheduleChannel.triggerFields("task", values, NOW)) + "});";
    }

    @Test
    public void testADailyScheduleReadsBackIntoTheForm() {
        Map<String, String> read = ScheduleReader.read(listenerIn(declared(Map.of(ScheduleChannel.DAILY_TIME,
                "18:30", ScheduleChannel.MAX_COUNT, "4"))), NOW).orElseThrow();
        Assert.assertEquals(read, Map.of(ScheduleChannel.DAILY_TIME, "18:30", ScheduleChannel.UTC_OFFSET,
                "UTC+05:30", ScheduleChannel.MAX_COUNT, "4", ScheduleChannel.ERROR_POLICY, "Log and Keep Schedule",
                ScheduleChannel.WAITING_POLICY, "Skip This Run"));
    }

    @Test
    public void testAWeeklyScheduleReadsItsDayFromTheStartDate() {
        Map<String, String> read = ScheduleReader.read(listenerIn(declared(Map.of(ScheduleChannel.WEEKLY_DAY,
                "Friday", ScheduleChannel.WEEKLY_TIME, "07:00", ScheduleChannel.END_DATE, "2026-12-31",
                ScheduleChannel.RETRY_ATTEMPTS, "2", ScheduleChannel.RETRY_BACKOFF, "Exponential"))), NOW)
                .orElseThrow();
        Assert.assertEquals(read.get(ScheduleChannel.WEEKLY_DAY), "Friday");
        Assert.assertEquals(read.get(ScheduleChannel.WEEKLY_TIME), "07:00");
        Assert.assertEquals(read.get(ScheduleChannel.END_DATE), "2026-12-31");
        Assert.assertEquals(read.get(ScheduleChannel.RETRY_ATTEMPTS), "2");
        Assert.assertEquals(read.get(ScheduleChannel.RETRY_INTERVAL), "30");
        Assert.assertEquals(read.get(ScheduleChannel.RETRY_BACKOFF), "Exponential");
    }

    @Test
    public void testAnIntervalReadsBackInItsLargestWholeUnit() {
        Map<String, String> read = ScheduleReader.read(listenerIn(declared(Map.of(ScheduleChannel.INTERVAL, "2",
                ScheduleChannel.INTERVAL_UNIT, "Hours"))), NOW).orElseThrow();
        Assert.assertEquals(read.get(ScheduleChannel.INTERVAL), "2");
        Assert.assertEquals(read.get(ScheduleChannel.INTERVAL_UNIT), "Hours");
        Assert.assertFalse(read.containsKey(ScheduleChannel.DAILY_TIME));
    }

    @Test
    public void testAListenerTheFormCannotShowIsNotRead() {
        for (String source : List.of(
                "listener task:Listener s = new (trigger = {interval: every});",
                "listener task:Listener s = new (trigger = {interval: 90});",
                "listener task:Listener s = new (trigger = {interval: 60}, warmBackupConfig = {taskId: \"a\", "
                        + "groupId: \"b\"});",
                "listener task:Listener s = new (trigger = {interval: 3600, startTime: {year: 2026, month: 1, "
                        + "day: 1, hour: 0, minute: 0}});",
                "listener task:Listener s = new (trigger = {interval: 60, maxCount: 2, endTime: {year: 2026, "
                        + "month: 1, day: 1, hour: 0, minute: 0}});",
                "listener task:Listener s = new (trigger = {interval: 60, retryConfig: {maxAttempts: 2, "
                        + "retryInterval: 5, maxInterval: 60}});",
                "listener task:Listener s = new (trigger = {interval: 86400, startTime: {year: 2026, month: 1, "
                        + "day: 1, hour: 9, minute: 0}});",
                "listener task:Listener s = new (trigger = {interval: 86400, startTime: {year: 2026, month: 1, "
                        + "day: 1, hour: 9, minute: 0, second: 30, utcOffset: {hours: 5, minutes: 30}}});",
                "listener task:Listener s = new (trigger = {interval: 1.5});")) {
            Assert.assertTrue(ScheduleReader.read(listenerIn(source), NOW).isEmpty(), source);
        }
    }

    @Test
    public void testATimeTheFormWouldRewriteIsNotRead() {
        String nextYear = "listener task:Listener s = new (trigger = {interval: 86400, startTime: {year: %d, "
                .formatted(NOW.getYear() + 1) + "month: 1, day: 1, hour: 9, minute: 0, utcOffset: {hours: 5, "
                + "minutes: 30}}});";
        String noonEnd = "listener task:Listener s = new (trigger = {interval: 60, endTime: {year: 2027, month: 1, "
                + "day: 1, hour: 12, minute: 0, utcOffset: {hours: 0}}});";
        String otherOffsetEnd = declared(Map.of(ScheduleChannel.DAILY_TIME, "09:00")).replace("});",
                ", endTime: {year: 2027, month: 1, day: 1, hour: 23, minute: 59, utcOffset: {hours: 0}}});");
        for (String source : List.of(nextYear, noonEnd, otherOffsetEnd)) {
            Assert.assertTrue(ScheduleReader.read(listenerIn(source), NOW).isEmpty(), source);
        }
    }

    @Test
    public void testNumbersOutsideTheirRangeAreRefusedOnTheirField() {
        Map<Map<String, String>, String> refused = Map.of(
                Map.of(ScheduleChannel.INTERVAL, "0"), "repeat.choices.2.interval",
                Map.of(ScheduleChannel.DAILY_TIME, "09:00", ScheduleChannel.MAX_COUNT, "2.5"),
                "ends.choices.2.maxCount",
                Map.of(ScheduleChannel.DAILY_TIME, "09:00", ScheduleChannel.RETRY_ATTEMPTS, "1.5"),
                ScheduleChannel.RETRY_ATTEMPTS,
                Map.of(ScheduleChannel.DAILY_TIME, "09:00", ScheduleChannel.RETRY_ATTEMPTS, "2",
                        ScheduleChannel.RETRY_INTERVAL, "-1"), ScheduleChannel.RETRY_INTERVAL);
        refused.forEach((values, path) -> {
            GenerationRefusedException refusal = Assert.expectThrows(GenerationRefusedException.class,
                    () -> ScheduleChannel.triggerFields("task", values, NOW));
            Assert.assertEquals(refusal.toValidationResult().propertyPath(), path, values.toString());
        });
    }

    @Test
    public void testADurableAgentLogsTheStartedRun() {
        String block = channel.serviceBlock(new AgentTriggerContext("task", "salesSchedule", "durableAgent",
                "ballerina", AgentTriggerContext.DURABLE_KIND, Map.of(), null, null));
        Assert.assertTrue(block.contains("string instanceId = check durableAgent.run("), block);
        Assert.assertTrue(block.contains("log:printInfo(\"Agent started\", instanceId = instanceId);"), block);
    }

    @Test
    public void testEditingFillsTheFormAndRewritesOnlyTheListener() throws IOException {
        String source = "import ballerina/task;\n\n" + declared(Map.of(ScheduleChannel.WEEKLY_DAY, "Friday",
                ScheduleChannel.WEEKLY_TIME, "07:00")) + "\n";
        Path file = Files.createTempDirectory("schedule-edit").resolve("main.bal");
        Files.writeString(file, source);
        SingleFileProject project = SingleFileProject.load(file);
        ServiceInitModel model = channel.initModel(new GetServiceInitModelContext("ballerina", "task", "task",
                "2.11.4", project, null, null, false, "aiAgent", "ballerina", null, null, null, "s")).orElseThrow();
        Assert.assertNull(model.getProperties().get(AgentTriggerChannel.INSTRUCTIONS));
        Assert.assertNull(model.getProperties().get(ScheduleChannel.CONVERSATION));
        Assert.assertEquals(branchField(model, ScheduleChannel.REPEAT, "Weekly", ScheduleChannel.WEEKLY_DAY)
                .getValue(), "Friday");
        Assert.assertTrue(model.getProperties().get(ScheduleChannel.REPEAT).getChoices().get(1).isEnabled());
        Assert.assertEquals(model.getProperties().get(ScheduleChannel.REPEAT).getValue(), "1");

        Map<String, String> edited = Map.of(ScheduleChannel.EDIT_LISTENER, "s", ScheduleChannel.DAILY_TIME, "06:00",
                ScheduleChannel.UTC_OFFSET, "UTC+05:30");
        Map<String, List<TextEdit>> edits = channel.ownEdits(contextOf(project), edited, AgentRunShape.UNKNOWN)
                .orElseThrow();
        TextEdit edit = edits.get(file.toString()).getFirst();
        Assert.assertTrue(edit.getNewText().startsWith("new (trigger = {"), edit.getNewText());
        Assert.assertTrue(edit.getNewText().contains("interval: 86400"), edit.getNewText());
        Assert.assertEquals(edit.getRange().getStart().getLine(), 2);
    }

    @Test
    public void testCreatingDoesNotEditAnything() {
        Assert.assertTrue(channel.ownEdits(contextOf(null), Map.of(ScheduleChannel.DAILY_TIME, "09:00"),
                AgentRunShape.UNKNOWN).isEmpty());
    }
}
