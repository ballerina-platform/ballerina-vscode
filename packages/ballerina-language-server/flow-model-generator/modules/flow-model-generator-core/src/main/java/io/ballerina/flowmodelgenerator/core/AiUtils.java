/*
 *  Copyright (c) 2025, WSO2 LLC. (http://www.wso2.com)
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

import com.google.gson.Gson;
import io.ballerina.centralconnector.RemoteCentral;
import io.ballerina.centralconnector.response.DependentPackage;
import io.ballerina.compiler.api.ModuleID;
import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.Annotatable;
import io.ballerina.compiler.api.symbols.AnnotationAttachmentSymbol;
import io.ballerina.compiler.api.symbols.ClassFieldSymbol;
import io.ballerina.compiler.api.symbols.ClassSymbol;
import io.ballerina.compiler.api.symbols.Documentation;
import io.ballerina.compiler.api.symbols.FunctionSymbol;
import io.ballerina.compiler.api.symbols.FunctionTypeSymbol;
import io.ballerina.compiler.api.symbols.MethodSymbol;
import io.ballerina.compiler.api.symbols.ModuleSymbol;
import io.ballerina.compiler.api.symbols.ParameterSymbol;
import io.ballerina.compiler.api.symbols.Qualifier;
import io.ballerina.compiler.api.symbols.StreamTypeSymbol;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.compiler.api.symbols.SymbolKind;
import io.ballerina.compiler.api.symbols.TypeDescKind;
import io.ballerina.compiler.api.symbols.TypeReferenceTypeSymbol;
import io.ballerina.compiler.api.symbols.TypeSymbol;
import io.ballerina.compiler.api.symbols.UnionTypeSymbol;
import io.ballerina.compiler.api.symbols.VariableSymbol;
import io.ballerina.compiler.api.values.ConstantValue;
import io.ballerina.compiler.syntax.tree.AssignmentStatementNode;
import io.ballerina.compiler.syntax.tree.CheckExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.FieldAccessExpressionNode;
import io.ballerina.compiler.syntax.tree.FunctionArgumentNode;
import io.ballerina.compiler.syntax.tree.FunctionBodyBlockNode;
import io.ballerina.compiler.syntax.tree.FunctionDefinitionNode;
import io.ballerina.compiler.syntax.tree.ImplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.NamedArgumentNode;
import io.ballerina.compiler.syntax.tree.NonTerminalNode;
import io.ballerina.compiler.syntax.tree.PositionalArgumentNode;
import io.ballerina.compiler.syntax.tree.QualifiedNameReferenceNode;
import io.ballerina.compiler.syntax.tree.SeparatedNodeList;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.compiler.syntax.tree.StatementNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.flowmodelgenerator.core.model.AvailableNode;
import io.ballerina.flowmodelgenerator.core.model.Category;
import io.ballerina.flowmodelgenerator.core.model.Codedata;
import io.ballerina.flowmodelgenerator.core.model.FlowNode;
import io.ballerina.flowmodelgenerator.core.model.Item;
import io.ballerina.flowmodelgenerator.core.model.Metadata;
import io.ballerina.flowmodelgenerator.core.model.NodeBuilder;
import io.ballerina.flowmodelgenerator.core.model.NodeKind;
import io.ballerina.flowmodelgenerator.core.model.Option;
import io.ballerina.flowmodelgenerator.core.model.Property;
import io.ballerina.flowmodelgenerator.core.model.PropertyCodedata;
import io.ballerina.flowmodelgenerator.core.model.PropertyType;
import io.ballerina.flowmodelgenerator.core.model.SourceBuilder;
import io.ballerina.flowmodelgenerator.core.utils.ParamUtils;
import io.ballerina.modelgenerator.commons.ApprovalFunctionSync;
import io.ballerina.modelgenerator.commons.CommonUtils;
import io.ballerina.modelgenerator.commons.EvalTemplate;
import io.ballerina.modelgenerator.commons.ModuleInfo;
import io.ballerina.modelgenerator.commons.PackageUtil;
import io.ballerina.projects.DependenciesToml;
import io.ballerina.projects.Document;
import io.ballerina.projects.Package;
import io.ballerina.projects.PackageCompilation;
import io.ballerina.projects.PackageDescriptor;
import io.ballerina.projects.PackageManifest;
import io.ballerina.projects.PackageResolution;
import io.ballerina.projects.Project;
import io.ballerina.projects.ResolvedPackageDependency;
import io.ballerina.projects.SemanticVersion;
import io.ballerina.projects.TomlDocument;
import io.ballerina.tools.diagnostics.Location;
import org.ballerinalang.langserver.common.utils.CommonUtil;
import org.ballerinalang.langserver.commons.BallerinaCompilerApi;
import org.wso2.ballerinalang.compiler.tree.BLangConstantValue;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static io.ballerina.flowmodelgenerator.core.Constants.AI;
import static io.ballerina.flowmodelgenerator.core.Constants.Ai;
import static io.ballerina.flowmodelgenerator.core.Constants.BALLERINA;
import static io.ballerina.flowmodelgenerator.core.Constants.BALLERINAX;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.CHUNKER;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.CHUNKERS;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.CLASS_INIT;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.DATA_LOADER;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.DATA_LOADERS;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.EMBEDDING_PROVIDER;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.EMBEDDING_PROVIDERS;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.KNOWLEDGE_BASE;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.KNOWLEDGE_BASES;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.MODEL_PROVIDER;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.MODEL_PROVIDERS;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.SHORT_TERM_MEMORY_STORE;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.VECTOR_STORE;
import static io.ballerina.flowmodelgenerator.core.model.NodeKind.VECTOR_STORES;

/**
 * Utility class for resolving Ballerina AI module versions, their dependent modules, and supported features.
 * <p>
 * Dependent modules are resolved dynamically from Ballerina Central at runtime. A hardcoded fallback map is maintained
 * for offline scenarios. The {@code versionToFeatures} mapping must be updated when new {@code ballerina/ai} versions
 * introduce new feature categories.
 *
 * @since 1.2.0
 */
public class AiUtils {

    private static final Logger LOGGER = Logger.getLogger(AiUtils.class.getName());

    private static final Map<String, Set<NodeKind>> versionToFeatures = new HashMap<>();
    static final String CATALOG_FALLBACK_FILE = "ai_catalog_fallback.json";
    private static final CatalogFallback FALLBACK_CATALOG = loadFallbackCatalog();
    private static volatile Map<String, List<Module>> dependentModules = FALLBACK_CATALOG.modules();
    private static final Map<String, List<AvailableNode>> cachedModelProviderMap = new HashMap<>();
    private static final Map<String, List<AvailableNode>> cachedEmbeddingProviderMap = new HashMap<>();
    private static final Map<String, List<AvailableNode>> cachedVectorStoreMap = new HashMap<>();
    private static final Map<String, List<AvailableNode>> cachedChunkerMap = new HashMap<>();
    private static final Map<String, List<AvailableNode>> cachedDataLoaderMap = new HashMap<>();
    private static final Map<String, List<AvailableNode>> cachedShortTermMemoryStoreMap = new HashMap<>();
    private static final Map<String, List<AvailableNode>> cachedKnowledgeBaseMap = new HashMap<>();

    // Tracks which categories have been fully built for each AI version
    private static final Map<String, Set<NodeKind>> completedCategories = new HashMap<>();

    // Whether dynamic resolution from Ballerina Central has succeeded
    private static volatile boolean dependentModulesResolved = false;
    // A failed resolution is retried after this long, so an offline catalog does not wait on Central each time.
    private static final long CENTRAL_RETRY_AFTER_MILLIS = TimeUnit.MINUTES.toMillis(5);
    private static long dependentModulesFailedAt = 0;

    // Still resolvable for existing projects, but hidden from the AI component pickers.
    private static final Set<String> DEPRECATED_AI_PACKAGES = Set.of("ai.devant");

    // Picker descriptions for model providers, keyed by "org/package:class". The classes' doc comments are API docs
    // ("X is a client class that..."), too long and too Ballerina-specific to show in the picker.
    private static final Map<String, String> MODEL_PROVIDER_DESCRIPTIONS = Map.ofEntries(
            Map.entry("ballerinax/ai.anthropic:ModelProvider", "Claude models through the Anthropic API."),
            Map.entry("ballerinax/ai.azure:OpenAiModelProvider", "OpenAI models deployed on Azure OpenAI."),
            Map.entry("ballerinax/ai.deepseek:ModelProvider", "DeepSeek models through the DeepSeek API."),
            Map.entry("ballerinax/ai.google.gemini:ModelProvider", "Gemini models through the Gemini API."),
            Map.entry("ballerinax/ai.googleapis.vertex:ModelProvider",
                    "Gemini, Claude, Llama, DeepSeek and other models hosted on Google Vertex AI."),
            Map.entry("ballerinax/ai.mistral:ModelProvider", "Mistral models through the Mistral AI API."),
            Map.entry("ballerinax/ai.ollama:ModelProvider", "Open models running on an Ollama server."),
            Map.entry("ballerinax/ai.openai:ModelProvider", "OpenAI models through the OpenAI API."),
            Map.entry("ballerinax/ai.openrouter:ModelProvider",
                    "Models from many providers through the OpenRouter API."),
            Map.entry("ballerinax/ai.aws.bedrock:ConverseModelProvider",
                    "Any Bedrock model, through the Converse API."),
            Map.entry("ballerinax/ai.aws.bedrock:RuntimeAmazonModelProvider",
                    "Amazon models on the Bedrock Runtime endpoint."),
            Map.entry("ballerinax/ai.aws.bedrock:RuntimeAnthropicModelProvider",
                    "Anthropic models on the Bedrock Runtime endpoint."),
            Map.entry("ballerinax/ai.aws.bedrock:RuntimeDeepSeekModelProvider",
                    "DeepSeek models on the Bedrock Runtime endpoint."),
            Map.entry("ballerinax/ai.aws.bedrock:RuntimeGoogleModelProvider",
                    "Google models on the Bedrock Runtime endpoint."),
            Map.entry("ballerinax/ai.aws.bedrock:RuntimeMistralModelProvider",
                    "Mistral models on the Bedrock Runtime endpoint."),
            Map.entry("ballerinax/ai.aws.bedrock:RuntimeOpenAIModelProvider",
                    "OpenAI models on the Bedrock Runtime endpoint."),
            Map.entry("ballerinax/ai.aws.bedrock:RuntimeQwenModelProvider",
                    "Qwen models on the Bedrock Runtime endpoint.")
    );

    // Keyword cache: "org:name:version" -> list of keywords from Central
    private static final Map<String, List<String>> moduleKeywordsCache = new HashMap<>();

    // Interim keyword filter map — maps each category to keywords that identify relevant packages.
    private static final Map<NodeKind, List<String>> CATEGORY_KEYWORD_FILTERS = Map.of(
            MODEL_PROVIDER, List.of("Model Provider", "model", "llm"),
            EMBEDDING_PROVIDER, List.of("Embedding Provider", "embedding", "openai", "openrouter", "azure"),
            VECTOR_STORE, List.of("Vector Store", "vector"),
            CHUNKER, List.of("Chunker"),
            DATA_LOADER, List.of("Data Loader", "loader"),
            SHORT_TERM_MEMORY_STORE, List.of("Short Term Memory Store", "memory"),
            KNOWLEDGE_BASE, List.of("Knowledge Base", "knowledge", "azure")
    );

    private static final String PACKAGE = "package";
    private static final String ORG = "org";
    private static final String NAME = "name";
    private static final String VERSION = "version";
    private static final String INIT_METHOD = "init";
    // Tells the UI that opening the component's form downloads its package first.
    private static final String PULL_REQUIRED_KEY = "pullRequired";
    private static final AiComponentDiskCache diskCache = new AiComponentDiskCache();
    private static final AtomicBoolean catalogPrewarmed = new AtomicBoolean();

    public static final String MEMORY_DEFAULT_VALUE = "10";
    public static final String AI_PROMPT_TYPE = "ai:Prompt";
    private static final String QUERY_KEY = "query";

    private static final String AGENT_INFO_KEY = "agentInfo";
    private static final String CONNECTION_DATA_KEY = "connection";
    private static final String AGENT_PARAM_DATA_KEY = "agent";
    private static final String AGENT_DESCRIPTION_KEY = "description";
    static final String AGENT_SYSTEM_PROMPT_KEY = "systemPrompt";
    static final String AGENT_TOOLS_KEY = "tools";
    static final String AGENT_SKILLS_KEY = "skills";
    /** Set on {@code agentInfo} when {@code skills} is given by something other than a list constructor. */
    static final String AGENT_SKILLS_READ_ONLY_KEY = "skillsReadOnly";
    static final String MODEL_PROVIDER_METADATA_KEY = "modelProvider";
    static final String MEMORY_METADATA_KEY = "memory";
    private static final String PROPERTY_KEY = "propertyKey";
    private static final String PRESENTATION_KEY = "presentation";
    private static final String MEMORY_INTERFACE_NAME = "Memory";
    private static final String AGENT_TOOL_ANNOT = "AgentTool";
    private static final String REQUIRES_APPROVAL = "requiresApproval";
    private static final String DISPLAY_ANNOT = "display";
    public static final String DISPLAY_LABEL = "label";
    public static final String DISPLAY_ICON_PATH = "iconPath";
    private static final String DISPLAY_GROUPS = "groups";
    static final String AI_GROUP_PATH_KEY = "aiGroupPath";
    private static final String SYSTEM_PROMPT_ROLE = "role";
    private static final String SYSTEM_PROMPT_INSTRUCTIONS = "instructions";

    static {
        versionToFeatures.put("1.0.0",
                Set.of(MODEL_PROVIDERS, EMBEDDING_PROVIDERS, VECTOR_STORES, KNOWLEDGE_BASES));
        versionToFeatures.put("1.3.0", Set.of(CHUNKERS, DATA_LOADERS));
        versionToFeatures.put("1.6.0", Set.of(SHORT_TERM_MEMORY_STORE));
    }

    public static boolean isEvalTemplateFunction(FunctionSymbol function) {
        return function != null && EvalTemplate.from(function).isPresent();
    }

    private static CatalogFallback loadFallbackCatalog() {
        InputStream is = AiUtils.class.getClassLoader().getResourceAsStream(CATALOG_FALLBACK_FILE);
        if (is == null) {
            LOGGER.log(Level.WARNING, CATALOG_FALLBACK_FILE + " not found on classpath");
            return new CatalogFallback(Map.of(), Map.of());
        }
        try (InputStreamReader reader = new InputStreamReader(is, StandardCharsets.UTF_8)) {
            CatalogFallback catalog = new Gson().fromJson(reader, CatalogFallback.class);
            return new CatalogFallback(Map.copyOf(Objects.requireNonNullElse(catalog.modules(), Map.of())),
                    Map.copyOf(Objects.requireNonNullElse(catalog.components(), Map.of())));
        } catch (IOException | RuntimeException e) {
            LOGGER.log(Level.WARNING, "Failed to load " + CATALOG_FALLBACK_FILE, e);
            return new CatalogFallback(Map.of(), Map.of());
        }
    }

