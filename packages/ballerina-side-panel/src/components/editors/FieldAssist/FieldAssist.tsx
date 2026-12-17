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

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { once } from "lodash";
import { AssistFlowChange, ExpressionAssistAction, ExpressionAssistMode, ExpressionAssistResponse, FormAssistQuestion, looksLikeCredential, shouldWithhold } from "@wso2/ballerina-core";
import { Icon } from "@wso2/ui-toolkit";
import { S } from "./styles";
import { AssistShell } from "./AssistShell";
import { ValueDiff } from "./ChangeReview";
import { DeclinedCard, EXPLAINED, HandoffCard, NOT_DONE, QuestionCard, STOPPED, compileFailure, handOffNote, markedTurns, questionReply, threadRequest } from "./Handoff";

export interface FieldAssistInput {
    requestId: string;
    mode: ExpressionAssistMode;
    instruction?: string;
    value: string;
    diagnostics?: string[];
    valueWithheld?: boolean;
    // The user's earlier requests in this thread, oldest first.
    earlier?: string[];
    // Copilot's reply to each of `earlier`, by index.
    replies?: string[];
    // The question Copilot asked last, which `instruction` answers.
    asked?: string;
}

export type AssistExpression = (input: FieldAssistInput) => Promise<ExpressionAssistResponse>;

export interface Proposal extends ExpressionAssistResponse {
    expression: string;
}

export interface AssistState {
    history: string[];
    // Copilot's reply to each turn in `history`, by index.
    replies?: string[];
    loading: boolean;
    proposal?: Proposal;
    error?: string;
    // An answer about the field that changes nothing.
    reply?: string;
    // The last request left the field's value out because it looked like a secret.
    withheld?: boolean;
    // The request needs code outside the form, which the main Copilot can add.
    handoff?: AssistFlowChange;
    // No value compiled; the main Copilot can take the request on with these errors.
    failed?: string[];
    // A question back to the user; an answer is the next request.
    question?: FormAssistQuestion;
    // Why Copilot did not do the request.
    declined?: string;
}

// Lets the field's own toolbar open the helper without threading props through every editor variant.
export const FieldAssistContext = createContext<{ open: (from?: HTMLElement, draft?: string) => void; isOpen: boolean; fix?: (errors: string[]) => void } | undefined>(undefined);

/** Asks Copilot to fix the errors of a field, from the banner that shows them. */
export function FixButton({ onClick }: { onClick: () => void }) {
    return (
        <S.FixButton type="button" title="Fix with Copilot" onClick={onClick}>
            <Icon name="wand-magic-sparkles-solid" sx={{ width: "12px", height: "12px" }} iconSx={{ fontSize: "12px" }} />
            Fix
        </S.FixButton>
    );
}

export function AssistButton({ disabled }: { disabled?: boolean }) {
    const assist = useContext(FieldAssistContext);
    if (!assist || disabled) {
        return null;
    }
    return (
        <S.FieldButton
            type="button"
            title="Fill this field with Copilot"
            aria-label="Fill this field with Copilot"
            aria-pressed={assist.isOpen}
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => assist.open(event.currentTarget)}
        >
            <Icon name="bi-ai-chat" sx={{ width: "15px", height: "15px" }} iconSx={{ fontSize: "15px" }} />
        </S.FieldButton>
    );
}

export const newRequestId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

// The running request: a new one or unmounting aborts it.
export function usePendingRequest(abort?: (requestId: string) => void) {
    const pending = useRef<string>();
    const cancel = () => {
        if (pending.current) {
            abort?.(pending.current);
            pending.current = undefined;
        }
    };
    useEffect(() => cancel, []);
    const start = () => {
        cancel();
        pending.current = newRequestId();
        return pending.current;
    };
    return { pending, cancel, start };
}

// Resolves to what removes the created items again, where the host can remove them.
export type RunAssistActions = (actions: ExpressionAssistAction[], fieldValue: string) => Promise<void | (() => Promise<void>)>;

