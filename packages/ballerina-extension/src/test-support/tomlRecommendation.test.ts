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

import { hasTomlGrammar } from "../features/editor-support/toml-recommendation";

const manifest = require("../../package.json");

function ext(grammars?: { language?: string }[]) {
    return { packageJSON: grammars === undefined ? {} : { contributes: { grammars } } };
}

describe("extensions installed alongside Ballerina", () => {
    // Installing an extension that packs or depends on another publisher's extension makes VS Code
    // ask the user to trust that publisher; only the verified wso2 publisher may appear here.
    it("come only from the wso2 publisher", () => {
        const pulledIn: string[] = [...(manifest.extensionPack ?? []), ...(manifest.extensionDependencies ?? [])];
        const foreign = pulledIn.filter((id) => id.split(".")[0].toLowerCase() !== "wso2");
        expect(foreign).toEqual([]);
    });
});

describe("TOML grammar detection", () => {
    it("finds a grammar contributed for the toml language", () => {
        expect(hasTomlGrammar([ext([{ language: "yaml" }]), ext([{ language: "toml" }])])).toBe(true);
    });

    it.each([
        ["no extensions", []],
        ["extensions without contributions", [ext(), { packageJSON: undefined }]],
        ["grammars for other languages", [ext([{ language: "ballerina" }, {}])]],
        // Ballerina registers the toml language itself but contributes no grammar for it.
        ["a toml language with no grammar", [{ packageJSON: { contributes: { languages: [{ id: "toml" }] } } }]],
    ])("reports none for %s", (_label, installed) => {
        expect(hasTomlGrammar(installed)).toBe(false);
    });

    it("reports none for this extension's own manifest", () => {
        expect(hasTomlGrammar([{ packageJSON: manifest }])).toBe(false);
    });
});
