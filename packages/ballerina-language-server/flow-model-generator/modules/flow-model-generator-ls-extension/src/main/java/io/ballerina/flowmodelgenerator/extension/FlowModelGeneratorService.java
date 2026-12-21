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

package io.ballerina.flowmodelgenerator.extension;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.reflect.TypeToken;
import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.flowmodelgenerator.core.AgentsGenerator;
import io.ballerina.flowmodelgenerator.core.AvailableNodesGenerator;
import io.ballerina.flowmodelgenerator.core.ClassMemberManager;
import io.ballerina.flowmodelgenerator.core.ComponentUsageFinder;
import io.ballerina.flowmodelgenerator.core.ConnectionActionProvider;
import io.ballerina.flowmodelgenerator.core.Constants;
import io.ballerina.flowmodelgenerator.core.CopilotContextGenerator;
import io.ballerina.flowmodelgenerator.core.DeleteNodeHandler;
import io.ballerina.flowmodelgenerator.core.EnclosedNodeFinder;
import io.ballerina.flowmodelgenerator.core.ErrorHandlerGenerator;
import io.ballerina.flowmodelgenerator.core.ModelGenerator;
import io.ballerina.flowmodelgenerator.core.NodeTemplateGenerator;
import io.ballerina.flowmodelgenerator.core.SourceGenerator;
import io.ballerina.flowmodelgenerator.core.SuggestedComponentService;
import io.ballerina.flowmodelgenerator.core.SuggestedModelGenerator;
import io.ballerina.flowmodelgenerator.core.UserFacingException;
import io.ballerina.flowmodelgenerator.core.analyzers.function.ModuleNodeAnalyzer;
import io.ballerina.flowmodelgenerator.core.diagnostics.DiagnosticRequest;
import io.ballerina.flowmodelgenerator.core.expressioneditor.Debouncer;
import io.ballerina.flowmodelgenerator.core.expressioneditor.KeptImports;
import io.ballerina.flowmodelgenerator.core.model.Codedata;
import io.ballerina.flowmodelgenerator.core.model.FlowNode;
import io.ballerina.flowmodelgenerator.core.model.Item;
import io.ballerina.flowmodelgenerator.core.search.SearchCommand;
import io.ballerina.flowmodelgenerator.core.utils.AgentListEditor;
import io.ballerina.flowmodelgenerator.core.utils.ConfigTomlKeys;
import io.ballerina.flowmodelgenerator.core.utils.ConnectionConfigurables;
import io.ballerina.flowmodelgenerator.core.utils.WorkspaceProbes;
import io.ballerina.flowmodelgenerator.extension.request.ClassMemberRequest;
import io.ballerina.flowmodelgenerator.extension.request.ComponentDeleteRequest;
import io.ballerina.flowmodelgenerator.extension.request.ConfigurableRenameRequest;
import io.ballerina.flowmodelgenerator.extension.request.CopilotContextRequest;
import io.ballerina.flowmodelgenerator.extension.request.DeleteClassMemberRequest;
import io.ballerina.flowmodelgenerator.extension.request.EditAgentListRequest;
import io.ballerina.flowmodelgenerator.extension.request.EnclosedFuncDefRequest;
import io.ballerina.flowmodelgenerator.extension.request.FilePathRequest;
import io.ballerina.flowmodelgenerator.extension.request.FlowModelAvailableNodesRequest;
import io.ballerina.flowmodelgenerator.extension.request.FlowModelGeneratorRequest;
import io.ballerina.flowmodelgenerator.extension.request.FlowModelNodeTemplateRequest;
import io.ballerina.flowmodelgenerator.extension.request.FlowModelSourceGeneratorRequest;
import io.ballerina.flowmodelgenerator.extension.request.FlowModelSuggestedGenerationRequest;
import io.ballerina.flowmodelgenerator.extension.request.FlowNodeDeleteRequest;
import io.ballerina.flowmodelgenerator.extension.request.FunctionDefinitionRequest;
import io.ballerina.flowmodelgenerator.extension.request.GetLibraryActionsRequest;
import io.ballerina.flowmodelgenerator.extension.request.SaveClassMemberRequest;
import io.ballerina.flowmodelgenerator.extension.request.SearchNodesRequest;
import io.ballerina.flowmodelgenerator.extension.request.SearchRequest;
import io.ballerina.flowmodelgenerator.extension.request.ServiceFieldNodesRequest;
import io.ballerina.flowmodelgenerator.extension.request.SuggestedComponentRequest;
import io.ballerina.flowmodelgenerator.extension.response.ComponentDeleteResponse;
import io.ballerina.flowmodelgenerator.extension.response.ConnectionConfigurablesResponse;
import io.ballerina.flowmodelgenerator.extension.response.CopilotContextResponse;
import io.ballerina.flowmodelgenerator.extension.response.EnclosedFuncDefResponse;
import io.ballerina.flowmodelgenerator.extension.response.FlowModelAvailableNodesResponse;
import io.ballerina.flowmodelgenerator.extension.response.FlowModelGeneratorResponse;
import io.ballerina.flowmodelgenerator.extension.response.FlowModelNodeTemplateResponse;
import io.ballerina.flowmodelgenerator.extension.response.FlowModelSourceGeneratorResponse;
import io.ballerina.flowmodelgenerator.extension.response.FlowNodeDeleteResponse;
import io.ballerina.flowmodelgenerator.extension.response.FunctionDefinitionResponse;
import io.ballerina.flowmodelgenerator.extension.response.GetLibraryActionsResponse;
import io.ballerina.flowmodelgenerator.extension.response.SearchNodesResponse;
import io.ballerina.flowmodelgenerator.extension.response.VerifyComponentDeleteResponse;
import io.ballerina.modelgenerator.commons.CommonUtils;
import io.ballerina.modelgenerator.commons.FileSystemUtils;
import io.ballerina.modelgenerator.commons.FormattedEdits;
import io.ballerina.modelgenerator.commons.ModuleInfo;
import io.ballerina.modelgenerator.commons.PackageUtil;
import io.ballerina.projects.Document;
import io.ballerina.projects.DocumentId;
import io.ballerina.projects.Module;
import io.ballerina.projects.Project;
import io.ballerina.projects.ProjectKind;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.LineRange;
import io.ballerina.tools.text.TextDocument;
import io.ballerina.tools.text.TextDocumentChange;
import io.ballerina.tools.text.TextEdit;
import io.ballerina.tools.text.TextRange;
import org.ballerinalang.annotation.JavaSPIService;
import org.ballerinalang.langserver.LSClientLogger;
import org.ballerinalang.langserver.common.utils.PathUtil;
import org.ballerinalang.langserver.commons.LanguageServerContext;
import org.ballerinalang.langserver.commons.service.spi.ExtendedLanguageServerService;
import org.ballerinalang.langserver.commons.workspace.WorkspaceManager;
import org.ballerinalang.langserver.commons.workspace.WorkspaceManagerProxy;
import org.eclipse.lsp4j.Position;
import org.eclipse.lsp4j.Range;
import org.eclipse.lsp4j.jsonrpc.services.JsonRequest;
import org.eclipse.lsp4j.jsonrpc.services.JsonSegment;
import org.eclipse.lsp4j.services.LanguageServer;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.locks.Lock;
import java.util.function.Function;

