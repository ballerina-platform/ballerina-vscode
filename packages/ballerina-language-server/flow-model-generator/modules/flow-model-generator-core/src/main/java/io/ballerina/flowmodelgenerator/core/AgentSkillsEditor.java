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

package io.ballerina.flowmodelgenerator.core;

import io.ballerina.compiler.syntax.tree.AssignmentStatementNode;
import io.ballerina.compiler.syntax.tree.BasicLiteralNode;
import io.ballerina.compiler.syntax.tree.CaptureBindingPatternNode;
import io.ballerina.compiler.syntax.tree.CheckExpressionNode;
import io.ballerina.compiler.syntax.tree.ExplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.FunctionArgumentNode;
import io.ballerina.compiler.syntax.tree.ImplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.ModuleVariableDeclarationNode;
import io.ballerina.compiler.syntax.tree.NamedArgumentNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NodeVisitor;
import io.ballerina.compiler.syntax.tree.ParenthesizedArgList;
import io.ballerina.compiler.syntax.tree.PositionalArgumentNode;
import io.ballerina.compiler.syntax.tree.SeparatedNodeList;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.compiler.syntax.tree.SpreadFieldNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.compiler.syntax.tree.Token;
import io.ballerina.compiler.syntax.tree.TypedBindingPatternNode;
import io.ballerina.compiler.syntax.tree.VariableDeclarationNode;
import io.ballerina.flowmodelgenerator.core.AgentSkills.Kind;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.LineRange;
import io.ballerina.tools.text.TextDocument;
import io.ballerina.tools.text.TextDocuments;
import org.eclipse.lsp4j.Position;
import org.eclipse.lsp4j.Range;
import org.eclipse.lsp4j.TextEdit;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * Edits an agent's {@code skills} list through the syntax tree: adds entries for skill folders and removes one entry,
 * returning text edits for only the part that changes, so the comments and formatting around it are kept.
 *
 * <p>The agent is the {@code new} expression a variable declaration or an assignment (such as {@code self.agent =
 * check new (...)} in a class) gives it. A {@code skills} value that isn't a list, such as {@code skills = mySkills},
 * is the user's code and is never rewritten.
 *
 * @since 1.9.0
 */
public final class AgentSkillsEditor {

    private static final String RESOURCE_PATH_FIELD = "resourcePath";
    private static final String PATH_FIELD = "path";
    private static final String COMMENT = "//";

    private AgentSkillsEditor() {
    }

    /**
     * A skill folder to add: a packaged folder, under {@code resources/}, or a local one.
     *
     * @param kind {@link Kind#PACKAGED_SKILL_SOURCE} or {@link Kind#LOCAL_SKILL_SOURCE}
     * @param path the folder, relative to {@code resources/} for a packaged one
     */
    public record NewEntry(Kind kind, String path) {
    }

    /**
     * The entry to remove, as the agent's skills were read: by its kind and path when it names a folder, else by its
     * source text.
     *
     * @param kind   the entry's kind
     * @param path   the folder it names, if any
     * @param source the entry's source text
     */
    public record RemovedEntry(Kind kind, String path, String source) {
    }

    /**
     * The edits, and where the agent's declaration is once they are applied.
     *
     * @param edits      the text edits, empty when nothing changes
     * @param agentRange the declaration's range after the edits
     */
    public record Result(List<TextEdit> edits, LineRange agentRange) {
    }