    /**
     * Copies a property value from one FlowNode to another.
     *
     * @param targetNode        the node to update
     * @param sourceNode        the node to copy from
     * @param targetPropertyKey the property key in the target node
     * @param sourcePropertyKey the property key in the source node
     */
    public static void copyPropertyValue(FlowNode targetNode, FlowNode sourceNode, String targetPropertyKey,
                                         String sourcePropertyKey) {
        Property targetProperty = targetNode.properties().get(targetPropertyKey);
        Optional<Property> sourceProperty = sourceNode.getProperty(sourcePropertyKey);

        if (targetProperty == null || sourceProperty.isEmpty() ||
                sourceProperty.get().value() == null) {
            return;
        }

        Property updatedProperty = createUpdatedProperty(targetProperty, sourceProperty.get().value());
        targetNode.properties().put(targetPropertyKey, updatedProperty);
    }

    /**
     * Creates an updated property with a new value while preserving all other fields.
     *
     * @param <T>              the type of the new value
     * @param originalProperty the original property
     * @param newValue         the new value to set
     * @return the updated property
     */
    public static <T> Property createUpdatedProperty(Property originalProperty, T newValue) {
        if (originalProperty == null) {
            throw new IllegalArgumentException("Original property cannot be null");
        }

        return new Property(
                originalProperty.metadata(),
                originalProperty.types(),
                newValue,
                originalProperty.oldValue(),
                originalProperty.placeholder(),
                originalProperty.optional(),
                originalProperty.editable(),
                originalProperty.advanced(),
                originalProperty.hidden(),
                originalProperty.modified(),
                originalProperty.diagnostics(),
                originalProperty.codedata(),
                originalProperty.advancedValue(),
                originalProperty.imports(),
                originalProperty.defaultValue(),
                originalProperty.comment(),
                originalProperty.dynamicFormFields(),
                originalProperty.itemOptions()
        );
    }

    /**
     * Creates a copy of a property marked as optional and advanced. All other fields are preserved from the original
     * property.
     *
     * @param original the property to copy from
     * @return the new property with optional=true and advanced=true
     */
    public static Property copyAsOptionalAdvanced(Property original) {
        if (original == null) {
            throw new IllegalArgumentException("Original property cannot be null");
        }
        return new Property(
                original.metadata(),
                original.types(),
                original.value(),
                original.oldValue(),
                original.placeholder(),
                true,  // optional
                original.editable(),
                true,  // advanced
                original.hidden(),
                original.modified(),
                original.diagnostics(),
                original.codedata(),
                original.advancedValue(),
                original.imports(),
                original.defaultValue(),
                original.comment(),
                original.dynamicFormFields(),
                original.itemOptions()
        );
    }

    /**
     * Creates a copy of a property with updated metadata label while preserving all other fields.
     *
     * @param original the property to copy from
     * @param newLabel the new label to set in metadata
     * @return the new property with updated metadata label
     */
    public static Property createPropertyWithUpdatedLabel(Property original, String newLabel) {
        if (original == null) {
            throw new IllegalArgumentException("Original property cannot be null");
        }
        if (original.metadata() == null) {
            throw new IllegalArgumentException("Original property metadata cannot be null");
        }

        Metadata updatedMetadata = new Metadata(
                newLabel,
                original.metadata().description(),
                original.metadata().keywords(),
                original.metadata().icon(),
                original.metadata().functionKind(),
                original.metadata().data(),
                original.metadata().connectors()
        ,
                null);

        return new Property(
                updatedMetadata,
                original.types(),
                original.value(),
                original.oldValue(),
                original.placeholder(),
                original.optional(),
                original.editable(),
                original.advanced(),
                original.hidden(),
                original.modified(),
                original.diagnostics(),
                original.codedata(),
                original.advancedValue(),
                original.imports(),
                original.defaultValue(),
                original.comment(),
                original.dynamicFormFields(),
                original.itemOptions()
        );
    }

    /**
     * Creates a copy of a property with its types replaced by a single SINGLE_SELECT type with the given options. All
     * other fields are preserved from the original property.
     *
     * @param original the property to copy from
     * @param options  the list of option values to show in the select box
     * @return the new property with SINGLE_SELECT type
     */
    public static Property convertToSingleSelect(Property original, List<String> options) {
        List<PropertyType> selectTypes = List.of(
                new PropertyType(Property.ValueType.SINGLE_SELECT, null, null, Option.of(options),
                        null, null, null, true)
        );
        return new Property(
                original.metadata(),
                selectTypes,
                original.value(),
                original.oldValue(),
                original.placeholder(),
                original.optional(),
                original.editable(),
                original.advanced(),
                original.hidden(),
                original.modified(),
                original.diagnostics(),
                original.codedata(),
                original.advancedValue(),
                original.imports(),
                original.defaultValue(),
                original.comment(),
                original.dynamicFormFields(),
                original.itemOptions()
        );
    }

    // Takes the raw property map, not a NodeBuilder, since formBuilder needs a same-class cast to reach.
    public static void fixQueryPromptType(Map<String, Property> props, boolean defaultToPrompt) {
        Property prop = props.get(QUERY_KEY);
        if (prop == null) {
            return;
        }
        props.put(QUERY_KEY, addPromptTypeIfUnionMember(prop, defaultToPrompt));
    }

    /**
     * Adds PROMPT to a property whose type is a union containing {@code ai:Prompt}
     * (e.g. {@code anydata|ai:Prompt|ai:Resume}), which the generic type resolution misses.
     *
     * @param defaultToPrompt selects PROMPT regardless of {@code original}'s value; used for a blank
     *                        template where the value is just a generic placeholder, not real source
     */
    public static Property addPromptTypeIfUnionMember(Property original, boolean defaultToPrompt) {
        if (original.types() == null) {
            return original;
        }
        boolean alreadyHasPrompt = original.types().stream().anyMatch(t -> t.fieldType() == Property.ValueType.PROMPT);
        boolean unionHasPrompt = original.types().stream().anyMatch(t -> t.ballerinaType() != null
                && List.of(t.ballerinaType().split("\\|")).contains(AI_PROMPT_TYPE));
        if (alreadyHasPrompt || !unionHasPrompt) {
            return original;
        }
        boolean isPromptValue = defaultToPrompt || isBacktickTemplateValue(original.value());
        // A string template stays a string in Prompt mode, so it is checked as one; a bare template is an ai:Prompt
        String promptType = !defaultToPrompt && isStringTemplateValue(original.value()) && acceptsString(original)
                ? "string" : AI_PROMPT_TYPE;
        List<PropertyType> updatedTypes = new ArrayList<>();
        updatedTypes.add(new PropertyType(Property.ValueType.PROMPT, promptType, null, null, null, null,
                null, isPromptValue));
        for (PropertyType type : original.types()) {
            updatedTypes.add(new PropertyType(type.fieldType(), type.ballerinaType(), type.scope(), type.options(),
                    type.template(), type.typeMembers(), type.recordSelectorType(), type.typedesc(),
                    isPromptValue ? false : type.selected()));
        }
        return new Property(
                original.metadata(),
                updatedTypes,
                original.value(),
                original.oldValue(),
                isPromptValue ? null : original.placeholder(),
                original.optional(),
                original.editable(),
                original.advanced(),
                original.hidden(),
                original.modified(),
                original.diagnostics(),
                original.codedata(),
                original.advancedValue(),
                original.imports(),
                original.defaultValue(),
                original.comment(),
                original.dynamicFormFields(),
                original.itemOptions()
        );
    }

    private static boolean isStringTemplateValue(Object value) {
        return value instanceof String str && str.trim().matches("(?s)^string\\s*`.*`$");
    }

    private static boolean acceptsString(Property property) {
        return property.types().stream().filter(type -> type.ballerinaType() != null)
                .flatMap(type -> List.of(type.ballerinaType().split("\\|")).stream())
                .map(String::trim)
                .anyMatch(member -> member.equals("string") || member.equals("anydata"));
    }

    private static boolean isBacktickTemplateValue(Object value) {
        if (!(value instanceof String str)) {
            return false;
        }
        return str.trim().startsWith("`") || isStringTemplateValue(str);
    }

    public static void setOptionalPropertiesAdvanced(NodeBuilder nodeBuilder) {
        nodeBuilder.properties().build().replaceAll((key, property) -> property.optional() && !property.advanced()
                ? Property.Builder.copyFrom(property).advanced(true).build() : property);
    }

    /**
     * Adds a property to a NodeBuilder by copying all attributes from an existing property with an optional custom
     * value.
     *
     * @param nodeBuilder the node builder to add the property to
     * @param key         the property key
     * @param property    the existing property to copy from
     * @param customValue the custom value to use instead of the property's original value, or null to use original
     * @param isHidden    whether to mark the property as hidden
     */
    public static void addPropertyFromTemplate(NodeBuilder nodeBuilder, String key, Property property,
                                               String customValue, boolean isHidden) {
        if (nodeBuilder == null || key == null || property == null) {
            throw new IllegalArgumentException("NodeBuilder, key, and property cannot be null");
        }

        if (property.metadata() == null) {
            throw new IllegalArgumentException("Property metadata cannot be null");
        }

        Object valueToUse = customValue != null ? customValue : property.value();
        boolean hidden = isHidden || property.hidden();

        Property existingProperty = nodeBuilder.properties().build().get(key);
        if (hidden && existingProperty != null && existingProperty != property) {
            return;
        }

        Property copied = new Property(
                property.metadata(),
                property.types(),
                valueToUse,
                property.oldValue(),
                property.placeholder(),
                property.optional(),
                property.editable(),
                property.advanced(),
                hidden,
                property.modified(),
                property.diagnostics(),
                property.codedata(),
                property.advancedValue(),
                property.imports(),
                property.defaultValue(),
                property.comment(),
                property.dynamicFormFields(),
                property.itemOptions()
        );
        nodeBuilder.properties().build().put(key, copied);
    }

    /**
     * Adds a simple string property to a NodeBuilder with the specified configuration.
     *
     * @param nodeBuilder  the node builder to add the property to
     * @param key          the property key
     * @param label        the property label
     * @param description  the property description
     * @param placeholder  the placeholder text
     * @param value        the property value
     * @param selectedType the selected field type (PROMPT or EXPRESSION)
     * @param optional     whether the property is optional
     */
    public static void addStringProperty(NodeBuilder nodeBuilder, String key, String label, String description,
                                         String placeholder, String value, Property.ValueType selectedType,
                                         boolean optional) {
        if (nodeBuilder == null || key == null) {
            throw new IllegalArgumentException("NodeBuilder and key cannot be null");
        }

        boolean isPromptSelected = selectedType == Property.ValueType.PROMPT;

        nodeBuilder.properties().custom()
                .metadata()
                    .label(label != null ? label : "")
                    .description(description != null ? description : "")
                    .stepOut()
                .value(value != null && !value.isEmpty() ? value : "")
                .defaultValue("")
                .type()
                    .fieldType(Property.ValueType.PROMPT)
                    .ballerinaType("string")
                    .selected(isPromptSelected)
                    .stepOut()
                .type()
                    .fieldType(Property.ValueType.EXPRESSION)
                    .ballerinaType("string")
                    .selected(!isPromptSelected)
                    .stepOut()
                .placeholder(placeholder != null ? placeholder : "")
                .optional(optional)
                .editable()
                .codedata()
                    .kind(optional ? "DEFAULTABLE" : "REQUIRED")
                    .stepOut()
                .stepOut()
                .addProperty(key);
    }

    /**
     * Creates a default template context for node builders with the specified codedata.
     *
     * @param sourceBuilder the source builder containing workspace and file information
     * @param codedata      the codedata to use for the template context
     * @return the created template context
     */
    public static NodeBuilder.TemplateContext createDefaultTemplateContext(SourceBuilder sourceBuilder,
                                                                           Codedata codedata) {
        if (sourceBuilder == null || codedata == null) {
            throw new IllegalArgumentException("SourceBuilder and codedata cannot be null");
        }

        if (sourceBuilder.flowNode == null || sourceBuilder.flowNode.codedata() == null ||
                sourceBuilder.flowNode.codedata().lineRange() == null) {
            throw new IllegalArgumentException("SourceBuilder must have valid flowNode with codedata and lineRange");
        }

        return new NodeBuilder.TemplateContext(
                sourceBuilder.workspaceManager,
                sourceBuilder.filePath,
                sourceBuilder.flowNode.codedata().lineRange().startLine(),
                codedata,
                null
        );
    }

    /**
     * Copies common properties from source FlowNode to target FlowNode, excluding variable and type properties. Only
     * copies properties that have non-null and non-empty values in the source node.
     *
     * @param targetNode the node to copy properties to
     * @param sourceNode the node to copy properties from
     */
    public static void copyCommonProperties(FlowNode targetNode, FlowNode sourceNode) {
        if (targetNode.properties() == null || sourceNode.properties() == null) {
            return;
        }

        Iterator<Map.Entry<String, Property>> iterator = targetNode.properties().entrySet().iterator();
        while (iterator.hasNext()) {
            Map.Entry<String, Property> targetPropertyEntry = iterator.next();
            String propertyName = targetPropertyEntry.getKey();

            // Skip copying variable and type properties
            if (Property.VARIABLE_KEY.equals(propertyName) || Property.TYPE_KEY.equals(propertyName)) {
                continue;
            }

            Optional<Property> sourceProperty = sourceNode.getProperty(propertyName);

            if (sourceProperty.isPresent()) {
                Property srcProp = sourceProperty.get();
                if (srcProp.value() != null && !srcProp.value().toString().isEmpty()) {
                    // Copy non-empty source values to the target
                    copyPropertyValue(targetNode, sourceNode, propertyName, propertyName);
                } else if (targetPropertyEntry.getValue().optional()) {
                    // Remove optional properties that have been cleared
                    iterator.remove();
                }
            }
        }
    }

    public record Module(String org, String name, String version) {
    }

    // Bundled with the LS: compatible modules per ballerina/ai version, and components per "org:name:version".
    record CatalogFallback(Map<String, List<Module>> modules,
                           Map<String, List<AiComponentDiskCache.CachedComponent>> components) {
    }

    public record GroupSegment(String label, String description, String icon) {
    }

    public record AgentPropertyValue(String value, Property.ValueType selectedType) {
    }

    public static String getBallerinaAiModuleVersion(Project project) {
        return getBallerinaPackageVersion(project, AI);
    }

    /**
     * Returns the version of a {@code ballerina/<packageName>} package recorded in the project's Dependencies.toml,
     * or null when the project does not depend on it yet.
     */
    public static String getBallerinaPackageVersion(Project project, String packageName) {
        return project.currentPackage().dependenciesToml().map(DependenciesToml::tomlDocument).map(TomlDocument::toml)
                .map(toml -> toml.getTables(PACKAGE)).orElse(List.of()).stream()
                .filter(pkg -> BALLERINA.equals(pkg.get(ORG).map(Object::toString).orElse(""))
                        && packageName.equals(pkg.get(NAME).map(Object::toString).orElse("")))
                .findFirst().flatMap(matchedPackage -> matchedPackage.get(VERSION).map(Objects::toString))
                .orElse(null);
    }

