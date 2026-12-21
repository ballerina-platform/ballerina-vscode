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

package io.ballerina.flowmodelgenerator.core.utils;

import io.ballerina.compiler.syntax.tree.ExplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.ImplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.Minutiae;
import io.ballerina.compiler.syntax.tree.MinutiaeList;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.NamedArgumentNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NodeParser;
import io.ballerina.compiler.syntax.tree.NonTerminalNode;
import io.ballerina.compiler.syntax.tree.ParenthesizedArgList;
import io.ballerina.compiler.syntax.tree.PositionalArgumentNode;
import io.ballerina.compiler.syntax.tree.RestArgumentNode;
import io.ballerina.compiler.syntax.tree.SeparatedNodeList;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.compiler.syntax.tree.Token;
import io.ballerina.flowmodelgenerator.core.UserFacingException;
import io.ballerina.tools.text.TextDocuments;
import io.ballerina.tools.text.TextRange;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.StreamSupport;

/**
 * Edits the {@code tools} or {@code skills} list an agent is declared with, changing only the text of the entry that
 * is added or removed. Everything else in the file, comments and layout included, stays as the user wrote it.
 *
 * <p>Only a list literal can be edited. A list held in a variable, or built by an expression, is refused rather than
 * replaced.
 *
 * @since 1.0.0
 */
public final class AgentListEditor {

    private static final String INDENT = "    ";
    // What may follow an entry on its last line: its comma and a comment.
    private static final Pattern LINE_REST = Pattern.compile("^[ \\t]*,?[ \\t]*(//[^\\r\\n]*)?(?=\\r?\\n|$)");
    // What may come before an entry that has its line to itself: indentation, and the comma when commas lead lines.
    private static final Pattern LINE_LEAD = Pattern.compile("[ \\t]*,?[ \\t]*");
    private static final Pattern TRAILING_COMMENT = Pattern.compile("^(?:[ \\t]*,)?([ \\t]*//[^\\r\\n]*)");

    private AgentListEditor() {
    }

    /**
     * A replacement of a part of the source.
     *
     * @param start the offset the replaced part starts at
     * @param end   the offset the replaced part ends before
     * @param text  the text that takes its place
     */
    public record Splice(int start, int end, String text) {
    }

    // The brackets and entries of a list, an argument list or a mapping.
    private record Items(Token open, List<? extends Node> nodes, List<Token> separators, Token close) {
    }

    /**
     * Adds entries to and removes entries from an agent's list. An entry already in the list is not added again, and
     * removing one that is not there changes nothing.
     *
     * @param source source of the file that declares the agent
     * @param start  offset the agent's declaration starts at; where it ends is read from the source, since an
     *               earlier edit of the list moves it
     * @param field  the agent's list argument, {@code tools} or {@code skills}
     * @param add    entries to add, as source
     * @param remove entries to remove, as source
     * @return the one part of the source that changes, empty when nothing does
     * @throws UserFacingException when the declaration is not found, or its list cannot be edited
     */
    public static Optional<Splice> edit(String source, int start, String field, List<String> add,
                                        List<String> remove) {
        String text = source;
        for (String entry : remove) {
            while (true) {
                String updated = removeFromAgent(text, start, field, entry);
                if (updated.equals(text)) {
                    break;
                }
                text = updated;
            }
        }
        for (String entry : add) {
            text = addToAgent(text, start, field, entry.strip());
        }
        if (text.equals(source)) {
            return Optional.empty();
        }
        if (errorCount(text) > errorCount(source)) {
            throw new UserFacingException(("The agent's %s could not be changed without breaking the code. "
                    + "Edit them in the code.").formatted(field));
        }
        return Optional.of(splice(source, text));
    }

    /**
     * Adds an entry to a list literal of a parsed file. The caller checks that the entry is not there yet.
     *
     * @param list  a list in the file
     * @param entry the entry to add, as source
     * @return the part of the file that changes
     */
    public static Splice addTo(ListConstructorExpressionNode list, String entry) {
        String source = list.syntaxTree().toSourceCode();
        return splice(source, append(source, items(list), entry));
    }

