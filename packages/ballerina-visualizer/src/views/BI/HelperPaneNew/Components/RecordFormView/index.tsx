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

// The record editor's form view: every field checked in the tree, one per row, written into the same
// record model the tree edits. The modal turns that model into source (`typesManager/generateValue`), so
// the code view and the parent form follow whatever is typed here.

import React, { createContext, useContext, useEffect, useReducer, useRef, useState } from "react";
import { isDefaultModelProviderExpr, TypeField } from "@wso2/ballerina-core";
import { Codicon, Dropdown, TextField } from "@wso2/ui-toolkit";
import {
    FormField, ModeToggle, NodeReferenceSelectEditor, StringTemplateEditorConfig, TypeChip
} from "@wso2/ballerina-side-panel";
import { usePromptFieldEditor } from "../RecordConstructView/PromptFieldEditorContext";
import { DEFAULT_MODEL_PROVIDER_ITEM } from "../../../../../utils/node-property-utils";
import { cloneElement, selectUnionMember, unionMemberName } from "../RecordConstructView/utils";
import {
    PrimitiveTypeName,
    childPath,
    choiceOptions,
    choiceValue,
    fieldKind,
    isNumberLiteral,
    isNil,
    isRequiredField,
    itemPath,
    literalModeOf,
    literalSource,
    literalText,
    NIL_LABEL,
    pickValueMember,
    resolveUnion,
    sectionRecord,
    selectedUnionMember,
    setChoiceValue,
    shownFields,
    takesNil,
    toStringLiteral,
    fieldElements,
    scrollBehavior,
    typeLabel,
    valueMember,
} from "./model";
import { fieldLabel, typeTitle } from "./changes";
import {
    CardBody,
    CardHeader,
    EmptyState,
    EnteringField,
    FieldBlock,
    FieldSlot,
    FieldDescription,
    FieldHeading,
    FieldLabel,
    FieldList,
    FieldRow,
    ItemCard,
    ItemRow,
    LinkButton,
    PathCrumb,
    PathSep,
    RecordBlock,
    RemoveButton,
    RequiredMark,
    SectionBody,
    SectionHeader,
    SectionPath,
    SectionRule,
    SectionTitle,
    ToggleButton,
} from "./styles";

/** What the modal needs to draw an expression editor for one field. */
export interface ExpressionEditorArgs {
    /** A key unique to the field within the record: its path. */
    id: string;
    value: string;
    onChange: (value: string) => void;
    field: TypeField;
    /** Typed as text, as a string template; a value from the Data Browser goes in as an interpolation. */
    text?: boolean;
    /** Typed as a prompt, a raw template, as the agent's forms edit an `ai:Prompt`. */
    prompt?: boolean;
    /** Shown while the field is empty. */
    placeholder?: string;
}

/** What a field shows under its input, such as the configurable line of a connection's field. */
export interface FieldFooterArgs {
    field: TypeField;
    path: string;
    /** Whether the field is written as an expression rather than typed as a literal. */
    isExpression: boolean;
    /** The literal the field holds, as source, or "" when it holds none. */
    value: string;
}

export interface RecordFormViewProps {
    /** The record being constructed: the model the tree edits. */
    record: TypeField;
    /** A field's value changed. The model already holds it; the modal regenerates the source. */
    onValueChange: () => void;
    /** Fields or items were added or removed, or a choice changed: the tree has to be redrawn. */
    onStructureChange: () => void;
    renderExpressionEditor: (args: ExpressionEditorArgs) => React.ReactNode;
    renderFieldFooter?: (args: FieldFooterArgs) => React.ReactNode;
    /** Where to keep whether each field, by path, is in expression mode, for the caller to read; the form's own if absent. */
    modes?: { current: Map<string, boolean> };
    /** A field was switched between its typed and expression modes. */
    onModeChange?: () => void;
    /** The review card of a change Copilot made to the field at a path, shown under it while it is reviewed. */
    renderChangeMark?: (path: string) => React.ReactNode;
    /** Where to keep which fields are shown, for a caller that draws the form anew; the form's own if absent. */
    shown?: ShownFields;
}

/** The fields shown, by path, kept across redraws, so only a field that was not shown before eases in. */
export interface ShownFields {
    // False until the form first draws, so the fields it opens with show at once.
    ready: boolean;
    paths: Set<string>;
}

