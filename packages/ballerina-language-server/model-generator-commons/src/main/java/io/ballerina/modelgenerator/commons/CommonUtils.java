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

package io.ballerina.modelgenerator.commons;

import io.ballerina.compiler.api.ModuleID;
import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.ArrayTypeSymbol;
import io.ballerina.compiler.api.symbols.ClassFieldSymbol;
import io.ballerina.compiler.api.symbols.ClassSymbol;
import io.ballerina.compiler.api.symbols.ConstantSymbol;
import io.ballerina.compiler.api.symbols.FunctionSymbol;
import io.ballerina.compiler.api.symbols.FutureTypeSymbol;
import io.ballerina.compiler.api.symbols.IntersectionTypeSymbol;
import io.ballerina.compiler.api.symbols.MapTypeSymbol;
import io.ballerina.compiler.api.symbols.ModuleSymbol;
import io.ballerina.compiler.api.symbols.ParameterKind;
import io.ballerina.compiler.api.symbols.ParameterSymbol;
import io.ballerina.compiler.api.symbols.RecordFieldSymbol;
import io.ballerina.compiler.api.symbols.StreamTypeSymbol;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.compiler.api.symbols.SymbolKind;
import io.ballerina.compiler.api.symbols.TableTypeSymbol;
import io.ballerina.compiler.api.symbols.TupleTypeSymbol;
import io.ballerina.compiler.api.symbols.TypeDefinitionSymbol;
import io.ballerina.compiler.api.symbols.TypeDescKind;
import io.ballerina.compiler.api.symbols.TypeDescTypeSymbol;
import io.ballerina.compiler.api.symbols.TypeReferenceTypeSymbol;
import io.ballerina.compiler.api.symbols.TypeSymbol;
import io.ballerina.compiler.api.symbols.UnionTypeSymbol;
import io.ballerina.compiler.api.symbols.VariableSymbol;
import io.ballerina.compiler.api.values.ConstantValue;
import io.ballerina.compiler.syntax.tree.BindingPatternNode;
import io.ballerina.compiler.syntax.tree.BuiltinSimpleNameReferenceNode;
import io.ballerina.compiler.syntax.tree.CheckExpressionNode;
import io.ballerina.compiler.syntax.tree.ChildNodeList;
import io.ballerina.compiler.syntax.tree.DefaultableParameterNode;
import io.ballerina.compiler.syntax.tree.DoStatementNode;
import io.ballerina.compiler.syntax.tree.ExplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.FunctionDefinitionNode;
import io.ballerina.compiler.syntax.tree.InterpolationNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.ModuleVariableDeclarationNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NodeParser;
import io.ballerina.compiler.syntax.tree.NonTerminalNode;
import io.ballerina.compiler.syntax.tree.QualifiedNameReferenceNode;
import io.ballerina.compiler.syntax.tree.RecordFieldWithDefaultValueNode;
import io.ballerina.compiler.syntax.tree.SimpleNameReferenceNode;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.compiler.syntax.tree.TemplateExpressionNode;
import io.ballerina.compiler.syntax.tree.TypedBindingPatternNode;
import io.ballerina.compiler.syntax.tree.VariableDeclarationNode;
import io.ballerina.projects.Document;
import io.ballerina.projects.DocumentId;
import io.ballerina.projects.Module;
import io.ballerina.projects.ModuleDescriptor;
import io.ballerina.projects.Package;
import io.ballerina.projects.Project;
import io.ballerina.projects.ProjectException;
import io.ballerina.projects.ProjectKind;
import io.ballerina.tools.diagnostics.DiagnosticInfo;
import io.ballerina.tools.diagnostics.Location;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.LineRange;
import io.ballerina.tools.text.TextDocument;
import io.ballerina.tools.text.TextRange;
import org.ballerinalang.langserver.common.utils.CommonUtil;
import org.ballerinalang.langserver.commons.BallerinaCompilerApi;
import org.ballerinalang.langserver.commons.workspace.WorkspaceManager;
import org.ballerinalang.util.diagnostic.DiagnosticErrorCode;
import org.eclipse.lsp4j.Diagnostic;
import org.eclipse.lsp4j.DiagnosticSeverity;
import org.eclipse.lsp4j.Position;
import org.eclipse.lsp4j.Range;
import org.eclipse.lsp4j.jsonrpc.validation.NonNull;
import org.wso2.ballerinalang.compiler.tree.BLangPackage;

import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Common utility functions used in the project.
 *
 * @since 1.0.0
 */
public class CommonUtils {

    private static final String CENTRAL_ICON_URL = "https://bcentral-packageicons.azureedge.net/images/%s_%s_%s.png";
    private static final Pattern FULLY_QUALIFIED_MODULE_ID_PATTERN =
            Pattern.compile("(\\w+)/([\\w.]+):([^:]+):(\\w+)[|]?");
    /** Separates a qualifier from its module in an encoded {@code importStatements} entry. */
    public static final String IMPORT_QUALIFIER_SEPARATOR = "=";
    private static final String KNOWLEDGE_BASE_TYPE_NAME = "KnowledgeBase";
    private static final String EMBEDDING_PROVIDER_TYPE_NAME = "EmbeddingProvider";
    private static final String MODEL_PROVIDER_TYPE_NAME = "ModelProvider";
    private static final String VECTOR_STORE_TYPE_NAME = "VectorStore";
    private static final String DATA_LOADER_TYPE_NAME = "DataLoader";
    private static final String CHUNKER_TYPE_NAME = "Chunker";
    private static final String MEMORY_TYPE_NAME = "Memory";
    private static final String ST_MEMORY_STORE_TYPE_NAME = "ShortTermMemoryStore";
    private static final String MCP_BASE_TOOL_KIT_TYPE_NAME = "McpBaseToolKit";
    private static final String BASE_AGENT_TYPE_NAME = "BaseAgent";
    private static final String FIXED_TYPED_AGENT_TYPE_NAME = "FixedTypedAgent";
    private static final String DEPENDENTLY_TYPED_AGENT_TYPE_NAME = "DependentlyTypedAgent";
    public static final String BALLERINA_ORG_NAME = "ballerina";
    public static final String BALLERINAX_ORG_NAME = "ballerinax";
    public static final String LANG_LIB_PREFIX = "lang.";
    private static final String UNKNOWN_TYPE = "Unknown Type";
    private static final String AI = "ai";
    private static final String AGENT = "Agent";
    private static final String A2A_TOOL_KIT_CLASS_NAME = "A2aToolKit";
    private static final String AGENT_TOOL = "AgentTool";
    public static final String CONNECTOR_TYPE = "connectorType";
    public static final String PERSIST = "persist";
    public static final String MODEL_PROVIDER = "modelProvider";
    public static final String EMBEDDING_PROVIDER = "embeddingProvider";
    public static final String VECTOR_STORE = "vectorStore";
    public static final String KNOWLEDGE_BASE = "knowledgeBase";
    public static final String MEMORY_STORE = "memoryStore";
    public static final String CHUNKER = "chunker";
    public static final String DATA_LOADER = "dataLoader";
    public static final String PERSIST_MODEL_FILE = "persistModelFile";
    public static final String PERSIST_DB_CLIENT_FIELD = "dbClient";
    public static final String DEFAULT_PERSIST_MODEL_FILE = "model.bal";
    public static final String DATA_MAPPINGS_FILE_NAME = "data_mappings.bal";
    public static final String ABSTRACT_PERSIST_CLIENT = "AbstractPersistClient";
    public static final List<String> PERSIST_DB_DRIVERS = List.of("ballerinax/mysql", "ballerinax/postgresql",
            "ballerinax/oracledb", "ballerinax/mssql");
    public static final String AI_OPENAI = "ai.openai";
    public static final String AI_ANTHROPIC = "ai.anthropic";
    public static final String AI_DEEPSEEK = "ai.deepseek";
    public static final String AI_MISTRAL = "ai.mistral";
    public static final String AI_OLLAMA = "ai.ollama";
    public static final String AI_AZURE = "ai.azure";
    public static final List<String> AI_MODULE_NAMES = List.of(AI_OPENAI, AI_ANTHROPIC, AI_DEEPSEEK,
            AI_MISTRAL, AI_OLLAMA, AI_AZURE);

    private static final String DOUBLE_QUOTE = "\"";
    public static final Pattern STRING_TEMPLATE_PATTERN = Pattern.compile("string\\s*`.*`", Pattern.DOTALL);
    private static final Pattern TYPE_MODULE_PREFIX_PATTERN =
            Pattern.compile("(?<![\\w'])([A-Za-z_]\\w*):(?=[A-Za-z_])");
    /**
     * Removes the quotes from the given string.
     *
     * @param inputString the input string
     * @return the string without quotes
     */
    public static String removeQuotes(String inputString) {
        return inputString.replaceAll("^\"|\"$", "");
    }

    public static String getProjectName(Document document) {
        return document.module().descriptor().packageName().value();
    }

    /**
     * Retrieves the type signature of the given type symbol.
     *
     * @param semanticModel the semantic model
     * @param typeSymbol    the type symbol
     * @param ignoreError   whether to ignore errors
     * @param moduleInfo    the default module descriptor
     * @return the type signature
     * @see #getTypeSignature(TypeSymbol, ModuleInfo)
     */
    public static String getTypeSignature(SemanticModel semanticModel, TypeSymbol typeSymbol, boolean ignoreError,
                                          ModuleInfo moduleInfo) {
        return getTypeSignature(semanticModel, typeSymbol, ignoreError, moduleInfo, null);
    }

    /**
     * Retrieves the type signature, rendering every module qualifier through {@code allocator} so that each one
     * names exactly one module. The allocator spans the whole signature, union members and type parameters
     * included, since a qualifier is only unambiguous relative to the entire text it appears in.
     *
     * @param allocator the qualifier allocator, or null to render each module under its own natural segment as
     *                  before, which is ambiguous when two modules share one
     * @see TypeQualifierAllocator
     */
    public static String getTypeSignature(SemanticModel semanticModel, TypeSymbol typeSymbol, boolean ignoreError,
                                          ModuleInfo moduleInfo, TypeQualifierAllocator allocator) {
        return switch (typeSymbol.typeKind()) {
            case COMPILATION_ERROR -> UNKNOWN_TYPE;
            case UNION -> {
                UnionTypeSymbol unionTypeSymbol = (UnionTypeSymbol) typeSymbol;
                yield unionTypeSymbol.memberTypeDescriptors().stream()
                        .filter(memberType -> !ignoreError || !memberType.subtypeOf(semanticModel.types().ERROR))
                        .map(type -> getTypeSignature(semanticModel, type, ignoreError, moduleInfo, allocator))
                        .reduce((s1, s2) -> s1 + "|" + s2)
                        // orElseGet, not orElse: the fallback renders the whole union, error members included, and
                        // would otherwise record every module in it against a text that never used them.
                        .orElseGet(() -> getTypeSignature(unionTypeSymbol, moduleInfo, allocator));
            }
            // TODO: This only address how type descriptors work with dependent types. Need to extend this to improve
            //  on handling cases where functions take type descriptors as parameters.
            case TYPEDESC -> {
                TypeDescTypeSymbol typeDescTypeSymbol = (TypeDescTypeSymbol) typeSymbol;
                yield typeDescTypeSymbol.typeParameter()
                        .map(typeParameter ->
                                getTypeSignature(semanticModel, typeParameter, ignoreError, null, allocator))
                        .orElseGet(() -> getTypeSignature(typeDescTypeSymbol, moduleInfo, allocator));
            }
            default -> getTypeSignature(typeSymbol, moduleInfo, allocator);
        };
    }

