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
import { findWslBallerinaInstall, WslBallerinaLookup } from '../utils/wsl-ballerina';

const HOME = '/home/user';
const DISTRIBUTION = `${HOME}/.ballerina/ballerina-home/distributions/ballerina-2201.12.9`;
const LAUNCHER_HOME = `${HOME}/.ballerina/ballerina-home`;
const SYSTEM_DISTRIBUTION = '/usr/lib/ballerina/distributions/ballerina-2201.12.9';

function lookup(options: { balHome?: string; balMissing?: boolean; existing?: string[]; globMatches?: string[] }): WslBallerinaLookup {
    const existing = new Set(options.existing ?? []);
    return {
        runBalHome: () => {
            if (options.balMissing) {
                throw new Error('bal: command not found');
            }
            return `${options.balHome ?? ''}\n`;
        },
        exists: (path) => existing.has(path),
        globSync: () => options.globMatches ?? [],
        home: HOME,
        log: () => undefined
    };
}

const bin = (folder: string) => join(folder, 'bin') + sep;

describe('findWslBallerinaInstall', () => {
    // product-integrator#375: the distribution's bin/bal finds its JDK only through BALLERINA_HOME,
    // which the launcher on PATH sets, so the launcher must be the command.
    it('uses the bal launcher on PATH when bal home names a distribution', () => {
        const install = findWslBallerinaInstall(lookup({ balHome: DISTRIBUTION, existing: [join(DISTRIBUTION, 'bin')] }));
        expect(install).toEqual({ distPath: bin(DISTRIBUTION), command: 'bal' });
    });

    it('finds nothing when the folder bal home names has no bin folder', () => {
        const install = findWslBallerinaInstall(lookup({ balHome: DISTRIBUTION, existing: [join(LAUNCHER_HOME, 'bin')] }));
        expect(install).toEqual({ distPath: '' });
    });

    it('falls back to the installation in the home folder when bal cannot run, without naming a command', () => {
        const install = findWslBallerinaInstall(lookup({ balMissing: true, existing: [join(LAUNCHER_HOME, 'bin')] }));
        expect(install).toEqual({ distPath: bin(LAUNCHER_HOME) });
    });

    it('falls back to a system distribution when bal cannot run and the home folder has none', () => {
        const install = findWslBallerinaInstall(lookup({
            balMissing: true,
            globMatches: [SYSTEM_DISTRIBUTION],
            existing: [join(SYSTEM_DISTRIBUTION, 'bin')]
        }));
        expect(install).toEqual({ distPath: bin(SYSTEM_DISTRIBUTION) });
    });

    it('finds nothing when bal cannot run and no installation exists', () => {
        expect(findWslBallerinaInstall(lookup({ balMissing: true }))).toEqual({ distPath: '' });
    });
});