interface FormViewContextValue extends Omit<RecordFormViewProps, "record" | "modes" | "onModeChange" | "shown"> {
    shown: ShownFields;
    isExpression: (path: string, initial: () => boolean) => boolean;
    setExpression: (path: string, expression: boolean) => void;
    /** An array's item is removed: the modes of the items after it move up with them. */
    forgetItem: (arrayPath: string, index: number) => void;
    /** An array's items are all replaced: their modes go with them. */
    forgetItems: (arrayPath: string) => void;
}

// Items keep a key while they live, so removing one redraws the others as they are rather than reusing its inputs.
const itemKeys = new WeakMap<TypeField, number>();
let nextItemKey = 0;
function itemKey(item: TypeField): number {
    if (!itemKeys.has(item)) {
        itemKeys.set(item, nextItemKey++);
    }
    return itemKeys.get(item);
}

const FormViewContext = createContext<FormViewContextValue | null>(null);

function useFormView(): FormViewContextValue {
    const context = useContext(FormViewContext);
    if (!context) {
        throw new Error("A record form field rendered outside RecordFormView");
    }
    return context;
}

export function RecordFormView(props: RecordFormViewProps) {
    const { record, modes: givenModes, onModeChange, shown: givenShown, ...handlers } = props;
    // Whether each field, by path, is in expression mode. It outlives a redraw, so switching a field to
    // Expression sticks while the user edits the others; a field not yet switched follows its value.
    const ownModes = useRef(new Map<string, boolean>());
    const modes = givenModes ?? ownModes;
    const [, redraw] = useReducer((count: number) => count + 1, 0);
    const ownShown = useRef<ShownFields>({ ready: false, paths: new Set() });
    const shown = givenShown ?? ownShown.current;
    useEffect(() => {
        shown.ready = true;
        return () => {
            shown.ready = false;
        };
    }, [shown]);

    const context: FormViewContextValue = {
        ...handlers,
        shown,
        isExpression: (path, initial) => {
            if (!modes.current.has(path)) {
                modes.current.set(path, initial());
            }
            return modes.current.get(path);
        },
        setExpression: (path, expression) => {
            modes.current.set(path, expression);
            redraw();
            onModeChange?.();
        },
        forgetItem: (arrayPath, index) => {
            const prefix = `${arrayPath}[`;
            const next = new Map<string, boolean>();
            modes.current.forEach((mode, key) => {
                const item = key.startsWith(prefix) ? /^(\d+)\](.*)$/.exec(key.slice(prefix.length)) : null;
                if (!item) {
                    next.set(key, mode);
                } else if (Number(item[1]) < index) {
                    next.set(key, mode);
                } else if (Number(item[1]) > index) {
                    next.set(`${prefix}${Number(item[1]) - 1}]${item[2]}`, mode);
                }
            });
            modes.current = next;
        },
        forgetItems: (arrayPath) => {
            const prefix = `${arrayPath}[`;
            modes.current = new Map(Array.from(modes.current).filter(([key]) => !key.startsWith(prefix)));
        },
    };

    const fields = shownFields(record);
    return (
        <FormViewContext.Provider value={context}>
            {fields.length === 0 ? (
                <EmptyState data-testid="record-form-empty">Select fields on the left to add them here.</EmptyState>
            ) : (
                <FieldList data-testid="record-form">
                    {fields.map((field) => (
                        <FieldView key={field.name} field={field} path={childPath("", field.name)} />
                    ))}
                </FieldList>
            )}
            {/* A change to the record as a whole, such as fields it left out, shows under the form without marking a field. */}
            {props.renderChangeMark && <div data-testid="record-form-changes">{props.renderChangeMark("")}</div>}
        </FormViewContext.Provider>
    );
}

// The path of the field a field is shown in, "" at the top.
const EnclosingField = createContext("");

// A field eases in when it was not shown before; one shown together with the field around it comes in with that one.
function useEntering(path: string): boolean {
    const { shown } = useFormView();
    const enclosing = useContext(EnclosingField);
    const [entering] = useState(() => shown.ready && !shown.paths.has(path) && (!enclosing || shown.paths.has(enclosing)));
    useEffect(() => {
        shown.paths.add(path);
        return () => {
            shown.paths.delete(path);
        };
    }, [shown, path]);
    return entering;
}

