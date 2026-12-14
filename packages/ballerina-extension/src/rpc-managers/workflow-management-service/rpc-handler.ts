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
    isWorkflowManagementEnabled,
    addWorkflowManagement,
    disableWorkflowManagement,
    setWorkflowManagementLocalAccess,
    getWorkflowRuntimeStatus,
    useInMemoryWorkflowRuntime,
    useLocalWorkflowRuntime,
    WorkflowManagementRequest,
    WorkflowManagementLocalAccessRequest,
} from "@wso2/ballerina-core";
import { Messenger } from "vscode-messenger";
import { WorkflowManagementServiceRpcManager } from "./rpc-manager";

export function registerWorkflowManagementServiceRpcHandlers(messenger: Messenger) {
    const rpcManger = new WorkflowManagementServiceRpcManager();
    messenger.onRequest(isWorkflowManagementEnabled,
        (args: WorkflowManagementRequest) => rpcManger.isWorkflowManagementEnabled(args));
    messenger.onRequest(addWorkflowManagement,
        (args: WorkflowManagementRequest) => rpcManger.addWorkflowManagement(args));
    messenger.onRequest(disableWorkflowManagement,
        (args: WorkflowManagementRequest) => rpcManger.disableWorkflowManagement(args));
    messenger.onRequest(setWorkflowManagementLocalAccess,
        (args: WorkflowManagementLocalAccessRequest) => rpcManger.setWorkflowManagementLocalAccess(args));
    messenger.onRequest(getWorkflowRuntimeStatus,
        (args: WorkflowManagementRequest) => rpcManger.getWorkflowRuntimeStatus(args));
    messenger.onRequest(useInMemoryWorkflowRuntime,
        (args: WorkflowManagementRequest) => rpcManger.useInMemoryWorkflowRuntime(args));
    messenger.onRequest(useLocalWorkflowRuntime,
        (args: WorkflowManagementRequest) => rpcManger.useLocalWorkflowRuntime(args));
}
