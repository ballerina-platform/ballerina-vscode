/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com) All Rights Reserved.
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

import { ChipExpressionEditorDefaultConfiguration, HelperPaneMenuItem } from "./ChipExpressionEditor/ChipExpressionDefaultConfig";
import { TokenType } from "./ChipExpressionEditor/types";
import { ParsedToken } from "./ChipExpressionEditor/utils";
import { getHelperInsertionWrap, HelperInsertionWrap } from "./ChipExpressionEditor/stringContext";
import { ThemeColors } from "@wso2/ui-toolkit/lib/styles/Theme";
import { tags } from "@lezer/highlight";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { sql } from "@codemirror/lang-sql";
import { EditorState } from "@codemirror/state";
import { stringLiteral, stringLiteralText } from "@wso2/ballerina-core";
import type { ExpressionHighlightKind } from "@wso2/ballerina-core";


const customSqlHighlightStyle = HighlightStyle.define([
    {
        tag: tags.keyword,
        color: ThemeColors.PRIMARY
    },

    {
        tag: tags.comment,
        color: ThemeColors.ON_SURFACE_VARIANT,
        fontStyle: "italic"
    },

    {
        tag: tags.string,
        color: ThemeColors.ERROR
    },

    {
        tag: tags.number,
        color: ThemeColors.SECONDARY
    },
    {
        tag: tags.operator,
        color: ThemeColors.ON_SURFACE
    },
    {
        tag: tags.punctuation,
        color: ThemeColors.ON_SURFACE
    },
    {
        tag: tags.variableName,
        color: ThemeColors.ON_SURFACE
    }
]);

/**
 * Whether the value is ONE complete string literal, so text mode can edit it by stripping the outer
 * quotes. Leading `"` plus trailing `"` is not enough: `"Hello " + name + "!"` passes that and text
 * mode would show `Hello " + name + "!` as literal text, then re-quote it on save and silently
 * rewrite the expression. An unescaped quote before the last character means the literal ends early
 * and the rest is expression syntax.
 */
function isSingleStringLiteral(value: string): boolean {
    if (value.length < 2 || !value.startsWith('"') || !value.endsWith('"')) {
        return false;
    }
    for (let i = 1; i < value.length - 1; i++) {
        if (value[i] === "\\") {
            if (i + 1 >= value.length - 1) {
                // The escape consumes the closing quote, so the literal never terminates:
                // `"abc\"` would otherwise skip past its own last character and pass.
                return false;
            }
            i++;
            continue;
        }
        if (value[i] === '"') {
            return false;
        }
    }
    return true;
}

// A literal's text as template content: escapes decoded, and a backtick or `${` interpolated since a template cannot hold it.
function literalContent(literal: string): string {
    const text = stringLiteralText(literal) ?? literal.slice(1, -1);
    return text.replace(/`|\$\{/g, (part) => `\${${stringLiteral(part)}}`);
}

export class StringTemplateEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    getHelperValue(value: string, token?: ParsedToken): string {
        if (token?.type === TokenType.FUNCTION) return value;
        if (value === "\"TEXT_HERE\"") return "TEXT_HERE";
        return `\$\{${value}\}`;
    }
    getSerializationPrefix() {
        return "string `";
    }
    getSerializationSuffix() {
        return "`";
    }
    getAdornment(): ({ onClick }: { onClick?: () => void; }) => JSX.Element {
        return () => null;
    }
    serializeValue(value: string): string {
        if (!value) return value ?? "";
        const suffix = this.getSerializationSuffix();
        const prefix = this.getSerializationPrefix();
        if (value.trim().startsWith(prefix) && value.trim().endsWith(suffix)) {
            return value.trim().slice(prefix.length, value.trim().length - suffix.length);
        }
        if (isSingleStringLiteral(value.trim())) {
            return literalContent(value.trim());
        }
        return value;
    }
    deserializeValue(value: string): string {
        if (!value) return value ?? "";
        const suffix = this.getSerializationSuffix();
        const prefix = this.getSerializationPrefix();
        if (value === '') {
            return value;
        }
        if (isSingleStringLiteral(value.trim())) {
            return `${prefix}${literalContent(value.trim())}${suffix}`;
        }
        if (value.trim().startsWith(prefix) && value.trim().endsWith(suffix)) {
            return value;
        }
        return `${prefix}${value}${suffix}`;
    }

    getIsValueCompatible(expValue: string) {
        if (!expValue) return true;
        const suffix = this.getSerializationSuffix();
        const prefix = this.getSerializationPrefix();
        const trimmed = expValue.trim();
        return (
            (trimmed.startsWith(prefix) && trimmed.endsWith(suffix)) ||
            isSingleStringLiteral(trimmed)
        )
    }

    getHelperPaneHiddenItems(): HelperPaneMenuItem[] {
        return [HelperPaneMenuItem.FUNCTIONS];
    }
}

