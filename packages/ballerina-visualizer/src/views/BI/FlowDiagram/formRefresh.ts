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
 * Whether a model refresh must leave the open edit form's node as it is, rather than give the form the refreshed
 * copy of it (which carries a new id). True when the form renamed that node in place (IdentifierEditor): the form
 * follows its own renames through its rename log and saves at the range the log moved, while the refreshed copy
 * would remount it (the panel is keyed by the node's id) and drop what was typed since the rename, and the remounted
 * form would start from the range read before the rename (wso2/product-integrator#3093).
 *
 * @param openNode          the node whose edit form is open
 * @param renamedInFormNode the node whose open form last renamed an identifier in place
 */
export const keepsFormNodeOnRefresh = (openNode: object | undefined, renamedInFormNode: object | undefined): boolean =>
    !!openNode && openNode === renamedInFormNode;
