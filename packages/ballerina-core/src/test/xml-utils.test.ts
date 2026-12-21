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

import { isImportableXml } from "../utils/xml-utils";

const ENTITY_BOMB = '<!DOCTYPE a [<!ENTITY x "xxxxxxxxxx"><!ENTITY y "&x;&x;&x;&x;&x;&x;&x;&x;">]><a>&y;</a>';

const WITH_DOCTYPE: [string, string][] = [
    ["first in the document", ENTITY_BOMB],
    ["after the XML declaration", `<?xml version="1.0"?>\n${ENTITY_BOMB}`],
    ["after a comment", `<!-- sample -->${ENTITY_BOMB}`],
    ["after a processing instruction and a comment", `<?xml version="1.0"?><?pi a?>\n<!-- c -->\n${ENTITY_BOMB}`],
    ["after a byte order mark and blank lines", `\uFEFF\n\n${ENTITY_BOMB}`],
    ["with an external identifier", '<!DOCTYPE a SYSTEM "http://example.com/a.dtd"><a/>'],
];

const WITHOUT_DOCTYPE: [string, string][] = [
    ["a bare element", "<a><b>1</b></a>"],
    ["an XML declaration", '<?xml version="1.0" encoding="UTF-8"?><a/>'],
    ["the word in a CDATA section", "<a><![CDATA[<!DOCTYPE html><html></html>]]></a>"],
    ["the word in a comment before the root", "<!-- no <!DOCTYPE here --><a/>"],
    ["the word in a comment inside the root", "<a><!-- <!DOCTYPE a> --></a>"],
    ["the word in text", "<a>&lt;!DOCTYPE a&gt;</a>"],
    ["an unfinished comment", "<!-- <!DOCTYPE a><a/>"],
];

// The suite runs without a DOM, so the parser is a stand-in that accepts every document and records what it was given.
describe("an XML sample offered for import", () => {
    const parseFromString = jest.fn(() => ({ getElementsByTagName: (): unknown[] => [] }));

    beforeAll(() => {
        (globalThis as { DOMParser?: unknown }).DOMParser = class { parseFromString = parseFromString; };
    });
    afterAll(() => {
        delete (globalThis as { DOMParser?: unknown }).DOMParser;
    });
    beforeEach(() => parseFromString.mockClear());

    it.each(WITH_DOCTYPE)("is refused without being parsed when a DOCTYPE comes %s", (_where, xml) => {
        expect(isImportableXml(xml)).toBe(false);
        expect(parseFromString).not.toHaveBeenCalled();
    });

    it.each(WITHOUT_DOCTYPE)("is left to the parser when it has %s", (_what, xml) => {
        expect(isImportableXml(xml)).toBe(true);
        expect(parseFromString).toHaveBeenCalledWith(xml, "application/xml");
    });

    it("is refused when the parser reports an error", () => {
        parseFromString.mockReturnValueOnce({ getElementsByTagName: () => [{}] });
        expect(isImportableXml("<a>")).toBe(false);
    });
});