    /**
     * Removes an entry from a list literal of a parsed file, keeping the comments on the other entries.
     *
     * @param list  a list in the file
     * @param entry the entry to remove, as source
     * @return the part of the file that changes, empty when the list does not hold the entry
     */
    public static Optional<Splice> removeFrom(ListConstructorExpressionNode list, String entry) {
        String source = list.syntaxTree().toSourceCode();
        Items items = items(list);
        int index = indexOf(source, items, normalize(entry.strip()));
        return index < 0 ? Optional.empty() : Optional.of(splice(source, removeItem(source, items, index)));
    }

    // The one replacement that turns the source into the text.
    private static Splice splice(String source, String text) {
        int prefix = 0;
        int limit = Math.min(source.length(), text.length());
        while (prefix < limit && source.charAt(prefix) == text.charAt(prefix)) {
            prefix++;
        }
        int suffix = 0;
        while (suffix < limit - prefix
                && source.charAt(source.length() - 1 - suffix) == text.charAt(text.length() - 1 - suffix)) {
            suffix++;
        }
        // A text edit must not split a CRLF pair.
        if (prefix > 0 && source.charAt(prefix - 1) == '\r') {
            prefix--;
        }
        if (suffix > 0 && source.charAt(source.length() - suffix) == '\n') {
            suffix--;
        }
        return new Splice(prefix, source.length() - suffix, text.substring(prefix, text.length() - suffix));
    }

    /**
     * Rewrites a list literal with comments so that it holds the given entries, keeping the comments. Used when the
     * agent is saved as a whole and its list would otherwise be written from the entries alone.
     *
     * @param list    the list as the user wrote it
     * @param entries the entries the list should hold, as source
     * @return the list source, empty when the list is better written from the entries: it has no comments, or its
     * entries were only reordered
     */
    public static Optional<String> withEntries(ListConstructorExpressionNode list, List<String> entries) {
        if (!hasComments(list)) {
            return Optional.empty();
        }
        String full = list.toSourceCode();
        int start = list.textRange().startOffset() - list.textRangeWithMinutiae().startOffset();
        String text = full.substring(start, start + list.textRange().length());
        List<String> current = list.expressions().stream().map(AgentListEditor::ownText).toList();
        List<String> wanted = entries.stream().map(entry -> normalize(entry.strip())).toList();
        List<String> removed = current.stream().filter(entry -> !wanted.contains(entry)).toList();
        List<String> added = wanted.stream().filter(entry -> !current.contains(entry)).toList();
        if (removed.isEmpty() && added.isEmpty()) {
            return current.equals(wanted) ? Optional.of(text) : Optional.empty();
        }
        // Entries whose text changed where they stand are replaced there, so their comments stay with them.
        if (current.size() == wanted.size() && removed.size() == added.size()) {
            boolean inPlace = true;
            for (int i = 0; i < current.size(); i++) {
                inPlace &= current.get(i).equals(wanted.get(i))
                        || (removed.contains(current.get(i)) && added.contains(wanted.get(i)));
            }
            if (inPlace) {
                for (int i = current.size() - 1; i >= 0; i--) {
                    if (!current.get(i).equals(wanted.get(i))) {
                        Node node = parseList(text).expressions().get(i);
                        text = replace(text, node.textRange().startOffset(), node.textRange().endOffset(),
                                wanted.get(i));
                    }
                }
                return Optional.of(text);
            }
        }
        for (String entry : removed) {
            Items items = items(parseList(text));
            int index = indexOf(text, items, entry);
            if (index >= 0) {
                text = removeItem(text, items, index);
            }
        }
        for (String entry : added) {
            text = append(text, items(parseList(text)), entry);
        }
        return Optional.of(text);
    }

    private static ListConstructorExpressionNode parseList(String text) {
        return (ListConstructorExpressionNode) NodeParser.parseExpression(text);
    }

