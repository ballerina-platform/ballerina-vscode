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

// Host-side fast tests (L1 pure logic + RPC/LS contract). Node environment,
// no VSCode spawn, `vscode` is mocked. Scoped to src/test so it never
// picks up the VSCode-spawning mocha suite under test/. See docs/TEST_GUIDE.md.

module.exports = {
    testEnvironment: 'node',
    // roots covers all of src so coverage lists source files no test loads, at 0%.
    // testMatch keeps test discovery to src/test.
    roots: ['<rootDir>/src'],
    // Integration (L3) tests run in their own job/config — they spawn a real LS. Bundle smoke
    // tests need the built dist/extension.js and run under jest.bundle.config.js.
    testPathIgnorePatterns: ['/node_modules/', '<rootDir>/src/test/integration/', '<rootDir>/src/test/bundle/'],
    transform: {
        '^.+\\.ts$': ['ts-jest', {
            isolatedModules: true,
            tsconfig: { esModuleInterop: true, resolveJsonModule: true, strictNullChecks: false },
        }],
    },
    moduleFileExtensions: ['ts', 'js', 'json', 'node'],
    testMatch: ['<rootDir>/src/test/**/?(*.)+(spec|test).ts'],
    moduleNameMapper: {
        '^vscode$': '<rootDir>/src/test/__mocks__/vscode.ts',
    },
    transformIgnorePatterns: ['<rootDir>/node_modules/(?!(@wso2)/)'],
    collectCoverageFrom: [
        'src/**/*.ts',
        '!src/**/*.d.ts',
        '!src/test/**',
    ],
};
