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

import { SyntaxTree } from "@wso2/ballerina-core";
import { CaptureBindingPattern, ModulePart, STKindChecker } from "@wso2/syntax-tree";
import * as fs from "fs";
import * as yaml from "js-yaml";
import * as path from "path";
import * as vscode from "vscode";
import { Uri, WorkspaceEdit, workspace } from "vscode";
import { StateMachine } from "../../../stateMachine";
import { getRepoRoot, ProxyConfigEnvVars } from "../platform-utils";

/** Devant's name, as WSO2 Integrator reports the platform in its configuration. */
export { DEVANT_PLATFORM } from "@wso2/ballerina-core/lib/rpc-types/platform-ext/interfaces";

const API_DEFINITION_EXTENSIONS = new Set([".yaml", ".yml", ".json"]);

/** The API definition the person picked, as text. It is sent to Devant, so only a YAML or JSON file is read. */
export async function readApiDefinition(filePath: string): Promise<string> {
    if (!API_DEFINITION_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
        throw new Error("The API definition has to be a .yaml, .yml or .json file.");
    }
    return fs.promises.readFile(filePath, { encoding: "utf-8" });
}

/** The header Devant's gateway takes an API key in. */
export const DEVANT_API_KEY_HEADER = "Choreo-API-Key";

const importBalHttp = () => `import ballerina/http;\n`;

/** The proxy configurables a connection to an organization or project service routes through in a local run. */
const proxyConfigurable = () => `
configurable string? ${ProxyConfigEnvVars.proxyHost.varName} = ();
configurable int? ${ProxyConfigEnvVars.proxyPort.varName} = ();
http:ProxyConfig? ${ProxyConfigEnvVars.proxyConfig.varName} = ${ProxyConfigEnvVars.proxyHost.varName} is string && ${ProxyConfigEnvVars.proxyPort.varName} is int ? { host: <string> ${ProxyConfigEnvVars.proxyHost.varName}, port: <int> ${ProxyConfigEnvVars.proxyPort.varName} } : ();
\n`;

/** The WSO2 Cloud connections the project's `component.yaml` records, by name: the ones its code was linked to. */
export function linkedConnectionNames(projectPath: string): Set<string> {
    const names = new Set<string>();
    for (const dir of [".wso2", ".choreo"]) {
        const file = path.join(projectPath, dir, "component.yaml");
        if (!fs.existsSync(file)) {
            continue;
        }
        try {
            const content = yaml.load(fs.readFileSync(file, "utf8")) as
                | { dependencies?: Record<"connectionReferences" | "serviceReferences", { name?: string }[] | undefined> }
                | undefined;
            const references = [...(content?.dependencies?.connectionReferences ?? []), ...(content?.dependencies?.serviceReferences ?? [])];
            for (const reference of references) {
                if (reference?.name) {
                    names.add(reference.name);
                }
            }
        } catch (err) {
            console.warn(`Could not read ${file}: ${err}`);
        }
    }
    return names;
}

/** Adds the proxy configurables to `config.bal`, with the http import, unless they are there. */
export const addProxyConfigurable = async (configBalFileUri: Uri) => {
    const configBalEdits = new WorkspaceEdit();

    const syntaxTree = (await StateMachine.context().langClient.getSyntaxTree({
        documentIdentifier: { uri: configBalFileUri.toString() },
    })) as SyntaxTree;
    if (
        !(syntaxTree?.syntaxTree as ModulePart)?.imports?.some((item) => item.source?.includes("import ballerina/http"))
    ) {
        configBalEdits.insert(configBalFileUri, new vscode.Position(0, 0), importBalHttp());
    }

    if (
        !(syntaxTree?.syntaxTree as ModulePart)?.members?.find(
            (member) =>
                STKindChecker.isModuleVarDecl(member) &&
                (member.typedBindingPattern?.bindingPattern as CaptureBindingPattern)?.variableName?.value ===
                    ProxyConfigEnvVars.proxyConfig.varName,
        )
    ) {
        const newConfigEditLine = (syntaxTree?.syntaxTree?.position?.endLine ?? 0) + 1;
        configBalEdits.insert(configBalFileUri, new vscode.Position(newConfigEditLine, 0), proxyConfigurable());
    }

    await workspace.applyEdit(configBalEdits);
};

/** Whether the repository holding `projectPath` has a context file, `.wso2/context.yaml` or the older `.choreo/context.yaml`. */
export const hasDevantContextYaml = (projectPath: string): boolean => {
    try {
        const repoRoot = getRepoRoot(projectPath);
        if (!repoRoot) {
            return false;
        }
        return [".wso2", ".choreo"].some((dir) => fs.existsSync(path.join(repoRoot, dir, "context.yaml")));
    } catch {
        return false;
    }
};
