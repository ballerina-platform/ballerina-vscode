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

package io.ballerina.flowmodelgenerator.core.model.node;

import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.flowmodelgenerator.core.AiUtils;
import io.ballerina.flowmodelgenerator.core.ConnectionActionProvider;
import io.ballerina.flowmodelgenerator.core.UserFacingException;
import io.ballerina.flowmodelgenerator.core.model.Codedata;
import io.ballerina.flowmodelgenerator.core.model.FlowNode;
import io.ballerina.flowmodelgenerator.core.model.FormBuilder;
import io.ballerina.flowmodelgenerator.core.model.NodeBuilder;
import io.ballerina.flowmodelgenerator.core.model.NodeKind;
import io.ballerina.flowmodelgenerator.core.model.Property;
import io.ballerina.flowmodelgenerator.core.model.PropertyCodedata;
import io.ballerina.flowmodelgenerator.core.model.SourceBuilder;
import io.ballerina.flowmodelgenerator.core.utils.ConfigTomlKeys;
import io.ballerina.flowmodelgenerator.core.utils.ConnectionConfigurables;
import io.ballerina.flowmodelgenerator.core.utils.ConnectionConfigurables.Configurable;
import io.ballerina.flowmodelgenerator.core.utils.ConnectorUtil;
import io.ballerina.flowmodelgenerator.core.utils.FlowNodeUtil;
import io.ballerina.flowmodelgenerator.core.utils.ParamUtils;
import io.ballerina.modelgenerator.commons.CommonUtils;
import io.ballerina.modelgenerator.commons.FunctionData;
import io.ballerina.modelgenerator.commons.FunctionDataBuilder;
import io.ballerina.modelgenerator.commons.ModuleInfo;
import io.ballerina.modelgenerator.commons.PackageUtil;
import io.ballerina.modelgenerator.commons.ParameterData;
import io.ballerina.projects.Module;
import io.ballerina.projects.Project;
import io.ballerina.toml.api.Toml;
import io.ballerina.toml.semantic.ast.TomlBooleanValueNode;
import io.ballerina.toml.semantic.ast.TomlDoubleValueNodeNode;
import io.ballerina.toml.semantic.ast.TomlLongValueNode;
import io.ballerina.toml.semantic.ast.TomlStringValueNode;
import io.ballerina.toml.semantic.ast.TomlValueNode;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.TextDocument;
import io.ballerina.tools.text.TextDocuments;
import org.ballerinalang.langserver.LSClientLogger;
import org.ballerinalang.langserver.commons.BallerinaCompilerApi;
import org.ballerinalang.langserver.commons.workspace.WorkspaceManager;
import org.eclipse.lsp4j.TextEdit;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * Represents a new connection node in the flow model.
 *
 * @since 1.0.0
 */
public class NewConnectionBuilder extends CallBuilder {

    private static final String NEW_CONNECTION_LABEL = "New Connection";

    public static final String INIT_SYMBOL = "init";
    public static final String CHECK_ERROR_DOC = "Terminate on error";
    public static final String CONNECTION_NAME_LABEL = "Connection Name";
    public static final String CONNECTION_TYPE_LABEL = "Connection Type";
    public static final String CONNECTION_NAME_DOC = "Name of the connection";
    private static final String CONNECTIONS_BAL = "connections.bal";
    private static final String CONFIG_BAL = "config.bal";
    /**
     * The key in an argument property's codedata under which the connection form sends what the user chose for its
     * fields' configurables.
     */
    public static final String CONFIGURABLES_DATA_KEY = "configurables";
    private static final String TESTS = "tests";
    private static final String GITIGNORE = ".gitignore";
    // An included record is one argument when the source passes it whole, as `new ({connection: {...}})`.
    private static final Set<ParameterData.Kind> ARGUMENT_KINDS = Set.of(ParameterData.Kind.REQUIRED,
            ParameterData.Kind.DEFAULTABLE, ParameterData.Kind.INCLUDED_FIELD, ParameterData.Kind.INCLUDED_RECORD);
    private static final String DRIVER_SUB_PACKAGE = ".driver";

