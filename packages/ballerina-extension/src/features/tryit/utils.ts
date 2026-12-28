/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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

import { execFile, execSync } from 'child_process';
import { debug } from '../../utils';
import * as os from 'os';
import * as fs from 'fs';
import * as vscode from 'vscode';

export const TRYIT_TEMPLATE = `/*
### {{#if isResourceMode}}Try Resource: '{{resourceMethod}} {{resourcePath}}'{{else}}Try Service: '{{serviceName}}' (http://localhost:{{port}}{{trim basePath}}){{/if}}
{{info.description}}
*/

{{#each paths}}
{{#each this}}
{{#unless ../../isResourceMode}}/*
#### {{uppercase @key}} {{@../key}}

{{#if parameters}}
{{#with (groupParams parameters)}}
{{#if path}}
**Path Parameters:**
{{#each path}}
- \`{{name}}\` [{{schema.type}}]{{#if description}} - {{description}}{{/if}}{{#if required}} (Required){{/if}}
{{/each}}
{{/if}}

{{#if query}}
**Query Parameters:**
{{#each query}}
- \`{{name}}\` [{{schema.type}}]{{#if description}} - {{description}}{{/if}}{{#if required}} (Required){{/if}}
{{/each}}
{{/if}}

{{#if header}}
**Header Parameters:**
{{#each header}}
- \`{{name}}\` [{{schema.type}}]{{#if description}} - {{description}}{{/if}}{{#if required}} (Required){{/if}}
{{/each}}
{{/if}}
{{/with}}
{{/if}}
*/
{{/unless}}
###
{{uppercase @key}} http://localhost:{{../../port}}{{trim ../../basePath}}{{{@../key}}}{{queryParams parameters}}{{#if parameters}}{{headerParams parameters}}{{/if}}
{{#if requestBody}}Content-Type: {{getContentType requestBody}}

{{generateRequestBody requestBody}}
{{/if}}

{{/each}}
{{/each}}`;

export const HTTPYAC_CONFIG_TEMPLATE = `
const fs = require('fs');
const path = require('path');

// Define the log file path relative to the config file location
const LOG_FILE_PATH = path.join(__dirname, '{{errorLogFile}}');

// Helper function to format error groups
const formatErrorGroup = (title, params) => {
  if (params.length === 0) return '';
  return \`\${title}:\\n\${params.map(p => \`  - \${p}\`).join('\\n')}\\n\`;
};

module.exports = {
  configureHooks: function (api) {
    api.hooks.onRequest.addHook('validatePlaceholders', function (request) {
      const missingParams = {
        path: [],
        query: [],
        header: []
      };

      // Check URL path parameters
      const url = new URL(request.url);
      const decodedPath = decodeURIComponent(url.pathname);
      const pathParamRegex = /[{]([^{}]+)[}]/g;
      const pathMatches = [...decodedPath.matchAll(pathParamRegex)];
      
      pathMatches.forEach(match => {
        missingParams.path.push(match[1]);
      });

      // Check query parameters
      for (const [key, value] of url.searchParams.entries()) {
        if (value === '{?}') {
          missingParams.query.push(key);
        }
      }

      // Check headers
      for (const [key, value] of Object.entries(request.headers || {})) {
        if (value === '{?}') {
          missingParams.header.push(key);
        }
      }

      // Check if any parameters are missing
      const hasMissingParams = Object.values(missingParams)
        .some(group => group.length > 0);

      if (hasMissingParams) {
        const errorMessage = [
          \`Request to "\${request.url}" has missing required parameters:\\n\`,
          formatErrorGroup('Path Parameters', missingParams.path),
          formatErrorGroup('Query Parameters', missingParams.query),
          formatErrorGroup('Header Parameters', missingParams.header),
          '\\nPlease provide values for these parameters before sending the request.'
        ].filter(Boolean).join('\\n');

        // Write to log file
        fs.writeFileSync(LOG_FILE_PATH, errorMessage, 'utf8');
      }
    });
  }
};`;

// Retrieve the platform-specific commands
const platform = os.platform();

export interface Process {
    processName: string;
    pid: string;
    command: string;
    ports: number[];
}

const canonicalPathCache = new Map<string, string>();

