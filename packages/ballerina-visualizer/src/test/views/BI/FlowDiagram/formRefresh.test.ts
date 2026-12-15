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

// wso2/product-integrator#3093. The flow diagram drives an InPlaceRenameTracker from four places: the open form
// reporting its own renames (FlowNodeForm's onInPlaceRenameChange), the extension's rename broadcast
// (onIdentifierUpdated), the refreshes that swap the selected node for its copy, and the submit / panel close.
// These sequences are the ones the diagram goes through; that the diagram makes these calls is covered end to end
// (ballerina-extension e2e in-place-rename.spec.ts, "Flow diagram: rename a variable in place, then save the node").

import { InPlaceRenameTracker } from "../../../../views/BI/FlowDiagram/formRefresh";

interface Node { id: string; }

describe("InPlaceRenameTracker (#3093)", () => {
    const opened: Node = { id: "35982" };
    const refreshed: Node = { id: "35986" };
    const refreshedAgain: Node = { id: "35990" };

    // The form renames, the broadcast arrives while the rename is in flight, and the refresh swaps the node.
    it("keeps the panel on the node the form was opened with across the refreshes after its own rename", () => {
        const tracker = new InPlaceRenameTracker<Node>();
        tracker.setFormRenaming(true, opened);
        tracker.identifierUpdated();
        tracker.setFormRenaming(false, opened);
        tracker.replaceSelected(opened, refreshed);

        expect(tracker.panelNode(refreshed)).toBe(opened);
        expect(tracker.keepsFormRange(refreshed)).toBe(true);

        tracker.replaceSelected(refreshed, refreshedAgain);
        expect(tracker.panelNode(refreshedAgain)).toBe(opened);
    });

    // The refresh can land before the broadcast: the form reported the rename when it began, so the order does not
    // matter.
    it("keeps the node when the refresh lands before the rename is reported", () => {
        const tracker = new InPlaceRenameTracker<Node>();
        tracker.setFormRenaming(true, opened);
        tracker.replaceSelected(opened, refreshed);
        tracker.identifierUpdated();
        tracker.setFormRenaming(false, refreshed);

        expect(tracker.panelNode(refreshed)).toBe(opened);
    });

    it("keeps following across a second rename made after a refresh", () => {
        const tracker = new InPlaceRenameTracker<Node>();
        tracker.setFormRenaming(true, opened);
        tracker.setFormRenaming(false, opened);
        tracker.replaceSelected(opened, refreshed);
        tracker.setFormRenaming(true, refreshed);
        tracker.identifierUpdated();
        tracker.setFormRenaming(false, refreshed);
        tracker.replaceSelected(refreshed, refreshedAgain);

        expect(tracker.panelNode(refreshedAgain)).toBe(opened);
    });

    // A type renamed in the type editor while the form is open: it is not in the form's log, so the form gives up
    // its node to the refresh and the submit patches its range, as before.
    it("lets the refresh give the form its node after a rename the form did not make", () => {
        const tracker = new InPlaceRenameTracker<Node>();
        tracker.identifierUpdated();
        tracker.replaceSelected(opened, refreshed);

        expect(tracker.panelNode(refreshed)).toBe(refreshed);
        expect(tracker.keepsFormRange(refreshed)).toBe(false);
    });

    it("gives up the form's node when another rename is reported after its own", () => {
        const tracker = new InPlaceRenameTracker<Node>();
        tracker.setFormRenaming(true, opened);
        tracker.setFormRenaming(false, opened);
        tracker.replaceSelected(opened, refreshed);
        tracker.identifierUpdated();

        expect(tracker.panelNode(refreshed)).toBe(refreshed);
        expect(tracker.keepsFormRange(refreshed)).toBe(false);
    });

    it("stops following when another node is selected", () => {
        const tracker = new InPlaceRenameTracker<Node>();
        tracker.setFormRenaming(true, opened);
        tracker.setFormRenaming(false, opened);
        const other: Node = { id: "40000" };

        expect(tracker.panelNode(other)).toBe(other);
        expect(tracker.keepsFormRange(other)).toBe(false);
    });

    it("stops following once the form is closed", () => {
        const tracker = new InPlaceRenameTracker<Node>();
        tracker.setFormRenaming(true, opened);
        tracker.setFormRenaming(false, opened);
        tracker.replaceSelected(opened, refreshed);
        tracker.release();

        expect(tracker.panelNode(refreshed)).toBe(refreshed);
        expect(tracker.keepsFormRange(refreshed)).toBe(false);
    });

    it("follows nothing when no form is open", () => {
        const tracker = new InPlaceRenameTracker<Node>();
        expect(tracker.panelNode(undefined)).toBeUndefined();
        expect(tracker.keepsFormRange(undefined)).toBe(false);
    });
});
