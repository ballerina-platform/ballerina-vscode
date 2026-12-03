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

import io.ballerina.compiler.syntax.tree.ExplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.FunctionArgumentNode;
import io.ballerina.compiler.syntax.tree.ImplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ListenerDeclarationNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.NamedArgumentNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.ParenthesizedArgList;
import io.ballerina.compiler.syntax.tree.SeparatedNodeList;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.projects.Document;
import io.ballerina.projects.DocumentId;
import io.ballerina.projects.Module;
import io.ballerina.projects.Project;

import java.math.BigDecimal;
import java.nio.file.Path;
import java.time.DateTimeException;
import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.TextStyle;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Reads a schedule's {@code task:Listener} back into the values of {@link ScheduleChannel}'s form.
 *
 * @since 1.9.0
 */
final class ScheduleReader {

    private static final String TRIGGER = "trigger";
    private static final long DAY = ScheduleChannel.UNIT_SECONDS.get("Days");
    private static final LocalTime END_OF_DAY = ScheduleChannel.END_OF_DAY;
    private static final Set<String> TRIGGER_FIELDS = Set.of("interval", "startTime", "endTime", "maxCount",
            "taskPolicy", "retryConfig");
    private static final Set<String> POLICY_FIELDS = Set.of("errorPolicy", "waitingPolicy");
    private static final Set<String> RETRY_FIELDS = Set.of("maxAttempts", "retryInterval", "backoffStrategy");
    private static final Set<String> CIVIL_FIELDS = Set.of("year", "month", "day", "hour", "minute", "second",
            "utcOffset");
    private static final Set<String> OFFSET_FIELDS = Set.of("hours", "minutes");

    record Located(Path path, ListenerDeclarationNode declaration) {
    }

    private ScheduleReader() {
    }

    static Optional<Located> find(Project project, String listenerName) {
        Module module = project.currentPackage().getDefaultModule();
        for (DocumentId id : module.documentIds()) {
            Document document = module.document(id);
            ModulePartNode root = (ModulePartNode) document.syntaxTree().rootNode();
            Optional<ListenerDeclarationNode> declaration = root.members().stream()
                    .filter(ListenerDeclarationNode.class::isInstance)
                    .map(ListenerDeclarationNode.class::cast)
                    .filter(node -> node.variableName().text().strip().equals(listenerName))
                    .findFirst();
            if (declaration.isPresent()) {
                return Optional.of(new Located(project.documentPath(id).orElseThrow(), declaration.get()));
            }
        }
        return Optional.empty();
    }

    /** The form values for a listener the form can show whole, or empty when it holds anything else. */
    static Optional<Map<String, String>> read(ListenerDeclarationNode declaration, ZonedDateTime now) {
        try {
            return triggerRecord(declaration.initializer()).map(trigger -> formValues(trigger, now));
        } catch (IllegalArgumentException | ArithmeticException | DateTimeException e) {
            return Optional.empty();
        }
    }

    private static Map<String, String> formValues(Map<String, ExpressionNode> trigger, ZonedDateTime now) {
        if (!trigger.containsKey("interval")) {
            throw new IllegalArgumentException("no interval");
        }
        Map<String, String> values = new HashMap<>();
        readRepeat(trigger, values, now);
        readEnds(trigger, values);
        readPolicies(trigger, values);
        return values;
    }

    private static void readRepeat(Map<String, ExpressionNode> trigger, Map<String, String> values,
                                   ZonedDateTime now) {
        long interval = number(trigger.get("interval")).longValueExact();
        ExpressionNode start = trigger.get("startTime");
        if (start == null) {
            readInterval(interval, values);
            return;
        }
        Civil civil = civil(start);
        if (interval != DAY && interval != DAY * 7) {
            throw new IllegalArgumentException("a start time on a custom interval");
        }
        DayOfWeek day = interval == DAY ? null : civil.at().getDayOfWeek();
        // Saving starts from the next run, so a later first run must not open here.
        LocalDateTime next = ScheduleChannel.nextStart(civil.at().toLocalTime(), day,
                now.withZoneSameInstant(civil.offset()));
        if (civil.at().isAfter(next)) {
            throw new IllegalArgumentException("a first run after the next one");
        }
        values.put(ScheduleChannel.UTC_OFFSET, ScheduleChannel.offsetLabel(civil.offset()));
        String time = civil.at().toLocalTime().toString();
        if (day == null) {
            values.put(ScheduleChannel.DAILY_TIME, time);
        } else {
            values.put(ScheduleChannel.WEEKLY_DAY, day.getDisplayName(TextStyle.FULL, Locale.ENGLISH));
            values.put(ScheduleChannel.WEEKLY_TIME, time);
        }
    }

    private static void readInterval(long seconds, Map<String, String> values) {
        Map.Entry<String, Integer> unit = ScheduleChannel.UNIT_SECONDS.entrySet().stream()
                .filter(entry -> seconds > 0 && seconds % entry.getValue() == 0)
                .reduce((smaller, larger) -> larger)
                .orElseThrow(() -> new IllegalArgumentException("an interval in seconds"));
        values.put(ScheduleChannel.INTERVAL, String.valueOf(seconds / unit.getValue()));
        values.put(ScheduleChannel.INTERVAL_UNIT, unit.getKey());
    }

