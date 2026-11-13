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
import io.ballerina.servicemodelgenerator.extension.connector.SchemaDrivenSourceGenerator;
import io.ballerina.servicemodelgenerator.extension.model.PropertyType;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.ValidationRule;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.validation.GenerationRefusedException;

import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeParseException;
import java.time.format.TextStyle;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import static io.ballerina.servicemodelgenerator.extension.util.Constants.NEW_LINE;

/**
 * Runs an agent on a schedule through a {@code ballerina/task} listener.
 *
 * @since 1.9.0
 */
public class ScheduleChannel implements AgentTriggerChannel {

    static final String ORG_NAME = "ballerina";
    static final String MODULE_NAME = "task";
    static final String REPEAT = "repeat";
    static final String INTERVAL = "interval";
    static final String INTERVAL_UNIT = "intervalUnit";
    static final String DAILY_TIME = "dailyTime";
    static final String WEEKLY_DAY = "weeklyDay";
    static final String WEEKLY_TIME = "weeklyTime";
    static final String UTC_OFFSET = "utcOffset";
    static final String ENDS = "ends";
    static final String END_DATE = "endDate";
    static final String MAX_COUNT = "maxCount";
    static final String CONVERSATION = "conversation";
    static final String ERROR_POLICY = "errorPolicy";
    static final String WAITING_POLICY = "waitingPolicy";
    static final String RETRY_ATTEMPTS = "retryAttempts";
    static final String RETRY_INTERVAL = "retryInterval";
    static final String RETRY_BACKOFF = "retryBackoff";
    static final String NEW_EACH_RUN = "New Each Run";
    static final String CONTINUE_PREVIOUS_RUNS = "Continue Previous Runs";

    private static final String DEFAULT_INSTRUCTIONS = "Do the scheduled task and report the result.";
    private static final String DEFAULT_TIME = "09:00";
    private static final Map<String, Integer> UNIT_SECONDS = orderedMap("Minutes", 60, "Hours", 3600,
            "Days", 86400);
    private static final Map<String, String> ERROR_POLICIES = orderedMap("Log and Keep Schedule",
            "LOG_AND_CONTINUE", "Log and Stop Schedule", "LOG_AND_TERMINATE");
    private static final Map<String, String> WAITING_POLICIES = orderedMap("Skip This Run", "LOG_AND_IGNORE",
            "Wait for It", "WAIT");
    private static final Map<String, String> BACKOFFS = orderedMap("Fixed", "FIXED", "Exponential", "EXPONENTIAL");

    private static final String SERVICE_BLOCK = """
            service on {{listener}} {
                isolated function execute() returns error? {
                    {{agentAnswerType}} answer = check {{agentRun}};
                    log:printInfo("Agent answer", answer = answer);
                }
            }
            """;

    @Override
    public AgentTriggerKind kind() {
        return AgentTriggerKind.SCHEDULE;
    }

    @Override
    public boolean isSchemaDriven() {
        return false;
    }

    @Override
    public Optional<ServiceInitModel> initModel(GetServiceInitModelContext context) {
        ServiceInitModel model = new ServiceInitModel("agent-schedule", "Schedule",
                "Run the agent at a fixed interval, starting at a set time.",
                context.orgName(), context.packageName(), MODULE_NAME, context.version(), "agent-schedule", "");
        model.addProperty(INSTRUCTIONS, AgentTriggerChannel.instructionsField(
                "Sent to the agent on each run.", DEFAULT_INSTRUCTIONS));
        model.addProperty(REPEAT, choice("Repeat",
                form("Daily", "Every day at a set time.", true,
                        Map.of(DAILY_TIME, select("At", "The time of day.", timesOfDay(), DEFAULT_TIME))),
                form("Weekly", "Once a week on a set day and time.", false, orderedMap(
                        WEEKLY_DAY, select("Day", "The day of the week.", daysOfWeek(), "Monday"),
                        WEEKLY_TIME, select("At", "The time of day.", timesOfDay(), DEFAULT_TIME))),
                form("Every Interval", "Repeats at a fixed interval, starting now.", false, orderedMap(
                        INTERVAL, number("Every", "The number of units between runs.", "15"),
                        INTERVAL_UNIT, select("Unit", "The unit of the interval.",
                                List.copyOf(UNIT_SECONDS.keySet()), "Minutes")))));
        String localOffset = offsetLabel(ZonedDateTime.now().getOffset());
        model.addProperty(UTC_OFFSET, select("Time Zone", "The UTC offset that the time of day is in.",
                utcOffsets(localOffset), localOffset));
        model.addProperty(ENDS, choice("Ends",
                form("Never", "Runs until the integration stops.", true, Map.of()),
                form("On Date", "Stops at the end of a date.", false,
                        Map.of(END_DATE, text("End Date", "The last date, as YYYY-MM-DD.", ""))),
                form("After Runs", "Stops after a number of runs.", false,
                        Map.of(MAX_COUNT, number("Runs", "The number of runs.", "10")))));
        if (!AgentTriggerContext.DURABLE_KIND.equals(context.agentKind())) {
            model.addProperty(CONVERSATION, select("Conversation",
                    "Continue Previous Runs reuses one session, so the agent's memory carries over.",
                    List.of(NEW_EACH_RUN, CONTINUE_PREVIOUS_RUNS), NEW_EACH_RUN));
        }
        model.addProperty(ERROR_POLICY, advanced(select("If a Run Fails", "What the schedule does after a failed run.",
                List.copyOf(ERROR_POLICIES.keySet()), "Log and Keep Schedule")));
        model.addProperty(WAITING_POLICY, advanced(select("If the Previous Run Is Still Going",
                "What happens when a run is due before the previous one ends.",
                List.copyOf(WAITING_POLICIES.keySet()), "Skip This Run")));
        model.addProperty(RETRY_ATTEMPTS, advanced(number("Retry Attempts",
                "How many times a failed run is retried. 0 turns retries off.", "0")));
        model.addProperty(RETRY_INTERVAL, advanced(number("Retry Interval", "Seconds between retries.", "30")));
        model.addProperty(RETRY_BACKOFF, advanced(select("Retry Backoff", "How the retry interval grows.",
                List.copyOf(BACKOFFS.keySet()), "Fixed")));
        return Optional.of(model);
    }