export function findRunningBallerinaProcesses(projectPath: string): Promise<Process[]> {
    // Match the canonical path the JVM records for -XX:HeapDumpPath
    // (case-insensitive filesystems can hand us a differently-cased path).
    let resolvedPath = canonicalPathCache.get(projectPath);
    if (!resolvedPath) {
        try { resolvedPath = fs.realpathSync.native(projectPath); } catch { resolvedPath = projectPath; }
        canonicalPathCache.set(projectPath, resolvedPath);
    }

    // Execute the 'ps' command to retrieve running processes with command
    const searchStr = `-XX:HeapDumpPath=${resolvedPath}`;
    return new Promise((resolve, reject) => {
        const [command, args] = getPSCommand(platform);
        // A UTF-8 locale stops macOS ps from escaping non-ASCII path characters.
        const env = { ...process.env, LC_ALL: 'C.UTF-8', BAL_PS_SEARCH: searchStr };
        execFile(command, args, { env, maxBuffer: 16 * 1024 * 1024 }, (error, stdout) => {
            if (error) {
                debug(`Failed to detect running Ballerina processes: ${error.message}`);
                return reject(error);
            }

            // Parse the output of the 'ps' command
            const out = stdout.trim().split('\n');
            const processes = platform === 'win32'
                ? out.slice(out.length - 1) // Exclude the header row
                : out.filter(line => line.toLowerCase().includes(searchStr.toLowerCase()));

            // Extract the service name, PID, and command information
            let balProcesses = processes.map((service) => {
                const [, processName, pid, command] = service.trim().match(/(\S+)\s+(\d+)\s+(.+)/) || [];
                const ports = pid ? getServicePorts(pid) : [];
                return { processName, pid, command, ports };
            });

            // Display the service information
            balProcesses = balProcesses.filter((process) => process.ports && process.ports.length > 0);
            if (balProcesses.length > 0) {
                debug(`Found ${balProcesses.length} Ballerina process(es) with listening ports`);
                balProcesses.forEach((service) => {
                    debug(`Process ${service.pid} listening on port(s): ${service.ports.join(', ')}`);
                });
            }

            return resolve(balProcesses);
        });
    });
}

// Function to retrieve the port information of services using the related Ballerina program's process ID (PID)
function getServicePorts(pid: string): number[] {
    try {
        const output: string = execSync(getLSOFCommand(platform, pid), { encoding: 'utf-8' });
        if (isNaN(output.trim() as any)) {
            const listeningConnectionRegex = /^n(?:\*|localhost):(\d+)\b$/;
            let ports: number[];
            if (platform === "win32") {
                ports = output
                    .trim()
                    .split(/\r?\n/)
                    .map(line => parseInt(line.trim()))
                    .filter((port): port is number => port !== null);
            } else {
                ports = output
                    .split(/\r?\n/)
                    .map(line => line.trim())
                    .filter(line => listeningConnectionRegex.test(line))
                    .map(line => {
                        const match = line.match(listeningConnectionRegex);
                        return match ? parseInt(match[1]) : null; // Convert port number to integer
                    })
                    .filter((port): port is number => port !== null);
            }
            return ports;
        } else {
            return [parseInt(output.trim())];
        }
    } catch (error) {
        // ignore port retrieval errors as some processes may not have listening ports
    }
    return [];
}

// WQL LIKE escaping: \ and ' get a backslash; [ % _ go in brackets.
const WINDOWS_PS_SCRIPT = String.raw`$v = $env:BAL_PS_SEARCH -replace "[\\']", '\$0' -replace '[\[%_]', '[$0]'; Get-CimInstance Win32_Process -Filter "CommandLine LIKE '%$v%'" | Format-Table Name,ProcessId,commandLine | Out-String -Width 512`;

// Function to get the platform-specific 'ps' command
// No shell: the project path reaches PowerShell only through BAL_PS_SEARCH, never as command text.
function getPSCommand(platform: string): [string, string[]] {
    switch (platform) {
        case 'darwin':
            return ['ps', ['-A', '-o', 'comm,pid,command']];
        case 'linux':
            return ['ps', ['-A', '-o', 'comm,pid,cmd']];
        case 'win32':
            return ['powershell', ['-command', WINDOWS_PS_SCRIPT]];
        default:
            throw new Error(`Unsupported platform: ${platform}`);
    }
}

