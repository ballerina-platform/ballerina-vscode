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
 * Each fixture case pairs a base path as the bundled language server's design model reports it
 * (source text, trailing space included) with the path its OpenAPI tool puts in servers[0].url
 * for the same service. Try It matches the two, so they must agree.
 */

import { loadFixtures } from '@wso2/test-config/fixtures';
import { toHttpBasePath } from '../features/tryit/service-path';

interface BasePathFixture {
    description: string;
    cases: { sourcePath: string; httpPath: string }[];
}

const fixtures = loadFixtures<BasePathFixture>(__dirname, 'fixtures', 'tryit-base-path');

describe('toHttpBasePath — fixtures', () => {
    it('has fixtures to run', () => {
        expect(fixtures.length).toBeGreaterThan(0);
    });

    it.each(fixtures.flatMap((f) => f.data.cases.map((c) => [f.name, c.sourcePath, c.httpPath])))(
        '%s: %j becomes %j', (_name, sourcePath, httpPath) => {
            expect(toHttpBasePath(sourcePath)).toBe(httpPath);
        });
});

describe('toHttpBasePath', () => {
    it.each([
        ['/', '/'],
        ['', ''],
    ])('%j becomes %j', (sourcePath, httpPath) => {
        expect(toHttpBasePath(sourcePath)).toBe(httpPath);
    });

    it('consumes an escape whole, so an escaped quote or slash is kept', () => {
        expect(toHttpBasePath("/a\\/'b")).toBe("/a/'b");
        expect(toHttpBasePath("/\\'x")).toBe("/'x");
    });

    // The OpenAPI tool and the running service both use /ab for `service /a\\b`; Try It drops
    // the remaining backslash when it builds the request URL (sanitizePath).
    it('decodes an escaped backslash to a single backslash', () => {
        expect(toHttpBasePath('/a\\\\b')).toBe('/a\\b');
    });
});