    /**
     * The init of the connector the form was last built for. Saving the connection reads its types from here
     * rather than loading and compiling the connector a second time. A client generated into the project, or a
     * package of the same workspace, is not kept: its types change with the user's edits.
     */
    private static final AtomicReference<ConnectorInit> LAST_CONNECTOR_INIT = new AtomicReference<>();

    private record ConnectorInit(String connector, FunctionData init) {
    }

    @Override
    public void setConcreteConstData() {
        codedata().node(NodeKind.NEW_CONNECTION).symbol(INIT_SYMBOL);
    }

    @Override
    public Map<Path, List<TextEdit>> toSource(SourceBuilder sourceBuilder) {
        Codedata codedata = sourceBuilder.flowNode.codedata();
        // A new connection's literals become configurables. An existing one's do only when its form sent what the
        // user chose for them, so an edit made without that form keeps the source as it is.
        boolean configures = Boolean.TRUE.equals(codedata.isNew()) || hasConfigurableChoices(sourceBuilder.flowNode);
        List<Configurable> configurables = configures && !sourceBuilder.isForDiagnostics()
                ? useConfigurables(sourceBuilder) : List.of();

        sourceBuilder
                .token().keyword(SyntaxKind.FINAL_KEYWORD).stepOut()
                .newVariable();

        sourceBuilder.checkUnlessUnchecked()
                .newExpression()
                .functionParameters(sourceBuilder.flowNode,
                        Set.of(Property.VARIABLE_KEY, Property.TYPE_KEY, Property.SCOPE_KEY,
                                Property.CHECK_ERROR_KEY));

        Optional<Property> scope = sourceBuilder.getProperty(Property.SCOPE_KEY);
        if (scope.isEmpty()) {
            throw new IllegalStateException("Scope is not defined for the new connection node");
        }
        Path filePath = sourceBuilder.filePath;
        switch (scope.get().value().toString()) {
            case Property.LOCAL_SCOPE -> {
                sourceBuilder.textEdit();
                checkDriverImport(sourceBuilder, codedata, filePath);
            }
            case Property.GLOBAL_SCOPE -> {
                sourceBuilder.textEdit();
                Path projectRoot = sourceBuilder.workspaceManager.projectRoot(filePath);
                checkDriverImport(sourceBuilder, codedata, projectRoot.resolve(CONNECTIONS_BAL));
            }
            default -> throw new IllegalStateException("Invalid scope for the new connection node");
        }

        if (Boolean.FALSE.equals(codedata.isGenerated())) {
            sourceBuilder.acceptImport();
        }

        declareConfigurables(sourceBuilder, configurables);
        preloadConnectorActions(sourceBuilder);
        return sourceBuilder.build();
    }

    /**
     * Replaces the literals among the connection's arguments with configurables, and returns those to declare.
     */
    private List<Configurable> useConfigurables(SourceBuilder sourceBuilder) {
        return useConfigurables(sourceBuilder, () -> connectorInitParameters(sourceBuilder));
    }

    /**
     * Replaces the literals among a node's init arguments with configurables, and returns those to declare.
     *
     * @param initParameters loads the parameters of the init the node's arguments are given for
     */
    static List<Configurable> useConfigurables(SourceBuilder sourceBuilder,
                                               Supplier<Collection<ParameterData>> initParameters) {
        return planConfigurables(sourceBuilder, null, initParameters)
                .map(ConnectionConfigurables::configurables)
                .orElse(List.of());
    }

