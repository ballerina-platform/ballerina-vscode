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

import { keyframes } from "@emotion/react";
import styled from "@emotion/styled";
import { AgentSkillData, canOpenAgentSkill } from "@wso2/ballerina-core";
import { Codicon, ThemeColors } from "@wso2/ui-toolkit";
import { KeyboardEvent, MouseEvent } from "react";
import { VSCodeButton } from "@vscode/webview-ui-toolkit/react";
import { isSkillEntryRemovable, skillLabel } from "../AIChatAgent/agentSkillsEdit";
import { IconButton, IconContainer, PlaceholderText, Row, RowActions, RowInfo, ScrollableContent, Section, SectionDescription, SectionHeader, SectionTitle, TypeBadge } from "./styles";

const spin = keyframes`
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
`;

// The icon of a skill being added, until the reloaded definition has it.
const Spinning = styled.span`
    display: flex;
    animation: ${spin} 1s linear infinite;
`;

/** How each kind of skill entry is badged; an expression (such as ...moreSkills) is only known as code. */
export const SKILL_KIND_LABELS: Record<AgentSkillData["kind"], string> = {
    PACKAGED_SKILL_SOURCE: "Packaged",
    LOCAL_SKILL_SOURCE: "Folder",
    INLINE_SKILL: "Inline",
    EXPRESSION: "In code",
};

// A long skill name or path ellipsizes instead of pushing the row's badge out of the card.
/** What is wrong with a skill, under its name. */
export const SkillProblemText = styled.span<{ error: boolean }>`
    display: block;
    font-size: 12px;
    color: ${(props: { error: boolean }) =>
        props.error ? "var(--vscode-errorForeground)" : "var(--vscode-editorWarning-foreground)"};
    overflow-wrap: anywhere;
`;

export const SkillLabel = styled.span`
    font-size: 13px;
    color: ${ThemeColors.ON_SURFACE};
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
`;

/** Whether a skill row opens something: only an entry whose folder is known (the canvas's rule, in ballerina-core). */
export const canOpenSkillRow = canOpenAgentSkill;

interface AgentSkillsSectionProps {
    /** The agent's skills; undefined when its ai module has no skills, which hides the section. */
    skills?: AgentSkillData[];
    /** The agent's skills are set by code the designer can't change, such as `skills = mySkills`. */
    readOnly?: boolean;
    onOpenSkill(skill: AgentSkillData): void;
    onAddSkill?(): void;
    onRemoveSkill?(skill: AgentSkillData): void;
}

/** The Definition page's Skills section: the agent's skills, with Add Skill and Remove like its tools. */
export function AgentSkillsSection({ skills, readOnly, onOpenSkill, onAddSkill, onRemoveSkill }: AgentSkillsSectionProps) {
    if (!skills) {
        return null;
    }
    const canAdd = !readOnly && !!onAddSkill;
    return (
        <Section data-testid="agent-definition-skills">
            <SectionHeader>
                <div>
                    <SectionTitle>Skills</SectionTitle>
                    <SectionDescription>
                        {readOnly
                            ? "Instructions the agent loads when a task needs them. They're set in the agent's code."
                            : "Instructions the agent loads when a task needs them."}
                    </SectionDescription>
                </div>
                {canAdd && (
                    <VSCodeButton appearance="primary" title="Add Skill" onClick={onAddSkill} data-testid="agent-definition-add-skill">
                        <Codicon name="add" sx={{ marginRight: 8 }} /> Skill
                    </VSCodeButton>
                )}
            </SectionHeader>
            <ScrollableContent>
                {skills.length === 0 && <PlaceholderText data-testid="agent-definition-no-skills">No skills yet</PlaceholderText>}
                {skills.map((skill, index) => {
                    const label = skillLabel(skill);
                    // A skill still being saved has no actions until the reloaded class shows it.
                    const openable = !skill.pending && canOpenSkillRow(skill);
                    const removable = !skill.pending && !readOnly && !!onRemoveSkill && isSkillEntryRemovable(skill);
                    const open = () => onOpenSkill(skill);
                    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
                        if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                            event.preventDefault();
                            open();
                        }
                    };
                    return (
                        <Row
                            key={`${skill.source ?? skill.path ?? skill.name}-${index}`}
                            clickable={openable}
                            data-testid={`agent-definition-skill-${label}`}
                            data-pending={skill.pending ? "true" : undefined}
                            style={skill.pending ? { cursor: "progress" } : undefined}
                            {...(openable ? { role: "button", tabIndex: 0, onClick: open, onKeyDown } : {})}
                        >
                            <RowInfo>
                                <IconContainer>
                                    {skill.pending
                                        ? <Spinning><Codicon name="loading" /></Spinning>
                                        : <Codicon name={skill.problem ? (skill.problem.severity === "error" ? "error" : "warning") : "book"} />}
                                </IconContainer>
                                <div style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                                    <SkillLabel title={skill.path ?? skill.source ?? skill.name}>{label}</SkillLabel>
                                    {skill.problem && (
                                        <SkillProblemText error={skill.problem.severity === "error"} data-testid={`agent-definition-skill-problem-${label}`}>
                                            {skill.problem.severity === "error" ? "Can't load: " : ""}{skill.problem.message}
                                        </SkillProblemText>
                                    )}
                                </div>
                            </RowInfo>
                            <RowActions>
                                <TypeBadge>{skill.pending ? "Adding…" : SKILL_KIND_LABELS[skill.kind]}</TypeBadge>
                                {removable && (
                                    <IconButton
                                        title="Remove skill"
                                        aria-label={`Remove skill ${label}`}
                                        role="button"
                                        tabIndex={0}
                                        onClick={(e: MouseEvent) => { e.stopPropagation(); onRemoveSkill(skill); }}
                                        onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                onRemoveSkill(skill);
                                            }
                                        }}
                                    >
                                        <Codicon name="trash" />
                                    </IconButton>
                                )}
                            </RowActions>
                        </Row>
                    );
                })}
            </ScrollableContent>
        </Section>
    );
}