function FieldView(props: { field: TypeField; path: string; trail?: string[] }) {
    const entering = useEntering(props.path);
    const nested = useContext(EnclosingField) !== "";
    const ref = useRef<HTMLDivElement>(null);
    // A field ticked in the tree comes into view where it lands in the form, if it lands out of sight.
    useEffect(() => {
        if (entering) {
            ref.current?.scrollIntoView?.({ block: "nearest", behavior: scrollBehavior() });
        }
    }, []);
    useEffect(() => {
        fieldElements.set(props.field, ref.current);
        return () => {
            fieldElements.delete(props.field);
        };
    }, [props.field]);
    const view = <EnclosingField.Provider value={props.path}><FieldOfKind {...props} /></EnclosingField.Provider>;
    return entering
        ? <EnteringField ref={ref} nested={nested} data-testid="record-form-entering">{view}</EnteringField>
        : <FieldSlot ref={ref} nested={nested}>{view}</FieldSlot>;
}

function FieldOfKind({ field, path, trail }: { field: TypeField; path: string; trail?: string[] }) {
    switch (fieldKind(field)) {
        case "record":
            return <RecordSection field={field} path={path} trail={trail} />;
        case "array":
            return <ArrayField field={field} path={path} />;
        case "choice":
            return <ChoiceField field={field} path={path} />;
        case "primitive":
            return <PrimitiveField field={field} path={path} />;
        case "prompt":
            return <PromptField field={field} path={path} />;
        case "modelProvider":
            return <ModelProviderField field={field} path={path} />;
        default:
            return <ExpressionOnlyField field={field} path={path} />;
    }
}

function Label({ field, label }: { field: TypeField; label?: string }) {
    return (
        <FieldLabel title={field.name}>
            {label ?? fieldLabel(field)}
            {isRequiredField(field) && <RequiredMark>*</RequiredMark>}
            <TypeChip label={typeLabel(field)} />
        </FieldLabel>
    );
}

/**
 * A field's label, description and mode switch. The switch sits beside the description, as in the side panel; a
 * field with no description has it beside the label, so no row is left holding the switch alone.
 */
function FieldHeader({ field, children }: { field: TypeField; children?: React.ReactNode }) {
    if (!field.documentation) {
        return (
            <FieldRow>
                <div style={{ flex: 1, minWidth: 0 }}><Label field={field} /></div>
                {children}
            </FieldRow>
        );
    }
    return (
        <FieldHeading>
            <Label field={field} />
            <FieldRow>
                <FieldDescription>{field.documentation}</FieldDescription>
                {children}
            </FieldRow>
        </FieldHeading>
    );
}

// ---- Simple values --------------------------------------------------------------------------------------------

const textConfig = new StringTemplateEditorConfig();

/** Whether a value shows in its typed input: a literal, or for text a string template as well. */
function isTypedValue(source: string, typeName: PrimitiveTypeName): boolean {
    return literalText(source, typeName) !== undefined
        || (literalModeOf(typeName) === "Text" && textConfig.getIsValueCompatible(source));
}

/**
 * A string, number or boolean. A union that stands for one (`string?`) keeps its value on the union itself,
 * which RecordValueGenerator writes as is, so the value is read and written on `field` while the literal's
 * type comes from the member it resolves to.
 */
function PrimitiveField({ field, path }: { field: TypeField; path: string }) {
    const { isExpression, setExpression, renderExpressionEditor, renderFieldFooter, renderChangeMark } = useFormView();
    const typeName = (field.typeName === "union" ? valueMember(field).typeName : field.typeName) as PrimitiveTypeName;
    const { source, write } = useFieldValue(field);
    const expression = isExpression(path, () => !isTypedValue(source, typeName));
    const literalMode = literalModeOf(typeName);
    const placeholder = nilPlaceholder(field);

    const switchMode = (toExpression: boolean) => {
        if (toExpression === expression) {
            return;
        }
        // A literal reads the same as an expression; an expression that is no literal can't be shown as one.
        if (!toExpression && !isTypedValue(source, typeName)) {
            write("");
        }
        setExpression(path, toExpression);
    };

    return (
        <FieldBlock data-testid={`record-form-field-${path}`}>
            <FieldHeader field={field}>
                <ModeToggle
                    primaryLabel={literalMode}
                    secondaryLabel="Expression"
                    secondary={expression}
                    onChange={switchMode}
                    testId={`record-form-mode-${path}`}
                />
            </FieldHeader>
            {!expression && picksMember(field) && <UnionMemberSelect field={field} label={fieldLabel(field)} />}
            {expression ? (
                renderExpressionEditor({ id: path, value: source, onChange: write, field, placeholder })
            ) : literalMode === "Boolean" ? (
                <BooleanSelect field={field} path={path} label={field.name} source={source} onWrite={write} />
            ) : literalMode === "Text" ? (
                renderExpressionEditor({ id: path, value: source, onChange: write, field, text: true, placeholder })
            ) : (
                <LiteralInput path={path} typeName={typeName} source={source} onWrite={write} label={field.name}
                    placeholder={placeholder} />
            )}
            {renderFieldFooter?.({ field, path, isExpression: expression, value: expression ? "" : source })}
            {renderChangeMark?.(path)}
        </FieldBlock>
    );
}

