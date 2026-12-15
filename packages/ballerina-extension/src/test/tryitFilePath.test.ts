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
import { toFileSystemPath } from '../features/tryit/file-path';

const FILES = [
    path.join(os.tmpdir(), 'hello.bal'),
    path.join(os.tmpdir(), 'with space', 'service.bal'),
    path.join(os.tmpdir(), 'per%cent#hash', 'main.bal'),
    path.join(os.tmpdir(), 'ünïcödé', 'main.bal'),
];

describe('toFileSystemPath', () => {
    it.each(FILES)('resolves the file: URI of %s to the path', (file) => {
        expect(toFileSystemPath(pathToFileURL(file).href)).toBe(file);
    });

    it.each(FILES)('leaves the path %s unchanged', (file) => {
        expect(toFileSystemPath(file)).toBe(file);
    });
});