    /**
     * The text edits that add {@code add} to the agent's skills and remove {@code remove} from them.
     *
     * @param tree       the agent's file
     * @param agentName  the agent's variable, such as {@code supportAgent} or {@code self.agent}
     * @param agentRange where the designer last saw the agent; may be out of date or {@code null}
     * @param add        the folders to add; those the agent has already are skipped
     * @param remove     the entry to remove, or {@code null}
     * @return the edits and the agent's range after them
     * @throws IllegalStateException when the agent can't be found or its skills aren't a list
     */
    public static Result edit(SyntaxTree tree, String agentName, LineRange agentRange, List<NewEntry> add,
                              RemovedEntry remove) {
        AgentSite site = findAgent(tree, agentName, agentRange);
        Edits edits = new Edits(tree);
        Optional<ExpressionNode> skillsValue = skillsValue(site.args());
        ListConstructorExpressionNode list = skillsValue.map(AgentSkillsEditor::skillsList).orElse(null);
        if (remove != null) {
            if (list == null) {
                throw new IllegalStateException("This agent has no skills to remove");
            }
            removeEntry(edits, list, remove);
        }
        List<String> entries = newEntries(list, add);
        if (!entries.isEmpty()) {
            String newList = "[" + String.join(", ", entries) + "]";
            Optional<MappingConstructorExpressionNode> config = configRecord(site.args());
            if (list != null) {
                insert(edits, list.openBracket(), list.expressions(), list.closeBracket(), entries);
            } else if (config.isPresent()) {
                // A record-configured agent takes its skills in the record: skills = beside it won't compile.
                MappingConstructorExpressionNode mapping = config.get();
                insert(edits, mapping.openBrace(), mapping.fields(), mapping.closeBrace(),
                        List.of(AgentSkills.FIELD_SKILLS + ": " + newList));
            } else if (site.args() != null) {
                insert(edits, site.args().openParenToken(), site.args().arguments(), site.args().closeParenToken(),
                        List.of(AgentSkills.FIELD_SKILLS + " = " + newList));
            } else {
                edits.insert(site.newExpression().textRange().endOffset(),
                        " (" + AgentSkills.FIELD_SKILLS + " = [" + String.join(", ", entries) + "])");
            }
        }
        Node declaration = site.site();
        return new Result(edits.list(), edits.rangeAfter(declaration.textRange().startOffset(),
                declaration.textRange().endOffset(), declaration.lineRange().fileName()));
    }

    /**
     * The text edits of {@link #edit}.
     *
     * @param tree       the agent's file
     * @param agentName  the agent's variable
     * @param agentRange where the designer last saw the agent; may be out of date or {@code null}
     * @param add        the folders to add
     * @param remove     the entry to remove, or {@code null}
     * @return the edits, empty when nothing changes
     */
    public static List<TextEdit> edits(SyntaxTree tree, String agentName, LineRange agentRange, List<NewEntry> add,
                                       RemovedEntry remove) {
        return edit(tree, agentName, agentRange, add, remove).edits();
    }

    /** The source of a new entry, such as {@code {resourcePath: "app/agent/skills/faq"}}. */
    static String entrySource(NewEntry entry) {
        String field = entry.kind() == Kind.PACKAGED_SKILL_SOURCE ? RESOURCE_PATH_FIELD : PATH_FIELD;
        return "{" + field + ": " + stringLiteral(entry.path()) + "}";
    }

    /**
     * A Ballerina string literal for {@code text}. Not Java's or JSON's escapes: Ballerina writes a code point as
     * {@code \\u{1F}}, and a control character, or a line or paragraph separator, is escaped so the literal stays
     * on one line and reads back the same.
     */
    static String stringLiteral(String text) {
        StringBuilder literal = new StringBuilder("\"");
        text.codePoints().forEach(cp -> {
            switch (cp) {
                case '\\' -> literal.append("\\\\");
                case '"' -> literal.append("\\\"");
                case '\n' -> literal.append("\\n");
                case '\r' -> literal.append("\\r");
                case '\t' -> literal.append("\\t");
                default -> {
                    if (cp < 0x20 || cp == 0x7f || cp == 0x2028 || cp == 0x2029) {
                        literal.append("\\u{").append(Integer.toHexString(cp).toUpperCase(Locale.ROOT)).append('}');
                    } else {
                        literal.appendCodePoint(cp);
                    }
                }
            }
        });
        return literal.append('"').toString();
    }

    private record AgentSite(String name, ExpressionNode newExpression, ParenthesizedArgList args, Node site) {
    }

    private static AgentSite findAgent(SyntaxTree tree, String agentName, LineRange agentRange) {
        List<AgentSite> sites = new ArrayList<>();
        tree.rootNode().accept(new NodeVisitor() {
            @Override
            public void visit(ModuleVariableDeclarationNode node) {
                node.initializer().ifPresent(init -> add(bindingName(node.typedBindingPattern()), init, node));
                super.visit(node);
            }

            @Override
            public void visit(VariableDeclarationNode node) {
                node.initializer().ifPresent(init -> add(bindingName(node.typedBindingPattern()), init, node));
                super.visit(node);
            }

            @Override
            public void visit(AssignmentStatementNode node) {
                add(node.varRef().toSourceCode().strip(), node.expression(), node);
                super.visit(node);
            }

            private void add(String name, ExpressionNode init, Node site) {
                ExpressionNode expr = init instanceof CheckExpressionNode check ? check.expression() : init;
                if (name == null || !(name.equals(agentName) || name.equals("self." + agentName))) {
                    return;
                }
                if (expr instanceof ImplicitNewExpressionNode implicit) {
                    sites.add(new AgentSite(name, implicit, implicit.parenthesizedArgList().orElse(null), site));
                } else if (expr instanceof ExplicitNewExpressionNode explicit) {
                    sites.add(new AgentSite(name, explicit, explicit.parenthesizedArgList(), site));
                }
            }
        });
        if (agentRange != null) {
            for (AgentSite site : sites) {
                if (contains(site.site().lineRange(), agentRange.startLine())) {
                    return site;
                }
            }
        }
        // The range is from when the designer last read the agent; an edit since may have moved it.
        if (sites.size() == 1) {
            return sites.get(0);
        }
        throw new IllegalStateException(sites.isEmpty()
                ? "Couldn't find the agent " + agentName + " in its file. Reopen the agent and try again."
                : "More than one agent is named " + agentName + " in its file. Reopen the agent and try again.");
    }

