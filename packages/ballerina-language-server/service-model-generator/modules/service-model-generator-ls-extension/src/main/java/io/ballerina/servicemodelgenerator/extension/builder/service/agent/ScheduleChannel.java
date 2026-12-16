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
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.projects.Project;
import io.ballerina.servicemodelgenerator.extension.connector.ModelResolutionException;
import io.ballerina.servicemodelgenerator.extension.connector.SchemaDrivenSourceGenerator;
import io.ballerina.servicemodelgenerator.extension.model.PropertyType;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.ValidationRule;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.model.context.AddServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.model.response.ModelResolutionError;
import io.ballerina.servicemodelgenerator.extension.util.Utils;
import io.ballerina.servicemodelgenerator.extension.validation.GenerationRefusedException;
import org.eclipse.lsp4j.TextEdit;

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
    static final String EDIT_LISTENER = "editListener";

    private static final String DEFAULT_INSTRUCTIONS = "Do the scheduled task and report the result.";
    private static final String DEFAULT_TIME = "09:00";
    static final LocalTime END_OF_DAY = LocalTime.of(23, 59);
    static final Map<String, Integer> UNIT_SECONDS = orderedMap("Minutes", 60, "Hours", 3600,
            "Days", 86400);
    static final Map<String, String> ERROR_POLICIES = orderedMap("Log and Keep Schedule",
            "LOG_AND_CONTINUE", "Log and Stop Schedule", "LOG_AND_TERMINATE");
    static final Map<String, String> WAITING_POLICIES = orderedMap("Skip This Run", "LOG_AND_IGNORE",
            "Wait for It", "WAIT");
    static final Map<String, String> BACKOFFS = orderedMap("Fixed", "FIXED", "Exponential", "EXPONENTIAL");

    private static final Map<String, String> DEFAULTS = Map.ofEntries(
            Map.entry(DAILY_TIME, DEFAULT_TIME), Map.entry(WEEKLY_DAY, "Monday"), Map.entry(WEEKLY_TIME, DEFAULT_TIME),
            Map.entry(INTERVAL, "15"), Map.entry(INTERVAL_UNIT, "Minutes"), Map.entry(END_DATE, ""),
            Map.entry(MAX_COUNT, "10"), Map.entry(ERROR_POLICY, "Log and Keep Schedule"),
            Map.entry(WAITING_POLICY, "Skip This Run"), Map.entry(RETRY_ATTEMPTS, "0"),
            Map.entry(RETRY_INTERVAL, "30"), Map.entry(RETRY_BACKOFF, "Fixed"));

    private static final String SERVICE_BLOCK = """
            service on {{listener}} {
                isolated function execute() returns error? {
                    {{run}}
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
        String editing = context.listenerName();
        boolean edit = editing != null && !editing.isBlank();
        Map<String, String> read = edit ? readListener(context.project(), editing) : Map.of();
        ServiceInitModel model = new ServiceInitModel("agent-schedule", "Schedule",
                "Run the agent at a fixed interval, starting at a set time.",
                context.orgName(), context.packageName(), MODULE_NAME, context.version(), "agent-schedule", "");
        if (edit) {
            model.addProperty(EDIT_LISTENER, hidden(editing));
        } else {
            model.addProperty(INSTRUCTIONS, AgentTriggerChannel.instructionsField("Query",
                    "Sent to the agent on each run.", DEFAULT_INSTRUCTIONS));
        }
        model.addProperty(REPEAT, repeatChoice(read));
        String offset = read.getOrDefault(UTC_OFFSET, offsetLabel(ZonedDateTime.now().getOffset()));
        model.addProperty(UTC_OFFSET, select("Time Zone", "The UTC offset that the time of day is in.",
                utcOffsets(offset), offset));
        model.addProperty(ENDS, choice("Ends",
                form("Never", "Runs until the integration stops.", !read.containsKey(END_DATE)
                        && !read.containsKey(MAX_COUNT), Map.of()),
                form("On Date", "Stops at the end of a date.", read.containsKey(END_DATE),
                        Map.of(END_DATE, text("End Date", "The last date, as YYYY-MM-DD.", value(read, END_DATE)))),
                form("After Runs", "Stops after a number of runs.", read.containsKey(MAX_COUNT),
                        Map.of(MAX_COUNT, number("Runs", "The number of runs.", value(read, MAX_COUNT))))));
        if (!edit && !AgentTriggerContext.DURABLE_KIND.equals(context.agentKind())) {
            model.addProperty(CONVERSATION, select("Conversation",
                    "Continue Previous Runs reuses one session, so the agent's memory carries over.",
                    List.of(NEW_EACH_RUN, CONTINUE_PREVIOUS_RUNS), NEW_EACH_RUN));
        }
        model.addProperty(ERROR_POLICY, advanced(select("If a Run Fails", "What the schedule does after a failed run.",
                List.copyOf(ERROR_POLICIES.keySet()), value(read, ERROR_POLICY))));
        model.addProperty(WAITING_POLICY, advanced(select("If the Previous Run Is Still Going",
                "What happens when a run is due before the previous one ends.",
                List.copyOf(WAITING_POLICIES.keySet()), value(read, WAITING_POLICY))));
        model.addProperty(RETRY_ATTEMPTS, advanced(number("Retry Attempts",
                "How many times a failed run is retried. 0 turns retries off.", value(read, RETRY_ATTEMPTS))));
        model.addProperty(RETRY_INTERVAL, advanced(number("Retry Interval", "Seconds between retries.",
                value(read, RETRY_INTERVAL))));
        model.addProperty(RETRY_BACKOFF, advanced(select("Retry Backoff", "How the retry interval grows.",
                List.copyOf(BACKOFFS.keySet()), value(read, RETRY_BACKOFF))));
        return Optional.of(model);
    }

    private static Value repeatChoice(Map<String, String> read) {
        boolean weekly = read.containsKey(WEEKLY_DAY);
        boolean interval = read.containsKey(INTERVAL);
        return choice("Repeat",
                form("Daily", "Every day at a set time.", !weekly && !interval,
                        Map.of(DAILY_TIME, timeSelect(value(read, DAILY_TIME)))),
                form("Weekly", "Once a week on a set day and time.", weekly, orderedMap(
                        WEEKLY_DAY, select("Day", "The day of the week.", daysOfWeek(), value(read, WEEKLY_DAY)),
                        WEEKLY_TIME, timeSelect(value(read, WEEKLY_TIME)))),
                form("Every Interval", "Repeats at a fixed interval, starting now.", interval, orderedMap(
                        INTERVAL, number("Every", "The number of units between runs.", value(read, INTERVAL)),
                        INTERVAL_UNIT, select("Unit", "The unit of the interval.",
                                List.copyOf(UNIT_SECONDS.keySet()), value(read, INTERVAL_UNIT)))));
    }

    private static Value timeSelect(String time) {
        List<String> times = new ArrayList<>(timesOfDay());
        if (!times.contains(time)) {
            times.add(time);
        }
        return select("At", "The time of day.", times, time);
    }

    private static String value(Map<String, String> read, String key) {
        return read.getOrDefault(key, DEFAULTS.get(key));
    }

    private static Map<String, String> readListener(Project project, String listenerName) {
        return ScheduleReader.find(project, listenerName)
                .flatMap(located -> ScheduleReader.read(located.declaration(), ZonedDateTime.now()))
                .orElseThrow(() -> new ModelResolutionException(new ModelResolutionError(
                        ModelResolutionError.SERVICE_NOT_FOUND,
                        "The listener " + listenerName + " has settings this form cannot show.",
                        ORG_NAME, MODULE_NAME, MODULE_NAME)));
    }

    @Override
    public Optional<Map<String, List<TextEdit>>> ownEdits(AddServiceInitModelContext context,
                                                           Map<String, String> formValues, AgentRunShape runShape) {
        String listenerName = formValues.get(EDIT_LISTENER);
        if (listenerName == null || listenerName.isBlank()) {
            return Optional.empty();
        }
        ScheduleReader.Located located = ScheduleReader.find(context.project(), listenerName)
                .orElseThrow(() -> new IllegalStateException("The listener " + listenerName + " no longer exists."));
        String type = located.declaration().typeDescriptor().map(Node::toSourceCode).orElse("").strip();
        String alias = type.contains(":") ? type.substring(0, type.indexOf(':')) : MODULE_NAME;
        Node initializer = located.declaration().initializer();
        TextEdit edit = new TextEdit(Utils.toRange(initializer.lineRange()), newTrigger(alias, formValues));
        return Optional.of(Map.of(located.path().toString(), List.of(edit)));
    }

    @Override
    public Optional<SchemaDrivenSourceGenerator.ResolvedListener> listener(ModulePartNode rootNode, String alias,
                                                                          Map<String, String> formValues) {
        String name = freeListenerName(rootNode, formValues.getOrDefault("agentName", "agent") + "Schedule");
        return Optional.of(new SchemaDrivenSourceGenerator.ResolvedListener(name, "listener " + alias
                + ":Listener " + name + " = " + newTrigger(alias, formValues) + ";"));
    }

    private static String newTrigger(String alias, Map<String, String> formValues) {
        String trigger = String.join("," + NEW_LINE + INDENT,
                triggerFields(alias, formValues, ZonedDateTime.now(offset(formValues))));
        return "new (trigger = {" + NEW_LINE + INDENT + trigger + NEW_LINE + "})";
    }

    @Override
    public String serviceBlock(AgentTriggerContext context) {
        String prompt = AgentPromptBuilder.promptExpression(context.formValue(INSTRUCTIONS), DEFAULT_INSTRUCTIONS,
                "", List.of());
        boolean continues = CONTINUE_PREVIOUS_RUNS.equals(context.formValue(CONVERSATION));
        String run = context.runAndLog(prompt, continues ? "\"" + context.listenerVarName() + "\"" : null);
        return context.fill(SERVICE_BLOCK).replace("{{run}}", run.replace("\n", NEW_LINE + INDENT + INDENT));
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
            fields.add("interval: " + intervalSeconds(values));
        }
        if (values.containsKey(END_DATE)) {
            fields.add("endTime: " + civil(endDate(values.get(END_DATE)).atTime(END_OF_DAY), offset));
        } else if (values.containsKey(MAX_COUNT)) {
            fields.add("maxCount: " + wholeNumber(values, MAX_COUNT, ENDS + ".choices.2." + MAX_COUNT, 1));
        }
        fields.add("taskPolicy: {errorPolicy: %s:%s, waitingPolicy: %s:%s}".formatted(
                alias, ERROR_POLICIES.get(value(values, ERROR_POLICY)),
                alias, WAITING_POLICIES.get(value(values, WAITING_POLICY))));
        long attempts = wholeNumber(values, RETRY_ATTEMPTS, RETRY_ATTEMPTS, 0);
        if (attempts > 0) {
            fields.add("retryConfig: {maxAttempts: %d, retryInterval: %d, backoffStrategy: %s:%s}".formatted(
                    attempts, wholeNumber(values, RETRY_INTERVAL, RETRY_INTERVAL, 1), alias,
                    BACKOFFS.get(value(values, RETRY_BACKOFF))));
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
        return LocalTime.parse(value(values, key).strip());
    }

    private static long intervalSeconds(Map<String, String> values) {
        try {
            BigDecimal seconds = new BigDecimal(value(values, INTERVAL).strip())
                    .multiply(BigDecimal.valueOf(UNIT_SECONDS.get(value(values, INTERVAL_UNIT))));
            if (seconds.signum() > 0) {
                return seconds.longValueExact();
            }
        } catch (NumberFormatException | ArithmeticException e) {
            // Refused below with the field's message.
        }
        throw new GenerationRefusedException(REPEAT + ".choices.2." + INTERVAL,
                "Enter a number greater than 0.");
    }

    private static long wholeNumber(Map<String, String> values, String key, String path, long min) {
        try {
            long number = new BigDecimal(value(values, key).strip()).longValueExact();
            if (number >= min) {
                return number;
            }
        } catch (NumberFormatException | ArithmeticException e) {
            // Refused below with the field's message.
        }
        throw new GenerationRefusedException(path, "Enter a whole number of %d or more.".formatted(min));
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

    static String offsetLabel(ZoneOffset offset) {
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
        return IntStream.range(0, 48).mapToObj(half -> LocalTime.MIDNIGHT.plusMinutes(half * 30L).toString()).toList();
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

    // The choice form shows the description as the field's heading and takes the value as the selected index.
    private static Value choice(String label, Value... choices) {
        int selected = IntStream.range(0, choices.length).filter(i -> choices[i].isEnabled()).findFirst().orElse(0);
        Value field = new Value.ValueBuilder()
                .metadata(label, label)
                .types(List.of(PropertyType.types(Value.FieldType.CHOICE)))
                .enabled(true)
                .editable(true)
                .value(String.valueOf(selected))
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

    private static Value hidden(String value) {
        return new Value.ValueBuilder().enabled(true).editable(false).setHidden(true).value(value).build();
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