    /**
     * Retrieves the type signature of the given type symbol.
     *
     * @param semanticModel the semantic model
     * @param typeSymbol    the type symbol
     * @param ignoreError   whether to ignore errors
     * @return the type signature
     * @see #getTypeSignature(TypeSymbol, ModuleInfo)
     */
    public static String getTypeSignature(SemanticModel semanticModel, TypeSymbol typeSymbol, boolean ignoreError) {
        return getTypeSignature(semanticModel, typeSymbol, ignoreError, null);
    }

    /**
     * Returns the processed type signature of the type symbol. It removes the organization and the package, and checks
     * if it is the default module which will remove the prefix.
     *
     * @param typeSymbol the type symbol
     * @param moduleInfo the default module name descriptor
     * @return the processed type signature
     */
    public static String getTypeSignature(TypeSymbol typeSymbol, ModuleInfo moduleInfo) {
        return getTypeSignature(typeSymbol, moduleInfo, null);
    }

    /**
     * Returns the processed type signature of the type symbol, rendering each module qualifier through
     * {@code allocator} when one is given. See {@link TypeQualifierAllocator} for why the natural segment alone is
     * not a usable qualifier.
     *
     * @param typeSymbol the type symbol
     * @param moduleInfo the default module name descriptor
     * @param allocator  the qualifier allocator, or null for the natural segment
     * @return the processed type signature
     */
    public static String getTypeSignature(TypeSymbol typeSymbol, ModuleInfo moduleInfo,
                                          TypeQualifierAllocator allocator) {
        String text = typeSymbol.signature();
        StringBuilder newText = new StringBuilder();
        Matcher matcher = FULLY_QUALIFIED_MODULE_ID_PATTERN.matcher(text);
        int nextStart = 0;
        while (matcher.find()) {
            // Append up-to start of the match
            newText.append(text, nextStart, matcher.start(1));

            String orgPart = matcher.group(1);
            String fullModulePart = matcher.group(2);
            String modPart = fullModulePart;
            int last = modPart.lastIndexOf(".");
            if (last != -1) {
                modPart = modPart.substring(last + 1);
            }

            String typeName = matcher.group(4);

            // A dotted package name such as `foo.bar` has a last segment that differs from the package name, so the
            // current module is matched by its org and full name too.
            if (moduleInfo == null || !(modPart.equals(moduleInfo.packageName())
                    || (orgPart.equals(moduleInfo.org()) && fullModulePart.equals(moduleInfo.moduleName())))) {
                if (allocator != null) {
                    // The allocator may hand back something other than the natural segment, which is what keeps
                    // two modules ending in the same segment from rendering under one qualifier. The qualifier is
                    // kept raw here too; reserved-keyword prefixes are escaped only at source emission.
                    newText.append(allocator.qualifierFor(orgPart, fullModulePart, moduleInfo));
                } else {
                    // Keep the module prefix raw here; this signature is also used as a lookup key and stored as
                    // metadata. Reserved-keyword prefixes are escaped only at source emission
                    // (see escapeTypeSignatureModulePrefixes).
                    newText.append(modPart);
                }
                newText.append(":");
            }
            newText.append(typeName);
            // Update next-start position
            nextStart = matcher.end(4);
        }
        // Append the remaining
        if (nextStart != 0 && nextStart < text.length()) {
            newText.append(text.substring(nextStart));
        }
        return !newText.isEmpty() ? newText.toString() : text;
    }

    /**
     * Returns the module name of the given symbol.
     *
     * @param symbol the symbol to get the module name
     * @return the module name
     */
    public static String getModuleName(Symbol symbol) {
        return symbol.getModule().flatMap(Symbol::getName).orElse("");
    }

    /**
     * Returns the organization name of the given symbol.
     *
     * @param symbol the symbol to get the organization name
     * @return the organization name
     */
    public static String getOrgName(Symbol symbol) {
        return symbol.getModule()
                .map(module -> module.id().orgName())
                .orElse("");
    }

    /**
     * Returns the expression node with check expression if exists.
     *
     * @param expressionNode the expression node
     * @return the expression node with check expression if exists
     */
    public static NonTerminalNode getExpressionWithCheck(NonTerminalNode expressionNode) {
        NonTerminalNode parentNode = expressionNode.parent();
        return parentNode.kind() == SyntaxKind.CHECK_EXPRESSION ? parentNode : expressionNode;
    }

    /**
     * Returns the node in the syntax tree for the given text range.
     *
     * @param syntaxTree the syntax tree in which the node resides
     * @param textRange  the text range of the node
     * @return the node in the syntax tree
     */
    public static NonTerminalNode getNode(SyntaxTree syntaxTree, TextRange textRange) {
        ModulePartNode modulePartNode = syntaxTree.rootNode();
        return modulePartNode.findNode(textRange, true);
    }

    /**
     * Converts a LineRange to a TextRange using the provided TextDocument.
     *
     * @param textDocument the text document
     * @param lineRange    the line range to convert
     * @return the corresponding TextRange
     */
    public static TextRange toTextRange(TextDocument textDocument, LineRange lineRange) {
        int start = textDocument.textPositionFrom(lineRange.startLine());
        int end = textDocument.textPositionFrom(lineRange.endLine());
        return TextRange.from(start, end - start);
    }

    /**
     * Convert the syntax-node line range into a lsp4j range.
     *
     * @param lineRange line range
     * @return {@link Range} converted range
     */
    public static Range toRange(LineRange lineRange) {
        return new Range(toPosition(lineRange.startLine()), toPosition(lineRange.endLine()));
    }

    /**
     * Convert the syntax-node line range into a lsp4j range.
     *
     * @param line   start line
     * @param offset character offset
     * @return {@link Range} converted range
     */
    public static Range toRange(int line, int offset) {
        return toRange(LinePosition.from(line, offset));
    }

    /**
     * Converts syntax-node line position into a lsp4j position.
     *
     * @param position line position
     * @return {@link Range} converted range
     */
    public static Range toRange(LinePosition position) {
        return new Range(toPosition(position), toPosition(position));
    }

    /**
     * Converts syntax-node line position into a lsp4j position.
     *
     * @param start start line position
     * @param end   end line position
     * @return {@link Range} converted range
     */
    public static Range toRange(LinePosition start, LinePosition end) {
        return new Range(toPosition(start), toPosition(end));
    }

    /**
     * Converts syntax-node line position into a lsp4j position.
     *
     * @param linePosition - line position
     * @return {@link Position} converted position
     */
    public static Position toPosition(LinePosition linePosition) {
        return new Position(linePosition.line(), linePosition.offset());
    }

    /**
     * Get the type symbol of the given node.
     *
     * @param semanticModel the semantic model
     * @param node          the node to get the type symbol
     * @return the type symbol
     */
    public static Optional<TypeSymbol> getTypeSymbol(SemanticModel semanticModel, Node node) {
        if (node.kind() == SyntaxKind.TYPED_BINDING_PATTERN) {
            TypedBindingPatternNode typedBindingPatternNode = (TypedBindingPatternNode) node;
            BindingPatternNode bindingPatternNode = typedBindingPatternNode.bindingPattern();

            Optional<Symbol> typeDescriptorSymbol = semanticModel.symbol(typedBindingPatternNode.typeDescriptor());
            if (typeDescriptorSymbol.isPresent() && typeDescriptorSymbol.get().kind() == SymbolKind.TYPE) {
                return Optional.of((TypeSymbol) typeDescriptorSymbol.get());
            }

            Optional<Symbol> bindingPatternSymbol = semanticModel.symbol(bindingPatternNode);
            if (bindingPatternSymbol.isPresent() && bindingPatternSymbol.get().kind() == SymbolKind.VARIABLE) {
                return Optional.ofNullable(((VariableSymbol) bindingPatternSymbol.get()).typeDescriptor());
            }
        }
        return semanticModel.typeOf(node);
    }

    /**
     * Get the variable name from the given node.
     *
     * @param node the node to get the variable name
     * @return the variable name
     */
    public static String getVariableName(Node node) {
        if (node.kind() == SyntaxKind.TYPED_BINDING_PATTERN) {
            return ((TypedBindingPatternNode) node).bindingPattern().toString().strip();
        }
        if (node instanceof BuiltinSimpleNameReferenceNode builtinSimpleNameReferenceNode) {
            return builtinSimpleNameReferenceNode.name().text();
        }
        if (node instanceof SimpleNameReferenceNode simpleNameReferenceNode) {
            return simpleNameReferenceNode.name().text();
        }
        return node.toString().strip();
    }

    /**
     * Returns the default value for the given API doc type.
     *
     * @param type the type to get the default value for
     * @return the default value for the given type
     */
    public static String getDefaultValueForType(String type) {
        if (type == null) {
            return "";
        }
        return switch (type) {
            case "inclusion", "record" -> "{}";
            case "string" -> "\"\"";
            default -> "";
        };
    }

    /**
     * Checks if the query map has no keyword.
     *
     * @param queryMap the query map to check
     * @return true if the query map has no keyword, false otherwise
     */
    public static boolean hasNoKeyword(Map<String, String> queryMap, String keyName) {
        return queryMap == null || queryMap.isEmpty() || !queryMap.containsKey(keyName) ||
                queryMap.get(keyName).isEmpty();
    }

    /**
     * Get the raw type of the type descriptor. If the type descriptor is a type reference then return the associated
     * type descriptor.
     *
     * @param typeDescriptor type descriptor to evaluate
     * @return {@link TypeSymbol} extracted type descriptor
     */
    /**
     * Returns the class an initializer constructs with an explicit {@code new}, unwrapping {@code check}.
     *
     * @param semanticModel the semantic model of the initializer's module
     * @param initializer   the variable's initializer expression
     * @return the constructed class, or empty when the initializer is not an explicit {@code new} of a class
     */
    public static Optional<ClassSymbol> explicitNewClass(SemanticModel semanticModel, ExpressionNode initializer) {
        ExpressionNode expression = initializer instanceof CheckExpressionNode checkExpression
                ? checkExpression.expression() : initializer;
        if (!(expression instanceof ExplicitNewExpressionNode newExpression)) {
            return Optional.empty();
        }
        return semanticModel.symbol(newExpression.typeDescriptor())
                .map(symbol -> symbol instanceof TypeSymbol typeSymbol ? getRawType(typeSymbol) : symbol)
                .filter(ClassSymbol.class::isInstance)
                .map(ClassSymbol.class::cast);
    }