    /**
     * Returns the version of {@code ballerina/<packageName>} the project resolves, or null when it does not depend
     * on it. Checked like the service model's {@code ConnectorVersionResolver}: the locked Dependencies.toml entry,
     * then the explicit Ballerina.toml pin, then the resolved dependency graph, which also covers a package the
     * project depends on only transitively and a project that has not been built yet.
     */
    public static String getProjectPackageVersion(Project project, String packageName) {
        String locked = getBallerinaPackageVersion(project, packageName);
        if (locked != null) {
            return locked;
        }
        try {
            Package currentPackage = project.currentPackage();
            PackageManifest manifest = currentPackage.manifest();
            if (manifest != null && manifest.dependencies() != null) {
                for (PackageManifest.Dependency dependency : manifest.dependencies()) {
                    if (BALLERINA.equals(dependency.org().value()) && packageName.equals(dependency.name().value())
                            && dependency.version() != null) {
                        return dependency.version().value().toString();
                    }
                }
            }
            PackageResolution resolution = currentPackage.getResolution();
            if (resolution == null || resolution.dependencyGraph() == null) {
                return null;
            }
            for (ResolvedPackageDependency dependency : resolution.dependencyGraph().getNodes()) {
                PackageDescriptor descriptor = dependency.packageInstance().descriptor();
                if (BALLERINA.equals(descriptor.org().value()) && packageName.equals(descriptor.name().value())) {
                    return descriptor.version().value().toString();
                }
            }
        } catch (RuntimeException e) {
            // Fall through: the project's resolution is unavailable
        }
        return null;
    }

    /**
     * Returns the version of {@code ballerina/<packageName>} to load for a project that does not depend on it yet.
     * Mirrors the service model's {@code ConnectorVersionResolver} for a new dependency: the latest version on
     * Central, else the newest cached version, provided it is at least {@code minimumVersion}, and otherwise
     * {@code minimumVersion} itself. An older cached version is never picked, and a minimum not yet on Central is
     * loaded from the local repository.
     */
    public static String getNewPackageVersion(String packageName, String minimumVersion) {
        if (!PackageUtil.isOffline()) {
            try {
                String centralLatest = RemoteCentral.getInstance().latestPackageVersion(BALLERINA, packageName);
                if (isAtLeast(centralLatest, minimumVersion)) {
                    return centralLatest;
                }
            } catch (RuntimeException e) {
                // Fall back to the cache when Central cannot be reached
            }
        }
        String cached = PackageUtil.cachedVersion(BALLERINA, packageName);
        return isAtLeast(cached, minimumVersion) ? cached : minimumVersion;
    }

    private static boolean isAtLeast(String version, String minimumVersion) {
        if (version == null || version.isBlank()) {
            return false;
        }
        try {
            return !SemanticVersion.from(version).lessThan(SemanticVersion.from(minimumVersion));
        } catch (RuntimeException e) {
            return false;
        }
    }

    /**
     * Resolves the AI module version for internal use (Central API calls, keyword fetching). Falls back to local
     * distribution if not in Dependencies.toml.
     */
    private static String resolveAiModuleVersion(Project project) {
        String version = getBallerinaAiModuleVersion(project);
        if (version != null) {
            return version;
        }
        return resolvePackageVersion(BALLERINA, AI).orElse(null);
    }

    public static Optional<String> resolvePackageVersion(String org, String packageName) {
        // Delegate to PackageUtil.cachedVersion, which performs the same offline metadata resolution
        // on the current thread's sample project. Doing it here directly would be a second consumer
        // of the sample-project resolver to keep thread-safe; keeping a single owner avoids that.
        return Optional.ofNullable(PackageUtil.cachedVersion(org, packageName));
    }

    private static synchronized void ensureDependentModulesResolved() {
        if (dependentModulesResolved
                || System.currentTimeMillis() - dependentModulesFailedAt < CENTRAL_RETRY_AFTER_MILLIS) {
            return;
        }
        try {
            loadDependentModulesFromCentral();
            dependentModulesResolved = true;
        } catch (RuntimeException e) {
            dependentModulesFailedAt = System.currentTimeMillis();
            LOGGER.log(Level.WARNING,
                    "Failed to resolve dependent modules from Ballerina Central, using hardcoded fallback", e);
        }
    }

    private static void loadDependentModulesFromCentral() {
        List<String> allVersions = RemoteCentral.getInstance().allPackageVersions(BALLERINA, AI);
        if (allVersions.isEmpty()) {
            return;
        }

        Map<String, List<DependentPackage>> allDeps =
                RemoteCentral.getInstance().dependentPackages(BALLERINA, AI, allVersions);

        Map<String, List<Module>> resolved = new HashMap<>();
        for (Map.Entry<String, List<DependentPackage>> entry : allDeps.entrySet()) {
            List<Module> modules = entry.getValue().stream()
                    .filter(dep -> BALLERINAX.equals(dep.organization()) && dep.name().startsWith("ai."))
                    .map(dep -> new Module(dep.organization(), dep.name(), dep.version()))
                    .toList();
            if (!modules.isEmpty()) {
                resolved.put(entry.getKey(), modules);
            }
        }

        dependentModules = Map.copyOf(resolved);
    }

    public static List<Module> getLatestCompatibleModules(String version) {
        ensureDependentModulesResolved();
        return latestCompatibleModules(version, dependentModules);
    }

    static List<Module> latestCompatibleModules(String version, Map<String, List<Module>> moduleMap) {
        Collection<List<Module>> candidateModules = (version == null)
                ? moduleMap.values()
                : moduleMap.entrySet().stream()
                .filter(entry -> compareMajorMinor(version, entry.getKey()) >= 0)
                .map(Map.Entry::getValue)
                .toList();

        Map<String, Module> latestModules = candidateModules.stream()
                .flatMap(Collection::stream)
                .filter(module -> !DEPRECATED_AI_PACKAGES.contains(module.name))
                .collect(Collectors.toMap(
                        module -> module.org + ":" + module.name,
                        module -> module,
                        (existing, candidate) ->
                                compareSemver(candidate.version, existing.version) >= 0 ? candidate : existing
                ));
        latestModules.put(AI, new Module(BALLERINA, AI, version));

        // If version is null, set all dependent module versions to null
        // so the latest compatible modules will be pulled
        return latestModules.values().stream()
                .map(module -> version == null ? new Module(module.org, module.name, null) : module)
                .toList();
    }

    public static Set<NodeKind> getSupportedFeatures(String version) {
        Stream<Set<NodeKind>> featureSets = (version == null) ? versionToFeatures.values().stream()
                : versionToFeatures.entrySet().stream()
                .filter(entry -> compareSemver(version, entry.getKey()) >= 0)
                .map(Map.Entry::getValue);
        return featureSets.flatMap(Collection::stream).collect(Collectors.toSet());
    }

    public static int compareSemver(String version1, String version2) {
        String[] parts1 = version1.split("\\.");
        String[] parts2 = version2.split("\\.");
        int length = Math.max(parts1.length, parts2.length);

        for (int i = 0; i < length; i++) {
            int num1 = i < parts1.length ? Integer.parseInt(parts1[i]) : 0;
            int num2 = i < parts2.length ? Integer.parseInt(parts2[i]) : 0;
            if (num1 != num2) {
                return Integer.compare(num1, num2);
            }
        }
        return 0;
    }

    // Compares only major.minor (ignores patch) — patch bumps within the same minor are backward-compatible.
    static int compareMajorMinor(String version1, String version2) {
        String[] parts1 = version1.split("\\.");
        String[] parts2 = version2.split("\\.");
        for (int i = 0; i < 2; i++) {
            int num1 = i < parts1.length ? Integer.parseInt(parts1[i]) : 0;
            int num2 = i < parts2.length ? Integer.parseInt(parts2[i]) : 0;
            if (num1 != num2) {
                return Integer.compare(num1, num2);
            }
        }
        return 0;
    }

    /**
     * Fetches the Central metadata of the AI component catalog (dependent modules and their keywords) in the
     * background, so the first catalog view (model providers, memory, knowledge bases) does not wait on Central.
     *
     * @param project The project whose ballerina/ai version selects the compatible modules
     */
    public static void prewarmCatalog(Project project) {
        if (!PackageUtil.isOffline() && catalogPrewarmed.compareAndSet(false, true)) {
            CompletableFuture.runAsync(() -> ensureKeywordsLoaded(pinUserDeclaredVersions(project,
                    getLatestCompatibleModules(resolveAiModuleVersion(project)))));
        }
    }

    /**
     * Returns the AI components of a category that are compatible with the project's {@code ballerina/ai} version.
     *
     * @param project    the project whose dependencies select the compatible modules
     * @param category   the AI component category
     * @param cachedOnly when true, returns at once from the bundled catalog and the disk cache, without calling
     *                   Ballerina Central or pulling packages
     * @return the components of the category
     */
    public static List<AvailableNode> getComponents(Project project, NodeKind category, boolean cachedOnly) {
        if (cachedOnly) {
            String aiModuleVersion = resolveAiModuleVersion(project);
            return collectComponents(project, category, aiModuleVersion,
                    pinUserDeclaredVersions(project, latestCompatibleModules(aiModuleVersion, dependentModules)),
                    false);
        }
        buildCategoryCache(project, category);
        return getCategoryCache(category).getOrDefault(getProjectCacheKey(project), List.of());
    }

    private static String getProjectCacheKey(Project project) {
        return project.sourceRoot().toAbsolutePath().toString();
    }

    /**
     * Checks if an available node matches the search query by comparing against both the module name and the display
     * label (case-insensitive).
     */
    public static boolean matchesQuery(AvailableNode node, String query) {
        if (query == null || query.isBlank()) {
            return true;
        }
        String lowerQuery = query.toLowerCase(Locale.ROOT);
        Codedata codedata = node.codedata();
        String module = codedata.module();
        String packageName = codedata.packageName();
        String org = codedata.org();
        String object = codedata.object();
        String label = node.metadata() != null ? node.metadata().label() : null;
        String description = node.metadata() != null ? node.metadata().description() : null;
        return (module != null && module.toLowerCase(Locale.ROOT).contains(lowerQuery))
                || (packageName != null && packageName.toLowerCase(Locale.ROOT).contains(lowerQuery))
                || (org != null && org.toLowerCase(Locale.ROOT).contains(lowerQuery))
                || (object != null && object.toLowerCase(Locale.ROOT).contains(lowerQuery))
                || (label != null && label.toLowerCase(Locale.ROOT).contains(lowerQuery))
                || (description != null && description.toLowerCase(Locale.ROOT).contains(lowerQuery));
    }

    /**
     * Builds an AI component category that keeps single-component packages as direct leaves and groups packages
     * exposing multiple implementations of the requested component type. Grouping happens after component discovery,
     * so every leaf retains the original codedata needed for template generation.
     *
     * @param categoryLabel the label of the outer AI component category
     * @param components the discovered component implementations
     * @param query the optional search query
     * @return the category containing direct leaves and package groups
     */
    public static Category buildAdaptiveAiComponentCategory(String categoryLabel, List<AvailableNode> components,
                                                            String query) {
        Map<String, List<AvailableNode>> componentsByPackage = components.stream()
                .collect(Collectors.groupingBy(node -> node.codedata().org() + ":" + node.codedata().packageName(),
                        LinkedHashMap::new, Collectors.toList()));

        List<Item> items = componentsByPackage.entrySet().stream()
                .map(entry -> buildAdaptiveAiComponentItem(categoryLabel, entry.getValue(), query))
                .filter(Objects::nonNull)
                .toList();

        return new Category.Builder(null).metadata().label(categoryLabel).stepOut().items(items).build();
    }

    private static Item buildAdaptiveAiComponentItem(String categoryLabel, List<AvailableNode> components,
                                                     String query) {
        AvailableNode firstComponent = components.getFirst();
        String org = firstComponent.codedata().org();
        String packageName = firstComponent.codedata().packageName();
        String groupLabel = getPackageDisplayLabel(packageName) + " " + categoryLabel;

        // The group icon is the package icon when the selected version is available. For latest-version
        // components, codedata deliberately omits the version, so retain the discovered icon instead of
        // constructing an invalid "null" package-icon URL.
        String packageIcon = firstComponent.codedata().version() == null
                ? firstComponent.metadata().icon()
                : CommonUtils.generateIcon(org, packageName, firstComponent.codedata().version());

        GroupNode root = new GroupNode(groupLabel, getPackageDisplayLabel(packageName),
                categoryLabel + " available in " + org + "/" + packageName, packageIcon);
        for (AvailableNode component : components) {
            GroupNode current = root;
            for (GroupSegment segment : groupPathOf(component)) {
                current = current.subgroup(segment, categoryLabel);
            }
            current.children.add(withoutGroupPath(component));
        }

        Item tree = root.toItem(packageIcon);
        if (query == null || query.isBlank()) {
            return tree;
        }
        if (tree instanceof AvailableNode leaf) {
            return matchesQuery(leaf, query) ? leaf : null;
        }
        Category category = (Category) tree;
        return matchesQuery(groupLabel, packageName, org, query) ? category : filterGroupChildren(category, query);
    }

    private static Item filterGroupTree(Item item, String query) {
        if (item instanceof AvailableNode node) {
            return matchesQuery(node, query) ? node : null;
        }
        Category category = (Category) item;
        String lowerQuery = query.toLowerCase(Locale.ROOT);
        return containsIgnoreCase(category.metadata().label(), lowerQuery)
                || containsIgnoreCase(category.metadata().description(), lowerQuery)
                ? category : filterGroupChildren(category, query);
    }

    private static Category filterGroupChildren(Category category, String query) {
        List<Item> matches = category.items().stream()
                .map(child -> filterGroupTree(child, query))
                .filter(Objects::nonNull)
                .toList();
        return matches.isEmpty() ? null : new Category(category.metadata(), new ArrayList<>(matches));
    }

    private static boolean containsIgnoreCase(String value, String lowerQuery) {
        return value != null && value.toLowerCase(Locale.ROOT).contains(lowerQuery);
    }

    private static final class GroupNode {

        private final String label;
        private final String displayName;
        private final String fallbackDescription;
        private final List<Object> children = new ArrayList<>();
        private final Map<String, GroupNode> subgroups = new HashMap<>();
        private String description;
        private String icon;

        private GroupNode(String label, String displayName, String fallbackDescription, String icon) {
            this.label = label;
            this.displayName = displayName;
            this.fallbackDescription = fallbackDescription;
            this.icon = icon;
        }

        private GroupNode subgroup(GroupSegment segment, String categoryLabel) {
            GroupNode subgroup = subgroups.computeIfAbsent(segment.label(), label -> {
                GroupNode created = new GroupNode(label, label, categoryLabel + " in " + displayName, null);
                children.add(created);
                return created;
            });
            if (subgroup.description == null) {
                subgroup.description = segment.description();
            }
            if (subgroup.icon == null) {
                subgroup.icon = segment.icon();
            }
            return subgroup;
        }

