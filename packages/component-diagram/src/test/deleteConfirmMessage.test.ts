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
import { DeleteCheck, getDeleteConfirmMessage } from "../components/DeleteConfirm/deleteConfirmMessage";

function usage(fileName: string | undefined, line: number): LineRange {
    return { fileName, startLine: { line, offset: 4 }, endLine: { line, offset: 17 } };
}

describe("getDeleteConfirmMessage", () => {
    test("asks plainly when nothing references the component", () => {
        expect(getDeleteConfirmMessage("weatherClient", { status: "verified", usages: [] }))
            .toBe("Are you sure you want to delete 'weatherClient'?");
    });

    // Every component in use gets the same warning, whatever and wherever its usages are: it never names files.
    test.each([
        [[usage("functions.bal", 1)]],
        [[usage("functions.bal", 1), usage("functions.bal", 9)]],
        [[usage("functions.bal", 1), usage("main.bal", 3)]],
        [[usage(undefined, 1)]],
    ])("warns, without saying where, when the component is in use (%#)", (usages) => {
        const message = getDeleteConfirmMessage("weatherClient", { status: "verified", usages });
        expect(message).toBe(
            "'weatherClient' is currently in use. Deleting it may break the integration. " +
            "Are you sure you want to proceed?"
        );
        expect(message).not.toMatch(/\.bal|place/);
    });

    test("says it is checking while usages are being looked up", () => {
        expect(getDeleteConfirmMessage("weatherClient", { status: "verifying" }))
            .toBe("Checking usages of 'weatherClient'...");
    });

    test("still warns when the lookup failed, since the component may be in use", () => {
        expect(getDeleteConfirmMessage("weatherClient", { status: "failed" })).toMatch(/may break the integration/);
    });

    // A node with no name is called "this": no message names the kind of thing being deleted.
    test.each<[DeleteCheck, string]>([
        [{ status: "verifying" }, "Checking usages..."],
        [{ status: "verified", usages: [] }, "Are you sure you want to delete this?"],
        [
            { status: "verified", usages: [usage("main.bal", 1)] },
            "This is currently in use. Deleting it may break the integration. Are you sure you want to proceed?",
        ],
        [
            { status: "failed" },
            "Could not check whether this is in use. Deleting it may break the integration. " +
            "Are you sure you want to proceed?",
        ],
    ])("uses no noun for a node with no name (%#)", (check, expected) => {
        const message = getDeleteConfirmMessage("", check);
        expect(message).toBe(expected);
        expect(message).not.toMatch(/component/i);
    });
});
