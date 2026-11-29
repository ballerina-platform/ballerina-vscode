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

import { ReactNode } from "react";
import { AssistFieldTree, FormField, useAssistSource, useFormContext } from "@wso2/ballerina-side-panel";
import { choiceSlot } from "./slots";
import { AssistedField } from "./PartsFormAssist";

export interface ChoiceOption {
    value: string;
    label: string;
}

interface AssistedChoiceProps {
    path: string;
    label: string;
    description?: string;
    options: ChoiceOption[];
    value: string;
    onChange: (value: string) => void;
    // The field each option shows, which the form hides and this part draws.
    shows?: Record<string, FormField | undefined>;
    children: ReactNode;
}

// A choice the form draws itself, e.g. a radio, and the fields it shows, as the form Copilot reads and sets them.
export function AssistedChoice({ path, label, description, options, value, onChange, shows = {}, children }: AssistedChoiceProps) {
    const { form } = useFormContext();
    useAssistSource({
        describe: () => ({ slots: [{ path, label, description, value, property: choiceSlot(options) }], groups: [] }),
        apply: ({ values = {} }) => {
            const next = values[path];
            if (options.some((option) => option.value === next)) {
                onChange(next);
            }
        },
    });
    return (
        <AssistedField path={path}>
            {children}
            {Object.entries(shows).map(([option, field]) => field && (
                <AssistFieldTree key={option} fields={[{ ...field, hidden: false }]} form={form}
                    when={[{ path, values: [option] }]} onApply={() => onChange(option)} />
            ))}
        </AssistedField>
    );
}
