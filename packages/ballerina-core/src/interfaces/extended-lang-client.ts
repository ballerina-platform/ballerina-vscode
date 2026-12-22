/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { CodeAction, Diagnostic, DocumentSymbol, SymbolInformation, TextDocumentItem, WorkspaceEdit } from "vscode-languageserver-types";
import { CMDiagnostics, ComponentModel } from "./component";
import { DocumentIdentifier, LinePosition, LineRange, NOT_SUPPORTED_TYPE, Position, Range } from "./common";
import { BallerinaConnectorInfo, BallerinaExampleCategory, BallerinaModuleResponse, BallerinaModulesRequest, BallerinaTrigger, BallerinaTriggerInfo, BallerinaConnector, ExecutorPosition, ExpressionRange, JsonToRecordMapperDiagnostic, MainTriggerModifyRequest, NoteBookCellOutputValue, NotebookCellMetaInfo, OASpec, PackageSummary, PartialSTModification, ResolvedTypeForExpression, ResolvedTypeForSymbol, STModification, SequenceModel, SequenceModelDiagnostic, ServiceTriggerModifyRequest, SymbolDocumentation, XMLToRecordConverterDiagnostic, TypeField, ComponentInfo } from "./ballerina";
import { ModulePart, STNode } from "@wso2/syntax-tree";
import { CodeActionParams, DefinitionParams, DocumentSymbolParams, ExecuteCommandParams, InitializeParams, InitializeResult, LocationLink, RenameParams } from "vscode-languageserver-protocol";
import { AvailableNode, Category, Flow, FlowNode, CodeData, ConfigVariable, FunctionNode, Property, PropertyTypeMemberInfo, DIRECTORY_MAP, Imports, NodeKind, InputType, FormFieldInputType, ProjectStructureArtifactResponse, VISIBILITY } from "./bi";
import { ConnectorRequest, ConnectorResponse } from "../rpc-types/connector-wizard/interfaces";
import { SqFlow } from "../rpc-types/sequence-diagram/interfaces";
import { FieldType, FunctionModel, ListenerModel, PropertyModel, ServiceClassModel, ServiceInitModel, ServiceModel, ValidationResult } from "./service";
import { CDModel } from "./component-diagram";
import { DMModel, ExpandedDMModel, IntermediateClause, Mapping, VisualizableField, FnMetadata, ResultClauseType, IOType } from "./data-mapper";
import { ArtifactData, DataMapperMetadata, SCOPE } from "./shared-types";
import { ToolParameters } from "../rpc-types/ai-agent/interfaces";
import { OpenApiEndpointsRequest, OpenApiEndpointsResponse } from "../rpc-types/service-designer/interfaces";
import { normalizeSvgDocument } from "../utils/icon-utils";

export interface DidOpenParams {
    textDocument: TextDocumentItem;
}

export interface DidCloseParams {
    textDocument: {
        uri: string;
    };
}

export interface DidChangeParams {
    textDocument: {
        uri: string;
        version: number;
    };
    contentChanges: [
        {
            text: string;
        }
    ];
}

export interface CompletionParams {
    textDocument: {
        uri: string;
    };
    position: {
        character: number;
        line: number;
    };
    context: {
        triggerKind: number;
    };
}

export interface Completion {
    detail: string;
    insertText: string;
    insertTextFormat: number;
    kind: number;
    label: string;
    additionalTextEdits?: TextEdit[];
    documentation?: string;
    sortText?: string;
    filterText?: string;
}

export interface TextEdit {
    newText: string,
    range: {
        end: {
            character: number;
            line: number;
        },
        start: {
            character: number;
            line: number;
        }
    }
}

export interface DidChangeWatchedFileParams {
    changes: Change[];
}

export interface Change {
    uri: string;
    type: number;
}

// <-------- BALLERINA RELATED --------->

interface BallerinaCapability {
    name: string;
    [key: string]: boolean | string;
}

export interface BallerinaInitializeParams {
    ballerinaClientCapabilities: BallerinaCapability[];
}

export interface BallerinaInitializeResult {
    ballerinaServerCapabilities: BallerinaCapability[];
}

export interface ComponentModelsParams {
    documentUris: string[];
}

export interface ComponentModels {
    componentModels: {
        [key: string]: ComponentModel;
    };
    diagnostics: CMDiagnostics[];
}

export interface PersistERModelParams {
    documentUri: string;
}

export interface PersistERModel {
    persistERModel: {
        [key: string]: ComponentModel;
    };
    diagnostics: CMDiagnostics[];
}

export interface DiagnosticsParams {
    documentIdentifier: {
        uri: string;
    };
}

export interface Diagnostics {
    uri: string;
    diagnostics: Diagnostic[];
}

export interface ExpressionType {
    documentIdentifier: {
        uri: string;
    };
    types: string[];
}

export interface ConnectorsParams extends BallerinaModulesRequest { }

export interface Connectors {
    central: BallerinaConnector[];
    local?: BallerinaConnector[];
    error?: string;
}

export interface TriggersParams extends BallerinaModulesRequest { }

export interface Triggers extends BallerinaModuleResponse {
    central: BallerinaTrigger[];
    error?: string;
}

export interface ConnectorParams extends BallerinaConnector { }

export interface Connector extends BallerinaConnectorInfo {
    error?: string;
}

export interface TriggerParams {
    id?: string;
    orgName?: string;
    packageName?: string;
}

export interface Trigger extends BallerinaTriggerInfo {
    error?: string;
}

export interface RecordParams {
    org: string;
    module: string;
    version: string;
    name: string;
}

export interface BallerinaRecord {
    org: string;
    module: string;
    version: string;
    name: string;
    ast?: STNode;
    error?: any;
}

export interface STModifyParams {
    documentIdentifier: { uri: string; };
    astModifications: STModification[];
}

export interface BallerinaSTParams {
    lineRange: Range;
    documentIdentifier: DocumentIdentifier;
}

export type TriggerModifyParams = MainTriggerModifyRequest | ServiceTriggerModifyRequest;

export interface SymbolInfoParams {
    textDocumentIdentifier: {
        uri: string;
    },
    position: {
        line: number;
        character: number;
    }
}

export interface SymbolInfo {
    symbolKind: string,
    documentation: SymbolDocumentation
}

export interface TypeFromExpressionParams {
    documentIdentifier: {
        uri: string;
    };
    expressionRanges: ExpressionRange[];
}

export interface TypesFromExpression {
    types: ResolvedTypeForExpression[];
}

export interface TypeFromSymbolParams {
    documentIdentifier: {
        uri: string;
    };
    positions: LinePosition[];
}

export interface TypesFromSymbol {
    types: ResolvedTypeForSymbol[];
}

export interface TypesFromFnDefinitionParams {
    documentIdentifier: {
        uri: string;
    };
    fnPosition: LinePosition;
    returnTypeDescPosition: LinePosition;
}

export interface VisibleVariableTypesParams {
    filePath: string;
    position: LinePosition;
}

export interface VisibleVariableTypes {
    categories: VisibleType[];
}

export interface VisibleType {
    name: string;
    types: TypeWithIdentifier[];
}

export interface TypeWithIdentifier {
    name: string;
    type: TypeField;
}

export interface InitialIDMSourceRequest {
    filePath: string;
    flowNode: FlowNode;
}

export interface InitialIDMSourceResponse {
    textEdits: {
        [key: string]: TextEdit[];
    };
    codedata?: CodeData;
}

export interface DataMapperModelRequest {
    filePath: string;
    codedata: CodeData;
    position: LinePosition;
    targetField?: string;
}

export interface DataMapperBase {
    filePath: string;
    codedata: CodeData;
    varName?: string;
    targetField?: string;
    position?: LinePosition;
    customFunctionsFilePath?: string;
}

export interface DataMapperSourceRequest extends DataMapperBase {
    mapping: Mapping;
    subMappingName?: string;
}

export interface AllDataMapperSourceRequest extends DataMapperBase {
    mappings: Mapping[];
}

export interface ExtendedDataMapperMetadata extends DataMapperMetadata {
    mappingsModel: DMModel;
}

export interface VisualizableFieldsRequest {
    filePath: string;
    codedata: CodeData;
}

export interface DataMapperModelResponse {
    mappingsModel: ExpandedDMModel | DMModel;
}

export interface DataMapperSourceResponse {
    textEdits?: {
        [key: string]: TextEdit[];
    };
    error?: string;
    userAborted?: boolean;
}

export interface ExpandModelOptions {
    processInputs?: boolean;
    processOutput?: boolean;
    processSubMappings?: boolean;
    previousModel?: ExpandedDMModel;
}

export interface DMModelRequest {
    model: DMModel;
    rootViewId: string;
    options?: ExpandModelOptions;
}

export interface ExpandedDMModelResponse {
    expandedModel: ExpandedDMModel;
    success: boolean;
    error?: string;
}

export interface ProcessTypeReferenceRequest {
    ref: string;
    fieldId: string;
    model: DMModel;
}

export interface ProcessTypeReferenceResponse {
    result: Partial<IOType>;
    success: boolean;
    error?: string;
}

export interface VisualizableFieldsResponse {
    visualizableProperties: VisualizableField;
}

export interface AddArrayElementRequest {
    filePath: string;
    codedata: CodeData;
    varName?: string;
    outputId: string;
    targetField: string;
    propertyKey?: string;
    subMappingName?: string;
}

export interface ConvertToQueryRequest {
    filePath: string;
    codedata: CodeData;
    mapping: Mapping;
    clauseType: ResultClauseType;
    varName?: string;
    targetField: string;
    propertyKey?: string;
    subMappingName?: string;
}