/** A value Config.toml can hold as written: a string, a plain number or a boolean. Any other expression stays in source. */
export const configLiteral = (value: string) => /^(-?\d+(\.\d+)?|"(?:[^"\\]|\\.)*"|true|false)$/.test(value.trim());

/** Carries out what a Copilot value needs outside its field before it lands, e.g. declaring the configurable it names. */
export async function runValueActions(run: RunAssistActions | undefined, actions: ExpressionAssistAction[] | undefined, fieldValue: string): Promise<void | (() => Promise<void>)> {
    if (!actions?.length) {
        return;
    }
    if (!run) {
        throw new Error("This form can't create configurables yet. Add one from the Data Browser.");
    }
    return run(actions, fieldValue);
}

/** An item a Copilot value created outside its field, e.g. a configurable, with whether Config.toml holds its value. */
export interface CreatedItem {
    name: string;
    valued: boolean;
    remove: () => Promise<void>;
}

/** Carries out the value's actions one at a time, so each item they create can be removed on its own. */
export async function createForValue(run: RunAssistActions | undefined, actions: ExpressionAssistAction[] | undefined, fieldValue: string): Promise<CreatedItem[]> {
    const items: CreatedItem[] = [];
    for (const action of actions ?? []) {
        const remove = await runValueActions(run, [action], fieldValue);
        // Once only: a later turn may drop it, and the item's name may then be taken by another.
        remove && items.push({ name: action.name, valued: !!action.useFieldValue && configLiteral(fieldValue), remove: once(remove) });
    }
    return items;
}

/** Removes the items one after another: each edits config.bal. */
export async function removeItems(items: CreatedItem[]): Promise<void> {
    for (const item of items) {
        await item.remove();
    }
}

const names = (expression: string, name: string) =>
    new RegExp(`(?<![\\w'])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`).test(expression);

/** Removes the items `expression` no longer names, except those whose value Config.toml holds; resolves to the rest. */
export async function dropReplaced(items: CreatedItem[], expression: string): Promise<CreatedItem[]> {
    const kept = items.filter((item) => item.valued || names(expression, item.name));
    await removeItems(items.filter((item) => !kept.includes(item)));
    return kept;
}

/** What a field's review created across its turns: the earlier items its value still needs, then this turn's. */
export async function withCreated(earlier: CreatedItem[] | undefined, made: CreatedItem[], expression: string): Promise<CreatedItem[]> {
    return [...await dropReplaced(earlier ?? [], expression), ...made];
}

// Where a field's thread is kept beyond the editor, so a remount, e.g. on a mode switch, keeps it.
export interface FieldThread {
    history: string[];
    // Turns in `history` that changed nothing, by index, with the mark the next request carries.
    marks: Map<number, string>;
    replies?: string[];
    keep: (history: string[], replies?: string[]) => void;
}

interface UseFieldAssistProps {
    assist?: AssistExpression;
    thread?: FieldThread;
    abort?: (requestId: string) => void;
    getValue: () => string;
    // The field's name suggests it holds a secret, so any literal in it is withheld.
    sensitive?: boolean;
    // Takes over a request that also needs other fields: the thread so far, newest last, and the unapplied suggestion.
    handOff?: (messages: string[], pending?: string) => void;
    // Writes a suggestion into the field and opens its review card; without it, a suggestion waits for Replace.
    review?: (proposal: Proposal, request: string) => void | Promise<void>;
    // Hands a request to the main Copilot with notes it reads but the user does not see; without it, a failure stays an error.
    continueInChat?: (request: string, context: string) => void;
}

const FIX_REQUEST = "Fix the error";
// The model's note describes a change, so it would contradict this; the message stands alone.
export const noChange = (subject: "value" | "form") => `No change needed. The ${subject} already does what you asked.`;
export const SECRET_IN_PROMPT = "This looks like a key or password, so it wasn't sent. Remove it and try again.";
// How the next request marks a turn; one that proposed a value gets no mark.
const turnMark = (response: ExpressionAssistResponse, unchanged: boolean): string | undefined =>
    response.explanation ? EXPLAINED : response.expression && !unchanged ? undefined : NOT_DONE;