    private static String removeFromAgent(String text, int start, String field, String entry) {
        ParenthesizedArgList args = arguments(text, start, field);
        Optional<ExpressionNode> value = fieldValue(args, field);
        if (value.isEmpty() || value.get().kind() == SyntaxKind.NIL_LITERAL) {
            return text;
        }
        Items items = items(listLiteral(value.get(), field));
        int index = indexOf(text, items, normalize(entry.strip()));
        return index < 0 ? text : removeItem(text, items, index);
    }

    private static String addToAgent(String text, int start, String field, String entry) {
        ParenthesizedArgList args = arguments(text, start, field);
        Optional<ExpressionNode> value = fieldValue(args, field);
        if (value.isPresent()) {
            if (value.get().kind() == SyntaxKind.NIL_LITERAL) {
                return replace(text, value.get().textRange().startOffset(), value.get().textRange().endOffset(),
                        "[" + entry + "]");
            }
            Items items = items(listLiteral(value.get(), field));
            return indexOf(text, items, normalize(entry)) >= 0 ? text : append(text, items, entry);
        }
        Optional<MappingConstructorExpressionNode> config = configMapping(args);
        if (config.isPresent()) {
            MappingConstructorExpressionNode mapping = config.get();
            return append(text, items(mapping.openBrace(), mapping.fields(), mapping.closeBrace()),
                    field + ": [" + entry + "]");
        }
        return append(text, items(args.openParenToken(), args.arguments(), args.closeParenToken()),
                field + " = [" + entry + "]");
    }

    // The arguments of the `new` expression in the declaration.
    private static ParenthesizedArgList arguments(String text, int start, String field) {
        ModulePartNode root = SyntaxTree.from(TextDocuments.from(text)).rootNode();
        NonTerminalNode declaration = startingAt(root, start).orElseThrow(() -> new UserFacingException(
                "The agent has moved in the code. Refresh the diagram and try again."));
        return newExpressionArguments(declaration).orElseThrow(() -> notAList(field));
    }

    // The outermost node that starts at the offset: the declaration or assignment, not the file that holds it.
    private static Optional<NonTerminalNode> startingAt(NonTerminalNode parent, int start) {
        for (Node child : parent.children()) {
            if (child instanceof NonTerminalNode node && node.textRange().startOffset() <= start
                    && node.textRange().endOffset() > start) {
                return node.textRange().startOffset() == start ? Optional.of(node) : startingAt(node, start);
            }
        }
        return Optional.empty();
    }

    private static Optional<ParenthesizedArgList> newExpressionArguments(Node node) {
        if (node instanceof ImplicitNewExpressionNode implicit) {
            return implicit.parenthesizedArgList();
        }
        if (node instanceof ExplicitNewExpressionNode explicit) {
            return Optional.of(explicit.parenthesizedArgList());
        }
        if (node instanceof NonTerminalNode parent) {
            for (Node child : parent.children()) {
                Optional<ParenthesizedArgList> found = newExpressionArguments(child);
                if (found.isPresent()) {
                    return found;
                }
            }
        }
        return Optional.empty();
    }

    // The value given for the field, as a named argument or in the configuration mapping.
    private static Optional<ExpressionNode> fieldValue(ParenthesizedArgList args, String field) {
        for (Node argument : args.arguments()) {
            if (argument instanceof NamedArgumentNode named && field.equals(named.argumentName().name().text())) {
                return Optional.of(named.expression());
            }
            if (argument instanceof RestArgumentNode) {
                throw notAList(field);
            }
        }
        List<ExpressionNode> positional = new ArrayList<>();
        for (Node argument : args.arguments()) {
            if (argument instanceof PositionalArgumentNode node) {
                positional.add(node.expression());
            }
        }
        if (positional.isEmpty()) {
            return Optional.empty();
        }
        MappingConstructorExpressionNode mapping = configMapping(args).orElseThrow(() -> notAList(field));
        boolean spread = false;
        for (MappingFieldNode entry : mapping.fields()) {
            if (entry instanceof SpecificFieldNode specific
                    && field.equals(specific.fieldName().toSourceCode().strip())) {
                return Optional.of(specific.valueExpr().orElseThrow(() -> notAList(field)));
            }
            spread |= entry.kind() == SyntaxKind.SPREAD_FIELD;
        }
        if (spread) {
            throw notAList(field);
        }
        return Optional.empty();
    }