export interface AddClausesRequest {
    filePath: string;
    codedata: CodeData;
    index: number;
    clause: IntermediateClause;
    varName?: string;
    targetField: string;
    propertyKey?: string;
    subMappingName?: string;
}

export interface DeleteClauseRequest {
    filePath: string;
    codedata: CodeData;
    index: number;
    varName?: string;
    targetField: string;
    subMappingName?: string;
}

export interface AddSubMappingRequest {
    filePath: string;
    codedata: CodeData;
    index: number;
    flowNode: FlowNode;
    varName?: string;
    targetField: string;
}

export interface DeleteMappingRequest {
    filePath: string;
    codedata: CodeData;
    mapping: Mapping;
    varName?: string;
    targetField: string;
    subMappingName?: string;
}

export interface DeleteSubMappingRequest {
    filePath: string;
    codedata: CodeData;
    index: number;
    varName?: string;
    targetField: string;
    subMappingName?: string;
}

export interface MapWithFnRequest {
    filePath: string;
    codedata: CodeData;
    mapping: Mapping;
    functionMetadata: FnMetadata;
    varName?: string;
    targetField: string;
    subMappingName?: string;
}

export interface ResolveOutputRequest {
    filePath: string;
    codedata: CodeData;
    varName: string;
    targetField: string;
    subMappingName?: string;
}

export interface ClearTypeCacheResponse {
    success: boolean;
}

export interface GetDataMapperCodedataRequest {
    filePath: string;
    codedata: CodeData;
    name: string;
}

export interface GetSubMappingCodedataRequest {
    filePath: string;
    codedata: CodeData;
    view: string;
}

export interface GetDataMapperCodedataResponse {
    codedata: CodeData;
}

export interface PropertyRequest {
    filePath: string;
    codedata: CodeData;
    targetField: string;
}

export interface FieldPropertyRequest extends PropertyRequest {
    fieldId: string;
}

export interface PropertyResponse {
    property: Property;
}

export interface ClausePositionRequest {
    filePath: string;
    codedata: CodeData;
    targetField: string;
    index: number;
}

export interface ClausePositionResponse {
    position: LinePosition;
}

export interface ConvertExpressionRequest {
    outputType: string;
    expression: string;
    expressionType: string;
}

export interface ConvertExpressionResponse {
    convertedExpression: string;
}

export interface CreateConvertedVariableRequest {
    // Data Mapper related
    filePath: string;
    codedata: CodeData;
    varName: string;
    targetField: string;
    subMappingName?: string;

    // Converting variable related
    variableName: string;
    isInput: boolean;
    typeName: string;
    isArray: boolean;
    parentTypeName?: string;
    imports?: Imports;
}

export interface GraphqlDesignServiceParams {
    filePath: string;
    startLine: LinePosition;
    endLine: LinePosition;
}

export interface GraphqlDesignService {
    graphqlDesignModel: any;
    isIncompleteModel: boolean;
    errorMsg: string;
}

export interface SyntaxTreeParams {
    documentIdentifier: {
        uri: string;
    };
}

export interface SyntaxTree {
    syntaxTree: ModulePart | STNode;
    parseSuccess: boolean;
    source?: string;
    defFilePath?: string;
}

export interface BallerinaExampleListParams {
    filter?: string;
}

export interface BallerinaExampleList {
    samples: Array<BallerinaExampleCategory>;
}

export interface BallerinaProjectParams {
    documentIdentifier: DocumentIdentifier;
}

export interface BallerinaProject {
    kind?: string;
    path?: string;
    version?: string;
    author?: string;
    packageName?: string;
    orgName?: string;
}

export interface BallerinaPackagesParams {
    documentIdentifiers: DocumentIdentifier[];
}

export interface BallerinaProjectComponents {
    packages?: PackageSummary[];
}

export interface PackageConfigSchema {
    configSchema: any;
}

export interface SyntaxTreeNodeParams {
    documentIdentifier: DocumentIdentifier;
    range: Range;
}

export interface SyntaxTreeNode {
    kind: string;
}

export interface SequenceDiagramModelParams {
    filePath: string;
    startLine: LinePosition;
    endLine: LinePosition;
}

export type SequenceDiagramModel = {
    sequenceDiagram: SequenceModel;
    modelDiagnostic?: SequenceModelDiagnostic
};

export interface ExecutorPositions {
    executorPositions?: ExecutorPosition[];
}

// Test Manager related interfaces 

export interface TestsDiscoveryRequest {
    projectPath: string;
}

export interface TestsDiscoveryResponse {
    // The language client returns a Map in-process, while JSON RPC can deserialize it as a plain object.
    result?: Map<string, FunctionTreeNode[]> | Record<string, FunctionTreeNode[]>;
    errorMsg?: string;
    stacktrace?: string;
}

export interface FunctionTreeNode {
    functionName: string;
    lineRange: FunctionLineRange;
    kind: string;
    groups: string[];
}

export interface FunctionLineRange {
    fileName: string;
    startLine: LinePosition;
    endLine: LinePosition;
}

export interface EvaluationTemplate {
    symbol: string;
    label: string;
    description: string;
    kind: string;
    needsEvalset: boolean;
}

export interface EvaluationAgent {
    name: string;
    lineRange: FunctionLineRange;
}

export interface Evaluation {
    functionName: string;
    lineRange: FunctionLineRange;
    template?: EvaluationTemplate;
    agents: EvaluationAgent[];
    /** Evalset the data provider loads, relative to the package. */
    evalSetFile?: string;
}

export interface EvaluationsDiscoveryResponse {
    evaluations?: Evaluation[];
    errorMsg?: string;
    stacktrace?: string;
}

export interface ICPEnabledRequest {
    projectPath: string;
}

export interface ICPEnabledResponse {
    enabled?: boolean;
    errorMsg?: string;
    stacktrace?: string;
}

export interface WorkflowManagementRequest {
    projectPath: string;
}

export interface WorkflowManagementLocalAccessRequest extends WorkflowManagementRequest {
    localAccess: boolean;
}

// `mode` under `[ballerina.workflow]` in Config.toml; the module default is LOCAL.
export type WorkflowRuntimeMode = "LOCAL" | "IN_MEMORY" | "SELF_HOSTED" | "CLOUD";

export interface WorkflowRuntimeStatusResponse {
    mode: WorkflowRuntimeMode;
    url: string;
    // Undefined when the mode is not probed (IN_MEMORY, CLOUD).
    reachable?: boolean;
    errorMsg?: string;
}

export interface WorkflowManagementResponse {
    enabled?: boolean;
    // Syntax-level signal that this is a workflow integration; stable while artifacts are still resolving.
    workflowImported?: boolean;
    // From Config.toml: basic auth turned off for local testing.
    localAccess?: boolean;
    // Basic auth is on and no user is configured, so every API call gets 401.
    authUnconfigured?: boolean;
    // JWT, OAuth or API key authentication is on, so turning basic auth off does not open the API.
    otherAuth?: boolean;
    // The change was not fully applied; the rest of the response is still the current state.
    warning?: string;
    port?: number;
    errorMsg?: string;
    stacktrace?: string;
}

export interface GetTestFunctionRequest {
    filePath: string;
    functionName: string;
}

export interface AddOrUpdateTestFunctionRequest {
    filePath: string;
    function: TestFunction;
    evalTemplate?: {
        symbol: string;
        parameters: Record<string, string>;
        dataSource?: {
            paramName: string;
            mode: "evalset" | "queries";
            evalSetFile?: string;
            queries?: string[];
        };
    };
    /** Agent a custom evaluation starts by running, so it is linked to that agent. */
    targetAgent?: string;
}

export interface TestSourceEditResponse {
    textEdits?: {
        [key: string]: TextEdit[];
    };
    errorMsg?: string;
    stacktrace?: string;
}

export interface GetTestFunctionResponse {
    function?: TestFunction;
    errorMsg?: string;
    stacktrace?: string;
}

export interface TestFunctionMetadata {
    label?: string;
    description?: string;
}

export interface Codedata {
    lineRange?: FunctionLineRange;
}

export interface ValueProperty {
    metadata?: TestFunctionMetadata;
    codedata?: Codedata;
    types: InputType[];
    originalName?: string;
    value?: any;
    placeholder?: string;
    optional?: boolean;
    editable?: boolean;
    advanced?: boolean;
    imports?: Imports;
}

export interface FunctionParameter {
    type?: ValueProperty;
    variable?: ValueProperty;
    defaultValue?: ValueProperty;
    optional?: boolean;
    editable?: boolean;
    advanced?: boolean;
}

export interface Annotation {
    metadata?: TestFunctionMetadata;
    codedata?: Codedata;
    org?: string;
    module?: string;
    name?: string;
    fields?: ValueProperty[];
}

export interface TestFunction {
    metadata?: TestFunctionMetadata;
    codedata?: Codedata;
    functionName?: ValueProperty;
    returnType?: ValueProperty;
    parameters?: FunctionParameter[];
    annotations?: Annotation[];
    editable?: boolean;
}

// End of Test Manager related interfaces

export interface JsonToRecordParams {
    jsonString: string;
    recordName: string;
    isRecordTypeDesc: boolean;
    isClosed: boolean;
    forceFormatRecordFields?: boolean;
    prefix?: string;
    filePathUri?: string;
}

export interface TypeDataWithReferences {
    types: {
        type: Type;
        refs: string[];
    }[];
}

