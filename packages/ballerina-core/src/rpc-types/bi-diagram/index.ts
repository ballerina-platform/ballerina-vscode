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

import { ProjectStructureResponse, UpdatedArtifactsResponse } from "../../interfaces/bi";
import { LinePosition } from "../../interfaces/common";
import {
    BIAvailableNodesRequest,
    BIAvailableNodesResponse,
    BILibraryActionsRequest,
    BILibraryActionsResponse,
    BIFlowModelResponse,
    BINodeTemplateRequest,
    BINodeTemplateResponse,
    BISourceCodeRequest,
    ConnectionConfigurablesRequest,
    ConnectionConfigurablesResponse,
    BIModuleNodesResponse,
    ExpressionCompletionsRequest,
    ExpressionCompletionsResponse,
    ConfigVariableResponse,
    SignatureHelpRequest,
    SignatureHelpResponse,
    BIGetTypeShapeRequest,
    BIGetTypeShapeResponse,
    BIGetVisibleVariableTypesRequest,
    BIGetVisibleVariableTypesResponse,
    VisibleTypesRequest,
    VisibleTypesResponse,
    BIDeleteByComponentInfoRequest,
    BIDeleteByComponentInfoResponse,
    BIVerifyComponentDeleteRequest,
    BIVerifyComponentDeleteResponse,
    ExpressionDiagnosticsRequest,
    ExpressionDiagnosticsResponse,
    BIGetEnclosedFunctionRequest,
    BIGetEnclosedFunctionResponse,
    BIDesignModelResponse,
    GetTypesResponse,
    UpdateTypeResponse,
    GetTypesRequest,
    UpdateTypeRequest,
    GetTypeRequest,
    GetTypeResponse,
    UpdateImportsRequest,
    UpdateImportsResponse,
    AddFunctionRequest,
    AddImportItemResponse,
    FunctionNodeRequest,
    FunctionNodeResponse,
    ServiceClassModelResponse,
    ModelFromCodeRequest,
    ClassFieldModifierRequest,
    SourceEditResponse,
    ServiceClassSourceRequest,
    AddFieldRequest,
    ClassMembersResponse,
    CreateClassDependencyRequest,
    DeleteClassMemberRequest,
    ClassMemberRequest,
    SaveClassMemberRequest,
    ModifyClassDependencyRequest,
    RenameIdentifierRequest,
    RenameIdentifierResponse,
    BISearchRequest,
    BISearchResponse,
    GetRecordConfigRequest,
    GetRecordConfigResponse,
    UpdateRecordConfigRequest,
    RecordSourceGenRequest,
    RecordSourceGenResponse,
    GetRecordModelFromSourceResponse,
    GetRecordModelFromSourceRequest,
    UpdateTypesRequest,
    UpdateTypesResponse,
    DeploymentRequest,
    WorkspaceDeploymentRequest,
    DeploymentResponse,
    OpenAPIClientGenerationRequest,
    OpenAPIGeneratedModulesRequest,
    OpenAPIGeneratedModulesResponse,
    OpenAPIClientDeleteRequest,
    OpenAPIClientDeleteResponse,
    OpenConfigTomlRequest,
    UpdateConfigVariableRequestV2,
    GetConfigVariableNodeTemplateRequest,
    UpdateConfigVariableResponseV2,
    DeleteConfigVariableResponseV2,
    DeleteConfigVariableRequestV2,
    JsonToTypeRequest,
    JsonToTypeResponse,
    ConfigVariableRequest,
    DeleteTypeRequest,
    DeleteTypeResponse,
    VerifyTypeDeleteRequest,
    VerifyTypeDeleteResponse,
    FormDiagnosticsRequest,
    FormDiagnosticsResponse,
    BISearchNodesRequest,
    BISearchNodesResponse,
    BIDesignModelRequest,
    BIFlowModelRequest,
    GetSimpleTypeOfExpressionRequest,
    GetSimpleTypeOfExpressionResponse,
    GenActivityRequest,
    GenActivityResponse,
    AnalyzeActivityActionRequest,
    AnalyzeActivityActionResponse,
    WorkflowDataRequest,
    WorkflowDataResponse
} from "../../interfaces/extended-lang-client";
import {
    ProjectRequest,
    WorkspacesResponse,
    ProjectComponentsResponse,
    ComponentRequest,
    CreateComponentResponse,
    ReadmeContentRequest,
    ReadmeContentResponse,
    BIAiSuggestionsRequest,
    BIAiSuggestionsResponse,
    AIChatRequest,
    InlineAgentChatRequest,
    BreakpointRequest,
    CurrentBreakpointsResponse,
    FormDidOpenParams,
    FormDidCloseParams,
    FormDirtyDidChangeParams,
    EndOfFileRequest,
    RecordsInWorkspaceMentions,
    BuildMode,
    FoundryBuildRequest,
    FoundryImageRequest,
    FoundryImageResponse,
    AgentCoreBuildRequest,
    AgentCoreImageRequest,
    AgentCoreImageResponse,
    DevantMetadata,
    WorkspaceDevantMetadata,
    GeneratedClientSaveResponse,
    AddProjectToWorkspaceRequest,
    AddProjectToWorkspaceResponse,
    DeleteProjectRequest,
    OpenReadmeRequest,
    ValidateProjectFormRequest,
    ValidateProjectFormResponse,
    SuggestedProjectDefaultsResponse,
    UpdateProjectTitleRequest,
    UpdatePackageTitleRequest,
    DeclarationReferencesRequest,
    DeclarationReferencesResponse
} from "./interfaces";

