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

import React, { useCallback, useEffect, useRef, useState } from "react";
import styled from "@emotion/styled";
import { WorkflowManagementResponse } from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { Button, CheckBox, Codicon, Icon, Popover, ThemeColors, VSCodeColors } from "@wso2/ui-toolkit";

const Panel = styled.div`
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 320px;
    padding: 8px;
    color: ${ThemeColors.ON_SURFACE};
`;

const Title = styled.div`
    font-weight: 600;
`;

const Hint = styled.div`
    color: ${ThemeColors.ON_SURFACE_VARIANT};
    font-size: 12px;
`;

const Url = styled.code`
    user-select: text;
    word-break: break-all;
`;

const Warning = styled.div`
    display: flex;
    gap: 6px;
    align-items: flex-start;
    font-size: 12px;
`;

interface ManagementApiButtonProps {
    projectPath: string;
    compact: boolean;
}

export function ManagementApiButton({ projectPath, compact }: ManagementApiButtonProps) {
    const { rpcClient } = useRpcContext();
    const anchorRef = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const [state, setState] = useState<WorkflowManagementResponse>({});
    const [busy, setBusy] = useState(false);
    const client = rpcClient.getWorkflowManagementRpcClient();

    // A status that could not be read keeps the last confirmed state; a warning comes with the current state.
    const apply = useCallback((response: WorkflowManagementResponse) => setState((last) =>
        response.errorMsg ? { ...last, errorMsg: response.errorMsg } : response), []);

    const refresh = useCallback(() => {
        client.isWorkflowManagementEnabled({ projectPath }).then(apply).catch((): void => undefined);
    }, [client, projectPath, apply]);

    useEffect(refresh, [refresh]);

    const run = (request: Promise<WorkflowManagementResponse>) => {
        setBusy(true);
        request.then(apply)
            .catch((error: unknown) => apply({ errorMsg: String(error) }))
            .finally(() => setBusy(false));
    };

    const openPanel = () => {
        refresh();
        setOpen(true);
    };

    const enabled = !!state.enabled;
    const label = compact ? "Management API" : `Management API: ${enabled ? "On" : "Off"}`;

    return (
        <div ref={anchorRef}>
            <Button
                appearance={enabled ? "primary" : "secondary"}
                onClick={openPanel}
                tooltip="REST API for human tasks, activity reviews and runs"
            >
                <Icon name={enabled ? "server-environment" : "circle-slash"} isCodicon={true}
                    sx={{ marginRight: 5, width: 16, height: 16, fontSize: 14 }} />
                {label}
            </Button>
            <Popover
                open={open}
                anchorEl={anchorRef.current}
                handleClose={() => setOpen(false)}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                transformOrigin={{ vertical: "top", horizontal: "right" }}
                sx={{
                    backgroundColor: ThemeColors.SURFACE_DIM,
                    padding: 4,
                    borderRadius: 2,
                    marginTop: 4,
                    border: `1px solid ${VSCodeColors.PANEL_BORDER}`,
                    zIndex: 1000,
                }}
            >
                <Panel data-testid="management-api-panel">
                    <Title>Workflow Management API</Title>
                    <Hint>Lists and completes human tasks and activity reviews, and manages runs.</Hint>
                    <CheckBox
                        checked={enabled}
                        disabled={busy}
                        label="Enable Management API"
                        onChange={(checked: boolean) => run(checked
                            ? client.addWorkflowManagement({ projectPath })
                            : client.disableWorkflowManagement({ projectPath }))}
                    />
                    {enabled && <EnabledDetails state={state} busy={busy}
                        onLocalAccess={(localAccess) =>
                            run(client.setWorkflowManagementLocalAccess({ projectPath, localAccess }))} />}
                    {(state.errorMsg || state.warning) && (
                        <Warning>
                            <Codicon name="error" sx={{ color: "var(--vscode-errorForeground)" }} />
                            <span>{state.errorMsg || state.warning}</span>
                        </Warning>
                    )}
                </Panel>
            </Popover>
        </div>
    );
}

interface EnabledDetailsProps {
    state: WorkflowManagementResponse;
    busy: boolean;
    onLocalAccess: (localAccess: boolean) => void;
}

function EnabledDetails({ state, busy, onLocalAccess }: EnabledDetailsProps) {
    return (
        <>
            <Hint>Runs at <Url>{`http://localhost:${state.port}/workflow`}</Url> while the integration runs.</Hint>
            <div>
                <CheckBox
                    checked={!!state.localAccess}
                    disabled={busy || state.otherAuth}
                    label="Allow Access Without Authentication"
                    onChange={onLocalAccess}
                />
                <Hint>{state.otherAuth
                    ? "JWT, OAuth or API key authentication is on in Config.toml, so requests need credentials."
                    : "For local testing only. Turns off basic authentication in Config.toml."}</Hint>
            </div>
            {state.authUnconfigured && (
                <Warning>
                    <Codicon name="warning" sx={{ color: "var(--vscode-editorWarning-foreground)" }} />
                    <span>Basic authentication is on and no users are configured, so every request is rejected.</span>
                </Warning>
            )}
        </>
    );
}