export interface JsonToRecord {
    codeBlock: string;
    diagnostics?: JsonToRecordMapperDiagnostic[];
}

export interface XMLToRecordParams {
    xmlValue: string;
    isRecordTypeDesc?: boolean;
    isClosed?: boolean;
    forceFormatRecordFields?: boolean;
    prefix?: string;
    filePath?: string;
}

export interface XMLToRecord {
    codeBlock: string;
    diagnostics?: XMLToRecordConverterDiagnostic[];
}

export interface NoteBookCellOutputParams {
    source: string;
}

export interface NoteBookCellOutput {
    shellValue?: NoteBookCellOutputValue;
    errors: string[];
    diagnostics: string[];
    metaInfo?: NotebookCellMetaInfo;
    consoleOut: string;
}

export interface NotebookFileSource {
    content: string;
    filePath: string;
}

export interface NotebookVariable {
    name: string;
    type: string;
    value: string;
}

export interface NotebookDeleteDclnParams {
    varToDelete: string;
}

export interface PartialSTParams {
    codeSnippet: string;
    stModification?: PartialSTModification;
}

export interface PartialST {
    syntaxTree: STNode;
}

export interface OpenAPIConverterParams {
    documentFilePath: string;
    enableBalExtension?: boolean;
}

export interface OpenAPISpec {
    content: OASpec[];
    error?: string;
}

// <------ OTHERS -------

export interface PerformanceAnalyzerParams {
    documentIdentifier: DocumentIdentifier;
    isWorkerSupported: boolean;
}

export interface PerformanceAnalyzer {
    resourcePos: Range;
    endpoints: any;
    actionInvocations: any;
    type: string;
    message: string;
    name: string;
}

export interface BallerinaServerCapability {
    name: string;
    [key: string]: boolean | string;
}

export interface ProjectDiagnosticsRequest {
    projectRootIdentifier: DocumentIdentifier;
}

export interface ProjectDiagnosticsResponse {
    errorDiagnosticMap?: Map<string, Diagnostic[]>;
    /** Why diagnostics could not be produced (e.g. the package failed to compile). */
    errorMsg?: string;
}

export interface MainFunctionParamsRequest {
    projectRootIdentifier: DocumentIdentifier;
}

export interface MainFunctionParamsResponse {
    hasMain: boolean;
    params?: TypeBindingPair[];
    restParams?: TypeBindingPair;
}

export interface TypeBindingPair {
    type: string;
    paramName: string;
    defaultValue?: string;
}

// <------------ EXTENDED LANG CLIENT INTERFACE --------->



// <------------ BI INTERFACES --------->
export interface BIFlowModelRequest {
    filePath?: string;
    startLine?: LinePosition;
    endLine?: LinePosition;
    forceAssign?: boolean;
    useFileSchema?: boolean;
}

export interface BISuggestedFlowModelRequest extends BIFlowModelRequest {
    text: string;
    position: LinePosition;
}

export type BIFlowModelResponse = {
    flowModel?: Flow;
    errorMsg?: string;
    stacktrace?: string;
};

export interface BISourceCodeRequest {
    filePath: string;
    flowNode: FlowNode | FunctionNode;
    isConnector?: boolean;
    isFunctionNodeUpdate?: boolean;
    isHelperPaneChange?: boolean;
    artifactData?: ArtifactData;
    // Ask the LS to fold the edits into one formatted edit per document.
    formatted?: boolean;
    // Further nodes generated in the same request, each in its own file.
    nodes?: { filePath: string; flowNode: FlowNode }[];
}

/**
 * A connection, new or edited, with what the user chose for its fields' configurables in each argument property's
 * `codedata.data.configurables` (see `ConnectionConfigurableChoices`).
 */
export interface ConnectionConfigurablesRequest {
    filePath: string;
    flowNode: FlowNode;
}

/**
 * Asks for the Config.toml edits that keep a root-module configurable's value with it when it is renamed: its key, in
 * the project's Config.toml and tests/Config.toml, where the connection form reads it.
 */
export interface ConfigurableRenameEditsRequest {
    /** A file of the project, such as where the configurable is declared. */
    filePath: string;
    /** The configurable's name. */
    name: string;
    /** The name it is renamed to. */
    newName: string;
}

/** The Config.toml edits of renaming a configurable, by file; `errorMsg` says why it can't be renamed there. */
export interface ConfigurableRenameEditsResponse {
    textEdits?: {
        [key: string]: TextEdit[];
    };
    errorMsg?: string;
}

/** A field of a connection's argument that a configurable can stand for, as saving would name it. */
export interface ConnectionConfigurablePreview {
    /** The init parameter the argument is given for, such as `config`. */
    parameter: string;
    /** The field's path within the argument, such as `auth.token`, or "" for the argument itself. */
    fieldPath: string;
    /** The configurable's name: the one saving gives it, or would give it if the user kept the literal. */
    name: string;
    /** The configurable's type: string, int, float, decimal or boolean. */
    type: string;
    /** Whether the module already declares it, so saving reuses it. */
    exists: boolean;
    /** Whether the user chose to keep the literal in source. */
    kept: boolean;
    /** Why the field can't be given this configurable, if it can't. */
    error?: string;
    /** For a configurable the connection already uses: its value from Config.toml, as a Ballerina literal. */
    value?: string;
    /** Whether the connection already uses this configurable. */
    existing?: boolean;
    /** Where an existing configurable is declared, for renaming it across the project. */
    declaration?: { filePath: string; line: number; offset: number };
    /**
     * The key of the parameter's property in the connection form, which differs from `parameter` for a name a flow
     * node keeps for itself (`connection` is `$connection`).
     */
    key: string;
}

export interface ConnectionConfigurablesResponse {
    configurables?: ConnectionConfigurablePreview[];
    /**
     * Each argument as saving would write it, by its property's key: the literals replaced by their configurables'
     * names. The connection form shows it until the connection is saved.
     */
    arguments?: Record<string, string>;
    errorMsg?: string;
}

/** What the user chose for one field's configurable: a name of their own, or to keep the literal in source. */
export interface ConnectionConfigurableChoice {
    name?: string;
    keep?: boolean;
    /** Whether `name` is a configurable the connection already uses; saving keeps using it and sets its value. */
    existing?: boolean;
}

/**
 * The choices an argument property carries under `codedata.data[CONNECTION_CONFIGURABLES_DATA_KEY]`, by the
 * field's path within the argument.
 */
export type ConnectionConfigurableChoices = Record<string, ConnectionConfigurableChoice>;

/** The key of an argument property's `codedata.data` that carries its `ConnectionConfigurableChoices`. */
export const CONNECTION_CONFIGURABLES_DATA_KEY = "configurables";

/** A list an agent is declared with. */
export type AgentListField = "tools" | "skills";

/**
 * Entries to add to or remove from an agent's list. The language server changes only those entries, and refuses a
 * list that is not written as one.
 */
export interface EditAgentListParams {
    /** The file that declares the agent. */
    filePath: string;
    /** Where the agent's declaration starts. */
    startLine: LinePosition;
    field: AgentListField;
    /** Entries as source. */
    add?: string[];
    remove?: string[];
    /** Modules the added entries need, keyed by prefix, each as `org/module`. */
    imports?: Record<string, string>;
    /** Nodes written in the same edit, such as the toolkit the agent gains, each in its own file. */
    nodes?: { filePath: string; flowNode: FlowNode }[];
}

export type BISourceCodeResponse = {
    textEdits?: {
        [key: string]: TextEdit[];
    };
    errorMsg?: string;
    stacktrace?: string;
    // Set when the LS folded the edits into one formatted edit per document.
    formatted?: boolean;
    // The edits before formatting, sent alongside formatted ones.
    sourceEdits?: {
        [key: string]: TextEdit[];
    };
};

export type BIDeleteByComponentInfoRequest = {
    filePath: string;
    component: ComponentInfo;
    nodeType?: string;
    // Components of filePath deleted together in one edit instead of component.
    components?: ComponentInfo[];
    // Undo label; defaults to one naming the deleted component.
    description?: string;
    formatted?: boolean;
}

export type BIDeleteByComponentInfoResponse = {
    textEdits: {
        [key: string]: TextEdit[];
    };
    artifacts?: ProjectStructureArtifactResponse[];
};

export type BIVerifyComponentDeleteRequest = {
    filePath: string;
    component: ComponentInfo;
};

export type BIVerifyComponentDeleteResponse = {
    /** True when nothing outside the component references it. */
    canDelete: boolean;
    /** Where the component is still referenced; deleting it leaves these undefined. */
    usages?: LineRange[];
    errorMsg?: string;
    stacktrace?: string;
};

export interface BIAvailableNodesRequest {
    position: LinePosition;
    filePath: string;
    queryMap?: {
        [key: string]: string;
    }
}

export type BIAvailableNodesResponse = {
    categories: Category[];
};

export interface BILibraryActionsRequest {
    filePath: string;
    codedata: CodeData;
    // Answer only from packages already in the local repositories, never pulling from Central.
    offline?: boolean;
}

export type BILibraryActionsResponse = {
    actions: AvailableNode[];
};

export interface BIGetVisibleVariableTypesRequest {
    filePath: string;
    position: LinePosition;
}

export interface BIGetVisibleVariableTypesResponse {
    categories: VisibleType[];
}

export interface BIGetTypeShapeRequest {
    filePath: string;
    // With its module prefix when it comes from a library: orders:CheckoutPaymentIntent.
    type: string;
}

export interface FieldShape {
    // Has fields, an item of a record list, or enum members to open.
    opens: boolean;
    values: string[];
}

