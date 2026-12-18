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

// A field the user edited reaches the host as edited across a refresh of the form's fields. A refresh (a diagnostics
// answer hands the form new fields) makes every value the field's default, the edited ones included; a later change
// event carrying the same value, such as the text area's own `change` on blur when Save is clicked, then finds the
// field pristine and drops it from dirtyFields. The configurable form saved its description with `modified: false`,
// so the language server wrote nothing (wso2/product-integrator#938). The defaults must stay so, or a host that
// reloads what it saved leaves the form reading as edited (wso2/product-integrator#3164), so the form remembers the
// edits made ahead of each refresh instead.
//
// The Form's text area cannot run its change events under jsdom (IndexSizeError), so the reset is driven here the
// way Form drives it, through react-hook-form's own reset.

import React from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { useForm, UseFormReturn } from "react-hook-form";
import type { FormValues } from "../components/Form/types";
import { EditedFields } from "../components/Form/editedFields";

const TYPED = "My sample `config` value";

describe("EditedFields", () => {
    const remembering = (...dirtyFields: Record<string, unknown>[]) => {
        const edited = new EditedFields();
        dirtyFields.forEach((dirty) => edited.remember(dirty, {}));
        return edited;
    };

    it("hands on react-hook-form's dirtyFields when nothing was remembered", () => {
        expect(new EditedFields().withRemembered({ doc: true })).toEqual({ doc: true });
        expect(new EditedFields().withRemembered(undefined)).toEqual({});
    });

    it("INVARIANT: adds back a remembered field react-hook-form no longer reports", () => {
        expect(remembering({ doc: true }).withRemembered({})).toEqual({ doc: true });
    });

    it("keeps the fields remembered at every refresh", () => {
        expect(remembering({ doc: true }, { name: true }).withRemembered({})).toEqual({ doc: true, name: true });
    });

    it("keeps react-hook-form's own entry for a field it still reports", () => {
        const nested = { params: [{ name: true }] };
        expect(remembering({ params: [{ name: true }] }).withRemembered(nested)).toEqual(nested);
    });

    it("INVARIANT: treats an array or object field as edited only when one of its leaves is", () => {
        expect(remembering({ params: [{ name: false }], record: { host: false } }).withRemembered({})).toEqual({});
        expect(remembering({ params: [{ name: true }], record: { host: true } }).withRemembered({}))
            .toEqual({ params: true, record: true });
    });

    it("counts an edit as unsaved until the form is submitted", () => {
        const edited = remembering({ doc: true });
        expect(edited.hasAny()).toBe(true);
        edited.forget({ doc: TYPED });
        expect(edited.hasAny()).toBe(false);
        expect(edited.withRemembered({})).toEqual({});
    });

    it("INVARIANT: leaves out a field that still holds what was submitted", () => {
        const edited = new EditedFields();
        edited.forget({ doc: TYPED });
        edited.remember({ doc: true }, { doc: TYPED });
        expect(edited.hasAny()).toBe(false);
        edited.remember({ doc: true }, { doc: "edited after the save" });
        expect(edited.withRemembered({})).toEqual({ doc: true });
    });

    it("does not change the dirtyFields it is handed", () => {
        const dirtyFields = {};
        remembering({ doc: true }).withRemembered(dirtyFields);
        expect(dirtyFields).toEqual({});
    });
});

describe("an edited field across a refresh, through react-hook-form", () => {
    let form: UseFormReturn<FormValues>;

    function Harness() {
        form = useForm<FormValues>({ defaultValues: { documentation: "" } });
        // Reading dirtyFields subscribes to it, as Form does
        void form.formState.dirtyFields;
        return <input data-testid="doc" {...form.register("documentation")} />;
    }

    const editThenRefreshThenRepeat = async (edited: EditedFields) => {
        const { getByTestId } = render(<Harness />);
        fireEvent.change(getByTestId("doc"), { target: { value: TYPED } });
        expect(form.formState.dirtyFields.documentation).toBe(true);

        // A refresh as Form performs it: the edits are remembered, and every value becomes its field's default
        act(() => {
            edited.remember(form.formState.dirtyFields, form.getValues());
            form.reset({ ...form.getValues() }, { keepDirtyValues: true });
        });
        // The text area's `change` on blur, as Save is clicked. It is the web component's own event, which React
        // does not drop for an unchanged value as it does a DOM input's, so it is handed to the field directly.
        await act(async () => {
            await form.register("documentation").onChange({ target: { name: "documentation", value: TYPED },
                type: "change" });
        });
        return form;
    };

    // Pins react-hook-form's own behaviour, the race this file is about. If it fails, react-hook-form changed how it
    // tells a field is dirty; it is not a regression in Form.
    it("drops the edit from react-hook-form's dirtyFields (the race)", async () => {
        const result = await editThenRefreshThenRepeat(new EditedFields());
        expect(result.getValues("documentation")).toBe(TYPED);
        expect(result.formState.dirtyFields.documentation).toBeUndefined();
    });

    it("INVARIANT: still reports the edit with the remembered fields added back", async () => {
        const edited = new EditedFields();
        const result = await editThenRefreshThenRepeat(edited);
        expect(edited.withRemembered(result.formState.dirtyFields)).toEqual({ documentation: true });
    });
});
