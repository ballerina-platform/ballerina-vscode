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

// Preprocess LaTeX delimiters to convert \(...\) and \[...\] to $...$ and $$...$$
export function preprocessLatex(text: string): string {
    if (!text || typeof text !== 'string') return text;

    // Convert display math \[...\] to $$...$$
    let processed = replaceDelimited(text, '\\[', '\\]', math => `$$${math}$$`);

    // Convert inline math \(...\) to $...$
    processed = replaceDelimited(processed, '\\(', '\\)', math => `$${math}$`);

    return processed;
}

// Replaces each open...close pair, matching each open with the next close. Same result as a lazy
// regex, but an indexOf scan runs in linear time on input with many opens and no close.
function replaceDelimited(text: string, open: string, close: string, wrap: (inner: string) => string): string {
    let result = '';
    let i = 0;
    while (true) {
        const start = text.indexOf(open, i);
        if (start === -1) break;
        const end = text.indexOf(close, start + open.length);
        if (end === -1) break;
        result += text.slice(i, start) + wrap(text.slice(start + open.length, end));
        i = end + close.length;
    }
    return result + text.slice(i);
}

// Check if text might contain markdown syntax
export function mightContainMarkdown(text: string): boolean {
    if (!text || typeof text !== 'string') return false;
    // Check for common markdown patterns with more lenient matching
    const markdownPatterns = [
        /^#{1,6}\s+.+/m,           // Headers (# Header)
        /\*\*.+?\*\*/,              // Bold (**text**)
        /__.+?__/,                  // Bold (__text__)
        /\*.+?\*/,                  // Italic (*text*)
        /_.+?_/,                    // Italic (_text_)
        /`[^`\n]+`/,                // Inline code (`code`)
        /```/,                      // Code blocks (```)
        /^[^\S\n\r\u2028\u2029]*[-*+]\s+.+/m,  // Unordered lists (- item)
        /^[^\S\n\r\u2028\u2029]*\d+\.\s+.+/m,  // Ordered lists (1. item)
        /^>\s*.+/m,                 // Blockquotes (> quote)
        /\$\$.+?\$\$/s,              // Block LaTeX ($$...$$)
        /\$.+?\$/,                  // Inline LaTeX ($...$)
        /\\[a-zA-Z]+\{/,            // LaTeX commands (\command{)
        /^\|.+\|.+\|/m,             // Tables (| col | col |)
        /^[^\S\n\r\u2028\u2029]*[-*_]{3,}\s*$/m,  // Horizontal rules (--- or ***)
    ];
    // The list and rule patterns skip leading whitespace within the line only. `^\s*` gave the same
    // matches, but its \s also crossed line breaks, which took quadratic time on many blank lines.

    return markdownPatterns.some(pattern => pattern.test(text))
        || hasPair(text, '\\[', '\\]')   // LaTeX display math (\[...\])
        || hasPair(text, '\\(', '\\)')   // LaTeX inline math (\(...\))
        || hasLink(text, '[', 1)            // Links ([text](url))
        || hasLink(text, '![', 0);          // Images (![alt](url))
}

// True if `open` occurs with `close` somewhere after it. Same result as /open.*?close/s, but linear
// time: the lazy regex rescans the rest of the text from every `open` when there is no `close`.
function hasPair(text: string, open: string, close: string): boolean {
    const start = text.indexOf(open);
    return start !== -1 && text.indexOf(close, start + open.length) !== -1;
}

// True if one line has `open`, then `](` after at least `minLabel` characters, then `)` after at least one
// character. Same result as /\[.+?\]\(.+?\)/ (open "[", minLabel 1) and /!\[.*?\]\(.+?\)/ (open "![",
// minLabel 0), but linear time: those regexes take cubic time on many "[a](" with no ")".
// The first `open` and the first `](` after it leave the most room for the rest, so checking them is enough.
function hasLink(text: string, open: string, minLabel: number): boolean {
    if (!text.includes(open)) return false;
    return text.split(/[\n\r\u2028\u2029]/).some(line => {
        const start = line.indexOf(open);
        if (start === -1) return false;
        const mid = line.indexOf('](', start + open.length + minLabel);
        return mid !== -1 && line.indexOf(')', mid + 3) !== -1;
    });
}