export interface BIGetTypeShapeResponse {
    // Expressions, e.g. "CAPTURE" or orders:PAID; empty when the type allows any value of a kind.
    values: string[];
    // Each field of a record type, by name.
    fields: Record<string, FieldShape>;
}

export interface BINodeTemplateRequest {
    position: LinePosition;
    filePath: string;
    id: CodeData;
    forceAssign?: boolean;
    isLibrary?: boolean;
    projectPath?: string;
}

export type BINodeTemplateResponse = {
    flowNode: FlowNode;
};

export interface BIModuleNodesRequest {
    filePath: string;
}

export type BIModuleNodesResponse = {
    flowModel: Flow;
};

export type SearchQueryParams = {
    q?: string;
    limit?: number;
    offset?: number;
    orgName?: string;
    /** Keeps raw pagination offsets tied to the source that emitted them. */
    functionSource?: "central" | "index";
    /** FUNCTION search: "true" returns workspace and imported functions without the library sections. */
    excludeLibrary?: string;
    includeAvailableFunctions?: string;
    filterByCurrentOrg?: boolean;
    /** ACTIVITY_CALL search: "true" hides the prebuilt (builtin) activities. */
    excludeBuiltins?: string;
    /** ACTIVITY_CALL search: node kind stamped on result items (e.g. DURABLE_AGENT_ADD_ACTIVITY). */
    nodeKind?: string;
    source?: string;
    /** AGENT search: `org/name:version` — lists the agent definitions inside that package. */
    package?: string;
    connectorSet?: "GROUPED";
    /** AI component search: "true" returns only the components the LS already knows, without calling Central. */
    cachedOnly?: string;
}

export type SearchKind =
    | "FUNCTION"
    | "CONNECTOR"
    | "TYPE"
    | "WORKFLOW_RUN"
    | "ACTIVITY_CALL"
    | "EVAL_TEMPLATE"
    | "NP_FUNCTION"
    | "MODEL_PROVIDER"
    | "VECTOR_STORE"
    | "EMBEDDING_PROVIDER"
    | "KNOWLEDGE_BASE"
    | "DATA_LOADER"
    | "CHUNKER"
    | "AGENT"
    | "MEMORY"
    | "SHORT_TERM_MEMORY_STORE"
    | "AGENT_TOOL"
    | "CLASS_INIT"
    | "ALL";

export type BISearchRequest = {
    position?: LineRange;
    filePath: string;
    queryMap?: SearchQueryParams;
    searchKind: SearchKind;
}

export type FunctionPageInfo = {
    hasMore: boolean;
    /** Offset in the underlying search source, before version/category filtering. */
    nextOffset: number;
    /** Continuation requests must stay on this source, whose ordering owns the offset. */
    source?: "central" | "index";
};

export type FunctionSearchPagination = Partial<Record<"ballerina" | "ballerinax", FunctionPageInfo>>;

export type BISearchResponse = {
    categories: Category[];
    /** Absent with older language servers; consumers retain legacy pagination in that case. */
    functionPagination?: FunctionSearchPagination;
    /**
     * Set when the search failed in the language server. `categories` is then absent, even though it is
     * typed as required, so a consumer that reads this response must check it before use.
     */
    errorMsg?: string;
    stacktrace?: string;
}

export interface WorkflowDataRequest {
    workflowName: string;
    filePath: string;
}

export interface WorkflowData {
    name: string;
    type: string;
}

export interface WorkflowDataResponse {
    data?: WorkflowData[];
    output?: {
        data?: WorkflowData[];
        events?: WorkflowData[];
    };
    events?: WorkflowData[];
    errorMsg?: string;
    stacktrace?: string;
}

export interface GenActivityRequest {
    filePath: string;
    flowNode: FlowNode;
    activityName: string;
    description: string;
    connection: string;
    activityParameters?: ToolParameters;
    /** When the action returns a stream, its element type T: the activity collects it and returns T[]. */
    streamElementType?: string;
    /** When true, the connection is exposed as the activity's first parameter (built-in activity style). */
    connectionAsParam?: boolean;
}

export interface GenActivityResponse {
    artifacts?: ProjectStructureArtifactResponse[];
    textEdits?: {
        [key: string]: TextEdit[];
    };
    errorMsg?: string;
    stacktrace?: string;
}

export interface AnalyzeActivityActionRequest {
    filePath: string;
    /** Name of the module-level connection variable the action belongs to. */
    connection: string;
    /** Name of the action (method) to analyze. */
    actionName: string;
    /** REMOTE_ACTION_CALL or RESOURCE_ACTION_CALL — disambiguates same-named remote/resource methods. */
    nodeKind: string;
}

export interface ActivityActionAnalysis {
    /** Whether an activity can be generated from the action automatically. */
    supported: boolean;
    /** When unsupported, the human-readable reasons. */
    reasons: string[];
    /**
     * The derived activity parameters. `name` is the bare parameter name — it matches the action
     * node template's property key and is what the form shows; `escapedName` carries the leading
     * quote for a Ballerina keyword (`'from`) and belongs only in text emitted as source.
     *
     * `escapedName` is optional because the language server ships with the Ballerina distribution
     * rather than with this extension, so a newer extension can meet an older server. One that
     * predates the field sends only `name`, already carrying the quote — fall back to it.
     */
    params: { name: string; escapedName?: string; type: string; required: boolean; description?: string }[];
    /** The derived activity return type (success type, without |error). */
    returnType: string;
    /** When the action returns a stream, its element type T (the activity returns T[]); else absent. */
    streamElementType?: string;
    /** True when the return type is inferred from a typedesc param — the user provides the type T. */
    dependentReturn?: boolean;
}

export interface AnalyzeActivityActionResponse {
    analysis?: ActivityActionAnalysis;
    errorMsg?: string;
    stacktrace?: string;
}

export type BISearchNodesRequest = {
    filePath: string;
    position?: LinePosition;
    query?: SearchNodesQuery;
}

export type BISearchNodesResponse = {
    output: FlowNode[];
    error: string;
}

export type SearchNodesTypeConstraint = {
    relation?: "exact" | "subtype";
    org?: string;
    packageName?: string;
    module?: string;
    name: string;
    version?: string;
}

export type SearchNodesQuery = {
    kind?: NodeKind;
    exactMatch?: string;
    targetType?: SearchNodesTypeConstraint;
}

export type BIGetEnclosedFunctionRequest = {
    filePath: string;
    position: LinePosition;
    findClass?: boolean;
    useFileSchema?: boolean;
}

export type BIGetEnclosedFunctionResponse = {
    filePath: string;
    startLine: LinePosition;
    endLine: LinePosition;
}

export type BIConnectorsRequest = {
    queryMap: SearchQueryParams;
}

export type BIConnectorsResponse = {
    categories: Category[];
}

export type ServiceFromOASRequest = {
    openApiContractPath: string;
    projectPath: string;
    port: number;
}

export type ServiceFromOASResponse = {
    service: {
        fileName: string,
        startLine: LinePosition;
        endLine: LinePosition;
    },
    errorMsg?: string;
}

export interface ConfigVariableRequest {
    projectPath: string;
    includeLibraries?: boolean;
}

export type ConfigVariableResponse = {
    configVariables: ConfigVariable[];
    errorMsg?: any;
}

export interface UpdateConfigVariableRequestV2 {
    configFilePath: string;
    configVariable: FlowNode | FunctionNode;
    packageName: string;
    moduleName: string;
}

export type UpdateConfigVariableResponseV2 = {
    textEdits: {
        [key: string]: TextEdit[];
    };
    errorMsg?: any;
};

export interface DeleteConfigVariableRequestV2 {
    configFilePath: string;
    configVariable: FlowNode | FunctionNode;
    packageName: string;
    moduleName: string;
}

export type DeleteConfigVariableResponseV2 = {
    textEdits: {
        [key: string]: TextEdit[];
    };
    errorMsg?: any;
};

export interface GetConfigVariableNodeTemplateRequest {
    isNew: boolean;
    isEnvVariable?: boolean;
}

export interface OpenConfigTomlRequest {
    filePath: string
}

export interface BICopilotContextRequest {
    position: LinePosition;
    filePath: string;
}

export interface BICopilotContextResponse {
    prefix: string;
    suffix: string;
}

export interface BIDesignModelRequest {
    projectPath?: string;
    useFileSchema?: boolean;
}

export type BIDesignModelResponse = {
    designModel: CDModel;
};

export interface SequenceModelRequest {
    filePath: string;
    startLine: LinePosition;
    endLine: LinePosition;
}

export type SequenceModelResponse = {
    sequenceDiagram: SqFlow;
};

export interface ComponentsFromContent {
    content: string;
}

export enum TriggerKind {
    INVOKED = 1,
    TRIGGER_CHARACTER = 2,
    TRIGGER_FOR_INCOMPLETE_COMPLETIONS = 3,
}

export const TRIGGER_CHARACTERS = [':', '.', '>', '@', '/', '\\', '?'] as const;

export type TriggerCharacter = typeof TRIGGER_CHARACTERS[number];

export type ExpressionProperty = Property;

export interface ExpressionEditorContext {
    expression: string;
    startLine: LinePosition;
    offset: number;
    lineOffset: number;
    codedata: CodeData;
    property: ExpressionProperty;
    /**
     * For an identifier check: the name is written to the source as given, so it must already be valid source
     * (`'type`, `issue\-number`). A plain name such as `issue-number` is then reported instead of accepted.
     */
    sourceFormName?: boolean;
    // The form field being checked, so a check replaces only that field's earlier one.
    fieldKey?: string;
}

