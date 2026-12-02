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

import * as fs from "fs";
import * as path from "path";
import { ColorThemeKind, extensions, window, workspace } from "vscode";
import { parse } from "jsonc-parser";
import { IGrammar, INITIAL, IRawTheme, IRawThemeSetting, parseRawGrammar, Registry, StackElement } from "vscode-textmate";
import { loadWASM, OnigScanner, OnigString } from "vscode-oniguruma";
import { ExpressionHighlight, ExpressionHighlightKind } from "@wso2/ballerina-core";
import { extension } from "../../BalExtensionContext";

const SCOPE_NAME = "source.ballerina";
const FOREGROUND_MASK = 0b00000000011111111100000000000000;
const FOREGROUND_OFFSET = 14;
const FONT_STYLE_MASK = 0b00000000000000000111100000000000;
const FONT_STYLE_OFFSET = 11;
const IDENTIFIER_SCOPE = "variable.other.readwrite.ballerina";
// A module prefix (`http:`) or a record field name (`name;`, `age?;`) is not a type name.
const NOT_A_TYPE_NAME_AFTER = /^\s*(:|\??\s*[;=])/;

interface Highlighter {
    grammar: IGrammar;
    registry: Registry;
    colors: ThemeColors;
    themeId?: string;
}

interface ThemeColors {
    defaultColor: string;
    // What VS Code draws a `type` semantic token in; the grammar has no scope for a bare type name.
    typeColor?: string;
}

interface ThemeFile {
    tokenColors: IRawThemeSetting[];
    colors: Record<string, string>;
}

let highlighter: Promise<Highlighter> | undefined;

// A theme's tokenColors may name a .tmTheme plist; vscode-textmate's grammar reader parses plists too.
function readTmTheme(file: string): IRawThemeSetting[] {
    return (parseRawGrammar(fs.readFileSync(file, "utf8"), file) as unknown as Partial<IRawTheme>).settings ?? [];
}

function readTheme(file: string): ThemeFile {
    const json = parse(fs.readFileSync(file, "utf8")) ?? {};
    const base: ThemeFile = json.include
        ? readTheme(path.join(path.dirname(file), json.include))
        : { tokenColors: [], colors: {} };
    const own = typeof json.tokenColors === "string"
        ? readTmTheme(path.join(path.dirname(file), json.tokenColors))
        : Array.isArray(json.tokenColors) ? json.tokenColors : [];
    return { tokenColors: [...base.tokenColors, ...own], colors: { ...base.colors, ...json.colors } };
}

function activeThemeId(): string {
    return workspace.getConfiguration("workbench").get<string>("colorTheme") ?? "";
}

function findActiveThemeFile(themeId: string): string | undefined {
    for (const ext of extensions.all) {
        for (const theme of ext.packageJSON?.contributes?.themes ?? []) {
            if ((theme.id ?? theme.label) === themeId) {
                return path.join(ext.extensionPath, theme.path);
            }
        }
    }
    return undefined;
}

function scopeColor(settings: IRawThemeSetting[], scope: string): string | undefined {
    let best: { selector: string; color: string } | undefined;
    for (const { scope: scopes, settings: style } of settings) {
        const selectors = typeof scopes === "string" ? scopes.split(",") : scopes ?? [];
        for (const selector of selectors.map((s) => s.trim())) {
            const matches = scope === selector || scope.startsWith(`${selector}.`);
            if (matches && style.foreground && selector.length >= (best?.selector.length ?? 0)) {
                best = { selector, color: style.foreground.toUpperCase() };
            }
        }
    }
    return best?.color;
}

function activeTheme(themeId: string): { theme: IRawTheme; colors: ThemeColors } {
    const file = findActiveThemeFile(themeId);
    const { tokenColors, colors } = file ? readTheme(file) : { tokenColors: [], colors: {} };
    const isLight = [ColorThemeKind.Light, ColorThemeKind.HighContrastLight].includes(window.activeColorTheme.kind);
    const defaultColor = (colors["editor.foreground"] ?? (isLight ? "#000000" : "#D4D4D4")).toUpperCase();
    const defaults: IRawThemeSetting = { settings: { foreground: defaultColor, background: colors["editor.background"] ?? "#000000" } };
    const typeColor = scopeColor(tokenColors, "entity.name.type");
    return { theme: { settings: [defaults, ...tokenColors] }, colors: { defaultColor, typeColor } };
}

