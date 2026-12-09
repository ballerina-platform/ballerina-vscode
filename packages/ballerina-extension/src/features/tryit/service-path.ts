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

// The design model and the service model report a service's base path as source text, so a
// reserved word keeps its quote (/'order) and other characters keep their escape (/hello\-world).
// The running service and the OpenAPI tool use the path without either (/order, /hello-world).
// One pass, left to right: an escape is consumed whole, so `\/'` is not read as a quoted segment.
// Apply it exactly once, to source text: the result can still hold a quote or a backslash
// (`/\'x` gives `/'x`), and a second pass would remove it.
export function toHttpBasePath(path: string): string {
    if (!path) {
        return path;
    }
    return path.trim().replace(/\\u\{([0-9a-fA-F]+)\}|\\(.)|(^|\/)'/g, (_match, codePoint, escaped, slash) =>
        codePoint ? String.fromCodePoint(parseInt(codePoint, 16)) : escaped ?? slash);
}