export interface ExpressionCompletionsRequest {
    filePath: string;
    context: ExpressionEditorContext;
    completionContext: {
        triggerKind: TriggerKind;
        triggerCharacter?: TriggerCharacter;
    };
}

export interface ExpressionCompletionItem {
    label: string;
    kind: number;
    detail: string;
    sortText: string;
    filterText: string;
    insertText: string;
    insertTextFormat: number;
    additionalTextEdits?: TextEdit[];
    labelDetails?: {
        description?: string;
        detail: string;
    };
}

export type ExpressionCompletionsResponse = ExpressionCompletionItem[];

export interface SignatureHelpRequest {
    filePath: string;
    context: ExpressionEditorContext;
    signatureHelpContext: {
        isRetrigger: boolean;
        triggerCharacter?: TriggerCharacter;
        triggerKind: number;
    }
}

export interface SignatureInfo {
    label: string;
    documentation: {
        kind: string;
        value: string;
    };
    parameters: {
        label: number[];
        documentation: {
            kind: string;
            value: string;
        }
    }[];
}

export interface SignatureHelpResponse {
    signatures: SignatureInfo[];
    activeSignature: number;
    activeParameter: number;
}

export interface VisibleTypesRequest {
    filePath: string;
    position: LinePosition;
    typeConstraint?: string;
    typedescValue?: boolean; // list only the types a typedesc value can name
}

export interface VisibleTypeItem {
    insertText: string;
    kind: number;
    label: string;
    labelDetails: {
        description: string;
        detail: string;
    }
    detail?: string;
}

export type VisibleTypesResponse = VisibleTypeItem[];

export interface ReferenceLSRequest {
    textDocument: {
        uri: string;
    };
    position: {
        character: number;
        line: number;
    };
    context: {
        includeDeclaration: boolean;
    };
}
export interface Reference {
    uri: string;
    range: Range;
}

export interface FormDiagnosticsRequest {
    filePath: string;
    flowNode: FlowNode | FunctionNode;
    isConnector?: boolean;
    isFunctionNodeUpdate?: boolean;
}

export interface FormDiagnosticsResponse {
    flowNode?: FlowNode | FunctionNode;
    diagnostics?: Diagnostic[];
}

export interface ExpressionDiagnosticsRequest {
    filePath: string;
    context: ExpressionEditorContext;
}

export interface ExpressionDiagnosticsResponse {
    diagnostics: Diagnostic[];
}

export interface UpdateImportsRequest {
    filePath: string;
    importStatement: string;
}

export interface ImportsInfoResponse {
    prefix: string;
    moduleId: string;
}

export interface UpdateImportsResponse extends ImportsInfoResponse {
    importStatementOffset: number;
}

export const functionKinds = {
    CURRENT: 'CURRENT',
    IMPORTED: 'IMPORTED',
    AVAILABLE: 'AVAILABLE'
} as const;

export type FunctionKind = typeof functionKinds[keyof typeof functionKinds];

export interface AddFunctionRequest {
    filePath: string;
    codedata: CodeData;
    kind: FunctionKind;
    searchKind: SearchKind;
}

export interface AddImportItemResponse extends ImportsInfoResponse {
    template: string;
}

export interface RenameIdentifierRequest {
    /** The file the identifier is in: relative to the project, or absolute. */
    fileName: string;
    position: Position;
    newName: string;
    /**
     * The configurable's current name, when the identifier is a configurable of the root module: its value in
     * Config.toml is then renamed with it. If the language server refuses that rename, it is refused before anything
     * is applied.
     */
    configurableName?: string;
}

export interface RenameIdentifierResponse {
    /** Whether the LS found something to rename and the edits were applied to the source. */
    renamed: boolean;
    /**
     * What the rename changed in the request's file, as edits whose ranges are positions in the source before
     * the rename. Saving a rename also formats the whole document, so these are read off the file before and
     * after (rename and formatting together, lines joined, split, added or removed included). When the file
     * could not be read, the change is too large to diff, or the diff is empty, they are the LS's rename edits
     * alone, which do not describe the formatting; `exact` is then false. Empty when nothing was renamed.
     */
    textEdits: TextEdit[];
    /**
     * Whether `textEdits` are everything the rename changed in the file (read off it before and after). When
     * false, a range read before the rename may no longer cover what it did, and is to be read again before
     * it is written to.
     */
    exact: boolean;
}

export interface ImportIntegrationRequest {
    packageName: string;
    orgName: string;
    sourcePath: string;
    parameters?: Record<string, any>;
}

export interface ProjectMigrationResult {
    projectName: string;
    textEdits: {
        [key: string]: string;
    };
    report: string;
}

export interface ImportIntegrationResponse {
    error: string;
    textEdits: {
        [key: string]: string;
    };
    report: string;
    jsonReport: string;
}

// <-------- Trigger Related ------->
export interface TriggerModelsRequest {
    organization?: string;
    packageName?: string;
    query?: string;
    keyWord?: string;
    includeLocalRepository?: boolean;
}

export interface TriggerModelsResponse {
    local: ServiceModel[];
    localRepositoryResults?: ServiceModel[];
}

export interface ModelResolutionIssue {
    code: "UNSUPPORTED_CONNECTOR_VERSION" | "NO_SUPPORTED_VERSION_AVAILABLE";
    orgName: string;
    moduleName: string;
    currentVersion?: string;
    requiredVersion?: string;
}

export type ModelResolutionErrorCode =
    | "PACKAGE_NOT_RESOLVED"
    | "TRIGGER_METADATA_NOT_FOUND"
    | "TRIGGER_METADATA_INVALID"
    | "SERVICE_NOT_FOUND"
    | "DOCUMENT_NOT_AVAILABLE";

export interface ModelResolutionError {
    code: ModelResolutionErrorCode;
    message: string;
    orgName?: string;
    packageName?: string;
    moduleName?: string;
}

export interface ConnectorUpgradeAdviceRequest {
    filePath: string;
}

export interface ConnectorUpgradeAdvice {
    orgName: string;
    moduleName: string;
    packageName: string;
    currentVersion: string;
    minSupportedVersion: string;
    breaking: boolean;
    usedInFile?: string;
}

export interface ConnectorReference {
    orgName: string;
    packageName: string;
}

export interface ConnectorUpgradeAdviceResponse {
    advice: ConnectorUpgradeAdvice[];
    pendingReload?: ConnectorReference[];
    errorMsg?: string;
    stacktrace?: string;
}

export interface PullConnectorUpgradeRequest {
    orgName: string;
    moduleName: string;
    packageName: string;
    targetVersion: string;
    promptReload?: boolean;
}

export interface PullConnectorUpgradeResult {
    success: boolean;
}

// <-------- Trigger Related ------->

// <-------- Service Designer Related ------->
export interface ListenersRequest {
    filePath: string;
    moduleName: string;
    orgName?: string;
    pkgName?: string;
    listenerTypeName?: string;
    removeDeprecated?: boolean;
}
export interface ListenersResponse {
    hasListeners: boolean;
    listeners: string[];
}
export interface ListenerModelRequest {
    codedata: {
        orgName: string;
        packageName: string;
        moduleName: string;
        version: string;
        type?: string;
    };
    filePath: string;
    removeDeprecated?: boolean;
}
export interface ListenerModelResponse {
    listener: ListenerModel;
    issue?: ModelResolutionIssue;
}

export interface ListenerSourceCodeRequest {
    filePath: string;
    listener: ListenerModel;
    formatted?: boolean;
}
export interface ListenerSourceCodeResponse {
    textEdits: {
        [key: string]: TextEdit[];
    };
    validationErrors?: ValidationResult[];
    formatted?: boolean;
}
export interface ServiceModelRequest {
    filePath: string;
    moduleName: string;
    listenerName?: string;
    orgName?: string;
    pkgName?: string;
    version?: string;
    projectPath?: string;
    isLocalRepository?: boolean;
    agentName?: string;
    agentOrgName?: string;
    agentKind?: string;
    eventChannel?: string;
    eventResponse?: string;
}
export interface ServiceModelResponse {
    service: ServiceModel;
    issue?: ModelResolutionIssue;
}
export interface ServiceSourceCodeRequest {
    filePath: string;
    service: ServiceModel;
    formatted?: boolean;
}
export interface ServiceSourceCodeResponse {
    textEdits: {
        [key: string]: TextEdit[];
    };
}

export interface ClassFieldModifierRequest {
    filePath: string;
    field: FieldType;
}

export interface AddFieldRequest {
    filePath: string;
    field: FieldType;
    codedata: {
        lineRange: LineRange;
    };
}

export interface ClassTarget {
    filePath: string;
    classLineRange: LineRange;
}

export interface CreateClassDependencyRequest extends ClassTarget {
    field: FieldType;
}

export interface ClassMemberRequest extends ClassTarget {}

export interface SaveClassMemberRequest extends ClassTarget {
    flowNode: FlowNode;
}

export interface DeleteClassMemberRequest extends ClassTarget {
    fieldName: string;
}

export interface ModifyClassDependencyRequest {
    filePath: string;
    field: FieldType;
}

export type ClassMembersResponse = BIModuleNodesResponse;

export interface ExpressionTokensRequest {
    expression: string;
    filePath: string;
    position?: LinePosition;
}

export interface ExpressionTokensResponse {
    data: number[];
}

/**
 * `validationErrors` are rule failures from the language server's save-time gate. An ERROR here
 * means the model was refused and `textEdits` is empty; WARNINGs accompany a successful generation.
 */
