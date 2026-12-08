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
 * Each left-hand path is a base path as the bundled language server's design model reports it
 * (source text, trailing space included); each right-hand path is the one its OpenAPI tool puts
 * in servers[0].url for the same service. Try It matches the two, so they must agree.
 */

import { toHttpBasePath } from '../features/tryit/service-path';

describe('toHttpBasePath', () => {
    it.each([
        ["/'order ", '/order'],
        ['/hello\\-world ', '/hello-world'],
        ["/api/'type/v\\-1 ", '/api/type/v-1'],
        ['/plain ', '/plain'],
        ['/', '/'],
        ['', ''],
    ])('%j becomes %j', (sourcePath, httpPath) => {
        expect(toHttpBasePath(sourcePath)).toBe(httpPath);
    });

    it('keeps a quote that an escape puts at the start of a segment', () => {
        expect(toHttpBasePath("/a\\/'b")).toBe("/a/'b");
        expect(toHttpBasePath("/\\'x")).toBe("/'x");
    });

    it('is idempotent, so a path that was already converted is left alone', () => {
        for (const p of ["/'order", '/hello\\-world', "/api/'type/v\\-1"]) {
            expect(toHttpBasePath(toHttpBasePath(p))).toBe(toHttpBasePath(p));
        }
    });
});
