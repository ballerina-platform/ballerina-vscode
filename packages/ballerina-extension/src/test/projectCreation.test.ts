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
 * What a project create writes to disk, for every route the Create flows take through
 * `createBIComponent`: a standalone integration or library, a new project (workspace) with its
 * first package, a package added to an existing project (pointed at or browsed into), and
 * converting the open integration into a project.
 *
 * Runs the real `utils/bi.ts` on temp directories. Only the language server notification
 * (`writeBallerinaFileDidOpen` becomes a plain write) and modules that need a running extension
 * are mocked.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { parse } from '@iarna/toml';
import type { ProjectRequest } from '@wso2/ballerina-core';

const writeFile = (filePath: string, content: string) => {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
};
jest.mock('../utils/modification', () => ({
    applyModifications: jest.fn(),
    modifyFileContent: jest.fn(),
    writeBallerinaFileDidOpen: (filePath: string, content: string) => writeFile(filePath, content),
    writeBallerinaFileSilent: (filePath: string, content: string) => writeFile(filePath, content),
}));
const openProject: { projectPath?: string } = {};
jest.mock('../stateMachine', () => ({
    StateMachine: { context: () => openProject, langClient: () => ({ didChange: jest.fn() }) },
    history: {},
    openView: jest.fn(),
}));
jest.mock('../BalExtensionContext', () => ({
    extension: { ballerinaExtInstance: { ballerinaVersion: 'Ballerina 2201.13.1 (Swan Lake Update 13)' } },
}));
jest.mock('../utils/config', () => ({ VALIDATOR_PACKAGE_NAME: 'wso2/strict.library', getProjectTomlValues: jest.fn() }));
jest.mock('../utils/logger', () => ({ debug: jest.fn() }));
jest.mock('../utils/runCommand', () => ({ runBackgroundTerminalCommand: jest.fn(async () => undefined) }));
jest.mock('../features/ai/migration/orchestrator', () => ({ scheduleMigrationEnhancement: jest.fn(), writeEnhanceToml: jest.fn() }));
jest.mock('../features/bi/startup-progress', () => ({ writePendingIntegrationPointer: jest.fn() }));
jest.mock('@wso2/wso2-cloud-client', () => ({ toContextDocument: jest.fn((entries: unknown) => entries) }));
jest.mock('@wso2/syntax-tree', () => ({ STKindChecker: {} }));
// The barrel pulls in vscode-ws-jsonrpc; creation only needs the path helpers.
jest.mock('@wso2/ballerina-core', () => ({ ...jest.requireActual('@wso2/ballerina-core/lib/utils/path-utils'), EVENT_TYPE: {} }));

import { createBIComponent } from '../utils/bi';

/** Files every new package gets, integration or library. */
const PACKAGE_FILES = ['Ballerina.toml', 'connections.bal', 'config.bal', 'types.bal', 'agents.bal', 'functions.bal',
    'data_mappings.bal', '.vscode/settings.json', '.vscode/launch.json', '.gitignore'];
const INTEGRATION_ONLY = ['main.bal', 'automation.bal'];
const LIBRARY_ONLY = ['lib.bal'];

type Toml = Record<string, any>;
const readToml = (dir: string): Toml => parse(fs.readFileSync(path.join(dir, 'Ballerina.toml'), 'utf8')) as Toml;

let root: string;
beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'bi-create-'));
    delete openProject.projectPath;
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function request(overrides: Partial<ProjectRequest>): ProjectRequest {
    return {
        projectName: 'Order Service',
        packageName: 'order_service',
        orgName: 'acme',
        projectPath: root,
        createDirectory: true,
        ...overrides,
    };
}

/** A standalone package already on disk, as an earlier create would have left it. */
async function existingStandalone(name: string): Promise<string> {
    return (await createBIComponent(request({ projectName: name, packageName: name }))).packageRoot;
}

/** A project (workspace) already on disk with one package. */
async function existingWorkspace(): Promise<string> {
    const { openRoot } = await createBIComponent(request({ projectPath: path.join(root, 'shop'), newProject: true, workspaceName: 'Shop' }));
    return openRoot;
}

/**
 * Each create route, with what the user entered and what it must produce. `setup` builds what
 * is already on disk and returns the request.
 */