export interface BIDiagramAPI {
    getFlowModel: (params: BIFlowModelRequest) => Promise<BIFlowModelResponse>;
    getSourceCode: (params: BISourceCodeRequest) => Promise<UpdatedArtifactsResponse>;
    getConnectionConfigurables: (params: ConnectionConfigurablesRequest) => Promise<ConnectionConfigurablesResponse>;
    deleteFlowNode: (params: BISourceCodeRequest) => Promise<UpdatedArtifactsResponse>;
    deleteByComponentInfo: (params: BIDeleteByComponentInfoRequest) => Promise<BIDeleteByComponentInfoResponse>;
    verifyComponentDelete: (params: BIVerifyComponentDeleteRequest) => Promise<BIVerifyComponentDeleteResponse>;
    getAvailableNodes: (params: BIAvailableNodesRequest) => Promise<BIAvailableNodesResponse>;
    getAvailableAgents: (params: BIAvailableNodesRequest) => Promise<BIAvailableNodesResponse>;
    getAvailableModelProviders: (params: BIAvailableNodesRequest) => Promise<BIAvailableNodesResponse>;
    getAvailableVectorStores: (params: BIAvailableNodesRequest) => Promise<BIAvailableNodesResponse>;
    getAvailableEmbeddingProviders: (params: BIAvailableNodesRequest) => Promise<BIAvailableNodesResponse>;
    getAvailableVectorKnowledgeBases: (params: BIAvailableNodesRequest) => Promise<BIAvailableNodesResponse>;
    getAvailableDataLoaders: (params: BIAvailableNodesRequest) => Promise<BIAvailableNodesResponse>;
    getAvailableChunkers: (params: BIAvailableNodesRequest) => Promise<BIAvailableNodesResponse>;
    getLibraryActions: (params: BILibraryActionsRequest) => Promise<BILibraryActionsResponse>;
    getEnclosedFunction: (params: BIGetEnclosedFunctionRequest) => Promise<BIGetEnclosedFunctionResponse>;
    getNodeTemplate: (params: BINodeTemplateRequest) => Promise<BINodeTemplateResponse>;
    getAiSuggestions: (params: BIAiSuggestionsRequest) => Promise<BIAiSuggestionsResponse>;
    createProject: (params: ProjectRequest) => void;
    validateProjectPath: (params: ValidateProjectFormRequest) => Promise<ValidateProjectFormResponse>;
    getSuggestedProjectDefaults: (params: { isInProject: boolean }) => Promise<SuggestedProjectDefaultsResponse>;
    deleteProject: (params: DeleteProjectRequest) => void;
    addProjectToWorkspace: (params: AddProjectToWorkspaceRequest) => Promise<AddProjectToWorkspaceResponse>;
    getWorkspaces: () => Promise<WorkspacesResponse>;
    getProjectStructure: () => Promise<ProjectStructureResponse>;
    getProjectComponents: () => Promise<ProjectComponentsResponse>;
    createComponent: (params: ComponentRequest) => Promise<CreateComponentResponse>;
    handleReadmeContent: (params: ReadmeContentRequest) => Promise<ReadmeContentResponse>;
    getVisibleVariableTypes: (params: BIGetVisibleVariableTypesRequest) => Promise<BIGetVisibleVariableTypesResponse>;
    getTypeShape: (params: BIGetTypeShapeRequest) => Promise<BIGetTypeShapeResponse>;
    getExpressionCompletions: (params: ExpressionCompletionsRequest) => Promise<ExpressionCompletionsResponse>;
    getExpressionCompletionsNow: (params: ExpressionCompletionsRequest) => Promise<ExpressionCompletionsResponse>;
    getDataMapperCompletions: (params: ExpressionCompletionsRequest) => Promise<ExpressionCompletionsResponse>;
    getConfigVariablesV2: (params: ConfigVariableRequest) => Promise<ConfigVariableResponse>;
    updateConfigVariablesV2: (params: UpdateConfigVariableRequestV2) => Promise<UpdateConfigVariableResponseV2>;
    deleteConfigVariableV2: (params: DeleteConfigVariableRequestV2) => Promise<DeleteConfigVariableResponseV2>;
    getConfigVariableNodeTemplate: (params: GetConfigVariableNodeTemplateRequest) => Promise<BINodeTemplateResponse>;
    getModuleNodes: () => Promise<BIModuleNodesResponse>;
    getReadmeContent: (params: ReadmeContentRequest) => Promise<ReadmeContentResponse>;
    openReadme: (params: OpenReadmeRequest) => void;
    renameIdentifier: (params: RenameIdentifierRequest) => Promise<RenameIdentifierResponse>;
    deployProject: (params: DeploymentRequest) => Promise<DeploymentResponse>;
    deployWorkspace: (params: WorkspaceDeploymentRequest) => Promise<DeploymentResponse>;
    openAIChat: (params: AIChatRequest) => void;
    startInlineAgentChat: (params: InlineAgentChatRequest) => void;
    cleanupAgentChatServices: () => Promise<boolean>;
    getSignatureHelp: (params: SignatureHelpRequest) => Promise<SignatureHelpResponse>;
    buildProject: (mode: BuildMode) => void;
    getFoundryImage: (params: FoundryImageRequest) => Promise<FoundryImageResponse>;
    buildFoundryImage: (params: FoundryBuildRequest) => Promise<void>;
    getAgentCoreImage: (params: AgentCoreImageRequest) => Promise<AgentCoreImageResponse>;
    buildAgentCoreImage: (params: AgentCoreBuildRequest) => Promise<void>;
    runProject: () => void;
    getVisibleTypes: (params: VisibleTypesRequest) => Promise<VisibleTypesResponse>;
    addBreakpointToSource: (params: BreakpointRequest) => void;
    removeBreakpointFromSource: (params: BreakpointRequest) => void;
    getBreakpointInfo: () => Promise<CurrentBreakpointsResponse>;
    getFormDiagnostics: (params: FormDiagnosticsRequest) => Promise<FormDiagnosticsResponse>;
    getExpressionDiagnostics: (params: ExpressionDiagnosticsRequest) => Promise<ExpressionDiagnosticsResponse>;
    formDidOpen: (params: FormDidOpenParams) => Promise<void>;
    formDidClose: (params: FormDidCloseParams) => Promise<void>;
    formDirtyDidChange: (params: FormDirtyDidChangeParams) => void;
    getDesignModel: (params: BIDesignModelRequest) => Promise<BIDesignModelResponse>;
    getTypes: (params: GetTypesRequest) => Promise<GetTypesResponse>;
    getType: (params: GetTypeRequest) => Promise<GetTypeResponse>;
    getSimpleTypeOfExpression: (params: GetSimpleTypeOfExpressionRequest) => Promise<GetSimpleTypeOfExpressionResponse>;
    updateType: (params: UpdateTypeRequest) => Promise<UpdateTypeResponse>;
    updateTypes: (params: UpdateTypesRequest) => Promise<UpdateTypesResponse>;
    deleteType: (params: DeleteTypeRequest) => Promise<DeleteTypeResponse>;
    verifyTypeDelete: (params: VerifyTypeDeleteRequest) => Promise<VerifyTypeDeleteResponse>;
    getTypeFromJson: (params: JsonToTypeRequest) => Promise<JsonToTypeResponse>;
    getServiceClassModel: (params: ModelFromCodeRequest) => Promise<ServiceClassModelResponse>;
    updateClassField: (params: ClassFieldModifierRequest) => Promise<SourceEditResponse>;
    addClassField: (params: AddFieldRequest) => Promise<SourceEditResponse>;
    createClassDependency: (params: CreateClassDependencyRequest) => Promise<SourceEditResponse>;
    listClassMembers: (params: ClassMemberRequest) => Promise<ClassMembersResponse>;
    saveClassMember: (params: SaveClassMemberRequest) => Promise<SourceEditResponse>;
    deleteClassMember: (params: DeleteClassMemberRequest) => Promise<SourceEditResponse>;
    updateClassDependency: (params: ModifyClassDependencyRequest) => Promise<SourceEditResponse>;
    removeClassDependency: (params: ModifyClassDependencyRequest) => Promise<SourceEditResponse>;
    updateServiceClass: (params: ServiceClassSourceRequest) => Promise<UpdatedArtifactsResponse>;
    createGraphqlClassType: (params: UpdateTypeRequest) => Promise<UpdateTypeResponse>;
    getRecordConfig: (params: GetRecordConfigRequest) => Promise<GetRecordConfigResponse>;
    updateRecordConfig: (params: UpdateRecordConfigRequest) => Promise<GetRecordConfigResponse>;
    getRecordModelFromSource: (params: GetRecordModelFromSourceRequest) => Promise<GetRecordModelFromSourceResponse>;
    getRecordSource: (params: RecordSourceGenRequest) => Promise<RecordSourceGenResponse>;
    updateImports: (params: UpdateImportsRequest) => Promise<UpdateImportsResponse>;
    addFunction: (params: AddFunctionRequest) => Promise<AddImportItemResponse>;
    getFunctionNode: (params: FunctionNodeRequest) => Promise<FunctionNodeResponse>;
    getEndOfFile: (params: EndOfFileRequest) => Promise<LinePosition>;
    search: (params: BISearchRequest) => Promise<BISearchResponse>;
    getAllData: (params: WorkflowDataRequest) => Promise<WorkflowDataResponse>;
    genActivity: (params: GenActivityRequest) => Promise<GenActivityResponse>;
    analyzeActivityAction: (params: AnalyzeActivityActionRequest) => Promise<AnalyzeActivityActionResponse>;
    searchNodes: (params: BISearchNodesRequest) => Promise<BISearchNodesResponse>;
    getRecordNames: () => Promise<RecordsInWorkspaceMentions>;
    getFunctionNames: () => Promise<RecordsInWorkspaceMentions>;
    getDevantMetadata: () => Promise<DevantMetadata | undefined>;
    getWorkspaceDevantMetadata: () => Promise<WorkspaceDevantMetadata | undefined>;
    generateOpenApiClient: (params: OpenAPIClientGenerationRequest) => Promise<GeneratedClientSaveResponse>;
    getOpenApiGeneratedModules: (params: OpenAPIGeneratedModulesRequest) => Promise<OpenAPIGeneratedModulesResponse>;
    deleteOpenApiGeneratedModules: (params: OpenAPIClientDeleteRequest) => Promise<OpenAPIClientDeleteResponse>;
    OpenConfigTomlRequest: (params: OpenConfigTomlRequest) => Promise<void>;
    updateProjectTitle: (params: UpdateProjectTitleRequest) => Promise<void>;
    updatePackageTitle: (params: UpdatePackageTitleRequest) => Promise<void>;
    getDeclarationReferences: (params: DeclarationReferencesRequest) => Promise<DeclarationReferencesResponse>;
}
