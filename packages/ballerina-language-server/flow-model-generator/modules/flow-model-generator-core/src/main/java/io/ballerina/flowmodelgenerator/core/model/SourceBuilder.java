/*
 *  Copyright (c) 2024, WSO2 LLC. (http://www.wso2.com)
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

package io.ballerina.flowmodelgenerator.core.model;

import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.RecordTypeSymbol;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.compiler.api.symbols.TypeDefinitionSymbol;
import io.ballerina.compiler.api.symbols.TypeDescKind;
import io.ballerina.compiler.api.symbols.TypeReferenceTypeSymbol;
import io.ballerina.compiler.api.symbols.TypeSymbol;
import io.ballerina.compiler.syntax.tree.ImportDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NodeParser;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.flowmodelgenerator.core.Constants;
import io.ballerina.flowmodelgenerator.core.TypesManager;
import io.ballerina.flowmodelgenerator.core.utils.FlowNodeUtil;
import io.ballerina.flowmodelgenerator.core.utils.SourceCodeGenerator;
import io.ballerina.modelgenerator.commons.CommonUtils;
import io.ballerina.modelgenerator.commons.DefaultValueGeneratorUtil;
import io.ballerina.modelgenerator.commons.FileSystemUtils;
import io.ballerina.modelgenerator.commons.IdentifierUtil;
import io.ballerina.modelgenerator.commons.ModuleAliasResolver;
import io.ballerina.modelgenerator.commons.ModuleInfo;
import io.ballerina.modelgenerator.commons.ModulePrefixContext;
import io.ballerina.modelgenerator.commons.PackageUtil;
import io.ballerina.modelgenerator.commons.ParameterData;
import io.ballerina.projects.Document;
import io.ballerina.projects.Module;
import io.ballerina.projects.ModuleDescriptor;
import io.ballerina.projects.ModuleId;
import io.ballerina.projects.Project;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.LineRange;
import org.ballerinalang.formatter.core.FormattingTreeModifier;
import org.ballerinalang.formatter.core.options.FormattingOptions;
import org.ballerinalang.langserver.LSClientLogger;
import org.ballerinalang.langserver.common.utils.CommonUtil;
import org.ballerinalang.langserver.common.utils.RecordUtil;
import org.ballerinalang.langserver.commons.BallerinaCompilerApi;
import org.ballerinalang.langserver.commons.eventsync.exceptions.EventSyncException;
import org.ballerinalang.langserver.commons.workspace.WorkspaceDocumentException;
import org.ballerinalang.langserver.commons.workspace.WorkspaceManager;
import org.eclipse.lsp4j.Range;
import org.eclipse.lsp4j.TextEdit;
import org.wso2.ballerinalang.compiler.tree.BLangPackage;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static io.ballerina.flowmodelgenerator.core.model.Property.PROPERTY_TYPE_LIST_TYPE_TOKEN;
import static io.ballerina.flowmodelgenerator.core.model.Property.convertToProperty;
import static org.apache.commons.lang3.StringUtils.capitalize;

public class SourceBuilder {

    private TokenBuilder tokenBuilder;
    public final Path filePath;
    public final FlowNode flowNode;
    public final WorkspaceManager workspaceManager;
    private final Map<Path, List<TextEdit>> textEditsMap;
    /** Import signature ({@code org/module}) -> the prefix it is emitted under, null when unaliased. */
    private final Map<String, String> imports;
    private final List<TypeData> typesToGenerate;
    /** Decides one prefix per module, per target file; built on first use, see {@link #prefixes(Path)}. */
    private final Map<Path, ModulePrefixContext> prefixContexts;
    public final LSClientLogger lsClientLogger;
    private Range defaultRange;
    /** True when the edits are only applied to compute the form's diagnostics and are reverted afterwards. */
    private boolean forDiagnostics;

    // Project file names
    private static final String CONNECTIONS_BAL = "connections.bal";
    private static final String AUTOMATION_BAL = "automation.bal";
    private static final String AGENTS_BAL = "agents.bal";
    private static final String DATA_MAPPINGS_BAL = "data_mappings.bal";
    private static final String FUNCTIONS_BAL = "functions.bal";
    private static final String WORKFLOWS_BAL = "workflows.bal";
    private static final String BALLERINA_FILE_SUFFIX = ".bal";
    private static final String TYPES_BAL = "types.bal";

    public SourceBuilder(FlowNode flowNode, WorkspaceManager workspaceManager, Path filePath,
                         LSClientLogger lsClientLogger) {
        this.tokenBuilder = new TokenBuilder(this);
        this.textEditsMap = new HashMap<>();
        this.flowNode = withSourceIdentifiers(flowNode);
        this.workspaceManager = workspaceManager;
        this.imports = new LinkedHashMap<>();
        this.typesToGenerate = new ArrayList<>();
        this.prefixContexts = new HashMap<>();
        this.lsClientLogger = lsClientLogger;

        Codedata codedata = flowNode.codedata();
        if (codedata == null) {
            this.filePath = filePath;
        } else if (Boolean.TRUE.equals(codedata.isNew()) && codedata.data() != null
                && codedata.data().containsKey(Constants.FILE_PATH_KEY)) {
            this.filePath = resolveFromData(codedata, filePath);
        } else {
            NodeKind nodeKind = codedata.node();
            if (filePath.endsWith(AGENTS_BAL) && (nodeKind == NodeKind.FUNCTION_DEFINITION
                    || nodeKind == NodeKind.CLASS_INIT
                    || ((nodeKind == NodeKind.RESOURCE_ACTION_CALL
                    || nodeKind == NodeKind.REMOTE_ACTION_CALL
                    || nodeKind == NodeKind.FUNCTION_CALL) && codedata.lineRange() == null))) {
                nodeKind = NodeKind.AGENT;
            }
            this.filePath = resolvePath(filePath, nodeKind, codedata.lineRange(), codedata.isNew());
        }
    }

    public SourceBuilder(FlowNode flowNode, WorkspaceManager workspaceManager, Path filePath) {
        this(flowNode, workspaceManager, filePath, null);
    }

    /**
     * Marks the edits as a diagnostics pass: they are applied to compute the form's diagnostics and then
     * reverted, so a builder writes what it can for an incomplete form instead of rejecting it.
     *
     * @return this source builder
     */
    public SourceBuilder forDiagnostics() {
        this.forDiagnostics = true;
        return this;
    }

    public boolean isForDiagnostics() {
        return forDiagnostics;
    }

    private Path resolveFromData(Codedata codedata, Path requestFilePath) {
        Path relativePath = Path.of(codedata.data().get(Constants.FILE_PATH_KEY).toString());
        Path targetPath = workspaceManager.projectRoot(requestFilePath).resolve(relativePath);
        try {
            workspaceManager.loadProject(targetPath);
            if (codedata.lineRange() != null && !hasDefaultFile(codedata.node())) {
                defaultRange = CommonUtils.toRange(codedata.lineRange());
            } else {
                Document document = FileSystemUtils.getDocument(workspaceManager, targetPath);
                defaultRange = CommonUtils.toRange(document.syntaxTree().rootNode().lineRange().endLine());
            }
        } catch (WorkspaceDocumentException | EventSyncException e) {
            throw new RuntimeException(e);
        }
        return targetPath;
    }

    private boolean hasDefaultFile(NodeKind node) {
        return switch (node) {
            case NEW_CONNECTION, MODEL_PROVIDER, EMBEDDING_PROVIDER, VECTOR_STORE, KNOWLEDGE_BASE,
                 DATA_LOADER, CHUNKER, CLASS_INIT, DATA_MAPPER_DEFINITION,
                 FUNCTION_DEFINITION, NP_FUNCTION, NP_FUNCTION_DEFINITION, AUTOMATION,
                 AGENT, AGENT_TOOL, MEMORY, SHORT_TERM_MEMORY_STORE, MCP_TOOL_KIT, A2A_TOOL_KIT -> true;
            default -> false;
        };
    }

    private Path resolvePath(Path inputPath, NodeKind node, LineRange lineRange, Boolean isNew) {
        if (Boolean.TRUE.equals(isNew) || lineRange == null) {
            String defaultFile = switch (node) {
                case NEW_CONNECTION, MODEL_PROVIDER, EMBEDDING_PROVIDER, VECTOR_STORE, KNOWLEDGE_BASE,
                     DATA_LOADER, CHUNKER, CLASS_INIT, A2A_TOOL_KIT -> CONNECTIONS_BAL;
                case DATA_MAPPER_DEFINITION -> DATA_MAPPINGS_BAL;
                case WORKFLOW, DURABLE_AGENT -> WORKFLOWS_BAL;
                case FUNCTION_DEFINITION, NP_FUNCTION, NP_FUNCTION_DEFINITION, ACTIVITY,
                     ACTIVITY_CREATION -> FUNCTIONS_BAL;
                case AUTOMATION -> AUTOMATION_BAL;
                case AGENT, AGENT_TOOL, MEMORY, SHORT_TERM_MEMORY_STORE, MCP_TOOL_KIT -> AGENTS_BAL;
                default -> null;
            };
            if (defaultFile == null) {
                if (lineRange == null) {
                    throw new IllegalArgumentException("Cannot determine the line range");
                }
                defaultRange = CommonUtils.toRange(lineRange);
                return inputPath;
            }

            // Create the document if not exists
            Path resolvedPath = workspaceManager.projectRoot(inputPath).resolve(defaultFile);
            try {
                workspaceManager.loadProject(inputPath);
                Document document = FileSystemUtils.getDocument(workspaceManager, resolvedPath);
                // If the file exists, get the end of the file
                defaultRange = CommonUtils.toRange(document.syntaxTree().rootNode().lineRange().endLine());
            } catch (WorkspaceDocumentException | EventSyncException e) {
                throw new RuntimeException(e);
            }
            return resolvedPath;
        }

        // Set the default range using the codedata
        defaultRange = CommonUtils.toRange(lineRange);

        // If the file name is not a bal file, then defaults to the filename in the line range.
        if (!inputPath.toString().endsWith(BALLERINA_FILE_SUFFIX)) {
            return inputPath.resolve(lineRange.fileName());
        }
        return inputPath;
    }

    public TokenBuilder token() {
        return tokenBuilder;
    }

    public SourceBuilder newVariable() {
        return newVariable(Property.TYPE_KEY);
    }

    // Keeps an explicit `new pkg:Class(...)` as written; a generic declared type cannot infer the class.
    public SourceBuilder newExpression() {
        tokenBuilder.keyword(SyntaxKind.NEW_KEYWORD);
        Map<String, Object> data = flowNode.codedata() == null ? null : flowNode.codedata().data();
        if (data != null && data.get(Constants.EXPLICIT_NEW_TYPE_KEY) instanceof String explicitType) {
            tokenBuilder.name(explicitType);
        }
        return this;
    }

    public SourceBuilder checkUnlessUnchecked() {
        if (!FlowNodeUtil.isUnchecked(flowNode)) {
            tokenBuilder.keyword(SyntaxKind.CHECK_KEYWORD);
        }
        return this;
    }

    public SourceBuilder newVariableWithInferredType() {
        Optional<Property> optionalType = getProperty(Property.TYPE_KEY);
        Optional<Property> variable = getProperty(Property.VARIABLE_KEY);

        if (optionalType.isEmpty() || variable.isEmpty()) {
            return this;
        }

        // Derive the type name form the inferred type
        Property type = optionalType.get();
        String typeName = requalifiedType(type);
        if (flowNode.codedata().inferredReturnType() != null) {
            // An inferred result type is only known here, so an unchecked call's error is added here too.
            typeName = FlowNodeUtil.withErrorWhenUnchecked(flowNode,
                    getTypeNameForInferredParam(variable.get(), typeName));
        }

        tokenBuilder.expressionWithType(typeName, variable.get()).keyword(SyntaxKind.EQUAL_TOKEN);
        return this;
    }

    public String getTypeNameForInferredParam(Property variable, String typeName) {
        Optional<Property> inferredParam = flowNode.properties().values().stream()
                .filter(property -> property.codedata() != null && property.codedata().kind() != null &&
                        property.codedata().kind().equals(ParameterData.Kind.PARAM_FOR_TYPE_INFER.name()))
                .findFirst();
        if (inferredParam.isEmpty()) {
            return typeName;
        }
        String inferredType = inferredParam.get().value().toString();
        String inferredTypeDef = inferredParam.get()
                .codedata().originalName();

        Property inferredProperty = inferredParam.get();
        if (inferredProperty.types() != null && !inferredProperty.types().isEmpty() &&
                inferredProperty.types().getFirst().recordSelectorType() != null) {
            // Always compute and apply the generated type name so the variable declaration uses
            // "<Prefix>Type" even when no text-edits are produced (e.g. the type already exists).
            String typeNamePrefix = capitalize(variable.toSourceCode());
            inferredType = String.format("%sType", typeNamePrefix);

            RecordSelectorType recordSelectorType = null;
            try {
                List<PropertyType> propertyTypes = inferredProperty.valueAsType(PROPERTY_TYPE_LIST_TYPE_TOKEN);
                if (propertyTypes != null && !propertyTypes.isEmpty()) {
                    recordSelectorType = propertyTypes.getFirst().recordSelectorType();
                }
            } catch (IllegalArgumentException | ClassCastException e) {
                // The property value is not properly set as a type; skip record selector type generation.
            }
            if (recordSelectorType != null) {
                Path typesFilePath = filePath.resolveSibling("types.bal");
                Document document = FileSystemUtils.getDocument(workspaceManager, typesFilePath);
                if (document != null) {
                    TypesManager typesManager = new TypesManager(document);
                    List<TextEdit> typeEdits = typesManager.getTextEditsForRecordSelectorTypes(recordSelectorType,
                            typeNamePrefix, isUpdateRequest());
                    if (!typeEdits.isEmpty()) {
                        if (textEditsMap.containsKey(typesFilePath)) {
                            textEditsMap.get(typesFilePath).addAll(typeEdits);
                        } else {
                            textEditsMap.put(typesFilePath, new ArrayList<>(typeEdits));
                        }
                    }
                }
            }
        }

        String returnType = flowNode.codedata().inferredReturnType();
        return returnType.replace(inferredTypeDef, inferredType);
    }

    private boolean isUpdateRequest() {
        return flowNode.codedata() != null &&
                (flowNode.codedata().isNew() == null || !flowNode.codedata().isNew());
    }

    public SourceBuilder newVariableWithType(String resolvedType) {
        Optional<Property> variable = getProperty(Property.VARIABLE_KEY);
        if (variable.isEmpty()) {
            return this;
        }
        tokenBuilder.expressionWithType(resolvedType, variable.get()).keyword(SyntaxKind.EQUAL_TOKEN);
        return this;
    }

    public SourceBuilder newVariable(String typeKey) {
        Optional<Property> type = getProperty(typeKey);
        Optional<Property> variable = getProperty(Property.VARIABLE_KEY);

        if (type.isPresent() && variable.isPresent()) {
            tokenBuilder.expressionWithType(requalifiedType(type.get()), variable.get())
                    .keyword(SyntaxKind.EQUAL_TOKEN);
        }
        return this;
    }

    public SourceBuilder acceptImportWithVariableType() {
        Optional<Property> optionalType = getProperty(Property.TYPE_KEY);
        if (optionalType.isPresent()) {
            Property type = optionalType.get();

            // TODO: There can be cases where the return type and the value type both come from imported modules. We
            //  have to optimize how we handle the return type, as the current implementation does not allow the user
            //  to assign the error to a variable and handle it.
            // Add the import statements if exists in the return type
            if (type.imports() != null && getProperty(Property.CHECK_ERROR_KEY)
                    .map(property -> "false".equals(String.valueOf(property.value()))).orElse(true)) {
                // TODO: Improve this logic to process all the imports at once
                type.imports().values().forEach(moduleId -> {
                    String[] importParts = moduleId.split("/");
                    acceptImport(importParts[0], importParts[1].split(":")[0]);
                });
            }
        }
        acceptImport();
        return this;
    }

    /**
     * Imports the node's own module only when the result type of a new node names no modules of its own. A node
     * read back from source has a type copied from the file, so that file already imports what it names.
     */
    public SourceBuilder acceptResultTypeImports() {
        Optional<Property> type = getProperty(Property.TYPE_KEY);
        boolean typeNamesModules = type.map(Property::imports).filter(m -> !m.isEmpty()).isPresent();
        return type.isEmpty() || typeNamesModules || !isNewNode() ? this : acceptImport();
    }

    /**
     * Name fields accept the plain name ({@code issue-number}, {@code type}); this writes it in source form
     * ({@code issue\-number}, {@code 'type}) before any builder reads it. Only the name fields a user types in
     * (editable, visible IDENTIFIER properties, including those nested in parameter lists) are touched, and a value
     * that is already valid source is left as it is.
     */
    private static FlowNode withSourceIdentifiers(FlowNode flowNode) {
        Map<String, Property> properties = flowNode.properties();
        if (properties == null || properties.isEmpty()) {
            return flowNode;
        }
        Map<String, Property> updated = new LinkedHashMap<>(properties);
        boolean changed = false;
        for (Map.Entry<String, Property> entry : properties.entrySet()) {
            Property property = entry.getValue();
            if (property == null) {
                continue;
            }
            if (property.value() instanceof String value && isTypedName(property)) {
                String sourceName = IdentifierUtil.escapeIfNeeded(value);
                if (!value.equals(sourceName)) {
                    updated.put(entry.getKey(), Property.Builder.copyFrom(property).value(sourceName).build());
                    changed = true;
                }
            } else {
                Object nested = withNestedSourceNames(property.value());
                if (nested != property.value()) {
                    updated.put(entry.getKey(), Property.Builder.copyFrom(property).value(nested).build());
                    changed = true;
                }
            }
        }
        if (!changed) {
            return flowNode;
        }
        return new FlowNode(flowNode.id(), flowNode.metadata(), flowNode.codedata(), flowNode.returning(),
                flowNode.branches(), updated, flowNode.diagnostics(), flowNode.flags());
    }

    private static boolean isTypedName(Property property) {
        List<PropertyType> types = property.types();
        return property.editable() && !property.hidden() && types != null && types.stream()
                .anyMatch(type -> type.fieldType() == Property.ValueType.IDENTIFIER
                        && (type.selected() || types.size() == 1));
    }

    /**
     * Nested properties (e.g. function parameters) arrive as plain JSON maps and lists. Returns the value with their
     * names in source form, copying only the maps and lists on the path to a changed name, so the caller's value is
     * never modified (it may also be immutable). Returns the same instance when nothing changes.
     */
    private static Object withNestedSourceNames(Object value) {
        if (value instanceof List<?> list) {
            List<Object> copy = null;
            for (int i = 0; i < list.size(); i++) {
                Object item = list.get(i);
                Object escaped = withNestedSourceNames(item);
                if (copy == null && escaped != item) {
                    copy = new ArrayList<>(list.subList(0, i));
                }
                if (copy != null) {
                    copy.add(escaped);
                }
            }
            return copy == null ? list : copy;
        }
        if (!(value instanceof Map<?, ?> map)) {
            return value;
        }
        if (map.get("value") instanceof String name && isTypedName(map)) {
            String sourceName = IdentifierUtil.escapeIfNeeded(name);
            if (name.equals(sourceName)) {
                return map;
            }
            Map<Object, Object> copy = new LinkedHashMap<>(map);
            copy.put("value", sourceName);
            return copy;
        }
        Map<Object, Object> copy = null;
        for (Map.Entry<?, ?> entry : map.entrySet()) {
            Object escaped = withNestedSourceNames(entry.getValue());
            if (escaped != entry.getValue()) {
                if (copy == null) {
                    copy = new LinkedHashMap<>(map);
                }
                copy.put(entry.getKey(), escaped);
            }
        }
        return copy == null ? map : copy;
    }

    private static boolean isTypedName(Map<?, ?> property) {
        if (!Boolean.TRUE.equals(property.get("editable")) || Boolean.TRUE.equals(property.get("hidden"))
                || !(property.get("types") instanceof List<?> types)) {
            return false;
        }
        return types.stream().anyMatch(type -> type instanceof Map<?, ?> typeMap
                && Property.ValueType.IDENTIFIER.name().equals(typeMap.get("fieldType"))
                && (Boolean.TRUE.equals(typeMap.get("selected")) || types.size() == 1));
    }

    public Optional<Property> getProperty(String key) {
        Optional<Property> property = flowNode.getProperty(key);
        property.ifPresent(prop -> {
            Map<String, String> propImports = prop.imports();
            if (propImports != null) {
                propImports.values().forEach(propImport -> acceptImportSignature(propImport.split(":")[0]));
            }
        });
        return property;
    }

    public SourceBuilder acceptImport() {
        Codedata codedata = flowNode.codedata();
        String org = codedata.org();
        String module = codedata.module();
        return acceptImport(org, module);
    }

    // TODO: This should be removed once the codedata is refactored to capture the module name
    public SourceBuilder addImport(String text) {
        acceptImportSignature(text);
        return this;
    }

    /**
     * Records an import already rendered as {@code org/module} text, resolving its prefix against the target file
     * so a signature that arrived this way is aliased on the same terms as any other.
     */
    private void acceptImportSignature(String importSignature) {
        String[] parts = importSignature.split("/", 2);
        if (parts.length < 2) {
            // A signature with no organization names a module of the current package, which is how such a module
            // has to be imported. It still needs resolving: `nested_editing.mod` binds `mod`, which another
            // module the file imports may already have taken, and the type text is resolved against the same
            // ledger. Leaving the prefix unrecorded here wrote the import plain while the type carried the
            // allocated alias, and nothing bound that alias.
            imports.put(importSignature, prefixes().prefixFor("", parts[0]));
            return;
        }
        imports.put(importSignature, prefixes().prefixFor(parts[0], parts[1]));
    }

    public SourceBuilder acceptImport(String org, String module) {
        return acceptImport(org, module, false);
    }

    public SourceBuilder acceptImport(String org, String module, boolean defaultNamespace) {
        importPrefix(org, module, defaultNamespace);
        return this;
    }

    /**
     * Records the import of {@code org/module} and returns the prefix it will be emitted under, so a reference
     * generated for the module quotes the same prefix as the import statement that enables it. Reuses the prefix
     * the target file already binds the module to, and otherwise allocates one that cannot collide with a prefix
     * the file already uses.
     *
     * @return the resolved prefix, empty when nothing is imported
     */
    public String importPrefix(String org, String module) {
        return importPrefix(org, module, false);
    }

    /** The node's own module as a reference qualifier, or empty when the node names no module. */
    public String importQualifier() {
        Codedata codedata = flowNode.codedata();
        return codedata == null ? "" : referenceQualifier(codedata.org(), codedata.module());
    }

    /**
     * The reference qualifier {@code prefix:} that {@code org/module} is written under in source, escaped for
     * emission (a reserved-keyword segment becomes e.g. {@code 'import}), or empty when the module needs no
     * qualifier. Records the import and resolves the prefix exactly as {@link #importPrefix(String, String)} does;
     * predefined lang-lib prefixes (e.g. {@code int}, {@code error}) are legal unescaped and left as-is.
     */
    public String referenceQualifier(String org, String module) {
        return referenceQualifier(org, module, null);
    }

    /**
     * As {@link #referenceQualifier(String, String)}, but a module the file does not import yet is imported under
     * {@code preferredPrefix} rather than its natural prefix.
     */
    public String referenceQualifier(String org, String module, String preferredPrefix) {
        String prefix = importPrefix(org, module, false, preferredPrefix);
        if (prefix.isEmpty()) {
            return "";
        }
        String escaped = CommonUtils.isPredefinedLangLib(org, module)
                ? prefix : CommonUtil.escapeReservedKeyword(prefix);
        return escaped + ":";
    }

    private String importPrefix(String org, String module, boolean defaultNamespace) {
        return importPrefix(org, module, defaultNamespace, null);
    }

    private String importPrefix(String org, String module, boolean defaultNamespace, String preferredPrefix) {
        if (org == null || module == null) {
            return "";
        }
        if (org.equals(CommonUtil.BALLERINA_ORG_NAME) && CommonUtil.PRE_DECLARED_LANG_LIBS.contains(module)) {
            // A pre-declared lang lib is bound without an import, so it needs no import statement but a reference
            // to it is still qualified -- `string:length(s)`.
            return ModuleAliasResolver.selfPrefix(module);
        }
        try {
            this.workspaceManager.loadProject(filePath);
        } catch (WorkspaceDocumentException | EventSyncException e) {
            // Without a project the file's bindings are unknown; the natural prefix is the only answer, and is the
            // one the module would be imported under anyway.
            return ModuleAliasResolver.selfPrefix(module);
        }

        // Generate the import signature
        String importSignature = CommonUtils.getImportStatement(org, module, module);
        if (defaultNamespace) {
            // A default-namespace import binds no prefix, so it takes no part in prefix resolution.
            imports.putIfAbsent(importSignature + " as _", null);
            return "";
        }
        String prefix = prefixes().prefixFor(org, module, preferredPrefix);
        imports.put(importSignature, prefix);
        return prefix;
    }

    /**
     * The property's type text with every module qualifier rewritten onto the prefix the target file binds that
     * module to.
     *
     * <p>
     * The qualifiers in the text are the ones the signature was rendered under, and the property's imports map
     * says which module each of them stands for. Neither is a prefix the target file necessarily binds: the file
     * may already import the module under an alias, or already bind that qualifier to a different module, and two
     * modules in this one operation may want the same one. So each is resolved through the shared ledger and the
     * text rewritten to match, which is what keeps a reference and the import that enables it in agreement.
     * </p>
     *
     * @param type the type property to render
     * @return the type text to write
     */
    public String requalifiedType(Property type) {
        Map<String, String> imports = type.imports();
        if (imports == null || imports.isEmpty()) {
            imports = nodeModuleImports();
        }
        return prefixes().requalifyAuthored(type.toSourceCode(), imports);
    }

    /**
     * The node's own module as an imports map, for a type property that carries none.
     *
     * <p>
     * A connector's own types arrive unannotated -- {@code github:Root} with no map -- since the index counts them
     * as the current module's. Resolution keys on module identity, so with no map the qualifier stays as rendered,
     * and another module may already hold it here. Codedata is the missing identity, and it is what
     * {@link #acceptImport()} writes the import from, so the two agree. A type from a different module brings its
     * own map and never reaches this.
     * </p>
     *
     * @return the module's natural prefix mapped to it, or an empty map when the node names no module
     */
    private Map<String, String> nodeModuleImports() {
        Codedata codedata = flowNode.codedata();
        if (codedata == null || codedata.org() == null || codedata.org().isEmpty()
                || codedata.module() == null || codedata.module().isEmpty()) {
            return Map.of();
        }
        return Map.of(ModuleAliasResolver.selfPrefix(codedata.module()),
                codedata.org() + "/" + codedata.module());
    }

    /**
     * A property's value with its module qualifiers rewritten onto the prefixes the target file binds, for a node
     * being created.
     *
     * <p>
     * A new node's values are the model's own text, authored against the qualifiers its imports map records, so
     * they need the same resolution a type does: two of its parameters may name modules whose names end in the same
     * segment, and only one of them can keep that segment in this file.
     * </p>
     *
     * <p>
     * A node read back from source is left alone. Its values were copied out of the file and so already use whatever
     * that file binds, while its imports map is rebuilt from the model -- so the map's qualifiers and the value's
     * qualifiers are not the same vocabulary, and rewriting by them would corrupt text that is already correct.
     * </p>
     *
     * @param property the property whose value is being written
     * @return the value to write
     */
    public String requalifiedValue(Property property) {
        if (!isNewNode()) {
            return property.toSourceCode();
        }
        return prefixes().requalifyAuthoredValue(property.toSourceCode(), property.imports());
    }

    /** Whether the node is being created rather than edited, i.e. whether its values are the model's own text. */
    private boolean isNewNode() {
        Codedata codedata = flowNode.codedata();
        return codedata != null
                && (Boolean.TRUE.equals(codedata.isNew()) || codedata.lineRange() == null);
    }

    /** The bare module name of an {@code org/module[:version]} entry, as a project's module ids are named. */
    private static String moduleNameOf(String importSignature) {
        String withoutVersion = importSignature.split(":")[0];
        return withoutVersion.substring(withoutVersion.indexOf('/') + 1);
    }

    /**
     * The prefix ledger for {@link #filePath}, seeded with the prefixes that file already binds. Built on first use
     * rather than in the constructor, since resolving a prefix needs the target document and the constructor is
     * where {@link #filePath} is still being decided.
     */
    private ModulePrefixContext prefixes() {
        return prefixes(this.filePath);
    }

    /**
     * The prefix ledger for one target file. One operation can write to more than one file -- a node lands in
     * {@link #filePath} while the types it needs land in types.bal -- and a prefix is only free or taken relative
     * to the file that will carry the import, so each file gets its own.
     *
     * @param path the file the edits are destined for
     * @return that file's ledger, built on first use
     */
    private ModulePrefixContext prefixes(Path path) {
        return prefixes(path, null);
    }

    /**
     * As {@link #prefixes(Path)}, but told which module owns the file.
     *
     * <p>
     * Without it every module classifies as external, so a type naming the file's own module is registered and
     * gets {@code import <org>/<pkg>;} written into that package's own file, and a sibling submodule gets its
     * import written with an organization it must not carry. That filtering used to live in
     * {@code TypesManager.addImportsToTextEdits}; it now lives in the context, and only runs when it is told.
     * </p>
     *
     * @param path          the file the edits are destined for
     * @param currentModule the module owning that file, or null to classify every module as external
     * @return that file's ledger, built on first use
     */
    private ModulePrefixContext prefixes(Path path, ModuleInfo currentModule) {
        return this.prefixContexts.computeIfAbsent(path, target -> {
            ModulePartNode rootNode = null;
            try {
                this.workspaceManager.loadProject(target);
                Document document = FileSystemUtils.getDocument(workspaceManager, target);
                if (document != null && document.syntaxTree().rootNode() instanceof ModulePartNode node) {
                    rootNode = node;
                }
            } catch (WorkspaceDocumentException | EventSyncException e) {
                // Without a file to read, the natural prefix is the only available answer.
            }
            return ModulePrefixContext.from(rootNode, currentModule);
        });
    }

    /**
     * Accepts a type model for generation. Simply adds the type to the typesToGenerate list.
     * Case-specific logic (checking existing types, readonly fields, etc.) should be handled
     * by the specific builder classes (e.g., WorkflowBuilder).
     *
     * @param typeModel The TypeData to generate
     * @return The type name, or null if typeModel is invalid
     */
    public String acceptTypeGeneration(TypeData typeModel) {
        if (typeModel == null || typeModel.name() == null || typeModel.name().isEmpty()) {
            return null;
        }
        typesToGenerate.add(typeModel);
        return typeModel.name();
    }

    /**
     * Resolves {@code typeName} and returns an expression that produces a value of it.
     *
     * @param typeName the type text as the model authored it, qualified by the keys of {@code imports}
     * @param imports  the property's imports map, qualifier -> {@code org/module}
     */
    public Optional<String> getExpressionBodyText(String typeName, Map<String, String> imports) {
        Project project = PackageUtil.loadProject(workspaceManager, filePath);
        Document document = FileSystemUtils.getDocument(workspaceManager, filePath);

        // Fetch the module ids of the project
        String packageName = project.currentPackage().packageName().value();
        Set<String> subModuleIds = new HashSet<>();
        Map<String, ModuleId> subModuleIdMap = new HashMap<>();
        project.currentPackage().moduleIds().forEach(moduleId -> {
            String subModuleId = moduleId.moduleName();
            if (subModuleId.equals(packageName)) {
                return;
            }
            subModuleIds.add(subModuleId);
            subModuleIdMap.put(subModuleId, moduleId);
        });

        // Obtain the symbols of the imports, keyed by the qualifier the type text actually uses. That is the
        // map's own key, not a prefix re-derived from the package: where two of this property's modules end in
        // the same segment one of them was recorded under a different key, and re-deriving would look up a
        // qualifier the text never spells.
        Map<String, BLangPackage> packageMap = new HashMap<>();
        if (imports != null) {
            imports.forEach((qualifier, moduleId) -> {
                ModuleInfo moduleInfo = ModuleInfo.from(moduleId);
                if (!subModuleIds.contains(moduleInfo.packageName())) {
                    PackageUtil.pullModuleAndNotify(lsClientLogger, moduleInfo).ifPresent(pkg ->
                            packageMap.put(qualifier,
                                    PackageUtil.getCompilation(pkg).defaultModuleBLangPackage())
                    );
                }
            });
        }

        SemanticModel semanticModel = FileSystemUtils.getSemanticModel(workspaceManager, filePath);
        Optional<TypeSymbol> optionalType =
                BallerinaCompilerApi.getInstance().getType(semanticModel.types(), document, typeName, packageMap);
        TypeSymbol typeSymbol;
        if (optionalType.isPresent()) {
            typeSymbol = optionalType.get();
        } else {
            // Failover mechanism: check if the type belongs to a local submodule
            // TODO: The following implementation is a temporary workaround. We need to explore ways to enhance the
            //  semantic APIs to properly account for submodules as well.
            String[] typeNameParts = typeName.split(":");
            if (typeNameParts.length != 2) {
                return Optional.empty();
            }

            // The qualifier names a module only through the imports map; taken literally it is the submodule's
            // name only while nothing forced it to be renamed.
            String qualifier = typeNameParts[0];
            String importedModule = imports == null ? null : imports.get(qualifier);
            String fullModuleName = importedModule == null
                    ? packageName + "." + qualifier
                    : moduleNameOf(importedModule);
            ModuleId moduleId = subModuleIdMap.get(fullModuleName);
            if (moduleId == null) {
                return Optional.empty();
            }

            SemanticModel localModuleSemanticModel =
                    project.currentPackage().getCompilation().getSemanticModel(moduleId);
            Optional<Symbol> moduleSymbol = localModuleSemanticModel.moduleSymbols()
                    .stream()
                    .filter(symbol -> symbol.nameEquals(typeNameParts[1]))
                    .findFirst();

            if (moduleSymbol.isEmpty()) {
                return Optional.empty();
            }

            Symbol symbol = moduleSymbol.get();
            if (symbol instanceof TypeSymbol tSymbol) {
                typeSymbol = tSymbol;
            } else if (symbol instanceof TypeDefinitionSymbol typeDefinitionSymbol) {
                typeSymbol = typeDefinitionSymbol.typeDescriptor();
            } else {
                return Optional.empty();
            }
        }

        if (typeSymbol.typeKind() == TypeDescKind.TYPE_REFERENCE) {
            TypeReferenceTypeSymbol typeDefinitionSymbol = (TypeReferenceTypeSymbol) typeSymbol;
            typeSymbol = typeDefinitionSymbol.typeDescriptor();
        }

        String bodyText;
        if (typeSymbol.typeKind() == TypeDescKind.RECORD) {
            String recordFields =
                    RecordUtil.getFillAllRecordFieldInsertText(((RecordTypeSymbol) typeSymbol).fieldDescriptors());
            bodyText = String.format("{%n%s%n}", recordFields);
        } else {
            bodyText = DefaultValueGeneratorUtil.getDefaultValueForType(typeSymbol);
        }
        return Optional.of(bodyText);
    }

    public SourceBuilder typedBindingPattern() {
        return typedBindingPattern(Property.TYPE_KEY);
    }

    public SourceBuilder typedBindingPattern(String typeKey) {
        Optional<Property> type = getProperty(typeKey);
        Optional<Property> variable = getProperty(Property.VARIABLE_KEY);

        if (type.isPresent() && variable.isPresent()) {
            tokenBuilder.expressionWithType(requalifiedType(type.get()), variable.get());
        }
        return this;
    }

    public SourceBuilder body(List<FlowNode> flowNodes) {
        tokenBuilder.openBrace();
        children(flowNodes);
        tokenBuilder.closeBrace();
        return this;
    }

    public SourceBuilder children(List<FlowNode> flowNodes) {
        for (FlowNode node : flowNodes) {
            SourceBuilder sourceBuilder = new SourceBuilder(node, workspaceManager, filePath, lsClientLogger);
            sourceBuilder.forDiagnostics = forDiagnostics;
            Map<Path, List<TextEdit>> textEdits =
                    NodeBuilder.getNodeFromKind(node.codedata().node()).toSource(sourceBuilder);
            List<TextEdit> filePathTextEdits = textEdits.get(filePath);
            tokenBuilder.name(filePathTextEdits.get(filePathTextEdits.size() - 1).getNewText());
        }
        return this;
    }

    /**
     * Adds an <code>on fail</code> block to the provided <code>SourceBuilder</code>.
     * <pre>{@code
     *
     *     on fail <errorType> <errorVariable> {
     *          <statement>...
     *     }
     * }</pre>
     */
    public SourceBuilder onFailure() {
        Optional<Branch> optOnFailureBranch = flowNode.getBranch(Branch.ON_FAILURE_LABEL);
        if (optOnFailureBranch.isEmpty()) {
            return this;
        }
        Branch onFailureBranch = optOnFailureBranch.get();

        Optional<Property> ignoreProperty = onFailureBranch.getProperty(Property.IGNORE_KEY);
        if (ignoreProperty.isPresent() && ignoreProperty.get().value().equals("true")) {
            return this;
        }

        // Build the keywords
        tokenBuilder
                .keyword(SyntaxKind.ON_KEYWORD)
                .keyword(SyntaxKind.FAIL_KEYWORD);

        // Build the parameters
        Optional<Property> onErrorType = onFailureBranch.getProperty(Property.ON_ERROR_TYPE_KEY);
        Optional<Property> onErrorValue = onFailureBranch.getProperty(Property.ON_ERROR_VARIABLE_KEY);
        if (onErrorType.isPresent() && onErrorValue.isPresent()) {
            tokenBuilder.expressionWithType(requalifiedType(onErrorType.get()), onErrorValue.get());
        }

        // Build the body
        body(onFailureBranch.children());
        return this;
    }

    /**
     * Adds function arguments to the provided <code>SourceBuilder</code>. This method processes the properties of the
     * <code>flowNode</code> and adds them as arguments to the <code>tokenBuilder</code>. it skips properties that are
     * either empty or have default values.
     *
     * <pre>{@code
     *  (<mandatory-arg>..., <named_arg>=<default-value>...);
     * }</pre>
     *
     * @param nodeTemplate      The <code>FlowNode</code> instance containing the template properties.
     * @param ignoredProperties A set of property keys to be ignored during the processing.
     */
    public SourceBuilder functionParameters(FlowNode nodeTemplate, Set<String> ignoredProperties) {
        return functionParameters(nodeTemplate, ignoredProperties, false);
    }

    public SourceBuilder functionParameters(FlowNode nodeTemplate, Set<String> ignoredProperties, boolean setFormat) {
        tokenBuilder.keyword(SyntaxKind.OPEN_PAREN_TOKEN);
        if (setFormat) {
            tokenBuilder.name(System.lineSeparator());
        }
        Map<String, Property> properties = nodeTemplate.properties();
        Set<String> keys = new LinkedHashSet<>(properties != null ? properties.keySet() : Set.of());
        keys.removeAll(ignoredProperties);

        boolean firstParamAdded = false;
        boolean missedDefaultValue = false;
        for (String key : keys) {
            Optional<Property> property = getProperty(key);
            if (property.isEmpty()) {
                continue;
            }

            Property prop = property.get();
            String kind = prop.codedata().kind();
            boolean optional = prop.optional();

            if (kind.equals(ParameterData.Kind.PARAM_FOR_TYPE_INFER.name())) {
                // If we find a parameter for type inference, we skip it. But we need to mark missedDefaultValue
                // as true to make the next arguments to be added as named args
                missedDefaultValue = true;
                continue;
            }

            if (firstParamAdded) {
                if ((kind.equals(ParameterData.Kind.REST_PARAMETER.name()))) {
                    if (isPropValueEmpty(prop)) {
                        continue;
                    }
                    if (hasRestArgs(prop)) {
                        tokenBuilder.keyword(SyntaxKind.COMMA_TOKEN);
                        addRestParamValues(prop);
                    }
                    continue;
                } else if (kind.equals(ParameterData.Kind.INCLUDED_RECORD_REST.name())) {
                    if (isPropValueEmpty(prop)) {
                        continue;
                    }
                    if (hasIncludedRecordRestArgs(prop)) {
                        tokenBuilder.keyword(SyntaxKind.COMMA_TOKEN);
                        addIncludedRecordRestParamValues(prop);
                    }
                    continue;
                }
            }

            if (!optional && kind.equals(ParameterData.Kind.REQUIRED.name())) {
                if (firstParamAdded) {
                    tokenBuilder.keyword(SyntaxKind.COMMA_TOKEN);
                }
                tokenBuilder.param(prop);
            } else if (kind.equals(ParameterData.Kind.INCLUDED_RECORD.name())) {
                if (isPropValueEmpty(prop)) {
                    continue;
                }
                if (firstParamAdded) {
                    tokenBuilder.keyword(SyntaxKind.COMMA_TOKEN);
                }
                tokenBuilder.param(prop);
            } else if (kind.equals(ParameterData.Kind.DEFAULTABLE.name())) {
                if (isPropValueEmpty(prop)) {
                    missedDefaultValue = true;
                    continue;
                }
                // A parameter holding what it defaults to is left out of the call. The placeholder is empty when
                // the default is not known, e.g. a single select whose default names a constant the type does
                // not carry, and the argument is then written out rather than assumed to be the default.
                if (Objects.equals(prop.placeholder(), prop.value())) {
                    continue;
                }
                if (firstParamAdded) {
                    tokenBuilder.keyword(SyntaxKind.COMMA_TOKEN);
                }
                if (missedDefaultValue) {
                    tokenBuilder.namedArg(prop);
                } else {
                    tokenBuilder.param(prop);
                }
            } else if (kind.equals(ParameterData.Kind.INCLUDED_FIELD.name())) {
                if (isPropValueEmpty(prop)) {
                    continue;
                }
                if (firstParamAdded) {
                    tokenBuilder.keyword(SyntaxKind.COMMA_TOKEN);
                }
                tokenBuilder.namedArg(prop);
            } else if (kind.equals(ParameterData.Kind.REST_PARAMETER.name())) {
                if (isPropValueEmpty(prop) || ((List<?>) prop.value()).isEmpty()) {
                    continue;
                }
                if (firstParamAdded) {
                    tokenBuilder.keyword(SyntaxKind.COMMA_TOKEN);
                }
                addRestParamValues(prop);
            } else if (kind.equals(ParameterData.Kind.INCLUDED_RECORD_REST.name())) {
                if (isPropValueEmpty(prop) || ((Map<?, ?>) prop.value()).isEmpty()) {
                    continue;
                }
                if (firstParamAdded) {
                    tokenBuilder.keyword(SyntaxKind.COMMA_TOKEN);
                }
                addIncludedRecordRestParamValues(prop);
            }

            firstParamAdded = true;
        }

        tokenBuilder
                .keyword(SyntaxKind.CLOSE_PAREN_TOKEN)
                .endOfStatement();
        return this;
    }

    private boolean isPropValueEmpty(Property property) {
        return property.value() == null || (property.optional() && property.value().toString().isEmpty());
    }

    private boolean hasRestArgs(Property prop) {
        if (prop.value() instanceof List<?> values) {
            return !values.isEmpty();
        }
        return false;
    }

    private boolean hasIncludedRecordRestArgs(Property prop) {
        if (prop.value() instanceof Map<?, ?> values) {
            return !values.isEmpty();
        }
        return false;
    }

    private void addRestParamValues(Property prop) {
        if (prop.value() instanceof List<?> values) {
            if (!values.isEmpty()) {
                List<String> strValues = values.stream()
                        .filter(Map.class::isInstance)
                        .map(Map.class::cast)
                        .map(val -> new Property.Builder<>(null)
                                .value(val.get("value")).build().toSourceCode())
                        .toList();
                tokenBuilder.expression(String.join(", ", strValues));
            }
        }
    }

    private void addIncludedRecordRestParamValues(Property prop) {
        if (prop.value() instanceof Map<?, ?> values) {
            if (!values.isEmpty()) {
                List<String> keyValuePairs = new ArrayList<>();
                values.forEach((keyObj, valueObj) -> {
                    String key = (String) keyObj;
                    String propertyValue = convertToProperty(valueObj).toSourceCode();
                    if (!propertyValue.isEmpty()) {
                        keyValuePairs.add(CommonUtil.escapeReservedKeyword(key) + " = " + propertyValue);
                    }
                });

                tokenBuilder.expression(String.join(", ", keyValuePairs));
            }
        }
    }

    public SourceBuilder textEdit() {
        return textEdit(SourceKind.STATEMENT, filePath, defaultRange);
    }

    public SourceBuilder textEdit(SourceKind sourceKind) {
        return textEdit(sourceKind, filePath, defaultRange);
    }

    public SourceBuilder textEdit(SourceKind sourceKind, Path filePath, Range range) {
        String text = token().build(sourceKind);
        tokenBuilder = new TokenBuilder(this);

        List<TextEdit> textEdits = textEditsMap.get(filePath);
        if (textEdits == null) {
            textEdits = new ArrayList<>();
        }
        textEdits.addFirst(new TextEdit(range, text));
        textEditsMap.put(filePath, textEdits);

        return this;
    }

    public void addTextEdit(Path filePath, TextEdit edit) {
        List<TextEdit> textEdits = textEditsMap.get(filePath);
        if (textEdits == null) {
            textEdits = new ArrayList<>();
        }
        textEdits.add(edit);
        textEditsMap.put(filePath, textEdits);
    }

    public SourceBuilder comment() {
        String comment = token().skipFormatting().build(SourceKind.STATEMENT);
        tokenBuilder = new TokenBuilder(this);

        List<TextEdit> textEdits = textEditsMap.get(filePath);
        if (textEdits == null) {
            textEdits = new ArrayList<>();
        }
        textEdits.add(0, new TextEdit(CommonUtils.toRange(flowNode.codedata().lineRange()), comment));
        textEditsMap.put(filePath, textEdits);

        return this;
    }

    public Map<Path, List<TextEdit>> build() {
        // The two write to different files from different prefix ledgers -- the node's imports to filePath, the
        // generated types' to types.bal -- so this order is not load-bearing, despite reading as if it were.
        // Add the imports if exists
        addImports();
        // Add the types if exists
        addTypes();
        return textEditsMap;
    }

    private void addImports() {
        try {
            this.workspaceManager.loadProject(filePath);
        } catch (WorkspaceDocumentException | EventSyncException e) {
            return;
        }
        // Obtain the start line of the document
        Document document = FileSystemUtils.getDocument(workspaceManager, filePath);
        SyntaxTree syntaxTree = document.syntaxTree();
        LinePosition startLine = syntaxTree.rootNode().lineRange().startLine();
        Range startLineRange = CommonUtils.toRange(startLine);

        // Obtain the module descriptor of the current module
        Optional<Module> currentModule = this.workspaceManager.module(filePath);

        // Clean the imports for the current module if the imports belong to the same package
        if (currentModule.isPresent()) {
            ModuleDescriptor descriptor = currentModule.get().descriptor();
            String currentModuleName = descriptor.name().toString();
            String currentModuleOrg = descriptor.org().value();
            cleanImportsForModuleImportsInSamePackage(currentModuleOrg, currentModuleName);
        }

        // Remove the existing imports
        removeExistingImports(syntaxTree);
        dropUnusedClientImport();

        // Generate the text edits for the imports
        generateImportsTextEdits(filePath, startLineRange);
    }

    // An action call goes through its connection, so its client's module is imported only if the text uses it.
    private void dropUnusedClientImport() {
        Codedata codedata = flowNode.codedata();
        if (codedata == null || (codedata.node() != NodeKind.REMOTE_ACTION_CALL
                && codedata.node() != NodeKind.RESOURCE_ACTION_CALL)) {
            return;
        }
        String signature = CommonUtils.getImportStatement(codedata.org(), codedata.module(), codedata.module());
        String prefix = imports.get(signature);
        if (prefix == null || prefix.isEmpty()) {
            return;
        }
        Pattern qualifier = Pattern.compile("(?<![\\w.'])" + Pattern.quote(prefix) + ":");
        boolean used = textEditsMap.getOrDefault(filePath, List.of()).stream()
                .anyMatch(edit -> qualifier.matcher(edit.getNewText()).find());
        if (!used) {
            imports.remove(signature);
        }
    }

    private void cleanImportsForModuleImportsInSamePackage(String orgName, String moduleName) {
        for (String importStmt : new ArrayList<>(imports.keySet())) {
            String[] parts = importStmt.split("/");
            if (parts.length > 1) {
                String importOrg = parts[0];
                String importModule = parts[1];

                if (!orgName.equals(importOrg)) {
                    continue;
                }

                if (moduleName.equals(importModule)) {
                    imports.remove(orgName + "/" + moduleName);
                    continue;
                }

                String moduleNamePrefix = moduleName + ".";
                if (importModule.startsWith(moduleNamePrefix)) {
                    String prefix = imports.remove(importStmt);
                    imports.put(moduleNamePrefix + importModule.substring(moduleName.length() + 1), prefix);
                }
            }
        }
    }

    private void removeExistingImports(SyntaxTree syntaxTree) {
        ModulePartNode rootNode = syntaxTree.rootNode();
        for (ImportDeclarationNode existingImport : rootNode.imports()) {
            // Import identifier tokens carry the escape quote for reserved-keyword segments; normalize back to
            // the raw form so it matches the (raw) entries held in the imports set.
            String moduleName = existingImport.moduleName().stream()
                    .map(token -> CommonUtil.unescapeReservedKeyword(token.text()))
                    .collect(Collectors.joining("."));
            String orgName = existingImport.orgName().map(org -> org.orgName().text() + "/").orElse("");
            imports.remove(orgName + moduleName);
        }
    }

    private void generateImportsTextEdits(Path filePath, Range startLineRange) {
        for (Map.Entry<String, String> moduleImport : imports.entrySet()) {
            tokenBuilder
                    .keyword(SyntaxKind.IMPORT_KEYWORD)
                    .name(CommonUtils.escapeImportStatement(
                            ModuleAliasResolver.withAliasClause(moduleImport.getKey(), moduleImport.getValue())))
                    .endOfStatement();
            textEdit(SourceKind.IMPORT, filePath, startLineRange);
        }
    }

    private void addTypes() {
        if (typesToGenerate.isEmpty()) {
            return;
        }

        try {
            this.workspaceManager.loadProject(filePath);
        } catch (WorkspaceDocumentException | EventSyncException e) {
            return;
        }
        Path parentPath = this.filePath.getParent();
        if (parentPath == null) {
            return;
        }
        Path filePath = parentPath.resolve(TYPES_BAL);
        Document document = FileSystemUtils.getDocument(workspaceManager, filePath);
        if (document == null) {
            return;
        }
        SyntaxTree syntaxTree = document.syntaxTree();
        ModulePartNode rootNode = syntaxTree.rootNode();

        // Generate text edits for each type at the end of the file
        Range endOfFileRange = CommonUtils.toRange(rootNode.lineRange().endLine());

        // One generator, and so one prefix ledger, for every type this operation writes into types.bal: that is
        // what makes two generated types agree with each other and with what the file already imports.
        ModulePrefixContext typePrefixes = prefixes(filePath, ModuleInfo.from(document.module().descriptor()));
        SourceCodeGenerator sourceCodeGenerator = new SourceCodeGenerator(typePrefixes);
        for (TypeData typeData : typesToGenerate) {
            String codeSnippet = sourceCodeGenerator.generateCodeSnippetForType(typeData);

            if (codeSnippet != null && !codeSnippet.isEmpty()) {
                // Add a newline before the type definition
                String typeDefinition = System.lineSeparator() + codeSnippet;

                List<TextEdit> textEdits = textEditsMap.computeIfAbsent(filePath, path -> new ArrayList<>());
                textEdits.add(new TextEdit(endOfFileRange, typeDefinition));
            }
        }

        // The imports those types need belong to types.bal, not to filePath. Emitted here rather than through the
        // node's ledger, which addImports has already flushed by the time this runs.
        List<String> pending = typePrefixes.pendingImportStatements();
        if (!pending.isEmpty()) {
            Range startOfFileRange = CommonUtils.toRange(rootNode.lineRange().startLine());
            List<TextEdit> textEdits = textEditsMap.computeIfAbsent(filePath, path -> new ArrayList<>());
            for (String signature : pending) {
                textEdits.addFirst(new TextEdit(startOfFileRange,
                        System.lineSeparator() + "import " + signature + ";" + System.lineSeparator()));
            }
        }
    }

    public static class TokenBuilder extends FacetedBuilder<SourceBuilder> {

        private boolean skipFormatting;
        private static final String WHITE_SPACE = " ";

        private static final FormattingTreeModifier
                treeModifier = new FormattingTreeModifier(FormattingOptions.builder().build(), (LineRange) null);
        private final StringBuilder sb;

        public TokenBuilder(SourceBuilder parentBuilder) {
            super(parentBuilder);
            sb = new StringBuilder();
        }

        public TokenBuilder keyword(SyntaxKind keyword) {
            sb.append(keyword.stringValue()).append(WHITE_SPACE);
            return this;
        }

        public TokenBuilder name(String name) {
            sb.append(name);
            return this;
        }

        public TokenBuilder source(String source) {
            sb.append(source);
            return this;
        }

        public TokenBuilder resourcePath(String path) {
            sb.append(path);
            return this;
        }

        public TokenBuilder name(Property property) {
            sb.append(property.toSourceCode());
            return this;
        }

        public TokenBuilder comment(String comment) {
            sb.append(comment);
            return this;
        }

        public TokenBuilder expression(Property property) {
            sb.append(valueOf(property));
            return this;
        }

        public TokenBuilder param(Property property) {
            // Requalified like its named-arg counterpart: a positional argument naming an aliased module needs the
            // same rewrite, and writing it raw bound it to whichever module kept the natural prefix.
            sb.append(CommonUtils.escapeIdentifierFromFormField(valueOf(property)));
            return this;
        }

        public TokenBuilder namedArg(Property property) {
            sb.append(CommonUtils.escapeIdentifierFromFormField(property.codedata().originalName())).append(WHITE_SPACE)
                    .append(SyntaxKind.EQUAL_TOKEN.stringValue()).append(WHITE_SPACE)
                    .append(valueOf(property));
            return this;
        }

        /**
         * The value to write for a property, requalified when this builder belongs to a SourceBuilder. A standalone
         * TokenBuilder has no target file to resolve against and writes the value as it stands.
         */
        private String valueOf(Property property) {
            SourceBuilder sourceBuilder = stepOut();
            return sourceBuilder == null ? property.toSourceCode() : sourceBuilder.requalifiedValue(property);
        }

        public TokenBuilder expression(String exprAsStr) {
            sb.append(exprAsStr);
            return this;
        }

        // Note there is deliberately no Property overload: a type must be rendered through
        // SourceBuilder.requalifiedType so its module qualifiers follow the target file's imports.
        public TokenBuilder expressionWithType(String type, Property variable) {
            sb.append(CommonUtils.escapeTypeSignatureModulePrefixes(type)).append(WHITE_SPACE)
                    .append(variable.toSourceCode()).append(WHITE_SPACE);
            return this;
        }

        public TokenBuilder whiteSpace() {
            sb.append(WHITE_SPACE);
            return this;
        }

        public TokenBuilder openBrace() {
            sb.append(SyntaxKind.OPEN_BRACE_TOKEN.stringValue()).append(System.lineSeparator());
            return this;
        }

        public TokenBuilder rightDoubleArrowToken() {
            sb.append(WHITE_SPACE).append(SyntaxKind.RIGHT_DOUBLE_ARROW_TOKEN.stringValue()).append(WHITE_SPACE);
            return this;
        }

        public TokenBuilder equal() {
            sb.append(WHITE_SPACE).append(SyntaxKind.EQUAL_TOKEN.stringValue()).append(WHITE_SPACE);
            return this;
        }

        public TokenBuilder semicolon() {
            sb.append(SyntaxKind.SEMICOLON_TOKEN.stringValue()).append(System.lineSeparator());
            return this;
        }

        public TokenBuilder closeBrace() {
            sb.append(WHITE_SPACE)
                    .append(SyntaxKind.CLOSE_BRACE_TOKEN.stringValue())
                    .append(WHITE_SPACE);
            return this;
        }

        public TokenBuilder openParen() {
            sb.append(SyntaxKind.OPEN_PAREN_TOKEN.stringValue());
            return this;
        }

        public TokenBuilder closeParen() {
            sb.append(SyntaxKind.CLOSE_PAREN_TOKEN.stringValue());
            return this;
        }

        public TokenBuilder endOfStatement() {
            sb.append(SyntaxKind.SEMICOLON_TOKEN.stringValue()).append(System.lineSeparator());
            return this;
        }

        public TokenBuilder newLine() {
            sb.append(System.lineSeparator());
            return this;
        }

        public TokenBuilder skipFormatting() {
            this.skipFormatting = true;
            return this;
        }

        public TokenBuilder descriptionDoc(String description) {
            sb.append(SyntaxKind.HASH_TOKEN.stringValue())
                    .append(WHITE_SPACE);

            appendDescription(description);
            sb.append(System.lineSeparator());
            return this;
        }

        public TokenBuilder parameterDoc(String paramName, String description) {
            if (description != null && !description.isEmpty()) {
                sb.append(SyntaxKind.HASH_TOKEN.stringValue())
                        .append(WHITE_SPACE)
                        .append(SyntaxKind.PLUS_TOKEN.stringValue())
                        .append(WHITE_SPACE)
                        .append(paramName)
                        .append(WHITE_SPACE)
                        .append("-")
                        .append(WHITE_SPACE);

                appendDescription(description);
                sb.append(System.lineSeparator());
            }
            return this;
        }

        public TokenBuilder returnDoc(String returnDescription) {
            if (returnDescription != null && !returnDescription.isEmpty()) {
                sb.append(SyntaxKind.HASH_TOKEN.stringValue())
                        .append(WHITE_SPACE)
                        .append(SyntaxKind.PLUS_TOKEN.stringValue())
                        .append(WHITE_SPACE)
                        .append(SyntaxKind.RETURN_KEYWORD.stringValue())
                        .append(WHITE_SPACE)
                        .append("-")
                        .append(WHITE_SPACE);

                appendDescription(returnDescription);
                sb.append(System.lineSeparator());
            }
            return this;
        }

        private void appendDescription(String description) {
            // Form text breaks lines with "\n" on every OS, and descriptions read back from source end in one.
            String[] descLines = description.stripTrailing().split("\\R");
            sb.append(descLines[0]);
            for (int i = 1; i < descLines.length; i++) {
                sb.append(System.lineSeparator());
                sb.append(SyntaxKind.HASH_TOKEN.stringValue())
                        .append(WHITE_SPACE)
                        .append(descLines[i]);
            }
        }

        public String build(SourceKind kind) {
            String outputStr = sb.toString();
            if (skipFormatting) {
                return outputStr;
            }

            Node parsedNode = switch (kind) {
                case DECLARATION -> NodeParser.parseModuleMemberDeclaration(outputStr);
                case STATEMENT -> NodeParser.parseStatement(outputStr);
                case EXPRESSION -> NodeParser.parseExpression(outputStr);
                case IMPORT -> NodeParser.parseImportDeclaration(outputStr);
            };
            return parsedNode.apply(treeModifier).toSourceCode().strip();
        }
    }

    public enum SourceKind {
        DECLARATION,
        STATEMENT,
        EXPRESSION,
        IMPORT
    }
}
