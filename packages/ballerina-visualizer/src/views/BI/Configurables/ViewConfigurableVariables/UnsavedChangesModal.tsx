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
import { UnsavedChangesAction } from "@wso2/ballerina-core";

// Leaving keeps nothing, so its second choice discards; a run or debug session leaves the edits in place.
const COPY: Record<UnsavedChangesAction, { message: string; skip: string; save: string }> = {
    navigate: {
        message: "You have unsaved changes to configurable values. Save them before you continue, or discard them.",
        skip: "Discard",
        save: "Save",
    },
    run: {
        message: "You have unsaved changes to configurable values. The run reads Config.toml, so it will not use them unless you save first.",
        skip: "Run Without Saving",
        save: "Save and Run",
    },
    debug: {
        message: "You have unsaved changes to configurable values. The debug session reads Config.toml, so it will not use them unless you save first.",
        skip: "Debug Without Saving",
        save: "Save and Debug",
    },
};

const Overlay = styled.div`
    position: fixed;
    inset: 0;
    background-color: var(--vscode-widget-shadow, rgba(0, 0, 0, 0.5));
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
    box-shadow: 0 4px 6px var(--vscode-widget-shadow, rgba(0, 0, 0, 0.3));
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
    /** What the user is about to do; it words the message and the buttons. */
    action?: UnsavedChangesAction;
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
    const { action = "navigate", isSaving, canSave, errorMessage, onSave, onDiscard, onCancel } = props;
    const copy = COPY[action];
    const dialogRef = useRef<HTMLDivElement>(null);

    // Moves focus into the dialog, so the keyboard acts on it rather than the page behind.
    useEffect(() => {
        // Given back on close, so the keyboard carries on where it was.
        const previouslyFocused = document.activeElement as HTMLElement | null;
        dialogRef.current?.focus();
        return () => previouslyFocused?.focus?.();
    }, []);

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Escape" && !isSaving) {
            e.stopPropagation();
            onCancel();
        } else if (e.key === "Tab") {
            // Keeps Tab and Shift+Tab going round the dialog's buttons, not out to the page behind it.
            const buttons = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>("button, vscode-button") ?? [])
                .filter(button => !button.hasAttribute("disabled"));
            if (buttons.length === 0) {
                e.preventDefault();
                return;
            }
            const first = buttons[0];
            const last = buttons[buttons.length - 1];
            const active = document.activeElement;
            if (e.shiftKey && (active === first || active === dialogRef.current)) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && (active === last || active === dialogRef.current)) {
                e.preventDefault();
                first.focus();
            }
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
                <Message>{copy.message}</Message>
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
                        {copy.skip}
                    </Button>
                    <Button appearance="primary" onClick={onSave} disabled={isSaving || !canSave}>
                        {isSaving ? <Typography variant="progress">Saving...</Typography> : copy.save}
                    </Button>
                </Actions>
            </ModalContainer>
        </Overlay>
    );
}

export default UnsavedChangesModal;
