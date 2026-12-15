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

/**
 * @jest-environment node
 */

import { exec, execSync } from 'child_process';
import { isIntegrationRunningAt } from '../features/project/integration-runner-state';
import { waitForBallerinaService } from '../features/tryit/utils';

jest.mock('child_process', () => ({ exec: jest.fn(), execSync: jest.fn() }));
jest.mock('../features/project/integration-runner-state', () => ({ isIntegrationRunningAt: jest.fn() }));
jest.mock('../utils', () => ({ debug: jest.fn() }));

const psOutput = (stdout: string) =>
    (exec as unknown as jest.Mock).mockImplementation((_cmd, cb) => cb(null, stdout));

describe('waitForBallerinaService', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        psOutput('');
        (execSync as jest.Mock).mockReturnValue('n*:8000\n');
    });

    afterEach(() => jest.useRealTimers());

    it('resolves once the run listens on a port, however long it takes', async () => {
        (isIntegrationRunningAt as jest.Mock).mockReturnValue(true);
        const wait = waitForBallerinaService('/proj');
        await jest.advanceTimersByTimeAsync(60_000);
        psOutput('java 123 java -XX:HeapDumpPath=/proj');
        await jest.advanceTimersByTimeAsync(500);
        await expect(wait).resolves.toBeUndefined();
    });

    it('rejects when the run ends before a service listens', async () => {
        (isIntegrationRunningAt as jest.Mock).mockReturnValueOnce(true).mockReturnValue(false);
        const wait = expect(waitForBallerinaService('/proj')).rejects.toThrow('stopped before a service started');
        await jest.advanceTimersByTimeAsync(1_000);
        await wait;
    });

    it('keeps waiting while the run is not registered yet, then times out', async () => {
        (isIntegrationRunningAt as jest.Mock).mockReturnValue(false);
        const wait = expect(waitForBallerinaService('/proj')).rejects.toThrow('within 3 minutes');
        await jest.advanceTimersByTimeAsync(3 * 60 * 1000 + 500);
        await wait;
    });
});