    public static TypeSymbol getRawType(TypeSymbol typeDescriptor) {
        if (typeDescriptor.typeKind() == TypeDescKind.INTERSECTION) {
            return getRawType(((IntersectionTypeSymbol) typeDescriptor).effectiveTypeDescriptor());
        }
        if (typeDescriptor.typeKind() == TypeDescKind.TYPE_REFERENCE) {
            TypeReferenceTypeSymbol typeRef = (TypeReferenceTypeSymbol) typeDescriptor;
            if (typeRef.typeDescriptor().typeKind() == TypeDescKind.INTERSECTION) {
                return getRawType(((IntersectionTypeSymbol) typeRef.typeDescriptor()).effectiveTypeDescriptor());
            }
            TypeSymbol rawType = typeRef.typeDescriptor();
            if (rawType.typeKind() == TypeDescKind.TYPE_REFERENCE) {
                return getRawType(rawType);
            }
            return rawType;
        }
        return typeDescriptor;
    }

    /**
     * Returns the class a variable's initializer produces, such as {@code openai:ModelProvider} for
     * {@code final ai:ModelProvider model = check new openai:ModelProvider(...)}. Falls back to the declared type.
     *
     * @param semanticModel the semantic model of the variable's module
     * @param modulePart    the root node of the document declaring the variable, or null if unknown
     * @param variable      the variable to resolve
     * @return the constructed class, or the declared type descriptor
     */
    public static TypeSymbol getConstructedType(SemanticModel semanticModel, ModulePartNode modulePart,
                                                VariableSymbol variable) {
        TypeSymbol declaredType = variable.typeDescriptor();
        if (modulePart == null || variable.getLocation().isEmpty()) {
            return declaredType;
        }
        NonTerminalNode node = modulePart.findNode(variable.getLocation().get().textRange());
        while (node != null && !(node instanceof ModuleVariableDeclarationNode)
                && !(node instanceof VariableDeclarationNode)) {
            node = node.parent();
        }
        Optional<ExpressionNode> initializer = node instanceof ModuleVariableDeclarationNode moduleVar
                ? moduleVar.initializer()
                : node instanceof VariableDeclarationNode localVar ? localVar.initializer() : Optional.empty();
        return initializer.flatMap(semanticModel::typeOf)
                .filter(type -> getRawType(type) instanceof ClassSymbol)
                .orElse(declaredType);
    }

    /**
     * Retrieves the document from the given project and location.
     *
     * @param project  the project to retrieve the document from
     * @param location the location of the document
     * @return the document at the specified location, or null if the file does not belong to the current project
     */
    public static Document getDocument(Project project, Location location) {
        try {
            DocumentId documentId = project.documentId(
                    project.kind() == ProjectKind.SINGLE_FILE_PROJECT ? project.sourceRoot() :
                            project.sourceRoot().resolve(location.lineRange().fileName()));
            return project.currentPackage().module(documentId.moduleId()).document(documentId);
        } catch (ProjectException ex) {
            return findDocument(project, location, null).orElse(null);
        }
    }

    /**
     * Finds the document a location points into, within one module of the package when {@code moduleName} is given.
     * A file name shared by documents in different modules is resolved through the module; an ambiguous match
     * returns empty.
     *
     * @param project    the project to search
     * @param location   the location, e.g. a symbol's
     * @param moduleName the owning module's name, or {@code null} to search every module
     * @return the document, if exactly one matches
     */
    public static Optional<Document> findDocument(Project project, Location location, String moduleName) {
        String locationFileName = location.lineRange().fileName().replace('\\', '/');
        List<Document> exactMatches = new ArrayList<>();
        List<Document> suffixMatches = new ArrayList<>();
        for (Module module : project.currentPackage().modules()) {
            if (moduleName != null && !module.moduleName().toString().equals(moduleName)) {
                continue;
            }
            for (DocumentId documentId : module.documentIds()) {
                Document document = module.document(documentId);
                String documentPath = project.documentPath(documentId)
                        .map(Path::toString)
                        .orElse(document.name())
                        .replace('\\', '/');
                if (document.name().equals(locationFileName) || documentPath.equals(locationFileName)) {
                    exactMatches.add(document);
                } else if (documentPath.endsWith("/" + locationFileName)) {
                    suffixMatches.add(document);
                }
            }
        }
        if (exactMatches.size() == 1) {
            return Optional.of(exactMatches.getFirst());
        }
        if (!exactMatches.isEmpty() || suffixMatches.size() != 1) {
            return Optional.empty();
        }
        return Optional.of(suffixMatches.getFirst());
    }

    /***
     * Check whether the given line range is within a do clause.
     *
     * @param workspaceManager the workspace manager
     * @param filePath the file path
     * @param lineRange the line range
     * @return true if the line range is within a do clause, false otherwise
     */
    public static boolean withinDoClause(WorkspaceManager workspaceManager, Path filePath, LineRange lineRange) {
        try {
            workspaceManager.loadProject(filePath);
            Document document = workspaceManager.document(filePath).orElseThrow();
            int startPos = document.textDocument().textPositionFrom(lineRange.startLine());
            int endPos = document.textDocument().textPositionFrom(lineRange.endLine());
            ModulePartNode node = document.syntaxTree().rootNode();
            NonTerminalNode currentNode = node.findNode(TextRange.from(startPos, endPos - startPos),
                    true);
            return withinDoClause(currentNode);
        } catch (Throwable t) {
            return false;
        }
    }

    /**
     * Check whether the given node is within a do clause.
     *
     * @param node the node to check
     * @return true if the node is within a do clause, false otherwise
     */
    public static boolean withinDoClause(NonTerminalNode node) {
        while (node != null) {
            if (node.kind() == SyntaxKind.DO_STATEMENT) {
                return ((DoStatementNode) node).onFailClause().isPresent();
            }
            node = node.parent();
        }
        return false;
    }

    /**
     * Generates the URL for the icon in the Ballerina central.
     *
     * @param orgName     the organization name
     * @param packageName the package name
     * @param versionName the version name
     * @return the URL for the icon
     */
    public static String generateIcon(String orgName, String packageName, String versionName) {
        return String.format(CENTRAL_ICON_URL, orgName, packageName, versionName);
    }

    /**
     * Extracts the database-specific icon URL from the persist client class by inspecting its fields.
     * The persist-generated client always has a private field (e.g., {@code private final postgresql:Client dbClient})
     * whose type's module carries the DB driver package info (org, packageName, version).
     *
     * @param persistClientClassSymbol the ClassSymbol of the persist-generated Client class
     * @return an Optional containing the icon URL for the underlying DB driver, or empty if not found
     */
    public static Optional<String> getPersistDatabaseIcon(ClassSymbol persistClientClassSymbol) {
        for (Map.Entry<String, ClassFieldSymbol> entry : persistClientClassSymbol.fieldDescriptors().entrySet()) {
            if (!PERSIST_DB_CLIENT_FIELD.equals(entry.getKey())) {
                continue;
            }
            ClassFieldSymbol fieldSymbol = entry.getValue();
            TypeSymbol fieldType = getRawType(fieldSymbol.typeDescriptor());
            if (!(fieldType instanceof ClassSymbol)) {
                continue;
            }
            Optional<ModuleSymbol> moduleOpt = fieldType.getModule();
            if (moduleOpt.isEmpty()) {
                continue;
            }
            ModuleID id = moduleOpt.get().id();
            if (!PERSIST_DB_DRIVERS.contains(id.orgName() + "/" + id.packageName())) {
                continue;
            }
            return Optional.of(generateIcon(id.orgName(), id.packageName(), id.version()));

        }
        return Optional.empty();
    }

    /**
     * Check whether the given type is a subtype of the target type.
     *
     * @param source the source type
     * @param target the target type
     * @return true if the source type is a subtype of the target type, false otherwise
     */
    public static boolean subTypeOf(TypeSymbol source, TypeSymbol target) {
        TypeSymbol sourceRawType = CommonUtils.getRawType(source);
        switch (sourceRawType.typeKind()) {
            case UNION -> {
                UnionTypeSymbol unionTypeSymbol = (UnionTypeSymbol) sourceRawType;
                return unionTypeSymbol.memberTypeDescriptors().stream().anyMatch(type -> subTypeOf(type, target));
            }
            case TYPEDESC -> {

            }
            case INTERSECTION -> {
                IntersectionTypeSymbol intersectionTypeSymbol = (IntersectionTypeSymbol) sourceRawType;
                return intersectionTypeSymbol.memberTypeDescriptors().stream()
                        .anyMatch(t -> subTypeOf(t, target));
            }
            case TYPE_REFERENCE -> {
                return subTypeOf(sourceRawType, target);
            }
            default -> {
                return sourceRawType.subtypeOf(target);
            }
        }
        return sourceRawType.subtypeOf(target);
    }

    //TODO: Remove this once the diagnostic helper is exposed to LS extensions
    public static Diagnostic transformBallerinaDiagnostic(io.ballerina.tools.diagnostics.Diagnostic diag) {
        DiagnosticInfo diagnosticInfo = diag.diagnosticInfo();
        return createDiagnostic(diag.message(), diag.location().lineRange(), diagnosticInfo.code(),
                diagnosticInfo.severity());
    }

    public static Diagnostic createDiagnostic(String message, LineRange lineRange, DiagnosticErrorCode errorCode) {
        return createDiagnostic(message, lineRange, errorCode.diagnosticId(), errorCode.severity());
    }

    public static Diagnostic createDiagnostic(String message, LineRange lineRange, String code,
                                              io.ballerina.tools.diagnostics.DiagnosticSeverity severity) {
        int startLine = lineRange.startLine().line();
        int startChar = lineRange.startLine().offset();
        int endLine = lineRange.endLine().line();
        int endChar = lineRange.endLine().offset();

        endLine = (endLine <= 0) ? startLine : endLine;
        endChar = (endChar <= 0) ? startChar + 1 : endChar;

        Range range = new Range(new Position(startLine, startChar), new Position(endLine, endChar));
        Diagnostic diagnostic = new Diagnostic(range, message, null, null, code);

        switch (severity) {
            case ERROR -> diagnostic.setSeverity(DiagnosticSeverity.Error);
            case WARNING -> diagnostic.setSeverity(DiagnosticSeverity.Warning);
            case HINT -> diagnostic.setSeverity(DiagnosticSeverity.Hint);
            case INFO -> diagnostic.setSeverity(DiagnosticSeverity.Information);
            default -> {
                // Ignored
            }
        }
        return diagnostic;
    }

