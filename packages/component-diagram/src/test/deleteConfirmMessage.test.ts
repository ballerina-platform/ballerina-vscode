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
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { LineRange } from "@wso2/ballerina-core";
import { getDeleteConfirmMessage } from "../components/DeleteConfirm/deleteConfirmMessage";

function usage(fileName: string | undefined, line: number): LineRange {
    return { fileName, startLine: { line, offset: 4 }, endLine: { line, offset: 17 } };
}

describe("getDeleteConfirmMessage", () => {
    test("asks plainly when nothing references the component", () => {
        expect(getDeleteConfirmMessage("weatherClient", { status: "verified", usages: [] }))
            .toBe("Are you sure you want to delete 'weatherClient'?");
    });

    // Every referenced component is warned about, naming each file once, however many usages there are.
    test.each([
        [[usage("functions.bal", 1)], "1 place", "functions.bal"],
        [[usage("functions.bal", 1), usage("functions.bal", 9)], "2 places", "functions.bal"],
        [[usage("functions.bal", 1), usage("main.bal", 3)], "2 places", "functions.bal, main.bal"],
        [
            [usage("a.bal", 1), usage("b.bal", 1), usage("c.bal", 1), usage("d.bal", 1), usage("e.bal", 1)],
            "5 places",
            "a.bal, b.bal, c.bal and 2 more",
        ],
        [[usage(undefined, 1)], "1 place", "in this integration"],
    ])("warns where a referenced component is used (%#)", (usages, places, files) => {
        const message = getDeleteConfirmMessage("weatherClient", { status: "verified", usages });
        expect(message).toBe(
            `'weatherClient' is used in ${places} (${files}). ` +
            "Deleting it will break those references. Are you sure you want to proceed?"
        );
    });

    test("says it is checking while usages are being looked up", () => {
        expect(getDeleteConfirmMessage("weatherClient", { status: "verifying" }))
            .toBe("Checking usages of 'weatherClient'...");
    });

    test("still warns when the lookup failed, since the component may be in use", () => {
        expect(getDeleteConfirmMessage("weatherClient", { status: "failed" })).toMatch(/may break the integration/);
    });

    test("falls back to a generic name for a component with no label", () => {
        expect(getDeleteConfirmMessage("", { status: "verified", usages: [] }))
            .toBe("Are you sure you want to delete this component?");
    });
});
