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

import { commands, Disposable, ExtensionContext, extensions, TextDocument, window, workspace } from "vscode";

// The extension registers the `toml` language and serves it from the language server, but ships no
// TOML grammar, so highlighting needs another extension. It used to be packed; it is recommended
// instead so installing Ballerina never asks the user to trust an unverified publisher.
export const RECOMMENDED_TOML_EXTENSION_ID = "tamasfe.even-better-toml";
export const TOML_RECOMMENDATION_DISMISSED_KEY = "ballerina.tomlExtensionRecommendation.dismissed";

const TOML_LANGUAGE_ID = "toml";
const VIEW_EXTENSION = "View Extension";
const DONT_SHOW_AGAIN = "Don't Show Again";

/** True when any of the given extensions contributes a grammar for the `toml` language. */
export function hasTomlGrammar(installed: readonly { readonly packageJSON?: unknown }[]): boolean {
    return installed.some((ext) => {
        const grammars = (ext.packageJSON as { contributes?: { grammars?: unknown } } | undefined)
            ?.contributes?.grammars;
        return Array.isArray(grammars)
            && grammars.some((grammar) => (grammar as { language?: unknown } | null)?.language === TOML_LANGUAGE_ID);
    });
}

function isLocalTomlDocument(document: TextDocument): boolean {
    return document.languageId === TOML_LANGUAGE_ID && document.uri.scheme === "file";
}

/**
 * Recommends a TOML extension the first time a TOML file opens in a session, unless one that
 * highlights TOML is already installed (WSO2 Integrator bundles one) or the user opted out.
 */
export function activate(context: ExtensionContext) {
    if (context.globalState.get<boolean>(TOML_RECOMMENDATION_DISMISSED_KEY)) {
        return;
    }

    let listener: Disposable | undefined;
    const recommendOnce = (document: TextDocument) => {
        if (!listener || !isLocalTomlDocument(document)) {
            return;
        }
        listener.dispose();
        listener = undefined;
        if (hasTomlGrammar(extensions.all)) {
            return;
        }
        window.showInformationMessage(
            "Install a TOML extension to get syntax highlighting in Ballerina.toml and Config.toml files.",
            VIEW_EXTENSION,
            DONT_SHOW_AGAIN
        ).then((selection) => {
            if (selection === VIEW_EXTENSION) {
                commands.executeCommand("extension.open", RECOMMENDED_TOML_EXTENSION_ID);
            } else if (selection === DONT_SHOW_AGAIN) {
                context.globalState.update(TOML_RECOMMENDATION_DISMISSED_KEY, true);
            }
        });
    };

    listener = workspace.onDidOpenTextDocument(recommendOnce);
    context.subscriptions.push({ dispose: () => listener?.dispose() });
    workspace.textDocuments.forEach(recommendOnce);
}