    /**
     * Get the line range of a block node, excluding the opening and closing braces if they exist.
     *
     * @param node the block node
     * @return the line range of the block node
     */
    public static LineRange getLineRangeOfBlockNode(NonTerminalNode node) {
        ChildNodeList children = node.children();
        int size = children.size();

        if (size < 2) {
            return node.lineRange();
        }

        Node startToken = children.get(0);
        Node endToken = children.get(size - 1);

        if (startToken.kind() == SyntaxKind.OPEN_BRACE_TOKEN && endToken.kind() == SyntaxKind.CLOSE_BRACE_TOKEN) {
            return LineRange.from(node.lineRange().fileName(), startToken.lineRange().endLine(),
                    endToken.lineRange().startLine());
        }
        return node.lineRange();
    }

    /**
     * Checks if the given symbol belongs to the default package.
     *
     * @param symbol     the symbol to check
     * @param moduleInfo the module descriptor of the current module
     * @return true if the symbol belongs to the default package, false otherwise
     * @see #isDefaultPackage(String, String, ModuleInfo)
     */
    public static boolean isDefaultPackage(Symbol symbol, ModuleInfo moduleInfo) {
        Optional<ModuleID> moduleId = symbol.getModule().map(ModuleSymbol::id);
        return moduleId.filter(
                moduleID -> isDefaultPackage(moduleID.orgName(), moduleID.moduleName(), moduleInfo)).isPresent();
    }

    /**
     * Checks if the given module is the default package.
     *
     * @param orgName     the organization name
     * @param packageName the package name
     * @param moduleInfo  the module descriptor of the current module
     * @return true if the module is the default package, false otherwise
     */
    public static boolean isDefaultPackage(String orgName, String packageName, ModuleInfo moduleInfo) {
        return (orgName.equals(moduleInfo.org()) && packageName.equals(moduleInfo.packageName()));
    }

    /**
     * Checks if the given line position is after another line position.
     *
     * @param position the line position to check
     * @param other    the other line position to compare against
     * @return true if the given line position is after the other line position, false otherwise
     */
    public static boolean isLinePositionAfter(LinePosition position, LinePosition other) {
        return position.line() > other.line() ||
                (position.line() == other.line() && position.offset() > other.offset());
    }

    /**
     * Checks if the given type name has a return type.
     *
     * @param typeName the type name to check
     * @return true if the type name has a return type, false otherwise
     */
    public static boolean hasReturn(String typeName) {
        return !typeName.equals("()");
    }

    /**
     * Generates the URI for the given source path.
     *
     * @param sourcePath the source path
     * @return the generated URI as a string
     */
    public static String getExprUri(String sourcePath) {
        String exprUriString = "expr" + Paths.get(sourcePath).toUri().toString().substring(4);
        return URI.create(exprUriString).toString();
    }

    /**
     * Generates a comma-separated list of import statements required for the given type symbol.
     *
     * @param typeSymbol the type symbol to analyze
     * @param moduleInfo the module information of the current module
     * @return an Optional containing comma-separated list of import statements, or empty if no imports needed
     */
    public static Optional<String> getImportStatements(TypeSymbol typeSymbol, ModuleInfo moduleInfo) {
        // Insertion-ordered, so the joined string follows the type walk rather than hash order. A reader
        // allocates prefixes in the order it parses them, and the first claimant keeps the natural segment --
        // so a hashed order makes which of two colliding modules gets aliased vary between runs.
        Set<String> imports = new LinkedHashSet<>();
        analyzeTypeSymbolForImports(imports, typeSymbol, moduleInfo);
        if (imports.isEmpty()) {
            return Optional.empty();
        }
        return Optional.of(String.join(",", imports));
    }

    private static void analyzeTypeSymbolForImports(Set<String> imports, TypeSymbol typeSymbol,
                                                    ModuleInfo moduleInfo) {
        switch (typeSymbol.typeKind()) {
            case UNION -> {
                UnionTypeSymbol unionTypeSymbol = (UnionTypeSymbol) typeSymbol;
                unionTypeSymbol.memberTypeDescriptors()
                        .forEach(memberType -> analyzeTypeSymbolForImports(imports, memberType, moduleInfo));
            }
            case INTERSECTION -> {
                IntersectionTypeSymbol intersectionTypeSymbol = (IntersectionTypeSymbol) typeSymbol;
                intersectionTypeSymbol.memberTypeDescriptors()
                        .forEach(memberType -> analyzeTypeSymbolForImports(imports, memberType, moduleInfo));
            }
            case TABLE -> {
                TableTypeSymbol tableTypeSymbol = (TableTypeSymbol) typeSymbol;
                analyzeTypeSymbolForImports(imports, tableTypeSymbol.rowTypeParameter(), moduleInfo);
                tableTypeSymbol.keyConstraintTypeParameter()
                        .ifPresent(keyType -> analyzeTypeSymbolForImports(imports, keyType, moduleInfo));
            }
            case TUPLE -> {
                TupleTypeSymbol tupleTypeSymbol = (TupleTypeSymbol) typeSymbol;
                tupleTypeSymbol.memberTypeDescriptors()
                        .forEach(memberType -> analyzeTypeSymbolForImports(imports, memberType, moduleInfo));
            }
            case STREAM -> {
                StreamTypeSymbol streamTypeSymbol = (StreamTypeSymbol) typeSymbol;
                analyzeTypeSymbolForImports(imports, streamTypeSymbol.typeParameter(), moduleInfo);
                analyzeTypeSymbolForImports(imports, streamTypeSymbol.completionValueTypeParameter(), moduleInfo);
            }
            case FUTURE -> {
                FutureTypeSymbol futureTypeSymbol = (FutureTypeSymbol) typeSymbol;
                futureTypeSymbol.typeParameter()
                        .ifPresent(typeParam -> analyzeTypeSymbolForImports(imports, typeParam, moduleInfo));
            }
            case TYPEDESC -> {
                TypeDescTypeSymbol typeDescTypeSymbol = (TypeDescTypeSymbol) typeSymbol;
                typeDescTypeSymbol.typeParameter()
                        .ifPresent(typeParam -> analyzeTypeSymbolForImports(imports, typeParam, moduleInfo));
            }
            case ARRAY -> {
                ArrayTypeSymbol arrayTypeSymbol = (ArrayTypeSymbol) typeSymbol;
                analyzeTypeSymbolForImports(imports, arrayTypeSymbol.memberTypeDescriptor(), moduleInfo);
            }
            case MAP -> {
                MapTypeSymbol memberTypeSymbol = (MapTypeSymbol) typeSymbol;
                analyzeTypeSymbolForImports(imports, memberTypeSymbol.typeParam(), moduleInfo);
            }
            default -> {
                Optional<ModuleSymbol> moduleSymbol = typeSymbol.getModule();
                if (moduleSymbol.isEmpty()) {
                    return;
                }
                ModuleID moduleId = moduleSymbol.get().id();
                String orgName = moduleId.orgName();
                String packageName = moduleId.packageName();
                String moduleName = moduleId.moduleName();
                String modulePrefix = moduleId.modulePrefix();

                if (isPredefinedLangLib(orgName, packageName) || isAnnotationLangLib(orgName, packageName) ||
                        isWithinCurrentModule(moduleInfo, orgName, packageName, moduleName)) {
                    return;
                }

                // Check if this is within the current package
                if (orgName.equals(moduleInfo.org()) && modulePrefix.equals((moduleInfo.moduleName()))) {
                    imports.add(getImportStatement("", packageName, modulePrefix));
                } else {
                    imports.add(getImportStatement(orgName, packageName, moduleName));
                }
            }
        }
    }

    private static boolean isAnnotationLangLib(String orgName, String packageName) {
        return orgName.equals(CommonUtil.BALLERINA_ORG_NAME) && packageName.equals("lang.annotations");
    }

    /**
     * Renders an imports map back into the {@code importStatements} string carried by {@link FunctionData} and
     * {@link ParameterData}, as {@code prefix=org/module} entries.
     *
     * <p>
     * The qualifier is written out with the module because it is not derivable from it: two modules ending in the
     * same dot-segment share a natural qualifier, so the one a signature was actually rendered under has to be
     * stated. An entry without a qualifier still parses — see {@link #parseImportStatements} — which is what lets
     * index-generated strings keep working unchanged.
     * </p>
     *
     * @param imports qualifier -> {@code org/module}
     * @return the encoded string, or null when there is nothing to import
     */
    public static String encodeImportStatements(Map<String, String> imports) {
        if (imports == null || imports.isEmpty()) {
            return null;
        }
        return imports.entrySet().stream()
                .map(entry -> {
                    // Only a renamed qualifier is written out. One that is the module's own last dot-segment is
                    // what a reader derives anyway, so leaving it implicit keeps every entry that names no
                    // colliding module in the shape it has always had -- the index included.
                    String signature = entry.getValue().split(":")[0];
                    String module = signature.contains("/")
                            ? signature.substring(signature.indexOf('/') + 1) : signature;
                    return entry.getKey().equals(ModuleAliasResolver.selfPrefix(module))
                            ? entry.getValue()
                            : entry.getKey() + IMPORT_QUALIFIER_SEPARATOR + entry.getValue();
                })
                .collect(Collectors.joining(","));
    }

    /**
     * Parses an {@code importStatements} string into the {@code prefix -> org/module} map the model carries.
     *
     * <p>
     * Accepts both shapes. A {@code prefix=org/module} entry keeps the qualifier the type text was rendered under,
     * so the two agree. A bare {@code org/module} entry — everything the index holds today — falls back to the
     * module's natural dot-segment, and to an allocated one if that is already claimed by another module in the same
     * string, which keeps the second module from displacing the first and losing its import.
     * </p>
     *
     * @param importStatements the encoded imports, may be null
     * @return qualifier -> {@code org/module}, never null
     */
    public static Map<String, String> parseImportStatements(String importStatements) {
        Map<String, String> imports = new LinkedHashMap<>();
        if (importStatements == null || importStatements.isBlank()) {
            return imports;
        }
        for (String entry : importStatements.split(",")) {
            String importStatement = entry.trim();
            if (importStatement.isEmpty()) {
                continue;
            }
            int separator = importStatement.indexOf(IMPORT_QUALIFIER_SEPARATOR);
            if (separator > 0) {
                imports.put(importStatement.substring(0, separator),
                        importStatement.substring(separator + 1));
                continue;
            }
            // The entry is kept verbatim, version and all: a value may carry one -- the client echoes back the
            // module id it was given -- and the pull path reads it to resolve the package without asking Central
            // which version is latest. Only the prefix is derived here, and that derivation ignores the tail.
            String signature = importStatement.split(":")[0];
            String module = signature.contains("/")
                    ? signature.substring(signature.indexOf('/') + 1) : signature;
            if (module.isEmpty()) {
                continue;
            }
            if (imports.containsValue(importStatement)) {
                continue;
            }
            imports.put(ModuleAliasResolver.allocatePrefix(module, imports.keySet()), importStatement);
        }
        return imports;
    }

