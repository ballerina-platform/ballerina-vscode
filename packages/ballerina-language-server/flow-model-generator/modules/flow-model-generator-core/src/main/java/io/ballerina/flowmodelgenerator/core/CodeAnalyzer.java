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

package io.ballerina.flowmodelgenerator.core;

import com.google.gson.Gson;
import io.ballerina.compiler.api.ModuleID;
import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.AnnotationAttachmentSymbol;
import io.ballerina.compiler.api.symbols.ClassFieldSymbol;
import io.ballerina.compiler.api.symbols.ClassSymbol;
import io.ballerina.compiler.api.symbols.ConstantSymbol;
import io.ballerina.compiler.api.symbols.Documentation;
import io.ballerina.compiler.api.symbols.FunctionSymbol;
import io.ballerina.compiler.api.symbols.FunctionTypeSymbol;
import io.ballerina.compiler.api.symbols.MethodSymbol;
import io.ballerina.compiler.api.symbols.ModuleSymbol;
import io.ballerina.compiler.api.symbols.ParameterKind;
import io.ballerina.compiler.api.symbols.ParameterSymbol;
import io.ballerina.compiler.api.symbols.Qualifier;
import io.ballerina.compiler.api.symbols.RecordFieldSymbol;
import io.ballerina.compiler.api.symbols.RecordTypeSymbol;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.compiler.api.symbols.SymbolKind;
import io.ballerina.compiler.api.symbols.TypeDefinitionSymbol;
import io.ballerina.compiler.api.symbols.TypeDescKind;
import io.ballerina.compiler.api.symbols.TypeReferenceTypeSymbol;
import io.ballerina.compiler.api.symbols.TypeSymbol;
import io.ballerina.compiler.api.symbols.UnionTypeSymbol;
import io.ballerina.compiler.api.symbols.VariableSymbol;
import io.ballerina.compiler.api.values.ConstantValue;
import io.ballerina.compiler.syntax.tree.AnnotationNode;
import io.ballerina.compiler.syntax.tree.AssignmentStatementNode;
import io.ballerina.compiler.syntax.tree.BinaryExpressionNode;
import io.ballerina.compiler.syntax.tree.BindingPatternNode;
import io.ballerina.compiler.syntax.tree.BlockStatementNode;
import io.ballerina.compiler.syntax.tree.BreakStatementNode;
import io.ballerina.compiler.syntax.tree.ByteArrayLiteralNode;
import io.ballerina.compiler.syntax.tree.CaptureBindingPatternNode;
import io.ballerina.compiler.syntax.tree.CheckExpressionNode;
import io.ballerina.compiler.syntax.tree.ClassDefinitionNode;
import io.ballerina.compiler.syntax.tree.ClientResourceAccessActionNode;
import io.ballerina.compiler.syntax.tree.CommentNode;
import io.ballerina.compiler.syntax.tree.CommitActionNode;
import io.ballerina.compiler.syntax.tree.CompoundAssignmentStatementNode;
import io.ballerina.compiler.syntax.tree.ComputedResourceAccessSegmentNode;
import io.ballerina.compiler.syntax.tree.ContinueStatementNode;
import io.ballerina.compiler.syntax.tree.DoStatementNode;
import io.ballerina.compiler.syntax.tree.ElseBlockNode;
import io.ballerina.compiler.syntax.tree.ExplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionStatementNode;
import io.ballerina.compiler.syntax.tree.FailStatementNode;
import io.ballerina.compiler.syntax.tree.FieldAccessExpressionNode;
import io.ballerina.compiler.syntax.tree.ForEachStatementNode;
import io.ballerina.compiler.syntax.tree.ForkStatementNode;
import io.ballerina.compiler.syntax.tree.FunctionArgumentNode;
import io.ballerina.compiler.syntax.tree.FunctionBodyBlockNode;
import io.ballerina.compiler.syntax.tree.FunctionBodyNode;
import io.ballerina.compiler.syntax.tree.FunctionCallExpressionNode;
import io.ballerina.compiler.syntax.tree.FunctionDefinitionNode;
import io.ballerina.compiler.syntax.tree.FunctionSignatureNode;
import io.ballerina.compiler.syntax.tree.IfElseStatementNode;
import io.ballerina.compiler.syntax.tree.ImplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ListBindingPatternNode;
import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.LocalTypeDefinitionStatementNode;
import io.ballerina.compiler.syntax.tree.LockStatementNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.MatchClauseNode;
import io.ballerina.compiler.syntax.tree.MatchGuardNode;
import io.ballerina.compiler.syntax.tree.MatchStatementNode;
import io.ballerina.compiler.syntax.tree.MetadataNode;
import io.ballerina.compiler.syntax.tree.MethodCallExpressionNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.ModuleVariableDeclarationNode;
import io.ballerina.compiler.syntax.tree.NameReferenceNode;
import io.ballerina.compiler.syntax.tree.NamedArgumentNode;
import io.ballerina.compiler.syntax.tree.NamedWorkerDeclarationNode;
import io.ballerina.compiler.syntax.tree.NamedWorkerDeclarator;
import io.ballerina.compiler.syntax.tree.NewExpressionNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NodeList;
import io.ballerina.compiler.syntax.tree.NodeVisitor;
import io.ballerina.compiler.syntax.tree.NonTerminalNode;
import io.ballerina.compiler.syntax.tree.ObjectFieldNode;
import io.ballerina.compiler.syntax.tree.OnFailClauseNode;
import io.ballerina.compiler.syntax.tree.OptionalTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.PanicStatementNode;
import io.ballerina.compiler.syntax.tree.ParameterNode;
import io.ballerina.compiler.syntax.tree.ParenthesizedArgList;
import io.ballerina.compiler.syntax.tree.PositionalArgumentNode;
import io.ballerina.compiler.syntax.tree.QualifiedNameReferenceNode;
import io.ballerina.compiler.syntax.tree.QueryActionNode;
import io.ballerina.compiler.syntax.tree.RemoteMethodCallActionNode;
import io.ballerina.compiler.syntax.tree.RequiredParameterNode;
import io.ballerina.compiler.syntax.tree.RetryStatementNode;
import io.ballerina.compiler.syntax.tree.ReturnStatementNode;
import io.ballerina.compiler.syntax.tree.ReturnTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.RollbackStatementNode;
import io.ballerina.compiler.syntax.tree.SeparatedNodeList;
import io.ballerina.compiler.syntax.tree.ServiceDeclarationNode;
import io.ballerina.compiler.syntax.tree.SimpleNameReferenceNode;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.compiler.syntax.tree.StartActionNode;
import io.ballerina.compiler.syntax.tree.StatementNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.TemplateExpressionNode;
import io.ballerina.compiler.syntax.tree.Token;
import io.ballerina.compiler.syntax.tree.TransactionStatementNode;
import io.ballerina.compiler.syntax.tree.TupleTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.TypedBindingPatternNode;
import io.ballerina.compiler.syntax.tree.UnionTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.VariableDeclarationNode;
import io.ballerina.compiler.syntax.tree.WaitActionNode;
import io.ballerina.compiler.syntax.tree.WaitFieldsListNode;
import io.ballerina.compiler.syntax.tree.WhileStatementNode;
import io.ballerina.flowmodelgenerator.core.AiUtils.ModelData;
import io.ballerina.flowmodelgenerator.core.model.Branch;
import io.ballerina.flowmodelgenerator.core.model.Codedata;
import io.ballerina.flowmodelgenerator.core.model.CommentProperty;
import io.ballerina.flowmodelgenerator.core.model.Diagnostics;
import io.ballerina.flowmodelgenerator.core.model.FlowNode;
import io.ballerina.flowmodelgenerator.core.model.FormBuilder;
import io.ballerina.flowmodelgenerator.core.model.NodeBuilder;
import io.ballerina.flowmodelgenerator.core.model.NodeKind;
import io.ballerina.flowmodelgenerator.core.model.Option;
import io.ballerina.flowmodelgenerator.core.model.Property;
import io.ballerina.flowmodelgenerator.core.model.node.ActivityCallBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.AgentBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.AgentCallBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.AgentRunBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.ApprovalPolicyForm;
import io.ballerina.flowmodelgenerator.core.model.node.AssignBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.BinaryBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.CallBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.ChildWorkflowRunBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.ChildWorkflowSendDataBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.ChunkerBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.ClassInitBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.DataLoaderBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.DataMapperBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.DurableAgentAddActivityBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.DurableAgentDataResultBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.DurableAgentRegisterEventBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.DurableAgentResultBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.DurableAgentRunBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.DurableAgentRunWithIdBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.DurableAgentStartBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.DurableAgentUpdateBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.EmbeddingProviderBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.FailBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.FromExpressionOption;
import io.ballerina.flowmodelgenerator.core.model.node.FunctionCall;
import io.ballerina.flowmodelgenerator.core.model.node.FunctionDefinitionBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.HumanTaskBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.IfBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.JsonPayloadBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.KnowledgeBaseBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.McpToolKitBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.MemoryBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.MethodCall;
import io.ballerina.flowmodelgenerator.core.model.node.ModelProviderBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.NewConnectionBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.PanicBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.RemoteActionCallBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.ResourceActionCallBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.ReturnBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.RollbackBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.SendDataBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.ShortTermMemoryStoreBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.StartBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.VariableBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.VectorStoreBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.WaitBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.WaitDataBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.WorkflowContextFunctionBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.WorkflowRunBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.WorkflowRunWithIdBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.XmlPayloadBuilder;
import io.ballerina.flowmodelgenerator.core.model.node.builtin.BuiltinActivityStrategy;
import io.ballerina.flowmodelgenerator.core.model.node.builtin.EmailActivityStrategy;
import io.ballerina.flowmodelgenerator.core.model.node.builtin.RestActivityStrategy;
import io.ballerina.flowmodelgenerator.core.model.node.builtin.SoapActivityStrategy;
import io.ballerina.flowmodelgenerator.core.utils.A2aUtil;
import io.ballerina.flowmodelgenerator.core.utils.ConnectorUtil;
import io.ballerina.flowmodelgenerator.core.utils.FlowNodeUtil;
import io.ballerina.flowmodelgenerator.core.utils.ParamUtils;
import io.ballerina.flowmodelgenerator.core.utils.WorkflowUtil;
import io.ballerina.modelgenerator.commons.CommonUtils;
import io.ballerina.modelgenerator.commons.FileSystemUtils;
import io.ballerina.modelgenerator.commons.FunctionData;
import io.ballerina.modelgenerator.commons.FunctionDataBuilder;
import io.ballerina.modelgenerator.commons.ModuleInfo;
import io.ballerina.modelgenerator.commons.PackageModuleUtils;
import io.ballerina.modelgenerator.commons.PackageUtil;
import io.ballerina.modelgenerator.commons.ParameterData;
import io.ballerina.projects.Document;
import io.ballerina.projects.Module;
import io.ballerina.projects.Package;
import io.ballerina.projects.Project;
import io.ballerina.tools.diagnostics.DiagnosticSeverity;
import io.ballerina.tools.diagnostics.Location;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.LineRange;
import io.ballerina.tools.text.TextDocument;
import org.ballerinalang.langserver.common.utils.CommonUtil;
import org.ballerinalang.langserver.commons.workspace.WorkspaceManager;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Queue;
import java.util.Set;
import java.util.Stack;
import java.util.TreeMap;
import java.util.function.Predicate;
import java.util.stream.Collectors;

import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.ACTIVITY_MODULE;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.AGENT_DATA_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.AGENT_EVENT_NAME_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.AGENT_INSTANCE_ID_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.AGENT_RUN_INPUT_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.AGENT_RUN_QUERY_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.AGENT_TOKEN_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.AWAIT_METHOD_NAME;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.BUILTIN_EMAIL_FUNCTION;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.BUILTIN_REST_FUNCTION;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.BUILTIN_SOAP_FUNCTION;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.CALL_ACTIVITY_ARGS_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.CALL_ACTIVITY_FUNCTION_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.CALL_ACTIVITY_METHOD_NAME;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.CALL_HUMAN_TASK_METHOD_NAME;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.CHILD_WORKFLOW_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.CONTEXT_CLASS_NAME;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.HUMAN_TASK_DESCRIPTION;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.HUMAN_TASK_LABEL;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.RUN_DURABLE_AGENT_DESCRIPTION;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.RUN_DURABLE_AGENT_LABEL;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.RUN_INPUT_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.RUN_METHOD_NAME;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.RUN_PROCESS_FUNCTION_PARAM;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.RUN_WITH_ID_METHOD_NAME;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.SEND_DATA_METHOD_NAME;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.SLEEP_DESCRIPTION;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.SLEEP_LABEL;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.SLEEP_METHOD_NAME;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.WORKFLOW_MODULE;
import static io.ballerina.flowmodelgenerator.core.Constants.Workflow.WORKFLOW_ORG;
import static io.ballerina.flowmodelgenerator.core.model.node.ActivityCallBuilder.EXCLUDED_CALL_ACTIVITY_PARAMS;
import static io.ballerina.flowmodelgenerator.core.model.node.WaitDataBuilder.EXCLUDED_KEYS;
import static io.ballerina.flowmodelgenerator.core.utils.WorkflowUtil.isActivityFunction;
import static io.ballerina.flowmodelgenerator.core.utils.WorkflowUtil.isWorkflowFunction;
import static io.ballerina.flowmodelgenerator.core.utils.WorkflowUtil.isWorkflowModule;
import static io.ballerina.modelgenerator.commons.CommonUtils.BALLERINA_ORG_NAME;
import static io.ballerina.modelgenerator.commons.CommonUtils.CONNECTOR_TYPE;
import static io.ballerina.modelgenerator.commons.CommonUtils.DATA_LOADER;
import static io.ballerina.modelgenerator.commons.CommonUtils.PERSIST;
import static io.ballerina.modelgenerator.commons.CommonUtils.PERSIST_MODEL_FILE;
import static io.ballerina.modelgenerator.commons.CommonUtils.getClientClassSymbol;
import static io.ballerina.modelgenerator.commons.CommonUtils.getPersistClientLabel;
import static io.ballerina.modelgenerator.commons.CommonUtils.getPersistModelFilePath;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAgentClass;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAiChunker;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAiDataLoader;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAiEmbeddingProvider;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAiKnowledgeBase;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAiMcpBaseToolKit;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAiMemory;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAiMemoryStore;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAiModelModule;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAiModelProvider;
import static io.ballerina.modelgenerator.commons.CommonUtils.isAiVectorStore;
import static io.ballerina.modelgenerator.commons.CommonUtils.isPersistClient;

/**
 * Analyzes the source code and generates the flow model.
 *
 * @since 1.0.0
 */
public class CodeAnalyzer extends NodeVisitor {

    public static final String PARAMETERIZED_QUERY = "sql:ParameterizedQuery";
    public static final String PARAMETERIZED_CALL_QUERY = "sql:ParameterizedCallQuery";
    // Readonly fields
    private final Project project;
    private final SemanticModel semanticModel;
    private final Map<String, LineRange> naturalFunctions;
    private final TextDocument textDocument;
    private final ModuleInfo moduleInfo;
    private final DiagnosticHandler diagnosticHandler;
    private final boolean forceAssign;
    private final String connectionScope;
    private final WorkspaceManager workspaceManager;
    private final Path filePath;

    // State fields
    private NodeBuilder nodeBuilder;
    private final List<FlowNode> flowNodeList;
    private final Stack<NodeBuilder> flowNodeBuilderStack;
    // Each lookup walks the disk to the package root, and every call node with an inferred type needs it.
    private Optional<Module> fileModule;
    private TypedBindingPatternNode typedBindingPatternNode;
    private static final String AI_AGENT = "ai";
    public static final String ICON_PATH = CommonUtils.generateIcon(BALLERINA_ORG_NAME, "mcp", "0.4.2");
    public static final String MCP_TOOL_KIT = "McpToolKit";
    public static final String MCP_SERVER = "MCP Server";
    public static final String AGENT_TOOL_TYPE = "Agent";
    public static final String A2A_AGENT = "A2A Agent";
    private static final String RUN_METHOD = "run";
    public static final String NAME = "name";

    // Agent field names
    private static final String FIELD_TOOLS = "tools";
    private static final String FIELD_MODEL = "model";
    private static final String FIELD_SYSTEM_PROMPT = "systemPrompt";
    private static final String FIELD_MEMORY = "memory";

    // Metadata data keys
    private static final String KIND_KEY = "kind";
    private static final String LABEL_KEY = "label";
    private static final String IS_SERVICE_FUNCTION_KEY = "isServiceFunction";
    // Only on a class method: the class is listed apart from services (as a type, an agent definition or its TCP
    // service's handlers), so a client cannot tell which artifact a save changes from isServiceFunction alone.
    private static final String IS_CLASS_FUNCTION_KEY = "isClassFunction";
    private static final String ACCESSOR_KEY = "accessor";

    // DurableAgent.runWithId(instanceId, query, input, ifRunning, ifClosed): the policies start at the fourth argument.
    private static final int AGENT_RUN_WITH_ID_FIRST_POLICY_INDEX = 3;

    // Lazily gathered once per analysis; see workflowOptions().
    private List<Option> workflowOptions;
    private boolean connectionSummaries;
    // Kinds the diagram draws from their name, icon and type alone; any other kind keeps its parameters.
    private static final Set<NodeKind> SUMMARIZABLE_KINDS = Set.of(
            NodeKind.NEW_CONNECTION, NodeKind.MODEL_PROVIDER, NodeKind.EMBEDDING_PROVIDER, NodeKind.KNOWLEDGE_BASE,
            NodeKind.VECTOR_STORE, NodeKind.DATA_LOADER, NodeKind.CHUNKER, NodeKind.CLASS_INIT,
            NodeKind.MCP_TOOL_KIT, NodeKind.A2A_TOOL_KIT, NodeKind.MEMORY, NodeKind.SHORT_TERM_MEMORY_STORE);
    // Data mapper checks resolved once per analysis, keyed by the function's module and name
    private final Map<String, Boolean> dataMapperFunctions = new HashMap<>();

    public CodeAnalyzer(Project project, SemanticModel semanticModel, String connectionScope,
                        Map<String, LineRange> naturalFunctions,
                        TextDocument textDocument, ModuleInfo moduleInfo,
                        boolean forceAssign,
                        WorkspaceManager workspaceManager, Path filePath) {
        this.project = project;
        this.semanticModel = semanticModel;
        this.naturalFunctions = naturalFunctions;
        this.connectionScope = connectionScope;
        this.textDocument = textDocument;
        this.moduleInfo = moduleInfo;
        this.forceAssign = forceAssign;
        this.flowNodeList = new ArrayList<>();
        this.flowNodeBuilderStack = new Stack<>();
        // Source diagnostics from the package compilation (superset of the semantic model) so that compiler plugin
        // diagnostics are surfaced alongside semantic-phase ones.
        this.diagnosticHandler = new DiagnosticHandler(
                project.currentPackage().getCompilation().diagnosticResult().diagnostics());
        this.workspaceManager = workspaceManager;
        this.filePath = filePath;
    }

    /**
     * Builds connections without their constructor parameters, for a caller that shows them but opens no form.
     *
     * @return this analyzer
     */
    public CodeAnalyzer summarizeConnections() {
        this.connectionSummaries = true;
        return this;
    }

    @Override
    public void visit(FunctionDefinitionNode functionDefinitionNode) {
        Optional<Symbol> symbol = semanticModel.symbol(functionDefinitionNode);
        if (symbol.isEmpty()) {
            return;
        }
        Symbol funcSymbol = symbol.get();
        FunctionBodyNode functionBodyNode = functionDefinitionNode.functionBody();

        // Set the function kind to display in the flow model
        FunctionKind kind;
        NonTerminalNode parentNode = getParentNode(functionDefinitionNode);
        String functionName = functionDefinitionNode.functionName().text();
        String accessor = null;
        if (functionDefinitionNode.kind() == SyntaxKind.RESOURCE_ACCESSOR_DEFINITION) {
            accessor = functionName;
            functionName = getPathString(functionDefinitionNode.relativeResourcePath());
            if (parentNode instanceof ServiceDeclarationNode serviceDeclarationNode &&
                    isAgent(serviceDeclarationNode)) {
                kind = FunctionKind.AI_CHAT_AGENT;
            } else {
                kind = FunctionKind.RESOURCE;
            }
        } else if (functionDefinitionNode.qualifierList().stream()
                .anyMatch(qualifier -> qualifier.kind() == SyntaxKind.REMOTE_KEYWORD)) {
            kind = FunctionKind.REMOTE_FUNCTION;
        } else if (isWorkflowFunction(funcSymbol)) {
            kind = FunctionKind.WORKFLOW;
        } else if (isActivityFunction(funcSymbol)) {
            kind = FunctionKind.ACTIVITY;
        } else {
            kind = FunctionKind.FUNCTION;
        }

        startNode(NodeKind.EVENT_START, functionDefinitionNode).codedata()
                .lineRange(functionBodyNode.lineRange())
                .sourceCode(functionDefinitionNode.toSourceCode().strip());

        nodeBuilder.metadata()
                .addData(KIND_KEY, kind.getValue())
                .addData(LABEL_KEY, functionName)
                .addData(IS_SERVICE_FUNCTION_KEY, parentNode != null &&
                        (parentNode.kind() == SyntaxKind.SERVICE_DECLARATION ||
                                parentNode.kind() == SyntaxKind.CLASS_DEFINITION));
        if (parentNode != null && parentNode.kind() == SyntaxKind.CLASS_DEFINITION) {
            nodeBuilder.metadata().addData(IS_CLASS_FUNCTION_KEY, true);
        }
        if (accessor != null) {
            nodeBuilder.metadata().addData(ACCESSOR_KEY, accessor);
        }

        // Add the function signature to the metadata
        FunctionSignatureNode functionSignatureNode = functionDefinitionNode.functionSignature();
        List<String> parametersList = functionSignatureNode.parameters().stream()
                .map(parameter -> parameter.toSourceCode().strip())
                .toList();
        if (!parametersList.isEmpty()) {
            nodeBuilder.metadata().addData(FunctionDefinitionBuilder.METADATA_PARAMETERS_KEY, parametersList);
        }
        functionSignatureNode.returnTypeDesc().ifPresent(returnTypeDesc -> nodeBuilder.metadata()
                .addData(FunctionDefinitionBuilder.METADATA_RETURN_KEY, returnTypeDesc.type().toSourceCode().strip()));

        endNode();
        functionBodyNode.accept(this);
    }

    @Override
    public void visit(ObjectFieldNode objectFieldNode) {
        Optional<ExpressionNode> optExpr = objectFieldNode.expression();
        if (optExpr.isPresent()) {
            optExpr.get().accept(this);
            nodeBuilder.properties()
                    .type(objectFieldNode.typeName(), true)
                    .data(objectFieldNode.fieldName(), false, new HashSet<>());
            endNode(objectFieldNode);
        } else {
            // No inline expression - try to find initialization in init method
            Optional<Symbol> fieldSymbol = semanticModel.symbol(objectFieldNode.fieldName());
            if (fieldSymbol.isPresent() && fieldSymbol.get().kind() == SymbolKind.CLASS_FIELD) {
                Optional<AssignmentStatementNode> initAssignment = findFieldInitAssignment(fieldSymbol.get());
                if (initAssignment.isPresent()) {
                    AssignmentStatementNode assignmentStatementNode = initAssignment.get();
                    ExpressionNode initExpr = assignmentStatementNode.expression();
                    initExpr.accept(this);
                    if (isNodeUnidentified()) {
                        buildDefaultAssignNode(assignmentStatementNode, initExpr);
                        endNode(assignmentStatementNode);
                    } else {
                        nodeBuilder.properties()
                                .type(objectFieldNode.typeName(), true)
                                .data(objectFieldNode.fieldName(), false, new HashSet<>());
                        endNode(objectFieldNode);
                    }
                }
            }
        }
    }

    @Override
    public void visit(FunctionBodyBlockNode functionBodyBlockNode) {
        functionBodyBlockNode.namedWorkerDeclarator()
                .ifPresent(namedWorkerDeclarator -> namedWorkerDeclarator.accept(this));
        for (Node statementOrComment : functionBodyBlockNode.statementsWithComments()) {
            statementOrComment.accept(this);
        }
    }

    @Override
    public void visit(CommentNode commentNode) {
        Node node = commentNode.getCommentAttachedNode();
        LinePosition startPos = textDocument.linePositionFrom(node.textRangeWithMinutiae().startOffset());
        int offset = 0;
        if (!(node instanceof Token)) {
            offset = node.textRangeWithMinutiae().startOffset();
        }
        LinePosition endPos =
                textDocument.linePositionFrom(commentNode.getLastMinutiae().textRange().endOffset() + offset);
        LineRange commentRange = LineRange.from(node.lineRange().fileName(), startPos, endPos);
        CommentMetadata commentMetadata = new CommentMetadata(String.join(System.lineSeparator(),
                commentNode.getCommentLines()), commentRange);
        genCommentNode(commentMetadata);
    }

    @Override
    public void visit(ReturnStatementNode returnStatementNode) {
        Optional<ExpressionNode> optExpr = returnStatementNode.expression();
        NodeBuilder builder = startNode(NodeKind.RETURN, returnStatementNode);
        optExpr.ifPresent(expr -> builder
                .metadata().description(String.format(ReturnBuilder.DESCRIPTION, expr)).stepOut()
                .properties().expressionOrAction(expr, ReturnBuilder.RETURN_EXPRESSION_DOC, true,
                        ReturnBuilder.enclosingReturnType(returnStatementNode).orElse(null)));
        nodeBuilder.returning();
        endNode(returnStatementNode);
    }

