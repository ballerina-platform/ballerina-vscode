/**
 * Copyright (c) 2026, WSO2 LLC. (http://www.wso2.org).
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

// wso2/product-integrator#3093: after an in-place rename in a flow node's form, the model refresh gave the form the
// refreshed copy of its node (a new id), which remounted the form, dropped what was typed since the rename, and
// left the new form at the range read before the rename. The form follows its own renames, so a refresh leaves
// its node as it is.

import { keepsFormNodeOnRefresh } from "../../../../views/BI/FlowDiagram/formRefresh";

describe("keepsFormNodeOnRefresh (#3093)", () => {
    const node = { id: "35982", codedata: { node: "VARIABLE" } };

    it("keeps the node of a form that renamed it in place", () => {
        expect(keepsFormNodeOnRefresh(node, node)).toBe(true);
    });

    it("lets a refresh update a form that renamed nothing", () => {
        expect(keepsFormNodeOnRefresh(node, undefined)).toBe(false);
    });

    // A rename made while another node's form was open says nothing about this one.
    it("lets a refresh update a form other than the one that renamed", () => {
        expect(keepsFormNodeOnRefresh(node, { id: "35982", codedata: { node: "VARIABLE" } })).toBe(false);
    });

    it("keeps nothing when no form is open", () => {
        expect(keepsFormNodeOnRefresh(undefined, undefined)).toBe(false);
    });
});
