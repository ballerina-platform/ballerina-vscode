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

import styled from "@emotion/styled";
import { useState } from "react";
import { Codicon, Icon, LinkButton, ProgressRing, RadioButtonGroup, ThemeColors } from "@wso2/ui-toolkit";
import { AssistFieldTree, FieldFactory, FormField, SectionChanges, useFormContext } from "@wso2/ballerina-side-panel";
import { AvailableNode, EvaluationTemplateOption, unwrapBallerinaString } from "@wso2/ballerina-core";
import { Badge, HintText, SectionLabel, TemplateIconTile, TitleRow } from "./styles";
import {
    DataSourceMode, DataSourceParam, getTemplateIcon, getTemplateKind, partitionTemplateFields, templateArgumentSource
} from "./templateUtils";
import { EvalsetFileControl } from "./EvalsetFileControl";
import { AssistedChoice, ChoiceOption } from "../Forms/form-assist/AssistedChoice";

const Card = styled.div`
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    border: 1px solid var(--vscode-panel-border);
    border-radius: 8px;
    background-color: ${ThemeColors.SURFACE_DIM};
`;

const Header = styled.div`
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 16px;
    border-bottom: 1px solid var(--vscode-panel-border);
`;

const Description = styled(HintText)`
    margin-bottom: 12px;
`;

const HeaderContent = styled.div`
    flex: 1;
    min-width: 0;
`;

const Body = styled.div`
    padding: 4px 16px 28px;
`;

const FieldRow = styled.div`
    margin-top: 24px;
`;

const FirstFieldRow = styled(FieldRow)`
    margin-top: 8px;
`;

const FieldAfterTestInput = styled(FieldRow)`
    margin-top: 8px;
`;

const TestInputControls = styled.div`
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 8px;

    > * {
        margin-top: 0;
    }
`;

const QueriesField = styled.div`
    position: relative;
`;

// On the field's label row, which is always its first line.
const GenerateQueriesAction = styled.div`
    position: absolute;
    top: 0;
    right: 0;
`;

const TEST_INPUT_SLOT = 'testInput';
const TEST_INPUT_OPTIONS: ChoiceOption[] = [
    { value: 'evalset', label: 'From an evalset' },
    { value: 'queries', label: 'Enter queries manually' },
];
const toDataSourceMode = (value: string): DataSourceMode => value === 'queries' ? 'queries' : 'evalset';

const OptionalSettings = styled.div`
    margin-top: 24px;
    padding-top: 16px;
    border-top: 1px solid var(--vscode-panel-border);
`;

const OptionalSettingsHeader = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
`;

const OptionalSettingsActions = styled.div`
    display: flex;
    align-items: center;
    gap: 8px;
