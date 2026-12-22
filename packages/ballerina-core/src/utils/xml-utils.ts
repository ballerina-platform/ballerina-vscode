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

// What may come before a DOCTYPE: the XML declaration and processing instructions, and comments.
const PROLOG_ITEMS: [open: string, close: string][] = [["<?", "?>"], ["<!--", "-->"]];

/** Whether the document declares a DOCTYPE, which can only come before its root element. */
function hasDoctype(xml: string): boolean {
    let rest = xml.trimStart();
    for (;;) {
        const item = PROLOG_ITEMS.find(([open]) => rest.startsWith(open));
        if (!item) {
            return rest.startsWith("<!DOCTYPE");
        }
        const [open, close] = item;
        const closeIndex = rest.indexOf(close, open.length);
        if (closeIndex < 0) {
            return false;
        }
        rest = rest.slice(closeIndex + close.length).trimStart();
    }
}

/**
 * Whether the text is a well-formed XML document that can be imported as a sample.
 *
 * A document with a DOCTYPE is refused without being parsed. Entity declarations live there, and they are how a small
 * document expands into a huge one. The language server refuses such a document too.
 */
export function isImportableXml(xml: string): boolean {
    if (hasDoctype(xml)) {
        return false;
    }
    const parsed = new DOMParser().parseFromString(xml, "application/xml");
    return parsed.getElementsByTagName("parsererror").length === 0;
}