    @Override
    public Optional<SchemaDrivenSourceGenerator.ResolvedListener> listener(ModulePartNode rootNode, String alias) {
        return listener(rootNode, alias, Map.of());
    }

    @Override
    public Optional<SchemaDrivenSourceGenerator.ResolvedListener> listener(ModulePartNode rootNode, String alias,
                                                                          Map<String, String> formValues) {
        String name = freeListenerName(rootNode, formValues.getOrDefault("agentName", "agent") + "Schedule");
        String trigger = String.join("," + NEW_LINE + INDENT,
                triggerFields(alias, formValues, ZonedDateTime.now(offset(formValues))));
        return Optional.of(new SchemaDrivenSourceGenerator.ResolvedListener(name, "listener " + alias
                + ":Listener " + name + " = new (trigger = {" + NEW_LINE + INDENT + trigger
                + NEW_LINE + "});"));
    }

    @Override
    public String serviceBlock(AgentTriggerContext context) {
        String prompt = AgentPromptBuilder.promptExpression(context.formValue(INSTRUCTIONS), DEFAULT_INSTRUCTIONS,
                "", List.of());
        String source = context.fill(SERVICE_BLOCK);
        boolean continues = !context.isDurable() && CONTINUE_PREVIOUS_RUNS.equals(context.formValue(CONVERSATION));
        return continues ? context.withAgentRun(source, prompt, "\"" + context.listenerVarName() + "\"")
                : context.withAgentAnswer(source, prompt);
    }

    static List<String> triggerFields(String alias, Map<String, String> values, ZonedDateTime now) {
        List<String> fields = new ArrayList<>();
        ZoneOffset offset = now.getOffset();
        if (values.containsKey(WEEKLY_DAY)) {
            fields.add("interval: " + UNIT_SECONDS.get("Days") * 7);
            fields.add("startTime: " + civil(nextStart(time(values, WEEKLY_TIME),
                    DayOfWeek.valueOf(values.get(WEEKLY_DAY).toUpperCase(Locale.ROOT)), now), offset));
        } else if (values.containsKey(DAILY_TIME)) {
            fields.add("interval: " + UNIT_SECONDS.get("Days"));
            fields.add("startTime: " + civil(nextStart(time(values, DAILY_TIME), null, now), offset));
        } else {
            BigDecimal every = new BigDecimal(values.getOrDefault(INTERVAL, "15").strip());
            int unit = UNIT_SECONDS.getOrDefault(values.get(INTERVAL_UNIT), 60);
            fields.add("interval: " + every.multiply(BigDecimal.valueOf(unit)).stripTrailingZeros().toPlainString());
        }
        if (values.containsKey(END_DATE)) {
            fields.add("endTime: " + civil(endDate(values.get(END_DATE)).atTime(23, 59), offset));
        } else if (values.containsKey(MAX_COUNT)) {
            fields.add("maxCount: " + values.get(MAX_COUNT).strip());
        }
        fields.add("taskPolicy: {errorPolicy: %s:%s, waitingPolicy: %s:%s}".formatted(
                alias, ERROR_POLICIES.getOrDefault(values.get(ERROR_POLICY), "LOG_AND_CONTINUE"),
                alias, WAITING_POLICIES.getOrDefault(values.get(WAITING_POLICY), "LOG_AND_IGNORE")));
        int attempts = Integer.parseInt(values.getOrDefault(RETRY_ATTEMPTS, "0").strip());
        if (attempts > 0) {
            fields.add("retryConfig: {maxAttempts: %d, retryInterval: %s, backoffStrategy: %s:%s}".formatted(
                    attempts, values.getOrDefault(RETRY_INTERVAL, "30").strip(), alias,
                    BACKOFFS.getOrDefault(values.get(RETRY_BACKOFF), "FIXED")));
        }
        return fields;
    }