    /**
     * Generates the import statement  of the format `<org>/<package>[.<module>]`.
     *
     * @param orgName     the organization name
     * @param packageName the package name
     * @param moduleName  the module name
     * @return the import statement
     */
    public static String getImportStatement(String orgName, String packageName, String moduleName) {
        StringBuilder importStatement = new StringBuilder();
        if (!orgName.isEmpty()) {
            importStatement.append(orgName).append("/");
        }
        if (moduleName != null && moduleName.startsWith(packageName + ".")) {
            importStatement.append(moduleName);
        } else if (moduleName != null && !packageName.equals(moduleName)) {
            importStatement.append(packageName).append(".").append(moduleName);
        } else {
            importStatement.append(packageName);
        }
        return importStatement.toString();
    }

    /**
     * Escapes reserved-keyword segments of a dot-separated module name for source emission, e.g.
     * "hubspot.crm.import" -> "hubspot.crm.'import".
     *
     * @param moduleName the dot-separated module name
     * @return the module name with each reserved-keyword sub-segment escaped
     */
    public static String escapeModuleName(String moduleName) {
        String[] segments = moduleName.split("\\.", -1);
        StringBuilder result = new StringBuilder();
        for (int i = 0; i < segments.length; i++) {
            if (i > 0) {
                result.append(".");
            }
            result.append(i == 0 ? segments[i] : CommonUtil.escapeReservedKeyword(segments[i]));
        }
        return result.toString();
    }

    /**
     * Reverses {@link #escapeModuleName(String)} by stripping the escape quote from each dot-separated segment.
     * Used to normalize a module name read from source (whose identifier tokens carry the leading quote) back to
     * its raw form before comparison.
     *
     * @param moduleName the possibly-escaped dot-separated module name
     * @return the raw module name
     */
    public static String unescapeModuleName(String moduleName) {
        return Arrays.stream(moduleName.split("\\.", -1))
                .map(CommonUtil::unescapeReservedKeyword)
                .collect(Collectors.joining("."));
    }

    /**
     * Escapes reserved-keyword segments of the module name in a raw import statement (e.g.
     * {@code ballerinax/hubspot.crm.import} -> {@code ballerinax/hubspot.crm.'import}) so the emitted import line is
     * valid Ballerina. Any org prefix and trailing {@code as <alias>} clause are preserved verbatim.
     * <p>
     * This is an emission-time helper.
     *
     * @param importStatement the raw import statement ({@code [org/]module[.sub][ as alias]})
     * @return the import statement with reserved-keyword module segments escaped
     */
    public static String escapeImportStatement(String importStatement) {
        String rest = importStatement;
        String alias = "";
        int asIndex = rest.indexOf(" as ");
        if (asIndex != -1) {
            alias = rest.substring(asIndex);
            rest = rest.substring(0, asIndex);
        }
        int slashIndex = rest.indexOf('/');
        String orgPrefix = slashIndex != -1 ? rest.substring(0, slashIndex + 1) : "";
        String module = slashIndex != -1 ? rest.substring(slashIndex + 1) : rest;
        return orgPrefix + escapeModuleName(module) + alias;
    }

    /**
     * Checks if the given module is a predefined language library.
     *
     * @param orgName     the organization name
     * @param packageName the package name
     * @return true if the module is a predefined language library, false otherwise
     */
    public static boolean isPredefinedLangLib(String orgName, String packageName) {
        return orgName.equals(CommonUtil.BALLERINA_ORG_NAME) &&
                CommonUtil.PRE_DECLARED_LANG_LIBS.contains(packageName);
    }

    private static boolean isWithinCurrentModule(ModuleInfo defaultModuleInfo, String orgName, String packageName,
                                                 String moduleName) {
        return orgName.equals(defaultModuleInfo.org()) &&
                packageName.equals(defaultModuleInfo.packageName()) &&
                moduleName.equals(defaultModuleInfo.moduleName());
    }

    /**
     * Checks if the given symbol is within the given package.
     *
     * @param symbol     the symbol to check
     * @param moduleInfo the module descriptor of the current module
     * @return true if the symbol is within the given package, false otherwise
     */
    public static boolean isWithinPackage(Symbol symbol, ModuleInfo moduleInfo) {
        if (symbol.getModule().isEmpty()) {
            return false;
        }
        ModuleID moduleID = symbol.getModule().get().id();
        return moduleID.orgName().equals(moduleInfo.org()) &&
                moduleID.packageName().equals(moduleInfo.packageName());
    }

    /**
     * Checks if the given symbol is within the given package module.
     *
     * @param symbol     the symbol to check
     * @param moduleInfo the module descriptor of the current module
     * @return true if the symbol is within the given package module, false otherwise
     */
    public static boolean isWithinPackageModule(Symbol symbol, ModuleInfo moduleInfo) {
        if (symbol.getModule().isEmpty()) {
            return false;
        }
        ModuleID moduleID = symbol.getModule().get().id();
        return moduleID.orgName().equals(moduleInfo.org()) &&
                moduleID.packageName().equals(moduleInfo.packageName()) &&
                moduleID.moduleName().equals(moduleInfo.moduleName());
    }

    /**
     * Converts a multi-line string into a formatted Ballerina documentation. Each line starts with a "#".
     *
     * @param text The input string.
     * @return The formatted Ballerina documentation string.
     */
    public static String convertToBalDocs(String text) {
        // Split the input text into lines
        String[] lines = text.split("\n");

        // Use StringBuilder for efficient string manipulation
        StringBuilder formattedComment = new StringBuilder();

        // Add "#" before each line and append to the result
        for (String line : lines) {
            formattedComment.append("# ").append(line).append(System.lineSeparator());
        }

        // Convert StringBuilder to String and return
        return formattedComment.toString();
    }

    /**
     * Checks if the given function symbol is a value language library function.
     *
     * @param functionSymbol the function symbol to check
     * @return true if the function symbol is a value language library function, false otherwise
     */
    public static boolean isValueLangLibFunction(FunctionSymbol functionSymbol) {
        Optional<ModuleSymbol> module = functionSymbol.getModule();
        if (module.isEmpty()) {
            return false;
        }
        ModuleID id = module.get().id();
        return id.orgName().equals(BALLERINA_ORG_NAME) && id.packageName().startsWith(LANG_LIB_PREFIX);
    }

    /**
     * Check whether the given symbol is a http module.
     *
     * @param symbol symbol to check
     * @return true if the symbol is a http module, false otherwise
     */
    public static boolean isHttpModule(Symbol symbol) {
        Optional<ModuleSymbol> module = symbol.getModule();
        if (module.isEmpty()) {
            return false;
        }

        ModuleID moduleId = module.get().id();
        return moduleId.orgName().equals(CommonUtils.BALLERINA_ORG_NAME) && moduleId.packageName().equals("http");
    }

    public static boolean isBallerinaAiModule(Symbol symbol) {
        Optional<ModuleSymbol> module = symbol.getModule();
        if (module.isEmpty()) {
            return false;
        }

        ModuleID moduleId = module.get().id();
        return moduleId.orgName().equals(CommonUtils.BALLERINA_ORG_NAME) && moduleId.packageName().equals("ai");
    }

    public static boolean isNaturalExpressionBodiedFunction(SyntaxTree syntaxTree, FunctionSymbol functionSymbol) {
        if (functionSymbol.getLocation().isEmpty()) {
            return false;
        }
        NonTerminalNode node = getNode(syntaxTree, functionSymbol.getLocation().get().textRange());
        if (node.kind() != SyntaxKind.FUNCTION_DEFINITION) {
            return false;
        }
        FunctionDefinitionNode functionDefNode = (FunctionDefinitionNode) node;
        return BallerinaCompilerApi.getInstance().isNaturalExpressionBodiedFunction(functionDefNode);
    }

    /**
     * Checks whether the given function definition can be opened as a data mapper. A data mapper is an
     * expression-bodied function that is not a natural expression function.
     *
     * @param functionDefNode the function definition node
     * @return true if the function definition is a data mapper, false otherwise
     */
    public static boolean isDataMapperFunction(FunctionDefinitionNode functionDefNode) {
        return functionDefNode.functionBody().kind() == SyntaxKind.EXPRESSION_FUNCTION_BODY
                && !BallerinaCompilerApi.getInstance().isNaturalExpressionBodiedFunction(functionDefNode);
    }

    /**
     * Checks whether the given function symbol is a data mapper declared in the `data_mappings.bal` file of the given
     * module.
     *
     * @param functionSymbol the function symbol
     * @param module         the module that declares the function
     * @return true if the function is a data mapper, false otherwise
     */
    public static boolean isDataMapperFunction(FunctionSymbol functionSymbol, Module module) {
        return isDeclaredInDataMappingsFile(functionSymbol)
                && isDataMapperFunction(functionSymbol, dataMappingsDocument(module).orElse(null));
    }

    /**
     * Checks whether the given function symbol is a data mapper declared in the given `data_mappings.bal` document.
     * Returns false when the symbol location does not resolve to a function with the same name, for example when the
     * symbol comes from a different snapshot of the document.
     *
     * @param functionSymbol  the function symbol
     * @param dataMappingsDoc the `data_mappings.bal` document of the declaring module, or {@code null} if it has none
     * @return true if the function is a data mapper, false otherwise
     */
    public static boolean isDataMapperFunction(FunctionSymbol functionSymbol, Document dataMappingsDoc) {
        if (dataMappingsDoc == null || !isDeclaredInDataMappingsFile(functionSymbol)) {
            return false;
        }
        TextRange textRange = functionSymbol.getLocation().get().textRange();
        SyntaxTree syntaxTree = dataMappingsDoc.syntaxTree();
        if (textRange.endOffset() > syntaxTree.rootNode().textRangeWithMinutiae().endOffset()) {
            return false;
        }
        NonTerminalNode node = getNode(syntaxTree, textRange);
        return node instanceof FunctionDefinitionNode functionDefNode
                && functionSymbol.nameEquals(functionDefNode.functionName().text())
                && isDataMapperFunction(functionDefNode);
    }

    /**
     * Returns the `data_mappings.bal` document of the given module.
     *
     * @param module the module
     * @return the `data_mappings.bal` document, if the module has one
     */
    public static Optional<Document> dataMappingsDocument(Module module) {
        return module.documentIds().stream()
                .map(module::document)
                .filter(document -> document.name().equals(DATA_MAPPINGS_FILE_NAME))
                .findFirst();
    }

    /**
     * Checks whether the given symbol is declared in a `data_mappings.bal` file.
     *
     * @param symbol the symbol
     * @return true if the symbol is declared in a `data_mappings.bal` file, false otherwise
     */
    public static boolean isDeclaredInDataMappingsFile(Symbol symbol) {
        Optional<Location> location = symbol.getLocation();
        if (location.isEmpty()) {
            return false;
        }
        String fileName = location.get().lineRange().fileName().replace('\\', '/');
        return fileName.equals(DATA_MAPPINGS_FILE_NAME) || fileName.endsWith("/" + DATA_MAPPINGS_FILE_NAME);
    }

    public static String getClassType(String packageName, String clientName) {
        String importPrefix = packageName.substring(packageName.lastIndexOf('.') + 1);
        return String.format("%s:%s", importPrefix, clientName);
    }