        // A group with a single leaf is replaced by that leaf; a group with a single subgroup is kept.
        private Item toItem(String inheritedIcon) {
            String resolvedIcon = icon != null ? icon : inheritedIcon;
            List<Item> items = children.stream()
                    .map(child -> child instanceof GroupNode group ? group.toItem(resolvedIcon) : (Item) child)
                    .toList();
            if (items.size() == 1 && items.getFirst() instanceof AvailableNode leaf) {
                return leaf;
            }
            Metadata metadata = new Metadata.Builder<Category.Builder>(null)
                    .label(label)
                    .description(description != null ? description : fallbackDescription)
                    .icon(resolvedIcon)
                    .build();
            return new Category(metadata, new ArrayList<>(items));
        }
    }

    private static boolean matchesQuery(String groupLabel, String packageName, String org, String query) {
        if (query == null || query.isBlank()) {
            return true;
        }
        String lowerQuery = query.toLowerCase(Locale.ROOT);
        return groupLabel.toLowerCase(Locale.ROOT).contains(lowerQuery)
                || packageName.toLowerCase(Locale.ROOT).contains(lowerQuery)
                || org.toLowerCase(Locale.ROOT).contains(lowerQuery);
    }

    private static String getPackageDisplayLabel(String packageName) {
        int lastDot = packageName.lastIndexOf('.');
        String rawPackageName = lastDot >= 0 ? packageName.substring(lastDot + 1) : packageName;
        return formatProviderName(rawPackageName);
    }

    private static List<Module> pinUserDeclaredVersions(Project project, List<Module> modules) {
        Map<String, String> userVersions = project.currentPackage().dependenciesToml()
                .map(DependenciesToml::tomlDocument).map(TomlDocument::toml)
                .map(toml -> toml.getTables(PACKAGE)).orElse(List.of()).stream()
                .collect(Collectors.toMap(
                        pkg -> pkg.get(ORG).map(Object::toString).orElse("") + ":"
                                + pkg.get(NAME).map(Object::toString).orElse(""),
                        pkg -> pkg.get(VERSION).map(Objects::toString).orElse(""),
                        (v1, v2) -> v1
                ));

        return modules.stream()
                .map(m -> {
                    String key = m.org() + ":" + m.name();
                    String userVersion = userVersions.get(key);
                    return (userVersion != null && !userVersion.isEmpty())
                            ? new Module(m.org(), m.name(), userVersion) : m;
                })
                .toList();
    }

    private static synchronized void buildCategoryCache(Project project, NodeKind category) {
        String cacheKey = getProjectCacheKey(project);
        Set<NodeKind> completed = completedCategories.computeIfAbsent(cacheKey, k -> new HashSet<>());
        if (completed.contains(category)) {
            return;
        }
        // Use resolveAiModuleVersion for internal resolution (falls back to local distribution)
        String aiModuleVersion = resolveAiModuleVersion(project);
        List<Module> modules = pinUserDeclaredVersions(project, getLatestCompatibleModules(aiModuleVersion));
        ensureKeywordsLoaded(modules);
        getCategoryCache(category).remove(cacheKey);
        mergeIntoCache(getCategoryCache(category), cacheKey,
                collectComponents(project, category, aiModuleVersion, modules, true));
        // A list built from the fallback catalog is built again once Central answers.
        if (dependentModulesResolved) {
            completed.add(category);
        }
    }

    // An unscanned or unscannable module falls back to its bundled version, so cached and refreshed lists agree.
    private static List<AvailableNode> collectComponents(Project project, NodeKind category, String aiModuleVersion,
                                                         List<Module> modules, boolean scan) {
        boolean hasDependenciesToml = project.currentPackage().dependenciesToml().isPresent();
        Map<String, Module> bundledVersions = pinUserDeclaredVersions(project,
                latestCompatibleModules(aiModuleVersion, FALLBACK_CATALOG.modules())).stream()
                .collect(Collectors.toMap(AiUtils::moduleKey, Function.identity(), (first, second) -> first));
        List<AvailableNode> nodes = new ArrayList<>();
        for (Module module : modules) {
            Module bundled = bundledVersions.getOrDefault(moduleKey(module), module);
            componentsOf(module, category, scan, hasDependenciesToml)
                    .or(() -> componentsOf(bundled, category, false, hasDependenciesToml))
                    .ifPresent(nodes::addAll);
        }
        nodes.sort(Comparator.comparing(n -> n.codedata().module()));
        return nodes;
    }

    private static Optional<List<AvailableNode>> componentsOf(Module module, NodeKind category, boolean scan,
                                                              boolean hasDependenciesToml) {
        ModuleInfo moduleInfo = new ModuleInfo(module.org(), module.name(), module.name(), module.version());
        // Omitting the version (null) in codedata means "use latest from Central".
        String codedataVersion = hasDependenciesToml ? module.version() : null;
        return cachedComponents(moduleInfo)
                .or(() -> scan && moduleMatchesCategory(module, category) ? scanAndCache(moduleInfo) : Optional.empty())
                .map(components -> {
                    boolean pullRequired = module.version() == null
                            || PackageUtil.isModuleUnresolved(module.org(), module.name(), module.version());
                    return components.stream()
                            .filter(component -> category.name().equals(component.category()))
                            .map(component -> reconstructFromCache(component, moduleInfo, codedataVersion,
                                    pullRequired))
                            .toList();
                });
    }

    private static String moduleKey(Module module) {
        return module.org() + ":" + module.name();
    }

    static String componentKey(String org, String name, String version) {
        return org + ":" + name + ":" + version;
    }

    private static Optional<List<AiComponentDiskCache.CachedComponent>> cachedComponents(ModuleInfo module) {
        return Optional.ofNullable(FALLBACK_CATALOG.components()
                        .get(componentKey(module.org(), module.packageName(), module.version())))
                .or(() -> diskCache.load(module.org(), module.packageName(), module.version()));
    }

    private static Optional<List<AiComponentDiskCache.CachedComponent>> scanAndCache(ModuleInfo module) {
        Optional<List<AiComponentDiskCache.CachedComponent>> components = scanModule(module);
        // Saves an empty list too: "no components here" is as expensive to compute as a non-empty one.
        components.ifPresent(found -> diskCache.save(module.org(), module.packageName(), module.version(), found));
        return components;
    }

    // Pulls the package if it is not local; empty when it cannot be resolved or compiled.
    static Optional<List<AiComponentDiskCache.CachedComponent>> scanModule(ModuleInfo module) {
        Optional<SemanticModel> semanticModel;
        try {
            semanticModel = getSemanticModel(module);
        } catch (Exception e) {
            LOGGER.log(Level.WARNING, "Failed to load AI module " + module.org() + "/" + module.packageName() + ":"
                    + module.version(), e);
            return Optional.empty();
        }
        return semanticModel.map(model -> model.moduleSymbols().stream()
                .filter(ClassSymbol.class::isInstance)
                .map(ClassSymbol.class::cast)
                .flatMap(classSymbol -> Optional.ofNullable(classifyComponent(classSymbol))
                        .map(kind -> toCachedComponent(classSymbol,
                                buildAvailableNode(classSymbol, module, module.version(), kind), kind))
                        .stream())
                .toList());
    }

    private static NodeKind classifyComponent(ClassSymbol classSymbol) {
        if (isModelProviderClass(classSymbol)) {
            return MODEL_PROVIDER;
        }
        if (isEmbeddingProviderClass(classSymbol)) {
            return EMBEDDING_PROVIDER;
        }
        if (isVectorStoreClass(classSymbol)) {
            return VECTOR_STORE;
        }
        if (isChunkerClass(classSymbol)) {
            return CHUNKER;
        }
        if (isDataLoaderClass(classSymbol)) {
            return DATA_LOADER;
        }
        if (isShortTermMemoryStoreClass(classSymbol)) {
            return SHORT_TERM_MEMORY_STORE;
        }
        if (isKnowledgeBaseClass(classSymbol)) {
            return KNOWLEDGE_BASE;
        }
        return null;
    }

    private static Map<String, List<AvailableNode>> getCategoryCache(NodeKind category) {
        return switch (category) {
            case MODEL_PROVIDER -> cachedModelProviderMap;
            case EMBEDDING_PROVIDER -> cachedEmbeddingProviderMap;
            case VECTOR_STORE -> cachedVectorStoreMap;
            case CHUNKER -> cachedChunkerMap;
            case DATA_LOADER -> cachedDataLoaderMap;
            case SHORT_TERM_MEMORY_STORE -> cachedShortTermMemoryStoreMap;
            case KNOWLEDGE_BASE -> cachedKnowledgeBaseMap;
            default -> throw new IllegalArgumentException("Unsupported AI component category: " + category);
        };
    }

    private static void mergeIntoCache(Map<String, List<AvailableNode>> cacheMap,
                                       String version, List<AvailableNode> newNodes) {
        if (newNodes.isEmpty()) {
            return;
        }
        List<AvailableNode> sorted = newNodes.stream()
                .sorted(Comparator.comparing(n -> n.codedata().module())).toList();
        cacheMap.merge(version, sorted,
                (existing, incoming) -> Stream.concat(existing.stream(), incoming.stream())
                        .distinct()
                        .sorted(Comparator.comparing(n -> n.codedata().module()))
                        .toList());
    }

    private static synchronized void ensureKeywordsLoaded(List<Module> allModules) {
        try {
            // Only fetch keywords for modules not already in the cache
            List<DependentPackage> modulesToFetch = allModules.stream()
                    .filter(m -> BALLERINAX.equals(m.org()) && m.version() != null)
                    .filter(m -> !moduleKeywordsCache.containsKey(
                            m.org() + ":" + m.name() + ":" + m.version()))
                    .map(m -> new DependentPackage(m.org(), m.name(), m.version()))
                    .toList();
            if (!modulesToFetch.isEmpty()) {
                Map<String, List<String>> keywords =
                        RemoteCentral.getInstance().packageKeywords(modulesToFetch);
                moduleKeywordsCache.putAll(keywords);
            }
        } catch (RuntimeException e) {
            LOGGER.log(Level.WARNING, "Failed to fetch package keywords from Central, skipping keyword filtering", e);
        }
    }

    private static boolean moduleMatchesCategory(Module module, NodeKind category) {
        // ballerina/ai is always included — it's the core module
        if (BALLERINA.equals(module.org()) && AI.equals(module.name())) {
            return true;
        }

        List<String> filterKeywords = CATEGORY_KEYWORD_FILTERS.get(category);
        if (filterKeywords == null || filterKeywords.isEmpty()) {
            // No filter defined for this category — include all modules
            return true;
        }

        String key = module.org() + ":" + module.name() + ":" + module.version();
        List<String> moduleKeywords = moduleKeywordsCache.get(key);
        if (moduleKeywords == null || moduleKeywords.isEmpty()) {
            // No keywords available (offline or not fetched) — include the module to be safe
            return true;
        }

        // Case-insensitive substring match: does any module keyword contain any filter keyword?
        return moduleKeywords.stream().anyMatch(kw ->
                filterKeywords.stream().anyMatch(filter ->
                        kw.toLowerCase(Locale.ROOT).contains(filter.toLowerCase(Locale.ROOT))));
    }

    private static Optional<SemanticModel> getSemanticModel(ModuleInfo module) {
        return module.version() == null ? PackageUtil.getSemanticModel(module.org(), module.moduleName())
                : PackageUtil.getSemanticModel(module);
    }

    private static boolean isModelProviderClass(ClassSymbol classSymbol) {
        return classSymbol.getName().isPresent()
                && classSymbol.typeInclusions().stream()
                .anyMatch(inclusion -> inclusion.nameEquals(Ai.MODEL_PROVIDER_TYPE_NAME));
    }

    private static boolean isEmbeddingProviderClass(ClassSymbol classSymbol) {
        return classSymbol.getName().isPresent()
                && classSymbol.typeInclusions().stream()
                .anyMatch(inclusion -> inclusion.nameEquals(Ai.EMBEDDING_PROVIDER_TYPE_NAME));
    }

    private static boolean isVectorStoreClass(ClassSymbol classSymbol) {
        return classSymbol.getName().isPresent()
                && classSymbol.typeInclusions().stream()
                .anyMatch(inclusion -> inclusion.nameEquals(Ai.VECTOR_STORE_TYPE_NAME));
    }

    private static boolean isChunkerClass(ClassSymbol classSymbol) {
        return classSymbol.getName().isPresent()
                && classSymbol.typeInclusions().stream()
                .anyMatch(inclusion -> inclusion.nameEquals(Ai.CHUNKER_TYPE_NAME));
    }

    private static boolean isDataLoaderClass(ClassSymbol classSymbol) {
        return classSymbol.getName().isPresent()
                && classSymbol.typeInclusions().stream()
                .anyMatch(inclusion -> inclusion.nameEquals(Ai.DATA_LOADER_TYPE_NAME));
    }

    private static boolean isShortTermMemoryStoreClass(ClassSymbol classSymbol) {
        return classSymbol.getName().isPresent()
                && classSymbol.typeInclusions().stream()
                .anyMatch(inclusion -> inclusion.nameEquals(Ai.SHORT_TERM_MEMORY_STORE_TYPE_NAME));
    }

    private static boolean isKnowledgeBaseClass(ClassSymbol classSymbol) {
        return classSymbol.getName().isPresent()
                && classSymbol.typeInclusions().stream()
                .anyMatch(inclusion -> inclusion.nameEquals(Ai.KNOWLEDGE_BASE_TYPE_NAME));
    }

    private static AvailableNode buildAvailableNode(ClassSymbol classSymbol, ModuleInfo moduleInfo,
                                                    String codedataVersion, NodeKind kind) {
        String className = classSymbol.getName().orElse("");
        String label = getDisplayLabel(classSymbol)
                .orElseGet(() -> buildLabel(moduleInfo.moduleName(), className));
        String description = classSymbol.documentation()
                .flatMap(Documentation::description)
                .orElse(getDefaultNodeLabel(kind, label.split(" ")[0]));

        // Prefer the class-specific icon from the @display annotation; fall back to the package icon.
        String icon = getDisplayIcon(classSymbol)
                .orElseGet(() -> CommonUtils.generateIcon(moduleInfo.org(), moduleInfo.packageName(),
                        moduleInfo.version()));
        Metadata metadata = withGroupPath(new Metadata.Builder<>(null).label(label).description(description)
                .icon(icon), getGroupPath(classSymbol)).build();
        Codedata.Builder<Object> codedataBuilder = new Codedata.Builder<>(null).version(codedataVersion)
                .packageName(moduleInfo.packageName()).module(moduleInfo.moduleName()).org(moduleInfo.org())
                .node(kind);

        switch (className) {
            case Ai.WSO2_MODEL_PROVIDER_NAME -> codedataBuilder.symbol(Ai.GET_DEFAULT_MODEL_PROVIDER_METHOD);
            case Ai.WSO2_EMBEDDING_PROVIDER_NAME -> codedataBuilder.symbol(Ai.GET_DEFAULT_EMBEDDING_PROVIDER_METHOD);
            default -> codedataBuilder.object(className).symbol(INIT_METHOD);
        }
        return new AvailableNode(metadata, codedataBuilder.build(), true);
    }