    /**
     * The configurable each field of the connection's arguments would get on save, or why it can't get one, without
     * changing the connection: what the connection form shows beside each field before the user saves.
     *
     * @param sourceBuilder the source builder of the connection's flow node
     * @return each field a configurable can stand for, and each argument as saving would write it
     */
    @Override
    public ConnectionConfigurables.PreviewResult previewConfigurables(SourceBuilder sourceBuilder) {
        return previewConfigurables(sourceBuilder, () -> connectorInitParameters(sourceBuilder));
    }

    /**
     * {@link #previewConfigurables(SourceBuilder)} for a node whose init parameters the given supplier loads.
     */
    static ConnectionConfigurables.PreviewResult previewConfigurables(
            SourceBuilder sourceBuilder, Supplier<Collection<ParameterData>> initParameters) {
        Map<String, String> arguments = new LinkedHashMap<>();
        // The form keys a preview by its parameter's property, as it does the arguments.
        List<ConnectionConfigurables.Preview> previews = planConfigurables(sourceBuilder, arguments, initParameters)
                .map(ConnectionConfigurables::previews)
                .orElse(List.of())
                .stream()
                .map(preview -> preview.withKey(propertyKey(preview.parameter())))
                .toList();
        return new ConnectionConfigurables.PreviewResult(previews, arguments);
    }

    /**
     * Names the configurables of the connection's literals. Saving rewrites each argument in place; previewing leaves
     * the arguments as they are and collects each one as saving would write it. Each argument's property may carry
     * what the user chose for its fields under the {@value #CONFIGURABLES_DATA_KEY} key of its codedata (see
     * {@link ConnectionConfigurables.Choice#fromData}).
     *
     * @param previewArguments where to collect the rewritten arguments by property key when previewing, or
     *                         {@code null} to save
     * @param initParameters   loads the parameters of the init the arguments are given for
     */
    private static Optional<ConnectionConfigurables> planConfigurables(
            SourceBuilder sourceBuilder, Map<String, String> previewArguments,
            Supplier<Collection<ParameterData>> initParameters) {
        boolean preview = previewArguments != null;
        Map<String, Property> properties = sourceBuilder.flowNode.properties();
        String connection = properties.get(Property.VARIABLE_KEY).value().toString();
        Optional<SemanticModel> semanticModel = sourceBuilder.workspaceManager.semanticModel(sourceBuilder.filePath);
        if (semanticModel.isEmpty()) {
            if (sourceBuilder.lsClientLogger != null) {
                sourceBuilder.lsClientLogger.logWarning("Connection '%s' keeps its literals; %s has no semantic model"
                        .formatted(connection, sourceBuilder.filePath));
            }
            // The form says why it shows no names: saving keeps every value in source.
            if (preview) {
                throw new UserFacingException("The configurables can't be worked out until the project compiles. "
                        + "Saving now keeps the values in source.");
            }
            return Optional.empty();
        }
        SemanticModel model = semanticModel.get();
        Map<String, Symbol> moduleSymbols = model.moduleSymbols().stream()
                .filter(symbol -> symbol.getName().isPresent())
                .collect(Collectors.toMap(symbol -> symbol.getName().get(), symbol -> symbol,
                        (first, second) -> first));
        Path projectRoot = sourceBuilder.workspaceManager.projectRoot(sourceBuilder.filePath);
        ConnectionConfigurables configurables = new ConnectionConfigurables(connection, moduleSymbols,
                symbol -> !model.references(symbol, false).isEmpty(), preview)
                .withExisting(configuredValues(sourceBuilder, projectRoot),
                        symbol -> declarationOf(projectRoot, symbol))
                // An edited connection's literals stay unless the user made them configurable.
                .keepingUnchosen(!Boolean.TRUE.equals(sourceBuilder.flowNode.codedata().isNew()));
        Codedata codedata = sourceBuilder.flowNode.codedata();
        Collection<ParameterData> parameters;
        try {
            parameters = initParameters.get();
        } catch (RuntimeException e) {
            if (sourceBuilder.lsClientLogger != null) {
                sourceBuilder.lsClientLogger.logWarning("Connection '%s' keeps its literals; loading %s failed: %s"
                        .formatted(connection, codedata.object(), e));
            }
            if (preview) {
                throw new UserFacingException(("The configurables can't be worked out: %s couldn't be loaded. Saving "
                        + "now keeps the values in source.").formatted(codedata.object()));
            }
            return Optional.empty();
        }
        for (ParameterData parameter : parameters) {
            String key = propertyKey(parameter.name());
            Property property = properties.get(key);
            if (!ARGUMENT_KINDS.contains(parameter.kind()) || parameter.typeSymbol() == null || property == null
                    || property.value() == null || property.value().toString().isEmpty()) {
                continue;
            }
            String argument = configurables.rewrite(property.toSourceCode(), parameter.name(),
                    parameter.typeSymbol(), parameter.kind() == ParameterData.Kind.INCLUDED_FIELD,
                    choicesOf(property));
            if (preview) {
                previewArguments.put(key, argument);
            } else {
                properties.put(key, AiUtils.createUpdatedProperty(property, argument));
            }
        }
        return Optional.of(configurables);
    }