// What the thread showed for a turn, as the next request reads Copilot's reply.
function fieldReply(response: ExpressionAssistResponse, unchanged: boolean): string | undefined {
    if (response.question) {
        return questionReply(response.question);
    }
    if (unchanged) {
        return noChange("value");
    }
    if (response.expression) {
        return response.note || "Changed the value.";
    }
    return response.explanation ?? response.flowChange?.reason ?? response.error;
}

export const hasAnswer = ({ proposal, question, error, handoff, failed }: AssistState) => !!(proposal || question || error || handoff || failed);

// A card opened on a finished turn shows the reply it got; a turn that ends while it is open shows its own result.
const latestReply = (state: AssistState, openedAt: number) => {
    const answered = hasAnswer(state) || state.declined !== undefined;
    return state.reply ?? (answered || state.history.length !== openedAt ? undefined : state.replies?.[openedAt - 1]);
};

// The thread stays, so a follow-up reads against the requests before it.
const idle = ({ history, replies }: AssistState): AssistState => ({ history, replies, loading: false });

export const withReply = (replies: string[] = [], index: number, text?: string) => {
    const next = [...replies];
    next[index] = text ?? "";
    return next;
};

export function useFieldAssist({ assist, thread, abort, getValue, sensitive = false, handOff, review, continueInChat }: UseFieldAssistProps) {
    const [open, setOpen] = useState(false);
    const [state, setState] = useState<AssistState>(() => ({ history: thread?.history ?? [], replies: thread?.replies, loading: false }));
    useEffect(() => thread?.keep(state.history, state.replies), [state.history, state.replies]);
    const marks = useRef(thread?.marks ?? new Map<number, string>());
    const { pending, cancel, start } = usePendingRequest(abort);

    // A request only the main Copilot can carry out: code outside the form, or a value that never compiled.
    const sentOutside = (response: ExpressionAssistResponse, unchanged: boolean) => {
        // A value that comes with a hand-off lands for review, and its review card carries the hand-off.
        const withValue = !!response.expression && !unchanged;
        if (!continueInChat || withValue || !(response.flowChange || response.errors?.length)) {
            return false;
        }
        setState((prev) => ({ ...prev, loading: false, handoff: response.flowChange, failed: response.flowChange ? undefined : response.errors }));
        return true;
    };

    // A suggestion over a withheld value waits for Replace instead of landing at once: the review card would show that value.
    const sentToReview = (response: ExpressionAssistResponse, unchanged: boolean, withheld: boolean, asked?: string) => {
        if (!review || !response.expression || unchanged || withheld) {
            return false;
        }
        setState(idle);
        // A value that can't land, e.g. a configurable this form can't create, keeps the thread open with the reason.
        Promise.resolve(review(response as Proposal, asked ?? "")).catch((error: Error) => setState((prev) => ({ ...prev, error: error.message })));
        return true;
    };

    // Marks the turn for the next request when it changed nothing; true when the value came back as it was.
    const endTurn = (asked: string | undefined, response: ExpressionAssistResponse, value: string) => {
        const unchanged = !!response.expression && response.expression.trim() === value.trim() && !response.actions?.length;
        const mark = turnMark(response, unchanged);
        if (asked && mark) {
            marks.current.set(state.history.length, mark);
        }
        return unchanged;
    };

    const run = async (mode: ExpressionAssistMode, instruction?: string, diagnostics?: string[]) => {
        if (!assist) {
            return;
        }
        const requestId = start();
        // Each prompt refines the latest suggestion, not the saved value.
        const value = state.proposal?.expression ?? getValue();
        const withheld = shouldWithhold(value, sensitive);
        const asked = instruction ?? (mode === "fix" ? FIX_REQUEST : undefined);
        setState((prev) => ({
            history: asked ? [...prev.history, asked] : prev.history,
            replies: prev.replies,
            loading: true,
            proposal: prev.proposal,
            withheld,
        }));
        const replies = state.history.map((_, index) => state.replies?.[index] ?? "");
        const turns = { earlier: state.history.length ? markedTurns(state.history, marks.current) : undefined, replies, asked: state.question?.text };
        // Diagnostics can quote the value, so they stay behind with it.
        const request = withheld
            ? { requestId, mode, instruction, value: "", valueWithheld: true, ...turns }
            : { requestId, mode, instruction, value, diagnostics, ...turns };
        const response = await assist(request)
            .catch((error: Error): ExpressionAssistResponse => ({ error: error.message }));
        if (pending.current !== requestId) {
            return;
        }
        pending.current = undefined;
        const unchanged = endTurn(asked, response, value);
        if (asked) {
            setState((prev) => ({ ...prev, replies: withReply(prev.replies, state.history.length, fieldReply(response, unchanged)) }));
        }
        if (response.editsOtherFields && asked && handOff) {
            setState((prev) => ({ ...prev, loading: false }));
            handOff([...state.history, asked], state.proposal?.expression);
            return;
        }
        const answer = response.question ? { question: response.question }
            : response.explanation ? { reply: response.explanation }
            : response.declined ? { declined: response.error ?? "" } : undefined;
        if (answer) {
            setState((prev) => ({ ...prev, loading: false, ...answer, error: undefined }));
            return;
        }
        if (sentOutside(response, unchanged)) {
            return;
        }
        if (sentToReview(response, unchanged, withheld, asked)) {
            return;
        }
        setState((prev) => ({
            ...prev,
            loading: false,
            reply: undefined,
            proposal: response.expression && !unchanged ? (response as Proposal) : prev.proposal,
            error: unchanged ? noChange("value")
                : response.expression ? undefined : response.error ?? "No suggestion. Try describing it differently.",
        }));
    };

    // Returns false when the prompt was held back, so the caller keeps it for editing.
    const submit = (instruction: string): boolean => {
        if (looksLikeCredential(instruction)) {
            setState((prev) => ({ ...prev, error: SECRET_IN_PROMPT }));
            return false;
        }
        run(getValue().trim() || state.proposal ? "refine" : "generate", instruction);
        return true;
    };

    const close = () => {
        cancel();
        setOpen(false);
        setState(idle);
    };

    // The next request goes without the earlier ones; the value and any change under review stay.
    const clear = () => {
        cancel();
        marks.current.clear();
        setState({ history: [], loading: false });
    };

    const toChat = () => {
        const { handoff, failed, declined, history } = state;
        if (handoff) {
            continueInChat?.(handoff.request, handOffNote(history, `It goes beyond the field because: ${handoff.reason}`));
        } else if (failed) {
            continueInChat?.(threadRequest(history), compileFailure(failed));
        } else if (declined) {
            continueInChat?.(threadRequest(history), handOffNote(history, `The field could not do this because: ${declined}`));
        }
    };

    return {
        available: !!assist,
        open,
        state,
        toggle: () => (open ? close() : setOpen(true)),
        close,
        clear,
        submit,
        fix: (diagnostics: string[]) => {
            setOpen(true);
            run("fix", undefined, diagnostics);
        },
        fail: (error: string) => setState((prev) => ({ ...prev, error })),
        stop: () => {
            marks.current.set(state.history.length - 1, NOT_DONE);
            cancel();
            setState((prev) => ({ ...prev, loading: false, error: STOPPED, replies: withReply(prev.replies, prev.history.length - 1, STOPPED) }));
        },
        canContinue: !!continueInChat,
        toChat,
        dismissOutside: () => setState((prev) => ({ ...prev, handoff: undefined, failed: undefined, declined: undefined })),
    };
}