    /**
     * Returns the specified position if not null, or the end of the document otherwise.
     *
     * @param position The line position to check; if not null, it is returned as is
     * @param document The document to get the end position from if the position parameter is null
     * @return The original position if not null, or the line position at the end of the document
     */
    public static LinePosition getPosition(LinePosition position, Document document) {
        if (position != null) {
            return position;
        }

        // Get the end of the document
        TextDocument textDocument = document.textDocument();
        int textPosition = textDocument.toCharArray().length;
        return textDocument.linePositionFrom(textPosition);
    }

    /**
     * Extracts the default module prefix from a package name. The prefix is the last segment of the package name after
     * splitting by dots.
     *
     * @param packageName The fully qualified package name to extract the prefix from
     * @return The last segment of the package name as the default module prefix
     */
    public static String getDefaultModulePrefix(String packageName) {
        String[] parts = packageName.split("\\.");
        return parts.length > 0 ? parts[parts.length - 1] : packageName;
    }

    /**
     * Returns the module prefix used to reference a module in source, escaping it when it is a reserved keyword.
     * Predefined language-library prefixes (e.g. {@code int}, {@code error}) are keywords but are legal unescaped
     * as module qualifiers, so they are left as-is.
     * <p>
     * This is an emission-time helper: the returned value is meant to be written into generated Ballerina source.
     *
     * @param orgName    the organization name
     * @param moduleName the fully qualified module name
     * @return the (possibly escaped) module prefix
     */
    public static String escapeModulePrefix(String orgName, String moduleName) {
        String prefix = getDefaultModulePrefix(moduleName);
        return isPredefinedLangLib(orgName, moduleName) ? prefix : CommonUtil.escapeReservedKeyword(prefix);
    }

    /**
     * Escapes reserved-keyword module qualifiers embedded in a (possibly generic/union/array) type signature so it
     * can be written into generated Ballerina source. A qualifier is the {@code prefix} in a {@code prefix:TypeName}
     * reference. Predefined language-library prefixes (e.g. {@code int:Signed32}, {@code error:StackFrame}) are left
     * unescaped. Already-escaped prefixes are left untouched (idempotent).
     * <p>
     * This is an emission-time helper. The raw signature must be kept for storage/lookup.
     *
     * @param signature the raw type signature (prefixes are the last module segment, e.g. {@code import:Rec})
     * @return the signature with reserved-keyword module qualifiers escaped
     */
    public static String escapeTypeSignatureModulePrefixes(String signature) {
        if (signature == null || signature.indexOf(':') < 0) {
            return signature;
        }
        Matcher matcher = TYPE_MODULE_PREFIX_PATTERN.matcher(signature);
        StringBuilder result = new StringBuilder();
        while (matcher.find()) {
            String prefix = matcher.group(1);
            String replacement = CommonUtil.PRE_DECLARED_LANG_LIBS.contains(LANG_LIB_PREFIX + prefix)
                    ? prefix : CommonUtil.escapeReservedKeyword(prefix);
            matcher.appendReplacement(result, Matcher.quoteReplacement(replacement) + ":");
        }
        matcher.appendTail(result);
        return result.toString();
    }

    /**
     * Constructs a fully qualified ID from a module descriptor in the format:
     * <org>/<package-name>.<module-name>:<version>
     *
     * @param descriptor The module descriptor to construct ID from
     * @return The formatted ID string
     */
    public static String constructModuleId(ModuleDescriptor descriptor) {
        StringBuilder idBuilder = new StringBuilder();

        // Add organization
        idBuilder.append(descriptor.org().value()).append('/');

        // Add package name
        idBuilder.append(descriptor.name().packageName().value());

        // Add module name if it's not the default module
        String moduleNamePart = descriptor.name().moduleNamePart();
        if (moduleNamePart != null && !moduleNamePart.isEmpty()) {
            idBuilder.append('.').append(moduleNamePart);
        }

        // Add version
        idBuilder.append(':').append(descriptor.version());

        return idBuilder.toString();
    }

    /**
     * Checks whether the given import exists in the given module part node.
     *
     * @param node   module part node
     * @param org    organization name
     * @param module module name
     * @return true if the import exists, false otherwise
     */
    public static boolean importExists(ModulePartNode node, String org, String module) {
        String rawModule = unescapeModuleName(module);
        return node.imports().stream().anyMatch(importDeclarationNode -> {
            String moduleName = importDeclarationNode.moduleName().stream()
                    .map(token -> CommonUtil.unescapeReservedKeyword(token.text()))
                    .collect(Collectors.joining("."));
            return importDeclarationNode.orgName().isPresent() &&
                    org.equals(importDeclarationNode.orgName().get().orgName().text()) &&
                    rawModule.equals(moduleName);
        });
    }

    /**
     * Checks whether the given same-package module import exists in the given module part node.
     * This handles imports of the form {@code import mypackage.submodule;} which have no org name.
     *
     * @param node   module part node
     * @param module full module name (e.g. {@code mypackage.submodule})
     * @return true if the import exists, false otherwise
     */
    public static boolean importExists(ModulePartNode node, String module) {
        String rawModule = unescapeModuleName(module);
        return node.imports().stream().anyMatch(importDeclarationNode -> {
            String moduleName = importDeclarationNode.moduleName().stream()
                    .map(token -> CommonUtil.unescapeReservedKeyword(token.text()))
                    .collect(Collectors.joining("."));
            return importDeclarationNode.orgName().isEmpty() && rawModule.equals(moduleName);
        });
    }

    /**
     * Checks whether the given import exists in the given blangPackage.
     *
     * @param blangPackage blangPackage
     * @param org          organization name
     * @param module       module name
     * @return true if the import exists, false otherwise
     */
    public static boolean importExists(BLangPackage blangPackage, String org, String module) {
        String rawModule = unescapeModuleName(module);
        return blangPackage.imports.stream().anyMatch(importDeclarationNode ->
                org.equals(importDeclarationNode.orgName.value) &&
                        rawModule.equals(importDeclarationNode.pkgNameComps.stream()
                                .map(identifierNode -> CommonUtil.unescapeReservedKeyword(identifierNode.value))
                                .collect(Collectors.joining("."))));
    }

    public static boolean isAiModule(String org, String module) {
        return (BALLERINAX_ORG_NAME.equals(org) || BALLERINA_ORG_NAME.equals(org)) && module.equals(AI);
    }

    public static boolean isAiModelModule(String org, String module) {
        return BALLERINAX_ORG_NAME.equals(org) && (AI.equals(module) || AI_MODULE_NAMES.contains(module));
    }

    public static boolean isAgentClass(Symbol symbol) {
        Optional<ModuleSymbol> optModule = symbol.getModule();
        if (optModule.isEmpty()) {
            return false;
        }
        ModuleID id = optModule.get().id();
        if (!isAiModule(id.orgName(), id.packageName())) {
            return false;
        }

        return symbol.getName().isPresent() && symbol.getName().get().equals(AGENT);
    }

    public static boolean isAiFixedTypedAgent(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && hasAiTypeInclusion(classSymbol, FIXED_TYPED_AGENT_TYPE_NAME);
    }

    public static boolean isAiDependentlyTypedAgent(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && hasAiTypeInclusion(classSymbol, DEPENDENTLY_TYPED_AGENT_TYPE_NAME);
    }

    public static boolean isAiAgentType(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && (hasAiAgentTypeInclusion(classSymbol, BASE_AGENT_TYPE_NAME)
                || hasAiAgentTypeInclusion(classSymbol, FIXED_TYPED_AGENT_TYPE_NAME)
                || hasAiAgentTypeInclusion(classSymbol, DEPENDENTLY_TYPED_AGENT_TYPE_NAME));
    }

    public static boolean isAiKnowledgeBase(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && hasAiTypeInclusion(classSymbol, KNOWLEDGE_BASE_TYPE_NAME);
    }

    public static boolean isAiVectorStore(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && hasAiTypeInclusion(classSymbol, VECTOR_STORE_TYPE_NAME);
    }

    public static boolean isAiModelProvider(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && hasAiTypeInclusion(classSymbol, MODEL_PROVIDER_TYPE_NAME);
    }

    public static boolean isAiEmbeddingProvider(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && hasAiTypeInclusion(classSymbol, EMBEDDING_PROVIDER_TYPE_NAME);
    }

    public static boolean isAiDataLoader(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && hasAiTypeInclusion(classSymbol, DATA_LOADER_TYPE_NAME);
    }

    public static boolean isAiChunker(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && hasAiTypeInclusion(classSymbol, CHUNKER_TYPE_NAME);
    }

    public static boolean isAiMemory(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && (hasAiTypeInclusion(classSymbol, MEMORY_TYPE_NAME) ||
                hasBallerinaxAiTypeInclusion(classSymbol, MEMORY_TYPE_NAME));
    }

    public static boolean isAiMemoryStore(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && hasAiTypeInclusion(classSymbol, ST_MEMORY_STORE_TYPE_NAME);
    }

    /**
     * Checks if the symbol is the {@code ai:A2aToolKit} class, which connects an agent to a remote A2A agent.
     *
     * @param symbol the class or the type of a variable
     * @return true if the symbol is the ai module's A2aToolKit class
     */
    public static boolean isAiA2aToolKit(Symbol symbol) {
        ClassSymbol classSymbol = symbol instanceof TypeSymbol typeSymbol
                && getRawType(typeSymbol) instanceof ClassSymbol rawClass ? rawClass : getClassSymbol(symbol);
        return classSymbol != null && classSymbol.nameEquals(A2A_TOOL_KIT_CLASS_NAME)
                && classSymbol.getModule()
                .map(module -> isAiModule(module.id().orgName(), module.id().packageName())).orElse(false);
    }

    public static boolean isAiMcpBaseToolKit(Symbol symbol) {
        ClassSymbol classSymbol = getClassSymbol(symbol);
        return classSymbol != null && hasAiTypeInclusion(classSymbol, MCP_BASE_TOOL_KIT_TYPE_NAME);
    }

    /**
     * Checks if the given class symbol is a subtype of AbstractPersistClient from the ballerina/persist module.
     *
     * @param semanticModel the semantic model used to resolve types
     * @param functionData  the function data containing module and organization information
     * @param name          the name of the class symbol to check
     * @return true if the class symbol is a subtype of AbstractPersistClient, false otherwise
     */
    public static boolean isPersistClient(SemanticModel semanticModel, FunctionData functionData, String name) {
        Optional<Map<String, Symbol>> moduleTypesOpt = semanticModel.types()
                .typesInModule(functionData.org(), functionData.moduleName(), functionData.version());
        if (moduleTypesOpt.isEmpty()) {
            return false;
        }

        Map<String, Symbol> moduleTypes = moduleTypesOpt.get();
        Symbol symbol = moduleTypes.get(name);
        if (!(symbol instanceof ClassSymbol classSymbol)) {
            return false;
        }

        return isPersistClient(classSymbol, semanticModel);
    }