    private static AvailableNode reconstructFromCache(AiComponentDiskCache.CachedComponent comp,
                                                      ModuleInfo moduleInfo, String codedataVersion,
                                                      boolean pullRequired) {
        String icon = (comp.icon() != null && !comp.icon().isEmpty()) ? comp.icon()
                : CommonUtils.generateIcon(moduleInfo.org(), moduleInfo.packageName(), moduleInfo.version());
        String description = MODEL_PROVIDER_DESCRIPTIONS.getOrDefault(
                moduleInfo.org() + "/" + moduleInfo.packageName() + ":" + comp.className(), comp.description());
        Metadata.Builder<Object> metadataBuilder = withGroupPath(new Metadata.Builder<>(null).label(comp.label())
                .description(description).icon(icon), comp.groupPath());
        if (pullRequired) {
            metadataBuilder.data(PULL_REQUIRED_KEY, true);
        }
        Metadata metadata = metadataBuilder.build();
        NodeKind kind = NodeKind.valueOf(comp.category());
        Codedata.Builder<Object> codedataBuilder = new Codedata.Builder<>(null).version(codedataVersion)
                .packageName(moduleInfo.packageName()).module(moduleInfo.moduleName()).org(moduleInfo.org())
                .node(kind);
        if (INIT_METHOD.equals(comp.symbol())) {
            codedataBuilder.object(comp.className()).symbol(INIT_METHOD);
        } else {
            codedataBuilder.symbol(comp.symbol());
        }
        return new AvailableNode(metadata, codedataBuilder.build(), true);
    }

    private static AiComponentDiskCache.CachedComponent toCachedComponent(ClassSymbol classSymbol,
                                                                          AvailableNode node, NodeKind category) {
        String className = classSymbol.getName().orElse("");
        return new AiComponentDiskCache.CachedComponent(className, node.metadata().label(),
                node.metadata().description(), category.name(), node.codedata().symbol(), node.metadata().icon(),
                groupPathOf(node));
    }

    private static <T> Metadata.Builder<T> withGroupPath(Metadata.Builder<T> builder, List<GroupSegment> path) {
        return path == null || path.isEmpty() ? builder : builder.addData(AI_GROUP_PATH_KEY, List.copyOf(path));
    }

    // The path only shapes the tree, so it is not sent to the client with the leaf.
    private static AvailableNode withoutGroupPath(AvailableNode node) {
        Metadata metadata = node.metadata();
        if (metadata == null || metadata.data() == null || !metadata.data().containsKey(AI_GROUP_PATH_KEY)) {
            return node;
        }
        Map<String, Object> data = new LinkedHashMap<>(metadata.data());
        data.remove(AI_GROUP_PATH_KEY);
        return new AvailableNode(new Metadata(metadata.label(), metadata.description(), metadata.keywords(),
                metadata.icon(), metadata.functionKind(), data.isEmpty() ? null : data, metadata.connectors(),
                metadata.draft()), node.codedata(), node.enabled());
    }

    private static List<GroupSegment> groupPathOf(AvailableNode node) {
        Map<String, Object> data = node.metadata() != null ? node.metadata().data() : null;
        if (data == null || !(data.get(AI_GROUP_PATH_KEY) instanceof List<?> path)) {
            return List.of();
        }
        return path.stream().filter(GroupSegment.class::isInstance).map(GroupSegment.class::cast).toList();
    }

    static List<GroupSegment> getGroupPath(ClassSymbol classSymbol) {
        for (AnnotationAttachmentSymbol annot : classSymbol.annotAttachments()) {
            if (!annot.typeDescriptor().nameEquals(DISPLAY_ANNOT) || annot.attachmentValue().isEmpty()
                    || !(unwrapConstant(annot.attachmentValue().get()) instanceof Map<?, ?> display)
                    || !(unwrapConstant(display.get(DISPLAY_GROUPS)) instanceof List<?> path)) {
                continue;
            }
            List<GroupSegment> segments = new ArrayList<>();
            for (Object element : path) {
                GroupSegment segment = toGroupSegment(unwrapConstant(element));
                if (segment == null) {
                    LOGGER.warning("Ignoring the @display groups of " + classSymbol.getName().orElse("")
                            + ": each entry must be a label or a record with a label");
                    return List.of();
                }
                segments.add(segment);
            }
            return segments;
        }
        return List.of();
    }

    private static GroupSegment toGroupSegment(Object value) {
        if (value instanceof String label) {
            return label.isBlank() ? null : new GroupSegment(label.strip(), null, null);
        }
        if (value instanceof Map<?, ?> segment && unwrapConstant(segment.get("label")) instanceof String label
                && !label.isBlank()) {
            return new GroupSegment(label.strip(), constantString(segment.get("description")),
                    constantString(segment.get("iconPath")));
        }
        return null;
    }

    private static Optional<String> getDisplayLabel(ClassSymbol classSymbol) {
        return getDisplayField(classSymbol, "label");
    }

    private static Optional<String> getDisplayIcon(ClassSymbol classSymbol) {
        return getDisplayField(classSymbol, "iconPath");
    }

    private static Optional<String> getDisplayField(ClassSymbol classSymbol, String field) {
        return classSymbol.annotAttachments().stream()
                .filter(a -> a.typeDescriptor().getName().map("display"::equals).orElse(false))
                .findFirst()
                .flatMap(AnnotationAttachmentSymbol::attachmentValue)
                .filter(v -> v.value() instanceof Map)
                .map(v -> ((Map<?, ?>) v.value()).get(field))
                .filter(ConstantValue.class::isInstance)
                .map(v -> ((ConstantValue) v).value().toString())
                .filter(value -> !value.isEmpty());
    }

    private static String buildLabel(String moduleName, String className) {
        if (Ai.WSO2_MODEL_PROVIDER_NAME.equals(className)) {
            return "Default Model Provider (Choreo)";
        }
        if (Ai.WSO2_EMBEDDING_PROVIDER_NAME.equals(className)) {
            return "Default Embedding Provider (Choreo)";
        }

        int lastDot = moduleName.lastIndexOf('.');
        String rawProviderName = lastDot >= 0 ? moduleName.substring(lastDot + 1) : moduleName.replaceAll("^ai", "");
        String providerName = formatProviderName(rawProviderName);
        String splitClassName = splitPascalCase(className);
        String label = normalizeProviderCasing(providerName + " " + splitClassName)
                .trim().replaceAll("\\s+", " ");
        return label;
    }

    private static String formatProviderName(String providerName) {
        return normalizeProviderCasing(splitPascalCase(capitalizeFirstChar(providerName)));
    }

    private static String normalizeProviderCasing(String providerName) {
        return providerName
                .replaceAll("(?i)openai", "OpenAI")
                .replaceAll("(?i)mssql", "MSSQL")
                .replaceAll("(?i)\\bai\\b", "AI")
                .replaceAll("(?i)\\baws\\b", "AWS")
                .replace("Open AI", "OpenAI")
                .replace("Openrouter", "OpenRouter");
    }

    private static String splitPascalCase(String input) {
        if (input == null || input.isEmpty()) {
            return input;
        }
        return input.replaceAll("(?<=[a-z0-9])(?=[A-Z])", " ");
    }

    private static String capitalizeFirstChar(String word) {
        if (word == null || word.isEmpty()) {
            return word;
        }
        return Character.toUpperCase(word.charAt(0)) + word.substring(1);
    }

    private static String getDefaultNodeLabel(NodeKind kind, String providerName) {
        return switch (kind) {
            case MODEL_PROVIDER -> "Provides an interface to interact with " + providerName + " LLMs.";
            case EMBEDDING_PROVIDER -> "Provides an interface to interact with " + providerName + " embedding models.";
            case VECTOR_STORE -> "Vector store implementation to connect with " + providerName + " vector database.";
            case CHUNKER -> "Splits the provided document.";
            case DATA_LOADER -> "Loads documents from specified data source.";
            case SHORT_TERM_MEMORY_STORE -> "Short-term memory store for " + providerName + " chat messages.";
            case KNOWLEDGE_BASE -> "Knowledge base for semantic retrieval and RAG workflows.";
            default -> null;
        };
    }

    public static Codedata getDefaultModelProviderCodedata(String orgName) {
        return new Codedata.Builder<>(null)
                .node(Objects.equals(orgName, BALLERINA) ? MODEL_PROVIDER : CLASS_INIT)
                .org(orgName)
                .module(AI)
                .packageName(AI)
                .object(Objects.equals(orgName, BALLERINA) ? null : Ai.OPEN_AI_PROVIDER)
                .symbol(Objects.equals(orgName, BALLERINA) ? Ai.GET_DEFAULT_MODEL_PROVIDER_METHOD : INIT_METHOD)
                .build();
    }

    public static Codedata getDefaultAgentCodedata(String orgName) {
        return new Codedata.Builder<>(null)
                .node(NodeKind.AGENT)
                .object(Ai.AGENT_TYPE_NAME)
                .org(orgName)
                .module(AI)
                .packageName(AI)
                .symbol(Ai.AGENT_SYMBOL_NAME)
                .build();
    }

    /**
     * Replaces backticks in a string with an expression that works in string template.
     *
     * @param input the string that may contain backticks
     * @return the string with backticks replaced by ${"`"} for safe use in string templates
     */
    public static String replaceBackticksForStringTemplate(String input) {
        if (input == null || input.isEmpty()) {
            return "string ``";
        }
        // Check if input is a string template
        if (input.matches("(?s)string\\s+`.*`")) {
            int firstBacktick = input.indexOf('`');
            String prefix = input.substring(0, firstBacktick + 1);
            String content = input.substring(firstBacktick + 1, input.length() - 1);
            String replacedContent = content.replace("`", "${\"`\"}");
            return prefix + replacedContent + "`";
        }
        String escaped = input.replace("`", "${\"`\"}");
        return "string `" + escaped + "`";
    }

    /**
     * Reverts template string interpolation expressions back to backticks.
     *
     * @param input the string that may contain ${"`"} expressions
     * @return the string with ${"`"} expressions replaced by backticks
     */
    public static String restoreBackticksFromStringTemplate(String input) {
        if (input == null) {
            return "";
        }
        return input.replace("${\"`\"}", "`");
    }

    /**
     * Result of a tool compatibility check.
     *
     * @param compatible whether the symbol is tool-compatible
     * @param reason     the reason for incompatibility, or {@code null} if compatible
     */
    public record AgentToolCompatibility(boolean compatible, String reason) {
    }

    /**
     * Checks whether a function or action is compatible for use as an agent tool. A symbol is tool-compatible if:
     * <ul>
     *   <li>It is isolated (remote methods always qualify)</li>
     *   <li>All parameters are subtypes of {@code anydata}</li>
     *   <li>The return type is a subtype of {@code anydata | stream&lt;subtype-of-anydata&gt; | http:Response}</li>
     * </ul>
     *
     * @param qualifiers         the qualifiers of the function/method
     * @param functionTypeSymbol the function type descriptor
     * @param semanticModel      the semantic model for type resolution
     * @return the compatibility result with a reason if incompatible
     */
    public static AgentToolCompatibility checkAgentToolCompatibility(List<Qualifier> qualifiers,
                                                                     FunctionTypeSymbol functionTypeSymbol,
                                                                     SemanticModel semanticModel) {
        // 1. Check isolation (remote methods are always isolated)
        if (!qualifiers.contains(Qualifier.REMOTE) && !qualifiers.contains(Qualifier.ISOLATED)) {
            return new AgentToolCompatibility(false, "Function must be isolated to be used as an agent tool");
        }

        TypeSymbol anydata = semanticModel.types().ANYDATA;

        // 2. Check all parameters are subtypes of anydata (skip typedesc params used for type inference)
        Optional<List<ParameterSymbol>> optParams = functionTypeSymbol.params();
        if (optParams.isPresent()) {
            for (ParameterSymbol param : optParams.get()) {
                if (CommonUtils.getRawType(param.typeDescriptor()).typeKind() == TypeDescKind.TYPEDESC) {
                    continue;
                }
                if (!CommonUtils.subTypeOf(param.typeDescriptor(), anydata)) {
                    return new AgentToolCompatibility(false,
                            "Parameter '" + param.getName().orElse("?") + "' of type '"
                                    + param.typeDescriptor().signature() + "' is not a subtype of anydata");
                }
            }
        }

        // 3. Check return type is subtype of anydata | stream<subtype-of-anydata> | http:Response
        Optional<TypeSymbol> optReturnType = functionTypeSymbol.returnTypeDescriptor();
        if (optReturnType.isPresent() && !isValidAgentToolReturnType(optReturnType.get(), anydata)) {
            return new AgentToolCompatibility(false,
                    "Return type must be a subtype of anydata, stream<anydata>, or http:Response");
        }

        return new AgentToolCompatibility(true, null);
    }

    /**
     * Categorizes a connector action's return type for the "create activity from connection" form.
     *
     * @param kind {@code "dependent"} (the return type depends on a typedesc parameter, so the user
     *             picks it — like a databinding type), {@code "anydata"} (a concrete data type usable
     *             as-is and shown read-only), or {@code "undeterminable"} (contains object/stream/etc.,
     *             so the user must pick the type and may need to fix the generated return statement)
     * @param type the resolved success (non-error) return type signature; empty for {@code "dependent"}
     */
    public record ReturnTypeInfo(String kind, String type) {
    }

    /**
     * Analyzes a function's return type to drive the activity-from-connection return-type field.
     * Mirrors the return-type rules of {@link #checkAgentToolCompatibility}.
     */
    public static ReturnTypeInfo analyzeReturnType(FunctionTypeSymbol functionTypeSymbol,
                                                   SemanticModel semanticModel) {
        Optional<List<ParameterSymbol>> optParams = functionTypeSymbol.params();
        boolean dependent = optParams.isPresent() && optParams.get().stream()
                .anyMatch(p -> CommonUtils.getRawType(p.typeDescriptor()).typeKind() == TypeDescKind.TYPEDESC);
        if (dependent) {
            return new ReturnTypeInfo("dependent", "");
        }
        Optional<TypeSymbol> optReturnType = functionTypeSymbol.returnTypeDescriptor();
        if (optReturnType.isEmpty()) {
            return new ReturnTypeInfo("anydata", "");
        }
        TypeSymbol successType = nonErrorReturnType(optReturnType.get());
        if (successType == null) {
            return new ReturnTypeInfo("anydata", "");
        }
        TypeSymbol anydata = semanticModel.types().ANYDATA;
        // Use the module-qualified signature (e.g. "http:Response") rather than TypeSymbol.signature(),
        // which embeds the module version ("ballerina:http:2.16.5:Response") and makes goldens break on
        // every central patch bump.
        String signature = CommonUtils.getTypeSignature(semanticModel, successType, false);
        if (CommonUtils.subTypeOf(successType, anydata)) {
            return new ReturnTypeInfo("anydata", signature);
        }
        return new ReturnTypeInfo("undeterminable", signature);
    }

