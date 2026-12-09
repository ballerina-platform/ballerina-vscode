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

/**
 * Keeps an open flow node form on the node it was opened with across the model refreshes that follow its own
 * in-place renames (IdentifierEditor), wso2/product-integrator#3093.
 *
 * A refresh replaces the selected node with its refreshed copy, which carries a new id. The panel is keyed by that
 * id, so giving it the copy remounts the form: what was typed since the rename is lost, and the new form starts from
 * the range read before the rename. The form follows its own renames through its rename log and saves at the range
 * the log moved, so while it does, the panel keeps the node the form was opened with, and the submit keeps the form's
 * range. The selected node itself still moves to the refreshed copy, for everything else the diagram does with it.
 *
 * The form reports its own renames (setFormRenaming), so a rename made elsewhere, such as a type renamed in the type
 * editor, is told apart from them: that one is not in the form's log, and the form gives up its node to the refresh,
 * as before. The extension reports every rename (identifierUpdated) before the rename request answers, so a rename
 * of the form's own is reported while the form's log has it in flight.
 */
export class InPlaceRenameTracker<N extends object> {
    /** The node the renaming form was opened with. */
    private formNode: N | undefined;
    /** The selected node standing for formNode now: formNode, or its latest refreshed copy. */
    private current: N | undefined;
    private renaming = false;

    /** The open form, opened on `selected`, began (true) or finished (false) an in-place rename of its own. */
    setFormRenaming(renaming: boolean, selected: N | undefined): void {
        this.renaming = renaming;
        if (renaming && !this.follows(selected)) {
            this.formNode = selected;
            this.current = selected;
        }
    }

    /** The extension reported a rename. One the open form is not making releases the form's node. */
    identifierUpdated(): void {
        if (!this.renaming) {
            this.release();
        }
    }

    /** A refresh replaced the selected node `previous` with its refreshed copy `refreshed`. */
    replaceSelected(previous: N | undefined, refreshed: N): void {
        if (this.follows(previous)) {
            this.current = refreshed;
        }
    }

    /** The node to give the panel when `selected` is the selected node. */
    panelNode(selected: N | undefined): N | undefined {
        return this.follows(selected) ? this.formNode : selected;
    }

    /**
     * Whether the open form, on `selected`, follows its renames itself: a refresh leaves its range alone, and its
     * submit keeps the range its rename log moved.
     */
    keepsFormRange(selected: N | undefined): boolean {
        return this.follows(selected);
    }

    /** The form closed, or gave up its node. */
    release(): void {
        this.formNode = undefined;
        this.current = undefined;
        this.renaming = false;
    }

    private follows(selected: N | undefined): boolean {
        return !!selected && selected === this.current;
    }
}
