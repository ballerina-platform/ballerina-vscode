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

import React, { useEffect, useRef } from "react";
import styled from "@emotion/styled";
import { Button, Typography } from "@wso2/ui-toolkit";

const Overlay = styled.div`
    position: fixed;
    inset: 0;
    background-color: rgba(0, 0, 0, 0.5);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 100000;
`;

const ModalContainer = styled.div`
    background-color: var(--vscode-editorWidget-background);
    border: 1px solid var(--vscode-widget-border);
    border-radius: 4px;
    width: 90%;
    max-width: 460px;
    padding: 20px;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.3);
`;

const Title = styled.h3`
    font-size: 16px;
    font-weight: 600;
    margin: 0 0 12px 0;
    color: var(--vscode-foreground);
`;

const Message = styled.p`
    font-size: 13px;
    color: var(--vscode-descriptionForeground);
    margin: 0 0 20px 0;
    line-height: 1.5;
`;

const ErrorText = styled.p`
    font-size: 13px;
    color: var(--vscode-errorForeground);
    margin: -8px 0 20px 0;
    line-height: 1.5;
    white-space: pre-wrap;
`;

const Actions = styled.div`
    display: flex;
    gap: 8px;
    justify-content: flex-end;
`;

interface UnsavedChangesModalProps {
    isSaving: boolean;
    /** Save is offered only when every pending value is valid. */
    canSave: boolean;
    /** Why the last save failed; shown so a failed Save does not look like nothing happened. */
    errorMessage?: string;
    onSave: () => void;
    onDiscard: () => void;
    onCancel: () => void;
}

export function UnsavedChangesModal(props: UnsavedChangesModalProps) {
    const { isSaving, canSave, errorMessage, onSave, onDiscard, onCancel } = props;
    const dialogRef = useRef<HTMLDivElement>(null);

    // Moves focus into the dialog, so the keyboard acts on it rather than the page behind.
    useEffect(() => {
        dialogRef.current?.focus();
    }, []);

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Escape" && !isSaving) {
            e.stopPropagation();
            onCancel();
        }
    };

    return (
        <Overlay onClick={isSaving ? undefined : onCancel}>
            <ModalContainer
                ref={dialogRef}
                tabIndex={-1}
                onKeyDown={handleKeyDown}
                role="dialog"
                aria-modal="true"
                aria-labelledby="unsaved-config-changes-title"
                data-testid="unsaved-config-changes"
                onClick={(e) => e.stopPropagation()}
            >
                <Title id="unsaved-config-changes-title">Unsaved Changes</Title>
                <Message>
                    You have unsaved changes to configurable values. Save them before you continue, or discard them.
                </Message>
                {errorMessage && !isSaving && (
                    <ErrorText role="alert" data-testid="unsaved-config-changes-error">
                        Could not save: {errorMessage}
                    </ErrorText>
                )}
                <Actions>
                    <Button appearance="secondary" onClick={onCancel} disabled={isSaving}>
                        Cancel
                    </Button>
                    <Button appearance="secondary" onClick={onDiscard} disabled={isSaving}>
                        Discard
                    </Button>
                    <Button appearance="primary" onClick={onSave} disabled={isSaving || !canSave}>
                        {isSaving ? <Typography variant="progress">Saving...</Typography> : "Save"}
                    </Button>
                </Actions>
            </ModalContainer>
        </Overlay>
    );
}

export default UnsavedChangesModal;