export class RawTemplateEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    getHelperValue(value: string, token?: ParsedToken): string {
        if (token?.type === TokenType.FUNCTION) return value;
        return `\$\{${value}\}`;
    }
    getSerializationPrefix() {
        return "`";
    }
    getSerializationSuffix() {
        return "`";
    }
    getAdornment(): ({ onClick }: { onClick?: () => void; }) => JSX.Element {
        return () => null;
    }
    serializeValue(value: string): string {
        if (!value) return value ?? "";
        const suffix = this.getSerializationSuffix();
        const prefix = this.getSerializationPrefix();
        if (value.trim().startsWith(prefix) && value.trim().endsWith(suffix)) {
            return value.trim().slice(prefix.length, value.trim().length - suffix.length);
        }
        return value;
    }
    deserializeValue(value: string): string {
        if (!value) return value ?? "";
        const suffix = this.getSerializationSuffix();
        const prefix = this.getSerializationPrefix();
        if (value === '') {
            return value;
        }
        if (value.trim().startsWith(prefix) && value.trim().endsWith(suffix)) {
            return value;
        }
        return `${prefix}${value}${suffix}`;
    }
}

export class SQLExpressionEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    getHelperValue(value: string, token?: ParsedToken): string {
        if (token?.type === TokenType.FUNCTION) return value;
        return `\$\{${value}\}`;
    }
    getAdornment() {
        return () => null;
    }
    getSerializationPrefix(): string {
        return "`";
    }
    getSerializationSuffix(): string {
        return "`";
    }
    serializeValue(value: string): string {
        if (!value) return value ?? "";
        const suffix = this.getSerializationSuffix();
        const prefix = this.getSerializationPrefix();
        if (value.trim().startsWith(prefix) && value.trim().endsWith(suffix)) {
            return value.trim().slice(prefix.length, value.trim().length - suffix.length);
        }
        return value;
    }
    deserializeValue(value: string): string {
        if (!value) return value ?? "";
        const suffix = this.getSerializationSuffix();
        const prefix = this.getSerializationPrefix();
        if (value === '') {
            return value;
        }
        if (value.trim().startsWith(prefix) && value.trim().endsWith(suffix)) {
            return value;
        }
        return `${prefix}${value}${suffix}`;
    }
    getPlugins() {
        return [
            sql(),
            syntaxHighlighting(customSqlHighlightStyle)
        ];
    }
}

export class ChipExpressionEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    getHelperValue(value: string, token?: ParsedToken): string {
        if (token?.type === TokenType.FUNCTION) return value;
        return `\$\{${value}\}`;
    }
}

// Expression mode shows plain Ballerina source instead of chips.
export class ExpressionModeEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    showChips(): boolean {
        return false;
    }
    getHelperInsertionWrap(doc: string, pos: number): HelperInsertionWrap {
        return getHelperInsertionWrap(doc, pos);
    }
    getHighlightKind(): ExpressionHighlightKind {
        return "expression";
    }
}

type Adornment = ReturnType<ChipExpressionEditorDefaultConfiguration["getAdornment"]>;