    /**
     * The parameters of the connector's init, read from the init the form was last built for when it is this one.
     */
    private Collection<ParameterData> connectorInitParameters(SourceBuilder sourceBuilder) {
        Codedata codedata = sourceBuilder.flowNode.codedata();
        String connector = connectorId(codedata.org(), codedata.resolvePackageName(), codedata.module(),
                codedata.object(), codedata.version());
        ConnectorInit lastInit = changesWithProject(codedata, codedata.org(), codedata.resolvePackageName(),
                sourceBuilder.workspaceManager, sourceBuilder.filePath) ? null : LAST_CONNECTOR_INIT.get();
        FunctionData init = lastInit != null && lastInit.connector().equals(connector) ? lastInit.init()
                : connectorInit(codedata, sourceBuilder.workspaceManager, sourceBuilder.filePath,
                        sourceBuilder.lsClientLogger);
        return init.parameters().values();
    }

    /**
     * The key of an init parameter's property in the connection's form: its name, without a quoted identifier's
     * quote, and with a {@code $} before a name a flow node keeps for itself ({@code connection}).
     */
    private static String propertyKey(String parameterName) {
        return FlowNodeUtil.getPropertyKey(ParamUtils.removeLeadingSingleQuote(parameterName));
    }

    /**
     * Whether the connection form sent what the user chose for any argument's configurables.
     */
    static boolean hasConfigurableChoices(FlowNode flowNode) {
        return flowNode.properties() != null && flowNode.properties().values().stream()
                .anyMatch(property -> property != null && property.codedata() != null
                        && property.codedata().data() != null
                        && property.codedata().data().containsKey(CONFIGURABLES_DATA_KEY));
    }

    /**
     * An existing configurable's value, read from the project's Config.toml, as a Ballerina literal.
     */
    private static Function<String, Optional<String>> configuredValues(SourceBuilder sourceBuilder, Path projectRoot) {
        Optional<Toml> toml = ConfigTomlKeys.read(projectRoot.resolve(ConfigTomlKeys.CONFIG_TOML));
        String packageName = sourceBuilder.workspaceManager.project(sourceBuilder.filePath)
                .map(project -> project.currentPackage().packageName().value())
                .orElse("");
        String moduleKey = sourceBuilder.workspaceManager.project(sourceBuilder.filePath)
                .map(project -> project.currentPackage().packageOrg().value() + "." + packageName)
                .orElse("");
        return key -> toml.flatMap(t -> ConfigTomlKeys.valueOf(t, moduleKey, key))
                .flatMap(NewConnectionBuilder::ballerinaLiteral);
    }

