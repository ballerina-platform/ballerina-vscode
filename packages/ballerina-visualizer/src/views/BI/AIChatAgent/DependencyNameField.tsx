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

import React from "react";
import { useAssistSource } from "@wso2/ballerina-side-panel";
import { TextField } from "@wso2/ui-toolkit";
import { AssistLocation } from "../Forms/form-utils";
import { AssistedField, PartsFormAssist } from "../Forms/form-assist/PartsFormAssist";
import { slotProperty } from "../Forms/form-assist/slots";

const INPUT_NAME_SLOT = "inputName";
const IDENTIFIER = slotProperty({ fieldType: "IDENTIFIER" });

interface DependencyNameFieldProps {
    location: AssistLocation;
    clientType: string;
    value: string;
    error: string;
    onChange: (value: string) => void;
}

// A connection parameter's Input Name, which the form Copilot reads and sets.
export function DependencyNameField({ location, clientType, value, error, onChange }: DependencyNameFieldProps) {
    useAssistSource({
        describe: () => ({ slots: [{ path: INPUT_NAME_SLOT, label: "Input Name", description: "The name of the injected client.", value, property: IDENTIFIER }], groups: [] }),
        apply: ({ values = {} }) => values[INPUT_NAME_SLOT] !== undefined && onChange(values[INPUT_NAME_SLOT]),
    });
    return (
        <>
            <PartsFormAssist location={location} node="a connection parameter of the agent definition" shown={[`Client Type: ${clientType}`]} />
            <AssistedField path={INPUT_NAME_SLOT}>
                <TextField label="Input Name" value={value} errorMsg={error} onTextChange={onChange} />
            </AssistedField>
        </>
    );
}