    static LocalDateTime nextStart(LocalTime at, DayOfWeek day, ZonedDateTime now) {
        LocalDateTime start = now.toLocalDate().atTime(at);
        if (day != null) {
            start = start.with(TemporalAdjusters.nextOrSame(day));
        }
        return start.isAfter(now.toLocalDateTime()) ? start : start.plusDays(day == null ? 1 : 7);
    }

    private static String civil(LocalDateTime at, ZoneOffset offset) {
        int seconds = offset.getTotalSeconds();
        return "{year: %d, month: %d, day: %d, hour: %d, minute: %d, second: 0, utcOffset: {hours: %d, minutes: %d}}"
                .formatted(at.getYear(), at.getMonthValue(), at.getDayOfMonth(), at.getHour(), at.getMinute(),
                        seconds / 3600, seconds % 3600 / 60);
    }

    private static LocalTime time(Map<String, String> values, String key) {
        return LocalTime.parse(values.getOrDefault(key, DEFAULT_TIME).strip());
    }

    private static LocalDate endDate(String text) {
        try {
            return LocalDate.parse(A2aAgentCard.plainText(text));
        } catch (DateTimeParseException e) {
            throw new GenerationRefusedException(ENDS + ".choices.1." + END_DATE,
                    "Enter the end date as YYYY-MM-DD.");
        }
    }

    private static ZoneOffset offset(Map<String, String> values) {
        String label = values.get(UTC_OFFSET);
        return label == null ? ZonedDateTime.now().getOffset() : ZoneOffset.of(label.replace("UTC", "").strip());
    }

    private static String offsetLabel(ZoneOffset offset) {
        return "UTC" + (offset.getTotalSeconds() == 0 ? "+00:00" : offset.getId());
    }

    private static List<String> utcOffsets(String local) {
        Set<Integer> minutes = new TreeSet<>(Arrays.asList(345, 525, 765));
        IntStream.rangeClosed(-24, 28).forEach(half -> minutes.add(half * 30));
        List<String> labels = minutes.stream().map(m -> offsetLabel(ZoneOffset.ofTotalSeconds(m * 60)))
                .collect(Collectors.toCollection(ArrayList::new));
        if (!labels.contains(local)) {
            labels.add(local);
        }
        return labels;
    }

    private static List<String> timesOfDay() {
        return IntStream.range(0, 48).mapToObj(half -> LocalTime.of(half / 2, half % 2 * 30).toString()).toList();
    }

    private static List<String> daysOfWeek() {
        return Arrays.stream(DayOfWeek.values()).map(day -> day.getDisplayName(TextStyle.FULL, Locale.ENGLISH))
                .toList();
    }

    private static String freeListenerName(ModulePartNode rootNode, String base) {
        Set<String> taken = rootNode.members().stream()
                .filter(ListenerDeclarationNode.class::isInstance)
                .map(member -> ((ListenerDeclarationNode) member).variableName().text().strip())
                .collect(Collectors.toSet());
        String name = base;
        for (int i = 2; taken.contains(name); i++) {
            name = base + i;
        }
        return name;
    }

    // The choice form shows the description as the field's heading.
    private static Value choice(String label, Value... choices) {
        Value field = new Value.ValueBuilder()
                .metadata(label, label)
                .types(List.of(PropertyType.types(Value.FieldType.CHOICE)))
                .enabled(true)
                .editable(true)
                .value("")
                .build();
        field.setChoices(List.of(choices));
        return field;
    }

    private static Value form(String label, String description, boolean selected, Map<String, Value> fields) {
        return new Value.ValueBuilder()
                .metadata(label, description)
                .types(List.of(PropertyType.types(Value.FieldType.FORM)))
                .enabled(selected)
                .editable(true)
                .setProperties(new LinkedHashMap<>(fields))
                .build();
    }

    private static Value select(String label, String description, List<String> items, String value) {
        return new Value.ValueBuilder()
                .metadata(label, description)
                .types(List.of(PropertyType.types(Value.FieldType.SINGLE_SELECT)))
                .enabled(true)
                .editable(true)
                .optional(false)
                .value(value)
                .setItems(new ArrayList<>(items))
                .build();
    }

    private static Value number(String label, String description, String value) {
        return input(label, description, Value.FieldType.NUMBER, "int", value);
    }

    private static Value text(String label, String description, String value) {
        return input(label, description, Value.FieldType.TEXT, "string", value);
    }

    private static Value input(String label, String description, Value.FieldType type, String ballerinaType,
                               String value) {
        return new Value.ValueBuilder()
                .metadata(label, description)
                .types(List.of(PropertyType.types(type, ballerinaType)))
                .enabled(true)
                .editable(true)
                .optional(false)
                .value(value)
                .setValidations(List.of(new ValidationRule("common.validate.required")))
                .build();
    }

    private static Value advanced(Value field) {
        field.setAdvanced(true);
        return field;
    }

    @SuppressWarnings("unchecked")
    private static <V> Map<String, V> orderedMap(Object... entries) {
        Map<String, V> map = new LinkedHashMap<>();
        for (int i = 0; i < entries.length; i += 2) {
            map.put((String) entries[i], (V) entries[i + 1]);
        }
        return map;
    }
}