    /**
     * Looks up a {@link ClassSymbol} by name within the module described by the given {@link FunctionData}.
     * This is used to retrieve the client class (e.g. a persist client) associated with a function call
     * so that additional metadata (like persist model file paths) can be derived from it.
     *
     * @param semanticModel the semantic model of the current compilation
     * @param functionData  function metadata containing the org, module name, and version to look up
     * @param name          the unqualified class name to look up within the module
     * @return an {@link Optional} containing the {@link ClassSymbol} if found, or empty otherwise
     */
    public static Optional<ClassSymbol> getClientClassSymbol(SemanticModel semanticModel, FunctionData functionData,
                                                             String name) {
        // typesInModule builds every type's annotations, which asserts on annotations owned by BIR-loaded deps
        Optional<Symbol> symbol = semanticModel.types()
                .getTypeByName(functionData.org(), functionData.moduleName(), functionData.version(), name);
        if (symbol.isEmpty() || !(symbol.get() instanceof ClassSymbol classSymbol)) {
            return Optional.empty();
        }

        return Optional.of(classSymbol);
    }

    /**
     * Checks if the given class symbol is a subtype of AbstractPersistClient from the ballerina/persist module.
     *
     * @param classSymbol   the class symbol to check
     * @param semanticModel the semantic model used to resolve types
     * @return true if the class symbol is a subtype of AbstractPersistClient, false otherwise
     */
    public static boolean isPersistClient(ClassSymbol classSymbol, SemanticModel semanticModel) {
        Optional<Map<String, Symbol>> persistTypesOpt = semanticModel.types()
                .typesInModule(BALLERINA_ORG_NAME, PERSIST, "");
        if (persistTypesOpt.isEmpty()) {
            return false;
        }

        Map<String, Symbol> persistTypes = persistTypesOpt.get();
        Symbol abstractClientSymbol = persistTypes.get(ABSTRACT_PERSIST_CLIENT);
        if (!(abstractClientSymbol instanceof TypeDefinitionSymbol abstractClientTypeDefSymbol)) {
            return false;
        }

        return classSymbol.subtypeOf(abstractClientTypeDefSymbol.typeDescriptor());
    }

    /**
     * Extracts a user-friendly label for a persist client from its module name.
     *
     * @param packageName the package name of the persist module
     * @param moduleName  the full module name of the persist client
     * @return an Optional containing the formatted client label, or empty if extraction fails
     */
    public static Optional<String> getPersistClientLabel(String packageName, String moduleName) {
        if (packageName == null || packageName.isEmpty() || moduleName == null ||
                !moduleName.startsWith(packageName + ".")) {
            return Optional.empty();
        }
        String modulePartName = moduleName.substring(packageName.length() + 1);
        // The modulePartName follows the pattern <database-type>.<database-name>
        if (modulePartName.isEmpty()) {
            return Optional.empty();
        }
        String[] moduleParts = modulePartName.split("\\.");
        if (moduleParts.length == 2 && !moduleParts[0].isEmpty() && !moduleParts[1].isEmpty()) {
            String dbType = moduleParts[0];
            String dbName = moduleParts[1];
            return Optional.of(getPersistDatabaseName(dbType) + " " + dbName);
        }
        return Optional.empty();
    }

    private static String getPersistDatabaseName(String dbType) {
        // Currently persist supports only PostgreSQL, MySQL and MSSQL
        return switch (dbType.toLowerCase(Locale.getDefault())) {
            case "postgresql" -> "Postgres";
            case "mysql" -> "MySQL";
            case "mssql" -> "MSSQL";
            default -> dbType.substring(0, 1).toUpperCase(Locale.getDefault()) + dbType.substring(1);
        };
    }

    /**
     * Retrieves the file path of the persist model file in the given project directory.
     *
     * @param projectPath the path to the project directory as a string
     * @param classSymbol the class symbol representing the persist model
     * @return an Optional containing the file path if it exists, or empty if not found
     */
    public static Optional<String> getPersistModelFilePath(String projectPath, ClassSymbol classSymbol) {
        if (projectPath == null || projectPath.isEmpty()) {
            return Optional.empty();
        }
        return getPersistModelFilePath(Path.of(projectPath), classSymbol);
    }

    /**
     * Retrieves the file path of the persist model file in the given project directory.
     *
     * @param projectPath the path to the project directory
     * @param classSymbol the class symbol representing the persist model
     * @return an Optional containing the file path if it exists, or empty if not found
     */
    public static Optional<String> getPersistModelFilePath(Path projectPath, ClassSymbol classSymbol) {
        Optional<ModuleSymbol> module = classSymbol.getModule();
        if (module.isEmpty()) {
            return Optional.empty();
        }
        String modelName = module.get().id().modulePrefix();
        Path persistModelPath = projectPath.resolve(PERSIST)
                .resolve(modelName)
                .resolve(DEFAULT_PERSIST_MODEL_FILE)
                .toAbsolutePath();
        if (!Files.exists(persistModelPath)) {
            return Optional.empty();
        }
        return Optional.of(persistModelPath.toString());
    }

    private static ClassSymbol getClassSymbol(Symbol symbol) {
        if (symbol instanceof ClassSymbol classSymbol) {
            return classSymbol;
        }
        TypeSymbol typeDescriptor;
        if (symbol instanceof VariableSymbol variableSymbol) {
            typeDescriptor = variableSymbol.typeDescriptor();
        } else if (symbol instanceof ParameterSymbol parameterSymbol) {
            typeDescriptor = parameterSymbol.typeDescriptor();
        } else {
            return null;
        }
        if (typeDescriptor instanceof TypeReferenceTypeSymbol typeRef
                && typeRef.typeDescriptor() instanceof ClassSymbol classSymbol) {
            return classSymbol;
        }
        return null;
    }

    private static boolean hasAiTypeInclusion(ClassSymbol classSymbol, String includedTypeName) {
        return classSymbol.typeInclusions().stream()
                .filter(typeSymbol -> typeSymbol instanceof TypeReferenceTypeSymbol)
                .map(typeSymbol -> (TypeReferenceTypeSymbol) typeSymbol)
                .filter(typeRef -> typeRef.definition().nameEquals(includedTypeName))
                .map(TypeSymbol::getModule)
                .filter(Optional::isPresent)
                .map(Optional::get)
                .anyMatch(moduleId -> (BALLERINA_ORG_NAME.equals(moduleId.id().orgName())) &&
                        AI.equals(moduleId.id().moduleName()));
    }

    private static boolean hasAiAgentTypeInclusion(ClassSymbol classSymbol, String includedTypeName) {
        return classSymbol.typeInclusions().stream()
                .filter(typeSymbol -> typeSymbol instanceof TypeReferenceTypeSymbol)
                .map(typeSymbol -> (TypeReferenceTypeSymbol) typeSymbol)
                .filter(typeRef -> typeRef.definition().nameEquals(includedTypeName))
                .map(TypeSymbol::getModule)
                .filter(Optional::isPresent)
                .map(Optional::get)
                .anyMatch(moduleSymbol -> isAiModule(moduleSymbol.id().orgName(), moduleSymbol.id().moduleName()));
    }

    private static boolean hasBallerinaxAiTypeInclusion(ClassSymbol classSymbol, String includedTypeName) {
        return classSymbol.typeInclusions().stream()
                .filter(typeSymbol -> typeSymbol instanceof TypeReferenceTypeSymbol)
                .map(typeSymbol -> (TypeReferenceTypeSymbol) typeSymbol)
                .filter(typeRef -> typeRef.definition().nameEquals(includedTypeName))
                .map(TypeSymbol::getModule)
                .filter(Optional::isPresent)
                .map(Optional::get)
                .anyMatch(moduleId -> BALLERINAX_ORG_NAME.equals(moduleId.id().orgName()) &&
                        AI.equals(moduleId.id().moduleName()));
    }

    /**
     * Extracts the default package name from a module signature. i.e. if ballerina/lang.value:1.0.0 -> value,
     * ballerina/io:1.0.0 -> io
     *
     * @param moduleId The module signature to extract the package name from
     * @return The last segment of the module name as the package name
     */
    public static String getPackageName(String moduleId) {
        String moduleName = moduleId.split("/")[1].split(":")[0];
        int lastDot = moduleName.lastIndexOf('.');
        if (lastDot > 0) {
            return moduleName.substring(lastDot + 1);
        }
        return moduleName;
    }

    /**
     * Checks if the given node is a Markdown documentation line.
     *
     * @param node the node to check
     * @return true if the node is a Markdown documentation line, false otherwise
     */
    public static boolean isMarkdownDocumentationLine(Node node) {
        SyntaxKind nodeKind = node.kind();
        return nodeKind == SyntaxKind.MARKDOWN_DOCUMENTATION_LINE ||
                nodeKind == SyntaxKind.MARKDOWN_REFERENCE_DOCUMENTATION_LINE ||
                nodeKind == SyntaxKind.MARKDOWN_DEPRECATION_DOCUMENTATION_LINE;
    }

    /**
     * Gets the view line range for a symbol in a default module if it belongs to the current package or a workspace
     * project.
     *
     * <p>
     * TODO: The API currently relies on the syntax tree to determine the corresponding line range. The communication
     * between the extension and the LS should be improved so it can reuse the go-to-def implementation and use the
     * symbol location instead.
     *
     * @param symbol     the symbol to get the view line range for
     * @param moduleInfo the module descriptor of the current module
     * @param project    the current project
     * @return Optional containing the line range if the symbol is viewable, empty otherwise
     */
    public static Optional<LineRange> getViewLineRange(Symbol symbol, ModuleInfo moduleInfo, Project project) {
        Optional<Location> symbolLocation = symbol.getLocation();
        if (symbolLocation.isEmpty()) {
            return Optional.empty();
        }

        Optional<ModuleID> moduleId = symbol.getModule().map(ModuleSymbol::id);
        if (moduleId.isEmpty()) {
            return Optional.empty();
        }

        ModuleID symbolModule = moduleId.get();
        String symbolOrg = symbolModule.orgName();
        String symbolPackage = symbolModule.packageName();
        // Integrator cannot open flow models for non-default modules.
        if (!symbolModule.moduleName().equals(symbolPackage)) {
            return Optional.empty();
        }
        Location location = symbolLocation.get();

        // Only check if the organization matches
        if (!symbolOrg.equals(moduleInfo.org())) {
            return Optional.empty();
        }

        // Check if the symbol belongs to any module in the current package.
        if (symbolPackage.equals(moduleInfo.packageName())) {
            return findDocument(project, location, symbolModule.moduleName())
                    .flatMap(document -> CommonUtil.findNode(symbol, document.syntaxTree()))
                    .map(Node::lineRange);
        }

        // Check if the symbol is from a sibling workspace project
        BallerinaCompilerApi compilerApi = BallerinaCompilerApi.getInstance();
        Optional<Project> workspaceProject = compilerApi.getWorkspaceProject(project);
        if (workspaceProject.isEmpty()) {
            return Optional.empty();
        }

        List<Project> workspaceProjects = compilerApi.getWorkspaceProjectsInOrder(workspaceProject.get());

        for (Project wsProject : workspaceProjects) {
            String wsPackageName = wsProject.currentPackage().packageName().value();
            if (wsPackageName.equals(symbolPackage)) {
                // Use the sibling project and the symbol's owner module to get the document.
                return findDocument(wsProject, location, symbolModule.moduleName())
                        .flatMap(document -> CommonUtil.findNode(symbol, document.syntaxTree()))
                        .map(Node::lineRange);
            }
        }

        return Optional.empty();
    }