// Function to get the platform-specific 'lsof' command
function getLSOFCommand(platform: string, pid: string): string {
    switch (platform) {
        case 'darwin':
            return `lsof -a -i -p ${pid} -P -F nP`;
        case 'linux':
            return `lsof -a -i -p ${pid} -P -F nP`;
        case 'win32':
            return `powershell -command "Get-NetTCPConnection -OwningProcess ${pid} | Where-Object { $_.State -eq 'Listen' } | Select-Object -ExpandProperty LocalPort"`;
        default:
            throw new Error(`Unsupported platform: ${platform}`);
    }
}

// Only macOS lets the agent's IPv6 wildcard socket share a port with another process bound to 127.0.0.1; Linux fails the bind.
export async function getPortConflictMessage(projectPath: string, port: number): Promise<string | undefined> {
    if (platform !== 'darwin') {
        return undefined;
    }
    try {
        const ownPids = (await findRunningBallerinaProcesses(projectPath)).map(p => p.pid);
        const otherPids = new Set(execSync(`lsof -nP -iTCP:${port} -sTCP:LISTEN -t`, { encoding: 'utf-8' })
            .split(/\r?\n/)
            .map(pid => pid.trim())
            .filter(pid => pid && !ownPids.includes(pid)));
        if (otherPids.size > 0) {
            return `Port ${port} is also in use by another process (PID ${[...otherPids].join(', ')}). Stop that process or change the agent's port.`;
        }
    } catch (error) {
        debug(`Skipped the port conflict check for port ${port}: ${error}`);
    }
    return undefined;
}

const SERVICE_START_TIMEOUT_MS = 120_000;
// Each poll spawns `ps`, and a blocking `lsof` per matched process: poll often for the first ten
// seconds, when most services come up, and less often after that.
const SERVICE_FAST_POLL_MS = 100;
const SERVICE_FAST_POLL_PERIOD_MS = 10_000;
const SERVICE_SLOW_POLL_MS = 500;

/**
 * Waits until a Ballerina process for `projectDir` listens on a port. Building and starting an
 * integration often takes longer than ten seconds, so the wait lasts as long as `session`, the run
 * that starts the service: it gives up when that session ends, or after two minutes.
 */
export async function waitForBallerinaService(projectDir: string, session?: vscode.DebugSession): Promise<void> {
    let sessionEnded = false;
    const sessionListener = session && vscode.debug.onDidTerminateDebugSession(ended => {
        if (ended.id === session.id) {
            sessionEnded = true;
        }
    });

    try {
        const startedAt = Date.now();
        const deadline = startedAt + SERVICE_START_TIMEOUT_MS;
        while (Date.now() < deadline) {
            const runningProcesses = await findRunningBallerinaProcesses(projectDir);
            if (runningProcesses.length > 0) {
                return;
            }
            if (sessionEnded) {
                throw new Error('The run ended before the Ballerina service(s) started');
            }
            const interval = Date.now() - startedAt < SERVICE_FAST_POLL_PERIOD_MS ? SERVICE_FAST_POLL_MS : SERVICE_SLOW_POLL_MS;
            await new Promise(resolve => setTimeout(resolve, interval));
        }
        throw new Error('Timed out waiting for Ballerina service(s) to start');
    } finally {
        sessionListener?.dispose();
    }
}

/**
 * Centralized error handling function for Try It feature
 */
export function handleError(error, context: string, showToUser = true): void {
    const errorMessage = error instanceof Error ? error.message : String(error);

    if (showToUser) {
        vscode.window.showErrorMessage(`${context}: ${errorMessage}`);
    }

    console.error(`[${context}]`, error);
}

/**
 * Singleton class to manage the language client reference
 */
export class ClientManager {
    private static instance: ClientManager;
    private langClient: any = undefined;

    private constructor() { }

    public static getInstance(): ClientManager {
        if (!ClientManager.instance) {
            ClientManager.instance = new ClientManager();
        }
        return ClientManager.instance;
    }

    public setClient(client: any): void {
        this.langClient = client;
    }

    public getClient(): any {
        if (!this.langClient) {
            throw new Error('Language client is not initialized');
        }
        return this.langClient;
    }

    public hasClient(): boolean {
        return !!this.langClient;
    }
}

// Export singleton instance
export const clientManager = ClientManager.getInstance();