    /**
     * Returns the names of the function's parameters whose type is not a subtype of {@code anydata}
     * (skipping the typedesc type-infer parameter). The create-activity-from-connection form surfaces
     * these as {@code anydata} with a warning, since a workflow activity parameter must be serializable.
     */
    public static List<String> getNonAnydataParams(FunctionTypeSymbol functionTypeSymbol,
                                                   SemanticModel semanticModel) {
        List<String> nonDataParams = new ArrayList<>();
        Optional<List<ParameterSymbol>> optParams = functionTypeSymbol.params();
        if (optParams.isEmpty()) {
            return nonDataParams;
        }
        TypeSymbol anydata = semanticModel.types().ANYDATA;
        for (ParameterSymbol param : optParams.get()) {
            if (CommonUtils.getRawType(param.typeDescriptor()).typeKind() == TypeDescKind.TYPEDESC) {
                continue;
            }
            if (!CommonUtils.subTypeOf(param.typeDescriptor(), anydata)) {
                param.getName().ifPresent(nonDataParams::add);
            }
        }
        return nonDataParams;
    }

    // Returns the non-error/non-nil part of a (possibly union) return type, or null when it carries
    // no data (e.g. error?).
    private static TypeSymbol nonErrorReturnType(TypeSymbol returnType) {
        TypeSymbol rawType = CommonUtils.getRawType(returnType);
        if (rawType.typeKind() != TypeDescKind.UNION) {
            TypeDescKind kind = rawType.typeKind();
            return (kind == TypeDescKind.ERROR || kind == TypeDescKind.NIL) ? null : returnType;
        }
        List<TypeSymbol> members = ((UnionTypeSymbol) rawType).memberTypeDescriptors().stream()
                .filter(m -> {
                    TypeDescKind kind = CommonUtils.getRawType(m).typeKind();
                    return kind != TypeDescKind.ERROR && kind != TypeDescKind.NIL;
                })
                .toList();
        if (members.isEmpty()) {
            return null;
        }
        return members.size() == 1 ? members.get(0) : returnType;
    }

    private static boolean isValidAgentToolReturnType(TypeSymbol returnType, TypeSymbol anydata) {
        TypeSymbol rawType = CommonUtils.getRawType(returnType);

        if (rawType.typeKind() == TypeDescKind.UNION) {
            UnionTypeSymbol unionType = (UnionTypeSymbol) rawType;
            for (TypeSymbol memberType : unionType.memberTypeDescriptors()) {
                TypeSymbol rawMember = CommonUtils.getRawType(memberType);
                if (rawMember.typeKind() == TypeDescKind.ERROR) {
                    continue;
                }
                if (!isValidAgentToolReturnType(rawMember, anydata)) {
                    return false;
                }
            }
            return true;
        }

        if (rawType.typeKind() == TypeDescKind.STREAM) {
            return CommonUtils.subTypeOf(((StreamTypeSymbol) rawType).typeParameter(), anydata);
        }

        if (isHttpResponse(returnType)) {
            return true;
        }

        return CommonUtils.subTypeOf(rawType, anydata);
    }

    private static boolean isHttpResponse(TypeSymbol typeSymbol) {
        Optional<String> name = typeSymbol.getName();
        Optional<ModuleSymbol> module = typeSymbol.getModule();
        if (name.isPresent() && module.isPresent()) {
            ModuleID moduleId = module.get().id();
            return BALLERINA.equals(moduleId.orgName())
                    && "http".equals(moduleId.packageName())
                    && "Response".equals(name.get());
        }
        return false;
    }

    private record AgentToolData(String name, String path, String description, String type,
                                 boolean requiresApproval) {
    }

    private record WiredParam(String name, int index) {
    }

    public static void applyAgentTypeMetadata(NodeBuilder nodeBuilder, ClassSymbol classSymbol,
                                              SeparatedNodeList<FunctionArgumentNode> argumentNodes, Project project,
                                              Function<ExpressionNode, Object> modelIconResolver,
                                              Function<ExpressionNode, Object> memoryDataResolver) {
        markClientConnectionParams(nodeBuilder, classSymbol);

        markAgentParams(nodeBuilder, classSymbol);

        AgentInfo info = resolveAgentInfo(classSymbol, project);
        Map<String, Object> agentInfo = baseAgentMetadata(classSymbol, info);
        if (info.modelParam() != null) {
            applyWiredParam(nodeBuilder, argumentNodes, info.modelParam(), agentInfo, MODEL_PROVIDER_METADATA_KEY,
                    modelIconResolver);
        }
        if (info.memoryParam() != null) {
            applyWiredParam(nodeBuilder, argumentNodes, info.memoryParam(), agentInfo, MEMORY_METADATA_KEY,
                    memoryDataResolver);
        }
        addAgentMetadata(nodeBuilder, agentInfo);
    }

    public static void applyAgentRunMetadata(NodeBuilder nodeBuilder, ClassSymbol classSymbol,
                                             SeparatedNodeList<FunctionArgumentNode> argumentNodes, Project project,
                                             Function<ExpressionNode, Object> modelResolver) {
        AgentInfo info = resolveAgentInfo(classSymbol, project);
        Map<String, Object> agentInfo = baseAgentMetadata(classSymbol, info);
        if (info.modelParam() != null && modelResolver != null) {
            ExpressionNode arg = getArgumentForParam(argumentNodes, info.modelParam());
            if (arg != null) {
                Object resolved = modelResolver.apply(arg);
                addPresentationMetadata(agentInfo, MODEL_PROVIDER_METADATA_KEY, resolved);
            }
        }
        addAgentMetadata(nodeBuilder, agentInfo);
    }

    private static Map<String, Object> baseAgentMetadata(ClassSymbol classSymbol, AgentInfo info) {
        Map<String, Object> agentInfo = new HashMap<>();
        getCustomAgentDescription(classSymbol)
                .ifPresent(description -> agentInfo.put(AGENT_DESCRIPTION_KEY, description));
        addSystemPromptMetadata(agentInfo, info.systemPrompt());
        if (!info.tools().isEmpty()) {
            agentInfo.put(AGENT_TOOLS_KEY, info.tools());
        }
        if (info.skills() != null) {
            agentInfo.put(AGENT_SKILLS_KEY, info.skills());
        }
        return agentInfo;
    }

    private static void addSystemPromptMetadata(Map<String, Object> agentInfo, SystemPromptData systemPrompt) {
        if (systemPrompt == null) {
            return;
        }
        Map<String, String> agentData = new HashMap<>();
        if (systemPrompt.role() != null) {
            agentData.put(SYSTEM_PROMPT_ROLE, systemPrompt.role());
        }
        if (systemPrompt.instructions() != null) {
            agentData.put(SYSTEM_PROMPT_INSTRUCTIONS, systemPrompt.instructions());
        }
        if (!agentData.isEmpty()) {
            agentInfo.put(AGENT_SYSTEM_PROMPT_KEY, agentData);
        }
    }

    static void addAgentMetadata(NodeBuilder nodeBuilder, Map<String, Object> agentInfo) {
        if (!agentInfo.isEmpty()) {
            nodeBuilder.metadata().addData(AGENT_INFO_KEY, agentInfo);
        }
    }

    /**
     * What an agent definition shows of itself.
     *
     * @param systemPrompt the agent's role and instructions, or {@code null}
     * @param tools        the agent's tools
     * @param modelParam   the init parameter that takes the model provider, or {@code null}
     * @param memoryParam  the init parameter that takes the memory, or {@code null}
     * @param skills       the agent's skill entries, or {@code null} when its metadata says nothing of skills, as for
     *                     an agent built with an ai module that has none
     */
    private record AgentInfo(SystemPromptData systemPrompt, List<AgentToolData> tools, WiredParam modelParam,
                             WiredParam memoryParam, List<AgentSkills.SkillData> skills) {
        private static final AgentInfo EMPTY = new AgentInfo(null, List.of(), null, null, null);
    }

    private record SystemPromptData(String role, String instructions) {
    }

    private static AgentInfo resolveAgentInfo(ClassSymbol classSymbol, Project project) {
        Optional<AgentInfo> fromAnnotation = readAgentMetadata(classSymbol);
        if (fromAnnotation.isPresent()) {
            return fromAnnotation.get();
        }
        if (!isWorkspaceClass(classSymbol, project)) {
            return AgentInfo.EMPTY;
        }
        return new AgentInfo(workspaceSystemPrompt(classSymbol, project), toolMethodsOf(classSymbol, project),
                initParamOfType(classSymbol, Ai.MODEL_PROVIDER_TYPE_NAME).orElse(null),
                initParamOfType(classSymbol, MEMORY_INTERFACE_NAME).orElse(null),
                workspaceSkills(classSymbol, project));
    }

    private static SystemPromptData workspaceSystemPrompt(ClassSymbol classSymbol, Project project) {
        Optional<Location> location = classSymbol.initMethod().flatMap(MethodSymbol::getLocation);
        Optional<ModuleID> module = classSymbol.getModule().map(ModuleSymbol::id);
        if (location.isEmpty() || module.isEmpty()) {
            return null;
        }
        for (Project owner : getProjectsForModule(module.get().orgName(), module.get().packageName(), project)) {
            Document document = CommonUtils.getDocument(owner, location.get());
            if (document == null) {
                continue;
            }
            NonTerminalNode node = ((ModulePartNode) document.syntaxTree().rootNode())
                    .findNode(location.get().textRange());
            MappingConstructorExpressionNode mapping = findSystemPromptMapping(node);
            if (mapping != null) {
                return toSystemPrompt(mapping);
            }
        }
        return null;
    }

    private static MappingConstructorExpressionNode findSystemPromptMapping(NonTerminalNode node) {
        ImplicitNewExpressionNode newExpr = findSelfAgentNew(node);
        return newExpr != null && namedArgument(newExpr, AGENT_SYSTEM_PROMPT_KEY)
                instanceof MappingConstructorExpressionNode mapping ? mapping : null;
    }

    /**
     * Finds the {@code self.agent = check new (...)} assignment in the function that encloses {@code node}, the class's
     * {@code init} method, and returns its {@code new} expression.
     */
    private static ImplicitNewExpressionNode findSelfAgentNew(NonTerminalNode node) {
        while (node != null && !(node instanceof FunctionDefinitionNode)) {
            node = node.parent();
        }
        if (node == null || !(((FunctionDefinitionNode) node).functionBody() instanceof FunctionBodyBlockNode body)) {
            return null;
        }
        for (StatementNode stmt : body.statements()) {
            if (!(stmt instanceof AssignmentStatementNode assign)
                    || !assign.varRef().toSourceCode().strip().equals("self.agent")) {
                continue;
            }
            ExpressionNode expr = assign.expression();
            if (expr instanceof CheckExpressionNode check) {
                expr = check.expression();
            }
            if (expr instanceof ImplicitNewExpressionNode newExpr && newExpr.parenthesizedArgList().isPresent()) {
                return newExpr;
            }
        }
        return null;
    }

    private static ClassSymbol classOf(TypeSymbol type) {
        if (type instanceof ClassSymbol classSymbol) {
            return classSymbol;
        }
        if (type instanceof TypeReferenceTypeSymbol reference) {
            return reference.definition() instanceof ClassSymbol classSymbol ? classSymbol
                    : classOf(reference.typeDescriptor());
        }
        if (type instanceof UnionTypeSymbol union) {
            // `check new (...)` in a function that can return an error is typed `Agent|error`.
            for (TypeSymbol member : union.memberTypeDescriptors()) {
                ClassSymbol classSymbol = classOf(member);
                if (classSymbol != null) {
                    return classSymbol;
                }
            }
        }
        return null;
    }

    private static ExpressionNode namedArgument(ImplicitNewExpressionNode newExpr, String name) {
        for (FunctionArgumentNode arg : newExpr.parenthesizedArgList().get().arguments()) {
            if (arg instanceof NamedArgumentNode named && named.argumentName().name().text().equals(name)) {
                return named.expression();
            }
        }
        return null;
    }

    /**
     * Reads the skills of a project's own agent class from the {@code skills} argument of the {@code ai:Agent} its
     * {@code init} method builds, as the compiler plugin would record them in {@code @display{agentMetadata}}, which
     * the project's source doesn't carry. Returns {@code null} when the class can't be read or its ai module has no
     * skills, so the agent shows none; an empty list when the agent has no skills.
     */
    static List<AgentSkills.SkillData> workspaceSkills(ClassSymbol classSymbol, Project project) {
        Optional<Location> location = classSymbol.initMethod().flatMap(MethodSymbol::getLocation);
        Optional<ModuleID> module = classSymbol.getModule().map(ModuleSymbol::id);
        if (location.isEmpty() || module.isEmpty()) {
            return null;
        }
        for (Project owner : getProjectsForModule(module.get().orgName(), module.get().packageName(), project)) {
            Document document = CommonUtils.getDocument(owner, location.get());
            if (document == null) {
                continue;
            }
            NonTerminalNode node = ((ModulePartNode) document.syntaxTree().rootNode())
                    .findNode(location.get().textRange());
            ImplicitNewExpressionNode newExpr = findSelfAgentNew(node);
            if (newExpr == null) {
                continue;
            }
            SemanticModel semanticModel = PackageUtil.getCompilation(owner.currentPackage())
                    .getSemanticModel(document.module().moduleId());
            if (!AgentSkills.isSupported(classOf(semanticModel.typeOf(newExpr).orElse(null)))) {
                return null;
            }
            // skills = [...], or the skills field of the record the agent is configured with.
            ExpressionNode skills;
            try {
                skills = AgentSkillsEditor.skillsValue(newExpr.parenthesizedArgList().orElse(null)).orElse(null);
            } catch (IllegalStateException e) {
                skills = null;
            }
            return AgentSkills.read(skills, semanticModel);
        }
        return null;
    }

    private static SystemPromptData toSystemPrompt(MappingConstructorExpressionNode mapping) {
        String role = null;
        String instructions = null;
        for (MappingFieldNode field : mapping.fields()) {
            if (!(field instanceof SpecificFieldNode f) || f.valueExpr().isEmpty()) {
                continue;
            }
            String src = f.valueExpr().get().toSourceCode().strip();
            int firstBacktick = src.indexOf('`');
            int lastBacktick = src.lastIndexOf('`');
            String value = firstBacktick >= 0 && lastBacktick > firstBacktick
                    ? src.substring(firstBacktick + 1, lastBacktick)
                    : src.replaceAll("^\"|\"$", "");
            switch (f.fieldName().toSourceCode().trim()) {
                case SYSTEM_PROMPT_ROLE -> role = value;
                case SYSTEM_PROMPT_INSTRUCTIONS -> instructions = value;
                default -> {
                }
            }
        }
        return role != null || instructions != null ? new SystemPromptData(role, instructions) : null;
    }

    private static boolean isWorkspaceClass(ClassSymbol classSymbol, Project project) {
        Optional<ModuleID> moduleId = classSymbol.getModule().map(ModuleSymbol::id);
        if (moduleId.isEmpty()) {
            return false;
        }
        String org = moduleId.get().orgName();
        String packageName = moduleId.get().packageName();
        return getProjectsForModule(org, packageName, project).stream()
                .anyMatch(p -> org.equals(p.currentPackage().packageOrg().value())
                        && packageName.equals(p.currentPackage().packageName().value()));
    }