import static io.ballerina.modelgenerator.commons.CommonUtils.BALLERINAX_ORG_NAME;

/**
 * Represents the extended language server service for the flow model generator service.
 *
 * @since 1.0.0
 */
@JavaSPIService("org.ballerinalang.langserver.commons.service.spi.ExtendedLanguageServerService")
@JsonSegment("flowDesignService")
public class FlowModelGeneratorService implements ExtendedLanguageServerService {

    private WorkspaceManagerProxy workspaceManagerProxy;
    private LSClientLogger lsClientLogger;
    private static final Set<String> AGENT_LIST_FIELDS = Set.of("tools", "skills");

    @Override
    public void init(LanguageServer langServer, WorkspaceManagerProxy workspaceManagerProxy,
                     LanguageServerContext serverContext) {
        this.workspaceManagerProxy = workspaceManagerProxy;
        this.lsClientLogger = LSClientLogger.getInstance(serverContext);
    }

    @Override
    public Class<?> getRemoteInterface() {
        return null;
    }

    @JsonRequest
    public CompletableFuture<FlowModelGeneratorResponse> getFlowModel(FlowModelGeneratorRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            FlowModelGeneratorResponse response = new FlowModelGeneratorResponse();
            try {
                Path filePath = PathUtil.convertUriStringToPath(request.filePath());
                // Obtain the semantic model and the document
                WorkspaceManager workspaceManager = workspaceManagerProxy.get(request.filePath());
                Project project = workspaceManager.loadProject(filePath);
                Optional<SemanticModel> semanticModel = workspaceManager.semanticModel(filePath);
                Optional<Document> document = workspaceManager.document(filePath);
                if (semanticModel.isEmpty() || document.isEmpty()) {
                    return response;
                }
                // TODO: Check how we can delegate this to the model generator
                Path projectPath = workspaceManager.projectRoot(filePath);
                Optional<Document> functionsDoc = getDocumentFromFile(projectPath, "functions.bal");

                // Generate the flow design model
                ModelGenerator modelGenerator =
                        new ModelGenerator(project, semanticModel.get(), filePath, workspaceManager);
                response.setFlowDesignModel(
                        modelGenerator.getFlowModel(document.get(), request.lineRange(),
                                functionsDoc.orElse(null)));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelGeneratorResponse> getSuggestedFlowModel(
            FlowModelSuggestedGenerationRequest request) {

        return CompletableFuture.supplyAsync(() -> {
            FlowModelGeneratorResponse response = new FlowModelGeneratorResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();

                // Obtain the semantic model and the document
                Project project = workspaceManager.loadProject(filePath);
                Optional<SemanticModel> semanticModel = workspaceManager.semanticModel(filePath);
                Optional<Document> document = workspaceManager.document(filePath);
                if (semanticModel.isEmpty() || document.isEmpty()) {
                    return response;
                }
                // TODO: Check how we can delegate this to the model generator
                Path projectPath = workspaceManager.projectRoot(filePath);
                Optional<Document> functionsDoc = getDocumentFromFile(projectPath, "functions.bal");

                // Generate the flow design model
                ModelGenerator modelGenerator =
                        new ModelGenerator(project, semanticModel.get(), filePath, workspaceManager);
                JsonElement oldFlowModel =
                        modelGenerator.getFlowModel(document.get(), request.lineRange(),
                                functionsDoc.orElse(null));

                // Create a temporary directory for the in-memory cache
                Project newProject = project.duplicate();
                DocumentId documentId = newProject.documentId(filePath);
                Module newModule = newProject.currentPackage().module(documentId.moduleId());
                SemanticModel newSemanticModel =
                        PackageUtil.getCompilation(newProject).getSemanticModel(newModule.moduleId());
                Document newDocument = newModule.document(documentId);
                if (newSemanticModel == null || newDocument == null) {
                    return response;
                }
                Optional<Document> newFunctionsDoc;
                try {
                    DocumentId functionsDocId = newProject.documentId(projectPath.resolve("functions.bal"));
                    Module functionsModule = newProject.currentPackage().module(functionsDocId.moduleId());
                    newFunctionsDoc = Optional.of(functionsModule.document(functionsDocId));
                } catch (Throwable e) {
                    newFunctionsDoc = Optional.empty();
                }

                TextDocument textDocument = newDocument.textDocument();
                int textPosition = textDocument.textPositionFrom(request.position());

                TextEdit textEdit = TextEdit.from(TextRange.from(textPosition, 0), request.text());
                TextDocument newTextDocument =
                        textDocument.apply(TextDocumentChange.from(List.of(textEdit).toArray(new TextEdit[0])));
                Document newDoc = newDocument.modify()
                        .withContent(String.join(System.lineSeparator(), newTextDocument.textLines()))
                        .apply();

                int end = textDocument.textPositionFrom(request.endLine());
                LineRange endLineRange = LineRange.from(request.lineRange().fileName(), request.lineRange().startLine(),
                        newTextDocument.linePositionFrom(end + request.text().length()));

                ModelGenerator suggestedModelGenerator =
                        new ModelGenerator(newProject, PackageUtil.getCompilation(newProject)
                                .getSemanticModel(newDoc.module().moduleId()), filePath, workspaceManager);
                JsonElement newFlowModel = suggestedModelGenerator.getFlowModel(newDoc,
                        endLineRange, newFunctionsDoc.orElse(null));

                LinePosition endPosition = newTextDocument.linePositionFrom(textPosition + request.text().length());
                LineRange newLineRange =
                        LineRange.from(getRelativePath(projectPath, filePath), request.position(), endPosition);

                JsonArray newNodes = newFlowModel.getAsJsonObject().getAsJsonArray("nodes");
                SuggestedModelGenerator suggestedNodesGenerator =
                        new SuggestedModelGenerator(newDoc, newLineRange, newSemanticModel);
                suggestedNodesGenerator.markSuggestedNodes(newNodes, 1);
                if (!suggestedNodesGenerator.hasSuggestedNodes()) {
                    newFlowModel.getAsJsonObject().add("nodes", new JsonArray());
                }
                response.setFlowDesignModel(newFlowModel);
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<JsonObject> getSuggestedComponents(SuggestedComponentRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            JsonObject response = new JsonObject();
            try {
                String fileContent = request.content();
                Path tempDir = Files.createTempDirectory("single-file-project");
                Path tempFilePath = tempDir.resolve("file.bal");
                Files.writeString(tempFilePath, fileContent);

                SuggestedComponentService suggestedComponentService = new SuggestedComponentService();
                Project project = this.workspaceManagerProxy.get().loadProject(tempFilePath);
                return suggestedComponentService.getPackageComponent(project);
            } catch (Throwable e) {
                return response;
            }
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelSourceGeneratorResponse> getSourceCode(FlowModelSourceGeneratorRequest request) {

        return CompletableFuture.supplyAsync(() -> {
            FlowModelSourceGeneratorResponse response = new FlowModelSourceGeneratorResponse();
            try {
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                SourceGenerator sourceGenerator = new SourceGenerator(workspaceManager, Path.of(request.filePath()));
                boolean multiNode = request.nodes() != null && !request.nodes().isEmpty();
                rejectSummary(request.flowNode());
                if (multiNode) {
                    request.nodes().forEach(node -> rejectSummary(node.flowNode()));
                }
                if (request.formatted() || multiNode) {
                    SourceGenerator.FormattedSource source = multiNode
                            ? SourceGenerator.toFormattedSourceCode(workspaceManager, request.nodes().stream()
                                    .map(node -> Map.entry(Path.of(node.filePath()), node.flowNode())).toList(),
                                    lsClientLogger)
                            : sourceGenerator.toFormattedSourceCode(request.flowNode(), lsClientLogger);
                    response.setFormatted(source.textEdits() != null);
                    response.setTextEdits(source.textEdits() != null ? source.textEdits() : source.sourceEdits());
                    response.setSourceEdits(source.sourceEdits());
                } else {
                    response.setTextEdits(sourceGenerator.toSourceCode(request.flowNode(), lsClientLogger));
                }
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    /**
     * Adds entries to and removes entries from the list an agent is declared with. Only the entries change in the
     * agent's file. Nodes given with the request, such as a new toolkit, are written in the same response.
     */
    @JsonRequest
    public CompletableFuture<FlowModelSourceGeneratorResponse> editAgentList(EditAgentListRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            FlowModelSourceGeneratorResponse response = new FlowModelSourceGeneratorResponse();
            try {
                if (!AGENT_LIST_FIELDS.contains(request.field())) {
                    throw new IllegalArgumentException("Not a list of an agent: " + request.field());
                }
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                Path filePath = Path.of(request.filePath());
                Document document = FileSystemUtils.getDocument(workspaceManager, filePath);
                List<org.eclipse.lsp4j.TextEdit> agentEdits = agentListEdits(document, request);
                List<Map.Entry<Path, JsonElement>> nodes = request.nodes() == null ? List.of()
                        : request.nodes().stream()
                                .map(node -> Map.entry(Path.of(node.filePath()), node.flowNode())).toList();
                SourceGenerator.FormattedSource source = SourceGenerator.toAgentListSource(workspaceManager,
                        filePath, agentEdits, nodes, lsClientLogger);
                response.setFormatted(source.textEdits() != null);
                response.setTextEdits(source.textEdits() != null ? source.textEdits() : source.sourceEdits());
                response.setSourceEdits(source.sourceEdits());
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    private static List<org.eclipse.lsp4j.TextEdit> agentListEdits(Document document, EditAgentListRequest request) {
        SyntaxTree syntaxTree = document.syntaxTree();
        TextDocument textDocument = syntaxTree.textDocument();
        List<String> add = request.add() == null ? List.of() : request.add();
        List<String> remove = request.remove() == null ? List.of() : request.remove();
        Optional<AgentListEditor.Splice> splice = AgentListEditor.edit(syntaxTree.toSourceCode(),
                textDocument.textPositionFrom(request.startLine()), textDocument.textPositionFrom(request.endLine()),
                request.field(), add, remove);

        List<org.eclipse.lsp4j.TextEdit> edits = new ArrayList<>();
        ModulePartNode root = syntaxTree.rootNode();
        if (request.imports() != null && !add.isEmpty()) {
            request.imports().values().forEach(moduleId -> {
                String[] parts = moduleId.split(":")[0].split("/", 2);
                if (parts.length == 2 && !CommonUtils.importExists(root, parts[0], parts[1])) {
                    Position start = new Position(0, 0);
                    edits.add(new org.eclipse.lsp4j.TextEdit(new Range(start, start), "import " + parts[0] + "/" + parts[1] + ";\n"));
                }
            });
        }
        splice.ifPresent(change -> {
            LinePosition start = textDocument.linePositionFrom(change.start());
            LinePosition end = textDocument.linePositionFrom(change.end());
            edits.add(new org.eclipse.lsp4j.TextEdit(new Range(new Position(start.line(), start.offset()),
                    new Position(end.line(), end.offset())), change.text()));
        });
        return edits;
    }

    // Saving a summary would regenerate the constructor without the user's arguments.
    private static void rejectSummary(JsonElement node) {
        JsonElement data = Optional.ofNullable(node).filter(JsonElement::isJsonObject)
                .map(n -> n.getAsJsonObject().get("codedata")).filter(JsonElement::isJsonObject)
                .map(codedata -> codedata.getAsJsonObject().get("data")).orElse(null);
        if (data != null && data.isJsonObject() && data.getAsJsonObject().has(Constants.CONNECTION_SUMMARY_KEY)) {
            throw new UserFacingException("This connection was loaded for display only. Reopen it to edit it.");
        }
    }

    /**
     * The configurable each literal of a connection, new or edited, gets when it is saved, or why it can't get one,
     * without changing anything. The connection form shows these beside the fields, and sends back what the user
     * chose in each argument property's codedata.
     */
    @JsonRequest
    public CompletableFuture<ConnectionConfigurablesResponse> getConnectionConfigurables(
            FlowModelSourceGeneratorRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            ConnectionConfigurablesResponse response = new ConnectionConfigurablesResponse();
            try {
                SourceGenerator sourceGenerator =
                        new SourceGenerator(this.workspaceManagerProxy.get(), Path.of(request.filePath()));
                ConnectionConfigurables.PreviewResult preview =
                        sourceGenerator.previewConnectionConfigurables(request.flowNode(), lsClientLogger);
                response.setConfigurables(preview.configurables());
                response.setArguments(preview.arguments());
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    /**
     * The Config.toml edits that rename a root-module configurable's value along with the configurable: its key in the
     * project's Config.toml, and in tests/Config.toml if there is one, read from disk. The rename of its declaration
     * and references is the editor's own; this keeps its value with it. Refuses, changing nothing, if the module
     * already has a symbol of the new name (the editor's rename would declare it twice), or a Config.toml already has
     * a value for it.
     */
    @JsonRequest
    public CompletableFuture<FlowModelSourceGeneratorResponse> getConfigurableRenameEdits(
            ConfigurableRenameRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            FlowModelSourceGeneratorResponse response = new FlowModelSourceGeneratorResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                Project project = workspaceManager.loadProject(filePath);
                SemanticModel semanticModel = FileSystemUtils.getSemanticModel(workspaceManager, filePath);
                boolean taken = semanticModel.moduleSymbols().stream()
                        .map(symbol -> symbol.getName().map(CommonUtils::removeLeadingSingleQuote).orElse(""))
                        .anyMatch(request.newName()::equals);
                if (taken) {
                    throw new UserFacingException("'%s' is already used in this module. Choose another name."
                            .formatted(request.newName()));
                }
                Map<Path, List<org.eclipse.lsp4j.TextEdit>> edits = ConfigTomlKeys.renameEdits(project,
                        workspaceManager.projectRoot(filePath), request.name(), request.newName());
                response.setTextEdits(new Gson().toJsonTree(edits));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelGeneratorResponse> listClassMembers(ClassMemberRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            FlowModelGeneratorResponse response = new FlowModelGeneratorResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                Project project = workspaceManager.loadProject(filePath);
                SemanticModel semanticModel = FileSystemUtils.getSemanticModel(workspaceManager, filePath);
                ModelGenerator modelGenerator = new ModelGenerator(project, semanticModel, filePath, workspaceManager);
                response.setFlowDesignModel(modelGenerator.getClassMembers(request.classLineRange()));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelSourceGeneratorResponse> saveClassMember(SaveClassMemberRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            FlowModelSourceGeneratorResponse response = new FlowModelSourceGeneratorResponse();
            try {
                FlowNode flowNode = new Gson().fromJson(request.flowNode(), FlowNode.class);
                Map<Path, List<org.eclipse.lsp4j.TextEdit>> edits = ClassMemberManager.save(
                        this.workspaceManagerProxy.get(), Path.of(request.filePath()), flowNode,
                        request.classLineRange(), lsClientLogger);
                response.setTextEdits(new Gson().toJsonTree(edits));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelSourceGeneratorResponse> deleteClassMember(DeleteClassMemberRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            FlowModelSourceGeneratorResponse response = new FlowModelSourceGeneratorResponse();
            try {
                Map<Path, List<org.eclipse.lsp4j.TextEdit>> edits = ClassMemberManager.delete(
                        this.workspaceManagerProxy.get(), Path.of(request.filePath()), request.fieldName(),
                        request.classLineRange());
                response.setTextEdits(new Gson().toJsonTree(edits));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelAvailableNodesResponse> getAvailableNodes(
            FlowModelAvailableNodesRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            FlowModelAvailableNodesResponse response = new FlowModelAvailableNodesResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                Project project = workspaceManager.loadProject(filePath);
                Optional<SemanticModel> semanticModel = workspaceManager.semanticModel(filePath);
                Optional<Document> document = workspaceManager.document(filePath);
                if (semanticModel.isEmpty() || document.isEmpty()) {
                    return response;
                }

                AvailableNodesGenerator generator = new AvailableNodesGenerator(semanticModel.get(),
                        document.get(), project.currentPackage(), filePath);
                boolean disableBallerinaAiNodes = AgentsGenerator.getAiModuleOrgName(request.filePath(),
                        workspaceManager).equals(BALLERINAX_ORG_NAME);
                response.setCategories(generator.getAvailableNodes(disableBallerinaAiNodes, request.position(),
                        request.queryMap()));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelAvailableNodesResponse> getAvailableVectorStores(
            FlowModelAvailableNodesRequest request) {
        return handleAvailableNodesRequest(request,
                generator -> generator.getAvailableVectorStores(request.position()));
    }

    @JsonRequest
    public CompletableFuture<FlowModelAvailableNodesResponse> getAvailableEmbeddingProviders(
            FlowModelAvailableNodesRequest request) {
        return handleAvailableNodesRequest(request,
                generator -> generator.getAvailableEmbeddingProviders(request.position()));
    }

    @JsonRequest
    public CompletableFuture<FlowModelAvailableNodesResponse> getAvailableDataLoaders(
            FlowModelAvailableNodesRequest request) {
        return handleAvailableNodesRequest(request,
                generator -> generator.getAvailableDataLoaders(request.position()));
    }

    @JsonRequest
    public CompletableFuture<FlowModelAvailableNodesResponse> getAvailableChunkers(
            FlowModelAvailableNodesRequest request) {
        return handleAvailableNodesRequest(request,
                generator -> generator.getAvailableChunkers(request.position()));
    }

    @JsonRequest
    public CompletableFuture<FlowModelAvailableNodesResponse> getAvailableVectorKnowledgeBases(
            FlowModelAvailableNodesRequest request) {
        return handleAvailableNodesRequest(request,
                generator -> generator.getAvailableVectorKnowledgeBases(request.position()));
    }

    @JsonRequest
    public CompletableFuture<FlowModelAvailableNodesResponse> getAvailableAgents(
            FlowModelAvailableNodesRequest request) {
        return handleAvailableNodesRequest(request,
                generator -> generator.getAvailableAgents(request.position()));
    }

    @JsonRequest
    public CompletableFuture<FlowModelAvailableNodesResponse> getAvailableModelProviders(
            FlowModelAvailableNodesRequest request) {
        return handleAvailableNodesRequest(request,
                generator -> generator.getAvailableModelProviders(request.position()));
    }

    // Lists a class's actions (e.g. a knowledge base's retrieve/ingest) by library coordinates,
    // before any instance of it is declared in source.
    @JsonRequest
    public CompletableFuture<GetLibraryActionsResponse> getLibraryActions(GetLibraryActionsRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            GetLibraryActionsResponse response = new GetLibraryActionsResponse();
            try {
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                Path filePath = Path.of(request.filePath());
                Codedata codedata = request.codedata();
                // A generated connector is project source, so it is never in a package repository.
                if (request.offline() && !Boolean.TRUE.equals(codedata.isGenerated())
                        && !PackageUtil.isAvailableOffline(codedata.org(), codedata.resolvePackageName(),
                        codedata.version())) {
                    response.setActions(new JsonArray());
                    return response;
                }
                List<Item> actions = ConnectionActionProvider.getInstance()
                        .getActions(codedata, workspaceManager, filePath);
                response.setActions(new Gson().toJsonTree(actions).getAsJsonArray());
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    private CompletableFuture<FlowModelAvailableNodesResponse> handleAvailableNodesRequest(
            FlowModelAvailableNodesRequest request,
            Function<AvailableNodesGenerator, JsonArray> categoryProvider) {

        return CompletableFuture.supplyAsync(() -> {
            FlowModelAvailableNodesResponse response = new FlowModelAvailableNodesResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                Project project = workspaceManager.loadProject(filePath);
                Optional<SemanticModel> semanticModel = workspaceManager.semanticModel(filePath);
                Optional<Document> document = workspaceManager.document(filePath);
                if (semanticModel.isEmpty() || document.isEmpty()) {
                    return response;
                }

                AvailableNodesGenerator generator = new AvailableNodesGenerator(semanticModel.get(),
                        document.get(), project.currentPackage(), filePath);
                response.setCategories(categoryProvider.apply(generator));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelNodeTemplateResponse> getNodeTemplate(FlowModelNodeTemplateRequest request) {

        return CompletableFuture.supplyAsync(() -> {
            FlowModelNodeTemplateResponse response = new FlowModelNodeTemplateResponse();
            try {
                Path filePath = Path.of(request.filePath());
                workspaceManagerProxy.get().loadProject(filePath);
                NodeTemplateGenerator generator = new NodeTemplateGenerator(lsClientLogger);
                JsonElement nodeTemplate = generator.getNodeTemplate(this.workspaceManagerProxy.get(),
                        filePath, request.position(), request.id());
                propagateCodedataDataToTemplate(request.id(), nodeTemplate);
                response.setFlowNode(nodeTemplate);
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelGeneratorResponse> getModuleNodes(FilePathRequest request) {

        return CompletableFuture.supplyAsync(() -> {
            FlowModelGeneratorResponse response = new FlowModelGeneratorResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();

                // Obtain the semantic model and the document
                Project project = workspaceManager.loadProject(filePath);
                SemanticModel semanticModel = FileSystemUtils.getSemanticModel(workspaceManager, filePath);

                // Generate the flow design model
                ModelGenerator modelGenerator = new ModelGenerator(project, semanticModel, filePath, workspaceManager);
                response.setFlowDesignModel(modelGenerator.getModuleNodes());
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelGeneratorResponse> getServiceNodes(ServiceFieldNodesRequest request) {

        return CompletableFuture.supplyAsync(() -> {
            FlowModelGeneratorResponse response = new FlowModelGeneratorResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();

                // Obtain the semantic model and the document
                Project project = workspaceManager.loadProject(filePath);
                SemanticModel semanticModel = FileSystemUtils.getSemanticModel(workspaceManager, filePath);

                // Generate the flow design model
                ModelGenerator modelGenerator = new ModelGenerator(project, semanticModel, filePath, workspaceManager);
                response.setFlowDesignModel(modelGenerator.getServiceFieldNodes(request.linePosition()));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<CopilotContextResponse> getCopilotContext(CopilotContextRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            CopilotContextResponse response = new CopilotContextResponse();
            try {
                Path filePath = Path.of(request.filePath());
                CopilotContextGenerator connectorGenerator =
                        new CopilotContextGenerator(workspaceManagerProxy.get(), filePath, request.position());
                connectorGenerator.generate();
                response.setPrefix(connectorGenerator.prefix());
                response.setSuffix(connectorGenerator.suffix());
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    @Deprecated
    // TODO: Need to remove this API and usages must be migrated to `deleteComponent(ComponentDeleteRequest request)`
    public CompletableFuture<FlowNodeDeleteResponse> deleteFlowNode(FlowNodeDeleteRequest request) {

        return CompletableFuture.supplyAsync(() -> {
            FlowNodeDeleteResponse response = new FlowNodeDeleteResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                DeleteNodeHandler deleteNodeHandler = new DeleteNodeHandler(request.flowNode(), filePath);
                Project project = workspaceManager.loadProject(filePath);
                Optional<SemanticModel> semanticModel = workspaceManager.semanticModel(filePath);
                Optional<Document> document = workspaceManager.document(filePath);
                if (semanticModel.isEmpty() || document.isEmpty()) {
                    return response;
                }
                JsonElement textEdits = deleteNodeHandler.getTextEditsToDeletedNode(document.get(), project);
                Optional<JsonElement> formattedEdits = request.formatted()
                        ? formatEdits(workspaceManager, textEdits)
                        : Optional.empty();
                response.setFormatted(formattedEdits.isPresent());
                response.setTextEdits(formattedEdits.orElse(textEdits));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    private static Optional<JsonElement> formatEdits(WorkspaceManager workspaceManager, JsonElement textEdits) {
        Gson gson = new Gson();
        Map<String, List<org.eclipse.lsp4j.TextEdit>> editsByFile = gson.fromJson(textEdits,
                new TypeToken<Map<String, List<org.eclipse.lsp4j.TextEdit>>>() { }.getType());
        return FormattedEdits.foldByPathString(workspaceManager, editsByFile).map(gson::toJsonTree);
    }

    @JsonRequest
    public CompletableFuture<ComponentDeleteResponse> deleteComponent(ComponentDeleteRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            ComponentDeleteResponse response = new ComponentDeleteResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                Project project = workspaceManager.loadProject(filePath);
                Optional<SemanticModel> semanticModel = workspaceManager.semanticModel(filePath);
                Optional<Document> document = workspaceManager.document(filePath);
                if (semanticModel.isEmpty() || document.isEmpty()) {
                    return response;
                }
                JsonElement textEdits = request.components() != null && !request.components().isEmpty()
                        ? DeleteNodeHandler.getTextEditsToDeletedNodes(request.components(), filePath, document.get())
                        : DeleteNodeHandler.getTextEditsToDeletedNode(request.component(), filePath, document.get(),
                                project);
                Optional<JsonElement> formattedEdits = request.formatted()
                        ? formatEdits(workspaceManager, textEdits)
                        : Optional.empty();
                response.setFormatted(formattedEdits.isPresent());
                response.setTextEdits(formattedEdits.orElse(textEdits));
            } catch (Throwable e) {
                response.setError(e);
            }

            return response;
        });
    }

    /**
     * Lists where a module-level component (a connection, listener, function and the like) is still referenced, so
     * that the architecture diagram can warn before deleting it leaves those references undefined.
     *
     * @param request the component, by the same file and range that {@code deleteComponent} takes
     * @return the references outside the component itself; {@code canDelete} is true when there are none
     */
    @JsonRequest
    public CompletableFuture<VerifyComponentDeleteResponse> verifyComponentDelete(ComponentDeleteRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            VerifyComponentDeleteResponse response = new VerifyComponentDeleteResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                workspaceManager.loadProject(filePath);
                Optional<SemanticModel> semanticModel = workspaceManager.semanticModel(filePath);
                Optional<Document> document = workspaceManager.document(filePath);
                if (semanticModel.isEmpty() || document.isEmpty()) {
                    response.setError(new IllegalArgumentException("Semantic model or document not found"));
                    return response;
                }
                response.setUsages(
                        ComponentUsageFinder.findUsages(semanticModel.get(), document.get(), request.component()));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelSourceGeneratorResponse> addErrorHandler(FilePathRequest request) {

        return CompletableFuture.supplyAsync(() -> {
            FlowModelSourceGeneratorResponse response = new FlowModelSourceGeneratorResponse();
            try {
                ErrorHandlerGenerator errorHandlerGenerator =
                        new ErrorHandlerGenerator(workspaceManagerProxy.get(), Path.of(request.filePath()));
                response.setTextEdits(errorHandlerGenerator.getTextEdits());
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<EnclosedFuncDefResponse> getEnclosedFunctionDef(EnclosedFuncDefRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            EnclosedFuncDefResponse response = new EnclosedFuncDefResponse();
            try {
                Path path = PathUtil.convertUriStringToPath(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get(request.filePath());
                Project project = workspaceManager.loadProject(path);
                Optional<Document> document = workspaceManager.document(path);
                if (document.isEmpty()) {
                    return response;
                }
                EnclosedNodeFinder enclosedNodeFinder =
                        new EnclosedNodeFinder(document.get(), request.position(), request.findClass());
                LineRange enclosedRange = enclosedNodeFinder.findEnclosedNode();
                response.setFilePath(project.sourceRoot().resolve(enclosedRange.fileName()).toString());
                response.setStartLine(enclosedRange.startLine());
                response.setEndLine(enclosedRange.endLine());
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FunctionDefinitionResponse> functionDefinition(FunctionDefinitionRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            FunctionDefinitionResponse response = new FunctionDefinitionResponse();
            try {
                Path projectPath = Path.of(request.projectPath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                Project project = workspaceManager.loadProject(projectPath);

                Path documentPath = project.kind() == ProjectKind.SINGLE_FILE_PROJECT ? projectPath :
                        projectPath.resolve(request.fileName());
                Optional<Document> optDocument = workspaceManager.document(documentPath);
                Optional<SemanticModel> optSemanticModel = workspaceManager.semanticModel(documentPath);
                if (optDocument.isEmpty() || optSemanticModel.isEmpty()) {
                    return response;
                }
                Document document = optDocument.get();

                ModuleNodeAnalyzer moduleNodeAnalyzer = new ModuleNodeAnalyzer(
                        ModuleInfo.from(document.module().descriptor()), optSemanticModel.get(), document.module());
                ModulePartNode rootNode = document.syntaxTree().rootNode();
                Optional<JsonElement> function = moduleNodeAnalyzer.findFunction(rootNode, request.functionName());
                function.ifPresent(response::setFunctionDefinition);
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelNodeTemplateResponse> diagnostics(FlowModelSourceGeneratorRequest request) {
        DiagnosticRequest diagnosticsRequest = new DiagnosticRequest(
                request.filePath(),
                request.flowNode(),
                workspaceManagerProxy.get(CommonUtils.getExprUri(request.filePath())),
                workspaceManagerProxy.get()
        );
        // The check edits the shadow document, which the expression editor's requests also edit.
        Lock copyLock = workspaceManagerProxy.exprCopyLock();
        return Debouncer.getInstance().submit(() -> {
            FlowModelNodeTemplateResponse response = new FlowModelNodeTemplateResponse();
            try {
                // Takes turns with the other probes, and restores the documents before answering: a request the
                // answer prompts must find the document as it was.
                response.setFlowNode(WorkspaceProbes.exclusively(() -> {
                    copyLock.lock();
                    try {
                        KeptImports.release(workspaceManagerProxy.get(CommonUtils.getExprUri(request.filePath())),
                                Path.of(request.filePath()));
                        return diagnosticsRequest.call();
                    } finally {
                        diagnosticsRequest.revertDocument();
                        copyLock.unlock();
                    }
                }));
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<SearchNodesResponse> searchNodes(SearchNodesRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            SearchNodesResponse response = new SearchNodesResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();

                Project project = workspaceManager.loadProject(filePath);
                SemanticModel semanticModel;
                Document document = null;
                LinePosition position = request.position();

                if (Files.isDirectory(filePath)) {
                    // For project paths, use the default module's semantic model
                    semanticModel = PackageUtil.getCompilation(project.currentPackage())
                            .getSemanticModel(project.currentPackage().getDefaultModule().moduleId());
                    position = null;
                } else {
                    semanticModel = FileSystemUtils.getSemanticModel(workspaceManager, filePath);
                    Optional<Document> optDocument = workspaceManager.document(filePath);
                    if (optDocument.isEmpty()) {
                        return response;
                    }
                    document = optDocument.get();
                }

                // Generate the flow nodes based on search criteria
                ModelGenerator modelGenerator = new ModelGenerator(project, semanticModel, filePath, workspaceManager);
                SearchNodesRequest.SearchQuery query = request.query();
                var nodes = modelGenerator.searchNodes(document, position,
                        query == null ? null : query.kind(),
                        query == null ? null : query.exactMatch(),
                        query == null ? null : query.targetType());
                Gson gson = new Gson();
                JsonElement jsonElement = gson.toJsonTree(nodes);
                response.setOutput(jsonElement.getAsJsonArray());
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    @JsonRequest
    public CompletableFuture<FlowModelAvailableNodesResponse> search(SearchRequest request) {
        return CompletableFuture.supplyAsync(() -> {
            FlowModelAvailableNodesResponse response = new FlowModelAvailableNodesResponse();
            try {
                Path filePath = Path.of(request.filePath());
                WorkspaceManager workspaceManager = this.workspaceManagerProxy.get();
                // The search is scoped to the project rather than to the requested file, and the file need not
                // exist on disk yet (e.g., searching for connectors before connections.bal is created). Hence,
                // resolve the project without requiring the file, instead of creating it.
                Project project = FileSystemUtils.resolveProject(workspaceManager, filePath);

                // The source root is used instead of WorkspaceManager.projectRoot() since the latter cannot
                // resolve the package root of a file that is absent on disk.
                Path projectPath = project.sourceRoot();

                // Ensure functions.bal is loaded into the workspace before reading the project.
                // loadProject returns a cached project that can predate a freshly-generated
                // functions.bal (e.g. an activity just created into it), so without this the search
                // would miss newly created functions/activities. FileSystemUtils.getDocument performs a
                // didOpen when the file is not yet tracked, which refreshes the cached project so the
                // subsequent resolveProject sees the new declarations.
                Path functionsBalPath = projectPath.resolve("functions.bal");
                Optional<Document> functionsDoc = Files.exists(functionsBalPath)
                        ? Optional.ofNullable(FileSystemUtils.getDocument(workspaceManager, functionsBalPath))
                        : Optional.empty();
                if (functionsDoc.isPresent()) {
                    project = FileSystemUtils.resolveProject(workspaceManager, filePath);
                }

                SearchCommand.Kind searchKind = SearchCommand.Kind.valueOf(request.searchKind());
                LineRange position = request.position();
                if (request.position() != null) {
                    String positionFileName = searchKind == SearchCommand.Kind.TYPE
                            || searchKind == SearchCommand.Kind.FUNCTION
                            ? filePath.toString()
                            : Optional.ofNullable(filePath.getFileName()).map(Path::toString).orElse("");
                    position = LineRange.from(positionFileName, request.position().startLine(),
                            request.position().endLine());
                } else if (searchKind == SearchCommand.Kind.TYPE) {
                    LinePosition start = LinePosition.from(0, 0);
                    position = LineRange.from(filePath.toString(), start, start);
                }

                SearchCommand command = SearchCommand.from(searchKind, project, position, request.queryMap(),
                        functionsDoc.orElse(null));
                JsonArray categories = command.execute();
                response.setFunctionPagination(command.functionPagination());
                // A document cannot be resolved for a file that does not exist, and such a file has no test
                // function to be inside of either.
                if (request.position() != null && Files.exists(filePath)) {
                    Optional<Document> document = workspaceManager.document(filePath);
                    LinePosition cursorPosition = request.position().startLine();
                    if (document.isPresent() &&
                            AvailableNodesGenerator.isInsideTestFunction(document.get(), cursorPosition)) {
                        AvailableNodesGenerator.addFilePathToNodes(categories, filePath.toString());
                    }
                }
                response.setCategories(categories);
            } catch (Throwable e) {
                response.setError(e);
            }
            return response;
        });
    }

    private static String getRelativePath(Path projectPath, Path filePath) {
        if (projectPath == null || filePath == null) {
            return "";
        }
        if (projectPath.equals(filePath)) {
            Path fileName = filePath.getFileName();
            return fileName != null ? fileName.toString() : "";
        }
        Path relativePath = projectPath.relativize(filePath);
        return relativePath.toString();
    }

    private Optional<Document> getDocumentFromFile(Path projectPath, String fileName) {
        try {
            return this.workspaceManagerProxy.get().document(projectPath.resolve(fileName));
        } catch (Throwable e) {
            return Optional.empty();
        }
    }


    private void propagateCodedataDataToTemplate(JsonObject requestId, JsonElement nodeTemplate) {
        if (!requestId.has("data") || !requestId.get("data").isJsonObject()) {
            return;
        }
        JsonObject requestData = requestId.getAsJsonObject("data");
        if (!requestData.has("filePath")) {
            return;
        }
        String testFilePath = requestData.get("filePath").getAsString();
        if (!nodeTemplate.isJsonObject()) {
            return;
        }
        JsonObject templateObj = nodeTemplate.getAsJsonObject();
        if (!templateObj.has("codedata")) {
            return;
        }
        JsonObject codedata = templateObj.getAsJsonObject("codedata");
        JsonObject data;
        if (codedata.has("data") && codedata.get("data").isJsonObject()) {
            data = codedata.getAsJsonObject("data");
        } else {
            data = new JsonObject();
            codedata.add("data", data);
        }
        data.addProperty("filePath", testFilePath);
    }
}