    private static Optional<MappingConstructorExpressionNode> configMapping(ParenthesizedArgList args) {
        List<MappingConstructorExpressionNode> mappings = new ArrayList<>();
        int positional = 0;
        for (Node argument : args.arguments()) {
            if (argument instanceof PositionalArgumentNode node) {
                positional++;
                if (node.expression() instanceof MappingConstructorExpressionNode mapping) {
                    mappings.add(mapping);
                }
            }
        }
        return positional == 1 && mappings.size() == 1 ? Optional.of(mappings.get(0)) : Optional.empty();
    }

    private static ListConstructorExpressionNode listLiteral(ExpressionNode value, String field) {
        if (value instanceof ListConstructorExpressionNode list) {
            return list;
        }
        throw notAList(field);
    }

    private static UserFacingException notAList(String field) {
        return new UserFacingException(("The agent's %s are not written as a list, so they cannot be changed here. "
                + "Edit them in the code.").formatted(field));
    }

    private static Items items(ListConstructorExpressionNode list) {
        return items(list.openBracket(), list.expressions(), list.closeBracket());
    }

    private static <T extends Node> Items items(Token open, SeparatedNodeList<T> list, Token close) {
        List<T> nodes = new ArrayList<>();
        List<Token> separators = new ArrayList<>();
        for (int i = 0; i < list.size(); i++) {
            nodes.add(list.get(i));
            if (i < list.separatorSize()) {
                separators.add(list.getSeparator(i));
            }
        }
        return new Items(open, nodes, separators, close);
    }

    private static int indexOf(String text, Items items, String entry) {
        for (int i = 0; i < items.nodes().size(); i++) {
            TextRange range = items.nodes().get(i).textRange();
            if (normalize(text.substring(range.startOffset(), range.endOffset())).equals(entry)) {
                return i;
            }
        }
        return -1;
    }

    // Puts the entry after the last one, on a line of its own when the last one has its own line.
    private static String append(String text, Items items, String entry) {
        String eol = text.contains("\r\n") ? "\r\n" : "\n";
        int close = items.close().textRange().startOffset();
        if (items.nodes().isEmpty()) {
            int open = items.open().textRange().endOffset();
            if (text.substring(open, close).indexOf('\n') < 0) {
                return replace(text, open, open, entry);
            }
            int line = lineStart(text, close);
            return replace(text, line, line, text.substring(line, close) + INDENT + entry + eol);
        }
        TextRange last = items.nodes().get(items.nodes().size() - 1).textRange();
        int end = last.endOffset();
        String tail = text.substring(end, close);
        int line = lineStart(text, last.startOffset());
        boolean ownLine = text.substring(line, last.startOffset()).isBlank();
        boolean closesLater = tail.indexOf('\n') >= 0;
        if (!closesLater || (!ownLine && !tail.contains("//"))) {
            return replace(text, end, end, ", " + entry);
        }
        String indent = indentation(text, line) + (ownLine ? "" : INDENT);
        int lineEnd = end + tail.indexOf('\n');
        if (text.charAt(lineEnd - 1) == '\r') {
            lineEnd--;
        }
        String updated = replace(text, lineEnd, lineEnd, eol + indent + entry);
        return replace(updated, end, end, ",");
    }

