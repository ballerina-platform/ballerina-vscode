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
 * 
 * THIS FILE INCLUDES AUTO GENERATED CODE
 */
import {
    ApplyGraphqlContextRequest,
    ConnectorUpgradeAdvice,
    ConnectorUpgradeAdviceRequest,
    ConnectorUpgradeAdviceResponse,
    DIRECTORY_MAP,
    ExportOASRequest,
    PullConnectorUpgradeRequest,
    PullConnectorUpgradeResult,
    ExportOASResponse,
    GetOASSpecRequest,
    GetOASSpecResponse,
    GraphqlContextEditResponse,
    GraphqlContextRequest,
    GraphqlContextResponse,
    FunctionFromSourceRequest,
    FunctionFromSourceResponse,
    FunctionModelRequest,
    FunctionModelResponse,
    FunctionSourceCodeRequest,
    HttpResourceModelRequest,
    HttpResourceModelResponse,
    ListenerModelFromCodeRequest,
    ListenerModelFromCodeResponse,
    ListenerModelRequest,
    ListenerModelResponse,
    ListenerSourceCodeRequest,
    ListenerSourceCodeResponse,
    ListenersRequest,
    ListenersResponse,
    OpenAPISpec,
    OpenApiEndpointsRequest,
    OpenApiEndpointsResponse,
    PayloadContext,
    ResourceReturnTypesRequest,
    ResourceSourceCodeResponse,
    ServiceDesignerAPI,
    ServiceInitSourceRequest,
    ServiceModelFromCodeRequest,
    ServiceModelFromCodeResponse,
    ServiceModelInitResponse,
    ServiceModelRequest,
    ServiceModelResponse,
    ServiceSourceCodeRequest,
    SourceEditResponse,
    TriggerModelsRequest,
    TriggerModelsResponse,
    UpdatedArtifactsResponse,
    ValidatePropertyRequest,
    ValidatePropertyResponse,
    ValidationResult,
    VisibleTypesResponse
} from "@wso2/ballerina-core";
import * as fs from 'fs';
import * as yaml from 'js-yaml';
import * as path from 'path';
import { window, workspace } from "vscode";
import { extension } from "../../BalExtensionContext";
import { StateMachine } from "../../stateMachine";
import {
    getPendingReloadConnectors,
    upgradeConnectors,
    upgradeProjectConnectors
} from "../../features/project/connector-upgrade";
import { writeBallerinaFileDidOpen } from "../../utils/modification";
import { updateSourceCode } from "../../utils/source-utils";
import { generateExamplePayload } from "../../features/ai/payload-generator/payload_json";
import { isBlockingSeverity, withNamedSeverity } from "./validationSeverity";

/** The JSON-RPC error code of a request the language server does not implement. */
const JSON_RPC_METHOD_NOT_FOUND = -32601;

/**
 * The ERROR-severity subset of a save-time validation response. Only these mean the language server
 * refused to generate source; WARNINGs accompany a successful generation and must not block it.
 */
function getBlockingValidationErrors(validationErrors?: ValidationResult[]): ValidationResult[] {
    return (validationErrors ?? []).filter((error) => isBlockingSeverity(error.severity))
        .map(withNamedSeverity);
}

/**
 * WARNING-severity findings the save-time gate returned alongside a successful generation. They do
 * not block the save, but the form still renders them, so they must ride on the success response
 * rather than being dropped once the ERROR check passes.
 */
function getValidationWarnings(validationErrors?: ValidationResult[]): ValidationResult[] {
    return (validationErrors ?? []).filter((error) => !isBlockingSeverity(error.severity))
        .map(withNamedSeverity);
}

// An agent's Automation writes main and an Edit Schedule save rewrites only its listener, so neither reports a service.
function createdArtifactType(model?: ServiceInitSourceRequest["serviceInitModel"]): DIRECTORY_MAP {
    if (model?.moduleName === "automation") {
        return DIRECTORY_MAP.AUTOMATION;
    }
    return model?.properties?.editListener ? DIRECTORY_MAP.LISTENER : DIRECTORY_MAP.SERVICE;
}

