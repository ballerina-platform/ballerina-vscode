/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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
import {
    WorkflowManagementServiceAPI,
    WorkflowManagementRequest,
    WorkflowManagementLocalAccessRequest,
    WorkflowManagementResponse,
    WorkflowRuntimeStatusResponse,
} from "@wso2/ballerina-core";
import { window } from "vscode";
import { StateMachine } from "../../stateMachine";
import { updateSourceCode } from "../../utils/source-utils";
import {
    disableWorkflowManagementConfig,
    enableWorkflowManagementConfig,
    readWorkflowManagementAuth,
    setWorkflowManagementLocalAccess,
    setWorkflowRuntimeMode,
} from "../../utils/workflow-config-toml";
import { getWorkflowRuntimeStatus } from "../../utils/workflow-runtime";

export class WorkflowManagementServiceRpcManager implements WorkflowManagementServiceAPI {

    async isWorkflowManagementEnabled(params: WorkflowManagementRequest): Promise<WorkflowManagementResponse> {
        const context = StateMachine.context();
        try {
            const projectPath: string = params.projectPath || context.projectPath;
            const res = await context.langClient.isWorkflowManagementEnabled({ projectPath }) as WorkflowManagementResponse;
            return { ...res, ...readWorkflowManagementAuth(projectPath) };
        } catch (error) {
            console.log(error);
            return { errorMsg: `The status could not be read: ${error instanceof Error ? error.message : error}` };
        }
    }

    async addWorkflowManagement(params: WorkflowManagementRequest): Promise<WorkflowManagementResponse> {
        const context = StateMachine.context();
        const projectPath: string = params.projectPath || context.projectPath;
        try {
            const res: any = await context.langClient.addWorkflowManagement({ projectPath });
            if (res?.textEdits && Object.keys(res.textEdits).length > 0) {
                await updateSourceCode({ textEdits: res.textEdits, description: 'Enable Workflow Management' });
            }
            return this.withRefusal(projectPath, enableWorkflowManagementConfig(projectPath));
        } catch (error) {
            return this.failed(projectPath, error);
        }
    }

    async disableWorkflowManagement(params: WorkflowManagementRequest): Promise<WorkflowManagementResponse> {
        const context = StateMachine.context();
        const projectPath: string = params.projectPath || context.projectPath;
        try {
            const res: any = await context.langClient.disableWorkflowManagement({ projectPath });
            if (res?.textEdits && Object.keys(res.textEdits).length > 0) {
                await updateSourceCode({ textEdits: res.textEdits, description: 'Disable Workflow Management' });
            }
            return this.withRefusal(projectPath, disableWorkflowManagementConfig(projectPath));
        } catch (error) {
            return this.failed(projectPath, error);
        }
    }

    async setWorkflowManagementLocalAccess(params: WorkflowManagementLocalAccessRequest): Promise<WorkflowManagementResponse> {
        const projectPath: string = params.projectPath || StateMachine.context().projectPath;
        try {
            return this.withRefusal(projectPath, setWorkflowManagementLocalAccess(projectPath, params.localAccess));
        } catch (error) {
            return this.failed(projectPath, error);
        }
    }

    private async withRefusal(projectPath: string, refused: string | undefined): Promise<WorkflowManagementResponse> {
        const status = await this.isWorkflowManagementEnabled({ projectPath });
        if (!refused) {
            return status;
        }
        return status.errorMsg ? { ...status, errorMsg: refused } : { ...status, warning: refused };
    }

    // The status as it now stands, with the reason the change did not apply.
    private async failed(projectPath: string, error: unknown): Promise<WorkflowManagementResponse> {
        console.log(error);
        return this.withRefusal(projectPath,
            `The change was not applied: ${error instanceof Error ? error.message : error}`);
    }

    async getWorkflowRuntimeStatus(params: WorkflowManagementRequest): Promise<WorkflowRuntimeStatusResponse> {
        const projectPath: string = params.projectPath || StateMachine.context().projectPath;
        return getWorkflowRuntimeStatus(projectPath);
    }

    async useInMemoryWorkflowRuntime(params: WorkflowManagementRequest): Promise<WorkflowRuntimeStatusResponse> {
        return this.switchWorkflowRuntime(params, "IN_MEMORY");
    }

    async useLocalWorkflowRuntime(params: WorkflowManagementRequest): Promise<WorkflowRuntimeStatusResponse> {
        return this.switchWorkflowRuntime(params, "LOCAL");
    }

    // The switch edits Config.toml without opening it, so a notice says what changed.
    private async switchWorkflowRuntime(params: WorkflowManagementRequest, mode: string): Promise<WorkflowRuntimeStatusResponse> {
        const projectPath: string = params.projectPath || StateMachine.context().projectPath;
        let errorMsg: string | undefined;
        try {
            errorMsg = setWorkflowRuntimeMode(projectPath, mode);
        } catch (error) {
            // A read or write failure answers the RPC like any other refused update.
            errorMsg = `Could not update Config.toml: ${error instanceof Error ? error.message : String(error)}`;
            window.showWarningMessage(errorMsg);
        }
        const status = await getWorkflowRuntimeStatus(projectPath);
        if (errorMsg) {
            return { ...status, errorMsg };
        }
        window.showInformationMessage(`Workflow runtime mode set to ${mode} in Config.toml.`);
        return status;
    }
}
