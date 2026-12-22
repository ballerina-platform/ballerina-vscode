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

import io.ballerina.compiler.syntax.tree.ImportDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NodeParser;
import io.ballerina.compiler.syntax.tree.NodeVisitor;
import io.ballerina.compiler.syntax.tree.QualifiedNameReferenceNode;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.modelgenerator.commons.CommonUtils;
import io.ballerina.modelgenerator.commons.ImportPrefixReader;
import io.ballerina.modelgenerator.commons.ModuleInfo;
import io.ballerina.modelgenerator.commons.ModulePrefixContext;
import io.ballerina.tools.text.TextDocuments;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Edits an agent's list together with the imports its entries need: an added entry is written under the prefix the
 * file binds its module to, and an import that only a removed entry used goes with it.
 *
 * @since 1.0.0
 */
public final class AgentListImports {

    private AgentListImports() {
    }

    /**
     * Adds entries to and removes entries from an agent's list, and changes the imports to match.
     *
     * @param source        source of the file that declares the agent
     * @param start         offset the agent's declaration starts at
     * @param field         the agent's list argument, {@code tools} or {@code skills}
     * @param add           entries to add, as source
     * @param remove        entries to remove, as source
     * @param imports       modules the added entries name, as prefix to {@code org/module}
     * @param currentModule the module that owns the file, or null when unknown
     * @return the parts of the source that change, none overlapping another
     */
    public static List<AgentListEditor.Splice> edit(String source, int start, String field, List<String> add,
                                                    List<String> remove, Map<String, String> imports,
                                                    ModuleInfo currentModule) {
        SyntaxTree syntaxTree = SyntaxTree.from(TextDocuments.from(source));
        ModulePartNode root = syntaxTree.rootNode();
        ModulePrefixContext prefixes = ModulePrefixContext.from(root, currentModule);
        List<String> entries = add.isEmpty() ? add
                : add.stream().map(entry -> prefixes.requalifyAuthoredValue(entry, imports)).toList();
        Optional<AgentListEditor.Splice> list = AgentListEditor.edit(source, start, field, entries, remove);

        List<AgentListEditor.Splice> splices = new ArrayList<>();
        addedImports(source, root, prefixes.pendingImportStatements()).ifPresent(splices::add);
        // A file that does not parse cannot tell which of its imports are still in use.
        if (list.isPresent() && !remove.isEmpty() && !syntaxTree.hasDiagnostics()) {
            splices.addAll(unusedImports(source, root, list.get(), remove));
        }
        list.ifPresent(splices::add);
        return splices;
    }

    // After the last import, or where the code starts, so that a header comment stays above.
    private static Optional<AgentListEditor.Splice> addedImports(String source, ModulePartNode root,
                                                                 List<String> statements) {
        if (statements.isEmpty()) {
            return Optional.empty();
        }
        String eol = source.contains("\r\n") ? "\r\n" : "\n";
        StringBuilder text = new StringBuilder();
        statements.forEach(statement -> text.append("import ")
                .append(CommonUtils.escapeImportStatement(statement)).append(';').append(eol));
        int offset = root.textRange().startOffset();
        if (!root.imports().isEmpty()) {
            int end = root.imports().get(root.imports().size() - 1).textRange().endOffset();
            int newline = source.indexOf('\n', end);
            if (newline < 0) {
                return Optional.of(new AgentListEditor.Splice(source.length(), source.length(), eol + text));
            }
            offset = newline + 1;
        }
        return Optional.of(new AgentListEditor.Splice(offset, offset, text.toString()));
    }

    private static List<AgentListEditor.Splice> unusedImports(String source, ModulePartNode root,
                                                              AgentListEditor.Splice list, List<String> removed) {
        Set<String> candidates = new HashSet<>();
        removed.forEach(entry -> candidates.addAll(usedPrefixes(NodeParser.parseExpression(entry))));
        if (candidates.isEmpty()) {
            return List.of();
        }
        String updated = source.substring(0, list.start()) + list.text() + source.substring(list.end());
        candidates.removeAll(usedPrefixes(SyntaxTree.from(TextDocuments.from(updated)).rootNode()));

        List<AgentListEditor.Splice> splices = new ArrayList<>();
        for (ImportDeclarationNode declaration : root.imports()) {
            if (candidates.contains(unquoted(ImportPrefixReader.prefixOf(declaration)))) {
                splices.add(removal(source, declaration));
            }
        }
        return splices;
    }

    // The declaration with its line, unless something else follows it there.
    private static AgentListEditor.Splice removal(String source, ImportDeclarationNode declaration) {
        int start = declaration.textRange().startOffset();
        int end = declaration.textRange().endOffset();
        int rest = end;
        while (rest < source.length() && " \t\r".indexOf(source.charAt(rest)) >= 0) {
            rest++;
        }
        if (rest < source.length() && source.charAt(rest) == '\n') {
            end = rest + 1;
        }
        return new AgentListEditor.Splice(start, end, "");
    }

    private static Set<String> usedPrefixes(Node node) {
        Set<String> prefixes = new HashSet<>();
        node.accept(new NodeVisitor() {
            @Override
            public void visit(QualifiedNameReferenceNode reference) {
                prefixes.add(unquoted(reference.modulePrefix().text()));
            }
        });
        return prefixes;
    }

    private static String unquoted(String identifier) {
        return identifier.startsWith("'") ? identifier.substring(1) : identifier;
    }
}
