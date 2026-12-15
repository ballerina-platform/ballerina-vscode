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

import React, { cloneElement, createContext, isValidElement, ReactNode, ReactElement, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styled from "@emotion/styled";
import { Icon, Divider, ThemeColors, Typography, Tooltip, Button } from "@wso2/ui-toolkit";
import { MinimizeIcon } from "@wso2/ballerina-side-panel/lib/components/editors/MultiModeExpressionEditor/ChipExpressionEditor/components/FloatingButtonIcons";
import { HeaderButton } from "@wso2/ballerina-side-panel";
import { useVisualizerContext } from "../../Context";

export const MODAL_BACKDROP =
    "color-mix(in srgb, var(--vscode-editor-inactiveSelectionBackground) 40%, transparent)";

export type DynamicModalProps = {
    children: ReactNode;
    onClose?: () => void;
    title: string;
    anchorRef: React.RefObject<HTMLDivElement>;
    /** In pixels, or any CSS length such as "80vh". */
    width?: number | string;
    height?: number | string;
    openState: boolean;
    setOpenState: (state: boolean) => void;
    sx?: any;
    closeOnBackdropClick?: boolean;
    /** "minimize": the dialog stands in for a field's expanded editor, and takes that editor's header. */
    closeButtonIcon?: "close" | "minimize";
};

const ModalContainer = styled.div<{ sx?: any }>`
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    z-index: 2100;
    display: flex;
    justify-content: center;
    align-items: center;
    ${(props: { sx?: any }) => props.sx};
`;


const cssLength = (length?: number | string) => typeof length === "number" ? `${length}px` : length || "auto";

type ModalBoxProps = { width?: number | string; height?: number | string; editor?: boolean };

const ModalBox = styled.div<ModalBoxProps>`
  width: ${({ width }: ModalBoxProps) => cssLength(width)};
  height: ${({ height }: ModalBoxProps) => cssLength(height)};
  max-width: 90vw;
  max-height: 90vh;
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  /* The expanded editor's insets and corners, so every modal reads the same. */
  padding: ${({ editor }: ModalBoxProps) => editor ? "8px" : "20px 24px 24px"};
  border-radius: var(--vscode-cornerRadius-xLarge, 12px);
  background-color: ${ThemeColors.SURFACE_DIM};
  box-shadow: 0 3px 8px rgb(0 0 0 / 0.2);
  z-index: 2100;
`;

const InvisibleButton = styled.button`
    background: none;
    border: none;
    padding: 0;
    margin: 0;
    text-align: inherit;
    color: inherit;
    font: inherit;
    cursor: pointer;
    outline: none;
    box-shadow: none;
    appearance: none;
    display: inline-flex;
    align-items: center;
`;


const ModalHeaderSection = styled.header<{ editor?: boolean }>`
    display: flex;
    align-items: center;
    justify-content: space-between;
    /* As the expanded editor's: the minimize glyph is inset 7px in its box, so 9px lines its edge up with the content's. */
    padding: ${({ editor }: { editor?: boolean }) => editor ? "0 9px 0 16px" : "0"};
    margin-bottom: ${({ editor }: { editor?: boolean }) => editor ? "4px" : "0"};
`;

const EditorTitle = styled.div`
    margin: 12px 0;
    h3 {
        margin: 0;
        font-family: GilmerRegular;
    }
`;

const EditorBody = styled.div`
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 8px 16px 16px;
`;

export const CloseButton = styled(Button)`
    border-radius: 5px;
`;

const HeaderEnd = styled.div`
    display: flex;
    align-items: center;
    gap: 4px;
`;

// The dialog's content can portal its own header buttons here, before the close button.
export const ModalHeaderSlot = createContext<HTMLElement | null>(null);

type TriggerProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode };
const Trigger: React.FC<TriggerProps> = (props) => <InvisibleButton {...props}>{props.children}</InvisibleButton>;

// Editor dialogs can open over one another; Escape minimizes the top one.
const openEditors: object[] = [];

