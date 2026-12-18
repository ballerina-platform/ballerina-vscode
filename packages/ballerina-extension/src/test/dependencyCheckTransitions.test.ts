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

// Where the visualizer goes after the dependency check, driven through a real xstate machine
// built from the same transitions stateMachine.ts uses.

// The core barrel reaches an ESM-only dependency; the transitions only need its real path helpers.
jest.mock('@wso2/ballerina-core', () => jest.requireActual('@wso2/ballerina-core/lib/utils/path-utils'));

import { createMachine, interpret } from 'xstate';
import type { ProjectDiagnosticsResponse } from '@wso2/ballerina-core';
import {
    DependencyCheckContext,
    DependencyCheckResult,
    createDependencyCheckTransitions,
    getMissingDependencyRoot,
    getVisualizerCheckRoot,
    hasMissingModules,
    needsDependencyCheck,
} from '../features/project/dependency-check-transitions';

const PROJECT = '/work/orders';

/** Runs the check state to its next state with `result`, starting from `context`. */
function route(result: DependencyCheckResult, context: DependencyCheckContext): Promise<{
    target: string;
    context: DependencyCheckContext;
}> {
    const machine = createMachine<DependencyCheckContext>({
        id: 'dependencyCheck',
        initial: 'checkDependencyCompatibility',
        predictableActionArguments: true,
        context,
        states: {
            checkDependencyCompatibility: {
                invoke: {
                    src: () => Promise.resolve(result),
                    onDone: createDependencyCheckTransitions<DependencyCheckContext>()
                }
            },
            resolveMissingDependencies: {},
            checkConnectorUpgrades: {},
            webViewLoading: {}
        }
    });
    return new Promise((resolve) => {
        const service = interpret(machine).onTransition((state) => {
            if (!state.matches('checkDependencyCompatibility')) {
                resolve({ target: String(state.value), context: state.context });
                service.stop();
            }
        });
        service.start();
    });
}

function contextWith(overrides: Partial<DependencyCheckContext>): DependencyCheckContext {
    return {
        projectPath: PROJECT,
        dependenciesResolved: false,
        connectorUpgradesCheckedPaths: new Set(),
        ...overrides
    };
}

describe('routing after the dependency check', () => {
    const cases: {
        name: string;
        result: DependencyCheckResult;
        context: Partial<DependencyCheckContext>;
        target: string;
        dependenciesResolved: boolean;
    }[] = [
        {
            name: 'blocked skips the startup build and the connector prompt, and is checked again next time',
            result: 'blocked', context: {},
            target: 'webViewLoading', dependenciesResolved: false
        },
        {
            name: 'compatible runs the startup build when dependencies are unresolved',
            result: 'compatible', context: {},
            target: 'resolveMissingDependencies', dependenciesResolved: false
        },
        {
            name: 'compatible with dependencies resolved goes to the connector prompt',
            result: 'compatible', context: { dependenciesResolved: true },
            target: 'checkConnectorUpgrades', dependenciesResolved: true
        },
        {
            name: 'compatible with everything done goes straight to the view',
            result: 'compatible',
            context: { dependenciesResolved: true, connectorUpgradesCheckedPaths: new Set([PROJECT]) },
            target: 'webViewLoading', dependenciesResolved: true
        },
    ];

    it.each(cases)('$name', async ({ result, context, target, dependenciesResolved }) => {
        const next = await route(result, contextWith(context));
        expect(next.target).toBe(target);
        expect(next.context.dependenciesResolved).toBe(dependenciesResolved);
    });
});

describe('check root', () => {
    it('is the workspace when there is one, else the package', () => {
        expect(getVisualizerCheckRoot({ workspacePath: '/work', projectPath: PROJECT })).toBe('/work');
        expect(getVisualizerCheckRoot({ projectPath: PROJECT })).toBe(PROJECT);
        expect(getVisualizerCheckRoot({})).toBeUndefined();
    });

    it('treats one root reached by different spellings as the same key', () => {
        expect(getVisualizerCheckRoot({ projectPath: 'C:\\work\\orders\\' })).toBe('c:\\work\\orders');
    });

    it('runs on every navigation with a root, so a lock changed since the last check is seen', () => {
        expect(needsDependencyCheck({ projectPath: PROJECT })).toBe(true);
        expect(needsDependencyCheck({ workspacePath: '/work' })).toBe(true);
        expect(needsDependencyCheck({})).toBe(false);
    });
});

describe('startup build root', () => {
    it('is the package, else the workspace, so the workspace overview still resolves every member', () => {
        expect(getMissingDependencyRoot({ workspacePath: '/work', projectPath: PROJECT })).toBe(PROJECT);
        expect(getMissingDependencyRoot({ workspacePath: '/work' })).toBe('/work');
        expect(getMissingDependencyRoot({})).toBeUndefined();
    });
});

describe('missing modules in the project diagnostics', () => {
    const MISSING = "cannot resolve module 'ballerinax/kafka as kafka'";

    function diagnostic(message: string) {
        return { message, range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } } };
    }

    // The LS sends errorDiagnosticMap as a plain object keyed by file URI, not as the Map the type declares
    function response(files: Record<string, string[]>, errorMsg?: string): ProjectDiagnosticsResponse {
        const errorDiagnosticMap = Object.fromEntries(
            Object.entries(files).map(([uri, messages]) => [uri, messages.map(diagnostic)])
        ) as unknown as ProjectDiagnosticsResponse['errorDiagnosticMap'];
        return { errorDiagnosticMap, errorMsg };
    }

    const cases: { name: string; diagnostics: ProjectDiagnosticsResponse; missing: boolean }[] = [
        { name: 'an empty response', diagnostics: {}, missing: false },
        { name: 'no files', diagnostics: response({}), missing: false },
        { name: 'only unrelated errors', diagnostics: response({ 'a.bal': ['undefined symbol \'x\''] }), missing: false },
        { name: 'a missing module in the first file', diagnostics: response({ 'a.bal': [MISSING] }), missing: true },
        {
            name: 'a missing module in a later file of a later member',
            diagnostics: response({ 'pkgA/a.bal': ['undefined symbol \'x\''], 'pkgB/b.bal': ['unused variable', MISSING] }),
            missing: true
        },
        { name: 'a compilation failure for a missing module', diagnostics: { errorMsg: `failed: ${MISSING}` }, missing: true },
        { name: 'an unrelated compilation failure', diagnostics: { errorMsg: 'java.lang.NullPointerException' }, missing: false },
    ];

    it.each(cases)('$name -> $missing', ({ diagnostics, missing }) => {
        expect(hasMissingModules(diagnostics)).toBe(missing);
    });
});