    private static Optional<String> ballerinaLiteral(TomlValueNode value) {
        if (value instanceof TomlStringValueNode string) {
            // A value saving can't write back to Config.toml (a line break, say) isn't shown either: the field keeps
            // its reference, which is what saving keeps too.
            String literal = ConnectionConfigurables.ballerinaStringLiteral(string.getValue());
            return ConnectionConfigurables.hasNoTomlForm(literal) ? Optional.empty() : Optional.of(literal);
        }
        if (value instanceof TomlLongValueNode number) {
            return Optional.of(number.getValue().toString());
        }
        // TOML's inf and nan have no Ballerina literal: such a value isn't shown, and the field keeps its reference.
        if (value instanceof TomlDoubleValueNodeNode number && Double.isFinite(number.getValue())) {
            return Optional.of(number.getValue().toString());
        }
        if (value instanceof TomlBooleanValueNode bool) {
            return Optional.of(bool.getValue().toString());
        }
        return Optional.empty();
    }

    /**
     * Where a configurable of the root module is declared, for renaming it across the project.
     */
    private static Optional<ConnectionConfigurables.Declaration> declarationOf(Path projectRoot, Symbol symbol) {
        return symbol.getLocation().flatMap(location -> {
            Path file = projectRoot.resolve(location.lineRange().fileName());
            if (!Files.exists(file)) {
                return Optional.empty();
            }
            return Optional.of(new ConnectionConfigurables.Declaration(file.toString(),
                    location.lineRange().startLine().line(), location.lineRange().startLine().offset()));
        });
    }

    /**
     * What the user chose for the fields of an argument, carried in its property's codedata.
     */
    private static Map<String, ConnectionConfigurables.Choice> choicesOf(Property property) {
        PropertyCodedata codedata = property.codedata();
        if (codedata == null || codedata.data() == null) {
            return Map.of();
        }
        return ConnectionConfigurables.Choice.fromData(codedata.data().get(CONFIGURABLES_DATA_KEY));
    }

    /**
     * Declares the new configurables in config.bal, and writes their values to Config.toml, which is added to the
     * project's .gitignore when it is not listed there. A package with tests also gets the values missing from
     * tests/Config.toml, which is what bal test reads.
     */
    static void declareConfigurables(SourceBuilder sourceBuilder, List<Configurable> configurables) {
        Path projectRoot = sourceBuilder.workspaceManager.projectRoot(sourceBuilder.filePath);
        List<Configurable> declared = configurables.stream().filter(configurable -> !configurable.exists()).toList();
        if (!declared.isEmpty()) {
            Path configBal = projectRoot.resolve(CONFIG_BAL);
            LinePosition end = Files.exists(configBal)
                    ? sourceBuilder.workspaceManager.document(configBal)
                            .map(document -> document.syntaxTree().rootNode().lineRange().endLine())
                            .orElse(LinePosition.from(0, 0))
                    : LinePosition.from(0, 0);
            sourceBuilder.addTextEdit(configBal, new TextEdit(CommonUtils.toRange(end), declared.stream()
                    .map(Configurable::declaration)
                    .collect(Collectors.joining(System.lineSeparator()))));
        }
        writeConfigToml(sourceBuilder, projectRoot.resolve(ConfigTomlKeys.CONFIG_TOML), configurables, true);
        if (!configurables.isEmpty()) {
            ignoreConfigToml(sourceBuilder, projectRoot.resolve(GITIGNORE));
        }
        Path tests = projectRoot.resolve(TESTS);
        if (Files.isDirectory(tests)) {
            writeConfigToml(sourceBuilder, tests.resolve(ConfigTomlKeys.CONFIG_TOML), configurables, false);
        }
    }