// A prompt typed as one is a raw template; anything else written for it is an expression.
const isPromptTemplate = (source: string) => /^`[\s\S]*`$/.test(source.trim());
// A model provider is picked by its connection's name; anything else is an expression.
const IDENTIFIER = /^'?[A-Za-z_][A-Za-z0-9_]*$/;

/** A field's value, read and written on the field as source. */
function useFieldValue(field: TypeField) {
    const { onValueChange } = useFormView();
    const source = typeof field.value === "string" ? field.value : "";
    const write = (value: string) => {
        field.value = value;
        // A union that takes nil holds it while empty; RecordValueGenerator writes () from the picked member.
        if (takesNil(field)) {
            pickValueMember(field, value.trim() === "");
        }
        onValueChange();
    };
    return { source, write };
}

/** Shown in an empty field that can be nil: empty is None. */
const nilPlaceholder = (field: TypeField) => takesNil(field) ? NIL_LABEL : undefined;

/** A boolean's dropdown; its empty choice is None where the field can be nil. */
function BooleanSelect(props: { field: TypeField; path: string; label: string; source: string; onWrite: (source: string) => void }) {
    const { field, path, label, source, onWrite } = props;
    return (
        <Dropdown
            id={`record-form-${path}`}
            aria-label={label}
            value={literalText(source, "boolean") || ""}
            items={[{ value: "", content: nilPlaceholder(field) ?? "" }, { value: "true", content: "true" },
                { value: "false", content: "false" }]}
            onValueChange={onWrite}
            sx={{ width: "100%" }}
            containerSx={{ width: "100%" }}
        />
    );
}

/** An `ai:Prompt`, as the agent's forms edit one: a prompt with the Prompt Editor a click away, or an expression. */
function PromptField({ field, path }: { field: TypeField; path: string }) {
    const { isExpression, setExpression, renderExpressionEditor, renderChangeMark } = useFormView();
    const { source, write } = useFieldValue(field);
    const promptEditor = usePromptFieldEditor();
    // The Prompt Editor writes the field itself; the inline editor then starts again from what it wrote.
    const [edits, countEdit] = useReducer((count: number) => count + 1, 0);
    const prompt = !source.trim() || isPromptTemplate(source);
    const expression = isExpression(path, () => !prompt);
    const switchMode = (toExpression: boolean) => {
        if (!toExpression && !prompt) {
            write("");
        }
        setExpression(path, toExpression);
    };
    return (
        <FieldBlock data-testid={`record-form-field-${path}`}>
            <FieldHeader field={field}>
                <ModeToggle primaryLabel="Prompt" secondaryLabel="Expression" secondary={expression} onChange={switchMode}
                    testId={`record-form-mode-${path}`} />
            </FieldHeader>
            <React.Fragment key={edits}>
                {renderExpressionEditor({ id: path, value: source, onChange: write, field, prompt: !expression })}
            </React.Fragment>
            {!expression && promptEditor && (
                <LinkButton type="button" onClick={() => promptEditor.openPromptEditor(field, () => { write(field.value as string); countEdit(); })}>
                    <Codicon name="edit" /> Open in Prompt Editor
                </LinkButton>
            )}
            {renderChangeMark?.(path)}
        </FieldBlock>
    );
}

/** An `ai:ModelProvider`, as the agent's forms pick one: from the project's model providers, or as an expression. */
function ModelProviderField({ field, path }: { field: TypeField; path: string }) {
    const { isExpression, setExpression, renderExpressionEditor, renderChangeMark } = useFormView();
    const { source, write } = useFieldValue(field);
    const picked = !source.trim() || IDENTIFIER.test(source.trim()) || isDefaultModelProviderExpr(source.trim());
    const expression = isExpression(path, () => !picked);
    const switchMode = (toExpression: boolean) => {
        if (!toExpression && !picked) {
            write("");
        }
        setExpression(path, toExpression);
    };
    const selectField: FormField = {
        key: path,
        label: fieldLabel(field),
        type: "ACTION_EXPRESSION",
        // A field in the form is one the user is setting, as the agent's model provider is.
        optional: false,
        editable: true,
        documentation: field.documentation ?? "",
        value: source,
        types: [{ fieldType: "ACTION_EXPRESSION", selected: true }],
        enabled: true,
        codedata: { searchNodesKind: "MODEL_PROVIDER", staticItems: [DEFAULT_MODEL_PROVIDER_ITEM] },
    };
    return (
        <FieldBlock data-testid={`record-form-field-${path}`}>
            <FieldHeader field={field}>
                <ModeToggle primaryLabel="Select" secondaryLabel="Expression" secondary={expression} onChange={switchMode}
                    testId={`record-form-mode-${path}`} />
            </FieldHeader>
            {expression
                ? renderExpressionEditor({ id: path, value: source, onChange: write, field })
                // One block, so its Create New link keeps the editor's own spacing rather than the form's gap.
                : <div><NodeReferenceSelectEditor value={source} field={selectField} onChange={write} /></div>}
            {renderChangeMark?.(path)}
        </FieldBlock>
    );
}

