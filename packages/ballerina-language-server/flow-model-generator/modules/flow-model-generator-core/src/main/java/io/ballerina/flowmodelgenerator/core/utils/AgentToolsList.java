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

import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.Minutiae;
import io.ballerina.compiler.syntax.tree.MinutiaeList;
import io.ballerina.compiler.syntax.tree.NamedArgumentNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NonTerminalNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.Token;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Writes an agent's {@code tools} list back after an edit without losing the comments the user wrote in it.
 *
 * <p>The agent node's source is rebuilt from its properties, and a list is rebuilt from its entries, so the comments
 * between them would be lost, or, kept inside an entry, swallow the closing bracket. A list with comments is instead
 * rebuilt from the entries the user already had, each with the comments written beside it.
 *
 * @since 1.0.0
 */
public final class AgentToolsList {

    private static final String TOOLS_ARGUMENT = "tools";
    private static final String INDENT = "    ";

    private AgentToolsList() {
    }

    /**
     * Finds the {@code tools} list literal of the agent declared under the node.
     *
     * @param node the agent declaration, or a node that holds it
     * @return the list, empty when the agent's tools are not written as a list literal
     */
    public static Optional<ListConstructorExpressionNode> findToolsList(Node node) {
        if (node instanceof NamedArgumentNode argument
                && TOOLS_ARGUMENT.equals(argument.argumentName().name().text())) {
            return argument.expression() instanceof ListConstructorExpressionNode list
                    ? Optional.of(list) : Optional.empty();
        }
        if (node instanceof NonTerminalNode parent) {
            for (Node child : parent.children()) {
                Optional<ListConstructorExpressionNode> found = findToolsList(child);
                if (found.isPresent()) {
                    return found;
                }
            }
        }
        return Optional.empty();
    }

    /**
     * The source of the list after an edit, for a list that has comments: the entries to keep are the ones the list
     * already has, with the comments beside them, and the others are written plain. Entries the edit removed take
     * their comments with them.
     *
     * @param original the list as the user wrote it
     * @param entries  the entries the list has after the edit, in order, as source
     * @return the list source, empty when the original has no comments, so the list is written as usual
     */
    public static Optional<String> withComments(ListConstructorExpressionNode original, List<String> entries) {
        List<Node> existing = new ArrayList<>();
        original.expressions().forEach(existing::add);
        List<List<String>> before = new ArrayList<>();
        List<String> after = new ArrayList<>();
        for (int i = 0; i < existing.size(); i++) {
            Token separator = i < original.expressions().separatorSize() ? original.expressions().getSeparator(i) : null;
            List<String> leading = new ArrayList<>(i == 0 ? comments(original.openBracket().trailingMinutiae())
                    : List.of());
            leading.addAll(comments(existing.get(i).leadingMinutiae()));
            before.add(leading);
            List<String> trailing = new ArrayList<>(comments(existing.get(i).trailingMinutiae()));
            if (separator != null) {
                trailing.addAll(comments(separator.leadingMinutiae()));
                trailing.addAll(comments(separator.trailingMinutiae()));
            }
            after.add(String.join(" ", trailing));
        }
        List<String> closing = comments(original.closeBracket().leadingMinutiae());
        boolean commented = !closing.isEmpty() || before.stream().anyMatch(c -> !c.isEmpty())
                || after.stream().anyMatch(c -> !c.isEmpty());
        if (!commented) {
            return Optional.empty();
        }

        String entryIndent = existing.isEmpty() || existing.get(0).lineRange().startLine().line()
                == original.openBracket().lineRange().startLine().line()
                ? INDENT : " ".repeat(existing.get(0).lineRange().startLine().offset());
        String closeIndent = original.closeBracket().lineRange().startLine().line()
                == original.openBracket().lineRange().startLine().line()
                ? "" : " ".repeat(original.closeBracket().lineRange().startLine().offset());

        boolean[] used = new boolean[existing.size()];
        StringBuilder out = new StringBuilder("[");
        for (int i = 0; i < entries.size(); i++) {
            int match = -1;
            for (int j = 0; j < existing.size() && match < 0; j++) {
                if (!used[j] && withoutMinutiae(existing.get(j)).equals(entries.get(i).trim())) {
                    match = j;
                }
            }
            if (match >= 0) {
                used[match] = true;
                for (String comment : before.get(match)) {
                    out.append('\n').append(entryIndent).append(comment);
                }
            }
            out.append('\n').append(entryIndent).append(entries.get(i).trim());
            if (i < entries.size() - 1) {
                out.append(',');
            }
            if (match >= 0 && !after.get(match).isEmpty()) {
                out.append(' ').append(after.get(match));
            }
        }
        for (String comment : closing) {
            out.append('\n').append(entryIndent).append(comment);
        }
        return Optional.of(out.append('\n').append(closeIndent).append(']').toString());
    }

    private static List<String> comments(MinutiaeList minutiae) {
        List<String> comments = new ArrayList<>();
        for (Minutiae minutia : minutiae) {
            if (minutia.kind() == SyntaxKind.COMMENT_MINUTIAE) {
                comments.add(minutia.text().trim());
            }
        }
        return comments;
    }

    // The comments and whitespace around a node belong to it, so its own text is the part between them.
    private static String withoutMinutiae(Node node) {
        String source = node.toSourceCode();
        int start = node.textRange().startOffset() - node.textRangeWithMinutiae().startOffset();
        return source.substring(start, start + node.textRange().length());
    }
}