    private static void readEnds(Map<String, ExpressionNode> trigger, Map<String, String> values) {
        ExpressionNode end = trigger.get("endTime");
        ExpressionNode maxCount = trigger.get("maxCount");
        if (end != null && maxCount != null) {
            throw new IllegalArgumentException("both an end time and a run count");
        }
        if (end != null) {
            Civil civil = civil(end);
            String offset = ScheduleChannel.offsetLabel(civil.offset());
            if (!civil.at().toLocalTime().equals(END_OF_DAY)
                    || !offset.equals(values.getOrDefault(ScheduleChannel.UTC_OFFSET, offset))) {
                throw new IllegalArgumentException("an end time other than the end of the day");
            }
            values.put(ScheduleChannel.UTC_OFFSET, offset);
            values.put(ScheduleChannel.END_DATE, civil.at().toLocalDate().toString());
        } else if (maxCount != null) {
            values.put(ScheduleChannel.MAX_COUNT, number(maxCount).toPlainString());
        }
    }

    private static void readPolicies(Map<String, ExpressionNode> trigger, Map<String, String> values) {
        Optional.ofNullable(trigger.get("taskPolicy")).map(p -> record(p, POLICY_FIELDS)).ifPresent(policy -> {
            Optional.ofNullable(policy.get("errorPolicy")).ifPresent(p -> values.put(ScheduleChannel.ERROR_POLICY,
                    label(ScheduleChannel.ERROR_POLICIES, p)));
            Optional.ofNullable(policy.get("waitingPolicy")).ifPresent(p -> values.put(
                    ScheduleChannel.WAITING_POLICY, label(ScheduleChannel.WAITING_POLICIES, p)));
        });
        Optional.ofNullable(trigger.get("retryConfig")).map(r -> record(r, RETRY_FIELDS)).ifPresent(retry -> {
            values.put(ScheduleChannel.RETRY_ATTEMPTS, number(retry.get("maxAttempts")).toPlainString());
            values.put(ScheduleChannel.RETRY_INTERVAL, number(retry.get("retryInterval")).toPlainString());
            Optional.ofNullable(retry.get("backoffStrategy")).ifPresent(b -> values.put(
                    ScheduleChannel.RETRY_BACKOFF, label(ScheduleChannel.BACKOFFS, b)));
        });
    }

    private record Civil(LocalDateTime at, ZoneOffset offset) {
    }

    // Saving rewrites the whole record, so a field the form cannot hold (seconds, no offset) must refuse it.
    private static Civil civil(ExpressionNode expression) {
        Map<String, ExpressionNode> fields = record(expression, CIVIL_FIELDS);
        if (fields.containsKey("second") && number(fields.get("second")).signum() != 0) {
            throw new IllegalArgumentException("seconds in a start time");
        }
        LocalDateTime at = LocalDateTime.of(integer(fields, "year"), integer(fields, "month"),
                integer(fields, "day"), integer(fields, "hour"), integer(fields, "minute"));
        Map<String, ExpressionNode> offset = record(fields.get("utcOffset"), OFFSET_FIELDS);
        int seconds = integer(offset, "hours") * 3600
                + (offset.containsKey("minutes") ? integer(offset, "minutes") * 60 : 0);
        return new Civil(at, ZoneOffset.ofTotalSeconds(seconds));
    }

    private static String label(Map<String, String> labels, ExpressionNode expression) {
        String text = expression.toSourceCode().strip();
        String member = text.substring(text.lastIndexOf(':') + 1);
        return labels.entrySet().stream().filter(entry -> entry.getValue().equals(member))
                .map(Map.Entry::getKey).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("unknown policy " + member));
    }

    private static int integer(Map<String, ExpressionNode> fields, String key) {
        ExpressionNode value = fields.get(key);
        if (value == null) {
            throw new IllegalArgumentException("missing " + key);
        }
        return number(value).intValueExact();
    }

    private static BigDecimal number(ExpressionNode expression) {
        if (expression == null) {
            throw new IllegalArgumentException("missing number");
        }
        try {
            return new BigDecimal(expression.toSourceCode().replaceAll("\\s", ""));
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("not a number literal", e);
        }
    }

    private static Optional<Map<String, ExpressionNode>> triggerRecord(Node initializer) {
        Optional<ParenthesizedArgList> args = Optional.empty();
        if (initializer instanceof ImplicitNewExpressionNode implicit) {
            args = implicit.parenthesizedArgList();
        } else if (initializer instanceof ExplicitNewExpressionNode explicit) {
            args = Optional.of(explicit.parenthesizedArgList());
        }
        List<FunctionArgumentNode> arguments = args.map(list -> list.arguments().stream().toList())
                .orElse(List.of());
        if (arguments.size() != 1 || !(arguments.getFirst() instanceof NamedArgumentNode named)
                || !TRIGGER.equals(named.argumentName().name().text())) {
            return Optional.empty();
        }
        return Optional.of(record(named.expression(), TRIGGER_FIELDS));
    }

    private static Map<String, ExpressionNode> record(ExpressionNode expression, Set<String> allowed) {
        if (!(expression instanceof MappingConstructorExpressionNode mapping)) {
            throw new IllegalArgumentException("not a record literal");
        }
        SeparatedNodeList<MappingFieldNode> fields = mapping.fields();
        Map<String, ExpressionNode> byName = new HashMap<>();
        for (MappingFieldNode field : fields) {
            if (!(field instanceof SpecificFieldNode specific) || specific.valueExpr().isEmpty()) {
                throw new IllegalArgumentException("not a plain field");
            }
            byName.put(specific.fieldName().toSourceCode().strip(), specific.valueExpr().get());
        }
        if (!allowed.containsAll(byName.keySet())) {
            throw new IllegalArgumentException("fields the form cannot hold");
        }
        return byName;
    }
}