    /**
     * Removes a leading single quote from the given identifier, if present.
     *
     * <p>
     * TODO: The utility assumes that every leading `'` is an escaped identifier. This does not correctly handle
     * inputs where `'` is part of the identifier, such as `\'value`.
     *
     * @param identifier the identifier to process
     * @return the identifier without the leading single quote, or the original identifier if no leading quote exists
     */
    public static String removeQuotedIdentifier(String identifier) {
        return identifier.startsWith("'") ? identifier.substring(1) : identifier;
    }

    /**
     * Extracts the literal content from a Ballerina string template if it does not contain interpolations.
     *
     * <p>This method analyzes string templates (e.g., string `Hello`) and extracts the literal content
     * if no interpolations are present. If interpolations exist (e.g., `string Hello ${name}`),
     * the original value is returned unchanged.
     *
     * @param value the string template value to process
     * @return the extracted literal content wrapped in double quotes if no interpolations are found,
     *         or the original value if it contains interpolations or is not a valid string template
     */
    public static String extractLiteralFromStringTemplate(String value) {
        if (value == null) {
            return null;
        }

        if (!STRING_TEMPLATE_PATTERN.matcher(value).matches() || value.contains("\n") || value.contains("\r")) {
            return value;
        }

        TemplateExpressionNode exprNode = (TemplateExpressionNode) NodeParser.parseExpression(value);
        boolean hasInterpolations = exprNode.content().stream()
                .anyMatch(node -> node instanceof InterpolationNode);

        if (hasInterpolations) {
            return value;
        }

        // The content is text as typed, so its leading and trailing spaces are kept.
        String content = exprNode.content().stream().map(Node::toString).collect(Collectors.joining());
        return DOUBLE_QUOTE + escapeContent(content) + DOUBLE_QUOTE;
    }

    /**
     * Escapes backslashes and double quotes in the given content string.
     *
     * @param content the content string to escape
     * @return the escaped content string
     */
    public static String escapeContent(String content) {
        return content.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    /**
     * Unescapes backslashes and double quotes in the given content string.
     *
     * @param content the content string to unescape
     * @return the unescaped content string
     */
    public static String unescapeContent(String content) {
        return content.replace("\\\"", "\"").replace("\\\\", "\\");
    }

    /**
     * Removes the leading single quote from the specified string if present.
     *
     * @param input the string to be processed
     * @return the string without the leading single quote, or the original string
     */
    public static String removeLeadingSingleQuote(String input) {
        if (input != null && input.startsWith("'")) {
            return input.substring(1);
        }
        return input;
    }

    /**
     * Converts a map to a string representation.
     *
     * @param map the map to convert
     * @return the string representation of the map
     */
    public static String convertMapToString(Map<?, ?> map) {
        if (map == null || map.isEmpty()) {
            return "{}";
        }
        return map.entrySet()
                .stream()
                .map(entry -> entry.getKey() + ": " + entry.getValue())
                .collect(Collectors.joining(", ", "{ ", " }"));
    }

    /**
     * Convert mapping expression to a map.
     *
     * @param mapExpr the map expression node
     * @return the map representation of the mapping expression node
     */
    public static Map<String, Object> convertMappingExprToMap(MappingConstructorExpressionNode mapExpr) {
        Map<String, Object> resultMap = new LinkedHashMap<>();
        for (MappingFieldNode fieldNode : mapExpr.fields()) {
            if (fieldNode instanceof SpecificFieldNode specificFieldNode) {
                String key = specificFieldNode.fieldName().toString().trim();
                Object value = specificFieldNode.valueExpr().map(exprNode -> exprNode.toString().trim())
                        .orElse("");
                resultMap.put(key, value);
            }
        }
        return resultMap;
    }

    /**
     * Directly extracts the default value from a symbol without requiring FunctionDataBuilder.
     * This method contains the core default value extraction logic decoupled from function building.
     *
     * @param paramSymbol     the parameter or record field symbol
     * @param semanticModel   the semantic model of the default module of {@code resolvedPackage} (can be null)
     * @param resolvedPackage the resolved package containing the symbol (can be null)
     * @return the extracted default value as a string
     */
    public static String resolveDefaultValue(Symbol paramSymbol, SemanticModel semanticModel,
                                             Package resolvedPackage) {
        return resolveDefaultValue(paramSymbol, module -> semanticModel, resolvedPackage);
    }

    /**
     * Directly extracts the default value from a symbol without requiring FunctionDataBuilder.
     * This method contains the core default value extraction logic decoupled from function building.
     *
     * @param paramSymbol     the parameter or record field symbol
     * @param semanticModel   supplies the semantic model of the given module, which is the module of the document
     *                        the default is read from. A constant or enum member the default names is resolved by
     *                        its node, which no other model knows. Asked only for such a default (may supply null)
     * @param resolvedPackage the resolved package containing the symbol (can be null)
     * @return the extracted default value as a string
     */
    public static String resolveDefaultValue(Symbol paramSymbol, Function<Module, SemanticModel> semanticModel,
                                             Package resolvedPackage) {
        if (!declaresDefaultValue(paramSymbol)) {
            return "";
        }
        String unknownDefault = "";

        Optional<Location> symbolLocation = paramSymbol.getLocation();
        if (resolvedPackage == null || symbolLocation.isEmpty()) {
            return unknownDefault;
        }
        // The declaration is read from the file the symbol's location names, in the module the symbol belongs to,
        // which need not be the file being edited.
        String moduleName = paramSymbol.getModule().map(module -> module.id().moduleName()).orElse(null);
        Optional<Document> declaringDocument = findDocument(resolvedPackage.project(), symbolLocation.get(),
                moduleName);
        if (declaringDocument.isEmpty()) {
            return unknownDefault;
        }
        Document document = declaringDocument.get();

        ModulePartNode rootNode = document.syntaxTree().rootNode();
        TextRange textRange = symbolLocation.get().textRange();
        NonTerminalNode node = rootNode.findNode(TextRange.from(textRange.startOffset(), textRange.length()));

        ExpressionNode expression;
        switch (node.kind()) {
            case DEFAULTABLE_PARAM -> expression = (ExpressionNode) ((DefaultableParameterNode) node).expression();
            case RECORD_FIELD_WITH_DEFAULT_VALUE -> expression = ((RecordFieldWithDefaultValueNode) node).expression();
            default -> {
                return unknownDefault;
            }
        }

        if (expression instanceof SimpleNameReferenceNode simpleNameReferenceNode) {
            String enumValue = resolveEnumMemberValue(simpleNameReferenceNode, semanticModel.apply(document.module()));
            return enumValue != null ? enumValue : simpleNameReferenceNode.name().text();
        } else if (expression instanceof QualifiedNameReferenceNode qualifiedNameReferenceNode) {
            String enumValue = resolveEnumMemberValue(qualifiedNameReferenceNode,
                    semanticModel.apply(document.module()));
            return enumValue != null ? enumValue :
                    qualifiedNameReferenceNode.modulePrefix().text() + ":" + qualifiedNameReferenceNode.identifier()
                            .text();
        } else {
            return expression.toSourceCode();
        }
    }

    /**
     * Whether a parameter or record field declares a default value. Read from the symbol, so it holds whether or
     * not the source of its module is available. Any other kind of symbol is assumed to declare one, so its default
     * is read from the source, and is unknown when the source cannot be read.
     */
    private static boolean declaresDefaultValue(Symbol symbol) {
        if (symbol instanceof ParameterSymbol parameterSymbol) {
            return parameterSymbol.paramKind() == ParameterKind.DEFAULTABLE;
        }
        if (symbol instanceof RecordFieldSymbol recordFieldSymbol) {
            return recordFieldSymbol.hasDefaultValue();
        }
        return true;
    }

    /**
     * Helper method to find a document in a package by file path.
     */
    public static Document findDocument(Package pkg, String path) {
        if (pkg == null) {
            return null;
        }
        Project project = pkg.project();
        Module defaultModule = pkg.getDefaultModule();
        if (project.kind() == ProjectKind.BALA_PROJECT) {
            // BalaProject.documentId walks the disk to the package root before this same name match.
            for (DocumentId documentId : defaultModule.documentIds()) {
                Document document = defaultModule.document(documentId);
                if (document.name().equals(path)) {
                    return document;
                }
            }
            return null;
        }
        String module = pkg.packageName().value();
        // TODO: Unify the supported for the submodules
        Path docPath = project.sourceRoot().resolve("modules").resolve(module).resolve(path);
        try {
            DocumentId documentId = project.documentId(docPath);
            return defaultModule.document(documentId);
        } catch (RuntimeException ex) {
            return null;
        }
    }

    /**
     * Helper method to resolve the value of the constant or enum member an expression names. Both are read from the
     * symbol, which holds the value whether the member is declared in another file or another package, whose source
     * the declaring module's model does not have.
     */
    private static String resolveEnumMemberValue(ExpressionNode expression, SemanticModel semanticModel) {
        if (semanticModel == null) {
            return null;
        }

        Optional<Symbol> symbolOpt = semanticModel.symbol(expression);
        if (symbolOpt.isEmpty()) {
            return null;
        }

        // An enum member is a constant symbol too
        if (!(symbolOpt.get() instanceof ConstantSymbol constantSymbol)) {
            return null;
        }
        if (constantSymbol.kind() != SymbolKind.CONSTANT && constantSymbol.kind() != SymbolKind.ENUM_MEMBER) {
            return null;
        }
        Object value = constantSymbol.constValue() instanceof ConstantValue constantValue
                ? constantValue.value() : constantSymbol.constValue();
        if (value == null) {
            return null;
        }

        // A string, which the value of an enum member always is, is presented as the literal it is written with
        boolean isString = constantSymbol.kind() == SymbolKind.ENUM_MEMBER
                || getRawType(constantSymbol.broaderTypeDescriptor()).typeKind() == TypeDescKind.STRING;
        return isString ? DOUBLE_QUOTE + escapeContent(String.valueOf(value)) + DOUBLE_QUOTE : String.valueOf(value);
    }

    /**
     * Escapes a form field name to a valid Ballerina identifier by replacing the leading {@code $} with a
     * single quote prefix.
     *
     * @param name the form field name to escape
     * @return the escaped identifier
     */
    public static String escapeIdentifierFromFormField(@NonNull String name) {
        return name.startsWith("$") ? "'" + name.substring(1) : name;
    }

}