export class ServiceDesignerRpcManager implements ServiceDesignerAPI {

    async exportOASFile(params: ExportOASRequest): Promise<ExportOASResponse> {
        return new Promise(async (resolve) => {
            const res: ExportOASResponse = { openSpecFile: null };
            const documentFilePath = params.documentFilePath ? params.documentFilePath : StateMachine.context().documentUri;
            const spec = await StateMachine.langClient().convertToOpenAPI({ documentFilePath }) as OpenAPISpec;
            if (spec.content) {
                // Convert the OpenAPI spec to a YAML string
                const yamlStr = yaml.dump(spec.content[0].spec);
                window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: 'Select OAS Save Location' })
                    .then(uri => {
                        if (uri && uri[0]) {
                            const projectLocation = uri[0].fsPath;
                            // Construct the correct path for the output file
                            const filePath = path.join(projectLocation, `${spec.content[0]?.serviceName}_openapi.yaml`);

                            // Save the YAML string to the file
                            fs.writeFileSync(filePath, yamlStr, 'utf8');
                            // Set the response
                            res.openSpecFile = filePath;
                            // Open the file in a new VSCode document
                            workspace.openTextDocument(filePath).then(document => {
                                window.showTextDocument(document);
                            });
                        }
                    });
            } else {
                window.showErrorMessage(spec.error);
            }
            resolve(res);
        });
    }

    async getListeners(params: ListenersRequest): Promise<ListenersResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                const projectPath = path.join(StateMachine.context().projectPath);
                const targetFile = path.join(projectPath, `main.bal`);
                await this.ensureFileExists(targetFile);
                params.filePath = targetFile;
                const res: ListenersResponse = await context.langClient.getListeners(params);
                resolve(res);
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    async getListenerModel(params: ListenerModelRequest): Promise<ListenerModelResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                if (params.filePath) {
                    await this.ensureFileExists(params.filePath);
                }
                const res: ListenerModelResponse = await context.langClient.getListenerModel(params);
                resolve(res);
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    async addListenerSourceCode(params: ListenerSourceCodeRequest): Promise<UpdatedArtifactsResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                const projectPath = path.join(StateMachine.context().projectPath);
                const targetFile = path.join(projectPath, `main.bal`);
                await this.ensureFileExists(targetFile);
                params.filePath = targetFile;
                const res: ListenerSourceCodeResponse = await context.langClient.addListenerSourceCode({ ...params, formatted: true });
                const artifacts = await updateSourceCode({ textEdits: res.textEdits, preformatted: res.formatted, resolveMissingDependencies: true, artifactData: { artifactType: DIRECTORY_MAP.LISTENER }, description: params.listener.name + ' Creation' });
                const result: UpdatedArtifactsResponse = {
                    artifacts: artifacts
                };
                // Set timeout to resolve after 2 seconds if no notification received
                setTimeout(() => {
                    if (extension.hasPullModuleNotification) {
                        const waitForModuleResolution = new Promise<void>((resolve) => {
                            const checkInterval = setInterval(() => {
                                if (extension.hasPullModuleResolved) {
                                    clearInterval(checkInterval);
                                    resolve();
                                }
                            }, 100);
                        });
                        waitForModuleResolution.then(() => {
                            resolve(result);
                        });
                    } else {
                        resolve(result);
                    }
                }, 1000);
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    async updateListenerSourceCode(params: ListenerSourceCodeRequest): Promise<UpdatedArtifactsResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                const projectPath = path.join(StateMachine.context().projectPath);
                const targetFile = path.join(projectPath, `main.bal`);
                await this.ensureFileExists(targetFile);
                params.filePath = targetFile;
                const res: ListenerSourceCodeResponse = await context.langClient.updateListenerSourceCode({ ...params, formatted: true });
                const artifacts = await updateSourceCode({ textEdits: res.textEdits, preformatted: res.formatted, description: params.listener.name + ' Update' });
                const result: UpdatedArtifactsResponse = {
                    artifacts: artifacts
                };
                resolve(result);
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    async getServiceModel(params: ServiceModelRequest): Promise<ServiceModelResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                const projectPath = path.join(StateMachine.context().projectPath);
                const targetFile = path.join(projectPath, `main.bal`);
                await this.ensureFileExists(targetFile);
                params.filePath = targetFile;
                const res: ServiceModelResponse = await context.langClient.getServiceModel(params);
                resolve(res);
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    async addServiceSourceCode(params: ServiceSourceCodeRequest): Promise<UpdatedArtifactsResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                const projectPath = path.join(StateMachine.context().projectPath);
                const targetFile = path.join(projectPath, `main.bal`);
                await this.ensureFileExists(targetFile);
                params.filePath = targetFile;
                const res: ListenerSourceCodeResponse = await context.langClient.addServiceSourceCode(params);
                const artifacts = await updateSourceCode({ textEdits: res.textEdits, artifactData: { artifactType: DIRECTORY_MAP.SERVICE }, description: params.service.name + ' Creation' });
                let result: UpdatedArtifactsResponse = {
                    artifacts: artifacts
                };
                resolve(result);
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    async updateServiceSourceCode(params: ServiceSourceCodeRequest): Promise<UpdatedArtifactsResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                const projectPath = path.join(StateMachine.context().projectPath);
                const targetFile = path.join(projectPath, `main.bal`);
                await this.ensureFileExists(targetFile);
                params.filePath = targetFile;
                const res: ListenerSourceCodeResponse = await context.langClient.updateServiceSourceCode({ ...params, formatted: true });
                const blockingErrors = getBlockingValidationErrors(res.validationErrors);
                if (blockingErrors.length > 0) {
                    resolve({ artifacts: [], validationErrors: blockingErrors });
                    return;
                }
                const artifacts = await updateSourceCode({ textEdits: res.textEdits, preformatted: res.formatted, artifactData: { artifactType: DIRECTORY_MAP.SERVICE }, description: params.service.name + ' Update' });
                const result: UpdatedArtifactsResponse = {
                    artifacts: artifacts,
                    validationErrors: getValidationWarnings(res.validationErrors)
                };
                // Find the correct artifact by checking the position
                const lineRange = params.service.codedata.lineRange;
                const artifact = artifacts.find(artifact => artifact.position.startLine === lineRange.startLine.line && artifact.position.startColumn === lineRange.startLine.offset);
                if (artifact) {
                    result.artifacts = [artifact];
                }
                resolve(result);
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    async getServiceModelFromCode(params: ServiceModelFromCodeRequest): Promise<ServiceModelFromCodeResponse> {
        const context = StateMachine.context();
        try {
            return await context.langClient.getServiceModelFromCode(params);
        } catch (error) {
            console.log(error);
            throw error;
        }
    }

    async getHttpResourceModel(params: HttpResourceModelRequest): Promise<HttpResourceModelResponse> {
        const context = StateMachine.context();
        try {
            return await context.langClient.getHttpResourceModel(params);
        } catch (error) {
            console.log(error);
            throw error;
        }
    }

    async addResourceSourceCode(params: FunctionSourceCodeRequest): Promise<UpdatedArtifactsResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                const projectPath = path.join(StateMachine.context().projectPath);
                if (!params.filePath) {
                    const targetFile = path.join(projectPath, `main.bal`);
                    await this.ensureFileExists(targetFile);
                    params.filePath = targetFile;
                }
                const res: ResourceSourceCodeResponse = await context.langClient.addResourceSourceCode({ ...params, formatted: true });
                const artifacts = await updateSourceCode({ textEdits: res.textEdits, preformatted: res.formatted, artifactData: { artifactType: DIRECTORY_MAP.SERVICE }, description: 'Resource Creation' });
                const result: UpdatedArtifactsResponse = {
                    artifacts: artifacts
                };
                resolve(result);
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    async updateResourceSourceCode(params: FunctionSourceCodeRequest): Promise<UpdatedArtifactsResponse> {
        const context = StateMachine.context();
        try {
            const res: ResourceSourceCodeResponse = await context.langClient.updateResourceSourceCode({ ...params, formatted: true });
            const blockingErrors = getBlockingValidationErrors(res.validationErrors);
            if (blockingErrors.length > 0) {
                return { artifacts: [], validationErrors: blockingErrors };
            }
            const artifacts = await updateSourceCode({ textEdits: res.textEdits, preformatted: res.formatted, artifactData: params.artifactType ? { artifactType: params.artifactType } : null, description: 'Resource Update' });
            return {
                artifacts: artifacts,
                validationErrors: getValidationWarnings(res.validationErrors)
            };
        } catch (error) {
            console.log(error);
            throw error;
        }
    }

    async getListenerModelFromCode(params: ListenerModelFromCodeRequest): Promise<ListenerModelFromCodeResponse> {
        const context = StateMachine.context();
        try {
            return await context.langClient.getListenerFromSourceCode(params);
        } catch (error) {
            console.log(error);
            throw error;
        }
    }

    async addFunctionSourceCode(params: FunctionSourceCodeRequest): Promise<UpdatedArtifactsResponse> {
        const context = StateMachine.context();
        try {
            const res: ResourceSourceCodeResponse = await context.langClient.addFunctionSourceCode({ ...params, formatted: true });
            if (res.errorMsg) {
                // A builder threw (e.g. the AI decision-resource builder failing to resolve the
                // agent's `run` call) rather than refusing at the save-time gate: `textEdits` is
                // empty, so nothing downstream would otherwise tell the user this silently did
                // nothing.
                console.error(">>> error adding function source code", { errorMessage: res.errorMsg, stacktrace: res.stacktrace });
                window.showErrorMessage(`Failed to add function: ${res.errorMsg}`);
                return { artifacts: [], error: res.errorMsg };
            }
            const blockingErrors = getBlockingValidationErrors(res.validationErrors);
            if (blockingErrors.length > 0) {
                return { artifacts: [], validationErrors: blockingErrors };
            }
            const artifacts = await updateSourceCode({ textEdits: res.textEdits, preformatted: res.formatted, artifactData: params.artifactType ? { artifactType: params.artifactType } : { artifactType: DIRECTORY_MAP.FUNCTION }, description: 'Function Creation' });
            return {
                artifacts: artifacts,
                validationErrors: getValidationWarnings(res.validationErrors)
            };
        } catch (error) {
            console.log(error);
            throw error;
        }
    }

    async getTriggerModels(params: TriggerModelsRequest): Promise<TriggerModelsResponse> {
        const context = StateMachine.context();
        try {
            return await context.langClient.getTriggerModels(params);
        } catch (error) {
            console.log(error);
            throw error;
        }
    }

    async searchTriggers(params: TriggerModelsRequest): Promise<TriggerModelsResponse> {
        return new Promise(async (resolve) => {
            const context = StateMachine.context();
            try {
                const res: TriggerModelsResponse = await context.langClient.searchTriggers(params);
                resolve(res);
            } catch (error) {
                console.log(error);
                resolve({ local: [] });
            }
        });
    }

    async getFunctionModel(params: FunctionModelRequest): Promise<FunctionModelResponse> {
        const context = StateMachine.context();
        try {
            return await context.langClient.getFunctionModel(params);
        } catch (error) {
            console.log(">>> error fetching function model", error);
            throw error;
        }
    }

    private async ensureFileExists(targetFile: string) {
        // Check if the file exists
        if (!fs.existsSync(targetFile)) {
            // Create the file and notify the language server
            await writeBallerinaFileDidOpen(targetFile, "\n");
            console.log(`>>> Created file at ${targetFile}`);
        }
    }

    async getResourceReturnTypes(params: ResourceReturnTypesRequest): Promise<VisibleTypesResponse> {
        const context = StateMachine.context();
        params.filePath = params.filePath || context.projectPath;
        try {
            return await context.langClient.getResourceReturnTypes(params);
        } catch (error) {
            console.log(">>> error fetching resource return types", error);
            throw error;
        }
    }

    async getFunctionFromSource(params: FunctionFromSourceRequest): Promise<FunctionFromSourceResponse> {
        const context = StateMachine.context();
        try {
            return await context.langClient.getFunctionFromSource(params);
        } catch (error) {
            console.log(">>> error fetching function model", error);
            throw error;
        }
    }

    async getServiceInitModel(params: ServiceModelRequest): Promise<ServiceModelInitResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                const projectDir = path.join(params.projectPath ?? StateMachine.context().projectPath);
                const targetFile = path.join(projectDir, `main.bal`);
                await this.ensureFileExists(targetFile);
                params.filePath = targetFile;
                const res: ServiceModelInitResponse = await context.langClient.getServiceInitModel(params);
                resolve(res);
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    async listOpenApiEndpoints(params: OpenApiEndpointsRequest): Promise<OpenApiEndpointsResponse> {
        const context = StateMachine.context();
        try {
            return await context.langClient.listOpenApiEndpoints(params);
        } catch (error) {
            console.log(error);
            throw error;
        }
    }

    async getConnectorUpgradeAdvice(params: ConnectorUpgradeAdviceRequest): Promise<ConnectorUpgradeAdviceResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                const projectDir = path.join(StateMachine.context().projectPath);
                const targetFile = path.join(projectDir, `main.bal`);
                await this.ensureFileExists(targetFile);
                params.filePath = targetFile;
                const res: ConnectorUpgradeAdviceResponse = await context.langClient.getConnectorUpgradeAdvice(params);
                resolve({ ...res, pendingReload: getPendingReloadConnectors(StateMachine.context().projectPath) });
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    async pullConnectorUpgrade(params: PullConnectorUpgradeRequest): Promise<PullConnectorUpgradeResult> {
        const projectPath = StateMachine.context().projectPath;
        const advice: ConnectorUpgradeAdvice = {
            orgName: params.orgName,
            moduleName: params.moduleName,
            packageName: params.packageName,
            currentVersion: "",
            minSupportedVersion: params.targetVersion,
            breaking: false,
        };
        const success = params.promptReload
            ? await upgradeProjectConnectors(advice, projectPath)
            : await upgradeConnectors([advice], projectPath, false);
        return { success };
    }

    async createServiceAndListener(params: ServiceInitSourceRequest): Promise<UpdatedArtifactsResponse> {
        return new Promise(async (resolve, reject) => {
            const context = StateMachine.context();
            try {
                const projectDir = path.join(params.projectPath ?? StateMachine.context().projectPath);
                const targetFile = path.join(projectDir, `main.bal`);
                await this.ensureFileExists(targetFile);
                params.filePath = targetFile;
                const res: SourceEditResponse = await context.langClient.createServiceAndListener({ ...params, formatted: true });

                if (res.errorMsg) {
                    // A builder threw (e.g. MCP OpenAPI generation) rather than refusing at the
                    // save-time gate: textEdits is empty, so nothing downstream would otherwise
                    // tell the user this silently did nothing.
                    console.error(">>> error creating service and listener", { errorMessage: res.errorMsg, stacktrace: res.stacktrace });
                    window.showErrorMessage(`Failed to create service: ${res.errorMsg}`);
                    resolve({ artifacts: [], error: res.errorMsg });
                    return;
                }

                // The save-time gate refused the model — no source was generated, so surface the
                // failures instead of reporting an empty success.
                const blockingErrors = getBlockingValidationErrors(res.validationErrors);
                if (blockingErrors.length > 0) {
                    // The form's own banner renders above every field, so it is off screen for a user
                    // who has scrolled to Create, and a CHOICE-nested field cannot receive the error at
                    // all (collectFieldKeys does not walk `choices`, and DropdownEditor renders none).
                    // A notification is the only channel that is certain to be seen.
                    window.showErrorMessage(blockingErrors.map((error) => error.message).join("\n"));
                    resolve({ artifacts: [], validationErrors: blockingErrors });
                    return;
                }

                const edits = { textEdits: res.textEdits, preformatted: res.formatted, resolveMissingDependencies: false };

                const artifactType = createdArtifactType(params.serviceInitModel);
                const artifacts = await updateSourceCode({ ...edits, artifactData: { artifactType }, description: 'Service and Listener Creation' });
                let result: UpdatedArtifactsResponse = {
                    artifacts: artifacts,
                    validationErrors: getValidationWarnings(res.validationErrors)
                };
                resolve(result);
            } catch (error) {
                console.log(error);
                reject(error);
            }
        });
    }

    /**
     * Live per-field validation. Called on a debounce while the user types, so a failure here is
     * never surfaced as an error: the caller simply gets no findings and keeps its client-side
     * rules, and the save-time gate remains the authority.
     */
    async validateProperty(params: ValidatePropertyRequest): Promise<ValidatePropertyResponse> {
        const context = StateMachine.context();
        try {
            return await context.langClient.validateProperty(params);
        } catch (error) {
            console.log(error);
            return { propertyPath: params.propertyPath, version: params.version, validationErrors: [] };
        }
    }

    async generateExamplePayloadJson(params: PayloadContext): Promise<object> {
        return await generateExamplePayload(params);
    }

    async getOASSpec(params: GetOASSpecRequest): Promise<GetOASSpecResponse> {
        try {
            const documentFilePath = params.documentFilePath || StateMachine.context().documentUri;
            const result = await StateMachine.langClient().convertToOpenAPI({ documentFilePath }) as OpenAPISpec;
            if (!result?.content?.length) { return { spec: null }; }
            let match = result.content[0];
            if (params.basePath) {
                const normalised = params.basePath.replace(/^\/+|\/+$/g, '').toLowerCase();
                const found = result.content.find(c => {
                    const serverUrl = c.spec?.servers?.[0]?.url;
                    let urlPathMatches = false;
                    if (serverUrl) {
                        try {
                            const pathname = new URL(serverUrl).pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
                            urlPathMatches = pathname === normalised;
                        } catch {
                            urlPathMatches = serverUrl.toLowerCase().replace(/^\/+|\/+$/g, '') === normalised;
                        }
                    }
                    return urlPathMatches || c.serviceName?.toLowerCase() === normalised;
                });
                if (found) { match = found; }
            }
            return { spec: match?.spec ?? null };
        } catch {
            return { spec: null };
        }
    }

    async getGraphqlContext(params: GraphqlContextRequest): Promise<GraphqlContextResponse> {
        try {
            return await StateMachine.langClient().getGraphqlContext(params);
        } catch (error) {
            // A language server without this request has no request context support; any other failure is a read
            // that failed, which must not look like a service without a context.
            const methodNotFound = (error as { code?: number })?.code === JSON_RPC_METHOD_NOT_FOUND;
            return {
                supported: !methodNotFound,
                configured: false,
                signatureValid: false,
                candidates: [],
                entries: [],
                editable: false,
                errorMsg: error instanceof Error ? error.message : String(error)
            };
        }
    }

    /**
     * Applies the edits of a request context change. A refused change (an error message, or no edits) changes
     * nothing and reports why, so the panel can show it instead of failing silently.
     */
    async applyGraphqlContext(params: ApplyGraphqlContextRequest): Promise<GraphqlContextEditResponse> {
        const descriptions: Record<ApplyGraphqlContextRequest["action"], string> = {
            create: "Create request context",
            use: "Set request context",
            remove: "Remove request context",
            setEntries: "Update request context values",
        };
        try {
            const res = await StateMachine.langClient().applyGraphqlContext(params);
            if (res?.errorMsg) {
                return { errorMsg: res.errorMsg };
            }
            const hasEdits = Object.values(res?.textEdits ?? {}).some((edits) => edits.length > 0);
            if (hasEdits) {
                await updateSourceCode({ textEdits: res.textEdits, description: descriptions[params.action] });
            }
            return res?.note ? { note: res.note } : {};
        } catch (error) {
            return { errorMsg: error instanceof Error ? error.message : String(error) };
        }
    }
}