    private static void ignoreConfigToml(SourceBuilder sourceBuilder, Path gitignore) {
        String content = "";
        try {
            if (Files.exists(gitignore)) {
                content = Files.readString(gitignore);
            }
        } catch (IOException e) {
            if (sourceBuilder.lsClientLogger != null) {
                sourceBuilder.lsClientLogger.logWarning("Unable to read " + gitignore + ": " + e.getMessage());
            }
            return;
        }
        if (ignoresConfigToml(content)) {
            return;
        }
        // The last matching pattern wins, so the entry goes at the end, after any negation.
        TextDocument document = TextDocuments.from(content);
        LinePosition end = document.linePositionFrom(content.length());
        String separator = end.offset() == 0 ? "" : System.lineSeparator();
        sourceBuilder.addTextEdit(gitignore, new TextEdit(CommonUtils.toRange(end),
                separator + ConfigTomlKeys.CONFIG_TOML + System.lineSeparator()));
    }

    /**
     * Whether the last of the unanchored Config.toml entries, the only ones that also cover tests/Config.toml, has no
     * negation after it.
     */
    private static boolean ignoresConfigToml(String gitignore) {
        List<String> patterns = gitignore.lines().map(String::stripTrailing).toList();
        int entry = patterns.lastIndexOf(ConfigTomlKeys.CONFIG_TOML);
        return entry >= 0 && patterns.stream().skip(entry).noneMatch(pattern -> pattern.startsWith("!"));
    }

    /**
     * Sets each value in a Config.toml: in place where the key has one (unless told to keep existing values), at the
     * root module's top-level keys otherwise. The extension applies the edits one by one, so the replacements come
     * last in the file first, then the insertion.
     */
    private static void writeConfigToml(SourceBuilder sourceBuilder, Path configToml,
                                        List<Configurable> configurables, boolean replace) {
        if (configurables.isEmpty()) {
            return;
        }
        Optional<Toml> toml = ConfigTomlKeys.read(configToml);
        String packageName = sourceBuilder.workspaceManager.project(sourceBuilder.filePath)
                .map(project -> project.currentPackage().packageName().value())
                .orElse("");
        String moduleKey = sourceBuilder.workspaceManager.project(sourceBuilder.filePath)
                .map(project -> project.currentPackage().packageOrg().value() + "." + packageName)
                .orElse("");
        List<TextEdit> replaced = new ArrayList<>();
        StringBuilder inserted = new StringBuilder();
        for (Configurable configurable : configurables) {
            Optional<TomlValueNode> value = toml
                    .flatMap(t -> ConfigTomlKeys.valueOf(t, moduleKey, configurable.key()));
            if (value.isPresent()) {
                // A value saved unchanged stays as the user wrote it (0x1F, 1e10, a literal string).
                if (!replace || ballerinaLiteral(value.get()).filter(configurable.literal()::equals).isPresent()) {
                    continue;
                }
                replaced.add(new TextEdit(CommonUtils.toRange(value.get().location().lineRange()),
                        configurable.configTomlValue()));
            } else {
                inserted.append(configurable.configTomlEntry()).append(System.lineSeparator());
            }
        }
        replaced.stream()
                .sorted(Comparator.comparing((TextEdit edit) -> edit.getRange().getStart().getLine())
                        .thenComparing(edit -> edit.getRange().getStart().getCharacter()).reversed())
                .forEach(edit -> sourceBuilder.addTextEdit(configToml, edit));
        if (!inserted.isEmpty()) {
            sourceBuilder.addTextEdit(configToml,
                    new TextEdit(CommonUtils.toRange(LinePosition.from(0, 0)), inserted.toString()));
        }
    }

    private static void checkDriverImport(SourceBuilder sourceBuilder, Codedata codedata, Path filePath) {
        // TODO: This information should be embedded to the package index.
        // Check if the new connection requires a driver import
        if (CommonUtils.PERSIST_DB_DRIVERS.contains(codedata.getImportSignature())) {
            sourceBuilder.acceptImport(codedata.org(), codedata.module() + DRIVER_SUB_PACKAGE, true);
        }
    }

