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
 * The code-mode Try it CodeLens hands Try It a file: URI, while the design model hands it a
 * plain path. The OpenAPI language server API needs a plain path either way.
 */

import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { loadFixtures } from '@wso2/test-config/fixtures';
import { toFileSystemPath } from '../features/tryit/file-path';

interface FilePathFixture {
    description: string;
    files: string[][];
}

const fixtures = loadFixtures<FilePathFixture>(__dirname, 'fixtures', 'tryit-file-path');
const files = fixtures.flatMap((f) => f.data.files.map((segments) => [f.name, path.join(os.tmpdir(), ...segments)]));

describe('toFileSystemPath', () => {
    it('has fixtures to run', () => {
        expect(files.length).toBeGreaterThan(0);
    });

    it.each(files)('%s: resolves the file: URI of %s to the path', (_name, file) => {
        expect(toFileSystemPath(pathToFileURL(file).href)).toBe(file);
    });

    it.each(files)('%s: leaves the path %s unchanged', (_name, file) => {
        expect(toFileSystemPath(file)).toBe(file);
    });
});