/** A number input. A number that does not parse is shown but not written, so the source stays valid. */
function LiteralInput(props: {
    path: string;
    typeName: PrimitiveTypeName;
    source: string;
    label?: string;
    placeholder?: string;
    onWrite: (source: string) => void;
}) {
    const { path, typeName, source, label, placeholder, onWrite } = props;
    const [text, setText] = useState(() => literalText(source, typeName) ?? "");
    // The source this input last wrote or showed. A different one came from elsewhere (an item before this one was
    // removed, say), and the input shows it; its own writes coming back leave the text as typed.
    const knownSourceRef = useRef(source);
    useEffect(() => {
        if (source !== knownSourceRef.current) {
            knownSourceRef.current = source;
            setText(literalText(source, typeName) ?? "");
        }
    }, [source, typeName]);
    const isNumber = literalModeOf(typeName) === "Number";
    const invalid = isNumber && text.trim() !== "" && !isNumberLiteral(text, typeName);

    const handleChange = (next: string) => {
        setText(next);
        if (!isNumber || next.trim() === "" || isNumberLiteral(next, typeName)) {
            const written = literalSource(next, typeName);
            knownSourceRef.current = written;
            onWrite(written);
        }
    };

    return (
        <TextField
            id={`record-form-${path}`}
            aria-label={label}
            value={text}
            placeholder={placeholder}
            onTextChange={handleChange}
            errorMsg={invalid ? `Enter ${typeName === "int" || typeName === "byte" ? "a whole number" : "a number"}` : undefined}
            sx={{ width: "100%" }}
        />
    );
}

// ---- Choices --------------------------------------------------------------------------------------------------

/**
 * An `enum`, a union of constants, or a union whose picked member is one (`ProbeColor|int`). It can also take an
 * expression, written on the field itself.
 */
function ChoiceField({ field, path }: { field: TypeField; path: string }) {
    const { isExpression, setExpression, renderExpressionEditor, renderChangeMark, onStructureChange } = useFormView();
    const choice = valueMember(field);
    const current = choiceValue(choice);
    const { source, write } = useFieldValue(field);
    const expression = isExpression(path, () => !current && source.trim() !== "");

    const switchMode = (toExpression: boolean) => {
        if (toExpression === expression) {
            return;
        }
        if (toExpression) {
            for (const member of choice.members ?? []) {
                member.selected = false;
            }
            field.value = current === "()" ? current : current ? toStringLiteral(current) : "";
        } else {
            setChoiceValue(choice, current ?? choiceOptions(choice)[0]);
            field.value = "";
        }
        setExpression(path, toExpression);
        onStructureChange();
    };

    return (
        <FieldBlock data-testid={`record-form-field-${path}`}>
            <FieldHeader field={field}>
                <ModeToggle
                    primaryLabel="Select"
                    secondaryLabel="Expression"
                    secondary={expression}
                    onChange={switchMode}
                    testId={`record-form-mode-${path}`}
                />
            </FieldHeader>
            {picksMember(field) && <UnionMemberSelect field={field} label={fieldLabel(field)} />}
            {expression ? (
                renderExpressionEditor({
                    id: path,
                    value: source,
                    onChange: write,
                    field,
                })
            ) : (
                <ChoiceSelect field={field} path={path} label={field.name} />
            )}
            {renderChangeMark?.(path)}
        </FieldBlock>
    );
}

