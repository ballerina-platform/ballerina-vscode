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

import com.google.gson.JsonElement;
import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.syntax.tree.BindingPatternNode;
import io.ballerina.compiler.syntax.tree.CaptureBindingPatternNode;
import io.ballerina.compiler.syntax.tree.ClassDefinitionNode;
import io.ballerina.compiler.syntax.tree.ConstantDeclarationNode;
import io.ballerina.compiler.syntax.tree.FunctionDefinitionNode;
import io.ballerina.compiler.syntax.tree.ListenerDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.ModuleVariableDeclarationNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NonTerminalNode;
import io.ballerina.compiler.syntax.tree.ObjectFieldNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.TypeDefinitionNode;
import io.ballerina.compiler.syntax.tree.VariableDeclarationNode;
import io.ballerina.projects.Document;
import io.ballerina.tools.diagnostics.Location;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.LineRange;
import io.ballerina.tools.text.TextDocument;
import io.ballerina.tools.text.TextRange;

import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Finds where an architecture diagram component (a connection, listener, function and the like) is
 * referenced, so that a delete can warn before it leaves those references undefined.
 *
 * @since 2.0.0
 */
public final class ComponentUsageFinder {

    // Where the walk up from a component's range stops. A service and its methods are here too, so that a range
    // inside one never resolves to a declaration around it.
    private static final Set<SyntaxKind> DECLARATION_KINDS = EnumSet.of(
            SyntaxKind.MODULE_VAR_DECL, SyntaxKind.LOCAL_VAR_DECL, SyntaxKind.OBJECT_FIELD,
            SyntaxKind.LISTENER_DECLARATION, SyntaxKind.FUNCTION_DEFINITION, SyntaxKind.TYPE_DEFINITION,
            SyntaxKind.CLASS_DEFINITION, SyntaxKind.CONST_DECLARATION, SyntaxKind.SERVICE_DECLARATION,
            SyntaxKind.OBJECT_METHOD_DEFINITION, SyntaxKind.RESOURCE_ACCESSOR_DEFINITION);

    private ComponentUsageFinder() {
    }

    /**
     * Returns the references to the symbol the component declares. References inside the declaration itself are left
     * out: they go away with it, so they cannot break anything.
     *
     * @param semanticModel semantic model of the module holding the document
     * @param document      document holding the component
     * @param component     the component, as {@code deleteComponent} takes it: its start and end line and column
     * @return the references, empty when the component declares no referable name (a service, for example)
     */
    public static List<LineRange> findUsages(SemanticModel semanticModel, Document document, JsonElement component) {
        LineRange range = DeleteNodeHandler.getNodeLineRange(component);
        Optional<NonTerminalNode> declaration = findDeclaration(document, range);
        Optional<Node> nameNode = declaration.flatMap(ComponentUsageFinder::declaredName);
        if (nameNode.isEmpty()) {
            return List.of();
        }
        LineRange declarationRange = declaration.get().lineRange();
        List<Location> references = semanticModel.references(document, nameNode.get().lineRange().startLine());
        return references.stream()
                .map(Location::lineRange)
                .filter(ref -> !isWithin(ref, document.name(), declarationRange))
                .toList();
    }

    /**
     * The innermost declaration covering the range. A connection declared inside a function or service resolves to
     * its own variable declaration, not to the construct around it.
     */
    private static Optional<NonTerminalNode> findDeclaration(Document document, LineRange range) {
        TextDocument textDocument = document.textDocument();
        int start = textDocument.textPositionFrom(range.startLine());
        int end = textDocument.textPositionFrom(range.endLine());
        ModulePartNode modulePartNode = document.syntaxTree().rootNode();
        NonTerminalNode node = modulePartNode.findNode(TextRange.from(start, end - start), true);
        while (node != null && node.kind() != SyntaxKind.MODULE_PART) {
            if (DECLARATION_KINDS.contains(node.kind())) {
                return Optional.of(node);
            }
            node = node.parent();
        }
        return Optional.empty();
    }

    private static Optional<Node> declaredName(NonTerminalNode declaration) {
        return switch (declaration.kind()) {
            case MODULE_VAR_DECL ->
                    captureName(((ModuleVariableDeclarationNode) declaration).typedBindingPattern().bindingPattern());
            case LOCAL_VAR_DECL ->
                    captureName(((VariableDeclarationNode) declaration).typedBindingPattern().bindingPattern());
            case OBJECT_FIELD -> Optional.of(((ObjectFieldNode) declaration).fieldName());
            case LISTENER_DECLARATION -> Optional.of(((ListenerDeclarationNode) declaration).variableName());
            case FUNCTION_DEFINITION -> Optional.of(((FunctionDefinitionNode) declaration).functionName());
            case TYPE_DEFINITION -> Optional.of(((TypeDefinitionNode) declaration).typeName());
            case CLASS_DEFINITION -> Optional.of(((ClassDefinitionNode) declaration).className());
            case CONST_DECLARATION -> Optional.of(((ConstantDeclarationNode) declaration).variableName());
            // A service and its methods declare no name other code refers to.
            default -> Optional.empty();
        };
    }

    private static Optional<Node> captureName(BindingPatternNode bindingPattern) {
        return bindingPattern.kind() == SyntaxKind.CAPTURE_BINDING_PATTERN
                ? Optional.of(((CaptureBindingPatternNode) bindingPattern).variableName())
                : Optional.empty();
    }

    private static boolean isWithin(LineRange ref, String fileName, LineRange range) {
        return ref.fileName().equals(fileName)
                && compare(ref.startLine(), range.startLine()) >= 0
                && compare(ref.endLine(), range.endLine()) <= 0;
    }

    private static int compare(LinePosition a, LinePosition b) {
        return a.line() != b.line() ? Integer.compare(a.line(), b.line()) : Integer.compare(a.offset(), b.offset());
    }
}
