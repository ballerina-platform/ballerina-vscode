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

import { DefinitionAssistState, applyDefinition, describeDefinition } from "../../../../views/BI/AIChatAgent/agentDefinitionAssist";

const state = (overrides: Partial<DefinitionAssistState> = {}): DefinitionAssistState => ({
    name: "",
    description: "",
    canCreateLibrary: true,
    destination: "library",
    library: { name: "", packageName: "", orgName: "acme", version: "" },
    isOrgLocked: false,
    onNameChange: jest.fn(),
    setDescription: jest.fn(),
    setDestination: jest.fn(),
    onLibraryChange: jest.fn(),
    ...overrides,
});

const paths = (definition: DefinitionAssistState) => describeDefinition(definition).map((slot) => slot.path);

describe("Agent definition form parts for the form Copilot", () => {
    it("offers only Name and Description where no library package can be created", () => {
        expect(paths(state({ canCreateLibrary: false }))).toEqual(["name", "description"]);
    });

    it("offers the library fields only for a new library package, without a locked organization", () => {
        const slots = describeDefinition(state({ isOrgLocked: true }));
        expect(slots.map((slot) => slot.path)).toEqual(["name", "description", "destination", "libraryName", "packageName", "version"]);
        expect(slots.find((slot) => slot.path === "libraryName")?.when).toEqual([{ path: "destination", values: ["library"] }]);
    });

    it("sets the values it is given and leaves the others", () => {
        const definition = state();
        applyDefinition(definition, { values: { name: "SupportAgent", destination: "library", libraryName: "Support", version: "1.0.0" } });
        expect(definition.onNameChange).toHaveBeenCalledWith("SupportAgent");
        expect(definition.setDestination).toHaveBeenCalledWith("library");
        expect(definition.onLibraryChange).toHaveBeenCalledWith({ name: "Support", version: "1.0.0" });
        expect(definition.setDescription).not.toHaveBeenCalled();
    });

    it("ignores a destination the form does not have", () => {
        const definition = state();
        applyDefinition(definition, { values: { destination: "elsewhere" } });
        expect(definition.setDestination).not.toHaveBeenCalled();
        expect(definition.onLibraryChange).not.toHaveBeenCalled();
    });
});
