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

import React, { useMemo, useRef } from "react";
import { useFormContext } from "../../context";
import { ContextAwareExpressionEditorProps, ExpressionEditor } from "./ExpressionEditor";
import { FormField } from "../Form/types";
import { getPrimaryInputType, InputType } from "@wso2/ballerina-core";

interface TemplateConfig {
    prefix: string;
    suffix: string;
}

export const TEMPLATE_CONFIGS: Record<string, TemplateConfig> = {
    "ai:Prompt": {
        prefix: "`",
        suffix: "`"
    },
    "string": {
        prefix: "string `",
        suffix: "`"
    }
};

/** The template a value is written as, preferring the field's own; a string|ai:Prompt field may hold a `string `...`` template. */
export function templateOf(value: string, preferred: TemplateConfig): TemplateConfig | undefined {
    return [preferred, ...Object.values(TEMPLATE_CONFIGS)].find(({ prefix, suffix }) =>
        value.length >= prefix.length + suffix.length && value.startsWith(prefix) && value.endsWith(suffix));
}

/** The text inside a template value, or the value itself when it is not one. */
export function templateText(value: string, template?: TemplateConfig): string {
    return template ? value.slice(template.prefix.length, -template.suffix.length) : value;
}

/** Wraps edited text back in a template, unless it already is one. */
export function wrapTemplate(value: string, { prefix, suffix }: TemplateConfig): string {
    return !value.startsWith(prefix) && !value.endsWith(suffix) ? `${prefix}${value}${suffix}` : value;
}

const getTemplateConfig = (inputTypes?: InputType[]): TemplateConfig => {
    if (!inputTypes) {
        return { prefix: "`", suffix: "`" };
    }
    const constraint = getPrimaryInputType(inputTypes)?.ballerinaType;
    return TEMPLATE_CONFIGS[constraint] || { prefix: "`", suffix: "`" };
};

const STRING_TEMPLATE = /^string\s*`([\s\S]*)`$/;
const RAW_TEMPLATE = /^`([^`]*)`$/;
const DOCUMENT_INTERPOLATION = /\$\{\s*<\s*ai:\w*Document\s*>/;

export const takesPrompt = (types: InputType[]) => types.some(type => type.ballerinaType?.split("|").includes("ai:Prompt"));

const takesStringOrPrompt = (types: InputType[]) => {
    const prompt = getPrimaryInputType(types);
    return prompt?.fieldType === "PROMPT" && prompt.ballerinaType === "string" && takesPrompt(types);
};

const templateBody = (value: string): string | undefined => (STRING_TEMPLATE.exec(value) ?? RAW_TEMPLATE.exec(value))?.[1];

// A string template cannot hold a document, so where the field takes both, a string prompt with a document is an ai:Prompt.
const promptType = (types: InputType[], value: string): string | undefined => {
    const prompt = getPrimaryInputType(types);
    if (prompt?.fieldType !== "PROMPT") {
        return undefined;
    }
    return takesStringOrPrompt(types) && DOCUMENT_INTERPOLATION.test(value) ? "ai:Prompt" : prompt.ballerinaType;
};

// Where the field takes both, the prompt is an ai:Prompt exactly while it holds a document.
const asPromptTemplate = (types: InputType[], value: string): string => {
    const body = takesStringOrPrompt(types) ? templateBody(value) : undefined;
    if (body === undefined) {
        return value;
    }
    return DOCUMENT_INTERPOLATION.test(body) ? `\`${body}\`` : `string \`${body}\``;
};

// The field as its value makes it, without changing the field the form holds.
const withPromptType = (field: FormField, type: string | undefined): FormField => {
    const prompt = getPrimaryInputType(field.types);
    return !type || type === prompt?.ballerinaType ? field
        : { ...field, types: field.types.map((inputType) => (inputType === prompt ? { ...inputType, ballerinaType: type } : inputType)) };
};

export const ContextAwareRawExpressionEditor = (props: ContextAwareExpressionEditorProps) => {
    const { form, expressionEditor, targetLineRange, fileName } = useFormContext();
    const type = promptType(props.field.types, String(form.watch(props.field.key) ?? ""));
    const field = useMemo(() => withPromptType(props.field, type), [props.field, type]);
    const templateConfig = getTemplateConfig(field.types);
    // The template the value was written as, so saving keeps it.
    const written = useRef<TemplateConfig>();

    const getSanitizedExp = (value: string) => {
        if (!value) {
            return value;
        }
        if (takesStringOrPrompt(props.field.types)) {
            return templateBody(value) ?? value;
        }
        const template = templateOf(value, templateConfig);
        written.current = template ?? written.current;
        return templateText(value, template);
    };

    const getRawExp = (value: string) => value && wrapTemplate(value, written.current ?? templateConfig);

    return (
        <ExpressionEditor
            fileName={fileName}
            targetLineRange={targetLineRange}
            helperPaneZIndex={props.helperPaneZIndex}
            {...form}
            {...expressionEditor}
            {...props}
            field={field}
            rawExpression={(value: string) => asPromptTemplate(props.field.types, getRawExp(value))}
            sanitizedExpression={getSanitizedExp}
        />
    );
};
