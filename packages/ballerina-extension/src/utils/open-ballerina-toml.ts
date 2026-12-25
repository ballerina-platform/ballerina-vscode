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

import { readFileSync } from "fs";
import path from "path";
import { Uri, workspace } from "vscode";
import { ExtendedLangClient } from "../core";

// Opens the Ballerina.toml in projectRoot on the LS, which loads the project and publishes its diagnostics
export function openBallerinaToml(langClient: ExtendedLangClient, projectRoot: string): void {
    const ballerinaTomlFile = path.join(projectRoot, "Ballerina.toml");
    const tomlUri = Uri.file(ballerinaTomlFile).toString();
    // An open toml editor already synced it to the LS: a synthetic open would replace its unsaved edits there
    if (workspace.textDocuments.some(doc => doc.uri.toString() === tomlUri && doc.languageId === "toml")) {
        return;
    }
    try {
        const content = readFileSync(ballerinaTomlFile, "utf8");
        if (content) {
            langClient.didOpen({
                textDocument: {
                    uri: tomlUri,
                    languageId: "toml",
                    version: 1,
                    text: content,
                },
            });
            console.log(`>>> Opened file: ${ballerinaTomlFile}`);
        } else {
            console.error(`>>> No content found for file ${ballerinaTomlFile}`);
        }
    } catch (error) {
        console.error(`Error opening file ${ballerinaTomlFile}:`, error);
    }
}
