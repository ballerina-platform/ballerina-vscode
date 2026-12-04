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

import { Extension, RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from "@codemirror/view";
import { useEffect, useState } from "react";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import type { ExpressionHighlight, ExpressionHighlightKind } from "@wso2/ballerina-core";

export type FetchHighlights = (expression: string) => Promise<ExpressionHighlight[]>;

const setHighlights = StateEffect.define<DecorationSet>();

const highlightsField = StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(highlights, tr) {
        let next = highlights.map(tr.changes);
        for (const effect of tr.effects) {
            if (effect.is(setHighlights)) {
                next = effect.value;
            }
        }
        return next;
    },
    provide: (field) => EditorView.decorations.from(field),
});

const marks = new Map<string, Decoration>();

const THEME_ID_ATTRIBUTE = "data-vscode-theme-id";

/** The active theme as VS Code stamps it on the webview's body. */
export function webviewThemeId(): string | undefined {
    return document.body.getAttribute(THEME_ID_ATTRIBUTE) ?? undefined;
}

function onThemeChange(listener: () => void): () => void {
    const observer = new MutationObserver(listener);
    observer.observe(document.body, { attributes: true, attributeFilter: [THEME_ID_ATTRIBUTE] });
    return () => observer.disconnect();
}

function markFor({ color, fontStyle }: ExpressionHighlight): Decoration {
    const key = `${color}|${fontStyle ?? ""}`;
    let mark = marks.get(key);
    if (!mark) {
        const italic = fontStyle?.includes("italic") ? "font-style: italic;" : "";
        const bold = fontStyle?.includes("bold") ? "font-weight: bold;" : "";
        mark = Decoration.mark({ attributes: { style: `color: ${color};${italic}${bold}` } });
        marks.set(key, mark);
    }
    return mark;
}

function toDecorations(highlights: ExpressionHighlight[], docLength: number): DecorationSet {
    const builder = new RangeSetBuilder<Decoration>();
    for (const highlight of highlights) {
        if (highlight.end <= docLength) {
            builder.add(highlight.start, highlight.end, markFor(highlight));
        }
    }
    return builder.finish();
}

/** Colours the editor's text with highlights the extension computes from the Ballerina grammar and the active theme. */
export function expressionHighlighting(fetchHighlights: FetchHighlights): Extension {
    const requester = ViewPlugin.fromClass(class {
        private readonly stopWatchingTheme = onThemeChange(() => this.request());

        constructor(private readonly view: EditorView) {
            this.request();
        }

        update(update: ViewUpdate) {
            if (update.docChanged) {
                this.request();
            }
        }

        destroy() {
            this.stopWatchingTheme();
        }

        private request() {
            const text = this.view.state.doc.toString();
            fetchHighlights(text)
                .then((highlights) => {
                    // A response for text that has since changed would colour the wrong ranges.
                    if (this.view.state.doc.toString() === text) {
                        this.view.dispatch({ effects: setHighlights.of(toDecorations(highlights, text.length)) });
                    }
                })
                .catch(() => undefined);
        }
    });
    return [highlightsField, requester];
}

/** The highlights for text shown outside an editor, such as a read-only value. */
export function useExpressionHighlights(text: string, kind: ExpressionHighlightKind | undefined): ExpressionHighlight[] {
    const { rpcClient } = useRpcContext();
    const [result, setResult] = useState<{ text: string; kind: ExpressionHighlightKind; highlights: ExpressionHighlight[] }>();
    const [themeChanges, setThemeChanges] = useState(0);
    useEffect(() => onThemeChange(() => setThemeChanges((count) => count + 1)), []);
    useEffect(() => {
        if (!kind || !text || !rpcClient) {
            return;
        }
        let current = true;
        rpcClient.getBIDiagramRpcClient().getExpressionHighlights({ expression: text, kind, themeId: webviewThemeId() })
            .then((response) => current && setResult({ text, kind, highlights: response.highlights }))
            .catch(() => undefined);
        return () => { current = false; };
    }, [text, kind, rpcClient, themeChanges]);
    return result?.text === text && result.kind === kind ? result.highlights : [];
}

/** Splits text into plain and highlighted runs, in order. */
export function highlightRuns(text: string, highlights: ExpressionHighlight[]): { text: string; highlight?: ExpressionHighlight }[] {
    const runs: { text: string; highlight?: ExpressionHighlight }[] = [];
    let at = 0;
    for (const highlight of highlights.filter((h) => h.end <= text.length)) {
        if (highlight.start > at) {
            runs.push({ text: text.slice(at, highlight.start) });
        }
        runs.push({ text: text.slice(highlight.start, highlight.end), highlight });
        at = highlight.end;
    }
    return at < text.length ? [...runs, { text: text.slice(at) }] : runs;
}