    @Override
    public void setConcreteTemplateData(TemplateContext context) {
        Codedata codedata = context.codedata();
        FunctionData functionData = connectorInit(codedata, context.workspaceManager(), context.filePath(),
                context.lsClientLogger());
        if (!changesWithProject(codedata, functionData.org(), functionData.packageName(), context.workspaceManager(),
                context.filePath())) {
            LAST_CONNECTOR_INIT.set(new ConnectorInit(connectorId(functionData.org(), functionData.packageName(),
                    functionData.moduleName(), functionData.name(), functionData.version()), functionData));
        }
        metadata()
                .label(ConnectorUtil.getConnectorName(functionData.name(), functionData.moduleName()))
                .description(functionData.description())
                .icon(CommonUtils.generateIcon(functionData.org(), functionData.packageName(),
                        functionData.version()));
        codedata()
                .node(NodeKind.NEW_CONNECTION)
                .org(functionData.org())
                .module(functionData.moduleName())
                .packageName(functionData.packageName())
                .object(functionData.name())
                .version(functionData.version())
                .symbol(INIT_SYMBOL)
                .isGenerated(codedata.isGenerated());

        Module module = context.workspaceManager().module(context.filePath()).orElse(null);
        setParameterProperties(functionData, module);

        if (CommonUtils.hasReturn(functionData.returnType())) {
            setReturnTypeProperties(functionData, context, CONNECTION_NAME_LABEL, CONNECTION_NAME_DOC, true);
        }

        properties()
                .scope(Property.GLOBAL_SCOPE)
                .checkError(true, CHECK_ERROR_DOC, false);
    }

    private FunctionData connectorInit(Codedata codedata, WorkspaceManager workspaceManager, Path filePath,
                                       LSClientLogger lsClientLogger) {
        FunctionDataBuilder functionDataBuilder = new FunctionDataBuilder()
                .parentSymbolType(codedata.object())
                .name(codedata.symbol())
                .moduleInfo(new ModuleInfo(codedata.org(), codedata.resolvePackageName(), codedata.module(),
                        codedata.version()))
                .lsClientLogger(lsClientLogger)
                .functionResultKind(FunctionData.Kind.CONNECTOR)
                .userModuleInfo(moduleInfo)
                .workspaceManager(workspaceManager)
                .filePath(filePath);

        // TODO: If we set the module info properly this logic can be removed.
        if (Boolean.TRUE.equals(codedata.isGenerated())) {
            Path projectPath = filePath.getParent();
            if (projectPath == null) {
                throw new IllegalStateException("Project path not found");
            }
            Project project = PackageUtil.loadProject(workspaceManager, filePath);
            SemanticModel semanticModel = null;
            for (Module module : project.currentPackage().modules()) {
                String moduleNamePath = module.moduleName().moduleNamePart();
                if (moduleNamePath != null && moduleNamePath.equals(codedata.module())) {
                    semanticModel = PackageUtil.getCompilation(project).getSemanticModel(module.moduleId());
                    break;
                }
            }
            if (semanticModel == null) {
                throw new IllegalStateException("Semantic model not found");
            }
            functionDataBuilder.semanticModel(semanticModel);
        }
        return functionDataBuilder.build();
    }

    /**
     * Whether the connector's types change with the user's edits: a client generated into the project, or a package of
     * the same workspace.
     */
    private static boolean changesWithProject(Codedata codedata, String org, String packageName,
                                              WorkspaceManager workspaceManager, Path filePath) {
        if (Boolean.TRUE.equals(codedata.isGenerated())) {
            return true;
        }
        BallerinaCompilerApi compilerApi = BallerinaCompilerApi.getInstance();
        return workspaceManager.project(filePath)
                .flatMap(compilerApi::getWorkspaceProject)
                .map(workspace -> compilerApi.getWorkspaceProjectsInOrder(workspace).stream()
                        .map(Project::currentPackage)
                        .anyMatch(pkg -> pkg.packageOrg().value().equals(org)
                                && pkg.packageName().value().equals(packageName)))
                .orElse(false);
    }