/** A choice's dropdown, for a field or a list item; a name picked replaces an expression the field held. */
function ChoiceSelect({ field, path, label }: { field: TypeField; path: string; label: string }) {
    const { onStructureChange } = useFormView();
    const choice = valueMember(field);
    // Nil beside a named set of constants, as in `ProbeColor?`, follows its names as None.
    const nilApart = choice !== field && takesNil(field);
    const nilPicked = nilApart && isNil(resolveUnion(field));
    const select = (name: string) => {
        if (nilApart) {
            pickValueMember(field, name === "()");
        }
        if (!nilApart || name !== "()") {
            setChoiceValue(choice, name);
        }
        field.value = "";
        onStructureChange();
    };
    const options = nilApart ? [...choiceOptions(choice), "()"] : choiceOptions(choice);
    return (
        <Dropdown
            id={`record-form-${path}`}
            aria-label={label}
            value={nilPicked ? "()" : choiceValue(choice) ?? ""}
            items={options.map((option) => ({ value: option, content: option === "()" ? NIL_LABEL : option }))}
            onValueChange={select}
            sx={{ width: "100%" }}
            containerSx={{ width: "100%" }}
        />
    );
}

// ---- Expressions ----------------------------------------------------------------------------------------------

/** A type the form has no input for, such as a map or an object: written as an expression. */
function ExpressionOnlyField({ field, path }: { field: TypeField; path: string }) {
    const { renderExpressionEditor, renderChangeMark } = useFormView();
    const { source, write } = useFieldValue(field);
    return (
        <FieldBlock data-testid={`record-form-field-${path}`}>
            <FieldHeader field={field} />
            {renderExpressionEditor({
                id: path,
                value: source,
                onChange: write,
                field,
                placeholder: nilPlaceholder(field),
            })}
            {renderChangeMark?.(path)}
        </FieldBlock>
    );
}

// ---- Records --------------------------------------------------------------------------------------------------

/**
 * A record's fields under a header, indented beside a guide line so it is clear which header they belong to. The
 * header names the field but not its record type: nothing is typed into it, and the tree shows the type.
 */
// Long paths keep their first record and last two; the full path is in the title.
const crumbs = (names: string[]) => names.length > 3 ? [names[0], "…", ...names.slice(-2)] : names;

/** Whether a union offers a choice of type: `string|string[]` does; `string?` and `"a"|"b"`, a choice of value, don't. */
const picksMember = (field: TypeField) =>
    field.typeName === "union" && resolveUnion(field) !== field
    && (field.members ?? []).filter((member) => member.typeName !== "()").length > 1;

interface UnionMemberSelectProps {
    field: TypeField;
    label: string;
    id?: string;
    picked?: TypeField;
    /** Instead of picking the union's member, as for the type of an item still to be added. */
    onPick?: (name: string) => void;
}

/** A union's member, picked where its fields are filled in. */
function UnionMemberSelect({ field, label, id = field.name, picked = selectedUnionMember(field), onPick }: UnionMemberSelectProps) {
    const { onStructureChange } = useFormView();
    const pick = onPick ?? ((name: string) => {
        if (selectUnionMember(field, name)) {
            onStructureChange();
        }
    });
    return (
        <Dropdown
            id={`record-form-member-${id}`}
            aria-label={`${label} Type`}
            value={unionMemberName(picked)}
            items={(field.members ?? []).map((member) => ({ content: typeTitle(member), value: unionMemberName(member) }))}
            sx={{ width: "100%" }}
            containerSx={{ width: "100%" }}
            onValueChange={pick}
        />
    );
}

/** A record's fields under its path; nested records follow as their own sections, so the form stays one column. */
function RecordSection({ field, path, trail = [] }: { field: TypeField; path: string; trail?: string[] }) {
    const { renderChangeMark } = useFormView();
    // Shown until then as the member the union falls back to (resolveUnion).
    const record = sectionRecord(field);
    useEffect(() => {
        if (field.typeName === "union" && !(field.members ?? []).some((member) => member.selected)) {
            // RecordValueGenerator builds a union from its selected member; the tree normally picks one.
            sectionRecord(field).selected = true;
        }
    }, [field]);
    const fields = shownFields(record);
    const names = [...trail, fieldLabel(field)];
    const shown = crumbs(names);
    const [open, setOpen] = useState(true);
    // A field ticked in the tree under a collapsed section has to come into view.
    useEffect(() => setOpen(true), [fields.length]);
    return (
        <RecordBlock data-testid={`record-form-section-${path}`}>
            <SectionHeader>
                <ToggleButton
                    type="button"
                    aria-expanded={open}
                    aria-label={`${open ? "Collapse" : "Expand"} ${names.join(" ")}`}
                    onClick={() => setOpen(!open)}
                >
                    <Codicon name={open ? "chevron-down" : "chevron-right"} />
                </ToggleButton>
                <SectionPath title={names.length > 1 ? names.join(" › ") : undefined}>
                    {shown.map((name, index) => (
                        <React.Fragment key={index}>
                            {index > 0 && <PathSep aria-hidden="true">›</PathSep>}
                            {index === shown.length - 1
                                ? <PathCrumb last title={field.name}>{name}</PathCrumb>
                                : <PathCrumb>{name}</PathCrumb>}
                        </React.Fragment>
                    ))}
                    {isRequiredField(field) && <RequiredMark>*</RequiredMark>}
                </SectionPath>
                <SectionRule />
            </SectionHeader>
            {renderChangeMark?.(path)}
            {open && (
                <FieldList>
                    {field.typeName === "union" && (field.members ?? []).length > 1 && (
                        <UnionMemberSelect field={field} label={names[names.length - 1]} />
                    )}
                    {fields.map((child) => (
                        <FieldView key={child.name} field={child} path={childPath(path, child.name)} trail={names} />
                    ))}
                    {fields.length === 0 && record.typeName !== "()" && (
                        <FieldDescription>Select its fields on the left.</FieldDescription>
                    )}
                </FieldList>
            )}
        </RecordBlock>
    );
}

