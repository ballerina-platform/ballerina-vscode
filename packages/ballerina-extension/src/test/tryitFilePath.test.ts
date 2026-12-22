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
 *
 * The code-mode Try it CodeLens hands Try It a file: URI, as VS Code's Uri.toString() writes it,
 * while the design model hands it a plain path. The OpenAPI language server API needs a plain
 * path either way.
 */

import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { loadFixtures } from '@wso2/test-config/fixtures';
import { toFileSystemPath } from '../features/tryit/file-path';
import { createServiceInfoFromMetadata } from '../features/tryit/service-info';

interface FilePathFixture {
    description: string;
    // Path segments under the temp folder; their URIs are written by Node.
    files: string[][];
    // URIs as VS Code writes them, with the path they name on that platform.
    vscodeUris?: { platform: 'posix' | 'win32'; uri: string; path: string }[];
}

const fixtures = loadFixtures<FilePathFixture>(__dirname, 'fixtures', 'tryit-file-path');
const files = fixtures.flatMap((f) => f.data.files.map((segments) => [f.name, path.join(os.tmpdir(), ...segments)]));
const platform = process.platform === 'win32' ? 'win32' : 'posix';
const vscodeUris = fixtures.flatMap((f) => (f.data.vscodeUris ?? [])
    .filter((c) => c.platform === platform)
    .map((c) => [f.name, c.uri, c.path]));

describe('toFileSystemPath', () => {
    it('has fixtures to run', () => {
        expect(files.length).toBeGreaterThan(0);
        expect(vscodeUris.length).toBeGreaterThan(0);
    });

    it.each(files)('%s: resolves the file: URI of %s to the path', (_name, file) => {
        expect(toFileSystemPath(pathToFileURL(file).href)).toBe(file);
    });

    it.each(files)('%s: leaves the path %s unchanged', (_name, file) => {
        expect(toFileSystemPath(file)).toBe(file);
    });

    it.each(vscodeUris)('%s: resolves the VS Code URI %s to %s', (_name, uri, file) => {
        expect(toFileSystemPath(uri)).toBe(file);
    });
});

describe('createServiceInfoFromMetadata', () => {
    const metadata = { basePath: '/greet', listener: 'new http:Listener(9095)' };

    it.each(vscodeUris)('%s: gives the CodeLens URI %s as the file path %s', (_name, uri, file) => {
        expect(createServiceInfoFromMetadata(metadata, path.dirname(file), uri).filePath).toBe(file);
    });

    it.each(files)('%s: keeps the path %s as the file path', (_name, file) => {
        expect(createServiceInfoFromMetadata(metadata, path.dirname(file), file).filePath).toBe(file);
    });
});