// A Type field: plain source coloured as a type, where the type picker is the only helper.
export class TypeModeEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    constructor(private readonly adornment: Adornment, private readonly hasTypeHelper: boolean) {
        super();
    }
    showHelperPane(): boolean {
        return this.hasTypeHelper;
    }
    keepsHelperOpenWhileTyping(): boolean {
        return this.hasTypeHelper;
    }
    showChips(): boolean {
        return false;
    }
    acceptsInserts(): boolean {
        return false;
    }
    getAdornment(): Adornment {
        return this.adornment;
    }
    getHighlightKind(): ExpressionHighlightKind {
        return "type";
    }
}

// Text items keep chips; expression items show plain source, like Expression mode.
export const getArrayItemEditorConfiguration = (isTextSet: boolean) =>
    isTextSet ? new StringTemplateEditorConfig() : new ExpressionModeEditorConfig();

export class NumberExpressionEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    DECIMAL_INPUT_REGEX = /^-?\d*\.?\d*$/;

    constructor(private onRejectedInput?: () => void) {
        super();
    }

    showHelperPane() {
        return false;
    }
    getAdornment() {
        return () => null;
    }
    getPlugins() {
        const numericOnly = EditorState.changeFilter.of(tr => {
            if (!tr.docChanged) {
                return true;
            }

            let inserts = false;
            tr.changes.iterChanges((_fromA, _toA, _fromB, _toB, text) => { inserts ||= text.length > 0; });
            // A deletion always goes through, so a value that is not a number can still be cleared.
            const accepted = !inserts || this.DECIMAL_INPUT_REGEX.test(tr.newDoc.toString());
            if (!accepted && tr.isUserEvent("input")) {
                this.onRejectedInput?.();
            }
            return accepted;
        });

        return [numericOnly];

    }

    getIsToggleHelperAvailable(): boolean {
        return false;
    }

    acceptsInserts(): boolean {
        return false;
    }

    getIsValueCompatible(value: string): boolean {
        if (!value) return true;
        return this.DECIMAL_INPUT_REGEX.test(value);
    }
}

export class RecordConfigExpressionEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    getIsToggleHelperAvailable(): boolean {
        return false;
    }
    // The record editor holds a raw record literal, so a value dropped into one of its
    // string fields needs the same wrapping as Expression mode.
    getHelperInsertionWrap(doc: string, pos: number): HelperInsertionWrap {
        return getHelperInsertionWrap(doc, pos);
    }
}

// The minimized record field only displays the value as chips: focusing it opens the record
// configuration modal, so it shows no helper pane, value picker or fx adornment of its own.
export class RecordPreviewEditorConfig extends RecordConfigExpressionEditorConfig {
    showHelperPane(): boolean {
        return false;
    }
    acceptsInserts(): boolean {
        return false;
    }
    getAdornment() {
        return () => null;
    }
}

export class BooleanEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    deserializeValue(value: string): string {
        if (this.getIsValueCompatible(value)) {
            return value;
        }
        return "";
    }

    getIsValueCompatible(expValue: string) {
        if (!expValue) return true;
        return expValue.toLocaleLowerCase() === "true" || expValue.toLocaleLowerCase() === "false";
    }
}

export class ArrayEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    deserializeValue(value: string): string {
        if (this.getIsValueCompatible(value)) {
            return value;
        }
        return "";
    }

    getIsValueCompatible(expValue: string) {
        if (!expValue) return true;
        return expValue.trim().startsWith("[") && expValue.trim().endsWith("]");
    }
}

export class MapEditorConfig extends ChipExpressionEditorDefaultConfiguration {
    deserializeValue(value: string): string {
        if (this.getIsValueCompatible(value)) {
            return value;
        }
        return "";
    }

    getIsValueCompatible(expValue: string) {
        if (!expValue) return true;
        return expValue.trim().startsWith("{") && expValue.trim().endsWith("}");
    }
}
