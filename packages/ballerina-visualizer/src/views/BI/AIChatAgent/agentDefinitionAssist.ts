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

import { FormAssistResponse, FormAssistSlot } from "@wso2/ballerina-core";
import { choiceSlot, slotProperty } from "../Forms/form-assist/slots";

export type DefinitionDestination = "library" | "current";

export interface LibraryFormData {
    name: string;
    packageName: string;
    orgName: string;
    version: string;
}

export const NAME_SLOT = "name";
export const DESCRIPTION_SLOT = "description";
export const DESTINATION_SLOT = "destination";

const TEXT = slotProperty({ fieldType: "STRING" });
const DESTINATIONS = choiceSlot([{ value: "library", label: "New Library Package" }, { value: "current", label: "Current Integration" }]);
const IN_LIBRARY = [{ path: DESTINATION_SLOT, values: ["library"] }];

export const LIBRARY_PATHS: Record<keyof LibraryFormData, string> = { name: "libraryName", packageName: "packageName", orgName: "orgName", version: "version" };
export const LIBRARY_SLOTS = Object.values(LIBRARY_PATHS);

const LIBRARY_FIELDS: { key: keyof LibraryFormData; label: string; description: string }[] = [
    { key: "name", label: "Library Name", description: "The library package created in this workspace; follows Name until set." },
    { key: "packageName", label: "Package Name", description: "The package name in snake_case; follows Library Name until set." },
    { key: "orgName", label: "Organization", description: "The organization that owns the package." },
    { key: "version", label: "Package Version", description: "A semantic version, e.g. 0.1.0." },
];

// The Add Agent Definition form's parts, as the form Copilot reads and sets them.
export interface DefinitionAssistState {
    name: string;
    description: string;
    canCreateLibrary: boolean;
    destination: DefinitionDestination;
    library: LibraryFormData;
    isOrgLocked: boolean;
    onNameChange: (name: string) => void;
    setDescription: (description: string) => void;
    setDestination: (destination: DefinitionDestination) => void;
    onLibraryChange: (changes: Partial<LibraryFormData>) => void;
}

export function describeDefinition(state: DefinitionAssistState): FormAssistSlot[] {
    const slots: FormAssistSlot[] = [
        { path: NAME_SLOT, label: "Name", value: state.name, property: TEXT, description: "A unique name for the agent definition, created in PascalCase, e.g. CustomerSupportAgent." },
        { path: DESCRIPTION_SLOT, label: "Description", value: state.description, property: TEXT, optional: true, description: "What the agent does; shown in the library catalog." },
    ];
    if (!state.canCreateLibrary) {
        return slots;
    }
    const library = LIBRARY_FIELDS.filter(({ key }) => key !== "orgName" || !state.isOrgLocked)
        .map(({ key, label, description }): FormAssistSlot => ({ path: LIBRARY_PATHS[key], label, description, value: state.library[key], property: TEXT, when: IN_LIBRARY }));
    return [
        ...slots,
        { path: DESTINATION_SLOT, label: "Create In", value: state.destination, property: DESTINATIONS, description: "New Library Package creates a reusable, publishable library package in this workspace; Current Integration keeps the definition in this integration." },
        ...library,
    ];
}

export function applyDefinition(state: DefinitionAssistState, { values = {} }: Pick<FormAssistResponse, "values">) {
    if (values[NAME_SLOT] !== undefined) {
        state.onNameChange(values[NAME_SLOT]);
    }
    if (values[DESCRIPTION_SLOT] !== undefined) {
        state.setDescription(values[DESCRIPTION_SLOT]);
    }
    const destination = values[DESTINATION_SLOT];
    if (destination === "library" || destination === "current") {
        state.setDestination(destination);
    }
    const library = Object.fromEntries(Object.entries(LIBRARY_PATHS).filter(([, path]) => values[path] !== undefined).map(([key, path]) => [key, values[path]]));
    if (Object.keys(library).length) {
        state.onLibraryChange(library);
    }
}
