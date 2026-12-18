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

import React, { useEffect, useState } from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { ExpressionAssistResponse } from "@wso2/ballerina-core";
import {
    AssistButton,
    AssistExpression,
    CreatedItem,
    FieldAssistInput,
    FieldAssistPanel,
    FieldThread,
    createForValue,
    dropReplaced,
    removeItems,
    useFieldAssist,
} from "../components/editors/FieldAssist/FieldAssist";
import { DialogFieldAssist, useFieldThread } from "../components/editors/FieldAssist/StructuredFieldAssist";
import { FormAssist, FormAssistDescription, changesOf, keepUnsavedEdits } from "../components/editors/FieldAssist/FormAssist";
import { AppliedMark, AssistFieldTree, AssistHeaderButton, AssistHostProvider, AssistHostValue, FormController, RecordFieldChange, markUndone, recordMarkKey, useAssistHost } from "../components/editors/FieldAssist/AssistHost";
import { AssistMark } from "../components/editors/FieldAssist/AssistMark";
import { FormExpressionEditorProps, FormField } from "../components/Form/types";
import { AssistShell } from "../components/editors/FieldAssist/AssistShell";
import { AssistSlot } from "../components/editors/FieldAssist/AssistSlot";
import { renderWithForm } from "./formHarness";

interface HarnessProps {
    initial: string;
    assist: AssistExpression;
    abort?: (id: string) => void;
    sensitive?: boolean;
    onApply?: (expression: string) => void | Promise<void>;
    thread?: FieldThread;
    review?: Parameters<typeof useFieldAssist>[0]["review"];
    continueInChat?: Parameters<typeof useFieldAssist>[0]["continueInChat"];
}

function Harness({ initial, assist, abort, sensitive, onApply, thread, review, continueInChat }: HarnessProps) {
    const [value, setValue] = useState(initial);
    const fieldAssist = useFieldAssist({ assist, thread, abort, getValue: () => value, sensitive, review, continueInChat });
    return (
        <>
            <output data-testid="value">{value}</output>
            <button onClick={fieldAssist.toggle}>open</button>
            <button onClick={() => fieldAssist.fix(["incompatible types"])}>fix</button>
            {fieldAssist.open && (
                <FieldAssistPanel
                    assist={fieldAssist}
                    value={value}
                    onApply={async (p) => {
                        await onApply?.(p.expression);
                        setValue(p.expression);
                    }}
                />
            )}
        </>
    );
}

const promptBox = () => screen.getByRole("textbox");

// Copilot's responses, one per request; the last one repeats.
const answers = (...responses: ExpressionAssistResponse[]) =>
    responses.reduce((mock, response, index) => (index === responses.length - 1 ? mock.mockResolvedValue(response) : mock.mockResolvedValueOnce(response)), jest.fn());

function start(assist: AssistExpression, props: Partial<HarnessProps> = {}) {
    const view = render(<Harness initial="" assist={assist} {...props} />);
    fireEvent.click(screen.getByText("open"));
    return view;
}

async function ask(text: string) {
    fireEvent.change(promptBox(), { target: { value: text } });
    await act(async () => {
        fireEvent.keyDown(promptBox(), { key: "Enter" });
    });
}

