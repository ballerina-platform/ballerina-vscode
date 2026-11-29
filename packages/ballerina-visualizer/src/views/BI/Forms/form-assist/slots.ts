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

import { ExpressionProperty } from "@wso2/ballerina-core";

// A form part that is not a form field, e.g. a custom toggle, as the form Copilot reads and sets it.
export const slotProperty = (type: object) => ({ types: [{ selected: true, ...type }] }) as unknown as ExpressionProperty;

export const FLAG_SLOT = slotProperty({ fieldType: "FLAG" });

export const choiceSlot = (options: { value: string; label: string }[]) => slotProperty({ fieldType: "SINGLE_SELECT", options });

// A flag the Copilot left out stays as it is.
export const flagValue = (value?: string) => (value === undefined ? undefined : value.trim() === "true");

export const applyFlag = (value: string | undefined, set: (on: boolean) => void) => {
    const on = flagValue(value);
    if (on !== undefined) {
        set(on);
    }
};