// ---- Arrays ---------------------------------------------------------------------------------------------------

/** An array: records as cards, simple values as rows, anything else as one expression per item. */
function ArrayField({ field, path }: { field: TypeField; path: string }) {
    const { isExpression, setExpression, forgetItem, forgetItems, renderExpressionEditor, renderChangeMark, onValueChange,
        onStructureChange } = useFormView();
    const [open, setOpen] = useState(true);
    // A union such as `string|string[]` keeps its items on the array member; its own value stays on the union.
    const list = field.typeName === "union" ? resolveUnion(field) : field;
    const memberType = list.memberType;
    const itemKind = memberType ? fieldKind(memberType) : "expression";
    // Items of a union such as `MetadataFilters|MetadataFilter` are added as the member picked beside Add, as in the tree.
    const picksItemType = !!memberType && picksMember(memberType);
    const [itemTypeName, setItemTypeName] = useState<string>();
    const elements = list.elements ?? [];
    const source = typeof field.value === "string" ? field.value : "";
    const expression = isExpression(path, () => elements.length === 0 && source.trim() !== "" && source.trim() !== "[]");

    const setElements = (next: TypeField[]) => {
        list.elements = next;
        list.selected = true;
        onStructureChange();
    };

    const switchMode = (toExpression: boolean) => {
        if (toExpression === expression) {
            return;
        }
        // RecordValueGenerator writes the items when there are any, else the array's own value. The items stay until
        // an expression is typed, so switching back before then keeps them.
        if (!toExpression) {
            field.value = "";
        }
        setExpression(path, toExpression);
        onStructureChange();
    };

    const addLabel = picksItemType ? "Add" : itemKind === "record" ? "Add item" : "Add value";
    const addItem = () => setElements([...elements, cloneElement(newItemType(memberType, itemTypeName))]);

    return (
        <FieldBlock data-testid={`record-form-section-${path}`}>
            <SectionHeader>
                <ToggleButton
                    type="button"
                    aria-expanded={open}
                    aria-label={`${open ? "Collapse" : "Expand"} ${field.name}`}
                    onClick={() => setOpen(!open)}
                >
                    <Codicon name={open ? "chevron-down" : "chevron-right"} />
                </ToggleButton>
                <SectionTitle title={field.name}>
                    {fieldLabel(field)}
                    {field.name && isRequiredField(field) && <RequiredMark>*</RequiredMark>}
                </SectionTitle>
                <TypeChip label={typeLabel(field)} />
                <span style={{ flex: 1 }} />
                <ModeToggle
                    primaryLabel="Array"
                    secondaryLabel="Expression"
                    secondary={expression}
                    onChange={switchMode}
                    testId={`record-form-mode-${path}`}
                />
            </SectionHeader>
            {renderChangeMark?.(path)}
            {open && (
                <SectionBody>
                    {expression ? (
                        renderExpressionEditor({
                            id: path,
                            value: source,
                            onChange: (value) => {
                                // No items: RecordValueGenerator writes an empty item list as `[]`, over the expression.
                                delete list.elements;
                                forgetItems(path);
                                field.value = value;
                                onValueChange();
                            },
                            field,
                        })
                    ) : (
                        <>
                            {picksMember(field) && <UnionMemberSelect field={field} label={fieldLabel(field)} />}
                            {elements.map((element, index) => {
                                const elementPath = itemPath(path, index);
                                const remove = () => {
                                    forgetItem(path, index);
                                    setElements(elements.filter((_, i) => i !== index));
                                };
                                const kind = fieldKind(element);
                                if (kind === "record") {
                                    return (
                                        <ItemCard key={itemKey(element)} data-testid={`record-form-item-${elementPath}`}>
                                            <CardHeader>
                                                <span>Item {index + 1}</span>
                                                <RemoveButton type="button" aria-label={`Remove item ${index + 1}`} onClick={remove}>
                                                    <Codicon name="close" />
                                                </RemoveButton>
                                            </CardHeader>
                                            <CardBody>
                                                {element.typeName === "union" && (
                                                    <UnionMemberSelect field={element} label={`Item ${index + 1}`} id={elementPath} />
                                                )}
                                                {shownFields(sectionRecord(element)).map((child) => (
                                                    <FieldView key={child.name} field={child} path={childPath(elementPath, child.name)} />
                                                ))}
                                            </CardBody>
                                        </ItemCard>
                                    );
                                }
                                return (
                                    <ItemRow key={itemKey(element)} data-testid={`record-form-item-${elementPath}`}>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <ItemValue element={element} path={elementPath} label={`${field.name}, value ${index + 1}`} />
                                        </div>
                                        <RemoveButton type="button" aria-label={`Remove value ${index + 1}`} onClick={remove}>
                                            <Codicon name="close" />
                                        </RemoveButton>
                                    </ItemRow>
                                );
                            })}
                            {memberType && (
                                <ItemRow>
                                    <LinkButton
                                        type="button"
                                        style={{ alignSelf: "center" }}
                                        data-testid={`record-form-add-${path}`}
                                        onClick={addItem}
                                    >
                                        <Codicon name="add" /> {addLabel}
                                    </LinkButton>
                                    {picksItemType && (
                                        <div>
                                            <UnionMemberSelect field={memberType} label={`${fieldLabel(field)} Item`} id={`${path}-item`}
                                                picked={newItemType(memberType, itemTypeName)} onPick={setItemTypeName} />
                                        </div>
                                    )}
                                </ItemRow>
                            )}
                        </>
                    )}
                </SectionBody>
            )}
        </FieldBlock>
    );
}