const DynamicModal: React.FC<DynamicModalProps> & { Trigger: typeof Trigger } = ({
    children,
    onClose,
    title,
    anchorRef,
    width,
    height,
    openState,
    setOpenState,
    sx,
    closeOnBackdropClick = false,
    closeButtonIcon = "close",
}) => {
    const { setShowOverlay } = useVisualizerContext();
    const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
    let trigger: ReactElement | null = null;
    const content: ReactNode[] = [];

    React.Children.forEach(children, child => {
        if (isValidElement(child) && child.type === DynamicModal.Trigger) {
            trigger = cloneElement(child as React.ReactElement, {
                onClick: () => setOpenState(true)
            });
        } else {
            content.push(child);
        }
    });

    const handleClose = () => {
        setOpenState(false);
        setShowOverlay(false);
        onClose && onClose();
    };

    const handleBackdropClick = (e: React.MouseEvent) => {
        // Only close if closeOnBackdropClick is true and the click was on the backdrop itself
        if (closeOnBackdropClick && e.target === e.currentTarget) {
            handleClose();
        }
    };

    useEffect(() => {
        setShowOverlay(openState === true);
    });

    useEffect(() => {
        return () => {
            setShowOverlay(false);
        };
    }, []);

    const targetEl = document.getElementById("visualizer-container");

    // A dialog that minimizes back to its form stands in for a field's expanded editor, so it takes that editor's header.
    const editor = closeButtonIcon === "minimize";

    // As an expanded editor does, Escape minimizes it, unless a control inside used that Escape (a list, completions).
    const boxRef = useRef<HTMLDivElement>(null);
    const closeRef = useRef(handleClose);
    closeRef.current = handleClose;
    useEffect(() => {
        if (!editor || !openState) {
            return;
        }
        const token = {};
        openEditors.push(token);
        const onKeyDown = (e: KeyboardEvent) => {
            const inside = e.target === document.body || !!boxRef.current?.contains(e.target as Node);
            if (e.key === "Escape" && !e.defaultPrevented && !e.isComposing && inside && openEditors[openEditors.length - 1] === token) {
                e.preventDefault();
                closeRef.current();
            }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("keydown", onKeyDown);
            openEditors.splice(openEditors.indexOf(token), 1);
        };
    }, [editor, openState]);

    return (
        <>
            {trigger}
            {openState && targetEl && createPortal(
                <ModalContainer 
                    ref={anchorRef} 
                    className="unq-modal-overlay" 
                    sx={sx}
                    onClick={handleBackdropClick}
                >
                    <ModalBox ref={boxRef} width={width} height={height} editor={editor} role="dialog" aria-modal="true">
                        <ModalHeaderSection editor={editor}>
                            {editor ? (
                                <EditorTitle><Typography variant="h3">{title}</Typography></EditorTitle>
                            ) : (
                                <Typography variant="h2" sx={{ margin: 0 }}>
                                    {title}
                                </Typography>
                            )}
                            <HeaderEnd>
                                <div ref={setHeaderSlot} style={{ display: "contents" }} />
                                {editor ? (
                                    <HeaderButton type="button" title="Minimize" aria-label="Minimize" onClick={handleClose}>
                                        <MinimizeIcon />
                                    </HeaderButton>
                                ) : (
                                    <Tooltip content="Close" position="bottom">
                                        <CloseButton appearance="icon" onClick={handleClose}>
                                            <Icon name="bi-close" sx={{fontSize: "16px", width: "16px"}}/>
                                        </CloseButton>
                                    </Tooltip>
                                )}
                            </HeaderEnd>
                        </ModalHeaderSection>
                        {!editor && <Divider />}
                        <ModalHeaderSlot.Provider value={headerSlot}>
                            {editor ? <EditorBody>{content}</EditorBody> : content}
                        </ModalHeaderSlot.Provider>
                    </ModalBox>
                </ModalContainer>,
                targetEl
            )}
        </>
    );
};

DynamicModal.Trigger = Trigger;

export default DynamicModal;
