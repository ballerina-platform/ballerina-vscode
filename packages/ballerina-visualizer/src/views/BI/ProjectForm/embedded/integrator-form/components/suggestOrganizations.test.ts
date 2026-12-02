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

import { suggestOrganizations } from "../utils";

const ORGANIZATIONS = [
    { handle: "acme", name: "Acme Corp" },
    { handle: "beta", name: "Beta Labs" },
    { handle: "acmeeu", name: "Acme Europe" },
];

describe("suggestOrganizations", () => {
    it("offers every organization while the field holds one of them, as it does when the form opens", () => {
        expect(suggestOrganizations(ORGANIZATIONS, "acme")).toEqual(ORGANIZATIONS);
        expect(suggestOrganizations(ORGANIZATIONS, " Beta ")).toEqual(ORGANIZATIONS);
        expect(suggestOrganizations(ORGANIZATIONS, "")).toEqual(ORGANIZATIONS);
    });

    it("narrows to what is typed, by handle or name", () => {
        expect(suggestOrganizations(ORGANIZATIONS, "acm").map((org) => org.handle)).toEqual(["acme", "acmeeu"]);
        expect(suggestOrganizations(ORGANIZATIONS, "labs").map((org) => org.handle)).toEqual(["beta"]);
        expect(suggestOrganizations(ORGANIZATIONS, "zzz")).toEqual([]);
    });

    it("offers nothing when nobody is signed in", () => {
        expect(suggestOrganizations(undefined, "acme")).toEqual([]);
    });
});
