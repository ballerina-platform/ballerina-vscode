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

import { extractUserErrorDetails } from "../utils";

describe("extractUserErrorDetails", () => {
    it("reads the fields of each body", () => {
        const text = 'error body="{\\"error_message\\":\\"bad\\",\\"code\\":400}" then body="{\\"code\\":500}"';
        expect(extractUserErrorDetails(text)?.map((d) => d.code)).toEqual([400, 500]);
        expect(extractUserErrorDetails(text)?.[0].error_message).toBe("bad");
    });

    it("reads an empty body", () => {
        expect(extractUserErrorDetails('body="{}"')).toEqual([
            { error_message: undefined, code: undefined, error_description: undefined, raw: {} },
        ]);
    });

    it("skips a malformed body and reads the next one", () => {
        expect(extractUserErrorDetails('body="{oops}" body="{\\"code\\":1}"')?.map((d) => d.code)).toEqual([1]);
    });

    it("returns null when no body is closed", () => {
        expect(extractUserErrorDetails('body="{\\"code\\":1')).toBeNull();
        expect(extractUserErrorDetails(null)).toBeNull();
    });

    it("finishes quickly on many unclosed bodies", () => {
        const start = Date.now();
        extractUserErrorDetails('body="{'.repeat(100000));
        expect(Date.now() - start).toBeLessThan(1000);
    });
});