/** The type a new item takes: the member picked beside Add, else the one a union such as `ProbeBasic?` stands for. */
const newItemType = (memberType: TypeField, picked?: string) =>
    memberType.members?.find((member) => unionMemberName(member) === picked) ?? resolveUnion(memberType);

/** A list item that is no record: the input of its type, else the expression it holds. */
function ItemValue({ element, path, label }: { element: TypeField; path: string; label: string }) {
    const { renderExpressionEditor } = useFormView();
    const { source, write } = useFieldValue(element);
    const kind = fieldKind(element);
    // A choice given as an expression of its own, such as a variable, stays that expression.
    if (kind === "choice" && (choiceValue(valueMember(element)) || !source)) {
        return <ChoiceSelect field={element} path={path} label={label} />;
    }
    if (kind === "primitive") {
        return <PrimitiveItem element={element} path={path} label={label} />;
    }
    if (kind === "array") {
        return <ArrayField field={element} path={path} />;
    }
    return <>{renderExpressionEditor({ id: path, value: source, onChange: write, field: element, placeholder: nilPlaceholder(element) })}</>;
}

/** One simple value of an array, typed as a literal of the array's member type, named by its list and place in it. */
function PrimitiveItem({ element, path, label }: { element: TypeField; path: string; label: string }) {
    const { isExpression, renderExpressionEditor } = useFormView();
    // A union of a simple type and nil, such as int?, is typed as that simple type, as for a field.
    const typeName = (element.typeName === "union" ? valueMember(element).typeName : element.typeName) as PrimitiveTypeName;
    const { source, write } = useFieldValue(element);
    const placeholder = nilPlaceholder(element);
    // A value no literal input can show (a reference, a call) is edited as the expression it is.
    if (isExpression(path, () => !isTypedValue(source, typeName))) {
        return <>{renderExpressionEditor({ id: path, value: source, onChange: write, field: element, placeholder })}</>;
    }
    if (literalModeOf(typeName) === "Text") {
        return <>{renderExpressionEditor({ id: path, value: source, onChange: write, field: element, text: true, placeholder })}</>;
    }
    if (literalModeOf(typeName) === "Boolean") {
        return <BooleanSelect field={element} path={path} label={label} source={source} onWrite={write} />;
    }
    return <LiteralInput path={path} typeName={typeName} source={source} onWrite={write} label={label} placeholder={placeholder} />;
}

export default RecordFormView;
