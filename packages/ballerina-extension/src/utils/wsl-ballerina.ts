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

import { join, sep } from 'path';

export interface WslBallerinaLookup {
    /** Runs `bal home` and returns its output; throws if `bal` cannot be run. */
    runBalHome: () => string;
    exists: (path: string) => boolean;
    globSync: (pattern: string) => string[];
    /** The user's home directory in WSL. */
    home: string | undefined;
    log: (message: string) => void;
}

export interface WslBallerinaInstall {
    /** The `bin` folder of the Linux installation found, ending with a separator; empty if none. */
    distPath: string;
    /**
     * The command to run Ballerina with, when it differs from `<distPath>bal`.
     *
     * `bal home` names a distribution folder, and that distribution's `bin/bal` finds its bundled
     * JDK only through the BALLERINA_HOME variable, which the `bal` launcher on PATH sets. Run
     * directly, it needs JAVA_HOME instead (product-integrator#375). So when `bal home` ran, the
     * launcher is on PATH and is the command to use.
     */
    command?: string;
}

/**
 * Finds a Linux Ballerina installation in WSL: through `bal home` first, then in common
 * installation folders.
 */
export function findWslBallerinaInstall(lookup: WslBallerinaLookup): WslBallerinaInstall {
    try {
        const balHomeOutput = lookup.runBalHome().trim();
        if (balHomeOutput) {
            const wslBinPath = join(balHomeOutput, "bin");
            if (lookup.exists(wslBinPath)) {
                lookup.log(`[VERSION] Using WSL Ballerina installation from 'bal home': ${wslBinPath + sep}`);
                return { distPath: wslBinPath + sep, command: 'bal' };
            }
        }
        return { distPath: "" };
    } catch (error) {
        lookup.log(`[VERSION] Failed to get Ballerina home via 'bal home' command: ${error}`);
    }

    // Fallback to checking common installation paths
    const commonPaths = [
        lookup.home + '/.ballerina/ballerina-home',
        '/usr/lib/ballerina/distributions/ballerina-*',
    ];
    for (const pathPattern of commonPaths) {
        if (pathPattern.includes('*')) {
            for (const match of lookup.globSync(pathPattern)) {
                const binPath = join(match, "bin");
                if (lookup.exists(binPath)) {
                    lookup.log(`[VERSION] Using WSL Ballerina installation from glob pattern: ${binPath + sep}`);
                    return { distPath: binPath + sep };
                }
            }
        } else {
            const binPath = join(pathPattern, "bin");
            if (lookup.exists(binPath)) {
                lookup.log(`[VERSION] Using WSL Ballerina installation from common path: ${binPath + sep}`);
                return { distPath: binPath + sep };
            }
        }
    }
    return { distPath: "" };
}
