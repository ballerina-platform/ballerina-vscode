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

import { mightContainMarkdown, preprocessLatex } from "../components/markdownText";

// Long inputs that took seconds or minutes with the regexes these checks replaced.
const SLOW_FOR_REGEX = [
    "\\[".repeat(100000),
    "\\(".repeat(100000),
    "[a](".repeat(50000),
    "![".repeat(100000),
    " \n".repeat(100000),
];

describe("preprocessLatex", () => {
    it("converts display and inline math delimiters", () => {
        expect(preprocessLatex("a \\[x^2\\] b \\(y\\) c")).toBe("a $$x^2$$ b $y$ c");
    });

    it("pairs each open with the next close", () => {
        expect(preprocessLatex("\\[a\\]\\[b\\]")).toBe("$$a$$$$b$$");
        expect(preprocessLatex("\\[a\\[b\\]")).toBe("$$a\\[b$$");
    });

    it("leaves an open with no close unchanged", () => {
        expect(preprocessLatex("\\[a\\(b")).toBe("\\[a\\(b");
    });
});

describe("mightContainMarkdown", () => {
    it.each([
        ["link", "see [docs](http://x)"],
        ["image", "![](img.png)"],
        ["display math", "\\[a\n\\]"],
        ["inline math", "\\(a\\)"],
        ["indented list item", "text\n  - item"],
        ["ordered list item", "1. first"],
        ["horizontal rule", "a\n ---\nb"],
    ])("detects a %s", (_name, text) => {
        expect(mightContainMarkdown(text)).toBe(true);
    });

    it.each([
        ["link with an empty label", "[](x)"],
        ["link split across lines", "[a]\n(b)"],
        ["link with no closing parenthesis", "[a](b"],
        ["math open with no close", "\\[a"],
        ["plain text", "plain text"],
    ])("does not detect a %s", (_name, text) => {
        expect(mightContainMarkdown(text)).toBe(false);
    });

    it("finishes quickly on input that was slow for the old regexes", () => {
        const start = Date.now();
        for (const text of SLOW_FOR_REGEX) {
            expect(mightContainMarkdown(text)).toBe(false);
            expect(preprocessLatex(text)).toBe(text);
        }
        expect(Date.now() - start).toBeLessThan(1000);
    });
});