const ROUTES: Array<{ name: string; isLibrary: boolean; inWorkspace: boolean; setup: () => Promise<ProjectRequest> }> = [
    { name: 'standalone integration', isLibrary: false, inWorkspace: false, setup: async () => request({}) },
    { name: 'standalone library', isLibrary: true, inWorkspace: false, setup: async () => request({ isLibrary: true }) },
    {
        name: 'new project with an integration', isLibrary: false, inWorkspace: true,
        setup: async () => request({ projectPath: path.join(root, 'shop'), newProject: true, workspaceName: 'Shop' }),
    },
    {
        name: 'new project with a library', isLibrary: true, inWorkspace: true,
        setup: async () => request({ projectPath: path.join(root, 'shop'), newProject: true, workspaceName: 'Shop', isLibrary: true }),
    },
    {
        name: 'integration added to a project the user pointed at', isLibrary: false, inWorkspace: true,
        setup: async () => {
            const workspace = await existingWorkspace();
            return request({ projectPath: path.dirname(workspace), directoryName: path.basename(workspace), projectName: 'Billing', packageName: 'billing' });
        },
    },
    {
        name: 'library added to a project the user browsed into', isLibrary: true, inWorkspace: true,
        setup: async () => request({ projectPath: await existingWorkspace(), projectName: 'Utils', packageName: 'utils', isLibrary: true }),
    },
    {
        name: 'open integration converted into a project with a new integration', isLibrary: false, inWorkspace: true,
        setup: async () => {
            openProject.projectPath = await existingStandalone('legacy');
            return request({ projectPath: path.join(root, 'converted'), convertToWorkspace: true, workspaceName: 'Converted' });
        },
    },
];

describe('createBIComponent writes a valid project for every create route', () => {
    it.each(ROUTES)('$name', async ({ isLibrary, inWorkspace, setup }) => {
        const req = await setup();
        const { packageRoot, openRoot } = await createBIComponent(req);

        // The package: every skeleton file, the kind-specific ones, and a Ballerina.toml that
        // parses and carries what the user entered.
        const expected = [...PACKAGE_FILES, ...(isLibrary ? LIBRARY_ONLY : INTEGRATION_ONLY)];
        const unexpected = isLibrary ? INTEGRATION_ONLY : LIBRARY_ONLY;
        expect(expected.filter((file) => !fs.existsSync(path.join(packageRoot, file)))).toEqual([]);
        expect(unexpected.filter((file) => fs.existsSync(path.join(packageRoot, file)))).toEqual([]);
        expect(readToml(packageRoot)).toEqual({
            package: { org: req.orgName, name: req.packageName, version: '0.1.0', distribution: '2201.13.1', title: req.projectName },
            'build-options': { sticky: true },
        });

        // Where the window opens: the package itself, or the project that lists it.
        if (!inWorkspace) {
            expect(openRoot).toBe(packageRoot);
            return;
        }
        expect(path.dirname(packageRoot)).toBe(openRoot);
        const workspace = readToml(openRoot).workspace;
        expect(workspace).toBeDefined();
        expect(workspace.packages).toContain(path.basename(packageRoot));
        // Every package the project lists exists and is a package.
        for (const listed of workspace.packages as string[]) {
            expect(readToml(path.join(openRoot, listed)).package).toBeDefined();
        }
    });
});

describe('createBIComponent around existing projects', () => {
    it('gives a second package of the same name its own folder instead of overwriting the first', async () => {
        const workspace = await existingWorkspace();
        const first = path.join(workspace, 'order_service');
        fs.writeFileSync(path.join(first, 'main.bal'), 'service on new http:Listener(9090) {}\n');

        const { packageRoot } = await createBIComponent(request({ projectPath: workspace }));

        expect(packageRoot).toBe(path.join(workspace, 'order_service_2'));
        expect(fs.readFileSync(path.join(first, 'main.bal'), 'utf8')).toContain('9090');
        expect(readToml(workspace).workspace.packages).toEqual(['order_service', 'order_service_2']);
    });

    it('keeps the converted integration in the new project and lists both packages', async () => {
        const legacy = await existingStandalone('legacy');
        openProject.projectPath = legacy;

        const { openRoot } = await createBIComponent(request({ projectPath: path.join(root, 'converted'), convertToWorkspace: true, workspaceName: 'Converted' }));

        expect(fs.existsSync(legacy)).toBe(false);
        expect(readToml(path.join(openRoot, 'legacy')).package.name).toBe('legacy');
        expect(readToml(openRoot).workspace).toEqual({ title: 'Converted', packages: ['legacy', 'order_service'] });
    });

    it('refuses to create a project on top of an integration', async () => {
        const existing = await existingStandalone('orders');
        await expect(createBIComponent(request({ projectPath: existing, newProject: true, workspaceName: 'Shop' })))
            .rejects.toThrow('already exists');
        expect(readToml(existing).workspace).toBeUndefined();
    });

    it('refuses to convert into a folder inside the integration being converted', async () => {
        openProject.projectPath = await existingStandalone('legacy');
        await expect(createBIComponent(request({ projectPath: path.join(openProject.projectPath, 'nested'), convertToWorkspace: true })))
            .rejects.toThrow('cannot be inside');
        expect(fs.existsSync(path.join(openProject.projectPath, 'Ballerina.toml'))).toBe(true);
    });

    it.each(['..', `x${path.sep}y`, ''])('refuses an unsafe folder name %j', async (directoryName) => {
        await expect(createBIComponent(request({ directoryName }))).rejects.toThrow();
        expect(fs.readdirSync(root)).toEqual([]);
    });
});
