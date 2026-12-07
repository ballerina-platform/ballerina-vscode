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

import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, tooltips, placeholder, hoverTooltip } from "@codemirror/view";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFormContext } from "../../../../../context";
import { useOptionalFieldContext } from "../../../FieldContext";
import {
    buildNeedTokenRefetchListner,
    buildOnChangeListner,
    chipPlugin,
    chipBoundaryClickHandler,
    activeChipSelectionGuard,
    chipTheme,
    completionTheme,
    tokenField,
    activeEditableTokenField,
    tokensChangeEffect,
    chipCommitKeymap,
    expressionEditorKeymap,
    buildCompletionSource,
    buildHelperPaneKeymap,
    buildOnFocusListner,
    CursorInfo,
    buildOnFocusOutListner,
    buildOnSelectionChange,
    SyncDocValueWithPropValue,
    isSelectionOnToken,
    createTooltipHeader,
    createParametersSection,
    createDocumentationSection,
    createTooltipContainer,
    createTooltipPositioningHandlers,
    AVERAGE_HELPER_PANE_HEIGHT
} from "../CodeUtils";
import { coerceChipEditorValue, correctTokenStreamPositions, endsWithModulePrefix, normalizeEditorValue } from "../utils";
import { history } from "@codemirror/commands";
import { autocompletion } from "@codemirror/autocomplete";
import { FloatingButtonContainer, FloatingToggleButton, ChipEditorContainer } from "../styles";
import { CHIP_EXPRESSION_EDITOR_HEIGHT } from "../constants";

/** How long the editor waits for the language server's tokens before showing the value without chips. */
const TOKENS_WAIT_BEFORE_SHOWING_TEXT_MS = 300;
import { HelperpaneOnChangeOptions } from "../../../../Form/types";
import { CompletionItem, FnSignatureDocumentation, HelperPaneHeight } from "@wso2/ui-toolkit";
import { CloseHelperIcon, ExpandIcon, MinimizeIcon, OpenHelperIcon } from "./FloatingButtonIcons";
import { LineRange } from "@wso2/ballerina-core";
import { HelperPaneToggleButton } from "./HelperPaneToggleButton";
import { HelperPane } from "./HelperPane";
import { listContinuationKeymap } from "../../../ExpandedEditor/utils/templateUtils";
import { ChipExpressionEditorDefaultConfiguration } from "../ChipExpressionDefaultConfig";
import { ChipExpressionEditorConfig } from "../../Configurations";
import { HELPER_PANE_WIDTH } from "../constants";
import { getPlainCallCursorOffset, processFunctionWithArguments } from "../utils";
import { useHelperPaneClickOutside, useHelperPane } from "../hooks/useHelperPane";
import { InputMode } from "../types";
import { composeHelperInsertion, NO_WRAP } from "../stringContext";

export type ChipExpressionEditorComponentProps = {
    onTokenRemove?: (token: string) => void;
    onTokenClick?: (token: string) => void;
    onBlur?: () => void;
    isExpandedVersion: boolean;
    getHelperPane?: (
        value: string,
        onChange: (value: string, options?: HelperpaneOnChangeOptions) => void,
        helperPaneHeight: HelperPaneHeight
    ) => React.ReactNode;
    completions: CompletionItem[];
    onChange: (updatedValue: string, updatedCursorPosition: number) => void;
    value: string | undefined;
    fileName?: string;
    extractArgsFromFunction?: (value: string, cursorPosition: number) => Promise<{
        label: string;
        args: string[];
        currentArgIndex: number;
        documentation?: FnSignatureDocumentation;
    }>;
    targetLineRange: LineRange;
    onOpenExpandedMode?: () => void;
    onRemove?: () => void;
    isInExpandedMode?: boolean;
    sx?: React.CSSProperties;
    sanitizedExpression?: (value: string) => string;
    rawExpression?: (value: string) => string;
    showHelperPaneToggle?: boolean;
    onHelperPaneStateChange?: (state: {
        isOpen: boolean;
        ref: React.RefObject<HTMLButtonElement>;
        toggle: () => void
    }) => void;
    onEditorViewReady?: (view: EditorView) => void;
    toolbarRef?: React.RefObject<HTMLDivElement>;
    enableListContinuation?: boolean;
    configuration?: ChipExpressionEditorDefaultConfiguration;
    inputMode?: InputMode;
    hideFxButton?: boolean;
    disabled?: boolean;
    placeholder?: string;
    onNormalizeValue?: (value: string) => void;
    containerRef?: React.RefObject<HTMLElement>;
    onLoadingStateChange?: (isLoading: boolean) => void;
    // Accessible name for the editable content element.
    ariaLabel?: string;
}

