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

// A field the user edited stays dirty when the form's fields are refreshed. A refresh (a diagnostics answer hands
// the form new fields) made the edited value the field's default; a later change event carrying the same value,
// such as the text area's own `change` on blur when Save is clicked, then found the field pristine and dropped it
// from dirtyFields. The configurable form saved its description with `modified: false`, so the language server
// wrote nothing (wso2/product-integrator#938).
//
// The Form's text area cannot run its change events under jsdom (IndexSizeError), so the reset is driven here the
// way Form drives it, through react-hook-form's own reset.

import React from "react";
import { act, fireEvent, render } from "@testing-library/react";
import { useForm, UseFormReturn } from "react-hook-form";
import type { FormValues } from "../components/Form/types";
import { carryOverDefaults } from "../components/Form/carryOverDefaults";

const TYPED = "My sample `config` value";

describe("carryOverDefaults", () => {
    it("makes each value its field's default", () => {
        expect(carryOverDefaults({ a: "1", b: "2" }, {}, {})).toEqual({ a: "1", b: "2" });
    });

    it("INVARIANT: keeps an edited field's previous default", () => {
        expect(carryOverDefaults({ doc: TYPED, name: "x" }, { doc: true }, { doc: "", name: "x" }))
            .toEqual({ doc: "", name: "x" });
    });

    it("takes the value of an edited field no reset has given a default yet", () => {
        expect(carryOverDefaults({ doc: TYPED }, { doc: true }, {})).toEqual({ doc: TYPED });
    });

    it("INVARIANT: treats an array or object field as edited only when one of its leaves is", () => {
        const values = { params: [{ name: "a" }], record: { host: "h" } };
        const applied = { params: [{ name: "old" }], record: { host: "old" } };
        expect(carryOverDefaults(values, { params: [{ name: false }], record: { host: false } }, applied))
            .toEqual(values);
        expect(carryOverDefaults(values, { params: [{ name: true }], record: { host: true } }, applied))
            .toEqual(applied);
    });

    it("leaves out fields without a value", () => {
        expect(carryOverDefaults({ a: "", b: undefined, c: "3" }, {}, {})).toEqual({ c: "3" });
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

    const editThenRefreshThenRepeat = async (defaultsOf: (values: FormValues) => FormValues) => {
        const { getByTestId } = render(<Harness />);
        fireEvent.change(getByTestId("doc"), { target: { value: TYPED } });
        expect(form.formState.dirtyFields.documentation).toBe(true);

        // A refresh as Form performs it, with the defaults it computes
        act(() => {
            form.reset(defaultsOf(form.getValues()), { keepDirtyValues: true });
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
    it("loses the edit when the refresh moves the default to the edited value (the defect)", async () => {
        const result = await editThenRefreshThenRepeat((values) => ({ ...values }));
        expect(result.getValues("documentation")).toBe(TYPED);
        expect(result.formState.dirtyFields.documentation).toBeUndefined();
    });

    it("INVARIANT: keeps the edit when the refresh carries the defaults over", async () => {
        const applied: FormValues = { documentation: "" };
        const result = await editThenRefreshThenRepeat((values) =>
            carryOverDefaults(values, form.formState.dirtyFields, applied));
        expect(result.getValues("documentation")).toBe(TYPED);
        expect(result.formState.dirtyFields.documentation).toBe(true);
    });
});