    private static String bindingName(TypedBindingPatternNode pattern) {
        return pattern.bindingPattern() instanceof CaptureBindingPatternNode capture
                ? capture.variableName().text() : null;
    }

    private static boolean contains(LineRange range, LinePosition position) {
        int line = position.line();
        return line >= range.startLine().line() && line <= range.endLine().line();
    }

    /**
     * The agent's {@code skills} value: a {@code skills = ...} argument, or the {@code skills} field of the record the
     * agent is configured with, {@code new ({model: m, skills: [...]})}.
     *
     * @param args the {@code new} expression's arguments, or {@code null}
     * @return the value as written
     * @throws IllegalStateException when the agent is configured by a value the designer can't read, such as a
     *                               variable holding the record
     */
    public static Optional<ExpressionNode> skillsValue(ParenthesizedArgList args) {
        if (args == null) {
            return Optional.empty();
        }
        for (FunctionArgumentNode arg : args.arguments()) {
            if (arg instanceof NamedArgumentNode named
                    && named.argumentName().name().text().equals(AgentSkills.FIELD_SKILLS)) {
                return Optional.of(named.expression());
            }
        }
        return configRecord(args).flatMap(AgentSkillsEditor::skillsField);
    }

    /**
     * The record an agent is configured with, written in place. Any other positional argument, such as a variable
     * holding the record, may set skills the designer can't see, so the agent's skills can't be edited.
     */
    private static Optional<MappingConstructorExpressionNode> configRecord(ParenthesizedArgList args) {
        if (args == null) {
            return Optional.empty();
        }
        for (FunctionArgumentNode arg : args.arguments()) {
            if (arg instanceof PositionalArgumentNode positional) {
                if (positional.expression() instanceof MappingConstructorExpressionNode mapping) {
                    return Optional.of(mapping);
                }
                throw new IllegalStateException("This agent is configured in code ("
                        + positional.expression().toSourceCode().strip() + "), so the designer can't change its "
                        + "skills. Edit the skills in code.");
            }
        }
        return Optional.empty();
    }

    private static Optional<ExpressionNode> skillsField(MappingConstructorExpressionNode mapping) {
        for (MappingFieldNode field : mapping.fields()) {
            if (field instanceof SpecificFieldNode specific && specific.valueExpr().isPresent()
                    && fieldName(specific).equals(AgentSkills.FIELD_SKILLS)) {
                return specific.valueExpr();
            }
            if (field instanceof SpreadFieldNode) {
                // {...base}: the record's skills may come from the spread.
                throw new IllegalStateException("This agent's configuration spreads another record ("
                        + field.toSourceCode().strip() + "), so the designer can't change its skills. "
                        + "Edit the skills in code.");
            }
        }
        return Optional.empty();
    }

    private static String fieldName(SpecificFieldNode field) {
        String name = field.fieldName().toSourceCode().strip();
        return name.length() >= 2 && name.startsWith("\"") && name.endsWith("\"")
                ? name.substring(1, name.length() - 1) : name.replaceFirst("^'", "");
    }

    private static ListConstructorExpressionNode skillsList(ExpressionNode value) {
        if (value instanceof ListConstructorExpressionNode list) {
            return list;
        }
        throw new IllegalStateException("This agent's skills are set in code (skills = "
                + value.toSourceCode().strip() + "), so the designer can't change them. Edit the skills in code.");
    }