describe("FieldAssist", () => {
    it("writes a value for an empty field and inserts it with Tab", async () => {
        const assist = answers({ expression: "0.08d * total", note: "Adds tax" });
        start(assist);
        await ask("8% tax on the total");

        expect(assist).toHaveBeenCalledWith(expect.objectContaining({ mode: "generate", value: "", instruction: "8% tax on the total" }));
        expect(await screen.findByText("Insert")).toBeTruthy();
        expect(screen.getByText("Adds tax")).toBeTruthy();

        await act(async () => {
            fireEvent.keyDown(promptBox(), { key: "Tab" });
        });
        expect(screen.getByTestId("value").textContent).toBe("0.08d * total");
        expect(screen.queryByRole("textbox")).toBeNull();
    });

    it("keeps the suggestion on Shift+Tab and while a refine runs", async () => {
        let finish: (response: ExpressionAssistResponse) => void = () => undefined;
        const assist = jest.fn()
            .mockResolvedValueOnce({ expression: "total" })
            .mockReturnValueOnce(new Promise<ExpressionAssistResponse>((resolve) => { finish = resolve; }));
        start(assist);
        await ask("the total");
        await screen.findByText("Insert");

        fireEvent.keyDown(promptBox(), { key: "Tab", shiftKey: true });
        expect(screen.getByTestId("value").textContent).toBe("");

        await ask("add tax");
        fireEvent.keyDown(promptBox(), { key: "Tab" });
        expect(screen.getByTestId("value").textContent).toBe("");
        await act(async () => finish({ expression: "total * 1.08d" }));
        await act(async () => {
            fireEvent.keyDown(promptBox(), { key: "Tab" });
        });
        expect(screen.getByTestId("value").textContent).toBe("total * 1.08d");
    });

    it("refines the latest suggestion rather than the saved value", async () => {
        const assist = jest.fn(async (input: FieldAssistInput): Promise<ExpressionAssistResponse> =>
            ({ expression: `${input.value}.trim()` }));
        start(assist, { initial: "name" });
        await ask("trim it");
        await screen.findByText("Replace");
        await ask("again");

        expect(assist.mock.calls.map(([input]) => [input.mode, input.value])).toEqual([
            ["refine", "name"],
            ["refine", "name.trim()"],
        ]);
    });

    it("fixes with the field's errors and shows the reason when no value works", async () => {
        const assist = answers({ error: "The type has no status field." });
        render(<Harness initial="request.message" assist={assist} />);

        await act(async () => {
            fireEvent.click(screen.getByText("fix"));
        });

        expect(assist).toHaveBeenCalledWith(expect.objectContaining({ mode: "fix", diagnostics: ["incompatible types"] }));
        expect(await screen.findByRole("alert")).toHaveProperty("textContent", "The type has no status field.");
        expect(screen.queryByText("Replace")).toBeNull();
    });

    it("stops the pending request with Escape and keeps the thread open, as the form does", async () => {
        let requestId = "";
        const assist = jest.fn((input: FieldAssistInput) => {
            requestId = input.requestId;
            return new Promise<ExpressionAssistResponse>(() => undefined);
        });
        const abort = jest.fn();
        start(assist, { abort });
        await ask("anything");
        fireEvent.keyDown(promptBox(), { key: "Escape" });

        await waitFor(() => expect(abort).toHaveBeenCalledWith(requestId));
        expect(screen.getByRole("alert")).toHaveProperty("textContent", "Stopped. Nothing changed.");
        expect(screen.getByText("anything")).toBeTruthy();
    });

    it("sends the thread's earlier requests and replies, and shows a question's answers", async () => {
        const assist = answers({ question: { text: "Which total?", options: ["subtotal", "grandTotal"] } }, { expression: "0.08d * grandTotal" });
        start(assist);
        await ask("8% tax on the total");
        await act(async () => {
            fireEvent.click(await screen.findByText("grandTotal"));
        });

        expect(assist).toHaveBeenLastCalledWith(expect.objectContaining({
            instruction: "grandTotal", earlier: ["8% tax on the total (not done)"], replies: ["Which total? (subtotal, grandTotal)"], asked: "Which total?",
        }));
        expect(await screen.findByText("Insert")).toBeTruthy();
    });

    it("keeps the thread when the field's editor remounts, e.g. on a mode switch", async () => {
        const kept = new Map<string, string[]>();
        const marks = new Map<number, string>();
        const thread = (): FieldThread => ({ history: kept.get("total") ?? [], marks, keep: (history) => { kept.set("total", history); } });
        const assist = answers({ expression: "subtotal * 1.08d" });
        const first = start(assist, { thread: thread() });
        await ask("8% tax on the subtotal");
        first.unmount();

        start(assist, { thread: thread() });
        await ask("round it to 2 places");

        expect(assist).toHaveBeenLastCalledWith(expect.objectContaining({ earlier: ["8% tax on the subtotal"] }));
    });

    it("marks a request that changed nothing, so the next one does not read it as applied", async () => {
        const assist = answers({ error: "This took too long. Try again." }, { expression: "subtotal * 1.08d" });
        start(assist);
        await ask("8% tax on the subtotal");
        await ask("8% tax on the subtotal");

        expect(assist).toHaveBeenLastCalledWith(expect.objectContaining({ earlier: ["8% tax on the subtotal (not done)"] }));
    });

    it("lands a value that comes with a hand-off for review, carrying the hand-off", async () => {
        const flowChange = { reason: "Sending the email needs a new node.", request: "Add an email node that sends the confirmation to confirmTo." };
        const review = jest.fn();
        start(answers({ expression: "booking.lead.email", flowChange }), { review, continueInChat: jest.fn() });
        await ask("email the booking confirmation to the guest");

        expect(review).toHaveBeenCalledWith(expect.objectContaining({ expression: "booking.lead.email", flowChange }), "email the booking confirmation to the guest");
        expect(screen.queryByText("Changes Required Outside This Form")).toBeNull();
    });

    it("lands a value that creates a configurable for review, and keeps the thread open with the reason when it can't land", async () => {
        const review = jest.fn().mockRejectedValueOnce(new Error("This form can't create configurables yet."));
        start(answers({ expression: "apiKey", actions: [{ kind: "createConfigurable", name: "apiKey", type: "string", documentation: "" }] }), { initial: '"abc"', review });
        await ask("move it to a configurable");

        expect(review).toHaveBeenCalledWith(expect.objectContaining({ expression: "apiKey" }), "move it to a configurable");
        expect(await screen.findByText("This form can't create configurables yet.")).toBeTruthy();
    });

    it("clears the thread, so the next request goes without the earlier ones", async () => {
        const assist = answers({ explanation: "It adds tax." });
        start(assist, { initial: "subtotal" });
        await ask("what does this do");
        fireEvent.click(screen.getByRole("button", { name: "Clear chat" }));

        expect(screen.queryByText("what does this do")).toBeNull();
        await ask("round it");
        expect(assist).toHaveBeenLastCalledWith(expect.objectContaining({ instruction: "round it", earlier: undefined }));
    });

    it("shows a decline as its own card", async () => {
        start(answers({ error: "That is not about this value.", declined: true }));
        await ask("what's the weather");

        expect(await screen.findByText("Request Not Applied")).toBeTruthy();
        expect(screen.getByText("That is not about this value.")).toBeTruthy();
        expect(screen.getByText(/^No fields changed\./)).toBeTruthy();
    });

    it("withholds a secret from the request and says so", async () => {
        const assist = answers({ expression: "anthropicApiKey", actions: [{ kind: "createConfigurable", name: "anthropicApiKey", type: "string", useFieldValue: true }] });
        start(assist, { initial: "\"my-secret\"", sensitive: true });
        await ask("make this a configurable");

        expect(assist).toHaveBeenCalledWith(expect.objectContaining({ value: "", valueWithheld: true }));
        expect(JSON.stringify(assist.mock.calls)).not.toContain("my-secret");
        expect(screen.getByText(/wasn't sent to Copilot/)).toBeTruthy();
        expect(await screen.findByText(/Creates the configurable anthropicApiKey \(string\), holding the current value/)).toBeTruthy();
    });

    it("holds back a prompt that contains a key", async () => {
        const assist = jest.fn();
        start(assist);
        await ask("use sk-ant-api03-abcdefghijklmnopqrstuv as the value");

        expect(assist).not.toHaveBeenCalled();
        expect(screen.getByRole("alert").textContent).toMatch(/wasn't sent/);
        expect((promptBox() as HTMLTextAreaElement).value).toContain("sk-ant");
    });

    it("keeps the suggestion open when applying it fails", async () => {
        start(answers({ expression: "apiKey" }), { onApply: jest.fn().mockRejectedValue(new Error("Couldn't create the configurable.")) });
        await ask("a configurable");
        await act(async () => {
            fireEvent.click(await screen.findByText("Insert"));
        });

        expect(screen.getByRole("alert").textContent).toBe("Couldn't create the configurable.");
        expect(screen.getByTestId("value").textContent).toBe("");
    });
});

describe("DialogFieldAssist", () => {
    const field = {
        key: "serviceConfig",
        label: "Service Configuration",
        type: "EXPRESSION",
        types: [{ fieldType: "RECORD", ballerinaType: "http:HttpServiceConfig", selected: true }],
        optional: true,
        editable: true,
        enabled: true,
        documentation: "",
        value: "",
    } as unknown as FormField;
    const BEFORE = "{cors: {allowMethods: [\"GET\"]}}";
    const AFTER = "{cors: {allowMethods: [\"GET\", \"PUT\"]}}";

    function DialogHarness({ assistExpression, onApply }: { assistExpression: FormExpressionEditorProps["assistExpression"]; onApply: jest.Mock }) {
        const [value, setValue] = useState(BEFORE);
        return (
            <DialogFieldAssist
                field={field}
                value={value}
                expressionEditor={{ assistExpression } as FormExpressionEditorProps}
                errors={[]}
                onApply={(expression, imports) => {
                    onApply(expression, imports);
                    setValue(expression);
                }}
            >
                <output data-testid="value">{value}</output>
                <AssistButton />
            </DialogFieldAssist>
        );
    }

    it("writes the suggestion and its imports into the dialog's field, then reviews it and undoes it", async () => {
        const assistExpression = answers({ expression: AFTER, imports: { http: "ballerina/http" }, note: "Adds PUT" });
        const onApply = jest.fn();
        render(<DialogHarness assistExpression={assistExpression} onApply={onApply} />);

        fireEvent.click(screen.getByRole("button", { name: "Fill this field with Copilot" }));
        await ask("Also allow PUT");

        expect(assistExpression).toHaveBeenCalledWith(expect.objectContaining({
            key: "serviceConfig",
            value: BEFORE,
            property: expect.objectContaining({ types: [expect.objectContaining({ ballerinaType: "http:HttpServiceConfig" })] }),
        }));
        expect(onApply).toHaveBeenCalledWith(AFTER, { http: "ballerina/http" });
        expect(await screen.findByText("Changed by Copilot")).toBeTruthy();
        expect(screen.getByText("Adds PUT")).toBeTruthy();

        await act(async () => {
            fireEvent.click(screen.getByText("Undo"));
        });
        expect(onApply).toHaveBeenLastCalledWith(BEFORE, undefined);
        expect(screen.getByTestId("value").textContent).toBe(BEFORE);
    });

    describe("a change reviewed on each field of the record", () => {
        const change = (path: string, label: string, before: string, after: string): RecordFieldChange =>
            ({ path, label, before, after, revert: jest.fn() });

        // What the value created outside the record, e.g. a configurable, and how it is removed.
        let removeCreated: jest.Mock;
        let assistExpression: jest.Mock;
        const defaultExpressionEditor = () => ({
            assistExpression,
            runAssistActions: jest.fn(async () => removeCreated),
        }) as unknown as FormExpressionEditorProps;
        let expressionEditor = defaultExpressionEditor;

        beforeEach(() => {
            removeCreated = jest.fn(async () => undefined);
            assistExpression = answers({ expression: AFTER, note: "Allows PUT", actions: [{}] } as unknown as ExpressionAssistResponse);
        });

        function RecordHarness({ changes, onApply }: { changes: RecordFieldChange[] | undefined; onApply: jest.Mock }) {
            const [value, setValue] = useState(BEFORE);
            const [editor] = useState(expressionEditor);
            return (
                <DialogFieldAssist
                    field={field}
                    value={value}
                    expressionEditor={editor}
                    errors={[]}
                    onApply={(expression) => {
                        onApply(expression);
                        setValue(expression);
                    }}
                    fieldChanges={async () => changes}
                >
                    {["allowMethods", "maxAge", "allowHeaders"].map((path) => (
                        <div key={path} data-testid={path}><AssistMark fieldKey={recordMarkKey(field.key, path)} /></div>
                    ))}
                    <AssistButton />
                </DialogFieldAssist>
            );
        }

        const askForPut = async (changes: RecordFieldChange[] | undefined, onApply = jest.fn()) => {
            // The record dialog is a dialog, which keeps each card under its field.
            render(<div role="dialog"><RecordHarness changes={changes} onApply={onApply} /></div>);
            fireEvent.click(screen.getByRole("button", { name: "Fill this field with Copilot" }));
            await ask("Also allow PUT");
        };

        it("shows each change under its own field, with Copilot's note once", async () => {
            await askForPut([change("allowMethods", "Allow Methods", "GET", "GET, PUT"), change("maxAge", "Max Age", "", "60")]);
            const card = await screen.findByRole("group", { name: /Copilot change 1 of 2: Allow Methods/ });
            expect(screen.getByTestId("allowMethods").contains(card)).toBe(true);
            expect(card.textContent).toContain("Allows PUT");
            fireEvent.click(screen.getByRole("button", { name: "Next Change" }));
            const next = await screen.findByRole("group", { name: /Copilot change 2 of 2: Max Age, added/ });
            expect(screen.getByTestId("maxAge").contains(next)).toBe(true);
            expect(next.textContent).not.toContain("Allows PUT");
        });

        it("undoes one field with that field's own revert, and moves on to the next change", async () => {
            const changes = [change("allowMethods", "Allow Methods", "GET", "GET, PUT"), change("maxAge", "Max Age", "", "60")];
            const onApply = jest.fn();
            await askForPut(changes, onApply);
            await screen.findByRole("group", { name: /Copilot change 1 of 2/ });
            await act(async () => {
                fireEvent.click(screen.getByText("Undo"));
            });
            expect(changes[0].revert).toHaveBeenCalledTimes(1);
            expect(onApply).not.toHaveBeenCalledWith(BEFORE);
            expect(await screen.findByRole("group", { name: /Copilot change 1 of 1: Max Age/ })).toBeTruthy();
        });

        it("removes what the value created once every change is undone, and not while one is kept", async () => {
            const changes = [change("allowMethods", "Allow Methods", "GET", "GET, PUT"), change("maxAge", "Max Age", "", "60")];
            await askForPut(changes);
            await screen.findByRole("group", { name: /Copilot change 1 of 2/ });
            await act(async () => {
                fireEvent.click(screen.getByText("Undo"));
            });
            expect(removeCreated).not.toHaveBeenCalled();
            await screen.findByRole("group", { name: /Copilot change 1 of 1/ });
            await act(async () => {
                fireEvent.click(screen.getByText("Undo"));
            });
            expect(removeCreated).toHaveBeenCalledTimes(1);
        });

        it("keeps what the value created when a change is kept", async () => {
            await askForPut([change("allowMethods", "Allow Methods", "GET", "GET, PUT"), change("maxAge", "Max Age", "", "60")]);
            await screen.findByRole("group", { name: /Copilot change 1 of 2/ });
            await act(async () => {
                fireEvent.click(screen.getByText("Keep"));
            });
            await screen.findByRole("group", { name: /Copilot change 1 of 1/ });
            await act(async () => {
                fireEvent.click(screen.getByText("Undo"));
            });
            expect(removeCreated).not.toHaveBeenCalled();
        });

        it("puts the whole value back once on Undo All, without each field's revert", async () => {
            const changes = [change("allowMethods", "Allow Methods", "GET", "GET, PUT"), change("maxAge", "Max Age", "", "60")];
            const onApply = jest.fn();
            await askForPut(changes, onApply);
            await screen.findByRole("group", { name: /Copilot change 1 of 2/ });
            await act(async () => {
                fireEvent.click(screen.getByText("Undo All"));
            });
            expect(onApply.mock.calls.filter(([value]) => value === BEFORE)).toHaveLength(1);
            expect(removeCreated).toHaveBeenCalledTimes(1);
            changes.forEach(({ revert }) => expect(revert).not.toHaveBeenCalled());
            expect(screen.queryByRole("group", { name: /Copilot change/ })).toBeNull();
        });

        it("leaves a kept change as it is on Undo All, and undoes the others one by one", async () => {
            const changes = [change("allowMethods", "Allow Methods", "GET", "GET, PUT"), change("maxAge", "Max Age", "", "60"),
                change("allowHeaders", "Allow Headers", "", "X-Id")];
            const onApply = jest.fn();
            await askForPut(changes, onApply);
            await screen.findByRole("group", { name: /Copilot change 1 of 3/ });
            await act(async () => {
                fireEvent.click(screen.getByText("Keep"));
            });
            await screen.findByRole("group", { name: /Copilot change 1 of 2/ });
            await act(async () => {
                fireEvent.click(screen.getByText("Undo All"));
            });
            expect(onApply).not.toHaveBeenCalledWith(BEFORE);
            expect(changes[0].revert).not.toHaveBeenCalled();
            expect(changes[1].revert).toHaveBeenCalledTimes(1);
            expect(changes[2].revert).toHaveBeenCalledTimes(1);
            expect(removeCreated).not.toHaveBeenCalled();
        });

        it("tells Copilot that every turn Undo All took back was undone", async () => {
            const changes = [change("allowMethods", "Allow Methods", "GET", "GET, PUT"), change("maxAge", "Max Age", "", "60")];
            assistExpression = answers({ expression: AFTER }, { expression: "{cors: {allowMethods: [\"GET\", \"PUT\"], maxAge: 60}}" }, { expression: AFTER });
            await askForPut(changes);
            await screen.findByRole("group", { name: /Copilot change 1 of 2/ });
            fireEvent.click(screen.getByRole("button", { name: "Fill this field with Copilot" }));
            await ask("And cache it for a minute");
            await screen.findByRole("group", { name: /Copilot change 1 of 2/ });
            await act(async () => {
                fireEvent.click(screen.getByText("Undo All"));
            });
            fireEvent.click(screen.getByRole("button", { name: "Fill this field with Copilot" }));
            await ask("Allow DELETE");
            expect(assistExpression).toHaveBeenLastCalledWith(expect.objectContaining({
                earlier: ["Also allow PUT (undone)", "And cache it for a minute (undone)"],
            }));
        });

        describe("a configurable an earlier turn created", () => {
            const removers: Record<string, jest.Mock> = {};
            const creates = (name: string, expression: string) => ({ expression, actions: [{ name, type: "string" }] } as unknown as ExpressionAssistResponse);
            const changes = [change("allowMethods", "Allow Methods", "GET", "GET, PUT")];

            beforeEach(() => {
                Object.keys(removers).forEach((name) => delete removers[name]);
                expressionEditor = () => ({
                    assistExpression,
                    runAssistActions: jest.fn(async ([{ name }]: { name: string }[]) => (removers[name] = jest.fn(async () => undefined))),
                }) as unknown as FormExpressionEditorProps;
            });
            afterEach(() => {
                expressionEditor = defaultExpressionEditor;
            });

            const askTwice = async (first: ExpressionAssistResponse, second: ExpressionAssistResponse) => {
                assistExpression = answers(first, second);
                await askForPut(changes);
                await screen.findByRole("group", { name: /Copilot change 1 of 1/ });
                fireEvent.click(screen.getByRole("button", { name: "Fill this field with Copilot" }));
                await ask("Name the configurable crmToken instead");
                await waitFor(() => expect(removers.crmToken).toBeDefined());
            };

            it("is removed once a revised value stops naming it, and Undo All removes the new one", async () => {
                await askTwice(creates("bearerToken", "{auth: {token: bearerToken}}"), creates("crmToken", "{auth: {token: crmToken}}"));
                await waitFor(() => expect(removers.bearerToken).toHaveBeenCalledTimes(1));
                await screen.findByRole("group", { name: /Copilot change 1 of 1/ });
                await act(async () => {
                    fireEvent.click(screen.getByText("Undo"));
                });
                await waitFor(() => expect(removers.crmToken).toHaveBeenCalledTimes(1));
                expect(removers.bearerToken).toHaveBeenCalledTimes(1);
            });

            it("is named on the field's card when Undo can't remove it", async () => {
                assistExpression = answers(creates("bearerToken", "{auth: {token: bearerToken}}"));
                await askForPut(changes);
                await screen.findByRole("group", { name: /Copilot change 1 of 1/ });
                removers.bearerToken.mockRejectedValue(new Error("write failed"));
                await act(async () => {
                    fireEvent.click(screen.getByText("Undo"));
                });
                expect(await screen.findByText("Couldn't remove the configurable bearerToken.")).toBeTruthy();
            });

            it("stays while the revised value still names it", async () => {
                await askTwice(creates("bearerToken", "{auth: {token: bearerToken}}"), creates("crmToken", "{auth: {token: bearerToken}, apiKey: crmToken}"));
                await screen.findByRole("group", { name: /Copilot change 1 of 1/ });
                expect(removers.bearerToken).not.toHaveBeenCalled();
            });
        });

        it("reviews the value whole when its fields can't be read", async () => {
            await askForPut(undefined);
            expect(await screen.findByText("Changed by Copilot")).toBeTruthy();
            expect(screen.getByTestId("allowMethods").textContent).toBe("");
        });
    });
});

describe("items a value created", () => {
    const item = (name: string, valued = false): CreatedItem => ({ name, valued, remove: jest.fn(async () => undefined) });

    it("removes those the value no longer names and keeps the rest, matching whole names only", async () => {
        const [old, kept, prefix] = [item("bearerToken"), item("apiKey"), item("token")];
        expect(await dropReplaced([old, kept, prefix], "{url: tokenUrl, key: apiKey}")).toEqual([kept]);
        expect(old.remove).toHaveBeenCalledTimes(1);
        expect(prefix.remove).toHaveBeenCalledTimes(1);
        expect(kept.remove).not.toHaveBeenCalled();
    });

    it("keeps one whose value Config.toml holds, so a moved secret is not lost", async () => {
        const secret = item("bearerToken", true);
        expect(await dropReplaced([secret], "crmToken")).toEqual([secret]);
        expect(secret.remove).not.toHaveBeenCalled();
    });

    it("removes an item once, so a later item of its name survives an earlier turn's Undo", async () => {
        const remove = jest.fn(async () => undefined);
        const [created] = await createForValue(jest.fn(async () => remove), [{ name: "bearerToken", type: "string" }] as never, "bearerToken");
        await dropReplaced([created], "crmToken");
        await removeItems([created]);
        expect(remove).toHaveBeenCalledTimes(1);
    });

    it("creates each action on its own, noting which move a literal into Config.toml", async () => {
        const run = jest.fn(async () => jest.fn(async () => undefined));
        const actions = [{ name: "apiKey", type: "string", useFieldValue: true }, { name: "region", type: "string" }];
        const items = await createForValue(run, actions as never, "\"sk-123\"");
        expect(run).toHaveBeenCalledTimes(2);
        expect(items.map(({ name, valued }) => ({ name, valued }))).toEqual([{ name: "apiKey", valued: true }, { name: "region", valued: false }]);
        expect((await createForValue(run, actions.slice(0, 1) as never, "apiKey"))[0].valued).toBe(false);
    });
});

describe("hand-off values", () => {
    const description = (value: string) => ({ slots: [{ path: "expression", label: "Expression", value, property: { types: [] } }], groups: [] }) as unknown as FormAssistDescription;
    const handoff = (values: Record<string, string>) => ({
        response: { values, flowChange: { reason: "r", request: "q" } },
        before: description("subtotal * 0.10d"),
    });

    it("drop a value that would put the saved one back over an unsaved edit", () => {
        expect(keepUnsavedEdits(handoff({ expression: "subtotal" }), () => "subtotal").response.values).toEqual({});
    });

    it("keep a value that changes the form", () => {
        expect(keepUnsavedEdits(handoff({ expression: "subtotal * 0.2d" }), () => "subtotal").response.values).toEqual({ expression: "subtotal * 0.2d" });
    });
});

describe("a form's changes", () => {
    const proposal = (saved: string, value: string) => ({
        response: { values: { description: value } },
        before: { slots: [{ path: "description", label: "Description", value: saved, property: { types: [] } }], groups: [] } as unknown as FormAssistDescription,
    });

    it("leave out a value that differs only in surrounding whitespace", () => {
        expect(changesOf(proposal("Adds two numbers.\n", "Adds two numbers."))).toEqual([]);
    });

    it("list a value whose text changed", () => {
        expect(changesOf(proposal("Adds two numbers.\n", "Adds two integers."))).toHaveLength(1);
    });
});

describe("undone changes", () => {
    it("mark the request that made them in the field's thread, so the next request does not bring them back", () => {
        const thread = { history: ["10% of the subtotal", "round it"], marks: new Map<number, string>(), keep: jest.fn() };
        const host = { fieldThread: () => thread, formThread: { current: undefined } } as unknown as AssistHostValue;
        markUndone(host, "discount", { inField: true, request: "round it" } as AppliedMark);
        expect(thread.marks.get(1)).toBe("(undone)");
        expect(thread.marks.has(0)).toBe(false);
    });
});

describe("field threads in a host", () => {
    const assist = answers({ expression: "1" });
    function HostedField() {
        const host = useAssistHost()!;
        useEffect(() => host.registerField("expression", {} as never), [host.registerField]);
        return <Harness initial="" assist={assist} thread={host.fieldThread("expression")} />;
    }
    // `form` keys the form, as a rebuild does; no form is the node list between two forms.
    const Panel = ({ form }: { form?: number }) => <AssistHostProvider>{form !== undefined && <HostedField key={form} />}</AssistHostProvider>;

    async function askInFirstForm() {
        const view = render(<Panel form={1} />);
        fireEvent.click(screen.getByText("open"));
        await ask("the text hello world");
        return view;
    }

    it("keep a field's thread when its form rebuilds", async () => {
        const view = await askInFirstForm();
        view.rerender(<Panel form={2} />);
        fireEvent.click(screen.getByText("open"));

        expect(screen.getByText("the text hello world")).toBeTruthy();
    });

    it("start empty in a new form once the old one went away", async () => {
        const view = await askInFirstForm();
        view.rerender(<Panel />);
        view.rerender(<Panel form={2} />);
        fireEvent.click(screen.getByText("open"));

        expect(screen.queryByText("the text hello world")).toBeNull();
    });
});

describe("a field thread's replies", () => {
    it("show the latest reply when the card opens again after a review, and not while the review takes over", async () => {
        start(answers({ expression: "1", note: "Sets it to one." }), { review: jest.fn() });
        await ask("one");
        expect(screen.queryByText("Sets it to one.")).toBeNull();

        fireEvent.click(screen.getByText("open"));
        fireEvent.click(screen.getByText("open"));
        expect(screen.getByText("Sets it to one.")).toBeTruthy();
    });
});

describe("a thread's earlier turns", () => {
    const Thread = ({ history }: { history: string[] }) => (
        <AssistShell history={history} replies={["Changed Name.", "Which ones? (UPI, WALLET)"]} placeholder="Ask" onSubmit={() => true} onClose={() => undefined} />
    );

    it("fold behind one row, and show with Copilot's replies when opened", () => {
        render(<Thread history={["name it Payment", "can we add anything else?", "ok add them"]} />);
        expect(screen.queryByText("name it Payment")).toBeNull();
        expect(screen.getByText("ok add them")).toBeTruthy();

        fireEvent.click(screen.getByRole("button", { name: "Show 4 Earlier Messages" }));
        expect(screen.getByText("name it Payment")).toBeTruthy();
        expect(screen.getByText("Which ones? (UPI, WALLET)")).toBeTruthy();
    });

    it("fold again once the next request is in", () => {
        const view = render(<Thread history={["name it Payment", "can we add anything else?"]} />);
        fireEvent.click(screen.getByRole("button", { name: "Show 2 Earlier Messages" }));
        view.rerender(<Thread history={["name it Payment", "can we add anything else?", "ok add them"]} />);

        expect(screen.queryByText("name it Payment")).toBeNull();
        expect(screen.getByRole("button", { name: "Show 4 Earlier Messages" }).getAttribute("aria-expanded")).toBe("false");
    });
});

describe("the form's first-use hint", () => {
    function CopilotForm() {
        const host = useAssistHost()!;
        useEffect(() => host.registerForm({} as FormController), [host.registerForm]);
        return <AssistHeaderButton />;
    }
    const openForm = () => render(<AssistHostProvider><CopilotForm /></AssistHostProvider>);
    const hint = () => screen.queryByRole("note");

    beforeEach(() => localStorage.clear());

    it("stays until dismissed, and does not come back on the next form", () => {
        const first = openForm();
        expect(hint()?.textContent).toBe("Use Copilot to fill this form");

        fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
        expect(hint()).toBeNull();
        first.unmount();

        openForm();
        expect(hint()).toBeNull();
    });
});

describe("Revise from a field's change card", () => {
    let host: AssistHostValue;
    function RevisedField({ assist }: { assist: AssistExpression }) {
        host = useAssistHost()!;
        const fieldAssist = useFieldAssist({ assist, thread: host.fieldThread("expression"), getValue: () => "subtotal", review: () => undefined });
        useFieldThread("expression", "Expression", fieldAssist, true);
        return null;
    }
    const revise = async (response: ExpressionAssistResponse) => {
        let answer: (value: ExpressionAssistResponse) => void = () => undefined;
        render(<AssistHostProvider><RevisedField assist={() => new Promise((resolve) => { answer = resolve; })} /></AssistHostProvider>);
        act(() => { host.reviseInField("expression", "round it"); });
        const whileRunning = host.fieldRunning;
        await act(async () => { answer(response); });
        return { whileRunning, after: host.fieldRunning, scope: host.scope };
    };

    it("runs in the card, which shows it working, and leaves the thread closed when a value lands", async () => {
        expect(await revise({ expression: "subtotal * 2" })).toEqual({ whileRunning: "expression", after: undefined, scope: undefined });
    });

    it("opens the thread for an answer the card can't show, e.g. a question", async () => {
        expect((await revise({ question: { text: "Which total?", options: ["a", "b"] } })).scope).toBe("field:expression");
    });
});

const askHook = async (response: ExpressionAssistResponse, continueInChat?: jest.Mock) => {
    const { result } = renderHook(() => useFieldAssist({ assist: async () => response, getValue: () => "new ()", continueInChat }));
    await act(async () => {
        result.current.submit("pass tier GOLD");
    });
    return result;
};

describe("field Copilot hand-off to the main Copilot", () => {
    it("offers a change outside the form and sends its request with the user's words", async () => {
        const toChat = jest.fn();
        const result = await askHook({ flowChange: { reason: "It needs a step before the agent runs.", request: "Create a context with tier GOLD." } }, toChat);
        expect(result.current.state.handoff?.request).toBe("Create a context with tier GOLD.");
        result.current.toChat();
        expect(toChat).toHaveBeenCalledWith("Create a context with tier GOLD.", expect.stringContaining("\"pass tier GOLD\""));
        expect(toChat.mock.calls[0][1]).toContain("It needs a step before the agent runs.");
    });

    it("offers the user's request when no value compiled", async () => {
        const toChat = jest.fn();
        const result = await askHook({ error: "Couldn't find a value that works here: bad", errors: ["bad"] }, toChat);
        expect(result.current.state.failed).toEqual(["bad"]);
        expect(result.current.state.error).toBeUndefined();
        result.current.toChat();
        expect(toChat).toHaveBeenCalledWith("pass tier GOLD", expect.stringContaining("bad"));
    });

    it("keeps the error where nothing can take the request", async () => {
        const result = await askHook({ error: "Couldn't find a value that works here: bad", errors: ["bad"] });
        expect(result.current.state.failed).toBeUndefined();
        expect(result.current.state.error).toBe("Couldn't find a value that works here: bad");
    });
});

describe("configurables a form turn creates", () => {
    let host: AssistHostValue;
    const Probe = () => {
        host = useAssistHost()!;
        return null;
    };
    const describeForm = (): FormAssistDescription => ({
        slots: [{ path: "properties.endpoint", label: "Endpoint", value: "", property: { types: [{ fieldType: "EXPRESSION", ballerinaType: "string", selected: true }] } } as never],
        groups: [],
    });
    const declares = { "properties.endpoint": [{ kind: "createConfigurable" as const, name: "endpointUrl", type: "string" }] };
    const mount = (run: jest.Mock, declare?: () => Promise<() => Promise<void>>) => {
        const remove = jest.fn(async () => undefined);
        render(<AssistHostProvider><Probe /><FormAssist describe={describeForm} run={run} onApply={jest.fn()} runAssistActions={declare ?? jest.fn(async () => remove)} /></AssistHostProvider>);
        return remove;
    };
    const send = async (text: string) => act(async () => host.liveForm()!.handOff([text]));

    it("keeps one that an applied value names", async () => {
        const remove = mount(jest.fn().mockResolvedValue({ values: { "properties.endpoint": "endpointUrl" }, valueActions: declares }));
        await send("read the endpoint from config");
        await act(async () => undefined);
        expect(remove).not.toHaveBeenCalled();
    });

    it("removes one when the turn applied no value", async () => {
        const remove = mount(jest.fn().mockResolvedValue({ question: { text: "Which endpoint?", options: [] }, valueActions: declares }));
        await send("read the endpoint from config");
        await waitFor(() => expect(remove).toHaveBeenCalledTimes(1));
    });

    it("removes one declared while the request was stopped", async () => {
        const removeLate = jest.fn(async () => undefined);
        let declared: () => void = () => undefined;
        const declare = () => new Promise<() => Promise<void>>((resolve) => { declared = () => resolve(removeLate); });
        mount(jest.fn().mockResolvedValue({ values: { "properties.endpoint": "endpointUrl" }, valueActions: declares }), declare);
        await send("read the endpoint from config");
        await act(async () => host.liveForm()!.stop());
        await act(async () => declared());
        await waitFor(() => expect(removeLate).toHaveBeenCalledTimes(1));
    });
});

describe("a form Copilot value in a field that is not an expression editor", () => {
    it("keeps the reply's imports on the value it writes", () => {
        const updateImports = jest.fn();
        let host: AssistHostValue;
        const Probe = () => {
            host = useAssistHost()!;
            return null;
        };
        const field = { key: "enabled", label: "Enabled", type: "FLAG", optional: true, editable: true, documentation: "", value: false,
            types: [{ fieldType: "FLAG", selected: true }] } as unknown as FormField;
        renderWithForm(<AssistHostProvider><Probe /><AssistSlot field={field} kind="FLAG" /></AssistHostProvider>, { context: { updateImports } });
        act(() => host.assistFields().get("enabled")!.apply("true", { io: "ballerina/io" }));
        expect(updateImports).toHaveBeenCalledWith("enabled", { io: "ballerina/io" });
    });

    it("gives the reply's imports to every field the form writes", () => {
        const updateImports = jest.fn();
        let host: AssistHostValue;
        const Probe = () => {
            host = useAssistHost()!;
            return null;
        };
        const flag = (key: string) => ({ key, label: key, type: "FLAG", optional: true, editable: true, documentation: "", value: false,
            types: [{ fieldType: "FLAG", selected: true }] } as unknown as FormField);
        const form = { getValues: () => ({}), setValue: jest.fn() };
        render(<AssistHostProvider><Probe /><AssistFieldTree fields={[flag("a"), flag("b")]} form={form} updateImports={updateImports} /></AssistHostProvider>);
        act(() => host.fieldSources()[0].apply({ values: { a: "true", b: "true" }, imports: { io: "ballerina/io" } }));
        expect(updateImports.mock.calls).toEqual([["a", { io: "ballerina/io" }], ["b", { io: "ballerina/io" }]]);
    });
});