    @Override
    public void visit(RemoteMethodCallActionNode remoteMethodCallActionNode) {
        if (forceAssign) {
            return;
        }
        Optional<Symbol> symbol = semanticModel.symbol(remoteMethodCallActionNode);
        if (symbol.isEmpty() || (symbol.get().kind() != SymbolKind.METHOD)) {
            // Fallback: recognize awaitHumanTask by method name even when semantic model cannot resolve
            // the symbol (e.g., the installed workflow library version predates awaitHumanTask).
            if (tryHandleUnresolvedCallHumanTask(remoteMethodCallActionNode)) {
                return;
            }
            handleExpressionNode(remoteMethodCallActionNode);
            return;
        }
        Optional<ClassSymbol> optClassSymbol = getClassSymbol(remoteMethodCallActionNode.expression());
        if (optClassSymbol.isEmpty()) {
            handleExpressionNode(remoteMethodCallActionNode);
            return;
        }

        String functionName = remoteMethodCallActionNode.methodName().name().text();
        ExpressionNode expressionNode = remoteMethodCallActionNode.expression();
        MethodSymbol functionSymbol = (MethodSymbol) symbol.get();
        ClassSymbol classSymbol = optClassSymbol.get();
        if (isAgentClass(classSymbol)) {
            startNode(NodeKind.AGENT_CALL, expressionNode.parent());
            populateAgentMetaData(expressionNode, classSymbol);
        } else if (AiUtils.isTypedAgent(classSymbol)) {
            startNode(NodeKind.AGENT_RUN, expressionNode.parent());
            populateAgentRunMetaData(expressionNode, classSymbol);
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol, CALL_ACTIVITY_METHOD_NAME)) {
            startNode(NodeKind.ACTIVITY_CALL, expressionNode.parent());
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol, CALL_HUMAN_TASK_METHOD_NAME)) {
            startNode(NodeKind.HUMAN_TASK, expressionNode.parent());
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol, AWAIT_METHOD_NAME)) {
            // Use the enclosing variable declaration's line range when present so workflow compiler
            // plugin diagnostics on the typed binding pattern (e.g. WORKFLOW_123 on non-nilable tuple
            // members) attach to the WAIT_DATA flow node.
            startNode(NodeKind.WAIT_DATA, remoteMethodCallActionNode.parent());
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol,
                Constants.Workflow.RUN_CHILD_WORKFLOW_METHOD_NAME)) {
            startNode(NodeKind.CHILD_WORKFLOW_RUN, expressionNode.parent());
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol,
                Constants.Workflow.CALL_CHILD_WORKFLOW_METHOD_NAME)) {
            startNode(NodeKind.CHILD_WORKFLOW_CALL, expressionNode.parent());
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol,
                Constants.Workflow.WAIT_CHILD_WORKFLOW_METHOD_NAME)) {
            startNode(NodeKind.CHILD_WORKFLOW_WAIT, expressionNode.parent());
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol,
                Constants.Workflow.SEND_DATA_CHILD_WORKFLOW_METHOD_NAME)) {
            startNode(NodeKind.CHILD_WORKFLOW_SEND_DATA, expressionNode.parent());
        } else {
            startNode(NodeKind.REMOTE_ACTION_CALL, expressionNode.parent());
        }
        Map<String, Object> metadataData = getConnectorMetadata(classSymbol);
        setFunctionProperties(functionName, expressionNode, remoteMethodCallActionNode, functionSymbol,
                classSymbol.getName().orElse(""), metadataData);

        // The generic "<module> : <label>" title reads "workflow : Run Child Workflo…" once it is
        // clipped, and never says which workflow is being run. A child workflow statement keeps its
        // own title with the target workflow underneath, the way the send node names its channel.
        // Only the workflow context's own operations qualify — a connector client exposing a remote
        // method of the same name (`callWorkflow` especially) keeps its generic title.
        if (isWorkflowContextClass(classSymbol)) {
            applyChildWorkflowMetadata(remoteMethodCallActionNode, functionName);
            // The step id arrives from the signature as a plain parameter, while the templates put it
            // with the advanced configurations. Re-reading a call has to render the same form.
            WorkflowUtil.markStepIdAdvanced(nodeBuilder.properties().build());
        }

        if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol, CALL_ACTIVITY_METHOD_NAME)) {
            String builtinSymbol = resolveBuiltinActivitySymbol(remoteMethodCallActionNode.arguments());
            if (builtinSymbol != null) {
                // Builtin activities always wrap a connection (http/soap/email client), so model them
                // as a connection-backed activity call — the diagram renders these with a connection arrow.
                nodeBuilder.codedata().node(NodeKind.CONNECTION_ACTIVITY_CALL);
                // Builtin: symbol is the actual function name (callRestAPI/callSoapAPI/sendEmail).
                nodeBuilder.codedata().symbol(builtinSymbol);
                nodeBuilder.codedata().module(ACTIVITY_MODULE);
                populateBuiltinActivityProperties(remoteMethodCallActionNode, builtinSymbol);
            } else {
                overrideSymbolFromFirstArg(remoteMethodCallActionNode.arguments(), CALL_ACTIVITY_FUNCTION_PARAM);
                populateActivityCallProperties(remoteMethodCallActionNode);
                // `callActivity` returns `T|error` with `T` an inferred typedesc, so processing its symbol
                // marks the node as having an inferred return type - and the form hides the result type
                // field for such nodes. For a user-defined activity the result type is the activity
                // function's own, which the creation form does present, so clear the flag or the field
                // would vanish on edit.
                nodeBuilder.codedata().inferredReturnType(null);
            }
            // The node title is the activity being called, not the generic callActivity method name
            // (the node icon already marks it as an activity call).
            overrideActivityCallLabel(remoteMethodCallActionNode, builtinSymbol);
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol, CALL_HUMAN_TASK_METHOD_NAME)) {
            populateHumanTaskProperties(remoteMethodCallActionNode);
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol, AWAIT_METHOD_NAME)) {
            populateAwaitWaitDataProperties(remoteMethodCallActionNode);
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol,
                Constants.Workflow.RUN_CHILD_WORKFLOW_METHOD_NAME)
                || isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol,
                        Constants.Workflow.CALL_CHILD_WORKFLOW_METHOD_NAME)) {
            // Carry the child workflow function as the node symbol so the diagram labels the node
            // with the workflow it starts, matching the palette-created template.
            overrideSymbolFromFirstArg(remoteMethodCallActionNode.arguments(), CHILD_WORKFLOW_PARAM);
            populateChildWorkflowStartProperties(remoteMethodCallActionNode);
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol,
                Constants.Workflow.WAIT_CHILD_WORKFLOW_METHOD_NAME)) {
            populateChildWorkflowHandleProperties(remoteMethodCallActionNode, false);
        } else if (isWorkflowCtxOperation(remoteMethodCallActionNode, classSymbol,
                Constants.Workflow.SEND_DATA_CHILD_WORKFLOW_METHOD_NAME)) {
            populateChildWorkflowHandleProperties(remoteMethodCallActionNode, true);
        }
    }

    /**
     * Gives a child workflow start read from source the form its template offers: the workflow as a
     * dropdown, the input typed from that workflow, and none of the context-object fields.
     */
    private void populateChildWorkflowStartProperties(RemoteMethodCallActionNode callNode) {
        SeparatedNodeList<FunctionArgumentNode> args = callNode.arguments();
        Map<String, Property> props = nodeBuilder.properties().build();
        props.remove(Property.CONNECTION_KEY);
        props.remove(Property.CHECK_ERROR_KEY);
        props.remove(CHILD_WORKFLOW_PARAM);

        Optional<ExpressionNode> target = argumentExpression(args, 0, CHILD_WORKFLOW_PARAM);
        addWorkflowSelectProperty(ChildWorkflowRunBuilder.WORKFLOW_NAME_KEY,
                ChildWorkflowRunBuilder.WORKFLOW_NAME_LABEL, ChildWorkflowRunBuilder.WORKFLOW_NAME_DOC,
                target.map(expression -> expression.toSourceCode().trim()).orElse(""));
        Optional<Symbol> resolved = target.flatMap(expression -> semanticModel.symbol(expression));
        if (resolved.isPresent() && resolved.get() instanceof FunctionSymbol workflowFunction) {
            retypeWorkflowInput(workflowFunction, args, 1, RUN_INPUT_PARAM, ChildWorkflowRunBuilder.INPUT_KEY,
                    ChildWorkflowRunBuilder.INPUT_LABEL, ChildWorkflowRunBuilder.INPUT_DOC,
                    ChildWorkflowRunBuilder.WORKFLOW_NAME_KEY);
        }
        // callWorkflow infers its result type; the variable's own type field edits it, and the
        // inferred parameter would sit beside that field as a box labelled `T`.
        dropInferredTypeParameter(props);
        WorkflowUtil.reorderProperties(props, ChildWorkflowRunBuilder.WORKFLOW_NAME_KEY,
                ChildWorkflowRunBuilder.INPUT_KEY, Property.TYPE_KEY, Property.VARIABLE_KEY, WorkflowUtil.STEP_ID_KEY);
        markUncheckedStep(callNode);
    }

    // The templates check a workflow step, so one read without check carries an explicit false.
    private void markUncheckedStep(NonTerminalNode callNode) {
        if (!isCheckedCall(callNode)) {
            nodeBuilder.properties().checkError(false, Property.CHECK_ERROR_DOC, false);
        }
    }

    /**
     * Gives a wait or a send on a child workflow handle the form its template offers. The send
     * also names the workflow the handle belongs to — followed back to the start that bound it —
     * so its data-event dropdown has a workflow to list the events of.
     */
    private void populateChildWorkflowHandleProperties(RemoteMethodCallActionNode callNode, boolean sendsData) {
        Map<String, Property> props = nodeBuilder.properties().build();
        props.remove(Property.CONNECTION_KEY);
        props.remove(Property.CHECK_ERROR_KEY);
        if (!sendsData) {
            // waitForChildWorkflow infers its result type; the template offers the field, so the
            // re-read form does too.
            dropInferredTypeParameter(props);
            markUncheckedStep(callNode);
            return;
        }
        String handle = argumentExpression(callNode.arguments(), 0, ChildWorkflowSendDataBuilder.CHILD_WORKFLOW_ID_KEY)
                .map(expression -> expression.toSourceCode().trim()).orElse("");
        String workflow = handle.isEmpty() ? null : findChildWorkflowForHandle(callNode, handle);
        addWorkflowSelectProperty(ChildWorkflowSendDataBuilder.WORKFLOW_NAME_KEY,
                ChildWorkflowSendDataBuilder.WORKFLOW_NAME_LABEL, ChildWorkflowSendDataBuilder.WORKFLOW_NAME_DOC,
                workflow == null ? "" : workflow);
        WorkflowUtil.reorderProperties(props, ChildWorkflowSendDataBuilder.CHILD_WORKFLOW_ID_KEY,
                ChildWorkflowSendDataBuilder.WORKFLOW_NAME_KEY, ChildWorkflowSendDataBuilder.DATA_NAME_KEY,
                ChildWorkflowSendDataBuilder.DATA_KEY);
    }

    /**
     * Drops the inferred {@code typedesc} parameter from a form that edits the result type through
     * its own field. The generic read surfaces the parameter itself — a box labelled {@code T}
     * beside "Variable Type", which the templates do not offer and which edits the same thing.
     */
    private void dropInferredTypeParameter(Map<String, Property> properties) {
        nodeBuilder.codedata().inferredReturnType(null);
        properties.entrySet().removeIf(entry -> entry.getValue().codedata() != null
                && ParameterData.Kind.PARAM_FOR_TYPE_INFER.name().equals(entry.getValue().codedata().kind()));
    }

    // The workflow dropdown every form that picks a workflow carries, with the package's workflow
    // functions as its options. Re-adding at an existing key keeps that key's position.
    private void addWorkflowSelectProperty(String key, String label, String doc, String value) {
        WorkflowUtil.addWorkflowSelectProperty(nodeBuilder.properties(), key, label, doc, workflowOptions(), value);
    }

    // Walking every module's symbols is not free and a diagram holds many of these nodes, so the
    // package's workflow functions are gathered once per analysis.
    private List<Option> workflowOptions() {
        if (workflowOptions == null) {
            workflowOptions = project == null ? List.of()
                    : WorkflowUtil.workflowFunctionOptions(project.currentPackage());
        }
        return workflowOptions;
    }

    private void populateAgentMetaData(ExpressionNode expressionNode, ClassSymbol classSymbol) {
        Map<String, AiUtils.AgentPropertyValue> agentData = new HashMap<>();
        if (isClassField(expressionNode)) {
            FieldAccessExpressionNode fieldAccess = (FieldAccessExpressionNode) expressionNode;
            Optional<Symbol> fieldSymbol = semanticModel.symbol(fieldAccess.fieldName());
            if (fieldSymbol.isEmpty() || fieldSymbol.get().kind() != SymbolKind.CLASS_FIELD) {
                return;
            }

            // Find the initialization expression for the field
            Optional<AssignmentStatementNode> initAssignment = findFieldInitAssignment(fieldSymbol.get());
            if (initAssignment.isPresent()) {
                Optional<ImplicitNewExpressionNode> newExprOpt = getNewExpr(initAssignment.get().expression());
                if (newExprOpt.isPresent()) {
                    ImplicitNewExpressionNode implicitNewExpr = newExprOpt.get();
                    agentData.put(Property.SCOPE_KEY,
                            new AiUtils.AgentPropertyValue(Property.SERVICE_INIT_SCOPE, Property.ValueType.EXPRESSION));
                    SeparatedNodeList<FunctionArgumentNode> argumentNodes = implicitNewExpr.parenthesizedArgList()
                            .map(ParenthesizedArgList::arguments)
                            .orElse(null);
                    genAgentData(implicitNewExpr, argumentNodes, classSymbol, agentData, true);
                }
            }
        } else {
            Optional<Symbol> symbol = semanticModel.symbol(expressionNode);
            if (symbol.isEmpty() || !(symbol.get() instanceof VariableSymbol variableSymbol)) {
                return;
            }
            Optional<Location> optLocation = variableSymbol.getLocation();
            if (optLocation.isEmpty()) {
                return;
            }
            Document document = CommonUtils.getDocument(project, optLocation.get());
            if (document == null) {
                return;
            }
            Optional<NonTerminalNode> varNodeOpt =
                    CommonUtil.findNode(variableSymbol, document.syntaxTree());
            if (varNodeOpt.isEmpty()) {
                return;
            }
            NonTerminalNode varNode = varNodeOpt.get();
            ExpressionNode initializerExpr = getInitializerFromVariableNode(varNode);
            if (initializerExpr != null) {
                // Determine scope based on variable declaration type
                NonTerminalNode scopeNode = varNode;
                while (scopeNode != null) {
                    if (scopeNode.kind() == SyntaxKind.MODULE_VAR_DECL) {
                        agentData.put(Property.SCOPE_KEY,
                                new AiUtils.AgentPropertyValue(Property.GLOBAL_SCOPE, Property.ValueType.EXPRESSION));
                        break;
                    } else if (scopeNode.kind() == SyntaxKind.LOCAL_VAR_DECL) {
                        agentData.put(Property.SCOPE_KEY,
                                new AiUtils.AgentPropertyValue(Property.LOCAL_SCOPE, Property.ValueType.EXPRESSION));
                        break;
                    }
                    scopeNode = scopeNode.parent();
                }
                Optional<ImplicitNewExpressionNode> newExpressionNodeOpt = getNewExpr(initializerExpr);
                newExpressionNodeOpt.ifPresent(implicitNewExpressionNode -> {
                    SeparatedNodeList<FunctionArgumentNode> argumentNodes = implicitNewExpressionNode
                            .parenthesizedArgList()
                            .map(ParenthesizedArgList::arguments)
                            .orElse(null);
                    genAgentData(implicitNewExpressionNode, argumentNodes, classSymbol, agentData, true);
                });
            }
        }
    }

    private void populateAgentRunMetaData(ExpressionNode expressionNode, ClassSymbol classSymbol) {
        SeparatedNodeList<FunctionArgumentNode> argumentNodes = getInstanceNewExpr(expressionNode)
                .flatMap(ImplicitNewExpressionNode::parenthesizedArgList)
                .map(ParenthesizedArgList::arguments)
                .orElse(null);
        AiUtils.applyAgentRunMetadata(nodeBuilder, classSymbol, argumentNodes, project, this::getModelIconUrl);
    }

    private Optional<ImplicitNewExpressionNode> getInstanceNewExpr(ExpressionNode expressionNode) {
        return getInstanceInitializer(expressionNode).flatMap(this::getNewExpr);
    }

    private Optional<ExpressionNode> getInstanceInitializer(ExpressionNode expressionNode) {
        if (isClassField(expressionNode)) {
            FieldAccessExpressionNode fieldAccess = (FieldAccessExpressionNode) expressionNode;
            Optional<Symbol> fieldSymbol = semanticModel.symbol(fieldAccess.fieldName());
            if (fieldSymbol.isEmpty() || fieldSymbol.get().kind() != SymbolKind.CLASS_FIELD) {
                return Optional.empty();
            }
            return findFieldInitAssignment(fieldSymbol.get()).map(AssignmentStatementNode::expression);
        }
        Optional<Symbol> symbol = semanticModel.symbol(expressionNode);
        if (symbol.isEmpty() || !(symbol.get() instanceof VariableSymbol variableSymbol)) {
            return Optional.empty();
        }
        Optional<Location> optLocation = variableSymbol.getLocation();
        if (optLocation.isEmpty()) {
            return Optional.empty();
        }
        Document document = CommonUtils.getDocument(project, optLocation.get());
        if (document == null) {
            return Optional.empty();
        }
        Optional<NonTerminalNode> varNodeOpt = CommonUtil.findNode(variableSymbol, document.syntaxTree());
        if (varNodeOpt.isEmpty()) {
            return Optional.empty();
        }
        return Optional.ofNullable(getInitializerFromVariableNode(varNodeOpt.get()));
    }

    private static Optional<SeparatedNodeList<FunctionArgumentNode>> getNewExprArguments(ExpressionNode expression) {
        ExpressionNode expr = expression instanceof CheckExpressionNode check ? check.expression() : expression;
        if (expr instanceof ExplicitNewExpressionNode explicitNew) {
            return Optional.of(explicitNew.parenthesizedArgList().arguments());
        }
        return expr instanceof ImplicitNewExpressionNode implicitNew
                ? implicitNew.parenthesizedArgList().map(ParenthesizedArgList::arguments)
                : Optional.empty();
    }

    private ExpressionNode getInitializerFromVariableNode(NonTerminalNode varNode) {
        // Find the actual variable declaration node by traversing up the tree
        NonTerminalNode currentNode = varNode;
        while (currentNode != null) {
            switch (currentNode.kind()) {
                case MODULE_VAR_DECL -> {
                    ModuleVariableDeclarationNode moduleVarDecl = (ModuleVariableDeclarationNode) currentNode;
                    return moduleVarDecl.initializer().orElse(null);
                }
                case LOCAL_VAR_DECL -> {
                    VariableDeclarationNode localVarDecl = (VariableDeclarationNode) currentNode;
                    return localVarDecl.initializer().orElse(null);
                }
                default -> // Continue traversing up to find a variable declaration
                        currentNode = currentNode.parent();
            }
        }
        return null;
    }

    /**
     * Finds the initialization expression for a field by searching through its references. Currently looks for
     * assignments in the init method.
     *
     * @param fieldSymbol The field symbol to find initialization for
     * @return Optional containing the initialization assignment if found, empty otherwise
     */
    private Optional<AssignmentStatementNode> findFieldInitAssignment(Symbol fieldSymbol) {
        // Get all references to this field
        List<Location> references = semanticModel.references(fieldSymbol);

        // Find the assignment in the init method
        for (Location location : references) {
            ModulePartNode modulePartNode = CommonUtils.getDocument(project, location).syntaxTree().rootNode();
            NonTerminalNode node = modulePartNode.findNode(location.textRange());

            // Check if this reference is part of an assignment statement
            if (node.parent() instanceof AssignmentStatementNode assignmentStmt) {
                FunctionDefinitionNode parentFunc = getParentFunction(assignmentStmt);
                if (parentFunc != null && parentFunc.functionName().text().equals("init")) {
                    return Optional.of(assignmentStmt);
                }
            }
        }
        return Optional.empty();
    }

    private void genAgentData(NewExpressionNode newExpressionNode,
                              SeparatedNodeList<FunctionArgumentNode> argumentNodes, ClassSymbol classSymbol,
                              Map<String, AiUtils.AgentPropertyValue> agentData, boolean includeCallProperties) {
        if (argumentNodes == null) {
            return;
        }
        ExpressionNode toolsArg = null;
        ExpressionNode modelArg = null;
        ExpressionNode systemPromptArg = null;
        ExpressionNode memory = null;
        ExpressionNode skillsArg = null;
        Map<String, Object> agentInfo = new HashMap<>();

        for (FunctionArgumentNode arg : argumentNodes) {
            if (arg instanceof NamedArgumentNode namedArgumentNode) {
                String argumentName = namedArgumentNode.argumentName().name().text();
                switch (argumentName) {
                    case FIELD_TOOLS -> toolsArg = namedArgumentNode.expression();
                    case FIELD_MODEL -> modelArg = namedArgumentNode.expression();
                    case FIELD_SYSTEM_PROMPT -> systemPromptArg = namedArgumentNode.expression();
                    case FIELD_MEMORY -> memory = namedArgumentNode.expression();
                    case AgentSkills.FIELD_SKILLS -> skillsArg = namedArgumentNode.expression();
                    default -> {
                    }
                }
                agentData.put(argumentName,
                        new AiUtils.AgentPropertyValue(namedArgumentNode.expression().toString().trim(),
                                Property.ValueType.EXPRESSION));
            } else if (arg instanceof PositionalArgumentNode positionalArg) {
                ExpressionNode expression = positionalArg.expression();
                if (expression instanceof MappingConstructorExpressionNode mappingCtr) {
                    SeparatedNodeList<MappingFieldNode> fields = mappingCtr.fields();
                    for (MappingFieldNode field : fields) {
                        if (!(field instanceof SpecificFieldNode specificField)) {
                            continue;
                        }
                        Optional<ExpressionNode> valueExprOpt = specificField.valueExpr();
                        if (valueExprOpt.isEmpty()) {
                            continue;
                        }
                        String fieldName = fieldNameText(specificField);
                        ExpressionNode valueExpr = valueExprOpt.get();
                        switch (fieldName) {
                            case FIELD_TOOLS -> toolsArg = valueExpr;
                            case FIELD_MODEL -> modelArg = valueExpr;
                            case FIELD_SYSTEM_PROMPT -> systemPromptArg = valueExpr;
                            case FIELD_MEMORY -> memory = valueExpr;
                            case AgentSkills.FIELD_SKILLS -> skillsArg = valueExpr;
                            default -> {
                            }
                        }
                        agentData.put(fieldName,
                                new AiUtils.AgentPropertyValue(valueExpr.toString().trim(),
                                        Property.ValueType.EXPRESSION));
                    }
                }
            }
        }

        if (toolsArg != null && toolsArg.kind() == SyntaxKind.LIST_CONSTRUCTOR) {
            List<ToolData> toolsData = new ArrayList<>();
            for (Node element : ((ListConstructorExpressionNode) toolsArg).expressions()) {
                if (element instanceof FieldAccessExpressionNode fieldAccess) {
                    if (!(fieldAccess.fieldName() instanceof SimpleNameReferenceNode fieldName)) {
                        continue;
                    }
                    String toolName = fieldName.name().text();
                    Optional<String> mcpClassName = resolveMcpToolKitClassName(fieldAccess);
                    if (mcpClassName.isPresent()) {
                        Optional<TypeSymbol> toolKitType = mcpToolKitType(fieldAccess);
                        toolsData.add(new ToolData(toolName, mcpToolKitIcon(toolKitType), "", MCP_SERVER,
                                false, mcpClassName.get(), mcpToolKitLabel(toolKitType)));
                        continue;
                    }
                    if (isA2aToolKit(fieldAccess)) {
                        toolsData.add(new ToolData(toolName, "", "", A2A_AGENT, false, null, null));
                        continue;
                    }
                    MethodSymbol method = resolveToolMethod(fieldAccess, toolName).orElse(null);
                    String icon = method == null ? "" : AiUtils.getToolDisplayIcon(method);
                    String type = method != null && isAgentDelegationTool(method) ? AGENT_TOOL_TYPE : null;
                    String description = method == null ? "" : method.documentation()
                            .flatMap(Documentation::description)
                            .orElse("");
                    boolean requiresApproval = method != null
                            && AiUtils.readRequiresApproval(method, project);
                    toolsData.add(new ToolData(toolName, icon, description, type, requiresApproval, null, null));
                } else if (element instanceof SimpleNameReferenceNode nameRef) {
                    String toolName = nameRef.name().text();
                    Symbol symbol = semanticModel.symbol(element).orElse(null);
                    Optional<String> mcpClassName = resolveMcpToolKitClassName(nameRef);
                    if (mcpClassName.isPresent()) {
                        Optional<TypeSymbol> toolKitType = mcpToolKitType(nameRef);
                        toolsData.add(new ToolData(toolName, mcpToolKitIcon(toolKitType), getToolDescription(""),
                                MCP_SERVER, false, mcpClassName.get(), mcpToolKitLabel(toolKitType)));
                    } else if (isA2aToolKit(nameRef)) {
                        toolsData.add(new ToolData(toolName, "", "", A2A_AGENT, false, null, null));
                    } else {
                        String type = symbol instanceof FunctionSymbol function && isAgentDelegationTool(function)
                                ? AGENT_TOOL_TYPE : null;
                        boolean requiresApproval = symbol != null
                                && AiUtils.readRequiresApproval(symbol, project);
                        toolsData.add(new ToolData(toolName, getIcon(toolName), getToolDescription(toolName), type,
                                requiresApproval, null, null));
                    }
                } else if (element instanceof QualifiedNameReferenceNode qualifiedRef) {
                    toolsData.add(importedToolData(qualifiedRef));
                }
            }
            agentInfo.put(AiUtils.AGENT_TOOLS_KEY, toolsData);
        }

        // Absent when the agent's ai module has no skills, so the designer offers none.
        if (AgentSkills.isSupported(classSymbol)) {
            agentInfo.put(AiUtils.AGENT_SKILLS_KEY, AgentSkills.read(skillsArg, semanticModel));
            if (AgentSkills.isReadOnly(skillsArg)) {
                agentInfo.put(AiUtils.AGENT_SKILLS_READ_ONLY_KEY, true);
            }
        }

        if (systemPromptArg != null && systemPromptArg.kind() == SyntaxKind.MAPPING_CONSTRUCTOR) {
            parseSystemPromptFields((MappingConstructorExpressionNode) systemPromptArg, agentData);

            Map<String, String> systemPrompt = new HashMap<>();
            for (String field : List.of("role", "instructions")) {
                AiUtils.AgentPropertyValue value = agentData.get(field);
                if (value != null) {
                    systemPrompt.put(field, value.value());
                }
            }
            if (!systemPrompt.isEmpty()) {
                agentInfo.put(AiUtils.AGENT_SYSTEM_PROMPT_KEY, systemPrompt);
            }
        }

        MemoryManagerData memoryData = memory == null ? defaultMemoryData(classSymbol) : getMemoryData(memory);
        if (memoryData != null) {
            AiUtils.addPresentationMetadata(agentInfo, AiUtils.MEMORY_METADATA_KEY, memoryData);
        }

        if (modelArg != null) {
            ModelData modelUrl = getModelIconUrl(modelArg);
            if (modelUrl != null) {
                AiUtils.addPresentationMetadata(agentInfo, AiUtils.MODEL_PROVIDER_METADATA_KEY, modelUrl);
            }
        }
        AiUtils.addAgentMetadata(nodeBuilder, agentInfo);

        if (!includeCallProperties) {
            AgentCallBuilder.setAdditionalAgentProperties(nodeBuilder, agentData, false);
            return;
        }

        // Find the agent variable declaration to get the correct line range and source code
        NonTerminalNode statementNode = newExpressionNode.parent();
        while (statementNode != null && statementNode.kind() != SyntaxKind.LOCAL_VAR_DECL &&
                statementNode.kind() != SyntaxKind.MODULE_VAR_DECL &&
                statementNode.kind() != SyntaxKind.ASSIGNMENT_STATEMENT) {
            statementNode = statementNode.parent();
        }

        // Create agent codedata using the agent variable declaration
        Optional<ModuleID> moduleId = classSymbol.getModule().map(ModuleSymbol::id);
        Codedata codedata = new Codedata.Builder<>(null)
                .node(NodeKind.AGENT)
                .lineRange(statementNode != null ? statementNode.lineRange() : newExpressionNode.lineRange())
                .object(Constants.Ai.AGENT_TYPE_NAME)
                .org(moduleId.map(ModuleID::orgName).orElse(""))
                .module(moduleId.map(ModuleID::moduleName).orElse(""))
                .packageName(moduleId.map(ModuleID::packageName).orElse(""))
                .symbol(Constants.Ai.AGENT_SYMBOL_NAME)
                .sourceCode(statementNode != null ? statementNode.toSourceCode().strip() :
                        newExpressionNode.toSourceCode().strip())
                .version(moduleId.map(ModuleID::version).orElse(""))
                .isNew(false)
                .data(Property.SCOPE_KEY, agentData.get(Property.SCOPE_KEY).value())
                .build();

        Path agentFilePath =
                FileSystemUtils.resolveFilePathFromLineRange(codedata.lineRange(), project.sourceRoot());

        NodeBuilder.TemplateContext context =
                new NodeBuilder.TemplateContext(workspaceManager, agentFilePath,
                        statementNode != null ? statementNode.lineRange().startLine() :
                                newExpressionNode.lineRange().startLine(), codedata, null);

        AgentCallBuilder.setAgentProperties(nodeBuilder, context, agentData);
        AgentCallBuilder.setAdditionalAgentProperties(nodeBuilder, agentData);

        nodeBuilder.codedata().addData(Constants.Ai.AGENT_CODEDATA, codedata);
    }

    private void parseSystemPromptFields(MappingConstructorExpressionNode mappingCtr,
                                         Map<String, AiUtils.AgentPropertyValue> agentData) {
        for (MappingFieldNode field : mappingCtr.fields()) {
            if (field.kind() != SyntaxKind.SPECIFIC_FIELD) {
                continue;
            }
            SpecificFieldNode specificFieldNode = (SpecificFieldNode) field;
            Optional<ExpressionNode> valueExprOpt = specificFieldNode.valueExpr();
            if (valueExprOpt.isEmpty()) {
                continue;
            }
            ExpressionNode valueExpr = valueExprOpt.get();
            String value;
            Property.ValueType selectedType;
            if (valueExpr.kind() == SyntaxKind.STRING_TEMPLATE_EXPRESSION) {
                TemplateExpressionNode templateExpr = (TemplateExpressionNode) valueExpr;
                value = templateExpr.content().stream()
                        .map(Node::toString)
                        .collect(Collectors.joining());
                value = AiUtils.restoreBackticksFromStringTemplate(value);
                selectedType = Property.ValueType.PROMPT;
            } else {
                value = valueExpr.toString().trim();
                selectedType = Property.ValueType.EXPRESSION;
            }
            agentData.put(fieldNameText(specificFieldNode),
                    new AiUtils.AgentPropertyValue(value, selectedType));
        }
    }

    private boolean isWorkflowOperation(FunctionSymbol functionSymbol, String operationName) {
        String functionName = functionSymbol.getName().orElse("");
        return operationName.equals(functionName) && isWorkflowModule(functionSymbol.getModule());
    }

    private boolean isWorkflowCtxOperation(RemoteMethodCallActionNode remoteMethodCallActionNode,
                                           ClassSymbol classSymbol, String operationName) {
        String methodName = remoteMethodCallActionNode.methodName().name().text();
        return methodName.equals(operationName) && isWorkflowContextClass(classSymbol);
    }

    // The workflow module's own `workflow:Context`, as opposed to any connector client that happens
    // to expose a remote method with a name this analyzer looks for.
    private boolean isWorkflowContextClass(ClassSymbol classSymbol) {
        return CONTEXT_CLASS_NAME.equals(classSymbol.getName().orElse(""))
                && isWorkflowModule(classSymbol.getModule());
    }

    /**
     * Handles a {@code ctx->awaitHumanTask(...)} call when the semantic model cannot resolve the method
     * symbol (e.g., when the installed workflow library version predates {@code awaitHumanTask}).
     * Falls back to method-name + class-symbol detection so the node is still classified as HUMAN_TASK.
     *
     * @return {@code true} if the node was handled as HUMAN_TASK, {@code false} otherwise
     */
    private boolean tryHandleUnresolvedCallHumanTask(RemoteMethodCallActionNode callNode) {
        if (!CALL_HUMAN_TASK_METHOD_NAME.equals(callNode.methodName().name().text())) {
            return false;
        }
        Optional<ClassSymbol> optClassSymbol = getClassSymbol(callNode.expression());
        if (optClassSymbol.isEmpty()) {
            return false;
        }
        ClassSymbol classSymbol = optClassSymbol.get();
        if (!classSymbol.getName().orElse("").equals(CONTEXT_CLASS_NAME)
                || !isWorkflowModule(classSymbol.getModule())) {
            return false;
        }
        startNode(NodeKind.HUMAN_TASK, callNode.expression().parent());
        nodeBuilder.metadata()
                .label(HUMAN_TASK_LABEL)
                .description(HUMAN_TASK_DESCRIPTION)
                .stepOut()
                .codedata()
                .nodeInfo(callNode)
                .org(WORKFLOW_ORG)
                .module(WORKFLOW_MODULE)
                .object(CONTEXT_CLASS_NAME)
                .symbol(CALL_HUMAN_TASK_METHOD_NAME);
        populateHumanTaskProperties(callNode);
        // Set checkError from the parent node kind since setFunctionProperties was skipped.
        SyntaxKind parentKind = callNode.parent().kind();
        boolean hasCheck = parentKind == SyntaxKind.CHECK_ACTION
                || parentKind == SyntaxKind.CHECK_EXPRESSION;
        nodeBuilder.properties().checkError(hasCheck);
        return true;
    }

    /**
     * Populates node properties for a {@code ctx.sleep(...)} call.
     * Sets the full workflow codedata (org/module/object/symbol) and reads the duration
     * argument via the function symbol so the node round-trips as NodeKind.SLEEP.
     */
    private void populateSleepNodeProperties(MethodCallExpressionNode callNode, FunctionSymbol functionSymbol) {
        FunctionDataBuilder functionDataBuilder = new FunctionDataBuilder()
                .name(SLEEP_METHOD_NAME)
                .functionSymbol(functionSymbol)
                .semanticModel(semanticModel)
                .userModuleInfo(moduleInfo);
        FunctionData functionData = functionDataBuilder.build();

        nodeBuilder
                .symbolInfo(functionSymbol)
                .metadata()
                    .label(SLEEP_LABEL)
                    .description(SLEEP_DESCRIPTION)
                    .stepOut()
                .codedata()
                    .node(NodeKind.SLEEP)
                    .org(WORKFLOW_ORG)
                    .module(WORKFLOW_MODULE)
                    .object(CONTEXT_CLASS_NAME)
                    .symbol(SLEEP_METHOD_NAME);

        processFunctionSymbol(callNode, callNode.arguments(), functionSymbol, functionData);
        // The step id arrives from the signature as a plain parameter, while the template puts it
        // with the advanced configurations. Re-reading a sleep has to render the same form.
        WorkflowUtil.markStepIdAdvanced(nodeBuilder.properties().build());

        SyntaxKind parentKind = callNode.parent().kind();
        boolean hasCheck = parentKind == SyntaxKind.CHECK_ACTION
                || parentKind == SyntaxKind.CHECK_EXPRESSION;
        nodeBuilder.properties().checkError(hasCheck);
    }

    /**
     * Populates node properties for a context utility function call such as
     * {@code ctx.currentTime()}, so it reads back as the node the palette writes. The variable
     * name is set here, which keeps the generic type/variable handling away from a form that has
     * only a name.
     */
    private void populateContextFunctionProperties(MethodCallExpressionNode callNode,
                                                   WorkflowContextFunctionBuilder.FunctionSpec spec) {
        nodeBuilder
                .metadata()
                    .label(spec.label())
                    .description(spec.description())
                    .stepOut()
                .codedata()
                    .node(spec.kind())
                    .org(WORKFLOW_ORG)
                    .module(WORKFLOW_MODULE)
                    .object(CONTEXT_CLASS_NAME)
                    .symbol(spec.methodName());

        AssignmentStatementNode assignment = this.typedBindingPatternNode == null
                ? enclosingAssignment(callNode) : null;
        WorkflowContextFunctionBuilder.addVariableProperty(nodeBuilder, assignment == null
                ? this.typedBindingPatternNode.bindingPattern().toSourceCode().strip()
                : CommonUtils.getVariableName(assignment.varRef()));
        if (assignment != null) {
            WorkflowContextFunctionBuilder.addAssignmentProperty(nodeBuilder);
        }

        if (spec.takesTaskName()) {
            ExpressionNode taskName = callNode.arguments().isEmpty() ? null
                    : argumentExpression(callNode.arguments().get(0));
            boolean literal = taskName != null && taskName.kind() == SyntaxKind.STRING_LITERAL;
            String value = taskName == null ? ""
                    : (literal ? WorkflowUtil.stringLiteralText(taskName.toSourceCode().trim())
                            : taskName.toSourceCode().trim());
            WorkflowContextFunctionBuilder.addTaskNameProperty(nodeBuilder, value, taskName != null && !literal);
        }
    }

    // The assignment a call is the right-hand side of, or null when it is not in one. The walk
    // stops at the enclosing statement so a call nested in something else is not claimed.
    private static AssignmentStatementNode enclosingAssignment(MethodCallExpressionNode callNode) {
        for (Node parent = callNode.parent(); parent != null; parent = parent.parent()) {
            if (parent instanceof AssignmentStatementNode assignment) {
                return assignment;
            }
            if (parent instanceof StatementNode) {
                return null;
            }
        }
        return null;
    }

    // `check` and `checkpanic` both read as Check Error on: neither hands the error to the binding. The
    // node's checkpanic flag tells the builders which keyword to write back, so a re-save keeps it.
    private static boolean isCheckedAgentCall(Node callNode) {
        return callNode.parent() instanceof CheckExpressionNode;
    }

    // The expression a call argument carries, whichever way it was written.
    private static ExpressionNode argumentExpression(FunctionArgumentNode argument) {
        if (argument instanceof PositionalArgumentNode positional) {
            return positional.expression();
        }
        return argument instanceof NamedArgumentNode named ? named.expression() : null;
    }

    // Object-model durable agent: builds the node for `<agentVar>.run(...)` and renders the
    // agent's DECLARATION (module-level `final workflow:DurableAgent x = check new ({...})`)
    // as the agent box — role/instructions/model and the capability circles all come from the
    // constructor config literal, since the object model has no imperative register statements.
    private void populateDurableAgentObjectRun(MethodCallExpressionNode callNode, ExpressionNode expressionNode,
                                               FunctionSymbol functionSymbol, String functionName) {
        String agentVarName = expressionNode.toSourceCode().trim();
        nodeBuilder
                .symbolInfo(functionSymbol)
                .metadata()
                    .label(RUN_DURABLE_AGENT_LABEL)
                    .description(RUN_DURABLE_AGENT_DESCRIPTION)
                    .stepOut()
                .codedata()
                    .node(NodeKind.DURABLE_AGENT_RUN)
                    .org(WORKFLOW_ORG)
                    .module(WORKFLOW_MODULE)
                    .object(Constants.Workflow.DURABLE_AGENT_OBJECT_CLASS_NAME)
                    .parentSymbol(agentVarName)
                    .symbol(functionName);

        nodeBuilder.metadata().addData("agentName", agentVarName);
        nodeBuilder.metadata().addData("agentBox", true);
        populateAgentDeclarationMetadata(expressionNode);

        // From a caller's flow this node's form is the run call's own, so it needs the arguments
        // the call was written with — otherwise the query and input open blank and a save drops
        // them. The same omission left the send and result forms empty.
        SeparatedNodeList<FunctionArgumentNode> runArguments = callNode.arguments();
        addAgentCallProperty(DurableAgentStartBuilder.QUERY_KEY, "Query",
                "The initial user query for the agent", agentArgumentSource(runArguments, 0, AGENT_RUN_QUERY_PARAM));
        addAgentCallProperty(DurableAgentStartBuilder.INPUT_KEY, "Input",
                "The structured input the run was given", agentArgumentSource(runArguments, 1, AGENT_RUN_INPUT_PARAM));

        nodeBuilder.properties().checkError(isCheckedAgentCall(callNode));
    }

    // Object-model durable agent: builds the node for `<agentVar>.runWithId(...)`. The properties
    // are keyed as DurableAgentRunWithIdBuilder keys them, so an existing statement opens its form
    // with its own agent, id, query, input and policies, and a save writes them back unchanged.
    private void populateDurableAgentObjectRunWithId(MethodCallExpressionNode callNode, ExpressionNode agentRef,
                                                     FunctionSymbol functionSymbol) {
        String agentVarName = agentRef.toSourceCode().trim();
        nodeBuilder
                .symbolInfo(functionSymbol)
                .metadata()
                    .label(Constants.Workflow.AGENT_RUN_WITH_ID_LABEL)
                    .description(Constants.Workflow.AGENT_RUN_WITH_ID_DESCRIPTION)
                    .stepOut()
                .codedata()
                    .node(NodeKind.DURABLE_AGENT_RUN_WITH_ID)
                    .org(WORKFLOW_ORG)
                    .module(WORKFLOW_MODULE)
                    .object(Constants.Workflow.DURABLE_AGENT_OBJECT_CLASS_NAME)
                    .parentSymbol(agentVarName)
                    .symbol(Constants.Workflow.AGENT_RUN_WITH_ID_METHOD_NAME);
        // Drawn as the same agent box a `run` call is, with the same agent details and the same way to
        // open the agent. The agent's own fields stay out of this node's properties: its form is the
        // call's arguments.
        nodeBuilder.metadata().addData("agentName", agentVarName);
        nodeBuilder.metadata().addData("agentBox", true);
        agentVariableNode(agentRef).ifPresent(varNode -> populateAgentDeclarationMetadata(varNode, false));

        SeparatedNodeList<FunctionArgumentNode> arguments = callNode.arguments();
        addAgentCallProperty(DurableAgentStartBuilder.AGENT_KEY, DurableAgentStartBuilder.AGENT_LABEL,
                DurableAgentStartBuilder.AGENT_DOC, agentVarName);
        addAgentCallProperty(DurableAgentRunWithIdBuilder.INSTANCE_ID_KEY,
                DurableAgentRunWithIdBuilder.INSTANCE_ID_LABEL, DurableAgentRunWithIdBuilder.INSTANCE_ID_DOC,
                agentArgumentSource(arguments, 0, AGENT_INSTANCE_ID_PARAM));
        addAgentCallProperty(DurableAgentStartBuilder.QUERY_KEY, DurableAgentStartBuilder.QUERY_LABEL,
                DurableAgentStartBuilder.QUERY_DOC, agentArgumentSource(arguments, 1, AGENT_RUN_QUERY_PARAM));
        addAgentCallProperty(DurableAgentStartBuilder.INPUT_KEY, DurableAgentStartBuilder.INPUT_LABEL,
                DurableAgentStartBuilder.INPUT_DOC, agentArgumentSource(arguments, 2, AGENT_RUN_INPUT_PARAM));
        // The policies follow the input, positionally or by name. Their dropdowns list the policies
        // as string literals, so a policy written as the module's constant (`workflow:USE_EXISTING`)
        // is read as the literal it stands for, or the dropdown would not find it among its options.
        List<String> policies = DurableAgentRunWithIdBuilder.POLICY_KEYS;
        for (int i = 0; i < policies.size(); i++) {
            String policy = policies.get(i);
            argumentExpression(arguments, AGENT_RUN_WITH_ID_FIRST_POLICY_INDEX + i, policy)
                    .map(this::policyLiteral)
                    .ifPresent(value -> addAgentCallProperty(policy, policyLabel(policy), policyDoc(policy), value));
        }
        Map<String, Property> properties = nodeBuilder.properties().build();
        for (String policy : policies) {
            Property property = properties.get(policy);
            if (property != null) {
                properties.put(policy, Property.Builder.copyFrom(property).advanced(true).build());
            }
        }

        nodeBuilder.properties().checkError(isCheckedAgentCall(callNode));
    }

    private static String policyLabel(String policy) {
        return DurableAgentRunWithIdBuilder.IF_RUNNING_KEY.equals(policy)
                ? DurableAgentRunWithIdBuilder.IF_RUNNING_LABEL : DurableAgentRunWithIdBuilder.IF_CLOSED_LABEL;
    }

    private static String policyDoc(String policy) {
        return DurableAgentRunWithIdBuilder.IF_RUNNING_KEY.equals(policy)
                ? DurableAgentRunWithIdBuilder.IF_RUNNING_DOC : DurableAgentRunWithIdBuilder.IF_CLOSED_DOC;
    }

    // A policy argument as the string literal its dropdown offers, when it names one of the
    // module's string constants; otherwise its own source.
    private String policyLiteral(ExpressionNode expression) {
        Optional<Symbol> symbol = semanticModel.symbol(expression);
        if (symbol.isPresent() && symbol.get() instanceof ConstantSymbol constant) {
            Object value = constant.constValue();
            if (value instanceof ConstantValue constantValue) {
                value = constantValue.value();
            }
            if (value instanceof String text) {
                return "\"" + text + "\"";
            }
        }
        return expression.toSourceCode().trim();
    }

    /**
     * Titles a child workflow statement after what it does, with the target workflow as its second
     * line. Does nothing for any other remote call.
     *
     * @param callNode     the {@code ctx->...} call being analyzed
     * @param methodName   the context method invoked
     */
    private void applyChildWorkflowMetadata(NonTerminalNode callNode, String methodName) {
        String label = switch (methodName) {
            case Constants.Workflow.RUN_CHILD_WORKFLOW_METHOD_NAME ->
                    Constants.Workflow.RUN_CHILD_WORKFLOW_LABEL;
            case Constants.Workflow.CALL_CHILD_WORKFLOW_METHOD_NAME ->
                    Constants.Workflow.CALL_CHILD_WORKFLOW_LABEL;
            case Constants.Workflow.WAIT_CHILD_WORKFLOW_METHOD_NAME ->
                    Constants.Workflow.WAIT_CHILD_WORKFLOW_LABEL;
            case Constants.Workflow.SEND_DATA_CHILD_WORKFLOW_METHOD_NAME ->
                    Constants.Workflow.SEND_DATA_CHILD_WORKFLOW_LABEL;
            default -> null;
        };
        if (label == null) {
            return;
        }
        nodeBuilder.metadata().label(label);
        String target = callNode instanceof RemoteMethodCallActionNode remoteCall
                ? argumentExpression(remoteCall.arguments(), 0, CHILD_WORKFLOW_PARAM)
                        .map(expression -> expression.toSourceCode().trim()).orElse(null)
                : null;
        if (target == null || target.isEmpty()) {
            return;
        }
        // run/call name the workflow directly. The wait and the send are given the handle the run
        // returned, so the handle is followed back to that run and the workflow it started is
        // named instead — a bare handle variable says nothing about which workflow is involved.
        boolean takesHandle = Constants.Workflow.WAIT_CHILD_WORKFLOW_METHOD_NAME.equals(methodName)
                || Constants.Workflow.SEND_DATA_CHILD_WORKFLOW_METHOD_NAME.equals(methodName);
        if (takesHandle) {
            String startedWorkflow = findChildWorkflowForHandle(callNode, target);
            if (startedWorkflow != null && !startedWorkflow.isEmpty()) {
                target = startedWorkflow;
            }
        }
        nodeBuilder.metadata().description(target);
    }

    /**
     * Turns a durable agent call's arguments into the properties its form edits, keyed as the
     * matching builder keys them so an existing statement opens with its own values.
     */
    private void populateDurableAgentCallArguments(MethodCallExpressionNode callNode, NodeKind nodeKind,
                                                   boolean waits, String dataEventName) {
        SeparatedNodeList<FunctionArgumentNode> arguments = callNode.arguments();
        // Every one of these methods takes the instance to act on first.
        addAgentCallProperty(DurableAgentUpdateBuilder.AGENT_ID_KEY, "Instance Id",
                "The running agent's instance ID", agentArgumentSource(arguments, 0, AGENT_INSTANCE_ID_PARAM));
        switch (nodeKind) {
            case DURABLE_AGENT_UPDATE -> {
                // The argument's own source, not the unquoted name: a literal keeps its escapes
                // verbatim, and a channel the form cannot represent as a literal is still shown
                // instead of opening the field blank and writing that blank back on save.
                addAgentCallProperty(DurableAgentUpdateBuilder.EVENT_NAME_KEY, "Data Event",
                        "The channel the payload is sent on",
                                agentArgumentSource(arguments, 1, AGENT_EVENT_NAME_PARAM));
                addAgentCallProperty(DurableAgentUpdateBuilder.DATA_KEY, "Data",
                        "The payload sent on the channel", agentArgumentSource(arguments, 2, AGENT_DATA_PARAM));
            }
            case DURABLE_AGENT_DATA_RESULT -> {
                addAgentCallProperty(DurableAgentDataResultBuilder.TOKEN_KEY, "Correlation Token",
                        "The correlation token the send returned",
                                agentArgumentSource(arguments, 1, AGENT_TOKEN_PARAM));
                addAgentCallFlag(DurableAgentDataResultBuilder.WAIT_KEY, "Wait For Answer", waits);
            }
            default -> addAgentCallFlag(DurableAgentResultBuilder.WAIT_KEY, "Wait For Result", waits);
        }
    }

    private void addAgentCallProperty(String key, String label, String doc, String value) {
        addAgentCallProperty(key, label, doc, value, null);
    }

    // A declared configuration field keeps the template's type, so a value is checked against it.
    private void addAgentConfigProperty(String key, String label, String doc, String value) {
        addAgentCallProperty(key, label, doc, value, DurableAgentRunBuilder.CONFIGURATION_TYPES.get(key));
    }

    private void addAgentCallProperty(String key, String label, String doc, String value, String ballerinaType) {
        if (value == null || value.isEmpty()) {
            return;
        }
        nodeBuilder.properties().custom()
                .metadata()
                    .label(label)
                    .description(doc)
                    .stepOut()
                .type(Property.ValueType.EXPRESSION, ballerinaType)
                .value(value)
                .editable(true)
                .stepOut()
                .addProperty(key);
    }

    // The waiting and non-waiting reads differ only by which method was called, so the flag is
    // derived from that rather than from an argument.
    private void addAgentCallFlag(String key, String label, boolean value) {
        nodeBuilder.properties().custom()
                .metadata()
                    .label(label)
                    .stepOut()
                .type(Property.ValueType.FLAG)
                .value(String.valueOf(value))
                .editable(true)
                .stepOut()
                .addProperty(key);
    }

    // The source text of an agent call argument, accepting both the positional and the named
    // form — a call site written `agent.sendData(instanceId = id, ...)` must not open blank.
    private static String agentArgumentSource(SeparatedNodeList<FunctionArgumentNode> arguments,
                                              int index, String namedArgName) {
        return argumentExpression(arguments, index, namedArgName)
                .map(expression -> expression.toSourceCode().trim())
                .orElse(null);
    }

    /**
     * The node kind for a durable agent's driving method, or null when the method is not one of
     * them. {@code run} is excluded — it renders the agent box and is handled on its own.
     */
    private static NodeKind durableAgentCallKind(String methodName) {
        return switch (methodName) {
            case Constants.Workflow.AGENT_SEND_DATA_METHOD_NAME -> NodeKind.DURABLE_AGENT_UPDATE;
            case Constants.Workflow.AGENT_WAIT_DATA_RESULT_METHOD_NAME,
                 Constants.Workflow.AGENT_GET_DATA_RESULT_METHOD_NAME -> NodeKind.DURABLE_AGENT_DATA_RESULT;
            case Constants.Workflow.AGENT_WAIT_RESULT_METHOD_NAME,
                 Constants.Workflow.AGENT_GET_RESULT_METHOD_NAME -> NodeKind.DURABLE_AGENT_RESULT;
            default -> null;
        };
    }

    /**
     * Attaches what the send/wait/result widgets render for a durable agent call: the label, the
     * agent variable the call drives (drawn as the dashed agent box), and — for a data event —
     * the channel name, so the node reads "Send to &lt;event&gt;" / "Wait for &lt;event&gt;" the
     * way the equivalent workflow nodes do.
     */
    private void populateDurableAgentObjectCall(MethodCallExpressionNode callNode, ExpressionNode agentRef,
                                                FunctionSymbol functionSymbol, String methodName,
                                                NodeKind nodeKind) {
        String agentVarName = agentRef.toSourceCode().trim();
        boolean waits = Constants.Workflow.AGENT_WAIT_DATA_RESULT_METHOD_NAME.equals(methodName)
                || Constants.Workflow.AGENT_WAIT_RESULT_METHOD_NAME.equals(methodName);
        String label = switch (nodeKind) {
            case DURABLE_AGENT_UPDATE -> Constants.Workflow.AGENT_SEND_DATA_LABEL;
            case DURABLE_AGENT_DATA_RESULT -> waits ? Constants.Workflow.AGENT_WAIT_DATA_RESULT_LABEL
                    : Constants.Workflow.AGENT_DATA_RESULT_LABEL;
            default -> waits ? Constants.Workflow.AGENT_WAIT_RESULT_LABEL
                    : Constants.Workflow.AGENT_RESULT_LABEL;
        };
        String description = switch (nodeKind) {
            case DURABLE_AGENT_UPDATE -> Constants.Workflow.AGENT_SEND_DATA_DESCRIPTION;
            case DURABLE_AGENT_DATA_RESULT -> Constants.Workflow.AGENT_DATA_RESULT_DESCRIPTION;
            default -> Constants.Workflow.AGENT_RESULT_DESCRIPTION;
        };

        nodeBuilder
                .symbolInfo(functionSymbol)
                .metadata()
                    .label(label)
                    .description(description)
                    .stepOut()
                .codedata()
                    .node(nodeKind)
                    .org(WORKFLOW_ORG)
                    .module(WORKFLOW_MODULE)
                    .object(Constants.Workflow.DURABLE_AGENT_OBJECT_CLASS_NAME)
                    .parentSymbol(agentVarName)
                    .symbol(methodName);

        // The widgets key the dashed target box on the agent name, and the wait affordance on
        // whether the call suspends the caller.
        nodeBuilder.metadata().addData("agentName", agentVarName);
        nodeBuilder.metadata().addData("waits", waits);

        String dataEventName = resolveDurableAgentDataEventName(callNode, nodeKind);
        if (dataEventName != null) {
            nodeBuilder.metadata().addData("dataName", dataEventName);
        }

        // The call's arguments are what the form edits. Without them the form opened with its
        // instance ID, payload and correlation token blank even though the statement supplied all
        // three, and saving would have written those blanks back.
        populateDurableAgentCallArguments(callNode, nodeKind, waits, dataEventName);

        nodeBuilder.properties().checkError(isCheckedAgentCall(callNode));
    }

    /**
     * The data-event channel a durable agent call concerns.
     *
     * <p>{@code sendData} names the channel directly. The result reads do not — they take the
     * correlation token the send returned — so the channel is recovered by following that token
     * back to the {@code sendData} call that produced it, which is what lets the wait node say
     * what it is waiting for. Returns null when the channel is not a literal, or the token does
     * not trace back to a send in this function.
     */
    private String resolveDurableAgentDataEventName(MethodCallExpressionNode callNode, NodeKind nodeKind) {
        SeparatedNodeList<FunctionArgumentNode> arguments = callNode.arguments();
        if (nodeKind == NodeKind.DURABLE_AGENT_UPDATE) {
            // sendData(instanceId, "<event>", data) — the channel may also be named.
            return argumentExpression(arguments, 1, AGENT_EVENT_NAME_PARAM)
                    .map(CodeAnalyzer::stringLiteralValue)
                    .orElse(null);
        }
        if (nodeKind != NodeKind.DURABLE_AGENT_DATA_RESULT) {
            return null;
        }
        String tokenName = argumentExpression(arguments, 1, AGENT_TOKEN_PARAM)
                .map(expression -> expression.toSourceCode().trim())
                .orElse(null);
        if (tokenName == null || tokenName.isEmpty()) {
            return null;
        }
        return findSendDataEventForToken(callNode, tokenName);
    }

    // Walks the enclosing function for `<...> <tokenName> = <agent>.sendData(id, "<event>", ...)`
    // and returns that event name.
    private String findSendDataEventForToken(NonTerminalNode fromNode, String tokenName) {
        NonTerminalNode scope = enclosingCallableScope(fromNode);
        if (scope == null) {
            return null;
        }
        DurableAgentSendDataFinder finder = new DurableAgentSendDataFinder(tokenName);
        scope.accept(finder);
        return finder.eventName();
    }

    // The callable a statement belongs to — the search space for the declaration that produced a
    // token or a handle the statement was given.
    private static NonTerminalNode enclosingCallableScope(NonTerminalNode fromNode) {
        NonTerminalNode scope = fromNode;
        while (scope != null && scope.kind() != SyntaxKind.FUNCTION_DEFINITION
                && scope.kind() != SyntaxKind.RESOURCE_ACCESSOR_DEFINITION
                && scope.kind() != SyntaxKind.OBJECT_METHOD_DEFINITION) {
            scope = scope.parent();
        }
        return scope;
    }

    /**
     * The child workflow a run handle came from, so a wait or a send names the workflow it
     * concerns instead of the handle variable. Returns null when the handle does not trace back to
     * a run/call in this callable.
     */
    private String findChildWorkflowForHandle(NonTerminalNode fromNode, String handleName) {
        NonTerminalNode scope = enclosingCallableScope(fromNode);
        if (scope == null) {
            return null;
        }
        ChildWorkflowHandleFinder finder = new ChildWorkflowHandleFinder(handleName);
        scope.accept(finder);
        return finder.workflowName();
    }

    /**
     * Finds the {@code runChildWorkflow}/{@code callChildWorkflow} whose handle was bound to a
     * given variable, so a later wait or send can name the workflow that handle belongs to.
     */
    private static class ChildWorkflowHandleFinder extends NodeVisitor {

        private final String handleName;
        private String workflowName;

        ChildWorkflowHandleFinder(String handleName) {
            this.handleName = handleName;
        }

        String workflowName() {
            return workflowName;
        }

        @Override
        public void visit(VariableDeclarationNode variableDeclarationNode) {
            if (workflowName == null
                    && variableDeclarationNode.typedBindingPattern().bindingPattern().toSourceCode().trim()
                            .equals(handleName)) {
                variableDeclarationNode.initializer().ifPresent(this::captureWorkflowName);
            }
            if (workflowName == null) {
                super.visit(variableDeclarationNode);
            }
        }

        private void captureWorkflowName(ExpressionNode initializer) {
            ExpressionNode expression = initializer instanceof CheckExpressionNode check
                    ? check.expression() : initializer;
            if (!(expression instanceof RemoteMethodCallActionNode call) || call.arguments().isEmpty()) {
                return;
            }
            String method = call.methodName().toSourceCode().trim();
            boolean startsChild = Constants.Workflow.RUN_CHILD_WORKFLOW_METHOD_NAME.equals(method)
                    || Constants.Workflow.CALL_CHILD_WORKFLOW_METHOD_NAME.equals(method);
            if (startsChild) {
                workflowName = argumentExpression(call.arguments(), 0, CHILD_WORKFLOW_PARAM)
                        .map(childRef -> childRef.toSourceCode().trim())
                        .orElse(null);
            }
        }
    }

    // The unquoted text of a string-literal expression, or null when it is not one.
    private static String stringLiteralValue(ExpressionNode expression) {
        if (expression.kind() != SyntaxKind.STRING_LITERAL) {
            return null;
        }
        String text = expression.toSourceCode().trim();
        return text.length() >= 2 && text.startsWith("\"") && text.endsWith("\"")
                ? text.substring(1, text.length() - 1) : text;
    }

    /**
     * Finds the {@code sendData} call whose result was bound to a given token variable, so a
     * later result read can name the channel it belongs to.
     */
    private static class DurableAgentSendDataFinder extends NodeVisitor {

        private final String tokenName;
        private String eventName;

        DurableAgentSendDataFinder(String tokenName) {
            this.tokenName = tokenName;
        }

        String eventName() {
            return eventName;
        }

        @Override
        public void visit(VariableDeclarationNode variableDeclarationNode) {
            if (eventName == null
                    && variableDeclarationNode.typedBindingPattern().bindingPattern().toSourceCode().trim()
                            .equals(tokenName)) {
                variableDeclarationNode.initializer().ifPresent(this::captureSendDataEvent);
            }
            if (eventName == null) {
                super.visit(variableDeclarationNode);
            }
        }

        private void captureSendDataEvent(ExpressionNode initializer) {
            ExpressionNode expression = initializer;
            if (expression instanceof CheckExpressionNode check) {
                expression = check.expression();
            }
            if (expression instanceof MethodCallExpressionNode call
                    && Constants.Workflow.AGENT_SEND_DATA_METHOD_NAME
                            .equals(getIdentifierName(call.methodName()))
                    && call.arguments().size() > 1) {
                eventName = argumentExpression(call.arguments(), 1, AGENT_EVENT_NAME_PARAM)
                        .map(CodeAnalyzer::stringLiteralValue)
                        .orElse(null);
            }
        }
    }

    // Parses the agent variable's `check new ({...})` config literal and attaches the agent-box
    // metadata: agent role/instructions, model, and the capability lists.
    private void populateAgentDeclarationMetadata(ExpressionNode agentVarRef) {
        agentVariableNode(agentVarRef).ifPresent(varNode -> populateAgentDeclarationMetadata(varNode, true));
    }

    // The node the agent variable is declared by, wherever in the project that is.
    private Optional<NonTerminalNode> agentVariableNode(ExpressionNode agentVarRef) {
        Optional<Symbol> symbol = semanticModel.symbol(agentVarRef);
        if (symbol.isEmpty() || !(symbol.get() instanceof VariableSymbol variableSymbol)
                || variableSymbol.getLocation().isEmpty()) {
            return Optional.empty();
        }
        Document document = CommonUtils.getDocument(project, variableSymbol.getLocation().get());
        if (document == null) {
            return Optional.empty();
        }
        return CommonUtil.findNode(variableSymbol, document.syntaxTree());
    }

    // Variant taking the declaration node directly (used when the declaration itself is the
    // diagram canvas). Without form properties, only the box's display data is attached: a node whose
    // form is not the declaration's must not carry the declaration's fields.
    private void populateAgentDeclarationMetadata(NonTerminalNode varNode, boolean withFormProperties) {
        ExpressionNode initializer = getInitializerFromVariableNode(varNode);
        if (initializer == null) {
            return;
        }
        // Shared with the edit paths so an explicit `new workflow:DurableAgent({...})` agent
        // reports the same metadata the implicit-new shape does.
        Optional<MappingConstructorExpressionNode> configLiteral = WorkflowUtil.agentConfigLiteral(initializer);
        if (configLiteral.isEmpty()) {
            return;
        }
        List<AgentCapabilityData> activities = new ArrayList<>();
        List<AgentCapabilityData> humanTasks = new ArrayList<>();
        List<AgentCapabilityData> agentTools = new ArrayList<>();
        List<AgentCapabilityData> peers = new ArrayList<>();
        List<AgentCapabilityData> updateEvents = new ArrayList<>();
        for (MappingFieldNode field : configLiteral.get().fields()) {
            if (!(field instanceof SpecificFieldNode specificField) || specificField.valueExpr().isEmpty()) {
                continue;
            }
            String fieldName = specificField.fieldName().toSourceCode().trim();
            ExpressionNode valueExpr = specificField.valueExpr().get();
            if (!withFormProperties && AGENT_FORM_ONLY_FIELDS.contains(fieldName)) {
                continue;
            }
            switch (fieldName) {
                case "systemPrompt" -> {
                    if (valueExpr.kind() == SyntaxKind.MAPPING_CONSTRUCTOR) {
                        Map<String, String> agentData = new LinkedHashMap<>();
                        Map<String, AiUtils.AgentPropertyValue> promptValues = new LinkedHashMap<>();
                        for (MappingFieldNode promptField
                                : ((MappingConstructorExpressionNode) valueExpr).fields()) {
                            if (promptField instanceof SpecificFieldNode promptSpecific
                                    && promptSpecific.valueExpr().isPresent()) {
                                String promptText = extractPromptText(promptSpecific.valueExpr().get());
                                String promptFieldName = promptSpecific.fieldName().toSourceCode().trim();
                                agentData.put(promptFieldName, promptText);
                                promptValues.put(promptFieldName,
                                        new AiUtils.AgentPropertyValue(promptText, Property.ValueType.PROMPT));
                            }
                        }
                        nodeBuilder.metadata().addData("agent", agentData);
                        // The box's edit form exposes the declaration identity: Role/Instructions
                        // prompt fields, saved back into the declaration's systemPrompt.
                        if (withFormProperties) {
                            DurableAgentRunBuilder.applyAgentFormShape(nodeBuilder, promptValues);
                        }
                    }
                }
                case "model" -> {
                    ModelData modelData = getModelIconUrl(valueExpr);
                    nodeBuilder.metadata().addData("model", modelData != null ? modelData
                            : new ModelData(valueExpr.toSourceCode().trim(), null, ""));
                    if (!withFormProperties) {
                        break;
                    }
                    nodeBuilder.properties().custom()
                            .metadata()
                                .label("Model")
                                .description("The model provider used for the agent's LLM calls")
                                .stepOut()
                            .type(Property.ValueType.EXPRESSION)
                            .value(valueExpr.toSourceCode().trim())
                            .editable(true)
                            .stepOut()
                            .addProperty(DurableAgentRunBuilder.MODEL_KEY);
                    DurableAgentRunBuilder.convertModelToSelect(nodeBuilder,
                            DurableAgentRunBuilder.modelProviderOptions(semanticModel));
                }
                // Each declared configuration field travels to the form, so it opens on the declared
                // value rather than blank.
                case "resultType" -> addAgentConfigProperty(DurableAgentRunBuilder.RESULT_TYPE_KEY,
                        DurableAgentRunBuilder.RESULT_TYPE_LABEL, DurableAgentRunBuilder.RESULT_TYPE_DOC,
                        valueExpr.toSourceCode().trim());
                case "inputType" -> addAgentConfigProperty(DurableAgentRunBuilder.INPUT_TYPE_KEY,
                        DurableAgentRunBuilder.INPUT_TYPE_LABEL, DurableAgentRunBuilder.INPUT_TYPE_DOC,
                        valueExpr.toSourceCode().trim());
                case "eventTimeout" -> addAgentConfigProperty(DurableAgentRunBuilder.EVENT_TIMEOUT_KEY,
                        DurableAgentRunBuilder.EVENT_TIMEOUT_LABEL, DurableAgentRunBuilder.EVENT_TIMEOUT_DOC,
                        valueExpr.toSourceCode().trim());
                case "maxEventWaits" -> addAgentConfigProperty(DurableAgentRunBuilder.MAX_EVENT_WAITS_KEY,
                        DurableAgentRunBuilder.MAX_EVENT_WAITS_LABEL, DurableAgentRunBuilder.MAX_EVENT_WAITS_DOC,
                        valueExpr.toSourceCode().trim());
                case "maxIter" -> addAgentConfigProperty(DurableAgentRunBuilder.MAX_ITER_KEY,
                        DurableAgentRunBuilder.MAX_ITER_LABEL, DurableAgentRunBuilder.MAX_ITER_DOC,
                        valueExpr.toSourceCode().trim());
                // approvalPolicy is composite: collectCapabilityFields explodes it into the gate flag
                // and the audience fields the form shows.
                case "activities" -> collectDeclaredCapabilities(valueExpr, "activity", "activity",
                        Map.of("activity", "activity", "name", "name", "description", "description"), activities);
                case "tools" -> collectDeclaredCapabilities(valueExpr, "tool", "tool",
                        Map.of("tool", "tool", "name", "name", "description", "description"), agentTools);
                // A peer is another durable agent this one delegates to, not a function it calls,
                // and it has its own form — so it travels as its own capability kind.
                case "peers" -> collectDeclaredCapabilities(valueExpr, "peer", "agent",
                        Map.of("agent", "agent", "description", "description",
                                "allowedEvents", "allowedEvents"), peers);
                case "events" -> collectDeclaredCapabilities(valueExpr, "event", null,
                        Map.of("name", "name", "request", "requestType", "response", "responseType",
                                "cardinality", "cardinality"), updateEvents);
                case "humanTasks" -> collectDeclaredCapabilities(valueExpr, "humanTask", null,
                        Map.ofEntries(Map.entry("name", "taskName"), Map.entry("roles", "userRoles"),
                                Map.entry("userRoles", "userRoles"), Map.entry("users", "users"),
                                Map.entry("excludedUsers", "excludedUsers"),
                                Map.entry("excludedRoles", "excludedRoles"),
                                Map.entry("administratorRoles", "administratorRoles"),
                                Map.entry("administratorUsers", "administratorUsers"), Map.entry("title", "title"),
                                Map.entry("description", "description"), Map.entry("resultType", "resultType"),
                                Map.entry("taskInputType", "taskInputType"), Map.entry("timeout", "timeout")),
                        humanTasks);
                default -> {
                }
            }
        }
        nodeBuilder.metadata().addData("activities", activities);
        nodeBuilder.metadata().addData("humanTasks", humanTasks);
        nodeBuilder.metadata().addData("tools", agentTools);
        nodeBuilder.metadata().addData("events", updateEvents);
        nodeBuilder.metadata().addData("peers", peers);
        addAgentDeclarationRange(varNode);
    }

    // The declaration's own range lets a run-site box navigate to the agent's model.
    private void addAgentDeclarationRange(NonTerminalNode varNode) {
        NonTerminalNode declarationNode = varNode;
        while (declarationNode != null && declarationNode.kind() != SyntaxKind.MODULE_VAR_DECL) {
            declarationNode = declarationNode.parent();
        }
        nodeBuilder.metadata().addData("declaration",
                (declarationNode != null ? declarationNode : varNode).lineRange());
    }

    // Extracts capabilities from a declaration config list. Bare function/variable references
    // use their identifier; mapping entries carry their fields as form values (keyed by the
    // matching builder property via fieldToPropertyKey). Each capability records the ITEM's own
    // line range so its circle opens a pre-filled edit form that rewrites that exact entry.
    private void collectDeclaredCapabilities(ExpressionNode listExpr, String capabilityType, String refField,
                                             Map<String, String> fieldToPropertyKey,
                                             List<AgentCapabilityData> out) {
        // `events` and `humanTasks` are declared either as a mapping keyed by capability name —
        // `events: {chat: {request: string}}`, what the module now documents — or as the list of
        // records that carry their own `name` field, which it still accepts. Both are read: a
        // capability the designer cannot see is one it silently drops on the next save.
        if (listExpr.kind() == SyntaxKind.MAPPING_CONSTRUCTOR) {
            collectKeyedCapabilities((MappingConstructorExpressionNode) listExpr, capabilityType, refField,
                    fieldToPropertyKey, out);
            return;
        }
        if (listExpr.kind() != SyntaxKind.LIST_CONSTRUCTOR) {
            return;
        }
        for (Node item : ((ListConstructorExpressionNode) listExpr).expressions()) {
            String name = null;
            Node refExpr = item;
            Map<String, String> values = new LinkedHashMap<>();
            if (item.kind() == SyntaxKind.SIMPLE_NAME_REFERENCE || item.kind() == SyntaxKind.QUALIFIED_NAME_REFERENCE) {
                name = item.toSourceCode().trim();
                if (refField != null) {
                    values.put(fieldToPropertyKey.getOrDefault(refField, refField), name);
                }
            } else if (item.kind() == SyntaxKind.MAPPING_CONSTRUCTOR) {
                String refName = null;
                String declaredName = null;
                for (MappingFieldNode field : ((MappingConstructorExpressionNode) item).fields()) {
                    if (!(field instanceof SpecificFieldNode specificField)
                            || specificField.valueExpr().isEmpty()) {
                        continue;
                    }
                    // A keyword field name is keyword-escaped in source ('wait) but plain in the
                    // property maps and forms — unescape before any name is matched.
                    String fieldName = ParamUtils.removeLeadingSingleQuote(
                            specificField.fieldName().toSourceCode().trim());
                    String rawValue = specificField.valueExpr().get().toSourceCode().trim();
                    // Activity entries carry two composite fields the generic key mapping cannot
                    // express, and both must hydrate or an edit-save regenerates the entry
                    // without them. retryPolicy decomposes into the retry form's dropdown value
                    // plus sub-fields; bindings explodes into the form's per-parameter selectors.
                    if ("activity".equals(capabilityType) && "retryPolicy".equals(fieldName)) {
                        RetryPolicyForm retryForm = normalizeRetryPolicy(rawValue);
                        values.put(ActivityCallBuilder.RETRY_POLICY_PARAM, retryForm.dropdownValue());
                        putIfNotBlank(values, ActivityCallBuilder.RETRY_POLICY_EXPRESSION_KEY,
                                retryForm.expression());
                        putIfNotBlank(values, ActivityCallBuilder.MAX_RETRIES_KEY, retryForm.maxRetries());
                        putIfNotBlank(values, ActivityCallBuilder.RETRY_DELAY_KEY, retryForm.retryDelay());
                        putIfNotBlank(values, ActivityCallBuilder.RETRY_BACKOFF_KEY, retryForm.retryBackoff());
                        putIfNotBlank(values, ActivityCallBuilder.MAX_RETRY_DELAY_KEY,
                                retryForm.maxRetryDelay());
                        putReviewValues(values, ActivityCallBuilder.RETRY_REVIEW_KEYS, retryForm.review());
                        continue;
                    }
                    if ("activity".equals(capabilityType) && "bindings".equals(fieldName)
                            && specificField.valueExpr().get().kind() == SyntaxKind.MAPPING_CONSTRUCTOR) {
                        for (MappingFieldNode bindingField
                                : ((MappingConstructorExpressionNode) specificField.valueExpr().get()).fields()) {
                            if (bindingField instanceof SpecificFieldNode bindingSpecific
                                    && bindingSpecific.valueExpr().isPresent()) {
                                values.put(DurableAgentAddActivityBuilder.BINDING_KEY_PREFIX
                                                + bindingSpecific.fieldName().toSourceCode().trim(),
                                        bindingSpecific.valueExpr().get().toSourceCode().trim());
                            }
                        }
                        continue;
                    }
                    // The gate is a composite too: it decomposes into the flag and the review fields.
                    if (WorkflowUtil.APPROVAL_POLICY_FIELD.equals(fieldName)) {
                        hydrateApprovalPolicy(specificField.valueExpr().get(), values);
                        continue;
                    }
                    String propertyKey = fieldToPropertyKey.get(fieldName);
                    if (propertyKey != null) {
                        // Every field but the cardinality hydrates as source, so the form can tell a
                        // reference from the text that spells it the same and pick its mode accordingly.
                        if ("cardinality".equals(fieldName)) {
                            hydrateCardinality(rawValue, values);
                        } else {
                            values.put(propertyKey, rawValue);
                        }
                    }
                    if ("name".equals(fieldName)) {
                        declaredName = WorkflowUtil.capabilityName(rawValue);
                    } else if (refField != null && refField.equals(fieldName)) {
                        refName = rawValue;
                        refExpr = specificField.valueExpr().get();
                    }
                }
                name = declaredName != null ? declaredName : refName;
            }
            if (name != null && !name.isBlank()) {
                boolean mcpToolKit = "tool".equals(capabilityType) && refExpr instanceof ExpressionNode expression
                        && resolveMcpToolKitClassName(expression).isPresent();
                out.add(new AgentCapabilityData(name, capabilityType, item.lineRange(), values,
                        mcpToolKit ? ICON_PATH : null));
            }
        }
    }

    // Reads the mapping form of a capability declaration, where each field is one capability and
    // its key is the name — `{chat: {request: string, response: string}}`. The key takes the place
    // of the list form's `name` field, so the config records have no `name` of their own. The
    // whole `key: {...}` field is the entry's range, which is what an edit-save rewrites.
    // WorkflowUtil.capabilityEntries decides what an entry is and what it is called, so the panel
    // and the overview cannot disagree about either.
    private void collectKeyedCapabilities(MappingConstructorExpressionNode mapping, String capabilityType,
                                          String refField, Map<String, String> fieldToPropertyKey,
                                          List<AgentCapabilityData> out) {
        for (WorkflowUtil.CapabilityEntry entry : WorkflowUtil.capabilityEntries(mapping)) {
            Map<String, String> values = new LinkedHashMap<>();
            // The key is the name, already unquoted. Every value here is source, so it goes back
            // as the literal it was, or the form would read it as a reference.
            values.put(fieldToPropertyKey.getOrDefault("name", "name"),
                    WorkflowUtil.stringLiteral(entry.name()));
            if (entry.config() != null) {
                collectCapabilityFields(entry.config(), capabilityType, refField, fieldToPropertyKey, values);
            }
            out.add(new AgentCapabilityData(entry.name(), capabilityType, entry.node().lineRange(), values, null));
        }
    }

    // Hydrates the form values a capability's config record carries, by the same rules the list
    // form's entries follow. Fields the form has no key for are skipped, as are `name` and the
    // reference field: the keyed form states the name once, as the key.
    private void collectCapabilityFields(MappingConstructorExpressionNode config, String capabilityType,
                                         String refField, Map<String, String> fieldToPropertyKey,
                                         Map<String, String> values) {
        for (MappingFieldNode field : config.fields()) {
            if (!(field instanceof SpecificFieldNode specificField) || specificField.valueExpr().isEmpty()) {
                continue;
            }
            String fieldName = ParamUtils.removeLeadingSingleQuote(specificField.fieldName().toSourceCode().trim());
            if ("name".equals(fieldName) || fieldName.equals(refField)) {
                continue;
            }
            if (WorkflowUtil.APPROVAL_POLICY_FIELD.equals(fieldName)) {
                hydrateApprovalPolicy(specificField.valueExpr().get(), values);
                continue;
            }
            String propertyKey = fieldToPropertyKey.get(fieldName);
            if (propertyKey == null) {
                continue;
            }
            String rawValue = specificField.valueExpr().get().toSourceCode().trim();
            if ("cardinality".equals(fieldName)) {
                hydrateCardinality(rawValue, values);
            } else if (ROLE_FIELDS.contains(fieldName)) {
                // `userRoles: ()` says "only the named users decide"; the roles box stays empty for it.
                values.put(propertyKey, nilAsBlank(rawValue));
            } else {
                // Source, one convention for every field: the form decides the mode from it, and a
                // value decoded here would reach a dual-mode field with no way to tell a reference
                // from the text that spells it the same.
                values.put(propertyKey, rawValue);
            }
        }
    }

    private static final Set<String> ROLE_FIELDS = Set.of("roles", "userRoles");
    // Declaration fields that only become form properties of an agent box: a box whose form is not
    // the declaration's skips them.
    private static final Set<String> AGENT_FORM_ONLY_FIELDS =
            Set.of("resultType", "inputType", "eventTimeout", "maxEventWaits", "maxIter");

    // The policy decomposes into the approval dropdown's selection plus its review fields, the way
    // retryPolicy does; a policy the form cannot read is carried under the expression option.
    private static void hydrateApprovalPolicy(ExpressionNode policy, Map<String, String> values) {
        ApprovalPolicyForm.Form form = ApprovalPolicyForm.normalize(policy.toSourceCode().trim());
        values.put(ApprovalPolicyForm.KEY, form.dropdownValue());
        putIfNotBlank(values, ApprovalPolicyForm.EXPRESSION_KEY, form.expression());
        putReviewValues(values, ApprovalPolicyForm.REVIEW_KEYS, form.review());
    }

    /**
     * The cardinality as the form holds it. A member of the enum is written out in source with the
     * module qualifier ({@code workflow:SINGLE_EVENT}) while the select lists the bare names, so a
     * member hydrates bare. Anything else — a constant naming one, say — is the field's own source
     * and hydrates whole, for {@link #cardinalityIsExpression} to put the field in expression mode.
     */
    private static void hydrateCardinality(String rawValue, Map<String, String> values) {
        String trimmed = rawValue.trim();
        values.put(DurableAgentRegisterEventBuilder.CARDINALITY_KEY,
                cardinalityIsExpression(trimmed) ? trimmed : WorkflowUtil.stripModulePrefix(trimmed));
    }

    // Whether a cardinality source value is an expression rather than one of the enum's members.
    // The prefix has to be the workflow module's own: `other:SINGLE_EVENT` names a different
    // constant, and reading it as the member would save it back as `workflow:SINGLE_EVENT`.
    private static boolean cardinalityIsExpression(String rawValue) {
        String trimmed = rawValue.trim();
        int colon = trimmed.lastIndexOf(':');
        if (colon >= 0 && !WORKFLOW_MODULE.equals(trimmed.substring(0, colon))) {
            return true;
        }
        String bare = trimmed.substring(colon + 1);
        return !DurableAgentRegisterEventBuilder.MULTI_EVENT.equals(bare)
                && !DurableAgentRegisterEventBuilder.SINGLE_EVENT.equals(bare);
    }

    private static void putReviewValues(Map<String, String> values, ActivityCallBuilder.ReviewKeys keys,
                                        ActivityCallBuilder.ReviewFormValues review) {
        putIfNotBlank(values, keys.userRoles(), review.userRoles());
        putIfNotBlank(values, keys.users(), review.users());
        putIfNotBlank(values, keys.excludedUsers(), review.excludedUsers());
        putIfNotBlank(values, keys.excludedRoles(), review.excludedRoles());
        putIfNotBlank(values, keys.administratorRoles(), review.administratorRoles());
        putIfNotBlank(values, keys.administratorUsers(), review.administratorUsers());
        // Source, not the decoded text: these values reach a capability form as plain strings, and a
        // reference decoded into text would be quoted into a literal of the same spelling on save.
        putIfNotBlank(values, keys.title(), review.title().sourceForm());
        putIfNotBlank(values, keys.description(), review.description().sourceForm());
        putIfNotBlank(values, keys.timeout(), review.timeout());
    }

    private static void putIfNotBlank(Map<String, String> values, String key, String value) {
        if (value != null && !value.isBlank()) {
            values.put(key, value);
        }
    }

    private static String stripQuotes(String value) {
        if (value.length() >= 2 && value.startsWith("\"") && value.endsWith("\"")) {
            return value.substring(1, value.length() - 1);
        }
        return value;
    }

    private String extractPromptText(ExpressionNode valueExpr) {
        if (valueExpr.kind() == SyntaxKind.STRING_TEMPLATE_EXPRESSION) {
            String value = ((TemplateExpressionNode) valueExpr).content().stream()
                    .map(Node::toString)
                    .collect(Collectors.joining());
            return AiUtils.restoreBackticksFromStringTemplate(value);
        }
        return stripQuotes(valueExpr.toSourceCode().trim());
    }

    private record AgentCapabilityData(String name, String type, LineRange lineRange, Map<String, String> values,
                                       String path) {
    }

    /**
     * Returns the builtin-activity strategy symbol ("REST", "SOAP", or "EMAIL") if the first
     * positional argument of a {@code ctx->callActivity(...)} call resolves to one of the known
     * builtin activity functions in the {@code workflow.activity} module, or {@code null} otherwise.
     */
    private String resolveBuiltinActivitySymbol(SeparatedNodeList<FunctionArgumentNode> args) {
        Optional<ExpressionNode> activityRef = argumentExpression(args, 0, CALL_ACTIVITY_FUNCTION_PARAM);
        if (activityRef.isEmpty()) {
            return null;
        }
        Optional<Symbol> resolvedSymbol = semanticModel.symbol(activityRef.get());
        if (resolvedSymbol.isEmpty()) {
            return null;
        }
        Symbol sym = resolvedSymbol.get();
        String functionName = sym.getName().orElse("");
        Optional<ModuleSymbol> module = sym.getModule();
        if (module.isEmpty()) {
            return null;
        }
        String orgName = module.get().id().orgName();
        String moduleName = module.get().id().moduleName();
        if (!BALLERINA_ORG_NAME.equals(orgName) || !ACTIVITY_MODULE.equals(moduleName)) {
            return null;
        }
        if (BUILTIN_REST_FUNCTION.equals(functionName)) {
            return BUILTIN_REST_FUNCTION;
        } else if (BUILTIN_SOAP_FUNCTION.equals(functionName)) {
            return BUILTIN_SOAP_FUNCTION;
        } else if (BUILTIN_EMAIL_FUNCTION.equals(functionName)) {
            return BUILTIN_EMAIL_FUNCTION;
        }
        return null;
    }

    /**
     * The expression a parameter received, whether the call site passed it positionally or by
     * name. Workflow fixups anchor on specific parameters ({@code activityFunction},
     * {@code args}, {@code childWorkflow}), and a call site is free to use either form — a
     * positional-only read silently loses the named form's data on the next save.
     *
     * @param args         the call's arguments
     * @param index        the parameter's positional index
     * @param namedArgName the parameter's name
     * @return the argument expression, or empty when the call site omits the parameter
     */
    private static Optional<ExpressionNode> argumentExpression(SeparatedNodeList<FunctionArgumentNode> args,
                                                               int index, String namedArgName) {
        if (args.size() > index && args.get(index) instanceof PositionalArgumentNode positionalArg) {
            return Optional.of(positionalArg.expression());
        }
        for (FunctionArgumentNode arg : args) {
            if (arg instanceof NamedArgumentNode namedArg
                    && namedArgName.equals(namedArg.argumentName().name().text())) {
                return Optional.of(namedArg.expression());
            }
        }
        return Optional.empty();
    }

    /**
     * Overrides the codedata symbol and org/module with the function reference argument (the first
     * positional argument, or the equivalent named argument). Used for workflow operations like
     * callActivity and workflow:run where that argument is a function reference whose identity
     * should be the node's symbol.
     */
    private void overrideSymbolFromFirstArg(SeparatedNodeList<FunctionArgumentNode> args, String namedArgName) {
        Optional<ExpressionNode> exprOpt = argumentExpression(args, 0, namedArgName);
        if (exprOpt.isEmpty()) {
            return;
        }
        ExpressionNode expr = exprOpt.get();
        String functionRefName = expr.toSourceCode().strip();
        nodeBuilder.codedata().symbol(functionRefName);

        Optional<Symbol> resolvedSymbol = semanticModel.symbol(expr);
        resolvedSymbol.ifPresent(symbol -> nodeBuilder.symbolInfo(symbol));
    }

    /**
     * Overrides the metadata label (and description when resolvable) of an activity call node with the
     * activity being called, replacing the generic {@code callActivity} method name set by
     * {@code setFunctionProperties}. Builtins use their strategy label (e.g. "Call REST API") so the
     * diagram matches the creation template; user-defined activities use the activity function name
     * without any module prefix.
     */
    private void overrideActivityCallLabel(RemoteMethodCallActionNode remoteMethodCallActionNode,
                                           String builtinSymbol) {
        if (builtinSymbol != null) {
            BuiltinActivityStrategy strategy = ActivityCallBuilder.getBuiltinStrategy(builtinSymbol);
            if (strategy != null) {
                nodeBuilder.metadata().label(strategy.getLabel()).description(strategy.getDescription());
            }
            return;
        }
        Optional<ExpressionNode> exprOpt =
                argumentExpression(remoteMethodCallActionNode.arguments(), 0, CALL_ACTIVITY_FUNCTION_PARAM);
        if (exprOpt.isEmpty()) {
            return;
        }
        ExpressionNode expr = exprOpt.get();
        String functionRefName = expr.toSourceCode().strip();
        String label = functionRefName.substring(functionRefName.lastIndexOf(':') + 1);
        if (label.isEmpty()) {
            return;
        }
        nodeBuilder.metadata().label(label);
        semanticModel.symbol(expr)
                .filter(symbol -> symbol instanceof FunctionSymbol)
                .flatMap(symbol -> ((FunctionSymbol) symbol).documentation())
                .flatMap(Documentation::description)
                .ifPresent(description -> nodeBuilder.metadata().description(description));
    }

    /**
     * Fixes properties after {@code processFunctionSymbol} runs on {@code callActivity}: removes excluded
     * params, moves advance params into {@code ADVANCED_PARAM_KEY}, and adds flat activity function params
     * from the args map literal.
     *
     * @param remoteMethodCallActionNode the {@code ctx->callActivity(...)} call node
     */
    private void populateActivityCallProperties(RemoteMethodCallActionNode remoteMethodCallActionNode) {
        SeparatedNodeList<FunctionArgumentNode> args = remoteMethodCallActionNode.arguments();

        // Step 1: The two policies become dropdowns of their own; the remaining options (stepId) stay
        // in the advanced section, as the creation form lays them out.
        Map<String, Property> currentProps = nodeBuilder.properties().build();
        String rawRetryPolicyValue = rawPropertyValue(currentProps, ActivityCallBuilder.RETRY_POLICY_PARAM);
        String rawApprovalPolicyValue = rawPropertyValue(currentProps, ApprovalPolicyForm.KEY);
        String retryPolicyType = policyMemberName(args, ActivityCallBuilder.RETRY_POLICY_PARAM);
        String approvalPolicyType = policyMemberName(args, ApprovalPolicyForm.KEY);
        currentProps.keySet().removeIf(EXCLUDED_CALL_ACTIVITY_PARAMS::contains);
        Map<String, Property> savedOptionProps = new LinkedHashMap<>();
        currentProps.forEach((key, property) ->
                savedOptionProps.put(key, Property.Builder.copyFrom(property).advanced(true).build()));
        currentProps.clear();

        // Step 2: Get activity function params directly from the symbol (avoids expensive
        // FunctionDataBuilder). The function reference may be positional or named.
        List<ParameterSymbol> activityParamSymbols = List.of();
        Optional<ExpressionNode> activityRefExpr = argumentExpression(args, 0, CALL_ACTIVITY_FUNCTION_PARAM);
        if (activityRefExpr.isPresent()) {
            Optional<Symbol> resolvedSymbol = semanticModel.symbol(activityRefExpr.get());
            if (resolvedSymbol.isPresent() && resolvedSymbol.get() instanceof FunctionSymbol activityFuncSymbol) {
                activityParamSymbols = activityFuncSymbol.typeDescriptor().params().orElse(List.of());
            }
        }

        if (activityParamSymbols.isEmpty()) {
            ActivityCallBuilder.addCheckErrorProperty(nodeBuilder, isCheckedCall(remoteMethodCallActionNode));
            nodeBuilder.properties().build().putAll(savedOptionProps);
            addNormalizedPolicyProperties(rawApprovalPolicyValue, rawRetryPolicyValue,
                approvalPolicyType, retryPolicyType);
            return;
        }

        // Step 3: Parse the args map literal (second positional arg, or the named `args`) into a
        // Map<paramName, Node>.
        Map<String, Node> argsValues = new LinkedHashMap<>();
        Optional<ExpressionNode> argsExpr = argumentExpression(args, 1, CALL_ACTIVITY_ARGS_PARAM);
        if (argsExpr.isPresent() && argsExpr.get().kind() == SyntaxKind.MAPPING_CONSTRUCTOR) {
            MappingConstructorExpressionNode mappingNode = (MappingConstructorExpressionNode) argsExpr.get();
            for (MappingFieldNode field : mappingNode.fields()) {
                if (field instanceof SpecificFieldNode specificField) {
                    // A key may be written quoted (`"claimId": ...`); the parameter it names is not.
                    String key = stripQuotes(ParamUtils.removeLeadingSingleQuote(
                            specificField.fieldName().toSourceCode().trim()));
                    Node valueNode = specificField.valueExpr().orElse(null);
                    argsValues.put(key, valueNode);
                }
            }
        }

        // Step 4: Add flat properties for each activity function parameter, setting values from the args map.
        // An activity with connection-client parameters (generated from a connection) is modelled as a
        // connection-backed activity call: each connection is stored as a connection selector (not a
        // plain data arg) and the node kind switched so the diagram draws a link per connection. The
        // first connection's connector provides the node icon.
        boolean firstConnection = true;
        for (ParameterSymbol paramSymbol : activityParamSymbols) {
            String paramName = paramSymbol.getName().orElse("");
            if (paramName.isEmpty()) {
                continue;
            }
            Node valueNode = argsValues.get(paramName);
            Optional<ClassSymbol> connectionClass =
                    WorkflowUtil.resolveConnectionClass(paramSymbol.typeDescriptor());
            if (connectionClass.isPresent() && valueNode instanceof ExpressionNode connectionExpr) {
                nodeBuilder.codedata().node(NodeKind.CONNECTION_ACTIVITY_CALL);
                // Render the connection as an editable connection dropdown (like builtin activities),
                // seeded with the current connection value, instead of a hidden expression field. The
                // property key is the parameter name so source generation round-trips the argument.
                ActivityCallBuilder.ConnectionSelectorData selector =
                        ActivityCallBuilder.resolveUserActivityConnectionSelector(connectionClass.get());
                String label = Property.CONNECTION_KEY.equals(paramName) ? Property.CONNECTION_LABEL : paramName;
                nodeBuilder.properties().connectionSelector(paramName, label,
                        connectionExpr.toSourceCode().strip(), selector.searchNodesKind(), selector.connectors());
                if (firstConnection) {
                    firstConnection = false;
                    connectionClass.get().getModule().ifPresent(module -> {
                        ModuleID id = module.id();
                        nodeBuilder.metadata().icon(
                                CommonUtils.generateIcon(id.orgName(), id.packageName(), id.version()));
                    });
                }
                continue;
            }
            String value = valueNode != null ? valueNode.toSourceCode().strip() : null;
            boolean isOptional = paramSymbol.paramKind() == ParameterKind.DEFAULTABLE;
            String kind = isOptional ? ParameterData.Kind.DEFAULTABLE.name() : ParameterData.Kind.REQUIRED.name();
            TypeSymbol typeSymbol = paramSymbol.typeDescriptor();
            String typeSignature = CommonUtils.getTypeSignature(typeSymbol, moduleInfo);

            Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder = nodeBuilder.properties().custom();
            FormBuilder<NodeBuilder> nodeBuilderFormBuilder = customPropBuilder
                    .metadata()
                        .label(paramName)
                        .description("")
                        .stepOut()
                    .codedata()
                        .kind(kind)
                        .originalName(paramName)
                        .stepOut()
                    .value(value)
                    .placeholder(typeSignature)
                    .editable()
                    .optional(isOptional)
                    .stepOut();
            customPropBuilder.typeWithExpression(typeSymbol, moduleInfo, valueNode, semanticModel,
                    customPropBuilder, diagnosticHandler);
            nodeBuilderFormBuilder.addProperty(FlowNodeUtil.getPropertyKey(paramName), valueNode);
        }
        // The flag mirrors the template so an existing statement round-trips: a call written without
        // `check` comes back with the box cleared instead of being silently rewritten with it.
        ActivityCallBuilder.addCheckErrorProperty(nodeBuilder, isCheckedCall(remoteMethodCallActionNode));
        // After the activity's inputs come the policies and the advanced options, as the creation form
        // lays them out.
        nodeBuilder.properties().build().putAll(savedOptionProps);
        addNormalizedPolicyProperties(rawApprovalPolicyValue, rawRetryPolicyValue,
                approvalPolicyType, retryPolicyType);
    }

    /**
     * Whether the given call is wrapped in a {@code check} expression/action in the source.
     */
    private static boolean isCheckedCall(NonTerminalNode callNode) {
        SyntaxKind parentKind = callNode.parent().kind();
        return parentKind == SyntaxKind.CHECK_ACTION || parentKind == SyntaxKind.CHECK_EXPRESSION;
    }

    private boolean bindsWildcard() {
        return this.typedBindingPatternNode != null
                && this.typedBindingPatternNode.bindingPattern().kind() == SyntaxKind.WILDCARD_BINDING_PATTERN;
    }

    /**
     * Whether the statement discards a result that carries no value of its own — the shape
     * {@code () _ = check ctx->callActivity(...)} takes when an activity only reports failure.
     *
     * <p>A wildcard alone is not enough: {@code int _ = check ctx->callActivity(...)} discards a value
     * that still has a declared type, and reading it as a nil result would drop that type from the
     * form and rewrite the statement without it on save.
     */
    private boolean bindsNilWildcard() {
        return bindsWildcard()
                && ActivityCallBuilder.isNilResultType(this.typedBindingPatternNode.typeDescriptor());
    }

    /**
     * Whether the statement names a result whose type carries no value of its own — the shape
     * {@code error? r = ctx->callActivity(...)} takes when an activity only reports failure and its
     * errors are not checked.
     */
    private boolean bindsNilResult() {
        return this.typedBindingPatternNode != null && !bindsWildcard()
                && ActivityCallBuilder.isNilResultType(this.typedBindingPatternNode.typeDescriptor());
    }

    /**
     * Populates form properties for a {@code ctx->awaitHumanTask(...)} node from the existing source.
     * Reads individual positional and named arguments and maps each to the corresponding form property
     * defined by {@link io.ballerina.flowmodelgenerator.core.model.node.HumanTaskBuilder}.
     *
     * <p>Two argument layouts are read. Before 0.9.0 it was
     * {@code awaitHumanTask(taskName, userRoles[, payload = ..., title = ..., description = ...,
     * timeout = ...])}. 0.9.0 moves the definition into a record, giving
     * {@code awaitHumanTask(taskName, taskInput[, userRoles = ..., ...])} where the task input is
     * the second required argument and the rest are included-record fields, stated by name.
     */
    private void populateHumanTaskProperties(RemoteMethodCallActionNode callNode) {
        Map<String, Property> currentProps = nodeBuilder.properties().build();
        Property savedCheckError = currentProps.get(Property.CHECK_ERROR_KEY);
        boolean uncheckedInDoClause = callNode.parent().kind() != SyntaxKind.CHECK_ACTION
                && callNode.parent().kind() != SyntaxKind.CHECK_EXPRESSION
                && CommonUtils.withinDoClause(callNode);

        // When the awaitHumanTask symbol resolves, setFunctionProperties/processFunctionSymbol have already
        // built rich, type-aware properties: each param carries its real type symbol and imports, and the
        // inferred `typedesc<anydata> T` parameter is a record-field-aware result-type selector. Reuse them
        // (relabel + add the result variable) instead of discarding the type metadata with a hardcoded form.
        boolean resolved = currentProps.containsKey(HumanTaskBuilder.TASK_NAME_KEY)
                || currentProps.containsKey(HumanTaskBuilder.USER_ROLES_KEY);
        if (resolved) {
            populateResolvedHumanTaskProperties();
            // The options may also arrive as one positional record literal — the form the
            // module documents for options a resolved signature does not declare yet
            // (unknown members ride HumanTaskOptions' open rest). Fold its declared fields
            // back into the matching form properties so the round trip holds.
            overlayHumanTaskOptionsLiteral(callNode);
        } else {
            populateFallbackHumanTaskProperties(callNode, currentProps);
        }

        if (savedCheckError != null) {
            boolean checkError = savedCheckError.value() != null
                    && Boolean.parseBoolean(savedCheckError.value().toString());
            nodeBuilder.properties().checkError(checkError);
        } else if (uncheckedInDoClause) {
            nodeBuilder.properties().checkError(false);
        }
    }

    /**
     * Resolved path: relabels the rich {@code awaitHumanTask} properties built by
     * {@code processFunctionSymbol}, drops the implicit {@code ctx} connection, and sets the result variable
     * explicitly so {@code handleVariableNode} skips its generic {@code dataVariable()} (which would otherwise
     * add a duplicate {@code TYPE_KEY} alongside the inferred {@code T} result-type selector).
     */
    private void populateResolvedHumanTaskProperties() {
        Map<String, Property> currentProps = nodeBuilder.properties().build();
        currentProps.remove(Property.CONNECTION_KEY);

        // Canonicalize the inferred result type to the databindingType form first, then relabel — the
        // relabel step renames the databinding property to the human task "Completion Type", so it must
        // run after normalization has created that property.
        CallBuilder.normalizeDatabindingTypeProperty(nodeBuilder);
        HumanTaskBuilder.relabelHumanTaskFormProperties(currentProps);

        if (typedBindingPatternNode != null) {
            String varText = typedBindingPatternNode.bindingPattern().toSourceCode().strip();
            nodeBuilder.properties().custom()
                    .metadata().label(Property.RESULT_NAME).description(Property.RESULT_DOC).stepOut()
                    .value(varText)
                    .type().fieldType(Property.ValueType.IDENTIFIER).selected(true).stepOut()
                    .editable(true).stepOut()
                    .addProperty(Property.VARIABLE_KEY);
        }
    }

    // The form's own rule for which argument the options come from — see HumanTaskBuilder.
    private void overlayHumanTaskOptionsLiteral(RemoteMethodCallActionNode callNode) {
        HumanTaskBuilder.overlayOptionsLiteral(nodeBuilder.properties().build(), callNode.arguments());
    }

    /**
     * Fallback path used when the {@code awaitHumanTask} symbol cannot be resolved (e.g., the installed
     * workflow library predates it). Reads positional/named args directly and builds a stable, static form
     * matching {@link HumanTaskBuilder}'s fallback shape. The result type uses the inferred {@code T} key so
     * {@code toSource} round-trips consistently with the resolved path.
     */
    private void populateFallbackHumanTaskProperties(RemoteMethodCallActionNode callNode,
                                                     Map<String, Property> currentProps) {
        currentProps.clear();

        // Build the human task parameter form via the single shared definition in HumanTaskBuilder,
        // injecting the values parsed from source (empty required values map to no preset value).
        HumanTaskBuilder.addFallbackHumanTaskParameters(nodeBuilder,
                fallbackHumanTaskArgumentValues(callNode.arguments()));

        // Inferred databinding/result type and result variable (from typedBindingPatternNode)
        if (typedBindingPatternNode != null) {
            String typeText = typedBindingPatternNode.typeDescriptor().toSourceCode().strip();
            nodeBuilder.properties().custom()
                    .metadata().label(HumanTaskBuilder.COMPLETION_TYPE_LABEL)
                        .description(HumanTaskBuilder.COMPLETION_TYPE_DESCRIPTION).stepOut()
                    .value(typeText)
                    .type().fieldType(Property.ValueType.TYPE).ballerinaType(typeText).selected(true).stepOut()
                    .codedata().kind(ParameterData.Kind.PARAM_FOR_TYPE_INFER.name())
                        .originalName(CallBuilder.DATABINDING_TYPE_KEY).stepOut()
                    .editable(true).stepOut().addProperty(CallBuilder.DATABINDING_TYPE_KEY);
            String varText = typedBindingPatternNode.bindingPattern().toSourceCode().strip();
            nodeBuilder.properties().custom()
                    .metadata().label(Property.RESULT_NAME).description(Property.RESULT_DOC).stepOut()
                    .value(varText).type().fieldType(Property.ValueType.IDENTIFIER).selected(true).stepOut()
                    .editable(true).stepOut().addProperty(Property.VARIABLE_KEY);
        }
    }

    /**
     * Reads the form values of an {@code awaitHumanTask} call from its arguments alone, for the path
     * taken when the workflow module does not resolve. Each value is keyed by the form's property
     * name; a parameter the call leaves out maps to {@code null}, which the fallback form renders as
     * an empty field.
     *
     * <p>The arguments after the task name have two layouts across module releases, and both are
     * read:
     * <ul>
     *   <li>before 0.9.0: {@code awaitHumanTask(taskName, userRoles, payload = ..., title = ...)} —
     *       the roles are positional argument 1 and the input positional argument 2;</li>
     *   <li>0.9.0: {@code awaitHumanTask(taskName, taskInput, userRoles = ..., title = ...)} — the
     *       input is positional argument 1 and the roles a definition field.</li>
     * </ul>
     * A stated name settles which: {@code userRoles} named makes positional argument 1 the task
     * input, whatever its shape — a variable holding the input as much as a record literal. With
     * neither stated, that argument tells them apart by shape: the input is a {@code map<json>} and
     * so a record literal, where roles are a string or a list of strings. Whichever name the call
     * used for the input, the value lands in the one task input field; the form writes the module's
     * current name for it.
     *
     * @param args the call's arguments
     * @return the form values keyed by property name
     */
    static Map<String, String> fallbackHumanTaskArgumentValues(SeparatedNodeList<FunctionArgumentNode> args) {
        // Collect all named args first for use as fallback for required params
        Map<String, String> namedArgs = new LinkedHashMap<>();
        for (FunctionArgumentNode arg : args) {
            if (arg instanceof NamedArgumentNode namedArg) {
                String name = namedArg.argumentName().name().text();
                String value = namedArg.expression().toSourceCode().strip();
                namedArgs.put(name, value);
            }
        }

        // taskName: positional arg 0, or named arg form awaitHumanTask(taskName = "...", ...)
        String taskNameValue = "";
        if (args.size() > 0 && args.get(0) instanceof PositionalArgumentNode posArg0) {
            taskNameValue = posArg0.expression().toSourceCode().strip();
        } else if (namedArgs.containsKey(HumanTaskBuilder.TASK_NAME_KEY)) {
            taskNameValue = namedArgs.get(HumanTaskBuilder.TASK_NAME_KEY);
        }
        String taskInputValue = namedArgs.containsKey(HumanTaskBuilder.TASK_INPUT_KEY)
                ? namedArgs.get(HumanTaskBuilder.TASK_INPUT_KEY) : namedArgs.get(HumanTaskBuilder.PAYLOAD_KEY);
        String userRolesValue = namedArgs.getOrDefault(HumanTaskBuilder.USER_ROLES_KEY, "");
        String firstArg = args.size() > 1 && args.get(1) instanceof PositionalArgumentNode posArg1
                ? posArg1.expression().toSourceCode().strip() : null;
        if (firstArg != null) {
            if (!userRolesValue.isEmpty() || firstArg.startsWith("{")) {
                // 0.9.0's task input: named roles settle the layout on their own, so this argument is
                // the input whatever its shape — a variable holding it is not a role list. Without
                // them, a record literal in the roles' position is the input.
                taskInputValue = firstArg;
            } else {
                userRolesValue = firstArg;
            }
        }
        // The older layout also takes the input positionally, after the roles.
        if (taskInputValue == null && args.size() > 2 && args.get(2) instanceof PositionalArgumentNode posArg2) {
            taskInputValue = posArg2.expression().toSourceCode().strip();
        }
        String titleValue = namedArgs.get(HumanTaskBuilder.TITLE_KEY);
        String descValue = namedArgs.get(HumanTaskBuilder.DESCRIPTION_KEY);
        String timeoutValue = namedArgs.get(HumanTaskBuilder.TIMEOUT_KEY);

        // Empty required values map to no preset value.
        Map<String, String> paramValues = new LinkedHashMap<>();
        paramValues.put(HumanTaskBuilder.TASK_NAME_KEY, taskNameValue.isEmpty() ? null : taskNameValue);
        paramValues.put(HumanTaskBuilder.USER_ROLES_KEY, userRolesValue.isEmpty() ? null : userRolesValue);
        paramValues.put(HumanTaskBuilder.TASK_INPUT_KEY, taskInputValue);
        paramValues.put(HumanTaskBuilder.TITLE_KEY, titleValue);
        paramValues.put(HumanTaskBuilder.DESCRIPTION_KEY, descValue);
        paramValues.put(HumanTaskBuilder.TIMEOUT_KEY, timeoutValue);
        return paramValues;
    }

    /**
     * Populates form properties for a builtin activity call node (callRestAPI/callSoapAPI/sendEmail)
     * from the existing source.
     * <p>
     * Unlike {@link #populateActivityCallProperties}, this method:
     * <ul>
     *   <li>does NOT create an ADVANCED_PARAM_KEY nested structure,</li>
     *   <li>stores connection under {@link Property#CONNECTION_KEY} ("connection") directly — using
     *       {@code FlowNodeUtil.getPropertyKey("connection")} would produce "$connection" because
     *       "connection" is in RESERVED_PROPERTY_KEYS, causing a key mismatch, and</li>
     *   <li>strips outer Ballerina string-literal quotes from the method value so it matches the
     *       DROPDOWN_CHOICE option expected by the REST-activity form (e.g. {@code GET}, not
     *       {@code "GET"}).</li>
     * </ul>
     * {@link Property#TYPE_KEY} and {@link Property#VARIABLE_KEY} are added here for REST/SOAP;
     * {@code handleVariableNode} skips generic {@code dataVariable()} for these nodes.
     *
     * @param callNode the {@code ctx->callActivity(...)} call node
     */
    /**
     * Populates form properties for a builtin activity call node (callRestAPI/callSoapAPI/sendEmail)
     * from the existing source.
     *
     * <p>Uses a two-pass approach to preserve the exact property shapes defined by each strategy:
     * <ol>
     *   <li>Parse all field values from the source record into a flat map (normalising keyword-escaped
     *       keys like {@code 'from} → {@code from}, and expanding the email {@code options} record
     *       into separate {@code cc}/{@code bcc} entries).</li>
     *   <li>Rebuild every property with the same type/metadata as the creation template, but filled
     *       with the values read from source — so DROPDOWN_CHOICE, dual TEXT/EXPRESSION, hidden, and
     *       advanced flags are all preserved when the diagram reloads.</li>
     * </ol>
     */
    private void populateBuiltinActivityProperties(RemoteMethodCallActionNode callNode, String builtinSymbol) {
        // Validate the second argument is a mapping constructor BEFORE clearing properties.
        // Clearing first would discard connection/result/checkError state on every early return.
        SeparatedNodeList<FunctionArgumentNode> args = callNode.arguments();
        Optional<ExpressionNode> argsExpression = argumentExpression(args, 1, CALL_ACTIVITY_ARGS_PARAM);
        if (argsExpression.isEmpty()) {
            return;
        }
        ExpressionNode secondExpr = argsExpression.get();
        if (secondExpr.kind() != SyntaxKind.MAPPING_CONSTRUCTOR) {
            return;
        }

        // Preserve checkError and the advanced callActivity params (retryOnError, timeout, etc.)
        // populated by setFunctionProperties/processFunctionSymbol from named args in source, before
        // the clear below discards them.  Without this, builtin activities lose their advanced options
        // on every reload/regeneration, causing toSourceBuiltin() to omit them.
        Map<String, Property> currentProps = nodeBuilder.properties().build();
        Property savedInferredType = currentProps.values().stream()
                .filter(property -> property.codedata() != null && property.codedata().kind() != null
                        && property.codedata().kind().equals(ParameterData.Kind.PARAM_FOR_TYPE_INFER.name()))
                .findFirst()
                .orElse(null);
        // The policies are restored as their dropdowns; the remaining options (stepId) as advanced fields.
        String rawRetryPolicyValue = rawPropertyValue(currentProps, ActivityCallBuilder.RETRY_POLICY_PARAM);
        String rawApprovalPolicyValue = rawPropertyValue(currentProps, ApprovalPolicyForm.KEY);
        String retryPolicyType = policyMemberName(callNode.arguments(), ActivityCallBuilder.RETRY_POLICY_PARAM);
        String approvalPolicyType = policyMemberName(callNode.arguments(), ApprovalPolicyForm.KEY);
        Map<String, Property> savedOptionProps = new LinkedHashMap<>();
        for (Map.Entry<String, Property> entry : currentProps.entrySet()) {
            if (!EXCLUDED_CALL_ACTIVITY_PARAMS.contains(entry.getKey())) {
                savedOptionProps.put(entry.getKey(),
                        Property.Builder.copyFrom(entry.getValue()).advanced(true).build());
            }
        }
        currentProps.clear();

        BuiltinActivityStrategy strategy = ActivityCallBuilder.getBuiltinStrategy(builtinSymbol);

        // Pass 1: collect source field values, normalising keys and expanding nested records.
        Map<String, String> srcValues = new LinkedHashMap<>();
        // Email EmailOptions fields expanded from the nested options: {...} record
        Map<String, String> emailOptions = new LinkedHashMap<>();

        for (MappingFieldNode field : ((MappingConstructorExpressionNode) secondExpr).fields()) {
            if (!(field instanceof SpecificFieldNode sf)) {
                continue;
            }
            // A keyword field name is keyword-escaped in source ('from) but plain everywhere else.
            String key = ParamUtils.removeLeadingSingleQuote(sf.fieldName().toString().trim());
            String value = sf.valueExpr().map(n -> n.toSourceCode().strip()).orElse("");

            // Email: expand options: {...} into flat entries keyed by EmailOptions field name.
            if (BUILTIN_EMAIL_FUNCTION.equals(builtinSymbol) && "options".equals(key)
                    && sf.valueExpr().isPresent()
                    && sf.valueExpr().get().kind() == SyntaxKind.MAPPING_CONSTRUCTOR) {
                MappingConstructorExpressionNode optRecord =
                        (MappingConstructorExpressionNode) sf.valueExpr().get();
                for (MappingFieldNode optField : optRecord.fields()) {
                    if (!(optField instanceof SpecificFieldNode optSf)) {
                        continue;
                    }
                    String optKey = optSf.fieldName().toString().trim();
                    String optVal = optSf.valueExpr().map(n -> n.toSourceCode().strip()).orElse("");
                    emailOptions.put(optKey, optVal);
                }
            } else {
                srcValues.put(key, value);
            }
        }

        // Pass 2: rebuild properties with template-correct shapes and source values.

        // Connection — always present
        String connValue = srcValues.getOrDefault(Property.CONNECTION_KEY, "NEW_CONNECTION");
        nodeBuilder.properties().connectionSelector(
                connValue,
                strategy != null ? strategy.searchNodesKind() : null,
                strategy != null ? strategy.connectors() : null);
        // Show the connector icon on the connection arrow the diagram draws for this node.
        applyActivityConnectionIcon(connValue);

        switch (builtinSymbol) {
            case BUILTIN_REST_FUNCTION -> populateRestProperties(srcValues);
            case BUILTIN_SOAP_FUNCTION -> populateSoapProperties(srcValues);
            case BUILTIN_EMAIL_FUNCTION -> populateEmailProperties(srcValues, emailOptions);
            default -> {
                // Unknown builtin — best-effort: emit remaining fields as expressions
                for (Map.Entry<String, String> e : srcValues.entrySet()) {
                    if (Property.CONNECTION_KEY.equals(e.getKey())) {
                        continue;
                    }
                    nodeBuilder.properties().custom()
                            .metadata().label(e.getKey()).description("").stepOut()
                            .type().fieldType(Property.ValueType.EXPRESSION).selected(true).stepOut()
                            .value(e.getValue()).editable().stepOut()
                            .addProperty(e.getKey());
                }
            }
        }

        String typeText = typedBindingPatternNode != null
                ? typedBindingPatternNode.typeDescriptor().toSourceCode().strip() : "json";
        if (BUILTIN_REST_FUNCTION.equals(builtinSymbol) || BUILTIN_SOAP_FUNCTION.equals(builtinSymbol)) {
            String varText = typedBindingPatternNode != null
                    ? typedBindingPatternNode.bindingPattern().toSourceCode().strip() : "result";
            nodeBuilder.properties().custom()
                    .metadata()
                        .label(Property.RESULT_NAME)
                        .description(Property.RESULT_DOC)
                        .stepOut()
                    .value(varText)
                    .type().fieldType(Property.ValueType.IDENTIFIER).selected(true).stepOut()
                    .editable(true)
                    .stepOut()
                    .addProperty(Property.VARIABLE_KEY);
        }
        if (BUILTIN_REST_FUNCTION.equals(builtinSymbol) && savedInferredType != null
                && savedInferredType.codedata() != null && savedInferredType.codedata().originalName() != null) {
            nodeBuilder.properties().build().put(savedInferredType.codedata().originalName(),
                    Property.Builder.copyFrom(savedInferredType)
                            .value(typeText)
                            .advanced(false)
                            .build());
        }

        ActivityCallBuilder.addCheckErrorProperty(nodeBuilder, isCheckedCall(callNode));

        // The options and the policies follow the call's fields, in the signature's order.
        nodeBuilder.properties().build().putAll(savedOptionProps);
        addNormalizedPolicyProperties(rawApprovalPolicyValue, rawRetryPolicyValue,
                approvalPolicyType, retryPolicyType);
    }

    private static String rawPropertyValue(Map<String, Property> properties, String key) {
        Property property = properties.get(key);
        return property == null || property.value() == null ? null : property.value().toString();
    }

    // Both policies as their dropdowns, approval first as CallActivityOptions declares them. The
    // member names come from the compiler: the module, not the form, decides which member of a
    // policy union a literal declares.
    private void addNormalizedPolicyProperties(String rawApprovalPolicy, String rawRetryPolicy,
                                               String approvalMember, String retryMember) {
        ApprovalPolicyForm.Form approval = ApprovalPolicyForm.normalize(rawApprovalPolicy, approvalMember);
        ApprovalPolicyForm.addFormProperties(nodeBuilder, approval.dropdownValue(), approval.review(), true,
                approval.expression());
        addNormalizedRetryPolicyProperties(rawRetryPolicy, retryMember);
    }

    /**
     * The name of the policy-union member a named argument declares, as the compiler resolves it, or
     * {@code null} when the argument is absent or its type cannot be resolved. Only a literal is
     * resolved: a reference is not a shape the form can edit whatever its type, so it opens under
     * the expression option regardless.
     *
     * @param args    the call's arguments
     * @param argName the policy argument to resolve
     * @return the bare member name, or {@code null}
     */
    private String policyMemberName(SeparatedNodeList<FunctionArgumentNode> args, String argName) {
        for (FunctionArgumentNode arg : args) {
            if (!(arg instanceof NamedArgumentNode named)
                    || !argName.equals(named.argumentName().name().text())) {
                continue;
            }
            if (named.expression().kind() != SyntaxKind.MAPPING_CONSTRUCTOR) {
                return null;
            }
            return semanticModel.typeOf(named.expression()).flatMap(TypeSymbol::getName).orElse(null);
        }
        return null;
    }

    /**
     * Normalizes a raw retryPolicy source value (e.g. {@code "workflow:NoRetry"} or
     * {@code "{maxRetries: 3, retryDelay: 1.0}"}) into the DROPDOWN_CHOICE value + sub-fields,
     * then adds them as root-level properties on the current nodeBuilder.
     */
    private void addNormalizedRetryPolicyProperties(String rawValue, String resolvedMember) {
        RetryPolicyForm form = normalizeRetryPolicy(rawValue, resolvedMember);
        ActivityCallBuilder.addRetryPolicyFormProperties(nodeBuilder, form.dropdownValue(),
                form.maxRetries(), form.retryDelay(), form.retryBackoff(), form.maxRetryDelay(),
                form.review(), form.expression());
    }

    // The retry-policy form's decomposition of a raw retryPolicy source value: the dropdown
    // selection plus its sub-field values, or the source itself under the expression option.
    record RetryPolicyForm(String dropdownValue, String maxRetries, String retryDelay,
                           String retryBackoff, String maxRetryDelay,
                           ActivityCallBuilder.ReviewFormValues review, String expression) {
    }

    static RetryPolicyForm normalizeRetryPolicy(String rawValue) {
        return normalizeRetryPolicy(rawValue, null);
    }

    /**
     * Reads a {@code retryPolicy} source value into the dropdown selection and its sub-fields.
     *
     * @param rawValue       the source, possibly {@code null}
     * @param resolvedMember the union member the compiler resolved a record literal to, or
     *                       {@code null} when it could not be resolved — the fields the literal
     *                       carries then decide, as they did before the type was available
     * @return the form's view of it
     */
    static RetryPolicyForm normalizeRetryPolicy(String rawValue, String resolvedMember) {
        String dropdownValue = ActivityCallBuilder.NO_RETRY_VALUE;
        String maxRetries = "", retryDelay = "", retryBackoff = "", maxRetryDelay = "", expression = "";
        ActivityCallBuilder.ReviewFormValues review = ActivityCallBuilder.ReviewFormValues.empty();

        if (rawValue != null && !rawValue.isBlank()) {
            String trimmed = rawValue.trim();
            if (trimmed.startsWith("{")) {
                Map<String, String> fields = WorkflowUtil.parseRecordLiteral(rawValue);
                // Three shapes share one union. The compiler names the one this literal declares;
                // only when it could not are they told apart by the fields they carry, the way the
                // plugin and the runtime tell them: an audience makes a review, attempts make
                // retries, both make retries followed by a review.
                String member = retryMemberFor(resolvedMember, fields);
                if (member == null) {
                    // A member of the union the form has no option for — a shape added to the
                    // module since. Carried as source rather than filed under the wrong option.
                    return new RetryPolicyForm(FromExpressionOption.VALUE, "", "", "", "",
                            ActivityCallBuilder.ReviewFormValues.empty(), trimmed);
                }
                boolean audience = ActivityCallBuilder.MANUAL_RETRY_VALUE.equals(member)
                        || ActivityCallBuilder.RETRY_BEFORE_REVIEW_VALUE.equals(member);
                boolean attempts = ActivityCallBuilder.AUTO_RETRY_VALUE.equals(member)
                        || ActivityCallBuilder.RETRY_BEFORE_REVIEW_VALUE.equals(member);
                dropdownValue = member;
                if (audience) {
                    review = new ActivityCallBuilder.ReviewFormValues(
                            nilAsBlank(fields.getOrDefault(USER_ROLES_FIELD, "")),
                            fields.getOrDefault(WorkflowUtil.USERS_KEY, ""),
                            fields.getOrDefault(WorkflowUtil.EXCLUDED_USERS_KEY, ""),
                            fields.getOrDefault(WorkflowUtil.EXCLUDED_ROLES_KEY, ""),
                            fields.getOrDefault(WorkflowUtil.ADMINISTRATOR_ROLES_KEY, ""),
                            fields.getOrDefault(WorkflowUtil.ADMINISTRATOR_USERS_KEY, ""),
                            reviewText(fields.get("title")),
                            reviewText(fields.get("description")),
                            fields.getOrDefault("timeout", ""));
                }
                if (attempts) {
                    maxRetries = fields.getOrDefault(ActivityCallBuilder.MAX_RETRIES_KEY, "");
                    retryDelay = fields.getOrDefault(ActivityCallBuilder.RETRY_DELAY_KEY, "");
                    retryBackoff = fields.getOrDefault(ActivityCallBuilder.RETRY_BACKOFF_KEY, "");
                    maxRetryDelay = fields.getOrDefault(ActivityCallBuilder.MAX_RETRY_DELAY_KEY, "");
                }
            } else if (trimmed.equals("()")
                    || isRetryPolicySentinel(trimmed, "NoRetry", "NoAutomaticRetry")) {
                dropdownValue = ActivityCallBuilder.NO_RETRY_VALUE;
            } else if (isRetryPolicySentinel(trimmed, "ManualRetry", "HumanReview")
                    || trimmed.equals("[]")) {
                // The sentinel forms of Human Review with no roles attached: any role may decide.
                dropdownValue = ActivityCallBuilder.MANUAL_RETRY_VALUE;
            } else if (isRoleLiteral(trimmed)) {
                // Releases before the review record declared `HumanReview` as `string|string[]`,
                // so a review scoped to reviewer role(s) reads as a bare string or list of
                // strings. Still read, so a program written against them opens in the form; the
                // form itself writes the record.
                dropdownValue = ActivityCallBuilder.MANUAL_RETRY_VALUE;
                review = ActivityCallBuilder.ReviewFormValues.ofRoles(trimmed);
            } else {
                // Any other expression — a const, variable or call producing the policy — is not a
                // shape the form can edit. It opens under the expression option and is written
                // back verbatim instead of being reinterpreted and re-emitted as something else.
                dropdownValue = FromExpressionOption.VALUE;
                expression = trimmed;
            }
        }
        return new RetryPolicyForm(dropdownValue, maxRetries, retryDelay, retryBackoff,
                maxRetryDelay, review, expression);
    }

    // `userRoles: ()` says the users alone decide; the form shows that as an empty roles field.
    private static String nilAsBlank(String value) {
        return "()".equals(value.trim()) ? "" : value;
    }

    // Whether the retryPolicy source is a literal reviewer role (a string) or role list, the two
    // shapes a `string|string[]` HumanReview takes.
    private static boolean isRoleLiteral(String expression) {
        return (expression.startsWith("\"") && expression.endsWith("\""))
                || (expression.startsWith("[") && expression.endsWith("]"));
    }

    /** The field that tells a record-shaped review from an AutoRetry. */
    private static final String USER_ROLES_FIELD = "userRoles";

    /**
     * A review's title or description as the form holds it, and in which mode.
     *
     * <p>A string literal is shown as the text it denotes: the quotes and the escapes belong to the
     * source, not to the value. {@link WorkflowUtil#stringLiteralText} is the one inverse of the
     * encoder the form writes with ({@link WorkflowUtil#stringLiteral}), so a title carrying a quote
     * or a line break survives a read and a save unchanged instead of gaining a backslash on each
     * edit.
     *
     * <p>Decoding is also what settles the mode, since that method returns anything which is not a
     * string literal unchanged: a value it altered was a literal — text mode — and one it left alone
     * is the form's own source. Recording that here is the only chance to; once the quotes are off,
     * {@code reviewTitle} could equally be a literal's text or a variable of that name.
     */
    private static ActivityCallBuilder.ReviewText reviewText(String literal) {
        return ActivityCallBuilder.ReviewText.fromSource(literal);
    }

    // The module's names for the retry-policy union members the form has options for.
    private static final Map<String, String> RETRY_MEMBER_OPTIONS = Map.of(
            "AutoRetry", ActivityCallBuilder.AUTO_RETRY_VALUE,
            "ReviewTaskDefinition", ActivityCallBuilder.MANUAL_RETRY_VALUE,
            "RetryBeforeReview", ActivityCallBuilder.RETRY_BEFORE_REVIEW_VALUE);

    /**
     * The option a record literal belongs to: the compiler's answer when it resolved the member,
     * and the fields the literal carries when it did not. {@code null} when the compiler named a
     * member the form has no option for.
     */
    private static String retryMemberFor(String resolvedMember, Map<String, String> fields) {
        if (resolvedMember != null) {
            return RETRY_MEMBER_OPTIONS.get(resolvedMember);
        }
        boolean audience = fields.containsKey(USER_ROLES_FIELD) || fields.containsKey(WorkflowUtil.USERS_KEY);
        // Every tuning field has a default, so any one of them alone still declares attempts.
        boolean attempts = fields.containsKey(ActivityCallBuilder.MAX_RETRIES_KEY)
                || fields.containsKey(ActivityCallBuilder.RETRY_DELAY_KEY)
                || fields.containsKey(ActivityCallBuilder.RETRY_BACKOFF_KEY)
                || fields.containsKey(ActivityCallBuilder.MAX_RETRY_DELAY_KEY);
        if (audience) {
            return attempts ? ActivityCallBuilder.RETRY_BEFORE_REVIEW_VALUE
                    : ActivityCallBuilder.MANUAL_RETRY_VALUE;
        }
        return ActivityCallBuilder.AUTO_RETRY_VALUE;
    }

    // Whether the expression IS one of the named policy sentinels, bare or module-qualified.
    // Exact identifier matching, not substring containment: a user variable that merely contains
    // a sentinel word (`defaultNoRetryPolicy`) is an opaque expression and must round-trip
    // verbatim through the expression option.
    private static boolean isRetryPolicySentinel(String expression, String... sentinelNames) {
        String bare = WorkflowUtil.stripModulePrefix(expression);
        for (String sentinel : sentinelNames) {
            if (sentinel.equals(bare)) {
                return true;
            }
        }
        return false;
    }

    /** Rebuilds REST-specific form properties from source values, preserving template shapes. */
    private void populateRestProperties(Map<String, String> src) {
        // method — the dropdown for a literal method, the expression option for anything else
        RestActivityStrategy.addMethodProperties(nodeBuilder,
                RestActivityStrategy.MethodSelection.fromSource(src.get(RestActivityStrategy.METHOD_KEY)),
                src.getOrDefault(RestActivityStrategy.MESSAGE_KEY, ""));

        // path — TEXT/EXPRESSION; detect existing string-literal to set mode correctly
        addDualTypeProperty(src, RestActivityStrategy.PATH_KEY,
                "Path", "Resource path appended to the connection's base URL (e.g., \"/users/1\")",
                "/users/1", "string", DualTypeUse.OPTIONAL);

        // Hidden top-level message property — value store for method-driven dynamic sub-field.
        String message = src.getOrDefault(RestActivityStrategy.MESSAGE_KEY, "");
        nodeBuilder.properties().custom()
                .metadata().label(RestActivityStrategy.MESSAGE_LABEL)
                    .description(RestActivityStrategy.MESSAGE_DESCRIPTION).stepOut()
                .type().fieldType(Property.ValueType.EXPRESSION)
                    .ballerinaType("http:RequestMessage").selected(true).stepOut()
                .value(message).editable(true).optional(true).hidden(true)
                .stepOut().addProperty(RestActivityStrategy.MESSAGE_KEY);

        // headers — advanced EXPRESSION
        String headers = src.getOrDefault(RestActivityStrategy.HEADERS_KEY, "");
        nodeBuilder.properties().custom()
                .metadata().label("Headers").description("Optional request headers").stepOut()
                .type().fieldType(Property.ValueType.EXPRESSION)
                    .ballerinaType("map<string|string[]>?").selected(true).stepOut()
                .value(headers).editable(true).optional(true).advanced(true)
                .stepOut().addProperty(RestActivityStrategy.HEADERS_KEY);
    }

    /** Rebuilds SOAP-specific form properties from source values, preserving template shapes. */
    private void populateSoapProperties(Map<String, String> src) {
        // body — REQUIRED EXPRESSION
        String body = src.getOrDefault(SoapActivityStrategy.BODY_KEY, "");
        nodeBuilder.properties().custom()
                .metadata().label("Body").description("SOAP envelope as xml").stepOut()
                .type().fieldType(Property.ValueType.EXPRESSION).ballerinaType("xml").selected(true).stepOut()
                .codedata().kind(ParameterData.Kind.REQUIRED.name()).stepOut()
                .value(body).editable(true)
                .stepOut().addProperty(SoapActivityStrategy.BODY_KEY);

        // action — dual TEXT/EXPRESSION (like path: detect string literals)
        addDualTypeProperty(src, SoapActivityStrategy.ACTION_KEY,
                "Action",
                "SOAPAction header. Required for SOAP 1.1 endpoints; optional for SOAP 1.2.",
                "http://tempuri.org/Add", "string", DualTypeUse.OPTIONAL_ADVANCED);

        // headers — advanced EXPRESSION
        String headers = src.getOrDefault(SoapActivityStrategy.HEADERS_KEY, "");
        nodeBuilder.properties().custom()
                .metadata().label("Headers").description("Additional HTTP headers").stepOut()
                .type().fieldType(Property.ValueType.EXPRESSION)
                    .ballerinaType("map<string|string[]>").selected(true).stepOut()
                .value(headers).editable(true).optional(true).advanced(true)
                .stepOut().addProperty(SoapActivityStrategy.HEADERS_KEY);

        // path — TEXT/EXPRESSION, advanced
        addDualTypeProperty(src, SoapActivityStrategy.PATH_KEY,
                "Path", "Optional resource path appended to the connection's base URL",
                "", "string", DualTypeUse.OPTIONAL_ADVANCED);
    }

    /** Rebuilds Email-specific form properties from source values, preserving template shapes. */
    private void populateEmailProperties(Map<String, String> src, Map<String, String> opts) {
        // to/subject/'from/body are TEXT/EXPRESSION dual-typed: a string literal (or an absent
        // argument) reopens the form in text mode, anything else in expression mode. The order must
        // match EmailActivityStrategy.setFormProperties — properties are kept in insertion order, so
        // it is the order the form renders in.
        addDualTypeProperty(src, EmailActivityStrategy.TO_KEY,
                "To", "Recipient email address (or list of addresses)", "", "string|string[]",
                DualTypeUse.REQUIRED);
        addDualTypeProperty(src, EmailActivityStrategy.SUBJECT_KEY,
                "Subject", "Email subject line", "", "string", DualTypeUse.REQUIRED);
        addDualTypeProperty(src, EmailActivityStrategy.FROM_KEY,
                "From", "Sender address", "", "string", DualTypeUse.REQUIRED);
        addDualTypeProperty(src, EmailActivityStrategy.BODY_KEY,
                "Body", "Plain-text body of the email", "", "string", DualTypeUse.REQUIRED);

        // EmailOptions fields — all optional, advanced
        addOptionalAdvancedExpression(opts, "cc",
                EmailActivityStrategy.CC_KEY, "CC", "Optional CC recipient(s)", "string|string[]?");
        addOptionalAdvancedExpression(opts, "bcc",
                EmailActivityStrategy.BCC_KEY, "BCC", "Optional BCC recipient(s)", "string|string[]?");
        addOptionalAdvancedExpression(opts, "htmlBody",
                EmailActivityStrategy.HTML_BODY_KEY, "HTML Body",
                "Optional HTML body (sent alongside the plain-text body)", "string?");
        addOptionalAdvancedExpression(opts, "contentType",
                EmailActivityStrategy.CONTENT_TYPE_KEY, "Content Type",
                "MIME content type override (e.g., \"text/plain\")", "string?");
        addOptionalAdvancedExpression(opts, "headers",
                EmailActivityStrategy.EMAIL_HEADERS_KEY, "Email Headers",
                "Additional mail headers as map<string>", "map<string>?");
        addOptionalAdvancedExpression(opts, "replyTo",
                EmailActivityStrategy.REPLY_TO_KEY, "Reply To",
                "Optional Reply-To address(es)", "string|string[]?");
        addOptionalAdvancedExpression(opts, "sender",
                EmailActivityStrategy.SENDER_KEY, "Sender",
                "Sender address (used when the envelope sender differs from From)", "string?");
    }

    /** Adds an optional advanced EXPRESSION property, reading its value from opts by optKey. */
    private void addOptionalAdvancedExpression(Map<String, String> opts, String optKey,
                                               String propKey, String label,
                                               String description, String ballerinaType) {
        String value = opts != null ? opts.getOrDefault(optKey, "") : "";
        nodeBuilder.properties().custom()
                .metadata().label(label).description(description).stepOut()
                .type().fieldType(Property.ValueType.EXPRESSION)
                    .ballerinaType(ballerinaType).selected(true).stepOut()
                .value(value).editable(true).optional(true).advanced(true)
                .stepOut().addProperty(propKey);
    }

    /** How a dual TEXT/EXPRESSION property is exposed on the form. */
    private enum DualTypeUse {
        /** A REQUIRED parameter: always shown, never optional. */
        REQUIRED,
        /** An optional parameter, shown alongside the rest of the form. */
        OPTIONAL,
        /** An optional parameter kept behind the form's "advanced" disclosure. */
        OPTIONAL_ADVANCED
    }

    /**
     * Adds a dual TEXT/EXPRESSION property. The TEXT type is selected when the source value is a
     * Ballerina double-quoted string literal (the quotes are stripped for display), or when the
     * argument is absent altogether; EXPRESSION otherwise. Mirrors the node template built by the
     * builtin activity strategies, so a saved node reopens in the mode it was entered in and an
     * untouched field opens in the same mode a fresh node would.
     *
     * @param expressionType the ballerinaType advertised by the EXPRESSION type (the TEXT type is
     *                       always {@code string})
     * @param use            how the form exposes the property
     */
    private void addDualTypeProperty(Map<String, String> src, String key, String label,
                                     String description, String placeholder, String expressionType,
                                     DualTypeUse use) {
        String value = src.getOrDefault(key, "");
        // The write side re-quotes on exactly this predicate (BuiltinActivityStrategy.addQuotedArg
        // via isTextSelected), so sharing it is what keeps a read-save cycle a no-op.
        boolean isStringLit = BuiltinActivityStrategy.isBallerinaStringExpression(value);
        String displayValue = isStringLit ? value.substring(1, value.length() - 1) : value;
        // An absent argument carries no evidence of the entry mode, so fall back to the strategies'
        // template default (TEXT) rather than reopening the field in the expression editor.
        boolean textSelected = isStringLit || value.isEmpty();

        Property.Builder<FormBuilder<NodeBuilder>> builder = nodeBuilder.properties().custom()
                .metadata().label(label).description(description).stepOut()
                .type().fieldType(Property.ValueType.TEXT).ballerinaType("string")
                    .selected(textSelected).stepOut()
                .type().fieldType(Property.ValueType.EXPRESSION).ballerinaType(expressionType)
                    .selected(!textSelected).stepOut()
                .value(displayValue).placeholder(placeholder)
                .editable(true)
                .optional(use != DualTypeUse.REQUIRED)
                .advanced(use == DualTypeUse.OPTIONAL_ADVANCED);
        if (use == DualTypeUse.REQUIRED) {
            // codedata() caches the child builder on the parent and kind() sets the field, so the
            // property is fully configured without stepping back out.
            builder.codedata().kind(ParameterData.Kind.REQUIRED.name());
        }
        builder.stepOut().addProperty(key);
    }

    // An unchecked wait declares `T|error`; the event is a future of `T`, which the builder widens again.
    private static Node withoutErrorMember(Node typeDesc) {
        if (typeDesc instanceof UnionTypeDescriptorNode union) {
            if (union.rightTypeDesc().kind() == SyntaxKind.ERROR_TYPE_DESC) {
                return union.leftTypeDesc();
            }
            if (union.leftTypeDesc().kind() == SyntaxKind.ERROR_TYPE_DESC) {
                return union.rightTypeDesc();
            }
        }
        return typeDesc;
    }

    /**
     * Populates DATA_WAITS_KEY property for a simple wait expression (check wait data.dataName).
     */
    private void populateSimpleWaitDataProperties(WaitActionNode waitActionNode) {
        Node waitFutureExpr = waitActionNode.waitFutureExpr();
        if (waitFutureExpr.kind() != SyntaxKind.FIELD_ACCESS) {
            return;
        }
        FieldAccessExpressionNode fieldAccess = (FieldAccessExpressionNode) waitFutureExpr;
        String dataName = fieldAccess.fieldName().toSourceCode().strip();

        if (typedBindingPatternNode != null) {
            String variableName = typedBindingPatternNode.bindingPattern().toSourceCode().strip();
            Node typeDesc = typedBindingPatternNode.typeDescriptor();
            boolean isNilable = typeDesc.kind() == SyntaxKind.OPTIONAL_TYPE_DESC;
            Node bareTypeDesc = isNilable ? ((OptionalTypeDescriptorNode) typeDesc).typeDescriptor() : typeDesc;
            if (!isCheckedCall(waitActionNode)) {
                bareTypeDesc = withoutErrorMember(bareTypeDesc);
            }
            String dataType = bareTypeDesc.toSourceCode().strip();
            LineRange dataTypeRange = bareTypeDesc.lineRange();
            buildDataWaitsProperty(List.of(new DataWaitEntry(variableName, dataType, dataName, dataTypeRange)));
            addOptionalFlagProperty(isNilable, false);
        }

        ((WaitDataBuilder) nodeBuilder).addAdvancedProperties(fileModule()
                .orElse(project.currentPackage().getDefaultModule()), workspaceManager, filePath);
    }

    /**
     * Populates DATA_WAITS_KEY property for an await remote call (ctx->await([data.d1, data.d2])).
     * Removes the generic futures/T properties and keeps minCount/timeout.
     */
    private void populateAwaitWaitDataProperties(RemoteMethodCallActionNode remoteMethodCallActionNode) {
        // Remove generic properties that don't match WaitDataBuilder expectations
        Map<String, Property> properties = nodeBuilder.properties().build();
        properties.keySet().removeIf(EXCLUDED_KEYS::contains);

        // Parse the first argument (futures array) to extract data field references
        SeparatedNodeList<FunctionArgumentNode> args = remoteMethodCallActionNode.arguments();
        List<DataWaitEntry> entries = new ArrayList<>();

        if (!args.isEmpty() && args.get(0) instanceof PositionalArgumentNode positionalArg) {
            ExpressionNode futuresExpr = positionalArg.expression();
            // Expected: [data.field1, data.field2]
            if (futuresExpr.kind() == SyntaxKind.LIST_CONSTRUCTOR) {
                ListConstructorExpressionNode listNode = (ListConstructorExpressionNode) futuresExpr;
                for (Node member : listNode.expressions()) {
                    if (member.kind() == SyntaxKind.FIELD_ACCESS) {
                        FieldAccessExpressionNode fieldAccess = (FieldAccessExpressionNode) member;
                        entries.add(new DataWaitEntry("", "",
                                fieldAccess.fieldName().toSourceCode().strip(), null));
                    }
                }
            }
        }

        // Extract variable names and types from typedBindingPatternNode
        // Tuple: [Type1, Type2] [var1, var2] = check ctx->await([data.f1, data.f2]);
        populateDataEntries(entries);
        buildDataWaitsProperty(entries);
        addOptionalFlagProperty(false, isMinCountLessThanEntries(entries.size()));
    }

    /**
     * Extracts variable names and types from a tuple binding pattern and updates the entries.
     */
    private void populateDataEntries(List<DataWaitEntry> entries) {
        if (typedBindingPatternNode == null) {
            return;
        }

        // Extract types from tuple type descriptor: [Type1, Type2]
        // Strip any trailing '?' (nilable/optional type) from each member — bare type is stored.
        Node typeDesc = typedBindingPatternNode.typeDescriptor();
        List<String> types = new ArrayList<>();
        List<LineRange> typeRanges = new ArrayList<>();
        if (typeDesc.kind() == SyntaxKind.TUPLE_TYPE_DESC) {
            TupleTypeDescriptorNode tupleType = (TupleTypeDescriptorNode) typeDesc;
            for (Node memberType : tupleType.memberTypeDesc()) {
                if (memberType.kind() != SyntaxKind.COMMA_TOKEN) {
                    boolean isNilable = memberType.kind() == SyntaxKind.OPTIONAL_TYPE_DESC;
                    Node bareType = isNilable ? ((OptionalTypeDescriptorNode) memberType).typeDescriptor() : memberType;
                    types.add(bareType.toSourceCode().strip());
                    typeRanges.add(bareType.lineRange());
                }
            }
        }

        // Extract variable names from list binding pattern: [var1, var2]
        BindingPatternNode bindingPattern = typedBindingPatternNode.bindingPattern();
        List<String> varNames = new ArrayList<>();
        if (bindingPattern.kind() == SyntaxKind.LIST_BINDING_PATTERN) {
            ListBindingPatternNode listPattern = (ListBindingPatternNode) bindingPattern;
            for (BindingPatternNode member : listPattern.bindingPatterns()) {
                varNames.add(member.toSourceCode().strip());
            }
        }

        // Update entries with types, variable names, and line ranges
        for (int i = 0; i < entries.size(); i++) {
            String type = i < types.size() ? types.get(i) : "";
            String varName = i < varNames.size() ? varNames.get(i) : "";
            LineRange typeRange = i < typeRanges.size() ? typeRanges.get(i) : null;
            entries.set(i, entries.get(i).withVarAndType(varName, type, typeRange));
        }
    }

    /**
     * Adds the optional FLAG property to the current WAIT_DATA node builder.
     * For the simple-wait case the value reflects actual source nilability; for the tuple-await case
     * the value is always false and a diagnostic is attached when minCount < entry count.
     */
    private void addOptionalFlagProperty(boolean isNilable, boolean addDiagnostic) {
        nodeBuilder.properties().custom()
                .metadata()
                    .label(WaitDataBuilder.OPTIONAL_LABEL)
                    .description(WaitDataBuilder.OPTIONAL_DOC)
                    .stepOut()
                .type()
                    .fieldType(Property.ValueType.FLAG)
                    .selected(false)
                    .stepOut()
                .value(isNilable)
                .optional(false)
                .editable(true)
                .advanced(true)
                .hidden(false);
        if (addDiagnostic) {
            nodeBuilder.properties().custom()
                    .diagnostics()
                        .diagnostic(DiagnosticSeverity.ERROR, WaitDataBuilder.OPTIONAL_DOC);
        }
        nodeBuilder.properties().addProperty(WaitDataBuilder.OPTIONAL_KEY);
    }

    /**
     * Returns true when the minCount named-argument on the current await node is strictly less than
     * the number of data-wait entries (meaning partial completion is allowed and all types should be
     * nilable, but are not → diagnostic).
     */
    private boolean isMinCountLessThanEntries(int entryCount) {
        Map<String, Property> props = nodeBuilder.properties().build();
        Property minCountProp = props.get("minCount");
        if (minCountProp == null || minCountProp.value() == null) {
            return false;
        }
        try {
            int minCount = Integer.parseInt(minCountProp.value().toString().strip());
            return minCount < entryCount;
        } catch (NumberFormatException e) {
            return false;
        }
    }

    /**
     * Builds the DATA_WAITS_KEY repeatable property from a list of DataWaitEntry values.
     */
    private void buildDataWaitsProperty(List<DataWaitEntry> entries) {
        nodeBuilder.properties().nestedProperty();
        for (int i = 0; i < entries.size(); i++) {
            DataWaitEntry entry = entries.get(i);
            nodeBuilder.properties().nestedProperty();

            nodeBuilder.properties().custom()
                    .metadata().label(WaitDataBuilder.DATA_RECEIVE_VAR_NAME)
                        .description(WaitDataBuilder.DATA_RECEIVE_VAR_DOC).stepOut()
                    .value(entry.variableName)
                    .editable(true)
                    .stepOut()
                    .addProperty(Property.VARIABLE_KEY);

            nodeBuilder.properties().custom()
                    .metadata().label(WaitDataBuilder.DATA_TYPE_LABEL)
                        .description(WaitDataBuilder.DATA_TYPE_DOC).stepOut()
                    .value(entry.dataType)
                    .editable(true)
                    .stepOut()
                    .addProperty(WaitDataBuilder.DATA_TYPE_KEY, entry.dataTypeRange);

            nodeBuilder.properties().custom()
                    .metadata().label(WaitDataBuilder.DATA_NAME_LABEL)
                        .description(WaitDataBuilder.DATA_NAME_DOC).stepOut()
                    .value(entry.dataName)
                    .editable(true)
                    .stepOut()
                    .addProperty(WaitDataBuilder.DATA_NAME_KEY);

            nodeBuilder.properties().endNestedProperty(Property.ValueType.FIXED_PROPERTY,
                    String.valueOf(i), WaitDataBuilder.DATA_WAITS_LABEL, WaitDataBuilder.DATA_WAITS_DOC);
        }
        nodeBuilder.properties().endNestedProperty(Property.ValueType.REPEATABLE_PROPERTY,
                WaitDataBuilder.DATA_WAITS_KEY, WaitDataBuilder.DATA_WAITS_LABEL, WaitDataBuilder.DATA_WAITS_DOC,
                WaitDataBuilder.getDataWaitSchema(), false, false);
    }

    private record DataWaitEntry(String variableName, String dataType, String dataName, LineRange dataTypeRange) {
        DataWaitEntry withVarAndType(String variableName, String dataType, LineRange dataTypeRange) {
            return new DataWaitEntry(variableName, dataType, this.dataName, dataTypeRange);
        }
    }

    private boolean isWorkflowWaitData(WaitActionNode waitActionNode) {
        Node waitFutureExpr = waitActionNode.waitFutureExpr();
        // For workflow data, we expect: wait events.dataName
        if (waitFutureExpr.kind() != SyntaxKind.FIELD_ACCESS) {
            return false;
        }

        FieldAccessExpressionNode fieldAccess = (FieldAccessExpressionNode) waitFutureExpr;
        ExpressionNode expression = fieldAccess.expression();
        // Check if the variable being accessed is named "events"
        if (expression.kind() != SyntaxKind.SIMPLE_NAME_REFERENCE) {
            return false;
        }

        Node parent = waitActionNode.parent();
        while (parent != null) {
            if (parent.kind() == SyntaxKind.FUNCTION_DEFINITION) {
                if (isWorkflowFunction(semanticModel.symbol(parent).orElse(null))) {
                    SeparatedNodeList<ParameterNode> parameters =
                            ((FunctionDefinitionNode) parent).functionSignature().parameters();
                    if (parameters.isEmpty()) {
                        return false;
                    }
                    ParameterNode lastParam = parameters.get(parameters.size() - 1);
                    if (lastParam.kind() == SyntaxKind.REQUIRED_PARAM) {
                        RequiredParameterNode requiredParameterNode = (RequiredParameterNode) lastParam;
                        SimpleNameReferenceNode nameRef = (SimpleNameReferenceNode) expression;
                        Optional<Token> paramName = requiredParameterNode.paramName();
                        return paramName.isPresent() && paramName.get().text().equals(nameRef.name().text());
                    }
                }
                return false;
            }
            parent = parent.parent();
        }
        return false;
    }

    private boolean isClassField(ExpressionNode expr) {
        if (expr.kind() == SyntaxKind.FIELD_ACCESS) {
            return ((FieldAccessExpressionNode) expr).expression().toSourceCode().trim().equals("self");
        }
        return false;
    }

    private FunctionDefinitionNode getParentFunction(NonTerminalNode node) {
        NonTerminalNode currentNode = node;
        while (currentNode != null && currentNode.kind() != SyntaxKind.OBJECT_METHOD_DEFINITION &&
                currentNode.kind() != SyntaxKind.FUNCTION_DEFINITION) {
            currentNode = currentNode.parent();
        }
        return currentNode instanceof FunctionDefinitionNode ? (FunctionDefinitionNode) currentNode : null;
    }

    private NonTerminalNode getParentNode(NonTerminalNode node) {
        NonTerminalNode currentNode = node;
        while (currentNode != null && currentNode.kind() != SyntaxKind.SERVICE_DECLARATION &&
                currentNode.kind() != SyntaxKind.CLASS_DEFINITION) {
            currentNode = currentNode.parent();
        }
        return currentNode;
    }

    private void setFunctionProperties(String functionName, ExpressionNode expressionNode,
                                       RemoteMethodCallActionNode remoteMethodCallActionNode,
                                       MethodSymbol functionSymbol, String objName,
                                       Map<String, Object> metadataData) {
        FunctionDataBuilder functionDataBuilder = new FunctionDataBuilder()
                .name(functionName)
                .functionSymbol(functionSymbol)
                .semanticModel(semanticModel)
                .userModuleInfo(moduleInfo)
                .workspaceManager(workspaceManager)
                .resolvedPackage(calleePackage(functionSymbol).orElse(null));
        FunctionData functionData = functionDataBuilder.build();

        nodeBuilder
                .symbolInfo(functionSymbol)
                .metadata()
                .label(functionName)
                .description(functionData.description())
                .stepOut()
                .codedata()
                .nodeInfo(remoteMethodCallActionNode)
                .object(objName)
                .symbol(functionName)
                .stepOut()
                .properties().callConnection(expressionNode, Property.CONNECTION_KEY, metadataData);
        processFunctionSymbol(remoteMethodCallActionNode, remoteMethodCallActionNode.arguments(), functionSymbol,
                functionData);
    }

    // Defaults are read from source for a callee in this package or workspace; the builder looks up the rest.
    private Optional<Package> calleePackage(MethodSymbol functionSymbol) {
        if (CommonUtils.isWithinPackage(functionSymbol, moduleInfo)) {
            return Optional.of(project.currentPackage());
        }
        // A sibling workspace package is not on Central, and a missed lookup is not cached.
        return functionSymbol.getModule().map(ModuleSymbol::id)
                .flatMap(id -> PackageUtil.findWorkspacePackage(project, id.orgName(), id.packageName(), null,
                        id.version()));
    }

    private String getDefaultMemoryManagerName(ClassSymbol classSymbol) {
        Optional<MethodSymbol> initMethodSymbol = classSymbol.initMethod();
        if (initMethodSymbol.isEmpty()) {
            return "";
        }
        Optional<List<ParameterSymbol>> optParams = initMethodSymbol.get().typeDescriptor().params();
        if (optParams.isEmpty()) {
            return "";
        }
        for (ParameterSymbol param : optParams.get()) {
            ParameterKind paramKind = param.paramKind();
            if (paramKind == ParameterKind.INCLUDED_RECORD) {
                TypeSymbol rawType = CommonUtils.getRawType(param.typeDescriptor());
                if (rawType.typeKind() != TypeDescKind.RECORD) {
                    break;
                }
                RecordFieldSymbol recordFieldSymbol =
                        ((RecordTypeSymbol) rawType).fieldDescriptors().get("memory");
                if (recordFieldSymbol == null) {
                    break;
                }
                if (recordFieldSymbol.hasDefaultValue()) {
                    // TODO: This should be derived from the default value of memory parameter
                    return "ai:MessageWindowChatMemory";
                }
            }
        }
        return "";
    }

    @Override
    public void visit(ClientResourceAccessActionNode clientResourceAccessActionNode) {
        if (forceAssign) {
            return;
        }
        Optional<Symbol> symbol = semanticModel.symbol(clientResourceAccessActionNode);
        if (symbol.isEmpty() || (symbol.get().kind() != SymbolKind.METHOD &&
                symbol.get().kind() != SymbolKind.RESOURCE_METHOD)) {
            handleExpressionNode(clientResourceAccessActionNode);
            return;
        }
        Optional<ClassSymbol> classSymbol = getClassSymbol(clientResourceAccessActionNode.expression());
        if (classSymbol.isEmpty()) {
            handleExpressionNode(clientResourceAccessActionNode);
            return;
        }

        String functionName = clientResourceAccessActionNode.methodName()
                .map(simpleNameReference -> simpleNameReference.name().text()).orElse("get");
        ExpressionNode expressionNode = clientResourceAccessActionNode.expression();
        SeparatedNodeList<FunctionArgumentNode> argumentNodes =
                clientResourceAccessActionNode.arguments().map(ParenthesizedArgList::arguments).orElse(null);

        MethodSymbol functionSymbol = (MethodSymbol) symbol.get();
        startNode(NodeKind.RESOURCE_ACTION_CALL, expressionNode.parent());

        SeparatedNodeList<Node> nodes = clientResourceAccessActionNode.resourceAccessPath();
        ParamUtils.ResourcePathTemplate resourcePathTemplate = ParamUtils.buildResourcePathTemplate(semanticModel,
                functionSymbol, semanticModel.types().ERROR);
        if (CommonUtils.isHttpModule(functionSymbol)) {
            String resourcePath = nodes.stream().map(Node::toSourceCode).collect(Collectors.joining("/"));
            String fullPath = "/" + resourcePath;
            nodeBuilder.properties().resourcePath(fullPath, true);
        } else {
            nodeBuilder.properties().resourcePath(resourcePathTemplate.resourcePathTemplate(), false);
            int idx = 0;
            for (int i = 0; i < nodes.size(); i++) {
                Node node = nodes.get(i);
                if (nodes.size() <= idx) {
                    break;
                }
                if (node instanceof ComputedResourceAccessSegmentNode computedResourceAccessSegmentNode) {
                    ExpressionNode expr = computedResourceAccessSegmentNode.expression();
                    ParameterData paramResult = resourcePathTemplate.pathParams().get(idx);
                    String unescapedParamName = ParamUtils.removeLeadingSingleQuote(paramResult.name());
                    nodeBuilder.properties()
                            .custom()
                                .metadata()
                                .label(paramResult.label())
                                .description(paramResult.description())
                                .stepOut()
                            .codedata()
                                .kind(paramResult.kind().name())
                                .originalName(paramResult.name())
                                .stepOut()
                            .value(expr.toSourceCode())
                            .typeWithExpression(paramResult.typeSymbol(), moduleInfo)
                            .editable()
                            .optional(paramResult.optional())
                            .advanced(paramResult.advanced())
                            .stepOut()
                            .addProperty(unescapedParamName);
                    idx++;
                }
            }
        }

        FunctionDataBuilder functionDataBuilder = new FunctionDataBuilder()
                .name(functionName)
                .functionSymbol(functionSymbol)
                .semanticModel(semanticModel)
                .userModuleInfo(moduleInfo)
                .workspaceManager(workspaceManager)
                .resolvedPackage(calleePackage(functionSymbol).orElse(null))
                .resourcePath(resourcePathTemplate.resourcePathTemplate())
                .functionResultKind(FunctionData.Kind.RESOURCE);
        FunctionData functionData = functionDataBuilder.build();
        Map<String, Object> metadataData = getConnectorMetadata(classSymbol.get());

        nodeBuilder.symbolInfo(functionSymbol)
                .metadata()
                    .label(functionName)
                    .description(functionData.description())
                    .stepOut()
                .codedata()
                    .nodeInfo(clientResourceAccessActionNode)
                    .object(classSymbol.get().getName().orElse(""))
                    .symbol(functionName)
                    .resourcePath(resourcePathTemplate.resourcePathTemplate())
                    .stepOut()
                .properties()
                .callConnection(expressionNode, Property.CONNECTION_KEY, metadataData)
                .data(this.typedBindingPatternNode, false, new HashSet<>());
        if (isPersistClient(classSymbol.get(), semanticModel)) {
            CommonUtils.getPersistDatabaseIcon(classSymbol.get())
                    .ifPresent(icon -> nodeBuilder.metadata().icon(icon));
        }
        processFunctionSymbol(clientResourceAccessActionNode, argumentNodes, functionSymbol, functionData);
    }

    private Map<String, Object> getPersistDataFromClient(ClassSymbol classSymbol) {
        Map<String, Object> persistData;
        if (isPersistClient(classSymbol, semanticModel)) {
            persistData = new HashMap<>();
            persistData.put(CONNECTOR_TYPE, PERSIST);
            getPersistModelFilePath(project.sourceRoot(), classSymbol)
                    .ifPresent(modelFile -> persistData.put(PERSIST_MODEL_FILE, modelFile));
        } else {
            persistData = null;
        }
        return persistData;
    }

    private Map<String, Object> getConnectorMetadata(ClassSymbol classSymbol) {
        Map<String, Object> persistData = getPersistDataFromClient(classSymbol);
        if (persistData != null) {
            return persistData;
        }
        String moduleName = classSymbol.getModule().map(ModuleSymbol::id).map(ModuleID::moduleName).orElse("");
        Map<String, Object> connectorData = new HashMap<>();
        connectorData.put(CONNECTOR_TYPE, ConnectorUtil.getConnectionCategory(moduleName));
        return connectorData;
    }

    /**
     * Sets the node icon to the connector icon of the module-level connection variable named
     * {@code connectionName}, so the connection arrow the diagram renders for a connection-backed
     * activity call shows the right connector. Best-effort: does nothing if the variable or its
     * client type cannot be resolved.
     */
    private void applyActivityConnectionIcon(String connectionName) {
        if (connectionName == null || connectionName.isEmpty()) {
            return;
        }
        for (Symbol symbol : semanticModel.moduleSymbols()) {
            if (symbol.kind() != SymbolKind.VARIABLE || !connectionName.equals(symbol.getName().orElse(""))) {
                continue;
            }
            WorkflowUtil.resolveConnectionClass(((VariableSymbol) symbol).typeDescriptor())
                    .flatMap(Symbol::getModule)
                    .ifPresent(module -> {
                        ModuleID id = module.id();
                        nodeBuilder.metadata().icon(
                                CommonUtils.generateIcon(id.orgName(), id.packageName(), id.version()));
                    });
            return;
        }
    }

    private void addRemainingParamsToPropertyMap(Map<String, ParameterData> funcParamMap,
                                                 boolean hasOnlyRestParams) {
        for (Map.Entry<String, ParameterData> entry : funcParamMap.entrySet()) {
            ParameterData paramResult = entry.getValue();
            if (paramResult.kind().equals(ParameterData.Kind.PARAM_FOR_TYPE_INFER)
                    || paramResult.kind().equals(ParameterData.Kind.INCLUDED_RECORD)) {
                continue;
            }

            String unescapedParamName = ParamUtils.removeLeadingSingleQuote(paramResult.name());
            Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder = nodeBuilder.properties().custom();
            customPropBuilder
                    .metadata()
                        .label(paramResult.label())
                        .description(paramResult.description())
                        .stepOut()
                    .codedata()
                        .kind(paramResult.kind().name())
                        .originalName(paramResult.name())
                        .stepOut()
                    .placeholder(paramResult.placeholder())
                    .defaultValue(paramResult.defaultValue())
                    .imports(paramResult.importStatements())
                    .editable()
                    .optional(paramResult.optional())
                    .advanced(paramResult.advanced());

            if (paramResult.kind() == ParameterData.Kind.INCLUDED_RECORD_REST) {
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
            } else if (paramResult.kind() == ParameterData.Kind.REST_PARAMETER) {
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
            } else {
                customPropBuilder.typeWithExpression(paramResult.typeSymbol(), moduleInfo);
            }
            customPropBuilder
                    .stepOut()
                    .addProperty(unescapedParamName);
        }
    }

    private void calculateFunctionArgs(Map<String, Node> namedArgValueMap,
                                       Queue<Node> positionalArgs,
                                       SeparatedNodeList<FunctionArgumentNode> argumentNodes) {
        if (argumentNodes != null) {
            for (FunctionArgumentNode argument : argumentNodes) {
                switch (argument.kind()) {
                    case NAMED_ARG -> {
                        NamedArgumentNode namedArgument = (NamedArgumentNode) argument;
                        // The compiler names a quoted parameter with or without its quote, so match without it.
                        namedArgValueMap.put(
                                ParamUtils.removeLeadingSingleQuote(namedArgument.argumentName().name().text()),
                                namedArgument.expression());
                    }
                    case POSITIONAL_ARG -> positionalArgs.add(((PositionalArgumentNode) argument).expression());
                    default -> {
                        // Ignore the default case
                    }
                }
            }
        }
    }

    // The agent editor edits each config field as its own property, so read `new ({...})` like named args.
    private static void spreadAgentConfigArg(Queue<Node> positionalArgs, Map<String, Node> namedArgValueMap) {
        if (positionalArgs.size() != 1 || !(positionalArgs.peek() instanceof MappingConstructorExpressionNode config)) {
            return;
        }
        Map<String, Node> fields = new LinkedHashMap<>();
        for (MappingFieldNode field : config.fields()) {
            if (!(field instanceof SpecificFieldNode specificField) || specificField.valueExpr().isEmpty()
                    || !(specificField.fieldName() instanceof Token)) {
                return;
            }
            fields.put(ParamUtils.removeLeadingSingleQuote(fieldNameText(specificField)),
                    specificField.valueExpr().get());
        }
        positionalArgs.clear();
        namedArgValueMap.putAll(fields);
    }

    private static String fieldNameText(SpecificFieldNode field) {
        return field.fieldName() instanceof Token token ? token.text() : field.fieldName().toSourceCode().strip();
    }

    private void buildPropsFromFuncCallArgs(SeparatedNodeList<FunctionArgumentNode> argumentNodes,
                                            FunctionTypeSymbol functionTypeSymbol,
                                            Map<String, ParameterData> funcParamMap,
                                            Queue<Node> positionalArgs, Map<String, Node> namedArgValueMap) {
        if (argumentNodes == null) { // cl->/path/to/'resource;
            List<ParameterData> functionParameters = funcParamMap.values().stream().toList();
            boolean hasOnlyRestParams = functionParameters.size() == 1;
            for (ParameterData paramResult : functionParameters) {
                ParameterData.Kind paramKind = paramResult.kind();

                if (paramKind.equals(ParameterData.Kind.PATH_PARAM) ||
                        paramKind.equals(ParameterData.Kind.PATH_REST_PARAM)
                        || paramKind.equals(ParameterData.Kind.PARAM_FOR_TYPE_INFER)
                        || paramKind.equals(ParameterData.Kind.INCLUDED_RECORD)) {
                    continue;
                }

                String unescapedParamName = ParamUtils.removeLeadingSingleQuote(paramResult.name());
                Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder = nodeBuilder.properties().custom();
                customPropBuilder
                        .metadata()
                            .label(paramResult.label())
                            .description(paramResult.description())
                            .stepOut()
                        .codedata()
                            .kind(paramKind.name())
                            .originalName(paramResult.name())
                            .stepOut()
                        .placeholder(paramResult.placeholder())
                        .defaultValue(paramResult.defaultValue())
                        .imports(paramResult.importStatements())
                        .editable()
                        .optional(paramResult.optional())
                        .advanced(paramResult.advanced());

                if (paramKind == ParameterData.Kind.INCLUDED_RECORD_REST) {
                    if (hasOnlyRestParams) {
                        customPropBuilder.optional(false).advanced(false);
                    }
                    Property template = customPropBuilder.buildRepeatableTemplates(paramResult.typeSymbol(),
                            semanticModel, moduleInfo);
                    customPropBuilder.type()
                            .fieldType(Property.ValueType.REPEATABLE_MAP)
                            .ballerinaType(paramResult.type())
                            .template(template)
                            .selected(true)
                            .stepOut();
                } else if (paramKind == ParameterData.Kind.REST_PARAMETER) {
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
                } else {
                    customPropBuilder.typeWithExpression(paramResult.typeSymbol(), moduleInfo);
                }
                customPropBuilder
                        .stepOut()
                        .addProperty(FlowNodeUtil.getPropertyKey(unescapedParamName));
            }
            return;
        }

        boolean hasOnlyRestParams = funcParamMap.size() == 1;
        if (functionTypeSymbol.restParam().isPresent()) {
            ParameterSymbol restParamSymbol = functionTypeSymbol.restParam().get();
            Optional<List<ParameterSymbol>> paramsOptional = functionTypeSymbol.params();

            if (paramsOptional.isPresent()) {
                List<ParameterSymbol> paramsList = paramsOptional.get();
                int paramCount = paramsList.size(); // param count without rest params
                int argCount = positionalArgs.size();

                List<Node> restArgs = new ArrayList<>();
                for (int i = 0; i < paramsList.size(); i++) {
                    ParameterSymbol parameterSymbol = paramsList.get(i);
                    Optional<String> nameOptional = parameterSymbol.getName();
                    if (nameOptional.isEmpty()) {
                        continue;
                    }
                    String escapedParamName = nameOptional.get();
                    ParameterData paramResult = funcParamMap.get(escapedParamName);
                    if (paramResult == null) {
                        escapedParamName = CommonUtil.escapeReservedKeyword(escapedParamName);
                    }
                    paramResult = funcParamMap.get(escapedParamName);
                    if (paramResult == null) {
                        continue;
                    }
                    Node paramValue = i < argCount ? positionalArgs.poll()
                            : namedArgValueMap.get(ParamUtils.removeLeadingSingleQuote(paramResult.name()));

                    funcParamMap.remove(escapedParamName);
                    Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder =
                            nodeBuilder.properties().custom();
                    String unescapedParamName = ParamUtils.removeLeadingSingleQuote(paramResult.name());
                    String value = paramValue != null ? paramValue.toSourceCode().strip() : null;

                    FormBuilder<NodeBuilder> nodeBuilderFormBuilder = customPropBuilder
                            .metadata()
                                .label(paramResult.label())
                                .description(paramResult.description())
                                .stepOut()
                            .imports(paramResult.importStatements())
                            .value(value)
                            .placeholder(paramResult.placeholder())
                            .defaultValue(paramResult.defaultValue())
                            .editable()
                            .optional(paramResult.optional())
                            .advanced(paramResult.advanced())
                            .codedata()
                                .kind(paramResult.kind().name())
                                .originalName(paramResult.name())
                                .stepOut()
                            .stepOut();

                    buildPropertyType(customPropBuilder, paramResult, paramValue);
                    nodeBuilderFormBuilder.addProperty(FlowNodeUtil.getPropertyKey(unescapedParamName));
                }

                for (int i = paramCount; i < argCount; i++) {
                    restArgs.add(Objects.requireNonNull(positionalArgs.poll()));
                }
                Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder =
                        nodeBuilder.properties().custom();
                Optional<String> restNameOptional = restParamSymbol.getName();
                if (restNameOptional.isEmpty()) {
                    return;
                }
                String escapedParamName = restNameOptional.get();
                ParameterData restParamResult = funcParamMap.get(escapedParamName);
                Optional<String> restParamName = restParamSymbol.getName();
                if (restParamResult == null && restParamName.isPresent()) {
                    restParamResult = funcParamMap.get(CommonUtil.escapeReservedKeyword(
                            restParamName.get()));
                }
                restParamName.ifPresent(funcParamMap::remove);
                if (restParamResult == null) {
                    return;
                }
                String unescapedParamName = ParamUtils.removeLeadingSingleQuote(restParamResult.name());
                FormBuilder<NodeBuilder> nodeBuilderFormBuilder = customPropBuilder
                        .metadata()
                        .label(unescapedParamName)
                        .description(restParamResult.description())
                        .stepOut()
                        .imports(restParamResult.importStatements())
                        .value(restArgs)
                        .placeholder(restParamResult.placeholder())
                        .defaultValue(restParamResult.defaultValue())
                        .editable()
                        .optional(!hasOnlyRestParams)
                        .advanced(!hasOnlyRestParams && restParamResult.advanced())
                        .codedata()
                        .kind(restParamResult.kind().name())
                        .originalName(restParamResult.name())
                        .stepOut()
                        .stepOut();

                buildPropertyTypeForRestParam(customPropBuilder, restParamResult, restArgs);
                nodeBuilderFormBuilder.addProperty(FlowNodeUtil.getPropertyKey(unescapedParamName));
            }
            // iterate over functionParamMap
            addRemainingParamsToPropertyMap(funcParamMap, hasOnlyRestParams);
            return;
        }
        boolean hasIncludedParamAsNamedArg = false;
        Optional<List<ParameterSymbol>> paramsOptional = functionTypeSymbol.params();
        if (paramsOptional.isPresent()) {
            List<ParameterSymbol> paramsList = paramsOptional.get();
            int argCount = positionalArgs.size();

            final List<LinkedHashMap<String, Node>> includedRecordRestArgs = new ArrayList<>();
            for (int i = 0; i < paramsList.size(); i++) {
                ParameterSymbol parameterSymbol = paramsList.get(i);
                Optional<String> paramNameOptional = parameterSymbol.getName();
                if (paramNameOptional.isEmpty()) {
                    continue;
                }
                String escapedParamName = paramNameOptional.get();
                if (!funcParamMap.containsKey(escapedParamName)) {
                    escapedParamName = CommonUtil.escapeReservedKeyword(escapedParamName);
                    if (!funcParamMap.containsKey(escapedParamName)) {
                        continue;
                    }
                }
                ParameterData paramResult = funcParamMap.get(escapedParamName);
                String paramName = ParamUtils.removeLeadingSingleQuote(paramResult.name());
                Node paramValue;
                if (i < argCount) {
                    paramValue = positionalArgs.poll();
                } else {
                    paramValue = namedArgValueMap.remove(paramName);
                }
                if (paramResult.kind() == ParameterData.Kind.INCLUDED_RECORD) {
                    if (argumentNodes.size() > i && argumentNodes.get(i).kind() == SyntaxKind.NAMED_ARG) {
                        FunctionArgumentNode argNode = argumentNodes.get(i);
                        NamedArgumentNode namedArgumentNode = (NamedArgumentNode) argNode;
                        String argName =
                                ParamUtils.removeLeadingSingleQuote(namedArgumentNode.argumentName().name().text());
                        if (argName.equals(paramName)) {  // foo("a", b = {})
                            paramResult = funcParamMap.get(escapedParamName);

                            Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder =
                                    nodeBuilder.properties().custom();
                            String value = paramValue != null ? paramValue.toSourceCode().strip() : null;
                            String unescapedParamName = ParamUtils.removeLeadingSingleQuote(paramResult.name());

                            FormBuilder<NodeBuilder> nodeBuilderFormBuilder = customPropBuilder
                                    .metadata()
                                        .label(paramResult.label())
                                        .description(paramResult.description())
                                        .stepOut()
                                    .imports(paramResult.importStatements())
                                    .value(value)
                                    .placeholder(paramResult.placeholder())
                                    .defaultValue(paramResult.defaultValue())
                                    .editable()
                                    .optional(paramResult.optional())
                                    .advanced(paramResult.advanced())
                                    .codedata()
                                        .kind(paramResult.kind().name())
                                        .originalName(paramResult.name())
                                        .stepOut()
                                    .stepOut();

                            buildPropertyType(customPropBuilder, paramResult, paramValue);
                            nodeBuilderFormBuilder.addProperty(FlowNodeUtil.getPropertyKey(unescapedParamName));
                            hasIncludedParamAsNamedArg = true;
                        } else {
                            String fieldKey = paramKey(funcParamMap, argName);
                            if (funcParamMap.containsKey(fieldKey)) { // included record attribute
                                paramResult = funcParamMap.remove(fieldKey);
                                Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder =
                                        nodeBuilder.properties().custom();
                                if (paramValue == null) {
                                    paramValue = namedArgValueMap.remove(argName);
                                }
                                String value = paramValue != null ? paramValue.toSourceCode().strip() : null;
                                String unescapedParamName = ParamUtils.removeLeadingSingleQuote(paramResult.name());

                                FormBuilder<NodeBuilder> nodeBuilderFormBuilder = customPropBuilder
                                        .metadata()
                                            .label(paramResult.label())
                                            .description(paramResult.description())
                                            .stepOut()
                                        .imports(paramResult.importStatements())
                                        .value(value)
                                        .placeholder(paramResult.placeholder())
                                        .defaultValue(paramResult.defaultValue())
                                        .editable()
                                        .optional(paramResult.optional())
                                        .advanced(paramResult.advanced())
                                        .codedata()
                                            .kind(paramResult.kind().name())
                                            .originalName(paramResult.name())
                                            .stepOut()
                                        .stepOut();

                                buildPropertyType(customPropBuilder, paramResult, paramValue);
                                nodeBuilderFormBuilder.addProperty(FlowNodeUtil.getPropertyKey(unescapedParamName),
                                        paramValue);
                            }
                        }
                        funcParamMap.remove(escapedParamName);
                    } else { // positional arg
                        if (paramValue != null) {
                            Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder =
                                    nodeBuilder.properties().custom();

                            String unescapedParamName = ParamUtils.removeLeadingSingleQuote(paramResult.name());
                            funcParamMap.remove(escapedParamName);
                            String value = paramValue.toSourceCode().strip();

                            FormBuilder<NodeBuilder> nodeBuilderFormBuilder = customPropBuilder
                                    .metadata()
                                        .label(paramResult.label())
                                        .description(paramResult.description())
                                        .stepOut()
                                    .imports(paramResult.importStatements())
                                    .value(value)
                                    .placeholder(paramResult.placeholder())
                                    .defaultValue(paramResult.defaultValue())
                                    .editable()
                                    .optional(paramResult.optional())
                                    .advanced(paramResult.advanced())
                                    .codedata()
                                        .kind(paramResult.kind().name())
                                        .originalName(paramResult.name())
                                        .stepOut()
                                    .stepOut();

                            buildPropertyType(customPropBuilder, paramResult, paramValue);
                            nodeBuilderFormBuilder.addProperty(FlowNodeUtil.getPropertyKey(unescapedParamName),
                                    paramValue);
                            return;
                        }
                    }
                }

                if (paramValue == null && paramResult.kind() == ParameterData.Kind.INCLUDED_RECORD) {
                    funcParamMap.remove(escapedParamName);
                    continue;
                }
                Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder =
                        nodeBuilder.properties().custom();
                funcParamMap.remove(escapedParamName);
                String unescapedParamName = ParamUtils.removeLeadingSingleQuote(paramResult.name());
                String value = paramValue != null ? paramValue.toSourceCode().strip() : null;

                FormBuilder<NodeBuilder> nodeBuilderFormBuilder = customPropBuilder
                        .metadata()
                            .label(paramResult.label())
                            .description(paramResult.description())
                            .stepOut()
                        .imports(paramResult.importStatements())
                        .value(value)
                        .placeholder(paramResult.placeholder())
                        .defaultValue(paramResult.defaultValue())
                        .editable()
                        .optional(paramResult.optional())
                        .advanced(paramResult.advanced())
                        .codedata()
                            .kind(paramResult.kind().name())
                            .originalName(paramResult.name())
                            .stepOut()
                        .stepOut();

                buildPropertyType(customPropBuilder, paramResult, paramValue);
                nodeBuilderFormBuilder.addProperty(FlowNodeUtil.getPropertyKey(unescapedParamName), paramValue);
            }

            handleRemaningNamedArgs(funcParamMap, namedArgValueMap, includedRecordRestArgs);
            handleIncludedRecordRestArgs(funcParamMap, includedRecordRestArgs);
            if (hasIncludedParamAsNamedArg) {
                return;
            }
            addRemainingParamsToPropertyMap(funcParamMap, hasOnlyRestParams);
        }
    }

    private static String paramKey(Map<String, ParameterData> funcParamMap, String name) {
        return funcParamMap.containsKey(name) ? name : CommonUtil.escapeReservedKeyword(name);
    }

    private void handleRemaningNamedArgs(Map<String, ParameterData> funcParamMap, Map<String, Node> namedArgValueMap,
                                         List<LinkedHashMap<String, Node>> includedRecordRestArgs) {
        for (Map.Entry<String, Node> entry : namedArgValueMap.entrySet()) {
            String escapedParamName = paramKey(funcParamMap, entry.getKey());
            if (!funcParamMap.containsKey(escapedParamName)) {
                LinkedHashMap<String, Node> map = new LinkedHashMap<>();
                map.put(entry.getKey(), entry.getValue());
                includedRecordRestArgs.add(map);
                continue;
            }
            Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder =
                    nodeBuilder.properties().custom();
            ParameterData paramResult = funcParamMap.remove(escapedParamName);
            String unescapedParamName = ParamUtils.removeLeadingSingleQuote(paramResult.name());
            Node paramValue = entry.getValue();
            String value = paramValue != null ? paramValue.toSourceCode().strip() : null;

            FormBuilder<NodeBuilder> nodeBuilderFormBuilder = customPropBuilder
                    .metadata()
                        .label(paramResult.label())
                        .description(paramResult.description())
                        .stepOut()
                    .imports(paramResult.importStatements())
                    .value(value)
                    .placeholder(paramResult.placeholder())
                    .defaultValue(paramResult.defaultValue())
                    .editable()
                    .optional(paramResult.optional())
                    .advanced(paramResult.advanced())
                    .codedata()
                        .kind(paramResult.kind().name())
                        .originalName(paramResult.name())
                        .stepOut()
                    .stepOut();

            buildPropertyType(customPropBuilder, paramResult, paramValue);
            nodeBuilderFormBuilder.addProperty(FlowNodeUtil.getPropertyKey(unescapedParamName), paramValue);
        }
    }

    private void handleIncludedRecordRestArgs(Map<String, ParameterData> funcParamMap,
                                              List<LinkedHashMap<String, Node>> includedRecordRestArgs) {
        ParameterData includedRecordRest = funcParamMap.get("Additional Values");
        if (includedRecordRest != null) {
            funcParamMap.remove("Additional Values");
            Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder =
                    nodeBuilder.properties().custom();
            FormBuilder<NodeBuilder> nodeBuilderFormBuilder = customPropBuilder
                    .metadata()
                    .label(includedRecordRest.label())
                    .description(includedRecordRest.description())
                    .stepOut()
                    .imports(includedRecordRest.importStatements())
                    .value(includedRecordRestArgs)
                    .placeholder(includedRecordRest.placeholder())
                    .defaultValue(includedRecordRest.defaultValue())
                    .editable()
                    .optional(includedRecordRest.optional())
                    .advanced(includedRecordRest.advanced())
                    .codedata()
                    .kind(includedRecordRest.kind().name())
                    .originalName(includedRecordRest.name())
                    .stepOut()
                    .stepOut();

            buildPropertyTypeForIncludedRecordRest(customPropBuilder, includedRecordRest, includedRecordRestArgs);
            nodeBuilderFormBuilder.addProperty("additionalValues");
        }
    }

    private void handleCheckFlag(NonTerminalNode node, FunctionTypeSymbol functionTypeSymbol) {
        SyntaxKind parentKind = node.parent().kind();
        if (parentKind == SyntaxKind.CHECK_ACTION || parentKind == SyntaxKind.CHECK_EXPRESSION) {
            nodeBuilder.properties().checkError(true);
            return;
        }
        // A form fills a missing checkError from the template, which checks every call that can fail.
        boolean canFail = functionTypeSymbol.returnTypeDescriptor()
                .map(typeSymbol -> CommonUtils.subTypeOf(typeSymbol, semanticModel.types().ERROR))
                .orElse(false);
        if (canFail) {
            nodeBuilder.properties().checkError(false);
        }
    }

    private void buildPropertyTypeForRestParam(Property.Builder<?> builder, ParameterData paramData,
                                               List<Node> values) {
        Property template = builder.buildRepeatableTemplates(paramData.typeSymbol(), semanticModel, moduleInfo);
        builder.type()
                .fieldType(Property.ValueType.REPEATABLE_LIST)
                .ballerinaType(paramData.type())
                .template(template)
                .selected(true)
                .stepOut();
        builder.handleRestArguments(builder, values, semanticModel, diagnosticHandler);
    }

    private void buildPropertyTypeForIncludedRecordRest(Property.Builder<?> builder, ParameterData paramData,
                                                        List<LinkedHashMap<String, Node>> values) {
        Property template = builder.buildRepeatableTemplates(paramData.typeSymbol(), semanticModel, moduleInfo);
        builder.type()
                .fieldType(Property.ValueType.REPEATABLE_MAP)
                .ballerinaType(paramData.type())
                .template(template)
                .selected(true)
                .stepOut();
        builder.handleIncludedRecordRestArgs(builder, values, diagnosticHandler);
    }

    private void buildPropertyType(Property.Builder<?> builder, ParameterData paramData, Node value) {
        ParameterData.Kind kind = paramData.kind();
        if (kind == ParameterData.Kind.REST_PARAMETER) {
            builder.type(Property.ValueType.EXPRESSION_SET);
        } else if (kind == ParameterData.Kind.INCLUDED_RECORD_REST) {
            builder.type(Property.ValueType.MAPPING_EXPRESSION_SET);
        } else {
            String ballerinaType = CommonUtils.getTypeSignature(paramData.typeSymbol(), moduleInfo);
            if (ballerinaType != null && (ballerinaType.contains(PARAMETERIZED_QUERY)
                    || ballerinaType.contains(PARAMETERIZED_CALL_QUERY))) {
                // Handle SQL query parameters with SQL_QUERY as primary option
                builder.type()
                        .fieldType(Property.ValueType.SQL_QUERY)
                        .ballerinaType(ballerinaType)
                        .selected(true)
                        .stepOut();
                builder.type()
                        .fieldType(Property.ValueType.EXPRESSION)
                        .ballerinaType(ballerinaType)
                        .selected(false)
                        .stepOut();
            } else if (isSubTypeOfRawTemplate(paramData.typeSymbol())) {
                String typeSignature = CommonUtils.getTypeSignature(paramData.typeSymbol(), moduleInfo);
                if (AiUtils.AI_PROMPT_TYPE.equals(typeSignature)) {
                    boolean isPromptSelected = value != null && value.kind() == SyntaxKind.RAW_TEMPLATE_EXPRESSION;
                    builder.type()
                            .fieldType(Property.ValueType.PROMPT)
                            .ballerinaType(AiUtils.AI_PROMPT_TYPE)
                            .selected(isPromptSelected)
                            .stepOut();
                    builder.type()
                            .fieldType(Property.ValueType.EXPRESSION)
                            .ballerinaType(typeSignature)
                            .selected(!isPromptSelected)
                            .stepOut();
                } else {
                    builder.type(Property.ValueType.RAW_TEMPLATE);
                }
            } else {
                builder.typeWithExpression(paramData.typeSymbol(), moduleInfo, value, semanticModel, builder,
                        diagnosticHandler);
            }
        }
    }

    @Override
    public void visit(IfElseStatementNode ifElseStatementNode) {
        startNode(NodeKind.IF, ifElseStatementNode);
        addConditionalBranch(ifElseStatementNode.condition(), ifElseStatementNode.ifBody(), IfBuilder.IF_THEN_LABEL);
        ifElseStatementNode.elseBody().ifPresent(this::analyzeElseBody);
        endNode(ifElseStatementNode);
    }

    private void addConditionalBranch(ExpressionNode condition, BlockStatementNode body, String label) {
        Branch.Builder branchBuilder = startBranch(label, NodeKind.CONDITIONAL, Branch.BranchKind.BLOCK,
                Branch.Repeatable.ONE_OR_MORE).properties().condition(condition).stepOut();
        analyzeBlock(body, branchBuilder);
        endBranch(branchBuilder, body);
    }

    private void analyzeElseBody(Node elseBody) {
        switch (elseBody.kind()) {
            case ELSE_BLOCK -> analyzeElseBody(((ElseBlockNode) elseBody).elseBody());
            case BLOCK_STATEMENT -> {
                Branch.Builder branchBuilder =
                        startBranch(IfBuilder.IF_ELSE_LABEL, NodeKind.ELSE, Branch.BranchKind.BLOCK,
                                Branch.Repeatable.ZERO_OR_ONE);
                analyzeBlock((BlockStatementNode) elseBody, branchBuilder);
                endBranch(branchBuilder, elseBody);
            }
            case IF_ELSE_STATEMENT -> {
                IfElseStatementNode ifElseNode = (IfElseStatementNode) elseBody;
                addConditionalBranch(ifElseNode.condition(), ifElseNode.ifBody(),
                        ifElseNode.condition().toSourceCode().strip());
                ifElseNode.elseBody().ifPresent(this::analyzeElseBody);
            }
            default -> throw new IllegalStateException("Unexpected else body kind: " + elseBody.kind());
        }
    }

    @Override
    public void visit(ImplicitNewExpressionNode implicitNewExpressionNode) {
        SeparatedNodeList<FunctionArgumentNode> argumentNodes =
                implicitNewExpressionNode.parenthesizedArgList()
                        .map(ParenthesizedArgList::arguments)
                        .orElse(null);
        checkForNewConnectionOrAgent(implicitNewExpressionNode, argumentNodes);
    }

    @Override
    public void visit(ExplicitNewExpressionNode explicitNewExpressionNode) {
        SeparatedNodeList<FunctionArgumentNode> argumentNodes =
                explicitNewExpressionNode.parenthesizedArgList().arguments();
        checkForNewConnectionOrAgent(explicitNewExpressionNode, argumentNodes);
    }

    private void checkForNewConnectionOrAgent(NewExpressionNode newExpressionNode,
                                              SeparatedNodeList<FunctionArgumentNode> argumentNodes) {
        Optional<ClassSymbol> optClassSymbol = getClassSymbol(newExpressionNode);
        if (optClassSymbol.isEmpty()) {
            return;
        }
        ClassSymbol classSymbol = optClassSymbol.get();
        NodeKind kind = resolveNodeKind(classSymbol);
        if (kind == null) {
            handleExpressionNode(newExpressionNode);
            return;
        }
        startNode(kind, newExpressionNode);
        if (kind == NodeKind.AGENT) {
            nodeBuilder.properties().reserveProperty(AgentCallBuilder.ROLE)
                    .reserveProperty(AgentCallBuilder.INSTRUCTIONS);
            PackageUtil.prewarmAgentLibrary(project, true);
            AiUtils.prewarmCatalog(project);
        }
        FunctionData functionData = initFunctionData(classSymbol, kind, newExpressionNode, argumentNodes);

        String org = functionData.org();
        String packageName = functionData.packageName();
        String moduleName = functionData.moduleName();
        String name = classSymbol.getName().orElse("");
        // For sub-modules (e.g. "new_connection1.db"), use the package name so the label/module
        // reflects the top-level package rather than the internal sub-module segment.
        String effectiveModule = (kind == NodeKind.NEW_CONNECTION && packageName != null
                && moduleName.startsWith(packageName + ".")) ? packageName : moduleName;
        nodeBuilder
                .metadata()
                    .label(kind == NodeKind.NEW_CONNECTION ?
                        ConnectorUtil.getConnectorName(name, effectiveModule) : moduleName)
                    .description(functionData.description())
                    .icon(CommonUtils.generateIcon(org, packageName, functionData.version()))
                    .stepOut()
                .codedata()
                    .org(org)
                    .module(effectiveModule)
                    .object(name)
                    .symbol(NewConnectionBuilder.INIT_SYMBOL);
        if (newExpressionNode instanceof ExplicitNewExpressionNode explicitNew) {
            nodeBuilder.codedata().data(Constants.EXPLICIT_NEW_TYPE_KEY,
                    explicitNew.typeDescriptor().toSourceCode().strip());
        }

        if (kind == NodeKind.AGENT || kind == NodeKind.TYPED_AGENT) {
            nodeBuilder.codedata().packageName(packageName).version(functionData.version());
        }

        if (kind == NodeKind.MCP_TOOL_KIT && isAiMcpBaseToolKit(classSymbol)) {
            Map<String, Object> classDefinitionData = getClassDefinitionCodedata(classSymbol);
            if (classDefinitionData != null) {
                nodeBuilder.codedata().data(McpToolKitBuilder.MCP_CLASS_DEFINITION, classDefinitionData);
                McpToolKitBuilder.setToolKitNameProperty(nodeBuilder, name);
                String permittedTools = getPermittedToolsFromClass(classSymbol);
                McpToolKitBuilder.setPermittedToolsProperty(nodeBuilder, permittedTools);
                String toolScopes = getToolScopesFromClass(classSymbol);
                if (toolScopes != null) {
                    McpToolKitBuilder.setToolScopesProperty(nodeBuilder, toolScopes);
                }
                if (hasContextInAllMcpTools(classSymbol)) {
                    McpToolKitBuilder.setIncludeContextProperty(nodeBuilder);
                }
                McpToolKitBuilder.setDisplayProperties(nodeBuilder,
                        AiUtils.readDisplayField(classSymbol, AiUtils.DISPLAY_LABEL),
                        AiUtils.readDisplayField(classSymbol, AiUtils.DISPLAY_ICON_PATH));
                if (isMcpV2ToolKit(classSymbol)) {
                    nodeBuilder.codedata().data(McpToolKitBuilder.MCP_PROTOCOL_KEY, McpToolKitBuilder.MCP_PROTOCOL_V2);
                }
            }
        }
        if (kind == NodeKind.MCP_TOOL_KIT || kind == NodeKind.A2A_TOOL_KIT) {
            AiUtils.setOptionalPropertiesAdvanced(nodeBuilder);
        }

        ClassSymbol clientClassSymbol = getClientClassSymbol(semanticModel, functionData, name)
                .orElse(classSymbol);
        if (isPersistClient(clientClassSymbol, semanticModel)) {
            updatePersistRelatedMetadata(functionData, packageName, clientClassSymbol);
        }

        nodeBuilder.codedata()
                    .stepOut()
                .properties()
                .scope(connectionScope)
                .checkError(isCheckedCall(newExpressionNode), NewConnectionBuilder.CHECK_ERROR_DOC, false);

        if (kind == NodeKind.AGENT) {
            AgentBuilder.hideAgentConfigProperties(nodeBuilder);
            if (argumentNodes == null) {
                // Drop the reserved slots so the placeholders don't leak into the output.
                nodeBuilder.properties().removeProperty(AgentCallBuilder.ROLE)
                        .removeProperty(AgentCallBuilder.INSTRUCTIONS);
            } else {
                genAgentData(newExpressionNode, argumentNodes, classSymbol, new HashMap<>(), false);
            }
            AiUtils.setOptionalPropertiesAdvanced(nodeBuilder);
        }

        if (kind == NodeKind.TYPED_AGENT) {
            AiUtils.applyAgentTypeMetadata(nodeBuilder, classSymbol, argumentNodes, project, this::getModelIconUrl,
                    this::getMemoryData);
        }
    }

    private FunctionData initFunctionData(ClassSymbol classSymbol, NodeKind kind,
                                          NewExpressionNode newExpressionNode,
                                          SeparatedNodeList<FunctionArgumentNode> argumentNodes) {
        FunctionDataBuilder functionDataBuilder = new FunctionDataBuilder()
                .parentSymbol(classSymbol)
                .semanticModel(semanticModel)
                .name(NewConnectionBuilder.INIT_SYMBOL)
                .functionResultKind(getFunctionResultKind(classSymbol))
                .userModuleInfo(moduleInfo)
                .project(project);
        boolean summary = connectionSummaries && SUMMARIZABLE_KINDS.contains(kind);
        if (summary) {
            functionDataBuilder.withoutParameters();
            nodeBuilder.codedata().data(Constants.CONNECTION_SUMMARY_KEY, true);
        }
        Optional<MethodSymbol> optMethodSymbol = classSymbol.initMethod();
        if (optMethodSymbol.isEmpty()) {
            return functionDataBuilder.build();
        }
        MethodSymbol methodSymbol = optMethodSymbol.get();
        FunctionData functionData = functionDataBuilder.functionSymbol(methodSymbol).build();
        if (!summary) {
            processFunctionSymbol(newExpressionNode, argumentNodes, methodSymbol, functionData);
        }
        return functionData;
    }

    /**
     * Updates node metadata for persist-related database connections.
     * <p>
     * This method extracts the database type and name from the module name, which is expected to follow the pattern
     * {@code <packageName>.<database-type>.<database-name>}. The substring after the package name should be in the
     * format {@code <database-type>.<database-name>}, for example, {@code mysql.mydb}.
     * <p>
     * The method updates the node metadata with a label (e.g., "Mysql mydb"), sets the connector type to "persist", and
     * adds the path to the persist model file.
     *
     * @param functionData the function data containing the module name
     * @param packageName  the package name to strip from the module name
     * @param classSymbol  the class symbol representing the persist client
     */
    private void updatePersistRelatedMetadata(FunctionData functionData, String packageName, ClassSymbol classSymbol) {
        String moduleName = functionData.moduleName();
        Optional<String> persistLabel = getPersistClientLabel(packageName, moduleName);
        if (persistLabel.isPresent()) {
            nodeBuilder.metadata().label(persistLabel.get());
        } else {
            // Single-level persist module (e.g. "new_connection1.db") — use the package name for
            // the label and codedata.module so the UI shows the package, not the sub-module.
            String className = classSymbol.getName().orElse("");
            nodeBuilder.metadata().label(ConnectorUtil.getConnectorName(className, packageName));
            nodeBuilder.codedata().module(packageName);
        }
        nodeBuilder.metadata()
                .addData(CONNECTOR_TYPE, PERSIST);
        getPersistModelFilePath(project.sourceRoot(), classSymbol)
                .ifPresent(modelPath -> nodeBuilder.metadata().addData(PERSIST_MODEL_FILE, modelPath));
        CommonUtils.getPersistDatabaseIcon(classSymbol)
                .ifPresent(icon -> nodeBuilder.metadata().icon(icon));
    }

    private NodeKind resolveNodeKind(ClassSymbol classSymbol) {
        if (isAgentClass(classSymbol)) {
            return NodeKind.AGENT;
        }
        if (AiUtils.isTypedAgent(classSymbol)) {
            return NodeKind.TYPED_AGENT;
        }
        if (isAiModelProvider(classSymbol)) {
            return NodeKind.MODEL_PROVIDER;
        }
        if (isAiEmbeddingProvider(classSymbol)) {
            return NodeKind.EMBEDDING_PROVIDER;
        }
        if (isAiKnowledgeBase(classSymbol)) {
            return NodeKind.KNOWLEDGE_BASE;
        }
        if (isAiVectorStore(classSymbol)) {
            return NodeKind.VECTOR_STORE;
        }
        if (isAiDataLoader(classSymbol)) {
            return NodeKind.DATA_LOADER;
        }
        if (isAiChunker(classSymbol)) {
            return NodeKind.CHUNKER;
        }
        if (isAIModel(classSymbol)) {
            return NodeKind.CLASS_INIT;
        }
        if (classSymbol.qualifiers().contains(Qualifier.CLIENT)) {
            return NodeKind.NEW_CONNECTION;
        }
        if (classSymbol.nameEquals(MCP_TOOL_KIT) || isAiMcpBaseToolKit(classSymbol)) {
            return NodeKind.MCP_TOOL_KIT;
        }
        if (CommonUtils.isAiA2aToolKit(classSymbol)) {
            return NodeKind.A2A_TOOL_KIT;
        }
        if (isAiMemory(classSymbol)) {
            return NodeKind.MEMORY;
        }
        if (isAiMemoryStore(classSymbol)) {
            return NodeKind.SHORT_TERM_MEMORY_STORE;
        }
        return null;
    }

    private static final Set<NodeKind> AI_COMPONENT_KINDS = Set.of(
            NodeKind.MODEL_PROVIDER, NodeKind.EMBEDDING_PROVIDER,
            NodeKind.KNOWLEDGE_BASE, NodeKind.VECTOR_STORE,
            NodeKind.DATA_LOADER, NodeKind.CHUNKER,
            NodeKind.MEMORY, NodeKind.SHORT_TERM_MEMORY_STORE
    );

    private static boolean isAiComponentKind(NodeKind kind) {
        return AI_COMPONENT_KINDS.contains(kind);
    }

    private record ReturnTypeNodeInfo(NodeKind nodeKind, ClassSymbol classSymbol) { }

    private Optional<ReturnTypeNodeInfo> getReturnTypeNodeInfo(FunctionSymbol functionSymbol) {
        Optional<TypeSymbol> returnType = functionSymbol.typeDescriptor().returnTypeDescriptor();
        if (returnType.isEmpty()) {
            return Optional.empty();
        }
        TypeSymbol typeSymbol = returnType.get();
        if (typeSymbol.typeKind() == TypeDescKind.UNION) {
            typeSymbol = ((UnionTypeSymbol) typeSymbol).memberTypeDescriptors().stream()
                    .filter(tSymbol -> !tSymbol.subtypeOf(semanticModel.types().ERROR))
                    .findFirst().orElse(null);
            if (typeSymbol == null) {
                return Optional.empty();
            }
        }
        if (typeSymbol.typeKind() != TypeDescKind.TYPE_REFERENCE) {
            return Optional.empty();
        }
        Symbol defSymbol = ((TypeReferenceTypeSymbol) typeSymbol).definition();
        if (defSymbol.kind() != SymbolKind.CLASS) {
            return Optional.empty();
        }
        ClassSymbol classSymbol = (ClassSymbol) defSymbol;
        NodeKind kind = resolveNodeKind(classSymbol);
        if (kind == null) {
            return Optional.empty();
        }
        return Optional.of(new ReturnTypeNodeInfo(kind, classSymbol));
    }

    private FunctionData.Kind getFunctionResultKind(ClassSymbol classSymbol) {
        Map<Predicate<ClassSymbol>, FunctionData.Kind> kindMappings = Map.of(
                CommonUtils::isAiModelProvider, FunctionData.Kind.MODEL_PROVIDER,
                CommonUtils::isAiEmbeddingProvider, FunctionData.Kind.EMBEDDING_PROVIDER,
                CommonUtils::isAiKnowledgeBase, FunctionData.Kind.KNOWLEDGE_BASE,
                CommonUtils::isAiVectorStore, FunctionData.Kind.VECTOR_STORE,
                CommonUtils::isAiDataLoader, FunctionData.Kind.DATA_LOADER,
                CommonUtils::isAiChunker, FunctionData.Kind.CHUNKER,
                CommonUtils::isAiMemory, FunctionData.Kind.MEMORY,
                CommonUtils::isAiMemoryStore, FunctionData.Kind.SHORT_TERM_MEMORY_STORE
        );

        return kindMappings.entrySet().stream().filter(entry -> entry.getKey().test(classSymbol))
                .map(Map.Entry::getValue).findFirst().orElse(FunctionData.Kind.CONNECTOR);
    }

    private Optional<ClassSymbol> getClassSymbol(ExpressionNode newExpressionNode) {
        Optional<TypeSymbol> typeSymbol =
                CommonUtils.getTypeSymbol(semanticModel, newExpressionNode).flatMap(symbol -> {
                    if (symbol.typeKind() == TypeDescKind.UNION) {
                        return ((UnionTypeSymbol) symbol).memberTypeDescriptors().stream()
                                .filter(tSymbol -> !tSymbol.subtypeOf(semanticModel.types().ERROR))
                                .findFirst();
                    }
                    return Optional.of(symbol);
                });
        if (typeSymbol.isEmpty()) {
            return Optional.empty();
        }
        if (typeSymbol.get().typeKind() != TypeDescKind.TYPE_REFERENCE) {
            return Optional.empty();
        }
        Symbol defintionSymbol = ((TypeReferenceTypeSymbol) typeSymbol.get()).definition();
        if (defintionSymbol.kind() != SymbolKind.CLASS) {
            return Optional.empty();
        }
        return Optional.of((ClassSymbol) defintionSymbol);
    }

    @Override
    public void visit(TemplateExpressionNode templateExpressionNode) {
//        Treating these as variable nodes despite the force assign flag
//        if (forceAssign) {
//            return;
//        }
//        if (templateExpressionNode.kind() == SyntaxKind.XML_TEMPLATE_EXPRESSION) {
//            startNode(NodeKind.XML_PAYLOAD, templateExpressionNode)
//                    .metadata()
//                    .description(XmlPayloadBuilder.DESCRIPTION)
//                    .stepOut()
//                    .properties().expression(templateExpressionNode);
//        }
    }

    @Override
    public void visit(ByteArrayLiteralNode byteArrayLiteralNode) {
//        Treating these as variable nodes despite the force assign flag
//        if (forceAssign) {
//            return;
//        }
//        startNode(NodeKind.BINARY_DATA, byteArrayLiteralNode)
//                .metadata()
//                .stepOut()
//                .properties().expression(byteArrayLiteralNode);
    }

    @Override
    public void visit(VariableDeclarationNode variableDeclarationNode) {
        handleVariableNode(variableDeclarationNode);
    }

    private void handleVariableNode(NonTerminalNode variableDeclarationNode) {
        Optional<ExpressionNode> initializer;
        Optional<Token> finalKeyword;
        switch (variableDeclarationNode.kind()) {
            case LOCAL_VAR_DECL -> {
                VariableDeclarationNode localVariableDeclarationNode =
                        (VariableDeclarationNode) variableDeclarationNode;
                initializer = localVariableDeclarationNode.initializer();
                this.typedBindingPatternNode = localVariableDeclarationNode.typedBindingPattern();
                finalKeyword = localVariableDeclarationNode.finalKeyword();
            }
            case MODULE_VAR_DECL -> {
                ModuleVariableDeclarationNode moduleVariableDeclarationNode =
                        (ModuleVariableDeclarationNode) variableDeclarationNode;
                initializer = moduleVariableDeclarationNode.initializer();
                this.typedBindingPatternNode = moduleVariableDeclarationNode.typedBindingPattern();
                finalKeyword = Optional.empty();
            }
            default -> throw new IllegalStateException("Unexpected variable declaration kind: " +
                    variableDeclarationNode.kind());
        }
        boolean implicit = false;
        if (initializer.isEmpty()) {
            implicit = true;
            startNode(NodeKind.VARIABLE, variableDeclarationNode)
                    .metadata()
                    .description(VariableBuilder.DESCRIPTION)
                    .stepOut()
                    .properties().expressionOrAction(null, VariableBuilder.EXPRESSION_DOC, true);
        } else {
            ExpressionNode initializerNode = initializer.get();
            initializerNode.accept(this);

            // Generate the default expression node if a node is not built
            if (isNodeUnidentified()) {
                implicit = true;
                startNode(NodeKind.VARIABLE, variableDeclarationNode)
                        .metadata()
                        .description(VariableBuilder.DESCRIPTION)
                        .stepOut()
                        .properties().expressionOrAction(initializerNode, VariableBuilder.EXPRESSION_DOC, true);
            }
        }

        // TODO: Find a better way on how we can achieve this
        if (nodeBuilder instanceof DataMapperBuilder) {
            nodeBuilder.properties().data(this.typedBindingPatternNode, new HashSet<>());
        } else if (nodeBuilder instanceof XmlPayloadBuilder) {
            nodeBuilder.properties().payload(this.typedBindingPatternNode, "xml");
        } else if (nodeBuilder instanceof JsonPayloadBuilder) {
            nodeBuilder.properties().payload(this.typedBindingPatternNode, "json");
        } else if (nodeBuilder instanceof BinaryBuilder) {
            nodeBuilder.properties().payload(this.typedBindingPatternNode, "byte[]");
        } else if (nodeBuilder instanceof NewConnectionBuilder) {
            nodeBuilder.properties()
                    .dataVariable(this.typedBindingPatternNode, NewConnectionBuilder.CONNECTION_NAME_LABEL,
                            NewConnectionBuilder.CONNECTION_TYPE_LABEL, NewConnectionBuilder.CONNECTION_NAME_DOC,
                            false, new HashSet<>(), true);
        } else if (nodeBuilder instanceof RemoteActionCallBuilder || nodeBuilder instanceof ResourceActionCallBuilder) {
            nodeBuilder.properties()
                    .dataVariable(this.typedBindingPatternNode, Property.RESULT_NAME, Property.RESULT_TYPE_LABEL,
                            Property.RESULT_DOC, false, new HashSet<>(), true);
        } else if (nodeBuilder instanceof FunctionCall || nodeBuilder instanceof MethodCall) {
            nodeBuilder.properties()
                    .dataVariable(this.typedBindingPatternNode, Property.RESULT_NAME, Property.RESULT_TYPE_LABEL,
                            Property.RESULT_DOC, false, new HashSet<>(), false);
        } else if (nodeBuilder instanceof WaitBuilder) {
            nodeBuilder.properties()
                    .dataVariable(this.typedBindingPatternNode, Property.VARIABLE_NAME, Property.TYPE_DOC,
                            Property.VARIABLE_DOC, true, new HashSet<>(), true);
        } else if (nodeBuilder instanceof WaitDataBuilder) {
            // Variable/type info is embedded in the dataWaits property — skip generic handling
        } else if (nodeBuilder instanceof ActivityCallBuilder && (bindsNilWildcard() || bindsNilResult())) {
            // An activity producing no value: `() _ = check ctx->callActivity(...)` while its errors are
            // checked, `error? r = ctx->callActivity(...)` while they are not. Either way the form gets the
            // template's shape - the Result field inside the cleared Check Error branch, its value in a
            // root property the branch's field reads from - so clearing the box on a checked statement
            // still asks for a name. A plain result variable here would be shadowed by the branch's own
            // (empty) field, leaving the form blank.
            // The wildcard names nothing, so the name starts empty and the branch's field (required)
            // collects it; an unchecked statement carries the name it already bound.
            Property capturedFlag = nodeBuilder.properties().build().get(Property.CHECK_ERROR_KEY);
            boolean checkedInSource = capturedFlag == null || capturedFlag.value() == null
                    || Boolean.parseBoolean(capturedFlag.value().toString());
            String boundName = bindsWildcard() ? ""
                    : this.typedBindingPatternNode.bindingPattern().toSourceCode().strip();
            ActivityCallBuilder.addNilResultProperties(nodeBuilder, checkedInSource, boundName);
        } else if (nodeBuilder.properties().build().containsKey(Property.VARIABLE_KEY)
                && !(nodeBuilder instanceof AgentCallBuilder)) {
            // VARIABLE_KEY already set (e.g. by populateBuiltinActivityProperties) — skip.
            // AgentCallBuilder is excluded: its template pre-sets a placeholder value, but we
            // must overwrite it with the authoritative type/variable from the source.
        } else {
            nodeBuilder.properties().dataVariable(this.typedBindingPatternNode, implicit, new HashSet<>());
        }
        finalKeyword.ifPresent(token -> nodeBuilder.flag(FlowNode.NODE_FLAG_FINAL));
        endNode(variableDeclarationNode);
        this.typedBindingPatternNode = null;
    }

    @Override
    public void visit(ModuleVariableDeclarationNode moduleVariableDeclarationNode) {
        if (tryHandleDurableAgentDeclarationCanvas(moduleVariableDeclarationNode)) {
            return;
        }
        handleVariableNode(moduleVariableDeclarationNode);
    }

    // A module-level `workflow:DurableAgent` declaration opened as the diagram canvas (e.g. from
    // the overview): synthesize the agent-only view — a Start pill followed by the agent box
    // built from the declaration's config literal.
    private boolean tryHandleDurableAgentDeclarationCanvas(ModuleVariableDeclarationNode varDecl) {
        if (!(varDecl.typedBindingPattern().bindingPattern()
                instanceof CaptureBindingPatternNode captureBindingPattern)
                || varDecl.initializer().isEmpty()) {
            return false;
        }
        if (!WorkflowUtil.isDurableAgentDeclaration(varDecl, semanticModel)) {
            return false;
        }

        String agentVarName = captureBindingPattern.variableName().text();
        startNode(NodeKind.EVENT_START, varDecl).codedata()
                .lineRange(varDecl.lineRange())
                .sourceCode(varDecl.toSourceCode().strip());
        nodeBuilder.metadata()
                .addData(KIND_KEY, "Durable Agentic Workflow")
                .addData(LABEL_KEY, agentVarName);
        endNode();

        startNode(NodeKind.DURABLE_AGENT_RUN, varDecl).codedata()
                .org(WORKFLOW_ORG)
                .module(WORKFLOW_MODULE)
                .object(Constants.Workflow.DURABLE_AGENT_OBJECT_CLASS_NAME)
                .parentSymbol(agentVarName)
                .symbol(Constants.Workflow.AGENT_OBJECT_RUN_METHOD_NAME)
                .lineRange(varDecl.lineRange())
                .sourceCode(varDecl.toSourceCode().strip());
        nodeBuilder.metadata().addData("agentName", agentVarName);
        nodeBuilder.metadata().addData("agentBox", true);
        // Marks the synthetic agent-only view: an in-chain `agent.run(...)` statement carries the
        // agentBox marker too, but is a real statement whose diagram edges stay editable.
        nodeBuilder.metadata().addData("agentDeclarationCanvas", true);
        populateAgentDeclarationMetadata(varDecl, true);
        endNode();
        return true;
    }

    @Override
    public void visit(AssignmentStatementNode assignmentStatementNode) {
        ExpressionNode expression = assignmentStatementNode.expression();
        expression.accept(this);

        if (isNodeUnidentified()) {
            buildDefaultAssignNode(assignmentStatementNode, expression);
        } else if (nodeBuilder instanceof AgentBuilder
                || nodeBuilder instanceof ModelProviderBuilder
                || nodeBuilder instanceof EmbeddingProviderBuilder
                || nodeBuilder instanceof KnowledgeBaseBuilder
                || nodeBuilder instanceof VectorStoreBuilder
                || nodeBuilder instanceof DataLoaderBuilder
                || nodeBuilder instanceof ChunkerBuilder
                || nodeBuilder instanceof MemoryBuilder
                || nodeBuilder instanceof ShortTermMemoryStoreBuilder
                || nodeBuilder instanceof ClassInitBuilder) {
            // If an AI type node (agent, model provider, etc.) was identified, set the variable property on it
            String variableName = CommonUtils.getVariableName(assignmentStatementNode.varRef());
            nodeBuilder.properties().custom()
                    .metadata()
                        .label(AssignBuilder.VARIABLE_LABEL)
                        .description(AssignBuilder.VARIABLE_DOC)
                        .stepOut()
                    .type(Property.ValueType.LV_EXPRESSION)
                    .value(variableName)
                    .editable()
                    .stepOut()
                    .addProperty(Property.VARIABLE_KEY);
            if (nodeBuilder instanceof AgentBuilder
                    && assignmentStatementNode.varRef() instanceof FieldAccessExpressionNode) {
                nodeBuilder.properties().scope(Property.SERVICE_INIT_SCOPE);
            }
        }
        endNode(assignmentStatementNode);
    }

    private void buildDefaultAssignNode(AssignmentStatementNode assignmentStatementNode, ExpressionNode expression) {
        startNode(NodeKind.ASSIGN, assignmentStatementNode)
                .metadata()
                .description(AssignBuilder.DESCRIPTION)
                .stepOut()
                .properties()
                .expressionOrAction(expression, AssignBuilder.EXPRESSION_DOC, false);

        nodeBuilder.properties().custom()
                .metadata()
                    .label(AssignBuilder.VARIABLE_LABEL)
                    .description(AssignBuilder.VARIABLE_DOC)
                    .stepOut()
                .type(Property.ValueType.LV_EXPRESSION)
                .value(CommonUtils.getVariableName(assignmentStatementNode.varRef()))
                .editable()
                .stepOut()
                .addProperty(Property.VARIABLE_KEY, assignmentStatementNode.varRef());
    }

    @Override
    public void visit(CompoundAssignmentStatementNode compoundAssignmentStatementNode) {
        handleDefaultStatementNode(compoundAssignmentStatementNode);
    }

    @Override
    public void visit(BlockStatementNode blockStatementNode) {
        handleDefaultStatementNode(blockStatementNode);
    }

    @Override
    public void visit(QueryActionNode queryActionNode) {
        handleExpressionNode(queryActionNode);
    }

    @Override
    public void visit(BreakStatementNode breakStatementNode) {
        startNode(NodeKind.BREAK, breakStatementNode);
        endNode(breakStatementNode);
    }

    @Override
    public void visit(FailStatementNode failStatementNode) {
        startNode(NodeKind.FAIL, failStatementNode)
                .properties().expression(failStatementNode.expression(), FailBuilder.FAIL_EXPRESSION_DOC, false,
                        TypesGenerator.TYPE_ERROR);
        endNode(failStatementNode);
    }

    @Override
    public void visit(ExpressionStatementNode expressionStatementNode) {
        expressionStatementNode.expression().accept(this);
        if (isNodeUnidentified()) {
            handleExpressionNode(expressionStatementNode);
        }
        endNode(expressionStatementNode);
    }


    @Override
    public void visit(ContinueStatementNode continueStatementNode) {
        startNode(NodeKind.CONTINUE, continueStatementNode);
        endNode(continueStatementNode);
    }

    @Override
    public void visit(MethodCallExpressionNode methodCallExpressionNode) {
        if (forceAssign) {
            return;
        }
        Optional<Symbol> symbol = semanticModel.symbol(methodCallExpressionNode);
        if (symbol.isEmpty() || !(symbol.get() instanceof FunctionSymbol functionSymbol)) {
            handleExpressionNode(methodCallExpressionNode);
            return;
        }

        // Consider lang lib methods as a variable node with an expression
        if (CommonUtils.isValueLangLibFunction(functionSymbol)) {
            return;
        }

        Optional<ClassSymbol> optClassSymbol = getClassSymbol(methodCallExpressionNode.expression());
        if (optClassSymbol.isEmpty()) {
            handleExpressionNode(methodCallExpressionNode);
            return;
        }

        ExpressionNode expressionNode = methodCallExpressionNode.expression();
        NameReferenceNode nameReferenceNode = methodCallExpressionNode.methodName();
        String functionName = getIdentifierName(nameReferenceNode);
        ClassSymbol classSymbol = optClassSymbol.get();

        // ctx.sleep(...) — workflow Context regular method, not a remote call
        if (SLEEP_METHOD_NAME.equals(functionName)
                && CONTEXT_CLASS_NAME.equals(classSymbol.getName().orElse(""))
                && isWorkflowModule(classSymbol.getModule())) {
            startNode(NodeKind.SLEEP, expressionNode.parent());
            populateSleepNodeProperties(methodCallExpressionNode, functionSymbol);
            return;
        }

        // ctx.currentTime(), ctx.isReplaying(), ctx.lastReviewDecision(...) and the rest of the
        // context utility functions. Without mapping them back, reading a workflow renders them
        // as plain method calls instead of the nodes the palette wrote.
        if (CONTEXT_CLASS_NAME.equals(classSymbol.getName().orElse(""))
                && isWorkflowModule(classSymbol.getModule())) {
            WorkflowContextFunctionBuilder.FunctionSpec contextSpec =
                    WorkflowContextFunctionBuilder.specForMethod(functionName);
            // Only a call whose result is bound: the form's one field is the name it binds to, and
            // a bare call statement has none, so saving it would introduce a variable of its own.
            if (contextSpec != null && (this.typedBindingPatternNode != null
                    || enclosingAssignment(methodCallExpressionNode) != null)) {
                startNode(contextSpec.kind(), expressionNode.parent());
                populateContextFunctionProperties(methodCallExpressionNode, contextSpec);
                return;
            }
        }

        // Object-model durable agent: `<agentVar>.run(...)` renders the agent's declaration as
        // the agent box (role/instructions/model/capabilities from the config literal) inside
        // the caller's flow diagram.
        if (Constants.Workflow.DURABLE_AGENT_OBJECT_CLASS_NAME.equals(classSymbol.getName().orElse(""))
                && isWorkflowModule(classSymbol.getModule())) {
            if (Constants.Workflow.AGENT_OBJECT_RUN_METHOD_NAME.equals(functionName)) {
                startNode(NodeKind.DURABLE_AGENT_RUN, methodCallExpressionNode.parent());
                populateDurableAgentObjectRun(methodCallExpressionNode, expressionNode, functionSymbol, functionName);
                return;
            }
            // A start under a chosen id is its own node: it takes the id and the policies the
            // agent box's form has no place for.
            if (Constants.Workflow.AGENT_RUN_WITH_ID_METHOD_NAME.equals(functionName)) {
                startNode(NodeKind.DURABLE_AGENT_RUN_WITH_ID, methodCallExpressionNode.parent());
                populateDurableAgentObjectRunWithId(methodCallExpressionNode, expressionNode, functionSymbol);
                return;
            }
            // The agent's other driving methods have their own node kinds, and the palette
            // already writes them — without mapping the calls back, reading the file renders
            // them as plain `workflow : sendData` method calls instead of the send/wait nodes
            // the equivalent workflow flow gets.
            NodeKind agentCallKind = durableAgentCallKind(functionName);
            if (agentCallKind != null) {
                startNode(agentCallKind, methodCallExpressionNode.parent());
                populateDurableAgentObjectCall(methodCallExpressionNode, expressionNode, functionSymbol,
                        functionName, agentCallKind);
                return;
            }
        }

        if (isAgentClass(classSymbol)) {
            startNode(NodeKind.AGENT_CALL, expressionNode.parent());
            populateAgentMetaData(expressionNode, classSymbol);
        } else if (AiUtils.isTypedAgent(classSymbol)) {
            startNode(NodeKind.AGENT_RUN, expressionNode.parent());
            populateAgentRunMetaData(expressionNode, classSymbol);
        } else if (isAiKnowledgeBase(classSymbol)) {
            startNode(NodeKind.KNOWLEDGE_BASE_CALL, expressionNode.parent());
        } else if (AiUtils.isA2aTaskUpdate(classSymbol, functionName)) {
            startNode(NodeKind.A2A_TASK_UPDATE, methodCallExpressionNode.parent());
        } else if (AiUtils.isA2aTaskStore(classSymbol)) {
            startNode(NodeKind.A2A_TASK_STORE, methodCallExpressionNode.parent());
        } else if (AiUtils.isA2aDefaultHandler(classSymbol)) {
            startNode(NodeKind.A2A_HANDLER_CALL, methodCallExpressionNode.parent());
            if (AiUtils.isA2aRunOperation(functionName)) {
                A2aUtil.findExecuteMethod(semanticModel, methodCallExpressionNode)
                        .flatMap(method -> CommonUtils.getViewLineRange(method, moduleInfo, project))
                        .ifPresent(lineRange -> nodeBuilder.properties().view(lineRange));
            }
        } else {
            startNode(NodeKind.METHOD_CALL, methodCallExpressionNode.parent());
        }

        CommonUtils.getViewLineRange(functionSymbol, moduleInfo, project)
                .ifPresent(lineRange -> nodeBuilder.properties().view(lineRange));

        FunctionDataBuilder functionDataBuilder =
                new FunctionDataBuilder()
                        .name(functionName)
                        .functionSymbol(functionSymbol)
                        .semanticModel(semanticModel)
                        .userModuleInfo(moduleInfo)
                        .project(project)
                        .workspaceManager(workspaceManager)
                        .filePath(filePath);
        FunctionData functionData = functionDataBuilder.build();

        nodeBuilder
                .symbolInfo(functionSymbol)
                    .metadata()
                    .label(functionName)
                    .description(functionData.description())
                    .stepOut()
                .codedata()
                    .symbol(functionName)
                    .object(classSymbol.getName().orElse(""));
        if (isAiDataLoader(classSymbol)) {
            nodeBuilder.metadata().addData(CONNECTOR_TYPE, DATA_LOADER);
        }
        if (classSymbol.qualifiers().contains(Qualifier.CLIENT)) {
            Map<String, Object> metadataData = getConnectorMetadata(classSymbol);
            nodeBuilder.properties().callConnection(expressionNode, Property.CONNECTION_KEY, metadataData);
        } else {
            nodeBuilder.properties().callExpression(expressionNode, Property.CONNECTION_KEY);
        }
        processFunctionSymbol(methodCallExpressionNode, methodCallExpressionNode.arguments(), functionSymbol,
                functionData);
    }

    @Override
    public void visit(FunctionCallExpressionNode functionCallExpressionNode) {
        if (forceAssign) {
            return;
        }
        Optional<Symbol> symbol = semanticModel.symbol(functionCallExpressionNode);
        if (symbol.isEmpty() || symbol.get().kind() != SymbolKind.FUNCTION) {
            handleExpressionNode(functionCallExpressionNode);
            return;
        }

        FunctionSymbol functionSymbol = (FunctionSymbol) symbol.get();

        NameReferenceNode nameReferenceNode = functionCallExpressionNode.functionName();
        String functionName = getIdentifierName(nameReferenceNode);

        if (isDataMapperCall(functionSymbol)) {
            startNode(NodeKind.DATA_MAPPER_CALL, functionCallExpressionNode.parent());
        } else if (isAgentClass(symbol.get())) {
            startNode(NodeKind.AGENT_CALL, functionCallExpressionNode.parent());
        } else if (AiUtils.isTypedAgent(symbol.get())) {
            startNode(NodeKind.AGENT_RUN, functionCallExpressionNode.parent());
        } else if (naturalFunctions.containsKey(functionName)) {
            startNode(NodeKind.NP_FUNCTION_CALL, functionCallExpressionNode.parent());
        } else if (isWorkflowOperation(functionSymbol, RUN_METHOD_NAME)) {
            startNode(NodeKind.WORKFLOW_RUN, functionCallExpressionNode.parent());
        } else if (isWorkflowOperation(functionSymbol, RUN_WITH_ID_METHOD_NAME)) {
            startNode(NodeKind.WORKFLOW_RUN_WITH_ID, functionCallExpressionNode.parent());
        } else if (isWorkflowOperation(functionSymbol, SEND_DATA_METHOD_NAME)) {
            startNode(NodeKind.SEND_DATA, functionCallExpressionNode.parent());
        } else {
            // Check if the function returns an AI type (e.g., MODEL_PROVIDER via factory function)
            Optional<ReturnTypeNodeInfo> returnTypeInfo = getReturnTypeNodeInfo(functionSymbol);
            if (returnTypeInfo.isPresent() && isAiComponentKind(returnTypeInfo.get().nodeKind())) {
                ReturnTypeNodeInfo info = returnTypeInfo.get();
                startNode(info.nodeKind(), functionCallExpressionNode.parent());

                FunctionDataBuilder functionDataBuilder =
                        new FunctionDataBuilder()
                                .name(functionName)
                                .functionSymbol(functionSymbol)
                                .functionResultKind(getFunctionResultKind(info.classSymbol()))
                                .semanticModel(semanticModel)
                                .userModuleInfo(moduleInfo)
                                .project(project)
                                .workspaceManager(workspaceManager)
                                .filePath(filePath);
                FunctionData functionData = functionDataBuilder.build();

                processFunctionSymbol(functionCallExpressionNode, functionCallExpressionNode.arguments(),
                        functionSymbol, functionData);

                nodeBuilder
                        .metadata()
                            .label(functionData.packageName())
                            .description(functionData.description())
                            .icon(CommonUtils.generateIcon(functionData.org(), functionData.packageName(),
                                functionData.version()))
                            .stepOut()
                        .codedata()
                            .org(functionData.org())
                            .module(functionData.moduleName())
                            .symbol(functionName)
                            .stepOut()
                        .properties()
                            .scope(connectionScope)
                            .checkError(isCheckedCall(functionCallExpressionNode),
                                    NewConnectionBuilder.CHECK_ERROR_DOC, false);
                return;
            }
            NodeKind nodeKind = AiUtils.isEvalTemplateFunction(functionSymbol)
                    ? NodeKind.EVAL_TEMPLATE_CALL : NodeKind.FUNCTION_CALL;
            startNode(nodeKind, functionCallExpressionNode.parent());
        }

        CommonUtils.getViewLineRange(functionSymbol, moduleInfo, project)
                .ifPresent(lineRange -> nodeBuilder.properties().view(lineRange));

        FunctionDataBuilder functionDataBuilder =
                new FunctionDataBuilder()
                        .name(functionName)
                        .functionSymbol(functionSymbol)
                        .semanticModel(semanticModel)
                        .userModuleInfo(moduleInfo)
                        .project(project)
                        .workspaceManager(workspaceManager)
                        .filePath(filePath);
        FunctionData functionData = functionDataBuilder.build();

        processFunctionSymbol(functionCallExpressionNode, functionCallExpressionNode.arguments(), functionSymbol,
                functionData);

        nodeBuilder
                .symbolInfo(functionSymbol)
                .metadata()
                .label(functionName)
                .description(functionData.description())
                .stepOut()
                .codedata().symbol(functionName);

        addModelProviderMetadata(functionCallExpressionNode.arguments(), functionData);

        handleWorkflowFunctionSymbol(functionCallExpressionNode, functionSymbol);
    }

    // TODO: Data mappers are identified from the syntax tree of the declaring `data_mappings.bal` file, since the
    //  semantic model does not expose whether a function is expression-bodied.
    //  Use the symbol API once https://github.com/ballerina-platform/ballerina-lang/issues/44329 is fixed.
    private boolean isDataMapperCall(FunctionSymbol functionSymbol) {
        if (!CommonUtils.isDeclaredInDataMappingsFile(functionSymbol)) {
            return false;
        }
        Optional<ModuleID> moduleId = functionSymbol.getModule().map(ModuleSymbol::id);
        if (moduleId.isEmpty() || functionSymbol.getName().isEmpty()) {
            return false;
        }
        String key = moduleId.get().orgName() + "/" + moduleId.get().moduleName() + ":" + moduleId.get().version()
                + ":" + functionSymbol.getName().get();
        return dataMapperFunctions.computeIfAbsent(key, ignored ->
                PackageModuleUtils.findOwnerModule(project, functionSymbol)
                        .map(module -> CommonUtils.isDataMapperFunction(functionSymbol, module))
                        .orElse(false));
    }

    private void addModelProviderMetadata(SeparatedNodeList<FunctionArgumentNode> argumentNodes,
                                          FunctionData functionData) {
        if (functionData.parameters() == null) {
            return;
        }
        Map<String, Node> namedArgs = new HashMap<>();
        Queue<Node> positionalArgs = new LinkedList<>();
        calculateFunctionArgs(namedArgs, positionalArgs, argumentNodes);
        List<Node> positional = List.copyOf(positionalArgs);

        int index = 0;
        for (ParameterData parameter : functionData.parameters().values()) {
            String name = ParamUtils.removeLeadingSingleQuote(parameter.name());
            Node argument = namedArgs.containsKey(name) ? namedArgs.get(name)
                    : index < positional.size() ? positional.get(index++) : null;
            if (parameter.type() != null && parameter.type().endsWith(Constants.Ai.MODEL_PROVIDER_TYPE_NAME)
                    && argument instanceof ExpressionNode expression) {
                ModelData model = getModelIconUrl(expression);
                if (model != null) {
                    nodeBuilder.metadata().addData(Constants.NaturalFunctions.MODEL, model);
                }
                return;
            }
        }
    }

    private void handleWorkflowFunctionSymbol(FunctionCallExpressionNode functionCallExpressionNode,
                                              FunctionSymbol functionSymbol) {
        if (isWorkflowOperation(functionSymbol, RUN_METHOD_NAME)) {
            overrideSymbolFromFirstArg(functionCallExpressionNode.arguments(), RUN_PROCESS_FUNCTION_PARAM);
            populateWorkflowRunProperties(functionCallExpressionNode, 1, WorkflowRunBuilder.WORKFLOW_NAME_KEY,
                    WorkflowRunBuilder.INPUT_KEY, Property.VARIABLE_KEY);
        } else if (isWorkflowOperation(functionSymbol, RUN_WITH_ID_METHOD_NAME)) {
            overrideSymbolFromFirstArg(functionCallExpressionNode.arguments(), RUN_PROCESS_FUNCTION_PARAM);
            populateWorkflowRunProperties(functionCallExpressionNode, 2, WorkflowRunBuilder.WORKFLOW_NAME_KEY,
                    WorkflowRunWithIdBuilder.INSTANCE_ID_KEY, WorkflowRunBuilder.INPUT_KEY,
                    WorkflowRunWithIdBuilder.IF_RUNNING_KEY, WorkflowRunWithIdBuilder.IF_CLOSED_KEY,
                    Property.VARIABLE_KEY);
            // The policies are rarely set, so the form keeps them in the advanced section as the template does.
            Map<String, Property> properties = nodeBuilder.properties().build();
            for (String policy : WorkflowRunWithIdBuilder.POLICY_KEYS) {
                Property property = properties.get(policy);
                if (property != null) {
                    properties.put(policy, Property.Builder.copyFrom(property).advanced(true).build());
                }
            }
        } else if (isWorkflowOperation(functionSymbol, SEND_DATA_METHOD_NAME)) {
            // The signature types the workflow as a bare function; the template offers a dropdown.
            String workflow = argumentExpression(functionCallExpressionNode.arguments(), 0,
                    SendDataBuilder.WORKFLOW_NAME_KEY).map(expression -> expression.toSourceCode().trim()).orElse("");
            addWorkflowSelectProperty(SendDataBuilder.WORKFLOW_NAME_KEY, SendDataBuilder.WORKFLOW_NAME_LABEL,
                    SendDataBuilder.WORKFLOW_NAME_DOC, workflow);
        }
    }

    /**
     * Fixes properties after {@code processFunctionSymbol} runs on a {@code workflow:run(...)} or
     * {@code workflow:runWithId(...)} call. The generic path types the {@code input} property from the
     * library signature ({@code anydata input}), which loses the specific input type of the target
     * workflow function. This re-derives the {@code input} property type from the workflow function's
     * declared input parameter (the first parameter that is a subtype of {@code anydata};
     * {@code workflow:Context} and the events record are not anydata), matching the template path in
     * {@link WorkflowRunBuilder}. The raw {@code processFunction} property is dropped because the
     * function reference is carried in {@code codedata.symbol}.
     *
     * @param callNode    the call node
     * @param inputIndex  the position of the input argument in the call
     * @param keysInOrder the keys the form leads with, in the template's order
     */
    private void populateWorkflowRunProperties(FunctionCallExpressionNode callNode, int inputIndex,
                                               String... keysInOrder) {
        SeparatedNodeList<FunctionArgumentNode> args = callNode.arguments();
        Map<String, Property> currentProps = nodeBuilder.properties().build();
        currentProps.remove(RUN_PROCESS_FUNCTION_PARAM);
        // The generic path leaves checkError out for an unchecked call outside a do clause, but the workflow
        // writer reads a missing checkError as the template's `check`, so state "not checked" explicitly.
        if (!currentProps.containsKey(Property.CHECK_ERROR_KEY)) {
            nodeBuilder.properties().checkError(false);
        }

        // The anchor may arrive positionally or as `processFunction = ...`; a positional-only read
        // left the named form typed from the library signature (anydata) instead of the target
        // workflow's declared input type.
        Optional<ExpressionNode> processFunctionExpr = argumentExpression(args, 0, RUN_PROCESS_FUNCTION_PARAM);
        if (processFunctionExpr.isEmpty()) {
            return;
        }
        // The template offers the workflow as a dropdown that can be changed; so does the re-read form.
        addWorkflowSelectProperty(WorkflowRunBuilder.WORKFLOW_NAME_KEY, WorkflowRunBuilder.WORKFLOW_NAME_LABEL,
                WorkflowRunBuilder.WORKFLOW_NAME_DOC, processFunctionExpr.get().toSourceCode().trim());
        Optional<Symbol> resolvedSymbol = semanticModel.symbol(processFunctionExpr.get());
        if (resolvedSymbol.isPresent() && resolvedSymbol.get() instanceof FunctionSymbol workflowFuncSymbol) {
            retypeWorkflowInput(workflowFuncSymbol, args, inputIndex, RUN_INPUT_PARAM, WorkflowRunBuilder.INPUT_KEY,
                    WorkflowRunBuilder.INPUT_LABEL, WorkflowRunBuilder.INPUT_DOC, WorkflowRunBuilder.WORKFLOW_NAME_KEY);
        }
        WorkflowUtil.reorderProperties(currentProps, keysInOrder);
    }

    /**
     * Re-types a workflow start's {@code input} from the target workflow's declared input parameter, as
     * the template does, rather than from the library signature's {@code anydata}.
     */
    private void retypeWorkflowInput(FunctionSymbol workflowFunction, SeparatedNodeList<FunctionArgumentNode> args,
                                     int inputIndex, String inputParamName, String key, String label, String doc,
                                     String dependsOn) {
        Map<String, Property> currentProps = nodeBuilder.properties().build();
        TypeSymbol inputType = WorkflowRunBuilder.findWorkflowInputType(workflowFunction, semanticModel);
        if (inputType == null) {
            // The workflow function declares no input; drop the library-derived input property.
            currentProps.remove(key);
            return;
        }

        // Resolve the current input value from the call source, in either argument form.
        Node valueNode = argumentExpression(args, inputIndex, inputParamName).orElse(null);
        // The input property built by processFunctionSymbol already consumed the diagnostic-handler
        // cursor for this value node, so its diagnostics are correct — only its type is wrong
        // (library map<anydata>? vs the workflow's declared type). Capture those diagnostics and
        // re-apply them, and rebuild the type WITHOUT the handler so the single-pass cursor is not
        // advanced a second time for the same node (which would drop or misattribute diagnostics).
        Property existingInputProp = currentProps.get(key);
        String value = valueNode != null ? valueNode.toSourceCode().strip()
                : (existingInputProp != null && existingInputProp.value() != null
                        ? existingInputProp.value().toString() : "");
        Diagnostics existingDiagnostics = existingInputProp != null ? existingInputProp.diagnostics() : null;

        // Re-adding at the same key preserves the property's position in the form.
        Property.Builder<FormBuilder<NodeBuilder>> customPropBuilder = nodeBuilder.properties().custom();
        FormBuilder<NodeBuilder> formBuilder = customPropBuilder
                .metadata()
                    .label(label)
                    .description(doc)
                    .stepOut()
                .codedata().dependentProperty(dependsOn).stepOut()
                .value(value)
                .placeholder("")
                .editable()
                .stepOut();
        customPropBuilder.typeWithExpression(inputType, moduleInfo, valueNode, semanticModel, customPropBuilder);
        if (existingDiagnostics != null && existingDiagnostics.hasDiagnostics()) {
            customPropBuilder.diagnostics().hasDiagnostics();
            if (existingDiagnostics.diagnostics() != null) {
                customPropBuilder.diagnostics().diagnostics(existingDiagnostics.diagnostics());
            }
        }
        formBuilder.addProperty(key, valueNode);
    }

    private void processFunctionSymbol(NonTerminalNode callNode, SeparatedNodeList<FunctionArgumentNode> arguments,
                                       FunctionSymbol functionSymbol, FunctionData functionData) {
        final Map<String, Node> namedArgValueMap = new HashMap<>();
        final Queue<Node> positionalArgs = new LinkedList<>();
        calculateFunctionArgs(namedArgValueMap, positionalArgs, arguments);
        if (nodeBuilder instanceof AgentBuilder) {
            spreadAgentConfigArg(positionalArgs, namedArgValueMap);
        }

        Map<String, ParameterData> funcParamMap = new LinkedHashMap<>();
        Map<String, ParameterData> typeInferParamMap = new LinkedHashMap<>();
        FunctionTypeSymbol functionTypeSymbol = functionSymbol.typeDescriptor();

        functionData.parameters().forEach((key, paramResult) -> {
            if (paramResult.kind() == ParameterData.Kind.PATH_PARAM) {
                // Skip if `path` param
                return;
            }

            if (paramResult.kind() == ParameterData.Kind.PARAM_FOR_TYPE_INFER) {
                typeInferParamMap.put(key, paramResult);
                // Reserve the slot at its signature position so the later emission (which happens
                // after regular args and checkError) lands here instead of being appended.
                nodeBuilder.properties()
                        .reserveProperty(ParamUtils.removeLeadingSingleQuote(paramResult.name()));
                return;
            }

            funcParamMap.put(key, paramResult);
        });

        buildPropsFromFuncCallArgs(arguments, functionTypeSymbol, funcParamMap, positionalArgs, namedArgValueMap);
        handleCheckFlag(callNode, functionTypeSymbol);

        // Process PARAM_FOR_TYPE_INFER parameters at the end
        typeInferParamMap.forEach((key, paramResult) -> {
            String returnType = functionData.returnType();

            // Derive the value of the inferred type name
            String inferredTypeName;
            TypeSymbol targetVarType = null;
            // Check if the value exists in the named arg map
            Node node = namedArgValueMap.get(ParamUtils.removeLeadingSingleQuote(key));
            if (node != null) {
                inferredTypeName = node.toSourceCode();
            } else if (typedBindingPatternNode == null) {
                // Get the default value if the variable is absent
                inferredTypeName = paramResult.placeholder();
            } else {
                // Derive the inferred type from the variable type
                Optional<Symbol> symbol = semanticModel.symbol(typedBindingPatternNode);
                if (symbol.isEmpty() || symbol.get().kind() != SymbolKind.VARIABLE) {
                    // Drop the reserved slot so the placeholder doesn't leak into the output.
                    nodeBuilder.properties()
                            .removeProperty(ParamUtils.removeLeadingSingleQuote(paramResult.name()));
                    return;
                }
                targetVarType = ((VariableSymbol) symbol.get()).typeDescriptor();
                String variableType =
                        CommonUtils.getTypeSignature(((VariableSymbol) symbol.get()).typeDescriptor(), moduleInfo);

                inferredTypeName = deriveInferredType(variableType, returnType, key);
            }

            // Generate the property of the inferred type param
            nodeBuilder.codedata().inferredReturnType(functionData.returnError() ? returnType : null);
            Module module = fileModule()
                    .orElse(project.currentPackage().getDefaultModule());
            CallBuilder.buildInferredTypeProperty(nodeBuilder, paramResult, inferredTypeName, module, targetVarType,
                    callNode);
            AgentCallBuilder.postProcessTdProperty(nodeBuilder, key);
        });
        AgentCallBuilder.fixQueryPromptType(nodeBuilder, false);
        AgentRunBuilder.fixQueryPromptType(nodeBuilder, false);
    }

    private Optional<Module> fileModule() {
        if (fileModule == null) {
            fileModule = workspaceManager.module(filePath);
        }
        return fileModule;
    }

    private static String deriveInferredType(String variableType, String returnType, String key) {
        int keyIndex = returnType.indexOf(key);
        if (keyIndex == -1) {
            // If key is not found, fallback to returning variableType.
            return variableType;
        }
        String prefix = returnType.substring(0, keyIndex);
        String suffix = returnType.substring(keyIndex + key.length());

        // Check if variableType has the same structure as returnType.
        if (variableType.startsWith(prefix) && variableType.endsWith(suffix)) {
            return variableType.substring(prefix.length(), variableType.length() - suffix.length());
        }
        // If the structure doesn't match, return variableType as fallback.
        return variableType;
    }

    private boolean isAIModel(ClassSymbol classSymbol) {
        Optional<ModuleSymbol> optModule = classSymbol.getModule();
        if (optModule.isEmpty()) {
            return false;
        }
        ModuleID id = optModule.get().id();
        if (!isAiModelModule(id.orgName(), id.packageName())) {
            return false;
        }

        for (TypeSymbol typeSymbol : classSymbol.typeInclusions()) {
            Optional<String> optName = typeSymbol.getName();
            if (optName.isPresent()) {
                String name = optName.get();
                if (name.equals("ModelProvider") || name.equals("MemoryManager")) {
                    return true;
                }
            }
        }
        return false;
    }

    private ModelData getModelIconUrl(ExpressionNode expressionNode) {
        return AiUtils.getModelIconUrl(semanticModel, project, expressionNode);
    }

    private MemoryManagerData getMemoryData(ExpressionNode memory) {
        if (memory == null) {
            return null;
        }
        if (memory.kind() == SyntaxKind.EXPLICIT_NEW_EXPRESSION) {
            ExplicitNewExpressionNode newExpr = (ExplicitNewExpressionNode) memory;
            SeparatedNodeList<FunctionArgumentNode> arguments = newExpr.parenthesizedArgList().arguments();
            ModelData store = AiUtils.getMemoryStoreData(semanticModel, project, arguments);
            String size = store == null && arguments.size() == 1 ? arguments.get(0).toSourceCode() : "";
            return new MemoryManagerData(newExpr.typeDescriptor().toSourceCode(), size, store);
        }
        if (memory.kind() == SyntaxKind.SIMPLE_NAME_REFERENCE) {
            ModelData store = getInstanceInitializer(memory)
                    .flatMap(CodeAnalyzer::getNewExprArguments)
                    .map(arguments -> AiUtils.getMemoryStoreData(semanticModel, project, arguments))
                    .orElse(null);
            return semanticModel.symbol(memory)
                    .map(symbol -> AiUtils.getComponentType(semanticModel, project, symbol))
                    .filter(typeSymbol -> CommonUtils.getRawType(typeSymbol) instanceof ClassSymbol)
                    .or(() -> semanticModel.typeOf(memory))
                    .map(typeSymbol -> new MemoryManagerData(typeSymbol.getName().orElse("Memory Not Configured"),
                            AiUtils.MEMORY_DEFAULT_VALUE, store))
                    .orElse(null);
        }
        return null;
    }

    private MemoryManagerData defaultMemoryData(ClassSymbol classSymbol) {
        String name = getDefaultMemoryManagerName(classSymbol);
        return name.isEmpty() ? null : new MemoryManagerData(name, AiUtils.MEMORY_DEFAULT_VALUE, null);
    }

    private static String getIdentifierName(NameReferenceNode nameReferenceNode) {
        return switch (nameReferenceNode.kind()) {
            case QUALIFIED_NAME_REFERENCE -> ((QualifiedNameReferenceNode) nameReferenceNode).identifier().text();
            case SIMPLE_NAME_REFERENCE -> ((SimpleNameReferenceNode) nameReferenceNode).name().text();
            default -> "";
        };
    }

    @Override
    public void visit(WhileStatementNode whileStatementNode) {
        startNode(NodeKind.WHILE, whileStatementNode)
                .properties().condition(whileStatementNode.condition());

        BlockStatementNode whileBody = whileStatementNode.whileBody();
        Branch.Builder branchBuilder =
                startBranch(Branch.BODY_LABEL, NodeKind.CONDITIONAL, Branch.BranchKind.BLOCK,
                        Branch.Repeatable.ONE);
        analyzeBlock(whileBody, branchBuilder);
        endBranch(branchBuilder, whileBody);
        whileStatementNode.onFailClause().ifPresent(this::processOnFailClause);
        endNode(whileStatementNode);
    }

    private void processOnFailClause(OnFailClauseNode onFailClauseNode) {
        Branch.Builder branchBuilder =
                startBranch(Branch.ON_FAILURE_LABEL, NodeKind.ON_FAILURE, Branch.BranchKind.BLOCK,
                        Branch.Repeatable.ZERO_OR_ONE);
        if (onFailClauseNode.typedBindingPattern().isPresent()) {
            branchBuilder.properties().ignore(false).onErrorVariable(onFailClauseNode.typedBindingPattern().get());
        }
        BlockStatementNode onFailClauseBlock = onFailClauseNode.blockStatement();
        analyzeBlock(onFailClauseBlock, branchBuilder);
        endBranch(branchBuilder, onFailClauseBlock);
    }

    @Override
    public void visit(PanicStatementNode panicStatementNode) {
        startNode(NodeKind.PANIC, panicStatementNode)
                .properties().expression(panicStatementNode.expression(), PanicBuilder.PANIC_EXPRESSION_DOC, false,
                        TypesGenerator.TYPE_ERROR);
        endNode(panicStatementNode);
    }

    @Override
    public void visit(LocalTypeDefinitionStatementNode localTypeDefinitionStatementNode) {
        handleDefaultStatementNode(localTypeDefinitionStatementNode
        );
    }

    @Override
    public void visit(StartActionNode startActionNode) {
        startNode(NodeKind.START, startActionNode).properties()
                .expressionOrAction(startActionNode.expression(), StartBuilder.START_EXPRESSION_DOC, false);
    }

    @Override
    public void visit(LockStatementNode lockStatementNode) {
        startNode(NodeKind.LOCK, lockStatementNode);
        Branch.Builder branchBuilder =
                startBranch(Branch.BODY_LABEL, NodeKind.BODY, Branch.BranchKind.BLOCK, Branch.Repeatable.ONE);
        BlockStatementNode lockBody = lockStatementNode.blockStatement();
        analyzeBlock(lockBody, branchBuilder);
        endBranch(branchBuilder, lockBody);
        lockStatementNode.onFailClause().ifPresent(this::processOnFailClause);
        endNode(lockStatementNode);
    }

    @Override
    public void visit(ForkStatementNode forkStatementNode) {
        startNode(NodeKind.FORK, forkStatementNode);
        forkStatementNode.namedWorkerDeclarations().forEach(this::visit);
        endNode(forkStatementNode);
    }

    @Override
    public void visit(NamedWorkerDeclarator namedWorkerDeclarator) {
        // Analyze the worker init statements
        namedWorkerDeclarator.workerInitStatements().forEach(statement -> statement.accept(this));

        // Generate a parallel flow node for the named workers
        startNode(NodeKind.PARALLEL_FLOW);
        NodeList<NamedWorkerDeclarationNode> workers = namedWorkerDeclarator.namedWorkerDeclarations();
        LineRange startLineRange = workers.get(0).lineRange();
        LinePosition endLine = workers.get(workers.size() - 1).lineRange().endLine();
        workers.forEach(this::visit);
        nodeBuilder.codedata()
                .lineRange(LineRange.from(startLineRange.fileName(), startLineRange.startLine(), endLine));
        endNode();
    }

    @Override
    public void visit(NamedWorkerDeclarationNode namedWorkerDeclarationNode) {
        Branch.Builder workerBranchBuilder =
                startBranch(namedWorkerDeclarationNode.workerName().text(), NodeKind.WORKER, Branch.BranchKind.WORKER,
                        Branch.Repeatable.ONE_OR_MORE);

        // Set the properties of the worker branch
        Optional<Node> returnTypeDesc = namedWorkerDeclarationNode.returnTypeDesc();
        String type;
        if (returnTypeDesc.isPresent() && returnTypeDesc.get().kind() == SyntaxKind.RETURN_TYPE_DESCRIPTOR) {
            ReturnTypeDescriptorNode returnTypeDescriptorNode = (ReturnTypeDescriptorNode) returnTypeDesc.get();
            type = returnTypeDescriptorNode.type().toSourceCode().strip();
        } else {
            type = "";
        }
        workerBranchBuilder.properties()
                .data(namedWorkerDeclarationNode.workerName(), Property.WORKER_NAME, Property.WORKER_DOC,
                        "worker", false)
                .returnType(type);

        // Analyze the body of the worker
        analyzeBlock(namedWorkerDeclarationNode.workerBody(), workerBranchBuilder);
        endBranch(workerBranchBuilder, namedWorkerDeclarationNode);
    }

    @Override
    public void visit(WaitActionNode waitActionNode) {
        // Capture the future nodes associated with the wait node
        boolean waitAll = false;
        Node waitFutureExpr = waitActionNode.waitFutureExpr();
        List<Node> nodes = new ArrayList<>();
        switch (waitFutureExpr.kind()) {
            case BINARY_EXPRESSION -> {
                BinaryExpressionNode binaryExpressionNode = (BinaryExpressionNode) waitFutureExpr;
                Stack<Node> futuresStack = new Stack<>();

                // Capture the right most future
                futuresStack.push(binaryExpressionNode.rhsExpr());

                // Build the stack for the left futures, starting from the right
                Node lhsNode = binaryExpressionNode.lhsExpr();
                while (lhsNode.kind() == SyntaxKind.BINARY_EXPRESSION) {
                    BinaryExpressionNode nestedBinary = (BinaryExpressionNode) lhsNode;
                    futuresStack.push(nestedBinary.rhsExpr());
                    lhsNode = nestedBinary.lhsExpr();
                }
                futuresStack.push(lhsNode);

                // Add the futures to the node list in reverse order from the stack
                while (!futuresStack.isEmpty()) {
                    nodes.add(futuresStack.pop());
                }
            }
            case WAIT_FIELDS_LIST -> {
                WaitFieldsListNode waitFieldsListNode = (WaitFieldsListNode) waitFutureExpr;
                for (Node field : waitFieldsListNode.waitFields()) {
                    nodes.add(field);
                }
                waitAll = true;
            }
            default -> nodes.add(waitFutureExpr);
        }

        if (!waitAll) {
            // custom node
            // Check if this is a workflow wait for data (wait events.dataName)
            if (isWorkflowWaitData(waitActionNode)) {
                startNode(NodeKind.WAIT_DATA, waitActionNode.parent());
                populateSimpleWaitDataProperties(waitActionNode);
                markUncheckedStep(waitActionNode);
            } else {
                startNode(NodeKind.EXPRESSION, waitActionNode)
                        .properties().statement(waitActionNode);
            }
            return;
        }

        startNode(NodeKind.WAIT, waitActionNode);
        nodeBuilder.properties().custom().handleWaitNode(nodes).stepOut().addProperty(WaitBuilder.FUTURES_KEY);
    }

    @Override
    public void visit(TransactionStatementNode transactionStatementNode) {
        startNode(NodeKind.TRANSACTION, transactionStatementNode);
        Branch.Builder branchBuilder =
                startBranch(Branch.BODY_LABEL, NodeKind.BODY, Branch.BranchKind.BLOCK, Branch.Repeatable.ONE);
        BlockStatementNode blockStatementNode = transactionStatementNode.blockStatement();
        analyzeBlock(blockStatementNode, branchBuilder);
        endBranch(branchBuilder, blockStatementNode);
        transactionStatementNode.onFailClause().ifPresent(this::processOnFailClause);
        endNode(transactionStatementNode);
    }

    @Override
    public void visit(ForEachStatementNode forEachStatementNode) {
        startNode(NodeKind.FOREACH, forEachStatementNode)
                .properties()
                .forEachVariable(forEachStatementNode.typedBindingPattern(), new HashSet<>())
                .collection(forEachStatementNode.actionOrExpressionNode());
        Branch.Builder branchBuilder =
                startBranch(Branch.BODY_LABEL, NodeKind.BODY, Branch.BranchKind.BLOCK, Branch.Repeatable.ONE);
        BlockStatementNode blockStatementNode = forEachStatementNode.blockStatement();
        analyzeBlock(blockStatementNode, branchBuilder);
        endBranch(branchBuilder, blockStatementNode);
        forEachStatementNode.onFailClause().ifPresent(this::processOnFailClause);
        endNode(forEachStatementNode);
    }

    @Override
    public void visit(RollbackStatementNode rollbackStatementNode) {
        startNode(NodeKind.ROLLBACK, rollbackStatementNode);
        Optional<ExpressionNode> optExpr = rollbackStatementNode.expression();
        if (optExpr.isPresent()) {
            ExpressionNode expr = optExpr.get();
            expr.accept(this);
            nodeBuilder.properties().expression(expr, RollbackBuilder.ROLLBACK_EXPRESSION_DOC);
        }
        endNode(rollbackStatementNode);
    }

    @Override
    public void visit(RetryStatementNode retryStatementNode) {
        int retryCount;
        if (retryStatementNode.arguments().isEmpty()) {
            retryCount = 3;
        } else {
            Optional<Node> argumentOptional = retryStatementNode.arguments()
                    .map(arg -> arg.arguments().get(0));
            retryCount = argumentOptional.map(node -> Integer.parseInt(node.toString())).orElse(3);
        }

        StatementNode statementNode = retryStatementNode.retryBody();
        if (statementNode.kind() == SyntaxKind.BLOCK_STATEMENT) {
            startNode(NodeKind.RETRY, retryStatementNode)
                    .properties().retryCount(retryCount);

            Branch.Builder branchBuilder =
                    startBranch(Branch.BODY_LABEL, NodeKind.BODY, Branch.BranchKind.BLOCK, Branch.Repeatable.ONE);
            analyzeBlock((BlockStatementNode) statementNode, branchBuilder);
            endBranch(branchBuilder, statementNode);
            retryStatementNode.onFailClause().ifPresent(this::processOnFailClause);
            endNode(retryStatementNode);
        } else { // retry transaction node
            TransactionStatementNode transactionStatementNode = (TransactionStatementNode) statementNode;
            BlockStatementNode blockStatementNode = transactionStatementNode.blockStatement();
            startNode(NodeKind.TRANSACTION, retryStatementNode)
                    .properties().retryCount(retryCount);
            Branch.Builder branchBuilder =
                    startBranch(Branch.BODY_LABEL, NodeKind.BODY, Branch.BranchKind.BLOCK, Branch.Repeatable.ONE);
            analyzeBlock(blockStatementNode, branchBuilder);
            endBranch(branchBuilder, blockStatementNode);
            transactionStatementNode.onFailClause().ifPresent(this::processOnFailClause);
            endNode(retryStatementNode);
        }
    }

    @Override
    public void visit(CommitActionNode commitActionNode) {
        startNode(NodeKind.COMMIT, commitActionNode);
        endNode();
    }

    @Override
    public void visit(MatchStatementNode matchStatementNode) {
        startNode(NodeKind.MATCH, matchStatementNode)
                .properties().matchTarget(matchStatementNode.condition());

        NodeList<MatchClauseNode> matchClauseNodes = matchStatementNode.matchClauses();
        for (MatchClauseNode matchClauseNode : matchClauseNodes) {
            Optional<MatchGuardNode> matchGuardNode = matchClauseNode.matchGuard();
            CommentProperty commentProperty = new CommentProperty();
            String pattern = matchClauseNode.matchPatterns().stream()
                    .map(p -> removeLeadingAndTrailingMinutiae(p, commentProperty))
                    .collect(Collectors.joining("|"));
            String label = pattern;
            if (matchGuardNode.isPresent()) {
                label += " " + matchGuardNode.get().toSourceCode().strip();
            }

            Branch.Builder branchBuilder = startBranch(label, NodeKind.CONDITIONAL, Branch.BranchKind.BLOCK,
                    Branch.Repeatable.ONE_OR_MORE)
                    .properties().patterns(matchClauseNode, pattern, commentProperty).stepOut();

            matchGuardNode.ifPresent(guard -> branchBuilder.properties()
                    .expression(guard.expression(), Property.GUARD_KEY, Property.GUARD_DOC));
            analyzeBlock(matchClauseNode.blockStatement(), branchBuilder);
            endBranch(branchBuilder, matchClauseNode.blockStatement());
        }

        matchStatementNode.onFailClause().ifPresent(this::processOnFailClause);
        endNode(matchStatementNode);
    }

    @Override
    public void visit(DoStatementNode doStatementNode) {
        Optional<OnFailClauseNode> optOnFailClauseNode = doStatementNode.onFailClause();
        BlockStatementNode blockStatementNode = doStatementNode.blockStatement();
        if (optOnFailClauseNode.isEmpty()) {
            handleDefaultStatementNode(doStatementNode);
            return;
        }

        startNode(NodeKind.ERROR_HANDLER, doStatementNode);
        Branch.Builder branchBuilder =
                startBranch(Branch.BODY_LABEL, NodeKind.BODY, Branch.BranchKind.BLOCK, Branch.Repeatable.ONE);
        analyzeBlock(blockStatementNode, branchBuilder);
        endBranch(branchBuilder, blockStatementNode);
        processOnFailClause(optOnFailClauseNode.get());
        endNode(doStatementNode);
    }

    @Override
    public void visit(CheckExpressionNode checkExpressionNode) {
        checkExpressionNode.expression().accept(this);
        if (isNodeUnidentified()) {
            return;
        }

        String checkText = checkExpressionNode.checkKeyword().text();
        switch (checkText) {
            case Constants.CHECK -> nodeBuilder.flag(FlowNode.NODE_FLAG_CHECKED);
            case Constants.CHECKPANIC -> nodeBuilder.flag(FlowNode.NODE_FLAG_CHECKPANIC);
            default -> throw new IllegalStateException("Unexpected value: " + checkText);

        }
        nodeBuilder.codedata().nodeInfo(checkExpressionNode);
    }

    @Override
    public void visit(MappingConstructorExpressionNode mappingCtrExprNode) {
        handleConstructorExpressionNode(mappingCtrExprNode);
    }

    @Override
    public void visit(ListConstructorExpressionNode listCtrExprNode) {
        handleConstructorExpressionNode(listCtrExprNode);
    }

    private void handleConstructorExpressionNode(ExpressionNode constructorExprNode) {
        NonTerminalNode parent = constructorExprNode.parent();
        SyntaxKind kind = parent.kind();

        if (kind != SyntaxKind.ASSIGNMENT_STATEMENT && kind != SyntaxKind.MODULE_VAR_DECL &&
                kind != SyntaxKind.LOCAL_VAR_DECL) {
            return;
        }

        Optional<Symbol> parentSymbol = semanticModel.symbol(parent);
        parentSymbol.ifPresent(symbol -> CommonUtils.getRawType(
                ((VariableSymbol) symbol).typeDescriptor()).typeKind());

        //Treating these as variable nodes despite the force assign flag
//        if (parentSymbol.isPresent() && CommonUtils.getRawType(
//                ((VariableSymbol) parentSymbol.get()).typeDescriptor()).typeKind() == TypeDescKind.JSON &&
//                !forceAssign) {
//            Treating these as variable nodes despite the force assign flag
//            startNode(NodeKind.JSON_PAYLOAD, constructorExprNode)
//                    .metadata()
//                    .description(JsonPayloadBuilder.DESCRIPTION)
//                    .stepOut()
//                    .properties().expression(constructorExprNode);
    }
    // Utility methods

    /**
     * It's the responsibility of the parent node to add the children nodes when building the diagram. Hence, the method
     * only adds the node to the diagram if there is no active parent node which is building its branches.
     */
    private void endNode(Node node) {
        diagnosticHandler.resolveUnconsumed(nodeBuilder);
        nodeBuilder.codedata().nodeInfo(node);
        endNode();
    }

    private void endNode() {
        if (this.flowNodeBuilderStack.isEmpty()) {
            this.flowNodeList.add(buildNode());
        }
    }

    private NodeBuilder startNode(NodeKind kind) {
        this.nodeBuilder = NodeBuilder.getNodeFromKind(kind)
                .semanticModel(semanticModel)
                .defaultModuleName(moduleInfo);
        return this.nodeBuilder;
    }

    private NodeBuilder startNode(NodeKind kind, Node node) {
        this.nodeBuilder = NodeBuilder.getNodeFromKind(kind)
                .semanticModel(semanticModel)
                .diagnosticHandler(diagnosticHandler)
                .defaultModuleName(moduleInfo);
        diagnosticHandler.handle(nodeBuilder,
                node instanceof ExpressionNode ? node.parent().lineRange() : node.lineRange(), false);
        return this.nodeBuilder;
    }

    /**
     * Builds the flow node and resets the node builder.
     *
     * @return the built flow node
     */
    private FlowNode buildNode() {
        FlowNode node = nodeBuilder.build();
        this.nodeBuilder = null;
        return node;
    }

    /**
     * Starts a new branch and sets the node builder to the starting node of the branch.
     */
    private Branch.Builder startBranch(String label, NodeKind node, Branch.BranchKind kind,
                                       Branch.Repeatable repeatable) {
        this.flowNodeBuilderStack.push(nodeBuilder);
        this.nodeBuilder = null;
        return new Branch.Builder()
                .semanticModel(semanticModel)
                .defaultModuleName(moduleInfo)
                .diagnosticHandler(diagnosticHandler)
                .codedata().node(node).stepOut()
                .label(label)
                .kind(kind)
                .repeatable(repeatable);
    }

    /**
     * Ends the current branch and sets the node builder to the parent node.
     */
    private void endBranch(Branch.Builder branchBuilder, Node node) {
        branchBuilder.codedata().nodeInfo(node);
        nodeBuilder = this.flowNodeBuilderStack.pop();
        nodeBuilder.branch(branchBuilder.build());
    }

    private boolean isNodeUnidentified() {
        return this.nodeBuilder == null;
    }

    /**
     * The default procedure to handle the statement nodes. These nodes should be handled explicitly.
     *
     * @param statementNode the statement node
     */
    private void handleDefaultStatementNode(NonTerminalNode statementNode) {
        handleExpressionNode(statementNode);
        endNode(statementNode);
    }

    private void handleExpressionNode(NonTerminalNode statementNode) {
        // If there is a type binding pattern node, then default to the variable node
        if (typedBindingPatternNode != null) {
            return;
        }

        startNode(NodeKind.EXPRESSION, statementNode)
                .properties().statement(statementNode);
    }

    private void analyzeBlock(BlockStatementNode blockStatement, Branch.Builder branchBuilder) {
        for (Node statementOrComment : blockStatement.statementsWithComments()) {
            statementOrComment.accept(this);
            branchBuilder.node(buildNode());
        }
    }

    @Override
    protected void visitSyntaxNode(Node node) {
        // Skip visiting the child nodes of non-overridden methods.
    }

    private void genCommentNode(CommentMetadata comment) {
        startNode(NodeKind.COMMENT)
                .metadata().description(comment.comment()).stepOut()
                .properties().comment(comment.comment());
        nodeBuilder.codedata()
                .lineRange(comment.position)
                .sourceCode(comment.comment());
        endNode();
    }

    private String getIcon(String name) {
        for (Symbol symbol : semanticModel.moduleSymbols()) {
            if (symbol.kind() != SymbolKind.FUNCTION) {
                continue;
            }
            FunctionSymbol functionSymbol = (FunctionSymbol) symbol;
            if (functionSymbol.nameEquals(name)) {
                for (AnnotationAttachmentSymbol annotAttachment : functionSymbol.annotAttachments()) {
                    Optional<String> annotName = annotAttachment.typeDescriptor().getName();
                    if (annotName.isEmpty() || !annotName.get().equals("display")) {
                        continue;
                    }
                    Optional<ConstantValue> optAttachmentValue = annotAttachment.attachmentValue();
                    if (optAttachmentValue.isEmpty()) {
                        return "";
                    }
                    ConstantValue attachmentValue = optAttachmentValue.get();
                    if (attachmentValue.valueType().typeKind() != TypeDescKind.RECORD) {
                        return "";
                    }
                    HashMap<?, ?> valueMap = (HashMap<?, ?>) attachmentValue.value();
                    if (valueMap.get("iconPath") == null) {
                        return "";
                    }
                    return valueMap.get("iconPath").toString();
                }
            }
        }
        return "";
    }

    private Optional<String> resolveMcpToolKitClassName(ExpressionNode expressionNode) {
        Optional<String> fromSymbol =
                AiUtils.mcpToolKitClassName(semanticModel.symbol(expressionNode).orElse(null));
        if (fromSymbol.isPresent()) {
            return fromSymbol;
        }
        return semanticModel.typeOf(expressionNode).flatMap(AiUtils::mcpToolKitClassName);
    }

    // ai:A2aToolKit connects the agent to a remote A2A agent, shown to the user as an "A2A Agent" tool.
    private boolean isA2aToolKit(ExpressionNode expressionNode) {
        return mcpToolKitType(expressionNode).map(CommonUtils::isAiA2aToolKit).orElse(false);
    }

    private Optional<TypeSymbol> mcpToolKitType(ExpressionNode expressionNode) {
        return semanticModel.symbol(expressionNode)
                .flatMap(symbol -> symbol instanceof VariableSymbol variable ? Optional.of(variable.typeDescriptor())
                        : symbol instanceof ClassFieldSymbol field ? Optional.of(field.typeDescriptor())
                        : Optional.empty())
                .or(() -> semanticModel.typeOf(expressionNode));
    }

    // The icon the toolkit's class carries from its MCP server, else the generic MCP icon.
    private static String mcpToolKitIcon(Optional<TypeSymbol> toolKitType) {
        return toolKitType.flatMap(AiUtils::mcpToolKitIcon).orElse(ICON_PATH);
    }

    // The name the toolkit's class carries from its MCP server, or null when it has none.
    private static String mcpToolKitLabel(Optional<TypeSymbol> toolKitType) {
        return toolKitType.flatMap(AiUtils::mcpToolKitLabel).orElse(null);
    }

    private Optional<MethodSymbol> resolveToolMethod(FieldAccessExpressionNode fieldAccess, String toolName) {
        Node parent = fieldAccess.parent();
        while (parent != null && !(parent instanceof ClassDefinitionNode)) {
            parent = parent.parent();
        }
        if (parent != null && semanticModel.symbol(parent).orElse(null) instanceof ClassSymbol classSymbol) {
            return Optional.ofNullable(classSymbol.methods().get(toolName));
        }
        return Optional.empty();
    }

    private ToolData importedToolData(QualifiedNameReferenceNode toolRef) {
        Optional<FunctionSymbol> function = semanticModel.symbol(toolRef)
                .filter(FunctionSymbol.class::isInstance)
                .map(FunctionSymbol.class::cast);
        String description = function.flatMap(FunctionSymbol::documentation)
                .flatMap(Documentation::description)
                .orElse("");
        boolean requiresApproval = function.isPresent() && AiUtils.readRequiresApproval(function.get(), project);
        String type = function.isPresent() && isAgentDelegationTool(function.get()) ? AGENT_TOOL_TYPE : null;
        return new ToolData(toolRef.toSourceCode().trim(), "", description, type, requiresApproval, null, null);
    }

    private String getToolDescription(String toolName) {
        for (Symbol symbol : semanticModel.moduleSymbols()) {
            if (symbol.kind() != SymbolKind.FUNCTION) {
                continue;
            }
            FunctionSymbol functionSymbol = (FunctionSymbol) symbol;
            if (!functionSymbol.getName().orElseThrow().equals(toolName)) {
                continue;
            }
            Optional<Documentation> optDoc = functionSymbol.documentation();
            if (optDoc.isEmpty()) {
                break;
            }
            Optional<String> optDescription = optDoc.get().description();
            if (optDescription.isEmpty()) {
                break;
            }
            return optDescription.get();
        }

        return "";
    }

    private boolean isAgentDelegationTool(FunctionSymbol functionSymbol) {
        Optional<Location> location = functionSymbol.getLocation();
        Optional<ModuleID> module = functionSymbol.getModule().map(ModuleSymbol::id);
        if (location.isEmpty() || module.isEmpty()) {
            return false;
        }
        // An imported tool's location only resolves in the package and module that declare it.
        Project owner = isCurrentPackage(module.get()) ? project
                : AiUtils.findWorkspacePackage(module.get(), project).orElse(null);
        Document document = owner == null ? null : CommonUtils.getDocument(owner, location.get());
        if (document == null) {
            return false;
        }
        SemanticModel model =
                PackageUtil.getCompilation(owner.currentPackage()).getSemanticModel(document.module().moduleId());
        NonTerminalNode node = ((ModulePartNode) document.syntaxTree().rootNode())
                .findNode(location.get().textRange());
        while (node != null && !(node instanceof FunctionDefinitionNode)) {
            node = node.parent();
        }
        return node != null && delegatesToAgentRun(((FunctionDefinitionNode) node).functionBody(), model);
    }

    private boolean isCurrentPackage(ModuleID module) {
        Package currentPackage = project.currentPackage();
        return module.orgName().equals(currentPackage.packageOrg().value())
                && module.packageName().equals(currentPackage.packageName().value());
    }

    private boolean delegatesToAgentRun(Node node, SemanticModel model) {
        if (!(node instanceof NonTerminalNode nonTerminal)) {
            return false;
        }
        if (node instanceof MethodCallExpressionNode methodCall
                && methodCall.methodName().toString().trim().equals(RUN_METHOD)) {
            Optional<TypeSymbol> receiverType = model.typeOf(methodCall.expression());
            if (receiverType.isPresent() && CommonUtils.getRawType(receiverType.get()) instanceof ClassSymbol cls
                    && (isAgentClass(cls) || AiUtils.isTypedAgent(cls))) {
                return true;
            }
        }
        for (Node child : nonTerminal.children()) {
            if (delegatesToAgentRun(child, model)) {
                return true;
            }
        }
        return false;
    }

    private Optional<ImplicitNewExpressionNode> getNewExpr(ExpressionNode expressionNode) {
        NonTerminalNode expr = expressionNode;
        if (expressionNode.kind() == SyntaxKind.CHECK_EXPRESSION) {
            expr = ((CheckExpressionNode) expr).expression();
        }
        if (expr.kind() == SyntaxKind.IMPLICIT_NEW_EXPRESSION) {
            return Optional.of((ImplicitNewExpressionNode) expr);
        }

        // Handle variable references - follow the reference to find the actual new expression
        if (expr instanceof NameReferenceNode) {
            return semanticModel.symbol(expr)
                    .filter(s -> s instanceof VariableSymbol)
                    .map(s -> (VariableSymbol) s)
                    .flatMap(variableSymbol -> variableSymbol.getLocation()
                            .flatMap(location -> Optional.ofNullable(CommonUtils.getDocument(project, location))
                                    .flatMap(document -> CommonUtil.findNode(variableSymbol, document.syntaxTree())
                                            .flatMap(varNode -> Optional.ofNullable(
                                                            getInitializerFromVariableNode(varNode))
                                                    .flatMap(this::getNewExpr)))));
        }

        return Optional.empty();
    }

    /**
     * Extracts class definition information for MCP toolkit classes. Returns a Map containing the class definition's
     * codedata.
     *
     * @param classSymbol The class symbol representing the MCP toolkit class
     * @return A Map containing "lineRange" if found, null otherwise
     */
    private Map<String, Object> getClassDefinitionCodedata(ClassSymbol classSymbol) {
        Optional<Location> optLocation = classSymbol.getLocation();
        if (optLocation.isEmpty()) {
            return null;
        }

        Location location = optLocation.get();
        Document document = CommonUtils.getDocument(project, location);
        if (document == null) {
            return null;
        }

        Optional<NonTerminalNode> optNode = CommonUtil.findNode(classSymbol, document.syntaxTree());

        if (optNode.isEmpty()) {
            return null;
        }

        NonTerminalNode classNode = optNode.get();
        Map<String, Object> classDefinitionData = new LinkedHashMap<>();
        classDefinitionData.put("lineRange", classNode.lineRange());

        return classDefinitionData;
    }

    /**
     * Extracts the permitted tools from the `permittedTools` map in the MCP toolkit class's init method.
     *
     * @param classSymbol The class symbol representing the MCP toolkit class
     * @return A list of permitted tool names, or an empty list if not found
     */
    private String getPermittedToolsFromClass(ClassSymbol classSymbol) {
        Optional<Location> optLocation = classSymbol.getLocation();
        if (optLocation.isEmpty()) {
            return "()";
        }

        Location location = optLocation.get();
        Document document = CommonUtils.getDocument(project, location);
        if (document == null) {
            return "()";
        }

        Optional<NonTerminalNode> optNode = CommonUtil.findNode(classSymbol, document.syntaxTree());

        if (optNode.isEmpty() || !(optNode.get() instanceof ClassDefinitionNode classNode)) {
            return "()";
        }

        // Find the init method in the class
        for (Node member : classNode.members()) {
            if (member.kind() != SyntaxKind.OBJECT_METHOD_DEFINITION) {
                continue;
            }

            FunctionDefinitionNode methodNode = (FunctionDefinitionNode) member;
            if (!methodNode.functionName().text().equals("init")) {
                continue;
            }

            // Find the permittedTools variable in the init method
            FunctionBodyNode bodyNode = methodNode.functionBody();
            if (!(bodyNode instanceof FunctionBodyBlockNode blockNode)) {
                continue;
            }

            for (StatementNode statement : blockNode.statements()) {
                if (statement.kind() != SyntaxKind.LOCAL_VAR_DECL) {
                    continue;
                }

                VariableDeclarationNode varDecl = (VariableDeclarationNode) statement;
                String variableName = varDecl.typedBindingPattern().bindingPattern().toSourceCode().trim();

                if (!variableName.equals("permittedTools")) {
                    continue;
                }

                // Extract the keys from the mapping constructor
                Optional<ExpressionNode> optInitializer = varDecl.initializer();
                if (optInitializer.isEmpty() ||
                        optInitializer.get().kind() != SyntaxKind.MAPPING_CONSTRUCTOR) {
                    continue;
                }

                MappingConstructorExpressionNode mappingExpr =
                        (MappingConstructorExpressionNode) optInitializer.get();

                List<String> toolNames = new ArrayList<>();
                for (MappingFieldNode field : mappingExpr.fields()) {
                    if (field.kind() == SyntaxKind.SPECIFIC_FIELD) {
                        SpecificFieldNode specificField = (SpecificFieldNode) field;
                        String fieldName = specificField.fieldName().toSourceCode().trim();
                        // Remove quotes if present
                        if (fieldName.startsWith("\"") && fieldName.endsWith("\"")) {
                            fieldName = fieldName.substring(1, fieldName.length() - 1);
                        }
                        toolNames.add(fieldName);
                    }
                }
                // Convert list to JSON array string format
                return toolNames.stream()
                        .map(name -> "\"" + name + "\"")
                        .collect(Collectors.joining(", ", "[", "]"));
            }
        }
        return "()";
    }

    /**
     * Extracts tool scopes from {@code @ai:AgentTool} annotations on the MCP toolkit class methods. Builds a reverse
     * mapping from method names to original tool names using the {@code permittedTools} map, then extracts scopes from
     * each method's annotation.
     *
     * @param classSymbol The class symbol representing the MCP toolkit class
     * @return A JSON string mapping tool names to their scopes, or null if no scopes are found
     */
    private String getToolScopesFromClass(ClassSymbol classSymbol) {
        Optional<Location> optLocation = classSymbol.getLocation();
        if (optLocation.isEmpty()) {
            return null;
        }

        Document document = CommonUtils.getDocument(project, optLocation.get());
        if (document == null) {
            return null;
        }

        Optional<NonTerminalNode> optNode = CommonUtil.findNode(classSymbol, document.syntaxTree());
        if (optNode.isEmpty() || !(optNode.get() instanceof ClassDefinitionNode classNode)) {
            return null;
        }

        // Build reverse mapping: methodName -> originalToolName from the permittedTools map in init
        Map<String, String> methodToToolName = buildMethodToToolNameMapping(classNode);

        // Extract scopes from @ai:AgentTool annotations on each method
        Map<String, List<String>> toolScopes = new TreeMap<>();
        Set<String> predefinedMethods = Set.of("init", "getTools");

        for (Node member : classNode.members()) {
            if (member.kind() != SyntaxKind.OBJECT_METHOD_DEFINITION) {
                continue;
            }

            FunctionDefinitionNode methodNode = (FunctionDefinitionNode) member;
            String methodName = methodNode.functionName().text();
            if (predefinedMethods.contains(methodName)) {
                continue;
            }

            List<String> scopes = extractScopesFromAnnotation(methodNode);
            if (!scopes.isEmpty()) {
                // Map back to original tool name if we have a mapping, otherwise use method name
                String toolName = methodToToolName.getOrDefault(methodName, methodName);
                toolScopes.put(toolName, scopes);
            }
        }

        if (toolScopes.isEmpty()) {
            return null;
        }

        return new Gson().toJson(toolScopes);
    }

    private boolean hasContextInAllMcpTools(ClassSymbol classSymbol) {
        Optional<Location> optLocation = classSymbol.getLocation();
        if (optLocation.isEmpty()) {
            return false;
        }

        Document document = CommonUtils.getDocument(project, optLocation.get());
        if (document == null) {
            return false;
        }

        Optional<NonTerminalNode> optNode = CommonUtil.findNode(classSymbol, document.syntaxTree());
        if (optNode.isEmpty() || !(optNode.get() instanceof ClassDefinitionNode classNode)) {
            return false;
        }

        boolean hasTool = false;
        for (Node member : classNode.members()) {
            if (member.kind() != SyntaxKind.OBJECT_METHOD_DEFINITION) {
                continue;
            }
            FunctionDefinitionNode methodNode = (FunctionDefinitionNode) member;
            String methodName = methodNode.functionName().text();
            if (methodName.equals("init") || methodName.equals("getTools")) {
                continue;
            }
            boolean isAgentTool = methodNode.metadata().stream()
                    .flatMap(metadata -> metadata.annotations().stream())
                    .anyMatch(annotation -> annotation.annotReference().toSourceCode().trim().equals("ai:AgentTool"));
            if (!isAgentTool) {
                continue;
            }
            hasTool = true;
            SeparatedNodeList<ParameterNode> parameters = methodNode.functionSignature().parameters();
            if (parameters.isEmpty() || !parameters.get(0).toSourceCode().trim().matches("ai:Context\\s+ctx\\b.*")) {
                return false;
            }
        }
        return hasTool;
    }

    /**
     * Checks whether a generated MCP toolkit class is built on the mcp.v2 client, by the module of its
     * {@code mcpClient} field.
     */
    private boolean isMcpV2ToolKit(ClassSymbol classSymbol) {
        ClassFieldSymbol mcpClientField = classSymbol.fieldDescriptors().get("mcpClient");
        if (mcpClientField == null) {
            return false;
        }
        return mcpClientField.typeDescriptor().getModule()
                .map(module -> Constants.Ai.BALLERINA_ORG.equals(module.id().orgName())
                        && Constants.Ai.MCP_V2_MODULE.equals(module.id().moduleName()))
                .orElse(false);
    }

    /**
     * Builds a mapping from method names to original tool names by parsing the permittedTools map in the init method.
     */
    private Map<String, String> buildMethodToToolNameMapping(ClassDefinitionNode classNode) {
        Map<String, String> mapping = new HashMap<>();
        for (Node member : classNode.members()) {
            if (member.kind() != SyntaxKind.OBJECT_METHOD_DEFINITION) {
                continue;
            }
            FunctionDefinitionNode methodNode = (FunctionDefinitionNode) member;
            if (!methodNode.functionName().text().equals("init")) {
                continue;
            }
            FunctionBodyNode bodyNode = methodNode.functionBody();
            if (!(bodyNode instanceof FunctionBodyBlockNode blockNode)) {
                continue;
            }
            for (StatementNode statement : blockNode.statements()) {
                if (statement.kind() != SyntaxKind.LOCAL_VAR_DECL) {
                    continue;
                }
                VariableDeclarationNode varDecl = (VariableDeclarationNode) statement;
                String variableName = varDecl.typedBindingPattern().bindingPattern().toSourceCode().trim();
                if (!variableName.equals("permittedTools")) {
                    continue;
                }
                Optional<ExpressionNode> optInitializer = varDecl.initializer();
                if (optInitializer.isEmpty() ||
                        optInitializer.get().kind() != SyntaxKind.MAPPING_CONSTRUCTOR) {
                    continue;
                }
                MappingConstructorExpressionNode mappingExpr =
                        (MappingConstructorExpressionNode) optInitializer.get();
                for (MappingFieldNode field : mappingExpr.fields()) {
                    if (field.kind() == SyntaxKind.SPECIFIC_FIELD) {
                        SpecificFieldNode specificField = (SpecificFieldNode) field;
                        String toolName = specificField.fieldName().toSourceCode().trim();
                        if (toolName.startsWith("\"") && toolName.endsWith("\"")) {
                            toolName = toolName.substring(1, toolName.length() - 1);
                        }
                        // Value is like "self.methodName" - extract method name
                        if (specificField.valueExpr().isPresent()) {
                            String valueSource = specificField.valueExpr().get().toSourceCode().trim();
                            if (valueSource.startsWith("self.")) {
                                String methodName = valueSource.substring(5);
                                mapping.put(methodName, toolName);
                            }
                        }
                    }
                }
            }
        }
        return mapping;
    }

    // TODO: Clean this up, and move to AiUtils

    /**
     * Extracts OAuth scopes from an {@code @ai:AgentTool} annotation on a function definition.
     */
    private List<String> extractScopesFromAnnotation(FunctionDefinitionNode methodNode) {
        Optional<MetadataNode> optMetadata = methodNode.metadata();
        if (optMetadata.isEmpty()) {
            return List.of();
        }

        for (AnnotationNode annotation : optMetadata.get().annotations()) {
            String annotRef = annotation.annotReference().toSourceCode().trim();
            if (!annotRef.equals("ai:AgentTool")) {
                continue;
            }

            // Check if annotation has a value (mapping constructor)
            Optional<MappingConstructorExpressionNode> optAnnotValue = annotation.annotValue();
            if (optAnnotValue.isEmpty()) {
                continue;
            }

            // Look for auth field
            for (MappingFieldNode field : optAnnotValue.get().fields()) {
                if (field.kind() != SyntaxKind.SPECIFIC_FIELD) {
                    continue;
                }
                SpecificFieldNode specificField = (SpecificFieldNode) field;
                String fieldName = specificField.fieldName().toSourceCode().trim();
                if (!fieldName.equals("auth") || specificField.valueExpr().isEmpty()) {
                    continue;
                }

                ExpressionNode authExpr = specificField.valueExpr().get();
                if (authExpr.kind() != SyntaxKind.MAPPING_CONSTRUCTOR) {
                    continue;
                }

                // Look for scopes field inside auth
                MappingConstructorExpressionNode authMapping =
                        (MappingConstructorExpressionNode) authExpr;
                for (MappingFieldNode innerField : authMapping.fields()) {
                    if (innerField.kind() != SyntaxKind.SPECIFIC_FIELD) {
                        continue;
                    }
                    SpecificFieldNode scopesField = (SpecificFieldNode) innerField;
                    String innerFieldName = scopesField.fieldName().toSourceCode().trim();
                    if (!innerFieldName.equals("scopes") || scopesField.valueExpr().isEmpty()) {
                        continue;
                    }

                    ExpressionNode scopesExpr = scopesField.valueExpr().get();
                    if (scopesExpr.kind() != SyntaxKind.LIST_CONSTRUCTOR) {
                        continue;
                    }

                    ListConstructorExpressionNode listNode = (ListConstructorExpressionNode) scopesExpr;
                    List<String> scopes = new ArrayList<>();
                    for (Node item : listNode.expressions()) {
                        String scopeValue = item.toSourceCode().trim();
                        if (scopeValue.startsWith("\"") && scopeValue.endsWith("\"")) {
                            scopeValue = scopeValue.substring(1, scopeValue.length() - 1);
                        }
                        scopes.add(scopeValue);
                    }
                    return scopes;
                }
            }
        }
        return List.of();
    }

    // Check whether a type symbol is subType of `RawTemplate`
    private boolean isSubTypeOfRawTemplate(TypeSymbol typeSymbol) {
        if (typeSymbol == null) {
            return false;
        }

        // TODO: Once https://github.com/ballerina-platform/ballerina-lang/pull/43871 is merged,
        //  we can use `typeSymbol.subtypeOf(semanticModel.types().RAW_TEMPLATE)` to check the subtyping
        Optional<Symbol> rawSymbolOptional = semanticModel.types()
                .getTypeByName(BALLERINA_ORG_NAME, "lang.object", "0.0.0", "RawTemplate");
        if (rawSymbolOptional.isEmpty()) {
            return false;
        }
        TypeDefinitionSymbol rawTypeDefSymbol = (TypeDefinitionSymbol) rawSymbolOptional.get();

        TypeSymbol rawTemplateTypeDesc = rawTypeDefSymbol.typeDescriptor();
        return typeSymbol.subtypeOf(rawTemplateTypeDesc);
    }

    public List<FlowNode> getFlowNodes() {
        return flowNodeList;
    }

    private record CommentMetadata(String comment, LineRange position) {

    }

    // label: the display name to show for the tool, when it differs from its variable name (an MCP toolkit's
    // server name); null otherwise.
    private record ToolData(String name, String path, String description, String type,
                            boolean requiresApproval, String className, String label) {

    }

    // TODO: Update data based on requirements
    private record MemoryManagerData(String type, String size, ModelData store) {

    }

    private String removeLeadingAndTrailingMinutiae(Node node, CommentProperty commentProperty) {
        String sourceCode = node.toSourceCode().strip();
        String leadingMinutiae = node.leadingMinutiae().toString();
        if (leadingMinutiae.contains("//")) {
            commentProperty.setLeadingComment(leadingMinutiae.substring(leadingMinutiae.indexOf("//")));
        }
        sourceCode = sourceCode.replace(leadingMinutiae.strip(), "");

        String trailingMinutiae = node.trailingMinutiae().toString();
        if (trailingMinutiae.contains("//")) {
            commentProperty.setTrailingComment(trailingMinutiae.substring(trailingMinutiae.indexOf("//")));
        }
        sourceCode = sourceCode.replace(trailingMinutiae.strip(), "");
        return sourceCode.strip();
    }

    private static String getPathString(NodeList<Node> nodes) {
        return nodes.stream()
                .map(node -> node.toString().trim())
                .collect(Collectors.joining());
    }

    private boolean isAgent(ServiceDeclarationNode serviceDeclarationNode) {
        SeparatedNodeList<ExpressionNode> expressions = serviceDeclarationNode.expressions();
        if (expressions.isEmpty()) {
            return false;
        }

        ExpressionNode listenerExpression = expressions.get(0);
        Optional<TypeSymbol> typeSymbol = semanticModel.typeOf(listenerExpression);
        if (typeSymbol.isEmpty()) {
            return false;
        }

        TypeSymbol listenerTypeSymbol = getListenerTypeSymbol(typeSymbol.get());
        if (listenerTypeSymbol == null) {
            return false;
        }

        Optional<ModuleSymbol> module = listenerTypeSymbol.getModule();
        return module.isPresent() && AI_AGENT.equals(module.get().id().moduleName());
    }

    private TypeSymbol getListenerTypeSymbol(TypeSymbol typeSymbol) {
        if (typeSymbol.typeKind() == TypeDescKind.UNION) {
            UnionTypeSymbol unionTypeSymbol = (UnionTypeSymbol) typeSymbol;
            return unionTypeSymbol.memberTypeDescriptors().stream()
                    .filter(member -> !member.subtypeOf(semanticModel.types().ERROR))
                    .findFirst().orElse(null);
        }
        return typeSymbol;
    }

    /**
     * Represents the function kind to display in the flow model.
     *
     * @since 1.0.1
     */
    public enum FunctionKind {
        FUNCTION("Function"),
        REMOTE_FUNCTION("Remote Function"),
        RESOURCE("Resource"),
        AI_CHAT_AGENT("Chat Agent Service"),
        WORKFLOW("Workflow"),
        DURABLE_AGENT("Durable Agentic Workflow"),
        ACTIVITY("Activity");

        private final String value;

        FunctionKind(String value) {
            this.value = value;
        }

        public String getValue() {
            return value;
        }
    }
}