async function createHighlighter(): Promise<Highlighter> {
    const root = extension.context.extensionPath;
    await loadWASM(fs.readFileSync(path.join(root, "dist", "onig.wasm")).buffer);
    const grammarPath = path.join(root, "syntaxes", "ballerina.tmLanguage");
    const registry = new Registry({
        onigLib: Promise.resolve({
            createOnigScanner: (sources: string[]) => new OnigScanner(sources),
            createOnigString: (text: string) => new OnigString(text),
        }),
        loadGrammar: async () => parseRawGrammar(fs.readFileSync(grammarPath, "utf8"), grammarPath),
    });
    const grammar = await registry.loadGrammar(SCOPE_NAME);
    if (!grammar) {
        throw new Error(`No grammar for ${SCOPE_NAME}`);
    }
    return { grammar, registry, colors: { defaultColor: "" } };
}

function syncTheme(loaded: Highlighter, themeId: string): void {
    if (themeId === loaded.themeId) {
        return;
    }
    const { theme, colors } = activeTheme(themeId);
    loaded.registry.setTheme(theme);
    loaded.colors = colors;
    loaded.themeId = themeId;
}

function fontStyleOf(metadata: number): string | undefined {
    const bits = (metadata & FONT_STYLE_MASK) >>> FONT_STYLE_OFFSET;
    const styles = [bits & 1 && "italic", bits & 2 && "bold", bits & 4 && "underline"].filter(Boolean);
    return styles.length ? styles.join(" ") : undefined;
}

function typeNames(grammar: IGrammar, line: string, ruleStack: StackElement, color: string): ExpressionHighlight[] {
    return grammar.tokenizeLine(line, ruleStack).tokens
        .filter((token) => token.scopes[token.scopes.length - 1] === IDENTIFIER_SCOPE
            && !NOT_A_TYPE_NAME_AFTER.test(line.slice(token.endIndex)))
        .map((token) => ({ start: token.startIndex, end: token.endIndex, color }));
}

// Cuts the names out of the grammar's runs and puts them in, in their own colour.
function overlay(runs: ExpressionHighlight[], names: ExpressionHighlight[]): ExpressionHighlight[] {
    const cut = runs.flatMap((run) => {
        const pieces: ExpressionHighlight[] = [];
        let from = run.start;
        for (const name of names.filter((n) => n.start < run.end && n.end > run.start)) {
            if (name.start > from) {
                pieces.push({ ...run, start: from, end: name.start });
            }
            from = Math.max(from, name.end);
        }
        return from < run.end ? [...pieces, { ...run, start: from }] : pieces;
    });
    return [...cut, ...names].sort((a, b) => a.start - b.start);
}

/** Colours a Ballerina expression or type with the extension's TextMate grammar and the active colour theme. */
export async function getExpressionHighlights(
    expression: string, kind: ExpressionHighlightKind = "expression", themeId = activeThemeId()
): Promise<ExpressionHighlight[]> {
    highlighter ??= createHighlighter();
    const loaded = await highlighter;
    syncTheme(loaded, themeId);
    const { grammar, registry, colors } = loaded;
    const colorMap = registry.getColorMap();
    const highlights: ExpressionHighlight[] = [];
    let ruleStack = INITIAL;
    let lineOffset = 0;
    for (const line of expression.split("\n")) {
        const { tokens, ruleStack: next } = grammar.tokenizeLine2(line, ruleStack);
        const runs: ExpressionHighlight[] = [];
        for (let i = 0; i < tokens.length; i += 2) {
            const start = tokens[i];
            const end = i + 2 < tokens.length ? tokens[i + 2] : line.length;
            const color = colorMap[(tokens[i + 1] & FOREGROUND_MASK) >>> FOREGROUND_OFFSET];
            const fontStyle = fontStyleOf(tokens[i + 1]);
            if (end > start && (color !== colors.defaultColor || fontStyle)) {
                runs.push({ start, end, color, fontStyle });
            }
        }
        const names = kind === "type" && colors.typeColor ? typeNames(grammar, line, ruleStack, colors.typeColor) : [];
        highlights.push(...overlay(runs, names).map((h) => ({ ...h, start: h.start + lineOffset, end: h.end + lineOffset })));
        ruleStack = next;
        lineOffset += line.length + 1;
    }
    return highlights;
}