export interface FieldAssistPanelProps {
    assist: ReturnType<typeof useFieldAssist>;
    value: string;
    // May create things outside the field first (see `actions`); a rejection keeps the panel open with the error.
    onApply: (proposal: Proposal) => void | Promise<void>;
    // How the field shows a value, e.g. a text field drops the string template around it.
    display?: (expression: string) => string;
    // The field's current errors; while there are any, the first starter fixes them.
    currentErrors?: () => string[];
}

export function FieldAssistPanel({ assist, value, onApply, display = (expression) => expression, currentErrors }: FieldAssistPanelProps) {
    const { state } = assist;
    const { proposal } = state;
    const [openedAt] = useState(state.history.length);
    const editing = !!value.trim();
    const errors = editing ? currentErrors?.() ?? [] : [];
    const starters = errors.length ? [FIX_REQUEST] : [];
    const runStarter = () => {
        assist.fix(errors);
        return true;
    };
    const apply = async () => {
        if (!proposal) {
            return;
        }
        try {
            await onApply(proposal);
            assist.close();
        } catch (error) {
            assist.fail(error instanceof Error ? error.message : "Couldn't apply the suggestion.");
        }
    };
    // A value the field can't show as text switches it to Expression mode, so both sides compare as expressions.
    const after = proposal ? display(proposal.expression) : "";
    const before = proposal && after !== proposal.expression ? display(value) : value;
    const placeholder = state.question ? "Or type an answer"
        : proposal ? "Ask for a change"
        : editing ? "Describe the change you want" : "Describe what you need";

    return (
        <AssistShell
            history={state.history}
            replies={state.replies}
            loadingLabel={state.loading ? "Working…" : undefined}
            error={state.error}
            withheld={state.withheld}
            placeholder={placeholder}
            onSubmit={assist.submit}
            onStop={assist.stop}
            onClose={assist.close}
            onClear={assist.clear}
            proposal={proposal ?? state.handoff}
            onAccept={apply}
            headless
            starters={starters}
            onStarter={runStarter}
            reply={latestReply(state, openedAt)}
        >
            {proposal && (
                <S.Proposal>
                    <S.Diff>
                        <ValueDiff before={before} after={after} />
                    </S.Diff>
                    {proposal.actions?.map((action) => (
                        <S.Note key={action.name}>{describeAction(action, value)}</S.Note>
                    ))}
                    {proposal.note && <S.Note>{proposal.note}</S.Note>}
                    <S.Actions>
                        <S.Primary type="button" onClick={apply}>
                            {editing ? "Replace" : "Insert"}
                            <S.Key>Tab</S.Key>
                        </S.Primary>
                        <S.Secondary type="button" onClick={assist.close}>
                            Discard
                            <S.Key>Esc</S.Key>
                        </S.Secondary>
                    </S.Actions>
                </S.Proposal>
            )}
            {state.question && <QuestionCard question={state.question} onAnswer={assist.submit} />}
            {state.declined && <DeclinedCard reason={state.declined} onContinue={assist.canContinue ? assist.toChat : undefined} onDismiss={assist.dismissOutside} />}
            {state.handoff && <HandoffCard flowChange={state.handoff} onContinue={assist.toChat} onDismiss={assist.dismissOutside} />}
            {state.failed && <DeclinedCard reason="Copilot found no valid value for this field." onContinue={assist.toChat} onDismiss={assist.dismissOutside} />}
        </AssistShell>
    );
}

/** The review card's note for a landed suggestion: what it created outside the field, then the model's note. */
export const reviewNote = (proposal: Proposal, value: string) =>
    [...(proposal.actions ?? []).map((action) => describeAction(action, value)), proposal.note].filter(Boolean).join(" ") || undefined;

function describeAction(action: ExpressionAssistAction, value: string): string {
    const moves = action.useFieldValue && configLiteral(value) ? ", holding the current value" : "";
    return `Creates the configurable ${action.name} (${action.type})${moves}.`;
}