    /** The sources of the entries to add: those the agent doesn't have yet, each once. */
    private static List<String> newEntries(ListConstructorExpressionNode list, List<NewEntry> add) {
        Set<String> known = new LinkedHashSet<>();
        if (list != null) {
            for (Node element : list.expressions()) {
                folderOf(element).ifPresent(known::add);
            }
        }
        List<String> entries = new ArrayList<>();
        for (NewEntry entry : add == null ? List.<NewEntry>of() : add) {
            if (entry == null || entry.path() == null || entry.path().isBlank()
                    || (entry.kind() != Kind.PACKAGED_SKILL_SOURCE && entry.kind() != Kind.LOCAL_SKILL_SOURCE)) {
                throw new IllegalArgumentException("A skill to add needs a packaged or local folder");
            }
            if (known.add(entry.kind() + ":" + entry.path())) {
                entries.add(entrySource(entry));
            }
        }
        return entries;
    }

    /** {@code PACKAGED_SKILL_SOURCE:<path>} for an entry that names a folder with a string literal. */
    private static Optional<String> folderOf(Node element) {
        Node entry = element instanceof CheckExpressionNode check ? check.expression() : element;
        if (!(entry instanceof MappingConstructorExpressionNode mapping)) {
            return Optional.empty();
        }
        for (MappingFieldNode field : mapping.fields()) {
            if (field instanceof SpecificFieldNode specific && specific.valueExpr().isPresent()
                    && specific.valueExpr().get() instanceof BasicLiteralNode literal
                    && literal.kind() == SyntaxKind.STRING_LITERAL) {
                String name = specific.fieldName().toSourceCode().strip();
                String value = AgentSkills.stringLiteral(literal);
                if (value != null && name.equals(RESOURCE_PATH_FIELD)) {
                    return Optional.of(Kind.PACKAGED_SKILL_SOURCE + ":" + value);
                }
                if (value != null && name.equals(PATH_FIELD)) {
                    return Optional.of(Kind.LOCAL_SKILL_SOURCE + ":" + value);
                }
            }
        }
        return Optional.empty();
    }

    /**
     * Inserts items after the last element of a separated list between {@code open} and {@code close}. A list written
     * one element per line gets one per line, after any comment on the last line; a list on one line stays on one.
     */
    private static void insert(Edits edits, Token open, SeparatedNodeList<? extends Node> list, Token close,
                               List<String> items) {
        String text = edits.text();
        if (list.isEmpty()) {
            edits.insert(open.textRange().endOffset(), String.join(", ", items));
            return;
        }
        Node last = list.get(list.size() - 1);
        int lastEnd = last.textRange().endOffset();
        boolean multiLine = text.substring(open.textRange().endOffset(), list.get(0).textRange().startOffset())
                .contains("\n");
        if (!multiLine) {
            edits.insert(lastEnd, ", " + String.join(", ", items));
            return;
        }
        String indent = indentOf(text, last.textRange().startOffset());
        String lines = String.join(",\n" + indent, items);
        int lineEnd = text.indexOf('\n', lastEnd);
        if (lineEnd < 0 || lineEnd > close.textRange().startOffset()
                || !text.substring(lastEnd, lineEnd).contains(COMMENT)) {
            edits.insert(lastEnd, ",\n" + indent + lines);
            return;
        }
        // The comma goes right after the element, so a comment that ends its line stays a comment.
        edits.insert(lastEnd, ",");
        edits.insert(lineEnd, "\n" + indent + lines);
    }

    private static String indentOf(String text, int offset) {
        int lineStart = text.lastIndexOf('\n', offset - 1) + 1;
        String before = text.substring(lineStart, offset);
        return before.isBlank() ? before : "    ";
    }

