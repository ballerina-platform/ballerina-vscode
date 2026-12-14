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

import React, { ReactNode } from "react";
import { LineRange } from "@wso2/ballerina-core";
import { AssistMark, FieldsFormAssist, RunFormAssist } from "@wso2/ballerina-side-panel";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { AssistLocation, assistFormInForm } from "../form-utils";
import { useAssistTarget } from "../../AIChatAgent/agentScope";
import { FILE_START, useEndOfFile } from "../../../../hooks/useEndOfFile";

interface PartsFormAssistProps {
    // Undefined while it loads, e.g. the end of a file.
    location?: AssistLocation;
    // What the form makes, e.g. "a new agent definition".
    node: string;
    // Where a saved item sits, so the Copilot reads its source.
    subjectRange?: LineRange;
    // What the form shows but the Copilot does not set.
    shown?: string[];
}

// The Copilot of a form drawn without ArtifactForm, whose parts register with useAssistSource.
export function PartsFormAssist({ location, node, subjectRange, shown }: PartsFormAssistProps) {
    const { rpcClient } = useRpcContext();
    const { agent } = useAssistTarget(rpcClient);
    if (!location) {
        return null;
    }
    const run: RunFormAssist = (instruction, description, requestId, context) =>
        assistFormInForm(rpcClient, location, { requestId, instruction, node, agent, subjectRange, shown, ...context, ...description });
    return <FieldsFormAssist run={run} abort={(requestId) => rpcClient.getAiPanelRpcClient().abortExpressionAssist({ requestId })} />;
}

// Wraps a field such a form's Copilot sets, so its change shows on that field.
export function AssistedField({ path, children }: { path: string; children: ReactNode }) {
    return (
        <div>
            {children}
            <AssistMark fieldKey={path} />
        </div>
    );
}

/** The end of a file, where module names are in scope, as a form Copilot's location; undefined while it loads. */
export function useEndOfFileLocation(filePath: string): AssistLocation | undefined {
    const end = useEndOfFile(filePath);
    return end === FILE_START ? undefined : { fileName: filePath, startLine: end.startLine };
}