    static Optional<Project> findWorkspacePackage(ModuleID module, Project project) {
        return getProjectsForModule(module.orgName(), module.packageName(), project).stream()
                .filter(p -> module.orgName().equals(p.currentPackage().packageOrg().value())
                        && module.packageName().equals(p.currentPackage().packageName().value()))
                .findFirst();
    }

    private static List<Project> getProjectsForModule(String org, String packageName, Project project) {
        List<Project> projects = new ArrayList<>();
        projects.add(project);
        if (org == null || packageName == null) {
            return projects;
        }
        try {
            BallerinaCompilerApi compilerApi = BallerinaCompilerApi.getInstance();
            Optional<Project> workspaceProject = compilerApi.getWorkspaceProject(project);
            if (workspaceProject.isPresent()) {
                for (Project child : compilerApi.getWorkspaceProjectsInOrder(workspaceProject.get())) {
                    if (org.equals(child.currentPackage().packageOrg().value())
                            && packageName.equals(child.currentPackage().packageName().value())) {
                        projects.add(child);
                    }
                }
            }
        } catch (RuntimeException e) {
            LOGGER.log(Level.FINE, "Failed to resolve workspace projects", e);
        }
        return projects;
    }

    private static Optional<WiredParam> initParamOfType(ClassSymbol classSymbol, String interfaceName) {
        return findInitParam(classSymbol, param -> isAiInterfaceType(param.typeDescriptor(), interfaceName));
    }

    private static List<AgentToolData> toolMethodsOf(ClassSymbol classSymbol, Project project) {
        List<AgentToolData> tools = new ArrayList<>();
        for (MethodSymbol method : classSymbol.methods().values()) {
            Optional<String> name = method.getName();
            if (name.isEmpty() || !hasAiAnnotation(method.annotAttachments(), AGENT_TOOL_ANNOT)) {
                continue;
            }
            tools.add(new AgentToolData(name.get(), readDisplayIcon(method), null, null,
                    readRequiresApproval(method, project)));
        }
        return tools;
    }

    public static boolean isAgentToolFunction(Symbol symbol) {
        return symbol instanceof FunctionSymbol functionSymbol
                && hasAiAnnotation(functionSymbol.annotAttachments(), AGENT_TOOL_ANNOT);
    }

    private static boolean hasAiAnnotation(List<AnnotationAttachmentSymbol> annotations, String annotName) {
        return annotations.stream().anyMatch(annot -> annot.typeDescriptor().nameEquals(annotName)
                && annot.typeDescriptor().getModule().map(ModuleSymbol::id)
                .filter(id -> CommonUtils.isAiModule(id.orgName(), id.packageName())).isPresent());
    }

    public static String getToolDisplayIcon(MethodSymbol method) {
        String icon = readDisplayIcon(method);
        return icon == null ? "" : icon;
    }

    private static String readDisplayIcon(MethodSymbol method) {
        return readDisplayField(method, DISPLAY_ICON_PATH);
    }

    /**
     * Reads a field of a symbol's {@code @display} annotation, such as {@code label} or {@code iconPath}.
     *
     * @return the field's value, or {@code null} when the symbol has no {@code @display} or it leaves the field
     * blank
     */
    public static String readDisplayField(Annotatable symbol, String field) {
        for (AnnotationAttachmentSymbol annot : symbol.annotAttachments()) {
            if (annot.typeDescriptor() != null && annot.typeDescriptor().nameEquals(DISPLAY_ANNOT)
                    && annot.attachmentValue().isPresent()
                    && unwrapConstant(annot.attachmentValue().get()) instanceof Map<?, ?> map) {
                return constantString(map.get(field));
            }
        }
        return null;
    }

    /**
     * The icon an MCP toolkit's class carries in {@code @display {iconPath}}, written from the icon its MCP server
     * advertises.
     */
    public static Optional<String> mcpToolKitIcon(TypeSymbol typeSymbol) {
        return asMcpToolKitClass(typeSymbol).map(classSymbol -> readDisplayField(classSymbol, DISPLAY_ICON_PATH));
    }

    /**
     * The name an MCP toolkit's class carries in {@code @display {label}}, written from the name its MCP server
     * gives itself.
     */
    public static Optional<String> mcpToolKitLabel(TypeSymbol typeSymbol) {
        return asMcpToolKitClass(typeSymbol).map(classSymbol -> readDisplayField(classSymbol, DISPLAY_LABEL));
    }

    /**
     * Reports whether a tool function is gated for human-in-the-loop approval, by reading its
     * {@code @ai:AgentTool} annotation from the syntax tree. The tool is gated when a
     * {@code requiresApproval} field is present with any value other than the literal {@code false}
     * (i.e. {@code true}, a predicate-function reference, or any other non-literal-{@code false}
     * expression such as a {@code boolean}-typed reference that itself evaluates to false). A bare
     * {@code @ai:AgentTool}, an explicit {@code requiresApproval: false}, or a missing field are all
     * not gated.
     * <p>
     * The annotation value is read syntactically rather than via
     * {@code AnnotationAttachmentSymbol.attachmentValue()} because the AgentTool config record has a
     * function-typed field ({@code RequiresApproval = boolean | isolated function}), which makes the
     * compiler's constant-value construction throw for every AgentTool annotation.
     */
    public static boolean readRequiresApproval(Symbol toolSymbol, Project project) {
        if (!(toolSymbol instanceof FunctionSymbol functionSymbol)
                || !hasAiAnnotation(functionSymbol.annotAttachments(), AGENT_TOOL_ANNOT)) {
            return false;
        }
        try {
            Optional<Location> location = functionSymbol.getLocation();
            if (location.isEmpty()) {
                return false;
            }
            Optional<ModuleID> module = functionSymbol.getModule().map(ModuleSymbol::id);
            String org = module.map(ModuleID::orgName).orElse(null);
            String packageName = module.map(ModuleID::packageName).orElse(null);
            for (Project owner : getProjectsForModule(org, packageName, project)) {
                Document document = CommonUtils.getDocument(owner, location.get());
                if (document == null) {
                    continue;
                }
                NonTerminalNode node = CommonUtil.findNode(functionSymbol, document.syntaxTree()).orElse(null);
                while (node != null && !(node instanceof FunctionDefinitionNode)) {
                    node = node.parent();
                }
                if (node == null) {
                    continue;
                }
                FunctionDefinitionNode functionDefinition = (FunctionDefinitionNode) node;
                boolean annotated = functionDefinition.metadata()
                        .map(metadata -> metadata.annotations().stream().anyMatch(annotation ->
                                annotation.annotReference() instanceof QualifiedNameReferenceNode reference
                                        && AGENT_TOOL_ANNOT.equals(reference.identifier().text())))
                        .orElse(false);
                if (annotated) {
                    // Gated unless the value is the literal `false`; absent field -> not gated.
                    return ApprovalFunctionSync.requiresApproval(functionDefinition.metadata());
                }
            }
            return false;
        } catch (RuntimeException e) {
            // Never let annotation reading break flow-model generation.
            LOGGER.log(Level.FINE, "Failed to read requiresApproval for tool "
                    + functionSymbol.getName().orElse(""), e);
            return false;
        }
    }

    public static boolean isMcpToolKitType(TypeSymbol typeSymbol) {
        if (typeSymbol.nameEquals("McpToolKit") && typeSymbol.getModule()
                .map(module -> CommonUtils.isAiModule(module.id().orgName(), module.id().packageName()))
                .orElse(false)) {
            return true;
        }
        return asMcpToolKitClass(typeSymbol).isPresent();
    }

    private static final Set<String> A2A_TASK_UPDATE_METHODS =
            Set.of("working", "addArtifact", "complete", "failed", "reject", "requireInput", "requireAuth");
    private static final Set<String> A2A_RUN_OPERATIONS = Set.of("handleSendMessage", "handleSendStreamingMessage");

    public static boolean isA2aTaskUpdate(ClassSymbol classSymbol, String methodName) {
        return isA2aClass(classSymbol, "TaskUpdater") && A2A_TASK_UPDATE_METHODS.contains(methodName);
    }

    public static boolean isA2aTaskStore(ClassSymbol classSymbol) {
        return isA2aClass(classSymbol, "InMemoryTaskStore");
    }

    public static boolean isA2aTaskStoreType(TypeSymbol typeSymbol) {
        return typeSymbol != null && CommonUtils.getRawType(typeSymbol) instanceof ClassSymbol classSymbol
                && isA2aTaskStore(classSymbol);
    }

    public static boolean isA2aDefaultHandler(ClassSymbol classSymbol) {
        return isA2aClass(classSymbol, "DefaultHandler");
    }

    public static boolean isA2aRunOperation(String methodName) {
        return A2A_RUN_OPERATIONS.contains(methodName);
    }

    private static boolean isA2aClass(ClassSymbol classSymbol, String name) {
        return classSymbol.nameEquals(name)
                && classSymbol.getModule().map(module -> "a2a".equals(module.id().moduleName())).orElse(false);
    }

    // Module-qualified so it matches the toolkit name the trace records at dev-time (ExecuteToolSpan.addToolKitName).
    public static Optional<String> mcpToolKitClassName(Symbol symbol) {
        TypeSymbol typeSymbol;
        if (symbol instanceof VariableSymbol variableSymbol) {
            typeSymbol = variableSymbol.typeDescriptor();
        } else if (symbol instanceof ClassFieldSymbol classFieldSymbol) {
            typeSymbol = classFieldSymbol.typeDescriptor();
        } else {
            return Optional.empty();
        }
        return mcpToolKitClassName(typeSymbol);
    }

    public static Optional<String> mcpToolKitClassName(TypeSymbol typeSymbol) {
        return asMcpToolKitClass(typeSymbol).map(classSymbol -> {
            String className = classSymbol.getName().orElse("");
            String moduleName = classSymbol.getModule().map(module -> module.id().moduleName()).orElse("");
            return moduleName.isEmpty() ? className : moduleName + ":" + className;
        });
    }

    // Resolves the raw type once so callers don't each recompute it to check and then extract the class.
    private static Optional<ClassSymbol> asMcpToolKitClass(TypeSymbol typeSymbol) {
        if (CommonUtils.getRawType(typeSymbol) instanceof ClassSymbol classSymbol
                && CommonUtils.isAiMcpBaseToolKit(classSymbol)) {
            return Optional.of(classSymbol);
        }
        return Optional.empty();
    }

    private static Optional<AgentInfo> readAgentMetadata(ClassSymbol classSymbol) {
        for (AnnotationAttachmentSymbol annot : classSymbol.annotAttachments()) {
            if (!annot.typeDescriptor().nameEquals(DISPLAY_ANNOT)
                    || annot.attachmentValue().isEmpty()
                    || !(unwrapConstant(annot.attachmentValue().get()) instanceof Map<?, ?> displayMap)) {
                continue;
            }
            if (unwrapConstant(displayMap.get("agentMetadata")) instanceof Map<?, ?> root) {
                return Optional.of(buildAgentInfo(classSymbol, root));
            }
        }
        return Optional.empty();
    }

    private static AgentInfo buildAgentInfo(ClassSymbol classSymbol, Map<?, ?> root) {
        List<AgentToolData> tools = new ArrayList<>();
        if (unwrapConstant(root.get(AGENT_TOOLS_KEY)) instanceof List<?> toolList) {
            for (Object elem : toolList) {
                if (unwrapConstant(elem) instanceof Map<?, ?> toolMap) {
                    AgentToolData tool = parseToolMetadata(toolMap);
                    if (tool != null) {
                        tools.add(tool);
                    }
                }
            }
        }
        WiredParam model = resolveInitParamByName(classSymbol,
                parseParameterName(root.get(MODEL_PROVIDER_METADATA_KEY))).orElse(null);
        WiredParam memory = resolveInitParamByName(classSymbol,
                parseParameterName(root.get(MEMORY_METADATA_KEY))).orElse(null);
        return new AgentInfo(parseSystemPrompt(root.get(AGENT_SYSTEM_PROMPT_KEY)), tools, model, memory,
                parseSkillsMetadata(root.get(AGENT_SKILLS_KEY)));
    }

    /**
     * Reads the {@code skills} of an agent's {@code @display{agentMetadata}}, which the ai compiler plugin writes as
     * {@code {kind: ai:PACKAGED_SKILL_SOURCE, path: "..."}} or {@code {kind: ai:INLINE_SKILL, name: "..."}}. An entry
     * whose kind is missing or unknown, as from a newer ai module, is kept as a read-only
     * {@link AgentSkills.Kind#EXPRESSION} entry named by its name, path or kind, so the canvas still shows it; an
     * entry with none of those, or that isn't a map, is skipped.
     *
     * @param value the {@code skills} value of the metadata
     * @return the entries, or {@code null} when the value isn't a list, as when the metadata says nothing of skills
     */
    static List<AgentSkills.SkillData> parseSkillsMetadata(Object value) {
        if (!(unwrapConstant(value) instanceof List<?> skillList)) {
            return null;
        }
        List<AgentSkills.SkillData> skills = new ArrayList<>();
        for (Object elem : skillList) {
            if (!(unwrapConstant(elem) instanceof Map<?, ?> skillMap)) {
                continue;
            }
            String kindName = constantString(skillMap.get("kind"));
            String path = constantString(skillMap.get("path"));
            String name = constantString(skillMap.get("name"));
            AgentSkills.Kind kind = Arrays.stream(AgentSkills.Kind.values())
                    .filter(candidate -> candidate != AgentSkills.Kind.EXPRESSION)
                    .filter(candidate -> candidate.name().equals(kindName))
                    .findFirst()
                    .orElse(null);
            if (kind != null) {
                skills.add(new AgentSkills.SkillData(kind, path, name, null));
                continue;
            }
            String shown = name != null ? name : path != null ? path : kindName;
            if (shown != null) {
                skills.add(new AgentSkills.SkillData(AgentSkills.Kind.EXPRESSION, null, shown, null, true));
            }
        }
        return skills;
    }

    private static SystemPromptData parseSystemPrompt(Object value) {
        if (unwrapConstant(value) instanceof Map<?, ?> map) {
            String role = constantString(map.get(SYSTEM_PROMPT_ROLE));
            String instructions = constantString(map.get(SYSTEM_PROMPT_INSTRUCTIONS));
            if (role != null || instructions != null) {
                return new SystemPromptData(role, instructions);
            }
        }
        return null;
    }

    private static String constantString(Object value) {
        Object unwrapped = unwrapConstant(value);
        return unwrapped != null && !unwrapped.toString().isBlank() ? unwrapped.toString() : null;
    }

    private static String parseParameterName(Object value) {
        String name = unwrapConstant(value) instanceof Map<?, ?> map
                ? constantString(map.get("parameterName")) : null;
        return name == null ? null : name.strip();
    }