    private static void removeEntry(Edits edits, ListConstructorExpressionNode list, RemovedEntry remove) {
        SeparatedNodeList<Node> elements = list.expressions();
        int index = -1;
        for (int i = 0; i < elements.size(); i++) {
            if (matches(elements.get(i), remove, edits.text())) {
                index = i;
                break;
            }
        }
        if (index < 0) {
            throw new IllegalStateException("The skill is no longer in the agent's code. Reopen the agent to see its"
                    + " current skills.");
        }
        String text = edits.text();
        Node element = elements.get(index);
        if (elements.size() == 1) {
            int innerStart = list.openBracket().textRange().endOffset();
            int innerEnd = list.closeBracket().textRange().startOffset();
            String rest = text.substring(innerStart, element.textRange().startOffset())
                    + text.substring(element.textRange().endOffset(), innerEnd);
            if (rest.contains(COMMENT)) {
                edits.delete(element.textRange().startOffset(), element.textRange().endOffset());
            } else {
                edits.delete(innerStart, innerEnd);
            }
            return;
        }
        if (index < elements.size() - 1) {
            // With the comma after it and whatever ends its line; the line itself goes when the element starts it.
            Token comma = elements.getSeparator(index);
            int start = element.textRange().startOffset();
            int end = comma.textRangeWithMinutiae().endOffset();
            int lineStart = text.lastIndexOf('\n', start - 1) + 1;
            if (end > 0 && text.charAt(end - 1) == '\n' && text.substring(lineStart, start).isBlank()) {
                start = lineStart;
            }
            edits.delete(start, end);
            return;
        }
        // The last element: with the comma before it, unless a comment follows that comma, which stays.
        Token comma = elements.getSeparator(index - 1);
        String afterComma = text.substring(comma.textRange().endOffset(), comma.textRangeWithMinutiae().endOffset());
        if (afterComma.contains(COMMENT)) {
            edits.delete(comma.textRange().startOffset(), comma.textRange().endOffset());
            edits.delete(element.textRangeWithMinutiae().startOffset(), element.textRangeWithMinutiae().endOffset());
        } else {
            edits.delete(comma.textRange().startOffset(), element.textRange().endOffset());
        }
    }

    private static boolean matches(Node element, RemovedEntry remove, String text) {
        if (remove.path() != null && remove.kind() != null) {
            Optional<String> folder = folderOf(element);
            if (folder.isPresent()) {
                return folder.get().equals(remove.kind() + ":" + remove.path());
            }
        }
        if (remove.source() == null) {
            return false;
        }
        String source = text.substring(element.textRange().startOffset(), element.textRange().endOffset());
        return withoutSpaces(source).equals(withoutSpaces(remove.source()));
    }

    /** The text without whitespace outside string literals, so spacing doesn't make two entries differ. */
    static String withoutSpaces(String text) {
        StringBuilder out = new StringBuilder();
        char quote = 0;
        for (int i = 0; i < text.length(); i++) {
            char ch = text.charAt(i);
            if (quote != 0) {
                out.append(ch);
                if (ch == '\\' && i + 1 < text.length()) {
                    out.append(text.charAt(++i));
                } else if (ch == quote) {
                    quote = 0;
                }
            } else if (ch == '"' || ch == '`') {
                quote = ch;
                out.append(ch);
            } else if (!Character.isWhitespace(ch)) {
                out.append(ch);
            }
        }
        return out.toString();
    }

    /** Edits on one document, as offsets until they are turned into ranges. */
    private static final class Edits {
        private final TextDocument document;
        private final String text;
        private final List<TextEdit> edits = new ArrayList<>();
        private final List<int[]> spans = new ArrayList<>();
        private final List<String> texts = new ArrayList<>();

        Edits(SyntaxTree tree) {
            this.document = tree.textDocument();
            this.text = tree.rootNode().toSourceCode();
        }

        String text() {
            return text;
        }

        void insert(int offset, String newText) {
            Position position = position(offset);
            edits.add(new TextEdit(new Range(position, position), newText));
            spans.add(new int[]{offset, offset});
            texts.add(newText);
        }

        void delete(int start, int end) {
            edits.add(new TextEdit(new Range(position(start), position(end)), ""));
            spans.add(new int[]{start, end});
            texts.add("");
        }

        /** Where the text from {@code start} to {@code end} is once the edits are applied. */
        LineRange rangeAfter(int start, int end, String fileName) {
            StringBuilder edited = new StringBuilder(text);
            int newStart = start;
            int newEnd = end;
            List<Integer> order = new ArrayList<>();
            for (int i = 0; i < spans.size(); i++) {
                order.add(i);
            }
            // From the end, so each edit's offsets still point into the text it was made for.
            order.sort((a, b) -> spans.get(b)[0] != spans.get(a)[0]
                    ? Integer.compare(spans.get(b)[0], spans.get(a)[0]) : Integer.compare(b, a));
            for (int i : order) {
                int[] span = spans.get(i);
                edited.replace(span[0], span[1], texts.get(i));
                int change = texts.get(i).length() - (span[1] - span[0]);
                if (span[0] < start) {
                    newStart += change;
                }
                if (span[0] <= end) {
                    newEnd += change;
                }
            }
            TextDocument after = TextDocuments.from(edited.toString());
            return LineRange.from(fileName, after.linePositionFrom(newStart), after.linePositionFrom(newEnd));
        }

        private Position position(int offset) {
            LinePosition position = document.linePositionFrom(offset);
            return new Position(position.line(), position.offset());
        }

        List<TextEdit> list() {
            return edits;
        }
    }
}