export interface SourceEditResponse {
    textEdits?: {
        [key: string]: TextEdit[];
    };
    errorMsg?: string;
    stacktrace?: string;
    validationErrors?: ValidationResult[];
    formatted?: boolean;
}

export interface ServiceClassSourceRequest {
    filePath: string;
    serviceClass: ServiceClassModel;
}

export interface FunctionModelRequest {
    type: string;
    functionName: string;
}

export interface FunctionModelResponse {
    function: FunctionModel;
}
export interface ServiceModelFromCodeRequest {
    filePath: string;
    codedata: {
        lineRange: LineRange; // For the entire service
        // The service's own attach point, as the language server last reported it
        // (`properties.basePath.value`). A range recorded before an edit can come to
        // enclose a different service; naming the one being edited lets the server
        // refuse that match instead of answering with the wrong service.
        originalName?: string;
    };
}
export interface ServiceModelFromCodeResponse {
    /**
     * Absent when the model could not be resolved; `resolutionError` then says why. Language servers older
     * than this contract return neither field in that case. Consumers must check for it before use.
     */
    service?: ServiceModel;
    errorMsg?: string;
    stacktrace?: string;
    resolutionError?: ModelResolutionError;
}
export interface ListenerModelFromCodeRequest {
    filePath: string;
    codedata: {
        lineRange: LineRange; // For the entire service
    };
}

export interface ModelFromCodeRequest {
    filePath: string;
    codedata: {
        lineRange: LineRange;
    };
    context: string;
}

export interface ServiceClassModelResponse {
    model?: ServiceClassModel;
    errorMsg?: string;
    stacktrace?: string;
}

export interface ServiceModelInitResponse {
    serviceInitModel?: ServiceInitModel;
    errorMsg?: string;
    stacktrace?: string;
    issue?: ModelResolutionIssue;
    resolutionError?: ModelResolutionError;
}

export interface ServiceInitSourceRequest {
    filePath: string;
    serviceInitModel: ServiceInitModel;
    projectPath?: string;
    formatted?: boolean;
}

/**
 * A live validation request for a single form node. `version` is the caller's per-field revision;
 * it comes back untouched on the response so an answer about a stale value can be discarded.
 * `codedata` locates the enclosing service, for rules scoped to one service.
 */
export interface ValidatePropertyRequest {
    filePath: string;
    propertyPath: string;
    property: PropertyModel;
    moduleName?: string;
    codedata?: CodeData;
    version: number;
}

export interface ValidatePropertyResponse {
    propertyPath: string;
    version: number;
    validationErrors: ValidationResult[];
    errorMsg?: string;
    stacktrace?: string;
}

// <-------- Type Related ------->

export interface Type {
    name: string;
    editable: boolean;
    metadata: TypeMetadata;
    codedata: TypeCodeData;
    properties: Record<string, TypeProperty>;
    members: Member[];
    restMember?: Member;
    includes?: string[];
    functions?: TypeFunctionModel[];
    allowAdditionalFields?: boolean;
}

export interface SimpleType {
    name: string;
    imports?: Imports;
}

type ServiceFunctionKind = "RESOURCE" | "REMOTE" | "FUNCTION";

export interface TypeFunctionModel {
    qualifiers: string[];
    accessor: string;
    kind: ServiceFunctionKind;
    name?: string;
    description?: string;
    parameters: Member[];
    restParameter?: Member;
    returnType?: Type | string;
    returnTypeName?: string;
    refs: string[];
    imports?: Imports;
    isGraphqlId?: boolean;
    /** GraphQL type of the exposed field in SDL notation (e.g. `[Book!]!`); only set in the GraphQL type model. */
    graphqlType?: string;
    /** Whether the field's resolver can return an error, which its SDL type cannot show; only set when true. */
    graphqlReturnsError?: boolean;
    properties?: { [key: string]: any };
    codedata?: CodeData;
}

export interface TypeMetadata {
    label: string;
    description: string;
}

export type TypeNodeKind = "RECORD" | "ENUM" | "ARRAY" | "UNION" | "ERROR" | "MAP" | "STREAM" | "FUTURE" |
    "TYPEDESC" | "CLASS" | "OBJECT" | "INTERSECTION" | "SERVICE_DECLARATION" | "TABLE" | "TUPLE";
// todo make this consistant
export interface TypeCodeData {
    lineRange?: LineRange;
    node: TypeNodeKind;
}

export interface TypeProperty {
    metadata: TypeMetadata;
    valueType: FormFieldInputType;
    value: string | string[]; // as required for qualifiers
    optional: boolean;
    editable: boolean;
    advanced: boolean;
}

export interface Member {
    kind: string;
    refs: string[];
    type: string | Type;
    name?: string;
    docs?: string;
    defaultValue?: string;
    optional?: boolean;
    imports?: Imports;
    readonly?: boolean;
    selected?: boolean;
    typeName?: string;
    isGraphqlId?: boolean;
    /** GraphQL type in SDL notation (e.g. `ID!`); only set in the GraphQL type model. */
    graphqlType?: string;
}

export interface GetGraphqlTypeRequest {
    filePath: string,
    linePosition: LinePosition;
}

export interface GetGraphqlTypeResponse {
    type: Type;
    refs: Type[];
}

export interface GetTypesRequest {
    filePath: string;
    useFileSchema?: boolean;
}

export interface GetTypeRequest {
    filePath: string;
    linePosition: LinePosition;
}

export interface UpdateTypeRequest {
    filePath: string;
    description: string;
    type: Type;
}

export interface UpdateTypesRequest {
    filePath: string;
    types: Type[];
}

export interface UpdateTypesResponse {
    textEdits: {
        [filePath: string]: TextEdit[];
    };
    errorMsg?: string;
    stacktrace?: string;
}

export interface DeleteTypeRequest {
    filePath: string;
    lineRange: LineRange;
}

export interface DeleteTypeResponse {
    textEdits: {
        [filePath: string]: TextEdit[];
    };
    errorMsg?: string;
    stacktrace?: string;
}

export interface VerifyTypeDeleteRequest {
    filePath: string;
    startPosition: LinePosition;
}

export interface VerifyTypeDeleteResponse {
    canDelete: boolean;
    errorMsg?: string;
    stacktrace?: string;
}

export interface GetTypesResponse {
    types: Type[];
    errorMsg?: string;
    stacktrace?: string;
}

export interface GetTypeResponse {
    type: Type;
}

export interface GetSimpleTypeOfExpressionRequest {
    filePath: string;
    position: LinePosition;
    expression: string;
}

export interface GetSimpleTypeOfExpressionResponse {
    type: SimpleType;
}

export interface JsonToTypeRequest {
    jsonString: string;
    typeName: string;
    prefix?: string;
    allowAdditionalFields?: boolean;
    asInline?: boolean;
    nullAsOptional?: boolean;
    filePath?: string;
}

export interface JsonToTypeResponse {
    types: {
        type: Type;
        refs: string[];
    }[];
}

export interface GetRecordConfigRequest {
    filePath: string;
    codedata: {
        org: string;
        module: string;
        version: string;
        packageName?: string;
    };
    typeConstraint: string;
}

export interface GetRecordConfigResponse {
    recordConfig?: TypeField;
    errorMsg?: string;
    stacktrace?: string;
}

export type RecordSourceGenRequest = {
    filePath: string;
    type: TypeField;
    // The type the generated value is assigned to, e.g. "jco:DestinationConfig|jco:AdvancedConfig".
    // Optional for backward compatibility.
    typeConstraint?: string;
    // Package coordinates of the type, used to resolve imports. Same shape passed to getRecordConfig.
    // Optional for backward compatibility.
    codedata?: {
        org: string;
        module: string;
        version: string;
        packageName?: string;
    };
}

export type RecordSourceGenResponse = {
    errorMessage?: string;
    stackTrace?: string;
    recordValue?: string;
}

export type UpdateRecordConfigRequest = {
    filePath: string;
    codedata: {
        org: string;
        module: string;
        version: string;
    };
    typeConstraint: string;
    expr: string;
}

export type GetRecordModelFromSourceRequest = {
    filePath: string;
    typeMembers: PropertyTypeMemberInfo[];
    expr: string;
}

export type GetRecordModelFromSourceResponse = {
    recordConfig: TypeField;
    typeName: string;
    errorMsg?: string;
    stacktrace?: string;
}


export interface TextEditRange {
    start: {
        line: number;
        character: number;
    };
    end: {
        line: number;
        character: number;
    };
}

export interface TextEdit {
    range: TextEditRange;
    newText: string;
}

export interface UpdateTypeResponse {
    name: string;
    textEdits: {
        [filePath: string]: TextEdit[];
    };
    errorMsg?: string;
}

// <-------- Trigger Related ------->

export interface TriggerFunctionResponse {

}

export interface ListenerModelFromCodeResponse {
    listener: ListenerModel;
}
export interface HttpResourceModelRequest {
    type: "http",
    functionName: "resource"
}
export interface HttpResourceModelResponse {
    function: FunctionModel;
}
export interface FunctionSourceCodeRequest {
    filePath: string;
    function: FunctionModel;
    codedata: {
        lineRange: LineRange; // For the entire service
    };
    service?: ServiceModel;
    artifactType?: DIRECTORY_MAP;
    formatted?: boolean;
}
export interface ResourceSourceCodeResponse {
    textEdits: {
        [key: string]: TextEdit[];
    };
    validationErrors?: ValidationResult[];
    // An unexpected failure the builder threw, distinct from a validation failure. `textEdits`
    // is empty whenever this is set (see CommonSourceResponse(Throwable) on the language server).
    errorMsg?: string;
    stacktrace?: string;
    formatted?: boolean;
}