    private static String connectorId(String org, String packageName, String module, String object,
                                      String version) {
        return String.join(":", org, packageName, module, object, version);
    }

    private void preloadConnectorActions(SourceBuilder sourceBuilder) {
        CompletableFuture.runAsync(() -> {
            ConnectionActionProvider.getInstance().populate(sourceBuilder.flowNode.codedata(),
                    sourceBuilder.workspaceManager, sourceBuilder.filePath);
        });
    }

    @Override
    protected void setReturnTypeProperties(FunctionData functionData, TemplateContext context, String label, String doc,
                                           boolean hidden) {
        Set<String> existingNames = new HashSet<>(context.getAllModuleSymbolNames());
        if (context.position() != null) {
            existingNames.addAll(context.getAllVisibleSymbolNames());
        }
        properties()
                .type(functionData.returnType(), false, functionData.importStatements(), hidden,
                        Property.RESULT_TYPE_LABEL)
                .data(functionData.returnType(), existingNames, label, doc, true);
    }

    protected void setParameterProperties(FunctionData function, Module module) {
        boolean hasOnlyRestParams = function.parameters().size() == 1;

        for (ParameterData paramResult : function.parameters().values()) {
            if (paramResult.kind() == ParameterData.Kind.PARAM_FOR_TYPE_INFER) {
                buildInferredTypeProperty(this, paramResult, null, module);
                continue;
            }

            if (paramResult.kind().equals(ParameterData.Kind.INCLUDED_RECORD)) {
                continue;
            }

            String unescapedParamName = ParamUtils.removeLeadingSingleQuote(paramResult.name());
            Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder = properties().custom();
            String label = paramResult.label();
            customPropBuilder
                    .metadata()
                    .label(label == null || label.isEmpty() ? unescapedParamName : label)
                    .description(paramResult.description())
                    .stepOut()
                    .codedata()
                    .kind(paramResult.kind().name())
                    .originalName(paramResult.name())
                    .stepOut()
                    .placeholder(paramResult.placeholder())
                    .defaultValue(paramResult.defaultValue())
                    .editable()
                    .optional(paramResult.optional())
                    .advanced(paramResult.advanced());

            switch (paramResult.kind()) {
                case INCLUDED_RECORD_REST -> {
                    if (hasOnlyRestParams) {
                        customPropBuilder.optional(false).advanced(false);
                    }
                    unescapedParamName = "additionalValues";
                    Property template = customPropBuilder.buildRepeatableTemplates(paramResult.typeSymbol(),
                            semanticModel, moduleInfo);
                    customPropBuilder.type()
                            .fieldType(Property.ValueType.REPEATABLE_MAP)
                            .ballerinaType(paramResult.type())
                            .template(template)
                            .selected(true)
                            .stepOut();
                }
                case REST_PARAMETER -> {
                    if (hasOnlyRestParams) {
                        customPropBuilder.optional(false).advanced(false);
                    }
                    Property template = customPropBuilder.buildRepeatableTemplates(paramResult.typeSymbol(),
                            semanticModel, moduleInfo);
                    customPropBuilder.type()
                            .fieldType(Property.ValueType.REPEATABLE_LIST)
                            .ballerinaType(paramResult.type())
                            .template(template)
                            .selected(true)
                            .stepOut();
                }
                default -> {
                    customPropBuilder.typeWithExpression(paramResult.typeSymbol(), moduleInfo,
                            paramResult.defaultValue());
                }
            }

            customPropBuilder
                    .stepOut()
                    .addProperty(FlowNodeUtil.getPropertyKey(unescapedParamName));
        }
    }

    @Override
    protected NodeKind getFunctionNodeKind() {
        return NodeKind.NEW_CONNECTION;
    }

    @Override
    protected FunctionData.Kind getFunctionResultKind() {
        return FunctionData.Kind.CONNECTOR;
    }
}