    private static AgentToolData parseToolMetadata(Map<?, ?> toolMap) {
        String name = constantString(toolMap.get("name"));
        if (name == null) {
            return null;
        }
        boolean isMcp = "MCP_TOOLKIT".equals(constantString(toolMap.get("kind")));
        // Prebuilt/published agents carry tool metadata in the compiled @display{agentMetadata}. The
        // requiresApproval flag is read here defensively so it works once the generation side emits it;
        // absent → false. As of now the generation side does not emit this field, so this always
        // evaluates to false and prebuilt/published agents show no approval badge.
        boolean requiresApproval = "true".equals(constantString(toolMap.get(REQUIRES_APPROVAL)));
        return new AgentToolData(name, constantString(toolMap.get("icon")), null,
                isMcp ? "MCP Server" : null, requiresApproval);
    }

    private static Object unwrapConstant(Object value) {
        if (value instanceof ConstantValue constant) {
            return constant.value();
        }
        if (value instanceof BLangConstantValue bLangConstant) {
            return bLangConstant.value;
        }
        return value;
    }

    private static Optional<WiredParam> resolveInitParamByName(ClassSymbol classSymbol, String paramName) {
        return paramName == null ? Optional.empty()
                : findInitParam(classSymbol, param -> param.getName().filter(paramName::equals).isPresent());
    }

    private static Optional<WiredParam> findInitParam(ClassSymbol classSymbol, Predicate<ParameterSymbol> matcher) {
        List<ParameterSymbol> params = classSymbol.initMethod()
                .flatMap(method -> method.typeDescriptor().params()).orElse(List.of());
        for (int i = 0; i < params.size(); i++) {
            ParameterSymbol param = params.get(i);
            Optional<String> name = param.getName();
            if (name.isPresent() && matcher.test(param)) {
                return Optional.of(new WiredParam(name.get(), i));
            }
        }
        return Optional.empty();
    }

    private static void applyWiredParam(NodeBuilder nodeBuilder, SeparatedNodeList<FunctionArgumentNode> argumentNodes,
                                        WiredParam wired, Map<String, Object> agentInfo, String dependencyMetadataKey,
                                        Function<ExpressionNode, Object> valueResolver) {
        String paramKey = ParamUtils.removeLeadingSingleQuote(wired.name());
        Map<String, Object> dependency = new HashMap<>();
        dependency.put(PROPERTY_KEY, paramKey);

        ExpressionNode arg = getArgumentForParam(argumentNodes, wired);
        if (arg != null && valueResolver != null) {
            Object resolved = valueResolver.apply(arg);
            if (resolved != null) {
                dependency.put(PRESENTATION_KEY, resolved);
            }
        }
        agentInfo.put(dependencyMetadataKey, dependency);

        Property property = nodeBuilder.properties().build().get(paramKey);
        if (property != null) {
            nodeBuilder.properties().build().put(paramKey, Property.Builder.copyFrom(property).hidden(true).build());
        }
    }

    static void addPresentationMetadata(Map<String, Object> agentInfo, String dependencyMetadataKey,
                                        Object presentation) {
        if (presentation == null) {
            return;
        }
        agentInfo.put(dependencyMetadataKey, Map.of(PRESENTATION_KEY, presentation));
    }

    public static void markClientConnectionParams(NodeBuilder nodeBuilder, Codedata codedata, Project project) {
        markClassParams(nodeBuilder, codedata, project, AiUtils::markClientConnectionParams);
    }

    private static void markClientConnectionParams(NodeBuilder nodeBuilder, ClassSymbol classSymbol) {
        markInitParams(nodeBuilder, classSymbol,
                clientClass -> clientClass.qualifiers().contains(Qualifier.CLIENT),
                (clientClass, existing) -> buildParamCodedata(clientClass, existing, NodeKind.NEW_CONNECTION,
                        CONNECTION_DATA_KEY, false));
    }

    public static void markAgentParams(NodeBuilder nodeBuilder, Codedata codedata, Project project) {
        markClassParams(nodeBuilder, codedata, project, AiUtils::markAgentParams);
    }

    private static void markClassParams(NodeBuilder nodeBuilder, Codedata codedata, Project project,
                                        BiConsumer<NodeBuilder, ClassSymbol> paramMarker) {
        if (codedata == null || codedata.object() == null) {
            return;
        }
        resolveClass(codedata, project).ifPresent(classSymbol -> paramMarker.accept(nodeBuilder, classSymbol));
    }

    private static void markAgentParams(NodeBuilder nodeBuilder, ClassSymbol classSymbol) {
        markInitParams(nodeBuilder, classSymbol,
                agentClass -> CommonUtils.isAgentClass(agentClass)
                        || CommonUtils.isAiFixedTypedAgent(agentClass)
                        || CommonUtils.isAiDependentlyTypedAgent(agentClass),
                (agentClass, existing) -> buildParamCodedata(agentClass, existing,
                        CommonUtils.isAgentClass(agentClass) ? NodeKind.AGENT : NodeKind.TYPED_AGENT,
                        AGENT_PARAM_DATA_KEY, null));
    }

    private static void markInitParams(NodeBuilder nodeBuilder, ClassSymbol classSymbol,
                                       Predicate<ClassSymbol> paramClassMatcher,
                                       BiFunction<ClassSymbol, PropertyCodedata, PropertyCodedata> codedataBuilder) {
        Optional<MethodSymbol> initMethodOpt = classSymbol.initMethod();
        if (initMethodOpt.isEmpty()) {
            return;
        }
        Map<String, Property> properties = nodeBuilder.properties().build();
        for (ParameterSymbol param : initMethodOpt.get().typeDescriptor().params().orElse(List.of())) {
            Optional<String> paramName = param.getName();
            TypeSymbol rawType = CommonUtils.getRawType(param.typeDescriptor());
            if (paramName.isEmpty() || !(rawType instanceof ClassSymbol paramClass)
                    || !paramClassMatcher.test(paramClass)) {
                continue;
            }
            String propertyKey = ParamUtils.removeLeadingSingleQuote(paramName.get());
            Property property = properties.get(propertyKey);
            if (property == null) {
                continue;
            }
            PropertyCodedata codedata = codedataBuilder.apply(paramClass, property.codedata());
            if (codedata != null) {
                properties.put(propertyKey, copyPropertyWithCodedata(property, codedata));
            }
        }
    }

    private static PropertyCodedata buildParamCodedata(ClassSymbol parameterClass, PropertyCodedata existing,
                                                        NodeKind nodeKind, String dataKey, Boolean isGenerated) {
        Optional<ModuleSymbol> module = parameterClass.getModule();
        Optional<String> className = parameterClass.getName();
        if (module.isEmpty() || className.isEmpty()) {
            return null;
        }
        ModuleInfo moduleInfo = ModuleInfo.from(module.get().id());
        Codedata.Builder<Object> builder = new Codedata.Builder<>(null)
                .node(nodeKind)
                .org(moduleInfo.org())
                .module(moduleInfo.moduleName())
                .packageName(moduleInfo.packageName())
                .object(className.get())
                .symbol(Ai.AGENT_SYMBOL_NAME)
                .version(moduleInfo.version());
        if (isGenerated != null) {
            builder.isGenerated(isGenerated);
        }
        PropertyCodedata.Builder<Object> propertyCodedata = new PropertyCodedata.Builder<>(null);
        if (existing != null) {
            propertyCodedata.kind(existing.kind())
                    .originalName(existing.originalName())
                    .dependentProperty(existing.dependentProperty())
                    .lineRange(existing.lineRange());
            if (existing.data() != null) {
                existing.data().forEach(propertyCodedata::addData);
            }
        }
        return propertyCodedata.addData(dataKey, builder.build()).build();
    }

    private static Property copyPropertyWithCodedata(Property property, PropertyCodedata codedata) {
        return new Property(
                property.metadata(),
                property.types(),
                property.value(),
                property.oldValue(),
                property.placeholder(),
                property.optional(),
                property.editable(),
                property.advanced(),
                property.hidden(),
                property.modified(),
                property.diagnostics(),
                codedata,
                property.advancedValue(),
                property.imports(),
                property.defaultValue(),
                property.comment(),
                property.dynamicFormFields(),
                property.itemOptions()
        );
    }

    private static Optional<ClassSymbol> resolveClass(Codedata codedata, Project project) {
        String className = codedata.object();
        if (className == null) {
            return Optional.empty();
        }
        for (Project candidate : getProjectsForModule(codedata.org(), codedata.packageName(), project)) {
            try {
                Package pkg = candidate.currentPackage();
                for (io.ballerina.projects.Module module : pkg.modules()) {
                    if (codedata.module() != null && !codedata.module().equals(module.moduleName().toString())) {
                        continue;
                    }
                    SemanticModel semanticModel = PackageUtil.getCompilation(pkg).getSemanticModel(module.moduleId());
                    for (Symbol symbol : semanticModel.moduleSymbols()) {
                        if (symbol instanceof ClassSymbol classSymbol
                                && classSymbol.getName().filter(className::equals).isPresent()) {
                            return Optional.of(classSymbol);
                        }
                    }
                }
            } catch (RuntimeException e) {
                LOGGER.log(Level.FINE, "Failed to resolve workspace class", e);
            }
        }
        try {
            Optional<SemanticModel> centralModel =
                    PackageUtil.getSemanticModel(codedata.org(), codedata.packageName());
            if (centralModel.isPresent()) {
                for (Symbol symbol : centralModel.get().moduleSymbols()) {
                    if (symbol instanceof ClassSymbol classSymbol
                            && classSymbol.getName().filter(className::equals).isPresent()) {
                        return Optional.of(classSymbol);
                    }
                }
            }
        } catch (RuntimeException e) {
            LOGGER.log(Level.FINE, "Failed to resolve central class", e);
        }
        return Optional.empty();
    }

    private static Optional<String> getCustomAgentDescription(ClassSymbol classSymbol) {
        return classSymbol.documentation()
                .flatMap(Documentation::description)
                .map(String::strip)
                .filter(description -> !description.isEmpty());
    }

    private static boolean isAiInterfaceType(TypeSymbol typeSymbol, String interfaceName) {
        if (typeSymbol instanceof UnionTypeSymbol union) {
            return union.memberTypeDescriptors().stream()
                    .anyMatch(member -> isAiInterfaceType(member, interfaceName));
        }
        if (typeSymbol instanceof TypeReferenceTypeSymbol typeRef
                && typeRef.definition().nameEquals(interfaceName)) {
            return typeRef.getModule()
                    .map(ModuleSymbol::id)
                    .filter(id -> CommonUtils.isAiModule(id.orgName(), id.packageName()))
                    .isPresent();
        }
        return false;
    }

    public static boolean isTypedAgent(TypeSymbol typeSymbol) {
        return CommonUtils.isAiFixedTypedAgent(typeSymbol) || CommonUtils.isAiDependentlyTypedAgent(typeSymbol);
    }

    public static boolean isTypedAgent(Symbol symbol) {
        return CommonUtils.isAiFixedTypedAgent(symbol) || CommonUtils.isAiDependentlyTypedAgent(symbol);
    }

    private static ExpressionNode getArgumentForParam(SeparatedNodeList<FunctionArgumentNode> argumentNodes,
                                                      WiredParam param) {
        if (argumentNodes == null) {
            return null;
        }
        int positional = 0;
        for (FunctionArgumentNode arg : argumentNodes) {
            if (arg instanceof NamedArgumentNode named) {
                if (named.argumentName().name().text().equals(param.name())) {
                    return named.expression();
                }
            } else if (arg instanceof PositionalArgumentNode pos) {
                if (positional == param.index()) {
                    return pos.expression();
                }
                positional++;
            }
        }
        return null;
    }

    public static List<ClassSymbol> findAgentClasses(Package agentPackage) {
        PackageCompilation compilation = PackageUtil.getCompilation(agentPackage);
        List<ClassSymbol> agentClasses = new ArrayList<>();
        for (io.ballerina.projects.Module module : agentPackage.modules()) {
            SemanticModel semanticModel = compilation.getSemanticModel(module.moduleId());
            for (Symbol symbol : semanticModel.moduleSymbols()) {
                if (symbol.kind() == SymbolKind.CLASS && CommonUtils.isAiAgentType(symbol)) {
                    agentClasses.add((ClassSymbol) symbol);
                }
            }
        }
        return agentClasses;
    }

    public record ModelData(String name, String path, String type) {
    }

    public static ModelData getModelIconUrl(SemanticModel semanticModel, Project project, ExpressionNode expression) {
        if (expression.kind() == SyntaxKind.SIMPLE_NAME_REFERENCE) {
            return resolveComponent(semanticModel, project, expression, Ai.MODEL_PROVIDER_TYPE_NAME);
        }
        if (expression.kind() == SyntaxKind.FIELD_ACCESS) {
            return getModelIconUrl(semanticModel, project, ((FieldAccessExpressionNode) expression).fieldName());
        }
        return new ModelData(expression.toSourceCode().strip(), null, null);
    }

    public static ModelData getMemoryStoreData(SemanticModel semanticModel, Project project,
                                               SeparatedNodeList<FunctionArgumentNode> arguments) {
        for (FunctionArgumentNode argument : arguments) {
            ExpressionNode expression = switch (argument.kind()) {
                case POSITIONAL_ARG -> ((PositionalArgumentNode) argument).expression();
                case NAMED_ARG -> ((NamedArgumentNode) argument).expression();
                default -> null;
            };
            if (expression != null && semanticModel.symbol(expression)
                    .map(symbol -> getComponentType(semanticModel, project, symbol))
                    .map(CommonUtils::getRawType)
                    .filter(CommonUtils::isAiMemoryStore).isPresent()) {
                return resolveComponent(semanticModel, project, expression, null);
            }
        }
        return null;
    }

    private static ModelData resolveComponent(SemanticModel semanticModel, Project project, ExpressionNode expression,
                                              String genericTypeName) {
        Symbol symbol = semanticModel.symbol(expression).orElse(null);
        TypeSymbol typeDescriptor = getComponentType(semanticModel, project, symbol);
        if (typeDescriptor == null) {
            return null;
        }
        Optional<ModuleID> optId = typeDescriptor.getModule().map(ModuleSymbol::id);
        if (optId.isEmpty()) {
            return null;
        }
        ModuleID id = optId.get();
        String type = typeDescriptor.getName().orElse("");
        String iconType = genericTypeName == null || type.isEmpty() || type.equals(genericTypeName)
                ? id.packageName() : type;
        return new ModelData(symbol.getName().orElse(""),
                CommonUtils.generateIcon(id.orgName(), id.packageName(), id.version()), iconType);
    }

    static TypeSymbol getComponentType(SemanticModel semanticModel, Project project, Symbol symbol) {
        if (symbol instanceof VariableSymbol variable) {
            return CommonUtils.getConstructedType(semanticModel, getModulePart(project, variable), variable);
        }
        return symbol instanceof ClassFieldSymbol field ? field.typeDescriptor() : null;
    }

    private static ModulePartNode getModulePart(Project project, Symbol symbol) {
        Document document = project == null || symbol.getLocation().isEmpty() ? null
                : CommonUtils.getDocument(project, symbol.getLocation().get());
        return document == null ? null : document.syntaxTree().rootNode();
    }

}