export interface ResourceReturnTypesRequest {
    filePath?: string;
    context?: string;
}

export interface ResponseCode {
    category: string;
    label: string;
    type: string;
    statusCode: string;
    hasBody?: boolean;
}
export type ResourceReturnTypesResponse = VisibleTypeItem[];
// <-------- Service Designer Related ------->

export interface FunctionFromSourceRequest {
    filePath: string;
    codedata: CodeData;
}

export interface FunctionFromSourceResponse {
    function: FunctionModel;
    errorMsg?: string;
    stacktrace?: string;
}

export interface FunctionNodeRequest {
    projectPath?: string;
    fileName?: string;
    functionName: string;
}
export interface FunctionNodeResponse {
    functionDefinition: FunctionNode;
}

// <-------- AI Agent Related ------->

export interface AiModuleOrgRequest {
    projectPath: string;
}

export interface AiModuleOrgResponse {
    orgName: string;
}

export interface AINodesRequest {
    filePath: string;
    orgName: string;
}
export interface AINodesResponse {
    agents?: CodeData[];
    models?: CodeData[];
}
export interface MemoryManagersRequest {
    filePath: string;
    orgName: string;
}
export interface MemoryManagersResponse {
    memoryManagers?: CodeData[];
}
export interface AIModelsResponse {
    models: string[];
}

// TODO: Correct the data type
export interface AIModelsRequest {
    agent: any;
    filePath?: string;
    orgName: string;
}

export interface AIToolsRequest {
    filePath: string;
    serviceUrl?: string;
    configs?: Record<string, string>;
}

export interface AIToolsResponse {
    tools: string[];
}

export interface AIToolRequest {
    toolName: string;
    projectPath: string;
}

export interface AIToolResponse {
    name: string;
    source: string;
    toolParameters: Property;
    connection: string;
    description: string;
    toolDescription: string;
    diagram: FunctionNode;
    output: {
        [key: string]: TextEdit[];
    };
}

export interface CertConfig {
    path?: string;
    password?: string;
}

export interface SecureSocketConfig {
    cert?: CertConfig;
    key?: CertConfig;
    insecure?: boolean;
}

export interface McpToolsRequest {
    serviceUrl?: string;
    accessToken?: string;
    secureSocket?: SecureSocketConfig;
}

export interface McpToolsResponse {
    tools: Array<{
        name: string;
        description?: string;
    }>;
    errorMsg?: string;
    // How the server names itself: its serverInfo title or name, else its OAuth resource_name. Present even when
    // the server rejected the request for lack of authorization.
    serverName?: string;
    // An http(s) icon the server advertises in serverInfo.icons.
    serverIcon?: string;
}

export interface AIGentToolsResponse {
    artifacts?: ProjectStructureArtifactResponse[];
    textEdits: {
        [key: string]: TextEdit[];
    };
}

export interface GenAgentDefinitionRequest {
    filePath: string;
    name: string;
    description: string;
}

export interface AIGetPackageVersionRequest {
    projectPath: string;
    org: string;
    packageName: string;
}

export interface AIGetPackageVersionResponse {
    version: string;
}

export type OpenAPIClientGenerationRequest = {
    openApiContractPath: string;
    projectPath: string;
    module: string;
}

interface OpenAPIClientSource {
    isModuleExists: boolean;
    textEditsMap: {
        [key: string]: TextEdit[];
    };
}

export type OpenAPIClientGenerationResponse = {
    source: OpenAPIClientSource;
}

export type OpenAPIGeneratedModulesRequest = {
    projectPath: string;
}

export type OpenAPIGeneratedModulesResponse = {
    modules: string[];
}

export type OpenAPIClientDeleteRequest = {
    projectPath: string;
    module: string;
}

export type OpenAPIClientDeleteData = {
    filesToDelete: string[];
    textEditsMap: {
        [key: string]: TextEdit[];
    };
}

export type OpenAPIClientDeleteResponse = {
    deleteData: OpenAPIClientDeleteData
}

// <-------- Deployment Related ------->

export interface ProjectScopeMapping {
    projectPath: string;
    projectTitle: string;
    integrationTypes?: SCOPE[];
}

export interface DeploymentRequest {
    integrationTypes: SCOPE[];
}

export interface DeploymentResponse {
    isCompleted: boolean;
}

export interface WorkspaceDeploymentRequest {
    projectScopes: ProjectScopeMapping[];
    rootDirectory: string;
}

// 2201.12.3 -> New Project Component Artifacts Tree

/**
 * A structured, multi-representation icon descriptor resolved by the Language Server (Phase-6 icon
 * architecture). The LS fills `url`/`kind`/`source` and any connector-declared `glyph`/`color`; the IDE
 * completes missing `glyph`/`color` from its brand-icon registry and applies the `kind` default.
 * `light`/`dark` are a paired set of theme-specific raw SVG documents used when a single `url` isn't
 * theme-aware. Clients turn the selected document into an image URI locally.
 */
export interface IconDescriptor {
    url?: string;
    glyph?: string;
    color?: string;
    kind?: string;
    source?: string;
    light?: string;
    dark?: string;
}

/**
 * Normalizes a wire icon value into an {@link IconDescriptor}. Accepts a bare string (legacy: a plain
 * URL) for backward compatibility, reading it as `{ url }`.
 */
export function toIconDescriptor(icon?: string | IconDescriptor): IconDescriptor | undefined {
    if (icon === undefined || icon === null) {
        return undefined;
    }
    if (typeof icon === "string") {
        return { url: icon };
    }
    if (icon.light === undefined && icon.dark === undefined) {
        return icon;
    }
    return {
        ...icon,
        light: normalizeSvgDocument(icon.light) ?? icon.light,
        dark: normalizeSvgDocument(icon.dark) ?? icon.dark,
    };
}

export interface BaseArtifact<T = any> {
    id: string;
    location: {
        fileName: string;
        startLine: {
            line: number;
            offset: number;
        };
        endLine: {
            line: number;
            offset: number;
        };
    };
    type: DIRECTORY_MAP;
    name: string;
    module?: string;
    triggerKind?: string; // Canonical integration kind for service/listener artifacts
    scope: string;
    visibility?: VISIBILITY;
    icon?: IconDescriptor | string; // Resolved icon descriptor; a bare string (legacy URL) is accepted
    children?: Record<string, BaseArtifact>; // To allow nested structures
    accessor?: string; // Specific to Entry Points
    metadata?: { connectorType?: string };
    value?: T; // Generic value property to hold different types
}

// Artifact Types
export enum ARTIFACT_TYPE {
    Functions = "Functions",
    Workflows = "Workflows",
    Connections = "Connections",
    Agents = "Agents",
    AgentDefinitions = "Agent Definitions",
    Listeners = "Listeners",
    EntryPoints = "Entry Points",
    Types = "Types",
    NaturalFunctions = "Natural Functions",
    DataMappers = "Data Mappers",
    Configurations = "Configurations",
    Variables = "Variables",
    AgentTools = "Agent Tools"
}

export enum PROJECT_KIND {
    WORKSPACE_PROJECT = "WORKSPACE_PROJECT",
    BUILD_PROJECT = "BUILD_PROJECT"
}

export interface Artifacts {
    [ARTIFACT_TYPE.Functions]: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.Workflows]?: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.Connections]: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.Agents]: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.AgentDefinitions]: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.Listeners]: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.EntryPoints]: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.Types]: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.NaturalFunctions]: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.DataMappers]: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.Configurations]: Record<string, BaseArtifact>;
    [ARTIFACT_TYPE.AgentTools]?: Record<string, BaseArtifact>;
}

export interface ArtifactsNotification {
    uri: string;
    artifacts: Artifacts;
    moduleName?: string;
    projectName?: string;
}

export interface ProjectArtifactsRequest {
    projectPath: string;
}

export interface ProjectArtifacts {
    artifacts: Artifacts;
}

export interface ProjectInfoRequest {
    projectPath: string;
}

export interface ProjectInfo {
    projectKind: PROJECT_KIND;
    name?: string;
    title?: string;
    orgName?: string;
    org?: string;
    version?: string;
    projectPath?: string;
    children?: ProjectInfo[];
};

// <------------ BI INTERFACES --------->

export interface BaseLangClientInterface {
    init?: (params: InitializeParams) => Promise<InitializeResult>;
    didOpen: (Params: DidOpenParams) => void;
    didClose: (params: DidCloseParams) => void;
    didChange: (params: DidChangeParams) => void;
    definition: (params: DefinitionParams) => Promise<Location | Location[] | LocationLink[] | null>;
    close?: () => void;
}