    private static String removeItem(String text, Items items, int index) {
        TextRange entry = items.nodes().get(index).textRange();
        int start = entry.startOffset();
        int end = entry.endOffset();
        Token following = index < items.separators().size() ? items.separators().get(index) : null;
        Token preceding = following == null && index > 0 ? items.separators().get(index - 1) : null;
        Token comma = following != null ? following : preceding;
        List<int[]> cuts = new ArrayList<>();

        int line = lineStart(text, start);
        Matcher rest = LINE_REST.matcher(text).region(end, text.length());
        rest.useAnchoringBounds(true);
        if (LINE_LEAD.matcher(text.substring(line, start)).matches() && rest.lookingAt()) {
            // The entry has its lines to itself: they go, with the comment at the end of them.
            int next = text.indexOf('\n', rest.end());
            next = next < 0 ? text.length() : next + 1;
            cuts.add(new int[]{line, next});
            if (comma != null && (comma.textRange().startOffset() < line
                    || comma.textRange().startOffset() >= next)) {
                // A comma that leads another line takes the space after it.
                int[] cut = range(comma);
                if (text.substring(lineStart(text, cut[0]), cut[0]).isBlank()) {
                    while (cut[1] < text.length() && (text.charAt(cut[1]) == ' ' || text.charAt(cut[1]) == '\t')) {
                        cut[1]++;
                    }
                }
                cuts.add(cut);
            }
        } else {
            Matcher comment = TRAILING_COMMENT.matcher(text).region(end, text.length());
            boolean commented = comment.lookingAt();
            int from = following == null && index > 0 ? items.nodes().get(index - 1).textRange().endOffset() : start;
            int to = following != null ? items.nodes().get(index + 1).textRange().startOffset() : end;
            boolean clear = !text.substring(from, to).contains("//");
            if (clear && (!commented || following == null)) {
                cuts.add(new int[]{from, to});
            } else {
                cuts.add(new int[]{start, end});
                if (comma != null) {
                    cuts.add(range(comma));
                }
            }
            if (commented) {
                cuts.add(new int[]{comment.start(1), comment.end(1)});
            }
        }
        cuts.sort((a, b) -> Integer.compare(b[0], a[0]));
        String updated = text;
        for (int[] cut : cuts) {
            updated = replace(updated, cut[0], cut[1], "");
        }
        return updated;
    }

    private static int[] range(Token token) {
        return new int[]{token.textRange().startOffset(), token.textRange().endOffset()};
    }

    private static String replace(String text, int start, int end, String replacement) {
        return text.substring(0, start) + replacement + text.substring(end);
    }

    private static int lineStart(String text, int offset) {
        return text.lastIndexOf('\n', offset - 1) + 1;
    }

    private static String indentation(String text, int line) {
        int end = line;
        while (end < text.length() && (text.charAt(end) == ' ' || text.charAt(end) == '\t')) {
            end++;
        }
        return text.substring(line, end);
    }

    /**
     * The source of a node without the comments and whitespace around it, which belong to it in the syntax tree.
     *
     * @param node an entry of a list
     * @return the entry as written, with line endings as {@code \n}
     */
    public static String ownText(Node node) {
        String source = node.toSourceCode();
        int start = node.textRange().startOffset() - node.textRangeWithMinutiae().startOffset();
        return normalize(source.substring(start, start + node.textRange().length()));
    }

    private static String normalize(String source) {
        return source.replace("\r\n", "\n");
    }

    private static boolean hasComments(ListConstructorExpressionNode list) {
        return hasComment(list.openBracket().trailingMinutiae())
                || hasComment(list.closeBracket().leadingMinutiae())
                || hasCommentInside(list.expressions().stream().map(Node.class::cast).toList())
                || separatorsHaveComments(list);
    }

    private static boolean separatorsHaveComments(ListConstructorExpressionNode list) {
        for (int i = 0; i < list.expressions().separatorSize(); i++) {
            Token separator = list.expressions().getSeparator(i);
            if (hasComment(separator.leadingMinutiae()) || hasComment(separator.trailingMinutiae())) {
                return true;
            }
        }
        return false;
    }

    private static boolean hasCommentInside(List<Node> nodes) {
        return nodes.stream().anyMatch(node -> hasComment(node.leadingMinutiae())
                || hasComment(node.trailingMinutiae()));
    }

    private static boolean hasComment(MinutiaeList minutiae) {
        for (Minutiae minutia : minutiae) {
            if (minutia.kind() == SyntaxKind.COMMENT_MINUTIAE) {
                return true;
            }
        }
        return false;
    }

    private static long errorCount(String text) {
        return StreamSupport.stream(SyntaxTree.from(TextDocuments.from(text)).diagnostics().spliterator(), false)
                .count();
    }
}