export const ChipExpressionEditorComponent = (props: ChipExpressionEditorComponentProps) => {
    const { configuration = new ChipExpressionEditorConfig() } = props;
    const normalizedValue = coerceChipEditorValue(props.value);
    const editorRef = useRef<HTMLDivElement>(null);
    const helperPaneRef = useRef<HTMLDivElement>(null);
    const fieldContainerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const [isTokenUpdateScheduled, setIsTokenUpdateScheduled] = useState(true);
    // The value was shown without chips and edited before its tokens came: the edited value needs its own.
    const tokensStaleRef = useRef(false);
    const [isValueResolving, setIsValueResolving] = useState(() => !!normalizedValue);

    useEffect(() => {
        props.onLoadingStateChange?.(isValueResolving);
    }, [isValueResolving]);
    const completionsRef = useRef<CompletionItem[]>(props.completions);
    const helperPaneToggleButtonRef = useRef<HTMLButtonElement>(null);
    const completionsFetchScheduledRef = useRef<boolean>(false);

    const { expressionEditor } = useFormContext();
    const expressionEditorRpcManager = expressionEditor?.rpcManager;
    const fieldContext = useOptionalFieldContext();

    const completionAcceptRef = useRef<(docValue: string, item: CompletionItem) => void>();
    completionAcceptRef.current = (docValue, item) => {
        const fieldKey = fieldContext?.field?.key;
        if (!fieldKey || !item.additionalTextEdits?.length) {
            return;
        }
        void expressionEditor?.onCompletionItemSelect?.(
            configuration.deserializeValue(docValue),
            fieldKey,
            item.additionalTextEdits
        );
    };

    async function docTooltip(view: EditorView, pos: number) {
        const value = view.state.doc.toString()
        const fnSignature = await props.extractArgsFromFunction?.(value, pos);
        if (!fnSignature) return null;

        return {
            pos: pos,
            end: pos,
            above: true,
            create() {
                const dom = createTooltipContainer();
                dom.appendChild(createTooltipHeader(fnSignature.label));

                if (fnSignature.args && fnSignature.args.length > 0) {
                    dom.appendChild(createParametersSection(fnSignature.args, fnSignature.currentArgIndex));
                }
                if (fnSignature.documentation) {
                    dom.appendChild(createDocumentationSection(fnSignature.documentation));
                }
                const { mount, destroy } = createTooltipPositioningHandlers(view);
                
                return { 
                    dom,
                    mount,
                    destroy
                };
            }
        };
    }

    const tooltipExtension = hoverTooltip((view, pos) => {
        return docTooltip(view, pos);
    });
    // Create a stable compartment for the editable configuration
    const editableCompartment = useMemo(() => new Compartment(), []);

    // Memoize the getCursorCoords function to avoid unnecessary re-renders
    const getCursorCoords = React.useCallback(() => {
        return viewRef.current?.coordsAtPos(viewRef.current.state.selection.main.head) || null;
    }, []);

    // Helper pane state management with conditional fixed placement for toolbar toggle in PROMPT mode
    const { helperPaneState, setHelperPaneState, handleManualToggle, handleKeyboardToggle } = useHelperPane(
        {
            editorRef,
            toggleButtonRef: helperPaneToggleButtonRef,
            helperPaneWidth: HELPER_PANE_WIDTH,
            containerRef: props.containerRef,
            onStateChange: props.onHelperPaneStateChange,
            customManualToggle: props.inputMode === InputMode.PROMPT && props.isInExpandedMode ? (setHelperPaneState) => {
                if (!editorRef?.current) return;

                setHelperPaneState(prev => {
                    if (prev.isOpen) return { ...prev, isOpen: false };
                    const scrollTop = editorRef.current!.scrollTop || 0;
                    return { isOpen: true, top: scrollTop, left: 10 };
                });
            } : undefined
        },
        getCursorCoords
    );

    const needTokenRefetchListner = buildNeedTokenRefetchListner(() => {
        setIsTokenUpdateScheduled(true);
    });

    const isModulePrefix = (textBeforeCursor: string) =>
        configuration.supportsModulePrefix() && endsWithModulePrefix(textBeforeCursor);

    // Where the helper pane would have opened for the `module:` just typed, until the next edit.
    const modulePrefixCursorRef = useRef<CursorInfo | null>(null);

    const handleChangeListner = buildOnChangeListner((newValue, cursor) => {
        completionsFetchScheduledRef.current = true;
        props.onChange(configuration.deserializeValue(newValue), cursor.position.to);
        const textBeforeCursor = newValue.slice(0, cursor.position.to);
        const lastNonSpaceChar = textBeforeCursor.trimEnd().slice(-1);
        // `module:` is answered by the completion popup; the helper pane would cover it.
        const isModulePrefixTyped = lastNonSpaceChar === ':' && isModulePrefix(textBeforeCursor);
        modulePrefixCursorRef.current = isModulePrefixTyped ? cursor : null;
        const isTrigger = lastNonSpaceChar === '+' || (lastNonSpaceChar === ':' && !isModulePrefixTyped);
        const isRangeSelection = cursor.position.to !== cursor.position.from;

        if (newValue === '' || isTrigger || isRangeSelection) {
            setHelperPaneState({ isOpen: true, top: cursor.top, left: cursor.left, isFlipped: cursor.isFlipped });
        } else {
            setHelperPaneState({ isOpen: false, top: 0, left: 0 });
        }
    }, props.containerRef);

    const handleFocusListner = buildOnFocusListner((cursor: CursorInfo) => {
        setHelperPaneState({ isOpen: true, top: cursor.top, left: cursor.left, isFlipped: cursor.isFlipped });
    }, props.containerRef);

    const handleSelectionChange = buildOnSelectionChange((cursor: CursorInfo) => {
        setHelperPaneState({ isOpen: true, top: cursor.top, left: cursor.left, isFlipped: cursor.isFlipped });
    }, props.containerRef);

    const handleFocusOutListner = buildOnFocusOutListner(() => {
        setIsTokenUpdateScheduled(true);
        props.onBlur?.();
    });

    const waitForStateChange = (): Promise<CompletionItem[]> => {
        return new Promise((resolve) => {
            const checkState = () => {
                if (!completionsFetchScheduledRef.current) {
                    resolve(completionsRef.current);
                } else {
                    requestAnimationFrame(checkState);
                }
            };
            checkState();
        });
    };

    const completionSource = useMemo(() => {
        return buildCompletionSource(waitForStateChange, (docValue, item) =>
            completionAcceptRef.current?.(docValue, item), {
            isModulePrefix,
            // Nothing to list after `module:` (e.g. an unimported module): fall back to the helper pane.
            onNoModuleMembers: () => {
                const cursor = modulePrefixCursorRef.current;
                if (cursor) {
                    setHelperPaneState({ isOpen: true, top: cursor.top, left: cursor.left, isFlipped: cursor.isFlipped });
                }
            }
        });
    }, [props.completions]);

    const helperPaneKeymap = buildHelperPaneKeymap(
        () => helperPaneState.isOpen,
        () => {
            setHelperPaneState(prev => ({ ...prev, isOpen: false }));
        },
        handleKeyboardToggle
    );

    const onHelperItemSelect = async (value: string, options: HelperpaneOnChangeOptions) => {
        if (!viewRef.current) return;
        const view = viewRef.current;

        if (options.closeHelperPane) {
            setHelperPaneState(prev => ({ ...prev, isOpen: false }));
        }

        // Use saved selection if available, otherwise fall back to current selection
        const currentSelection = view.state.selection.main;
        const selection = options?.replaceFullText ? { from: 0, to: view.state.doc.length } : currentSelection;

        const selectionIsOnToken = isSelectionOnToken(currentSelection.from, currentSelection.to, view);
        const newValue = selectionIsOnToken ? value : configuration.getHelperValue(value);

        // Inside a string literal or template of a raw-source doc, the value needs `${}` or
        // concatenation to stay an expression rather than become text. A pick that replaces a
        // chip or the whole document is never wrapped.
        const wrap = selectionIsOnToken || options?.replaceFullText
            ? NO_WRAP
            : configuration.getHelperInsertionWrap(view.state.doc.toString(), selection.from);

        let insertedValue = newValue;
        // Set when the cursor should land on a function's arguments rather than after the insert.
        let argsCursorOffset: number | undefined;

        // HACK: this should be handled properly with completion items template
        // current API response sends an incorrect response
        // if API sends $1,$2.. for the arguments in the template
        // then we can directly handled it without explicitly calling the API
        // and extracting args
        if (newValue.endsWith('()') || newValue.endsWith(')}')) {
            if (!configuration.showChips()) {
                // $1/$2 placeholders are only editable as chips; in plain source they would
                // land as literal text. Leave the call empty, with the cursor inside it when
                // the function takes arguments.
                argsCursorOffset = await getPlainCallCursorOffset(newValue, props.extractArgsFromFunction);
            } else if (props.extractArgsFromFunction) {
                const result = await processFunctionWithArguments(
                    newValue,
                    props.extractArgsFromFunction
                );
                if (result.finalValue !== newValue) {
                    insertedValue = result.finalValue;
                    argsCursorOffset = result.cursorAdjustment;
                }
            }
        }

        const { from, to, insert, cursor } = composeHelperInsertion(selection, wrap, insertedValue, argsCursorOffset);
        view.dispatch({
            changes: { from, to, insert },
            selection: { anchor: cursor }
        });

        if (options.closeHelperPane) {
            setIsTokenUpdateScheduled(true);
        }
    }

    useEffect(() => {
        if (!editorRef.current) return;
        const startState = EditorState.create({
            doc: configuration.serializeValue(normalizedValue ?? ""),
            extensions: [
                ...(configuration.getPlugins()),
                history(),
                keymap.of([
                    ...helperPaneKeymap,
                    // chipCommitKeymap's Enter binding must be tried before list continuation's:
                    // it falls through (returns false) when no chip is active, so list
                    // continuation still runs exactly as before in that case, but when a chip
                    // IS active this stops list continuation from swallowing Enter first and
                    // leaving the chip stuck in edit mode. expressionEditorKeymap's own
                    // defaultKeymap/historyKeymap tail must stay AFTER list continuation, or
                    // its unconditional Enter->insertNewlineAndIndent binding would do the same.
                    ...chipCommitKeymap,
                    ...(props.enableListContinuation ? listContinuationKeymap : []),
                    ...expressionEditorKeymap
                ]),
                autocompletion({
                    override: [completionSource],
                    activateOnTyping: true,
                    closeOnBlur: true,
                    compareCompletions: () => 0
                }),
                tooltips({ position: "absolute" }),
                chipPlugin,
                chipBoundaryClickHandler,
                activeChipSelectionGuard,
                tokenField,
                activeEditableTokenField,
                placeholder(props.placeholder),
                ...(props.ariaLabel ? [EditorView.contentAttributes.of({ "aria-label": props.ariaLabel })] : []),
                chipTheme,
                completionTheme,
                EditorView.lineWrapping,
                editableCompartment.of(EditorView.editable.of(!props.disabled)),
                needTokenRefetchListner,
                handleChangeListner,
                handleFocusListner,
                handleFocusOutListner,
                tooltipExtension,
                handleSelectionChange,
                ...(props.isInExpandedMode || props.hideFxButton
                    ? [EditorView.theme({
                        "&": { height: "100%" },
                        ".cm-scroller": { overflow: "auto", maxHeight: "100%" }
                    })]
                    : props.sx && 'height' in props.sx && props.sx.height
                        ? [EditorView.theme({
                            "&": {
                                height: typeof props.sx.height === 'number' ?
                                    `${props.sx.height}px` :
                                    props.sx.height
                            },
                            ".cm-scroller": { overflow: "auto" }
                        })]
                        : [EditorView.theme({
                            "&": { maxHeight: "150px" },
                            ".cm-scroller": { overflow: "auto", maxHeight: "150px" }
                        })])
            ]
        });
        const view = new EditorView({
            state: startState,
            parent: editorRef.current
        });
        viewRef.current = view;

        // Notify parent component that the editor view is ready
        if (props.onEditorViewReady) {
            props.onEditorViewReady(view);
        }

        return () => {
            view.destroy();
        };
    }, []);

    useEffect(() => {
        if (normalizedValue == null || !viewRef.current) return;
        const serializedValue = configuration.serializeValue(normalizedValue);
        const deserializeValue = configuration.deserializeValue(normalizedValue);
        if (normalizeEditorValue(deserializeValue) !== normalizeEditorValue(normalizedValue)) {
            if (props.onNormalizeValue) {
                props.onNormalizeValue(deserializeValue);
            } else {
                props.onChange(deserializeValue, deserializeValue.length);
            }
            return;
        }
        let cancelled = false;
        let showTextTimer: ReturnType<typeof setTimeout> | undefined;
        const updateEditorState = async () => {
            const currentDoc = viewRef.current!.state.doc.toString();
            const isExternalUpdate = serializedValue !== currentDoc;
            if (!isTokenUpdateScheduled && !isExternalUpdate && !tokensStaleRef.current) {
                setIsValueResolving(false);
                return;
            }
            tokensStaleRef.current = false;

            // A busy language server can hold the tokens back for seconds, the first ones included, which the editor
            // waits for hidden. Once the wait is noticeable it shows the value without chips, and adds them when the
            // tokens arrive, rather than staying blank.
            let shownWithoutChips = false;
            showTextTimer = setTimeout(() => {
                if (cancelled || !viewRef.current) {
                    return;
                }
                if (isExternalUpdate) {
                    // The old chips belong to the old text: they go with it.
                    viewRef.current.dispatch({
                        changes: { from: 0, to: viewRef.current.state.doc.length, insert: serializedValue },
                        effects: [tokensChangeEffect.of({ tokens: [] })],
                        annotations: [SyncDocValueWithPropValue.of(true)]
                    });
                }
                shownWithoutChips = true;
                // Until tokens for the shown text are applied, any later run asks for them, even when this one is
                // cancelled by an edit the value then echoes.
                tokensStaleRef.current = true;
                setIsValueResolving(false);
            }, TOKENS_WAIT_BEFORE_SHOWING_TEXT_MS);

            const startLine = props.targetLineRange?.startLine;
            // Without chips, an empty stream also clears any tokens left from a chip mode.
            const tokenStream = configuration.showChips()
                ? await expressionEditorRpcManager?.getExpressionTokens(
                    deserializeValue,
                    props.fileName,
                    startLine !== undefined ? startLine : undefined
                )
                : [];

            clearTimeout(showTextTimer);
            // Drop stale responses where the value changed mid-await
            if (cancelled) return;
            // Shown early and edited since: these tokens are for the text before the edit, which gets its own once it
            // arrives as the value.
            if (shownWithoutChips && viewRef.current!.state.doc.toString() !== serializedValue) {
                setIsTokenUpdateScheduled(false);
                return;
            }
            tokensStaleRef.current = false;

            const prefixCorrectedTokenStream = tokenStream
                ? correctTokenStreamPositions(
                    tokenStream,
                    serializedValue,
                    configuration.getSerializationPrefix().length,
                    configuration.getSerializationSuffix().length
                )
                : tokenStream;
            setIsTokenUpdateScheduled(false);
            const effects = prefixCorrectedTokenStream ? [tokensChangeEffect.of({
                tokens: prefixCorrectedTokenStream
            })] : [];
            const changes = isExternalUpdate && !shownWithoutChips
                ? { from: 0, to: viewRef.current!.state.doc.length, insert: serializedValue }
                : undefined;
            const annotations = changes ? [SyncDocValueWithPropValue.of(true)] : [];

            viewRef.current!.dispatch({
                ...(effects.length > 0 && { effects }),
                ...(changes && { changes }),
                ...(annotations.length > 0 && { annotations }),
            });
            setIsValueResolving(false);
        };
        updateEditorState();
        return () => {
            cancelled = true;
            clearTimeout(showTextTimer);
        };
    }, [normalizedValue, props.fileName, props.targetLineRange?.startLine, isTokenUpdateScheduled]);

    useEffect(() => {
        completionsRef.current = props.completions;
        completionsFetchScheduledRef.current = false;
    }, [props.completions]);

    // Update editor editable state when disabled prop changes
    useEffect(() => {
        if (!viewRef.current) return;
        viewRef.current.dispatch({
            effects: editableCompartment.reconfigure(EditorView.editable.of(!props.disabled))
        });
    }, [props.disabled, editableCompartment]);

    // Handle click outside and escape key for helper pane
    useHelperPaneClickOutside({
        enabled: helperPaneState.isOpen,
        refs: {
            editor: editorRef,
            helperPane: helperPaneRef,
            toggleButton: helperPaneToggleButtonRef,
            toolbar: props.toolbarRef
        },
        onClickOutside: () => {
            setHelperPaneState(prev => ({ ...prev, isOpen: false }));
            viewRef.current?.dom.blur();
        },
        onEscapeKey: () => {
            setHelperPaneState(prev => ({ ...prev, isOpen: false }));
        }
    });

    const showToggle = props.showHelperPaneToggle !== false && props.isExpandedVersion;

    return (
        <>
            {showToggle && configuration.getIsToggleHelperAvailable() && (
                <HelperPaneToggleButton
                    ref={helperPaneToggleButtonRef}
                    isOpen={helperPaneState.isOpen}
                    onClick={handleManualToggle}
                    title="Toggle Helper Panel (Ctrl+/ or Cmd+/)"
                />
            )}
            <ChipEditorContainer ref={fieldContainerRef} style={{
                position: 'relative',
                ...props.sx,
                ...(props.isInExpandedMode || props.hideFxButton ? { height: '100%' } : props.sx && 'height' in props.sx ? {} : { height: 'auto' })
            }}>
                {!props.isInExpandedMode && !props.hideFxButton && configuration.getAdornment()({ onClick: () => { } })}
                <div style={{
                    position: 'relative',
                    width: '100%',
                    minHeight: `${CHIP_EXPRESSION_EDITOR_HEIGHT}px`,
                    ...(props.isInExpandedMode || props.hideFxButton || (props.sx && 'height' in props.sx) ? { height: '100%' } : {})
                }}>
                    <div ref={editorRef} style={{
                        border: '1px solid var(--vscode-dropdown-border)',
                        width: '100%',
                        height: '100%',
                        visibility: isValueResolving ? 'hidden' : 'visible'
                    }} />
                    {helperPaneState.isOpen && configuration.showHelperPane() &&
                        <HelperPane
                            ref={helperPaneRef}
                            top={helperPaneState.top}
                            left={helperPaneState.left}
                            isFlipped={helperPaneState.isFlipped}
                            getHelperPane={props.getHelperPane}
                            value={normalizedValue}
                            onChange={onHelperItemSelect}
                        />
                    }
                    {/* Expand stays available when disabled; helper toggle is editing-only. */}
                    {(props.onOpenExpandedMode || !props.disabled) && (
                        <FloatingButtonContainer>
                            {!props.disabled && !props.isExpandedVersion && configuration.getIsToggleHelperAvailable() &&
                                <FloatingToggleButton
                                    ref={helperPaneToggleButtonRef}
                                    onClick={handleManualToggle}
                                    title={helperPaneState.isOpen ? "Close Helper Panel" : "Open Helper Panel"}
                                >
                                    {helperPaneState.isOpen ? <CloseHelperIcon /> : <OpenHelperIcon />}
                                </FloatingToggleButton>}
                            {props.onOpenExpandedMode && (
                                <FloatingToggleButton onClick={props.onOpenExpandedMode} title={props.isInExpandedMode ? "Minimize Editor" : "Expand Editor"}>
                                    {props.isInExpandedMode ? <MinimizeIcon /> : <ExpandIcon />}
                                </FloatingToggleButton>
                            )}
                        </FloatingButtonContainer>
                    )}
                </div>
            </ChipEditorContainer>
        </>

    );
}