export interface BIInterface extends BaseLangClientInterface {
    getSTByRange: (params: BallerinaSTParams) => Promise<SyntaxTree | NOT_SUPPORTED_TYPE>;
    getFlowModel: (params: BIFlowModelRequest) => Promise<BIFlowModelResponse>;
    getSourceCode: (params: BISourceCodeRequest) => Promise<BISourceCodeResponse>;
    getConnectionConfigurables: (params: ConnectionConfigurablesRequest) => Promise<ConnectionConfigurablesResponse>;
    getConfigurableRenameEdits: (params: ConfigurableRenameEditsRequest) => Promise<ConfigurableRenameEditsResponse>;
    getAvailableNodes: (params: BIAvailableNodesRequest) => Promise<BIAvailableNodesResponse>;
    getNodeTemplate: (params: BINodeTemplateRequest) => Promise<BINodeTemplateResponse>;
    getSequenceDiagramModel: (params: SequenceModelRequest) => Promise<SequenceModelResponse>;
    generateServiceFromOAS: (params: ServiceFromOASRequest) => Promise<ServiceFromOASResponse>;
    getExpressionCompletions: (params: ExpressionCompletionsRequest) => Promise<ExpressionCompletionsResponse>;
    getExpressionCompletionsNow: (params: ExpressionCompletionsRequest) => Promise<ExpressionCompletionsResponse>;
    getConfigVariablesV2: (params: ConfigVariableRequest) => Promise<ConfigVariableResponse>;
    updateConfigVariablesV2: (params: UpdateConfigVariableRequestV2) => Promise<UpdateConfigVariableResponseV2>;
    deleteConfigVariableV2: (params: DeleteConfigVariableRequestV2) => Promise<DeleteConfigVariableResponseV2>;
    getConfigVariableNodeTemplate: (params: GetConfigVariableNodeTemplateRequest) => Promise<BINodeTemplateResponse>;
    getComponentsFromContent: (params: ComponentsFromContent) => Promise<BallerinaProjectComponents>;
    getSignatureHelp: (params: SignatureHelpRequest) => Promise<SignatureHelpResponse>;
    getSignatureHelpNow: (params: SignatureHelpRequest) => Promise<SignatureHelpResponse>;
    getVisibleTypes: (params: VisibleTypesRequest) => Promise<VisibleTypesResponse>;
    getFormDiagnostics: (params: FormDiagnosticsRequest) => Promise<FormDiagnosticsResponse>;
    getExpressionDiagnostics: (params: ExpressionDiagnosticsRequest) => Promise<ExpressionDiagnosticsResponse>;
    checkExpression: (params: ExpressionDiagnosticsRequest) => Promise<ExpressionDiagnosticsResponse>;
    getExpectedType: (params: ExpressionDiagnosticsRequest) => Promise<{ type?: string }>;
    getOpenApiGeneratedModules: (params: OpenAPIGeneratedModulesRequest) => Promise<OpenAPIGeneratedModulesResponse>

    // New Service Designer APIs
    getTriggerModels: (params: TriggerModelsRequest) => Promise<TriggerModelsResponse>;
    searchTriggers: (params: TriggerModelsRequest) => Promise<TriggerModelsResponse>;
    getListeners: (params: ListenersRequest) => Promise<ListenersResponse>;
    getListenerModel: (params: ListenerModelRequest) => Promise<ListenerModelResponse>;
    addListenerSourceCode: (params: ListenerSourceCodeRequest) => Promise<ListenerSourceCodeResponse>;
    getListenerFromSourceCode: (params: ListenerModelFromCodeRequest) => Promise<ListenerModelFromCodeResponse>;
    getServiceModel: (params: ServiceModelRequest) => Promise<ServiceModelResponse>;
    addServiceSourceCode: (params: ServiceSourceCodeRequest) => Promise<ListenerSourceCodeResponse>;
    getServiceModelFromCode: (params: ServiceModelFromCodeRequest) => Promise<ServiceModelFromCodeResponse>;
    getHttpResourceModel: (params: HttpResourceModelRequest) => Promise<HttpResourceModelResponse>;
    addResourceSourceCode: (params: FunctionSourceCodeRequest) => Promise<ResourceSourceCodeResponse>;
    addFunctionSourceCode: (params: FunctionSourceCodeRequest) => Promise<ResourceSourceCodeResponse>;
    getResourceReturnTypes: (params: ResourceReturnTypesRequest) => Promise<VisibleTypesResponse>;
    getServiceInitModel: (params: ServiceModelRequest) => Promise<ServiceModelInitResponse>;
    listOpenApiEndpoints: (params: OpenApiEndpointsRequest) => Promise<OpenApiEndpointsResponse>;
    getConnectorUpgradeAdvice: (params: ConnectorUpgradeAdviceRequest) => Promise<ConnectorUpgradeAdviceResponse>;
    createServiceAndListener: (params: ServiceInitSourceRequest) => Promise<SourceEditResponse>;
    validateProperty: (params: ValidatePropertyRequest) => Promise<ValidatePropertyResponse>;

    // Function APIs
    getFunctionNode: (params: FunctionNodeRequest) => Promise<FunctionNodeResponse>;
    getFunctionFromSource: (params: FunctionFromSourceRequest) => Promise<FunctionFromSourceResponse>;

    getDesignModel: (params: BIDesignModelRequest) => Promise<BIDesignModelResponse>;
    getType: (params: GetTypeRequest) => Promise<GetTypeResponse>;
    getTypes: (params: GetTypesRequest) => Promise<GetTypesResponse>;
    getSimpleTypeOfExpression: (params: GetSimpleTypeOfExpressionRequest) => Promise<GetSimpleTypeOfExpressionResponse>;
    updateType: (params: UpdateTypeRequest) => Promise<UpdateTypeResponse>;
    getAllData: (params: WorkflowDataRequest) => Promise<WorkflowDataResponse>;
    genActivity: (params: GenActivityRequest) => Promise<GenActivityResponse>;
    analyzeActivityAction: (params: AnalyzeActivityActionRequest) => Promise<AnalyzeActivityActionResponse>;
    updateImports: (params: UpdateImportsRequest) => Promise<ImportsInfoResponse>;
    addFunction: (params: AddFunctionRequest) => Promise<AddImportItemResponse>;
    convertJsonToRecordType: (params: JsonToRecordParams) => Promise<TypeDataWithReferences>;
    convertXmlToRecordType: (params: XMLToRecordParams) => Promise<TypeDataWithReferences>;

    // AI Agent APIs
    getAllAgents: (params: AINodesRequest) => Promise<AINodesResponse>;
    getAllModels: (params: AIModelsRequest) => Promise<AINodesResponse>;
    getModels: (params: AIModelsRequest) => Promise<AIModelsResponse>;
    getTools: (params: AIToolsRequest) => Promise<AIToolsResponse>;
    getMcpTools: (params: McpToolsRequest) => Promise<McpToolsResponse>;
    getPackageVersion: (params: AIGetPackageVersionRequest) => Promise<AIGetPackageVersionResponse>;
}

export interface ExtendedLangClientInterface extends BIInterface {
    rename(params: RenameParams): Promise<WorkspaceEdit | NOT_SUPPORTED_TYPE>;
    getDocumentSymbol(params: DocumentSymbolParams): Promise<DocumentSymbol[] | SymbolInformation[] | NOT_SUPPORTED_TYPE>;
    codeAction(params: CodeActionParams): Promise<CodeAction[]>;
    getCompletion(params: CompletionParams): Promise<Completion[]>;
    executeCommand(params: ExecuteCommandParams): Promise<any>;
    initBalServices(params: BallerinaInitializeParams): Promise<BallerinaInitializeResult>;
    getPackageComponentModels(params: ComponentModelsParams): Promise<ComponentModels>;
    getPersistERModel(params: PersistERModelParams): Promise<PersistERModel>;
    getDiagnostics(params: DiagnosticsParams): Promise<Diagnostics[] | NOT_SUPPORTED_TYPE>;
    getConnector(params: ConnectorRequest): Promise<ConnectorResponse | NOT_SUPPORTED_TYPE>;
    getRecord(params: RecordParams): Promise<BallerinaRecord | NOT_SUPPORTED_TYPE>;
    getSymbolDocumentation(params: SymbolInfoParams): Promise<SymbolInfo | NOT_SUPPORTED_TYPE>;
    getTypeFromExpression(params: TypeFromExpressionParams): Promise<TypesFromExpression | NOT_SUPPORTED_TYPE>;
    getTypeFromSymbol(params: TypeFromSymbolParams): Promise<TypesFromSymbol | NOT_SUPPORTED_TYPE>;
    getTypesFromFnDefinition(params: TypesFromFnDefinitionParams): Promise<TypesFromSymbol | NOT_SUPPORTED_TYPE>;
    getGraphqlModel(params: GraphqlDesignServiceParams): Promise<GraphqlDesignService | NOT_SUPPORTED_TYPE>;
    getSyntaxTree(req: SyntaxTreeParams): Promise<SyntaxTree | NOT_SUPPORTED_TYPE>;
    fetchExamples(args: BallerinaExampleListParams): Promise<BallerinaExampleList | NOT_SUPPORTED_TYPE>;
    getBallerinaProject(params: BallerinaProjectParams): Promise<BallerinaProject | NOT_SUPPORTED_TYPE>;
    getBallerinaProjectComponents(params: BallerinaPackagesParams): Promise<BallerinaProjectComponents | NOT_SUPPORTED_TYPE>;
    getBallerinaProjectConfigSchema(params: BallerinaProjectParams): Promise<PackageConfigSchema | NOT_SUPPORTED_TYPE>;
    getSyntaxTreeNode(params: SyntaxTreeNodeParams): Promise<SyntaxTreeNode | NOT_SUPPORTED_TYPE>;
    updateStatusBar(): void;
    getDidOpenParams(): DidOpenParams;
    getProjectArtifacts(params: ProjectArtifactsRequest): Promise<ProjectArtifacts>;
    getProjectInfo(params: ProjectInfoRequest): Promise<ProjectInfo>;
    getSimpleTypeOfExpression(params: GetSimpleTypeOfExpressionRequest): Promise<GetSimpleTypeOfExpressionResponse>;
    openConfigToml(params: OpenConfigTomlRequest): Promise<void>;
}