`;

interface TemplateConfigCardProps {
    template: AvailableNode;
    templateFields: FormField[];
    dataSourceParam?: DataSourceParam;
    dataSourceMode: DataSourceMode;
    onDataSourceModeChange: (mode: DataSourceMode) => void;
    agentFieldKey?: string;
    evalsetField?: FormField;
    queriesField?: FormField;
    hasEvalsets: boolean;
    selectedEvalsetFile: string;
    onCreateEvalset: () => void;
    onOpenEvalset: (evalsetFile: string) => void;
    onGenerateEvalset?: (options: EvaluationTemplateOption[]) => string;
    /** Returns queries to append to the ones already entered. */
    onGenerateQueries?: (existing: string[], options: EvaluationTemplateOption[]) => Promise<string[]>;
    onChangeTemplate: () => void;
    /** The surrounding modal already names the template and the agent, so the card drops both. */
    embedded?: boolean;
    /** Names the template above its description when the modal header names something else. */
    showTitle?: boolean;
}

export function TemplateConfigCard(props: TemplateConfigCardProps) {
    const {
        template, templateFields, dataSourceParam, dataSourceMode, onDataSourceModeChange,
        agentFieldKey, evalsetField, queriesField, hasEvalsets, selectedEvalsetFile,
        onCreateEvalset, onOpenEvalset, onGenerateEvalset, onGenerateQueries, onChangeTemplate,
        embedded, showTitle
    } = props;
    const [showOptionalSettings, setShowOptionalSettings] = useState(false);

    const dataSourceField = dataSourceMode === 'queries' ? queriesField : evalsetField;
    const { agentField, requiredFields: requiredTemplateFields, optionalFields: optionalTemplateFields } =
        partitionTemplateFields(templateFields, agentFieldKey);
    const optionFields = [...requiredTemplateFields, ...optionalTemplateFields];
    const { form } = useFormContext();

    const card = (
        <Card>
            {!embedded && <Header>
                <TemplateIconTile selected>
                    <Codicon name={getTemplateIcon(template)}
                        sx={{ display: 'flex', height: 'auto', width: 'auto' }}
                        iconSx={{ fontSize: '20px', lineHeight: 1, display: 'block', WebkitTextStroke: '0.4px currentColor' }} />
                </TemplateIconTile>
                <HeaderContent>
                    <TitleRow>
                        {template.metadata.label}
                        <Badge>{getTemplateKind(template)}</Badge>
                    </TitleRow>
                    <HintText>{template.metadata.description}</HintText>
                </HeaderContent>
                <LinkButton onClick={onChangeTemplate} sx={{ fontSize: 12, padding: 8, gap: 4 }}>
                    Change Template
                </LinkButton>
            </Header>}
            <Body>
                {/* The form hides the template's fields and the card draws them. */}
                <AssistFieldTree fields={optionFields.map(field => ({ ...field, hidden: false }))} form={form} />
                {agentField && !embedded && (
                    <FirstFieldRow>
                        <FieldFactory field={{ ...agentField, hidden: false }} />
                    </FirstFieldRow>
                )}

                {dataSourceParam && (
                    <FieldRow>
                        <SectionLabel>Test input</SectionLabel>
                        {dataSourceParam.kind === 'union' ? (
                            <HintText>How should test input be provided?</HintText>
                        ) : (
                            <HintText>This template evaluates against an evalset.</HintText>
                        )}
                        <TestInputControls>
                            {dataSourceParam.kind === 'union' && (
                                <AssistedChoice path={TEST_INPUT_SLOT} label="Test Input" options={TEST_INPUT_OPTIONS}
                                    value={dataSourceMode} onChange={(value) => onDataSourceModeChange(toDataSourceMode(value))}
                                    shows={{ evalset: evalsetField, queries: queriesField }}>
                                    <RadioButtonGroup
                                        orientation="horizontal"
                                        value={dataSourceMode}
                                        options={TEST_INPUT_OPTIONS.map(({ value, label }) => ({ id: `ds-${value}`, value, content: label }))}
                                        onChange={(e) => onDataSourceModeChange(toDataSourceMode(e.target.value))}
                                    />
                                </AssistedChoice>
                            )}
                            {dataSourceMode === 'evalset' ? (
                                <EvalsetFileControl
                                    field={dataSourceField}
                                    hasEvalsets={hasEvalsets}
                                    selectedEvalsetFile={selectedEvalsetFile}
                                    emptyState={{
                                        icon: <Codicon name="file" sx={{ fontSize: '16px', width: '16px', height: '16px' }} />,
                                        title: 'No evalset files found',
                                        description: <>
                                            Export traces from a conversation with an agent to create an evalset. You can also
                                            create an empty evalset below
                                            {dataSourceParam.kind === 'union'
                                                ? <>, or choose <strong>Enter queries manually</strong>.</>
                                                : '.'}
                                        </>,
                                        canCreate: true,
                                    }}
                                    onCreateEvalset={onCreateEvalset}
                                    onOpenEvalset={onOpenEvalset}
                                    onGenerateEvalset={onGenerateEvalset
                                        && (() => onGenerateEvalset(readTemplateOptions(form.getValues, optionFields)))}
                                />
                            ) : dataSourceField && (
                                <QueriesInput field={dataSourceField} optionFields={optionFields}
                                    onGenerate={onGenerateQueries} />
                            )}
                        </TestInputControls>
                    </FieldRow>
                )}

                {requiredTemplateFields.map((field, index) => {
                    const Row = dataSourceParam && index === 0 ? FieldAfterTestInput : FieldRow;
                    return (
                        <Row key={field.key}>
                            <FieldFactory field={{ ...field, hidden: false }} />
                        </Row>
                    );
                })}

                {optionalTemplateFields.length > 0 && (
                    <OptionalSettings>
                        <OptionalSettingsHeader>
                            <SectionLabel>Optional settings</SectionLabel>
                            <OptionalSettingsActions>
                                <SectionChanges fields={optionalTemplateFields} onReveal={() => setShowOptionalSettings(true)} />
                                <LinkButton
                                    aria-expanded={showOptionalSettings}
                                    onClick={() => setShowOptionalSettings(!showOptionalSettings)}
                                    sx={{ fontSize: 12, padding: 8, gap: 4 }}
                                >
                                    <Codicon name={showOptionalSettings ? "chevron-up" : "chevron-down"}
                                        iconSx={{ fontSize: 12 }} sx={{ height: 12 }} />
                                    {showOptionalSettings ? 'Collapse' : 'Expand'}
                                </LinkButton>
                            </OptionalSettingsActions>
                        </OptionalSettingsHeader>
                        {showOptionalSettings && optionalTemplateFields.map(field => (
                            <FieldRow key={field.key}>
                                <FieldFactory field={{ ...field, hidden: false }} />
                            </FieldRow>
                        ))}
                    </OptionalSettings>
                )}
            </Body>
        </Card>
    );

    return embedded ? (
        <>
            {showTitle && (
                <TitleRow>
                    {template.metadata.label}
                    <Badge>{getTemplateKind(template)}</Badge>
                </TitleRow>
            )}
            <Description>{template.metadata.description}</Description>
            {card}
        </>
    ) : card;
}

// Current values, so edits made before generating are included.
const readTemplateOptions = (getValues: (key: string) => unknown, fields: FormField[]): EvaluationTemplateOption[] =>
    fields.map(field => ({
        name: field.label,
        description: field.documentation,
        value: templateArgumentSource(getValues(field.key)),
    }));

interface QueriesInputProps {
    field: FormField;
    /** The template's other settings, which tell the generator what the evaluation checks. */
    optionFields: FormField[];
    onGenerate?: (existing: string[], options: EvaluationTemplateOption[]) => Promise<string[]>;
}

function QueriesInput({ field, optionFields, onGenerate }: QueriesInputProps) {
    const { form } = useFormContext();
    const [isGenerating, setIsGenerating] = useState(false);

    const readQueries = () => ((form.getValues(field.key) as string[] | undefined) ?? [])
        .filter(query => unwrapBallerinaString(query).trim());

    const generate = async () => {
        const options = readTemplateOptions(form.getValues, optionFields);
        setIsGenerating(true);
        try {
            const generated = await onGenerate(readQueries(), options);
            if (generated.length > 0) {
                // Re-read, so queries typed while generating are kept.
                form.setValue(field.key, [...readQueries(), ...generated], { shouldDirty: true });
            }
        } catch (error) {
            // The extension has already told the user why.
            console.error('Failed to generate queries:', error);
        } finally {
            setIsGenerating(false);
        }
    };

    return (
        <QueriesField>
            <FieldFactory field={{ ...field, hidden: false }} />
            {onGenerate && (
                <GenerateQueriesAction>
                    <LinkButton
                        onClick={isGenerating ? undefined : generate}
                        sx={{ fontSize: 12, gap: 4, padding: '0 8px', ...(isGenerating && { opacity: 0.6, cursor: 'default' }) }}
                    >
                        {isGenerating
                            ? <ProgressRing sx={{ width: 12, height: 12 }} />
                            : <Icon name="wand-magic-sparkles-solid" sx={{ width: 12, height: 12 }} iconSx={{ fontSize: '12px' }} />}
                        {isGenerating ? 'Generating Queries…' : 'Generate Queries'}
                    </LinkButton>
                </GenerateQueriesAction>
            )}
        </QueriesField>
    );
}
