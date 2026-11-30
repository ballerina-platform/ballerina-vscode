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
import { A2aAgentCardInfo } from "@wso2/ballerina-core";
import React, { useState } from "react";
import { Button, Codicon, Icon, ThemeColors } from "@wso2/ui-toolkit";
import {
    ErrorMessage, InfoMessage, InlineSpinner, LoadingMessage, ToolsContainer, ToolsHeader, ToolsTitle,
} from "../Mcp/McpToolsSelection";

/**
 * The remote agent's Agent Card, shown under the Agent Card field the way the MCP form shows a server's tools: the
 * same panel, header, messages and spinner.
 */

const Rows = styled.div`
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0 12px 12px 12px;
`;

const Row = styled.div`
    display: grid;
    grid-template-columns: 96px 1fr;
    gap: 8px;
    font-size: 12px;
    color: ${ThemeColors.ON_SURFACE};
`;

const Label = styled.div`
    color: ${ThemeColors.ON_SURFACE_VARIANT};
`;

const Value = styled.div`
    min-width: 0;
    overflow-wrap: anywhere;
`;

const List = styled.ul`
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
`;

// Each capability is marked with a tick when the agent has it and a cross when it doesn't
const CapabilityItem = styled.li<{ on: boolean }>`
    display: flex;
    align-items: center;
    gap: 6px;
    color: ${(p: { on: boolean }) => (p.on ? ThemeColors.ON_SURFACE : ThemeColors.ON_SURFACE_VARIANT)};
`;

const ModeItem = styled.li`
    &::before {
        content: "\2022";
        margin-right: 6px;
        color: ${ThemeColors.ON_SURFACE_VARIANT};
    }
`;

const Skill = styled.div`
    padding: 4px 0;
    border-top: 1px solid ${ThemeColors.OUTLINE_VARIANT};
    &:first-of-type {
        border-top: none;
        padding-top: 0;
    }
`;

const ToggleSkills = styled.button`
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 4px;
    padding: 0;
    border: none;
    background: none;
    font: inherit;
    color: var(--vscode-textLink-foreground);
    cursor: pointer;
    &:hover {
        text-decoration: underline;
    }
    &:focus-visible {
        outline: 1px solid var(--vscode-focusBorder);
    }
`;

const Muted = styled.div`
    color: ${ThemeColors.ON_SURFACE_VARIANT};
`;

// How many skills show before the rest are expanded
const COLLAPSED_SKILL_COUNT = 2;

function Capability({ label, on }: { label: string; on: boolean }) {
    return (
        <CapabilityItem on={on} aria-label={`${label}: ${on ? "available" : "not available"}`}>
            <Codicon
                name={on ? "check" : "close"}
                sx={{ color: on ? "var(--vscode-testing-iconPassed)" : ThemeColors.ON_SURFACE_VARIANT }}
            />
            {label}
        </CapabilityItem>
    );
}

function Modes({ label, modes }: { label: string; modes: string[] }) {
    if (modes.length === 0) {
        return null;
    }
    return (
        <Row>
            <Label>{label}</Label>
            <Value>
                <List>{modes.map((mode) => <ModeItem key={mode}>{mode}</ModeItem>)}</List>
            </Value>
        </Row>
    );
}

// The first skills, with the rest behind a toggle so a long card doesn't push the form down
function Skills({ skills }: { skills: A2aAgentCardInfo["skills"] }) {
    const [expanded, setExpanded] = useState(false);
    const hidden = skills.length - COLLAPSED_SKILL_COUNT;
    const shown = expanded || hidden <= 0 ? skills : skills.slice(0, COLLAPSED_SKILL_COUNT);
    return (
        <>
            {skills.length === 0 && <Muted>None listed</Muted>}
            {shown.map((skill) => (
                <Skill key={skill.id || skill.name}>
                    <div style={{ fontWeight: 600 }}>{skill.name}</div>
                    {skill.description && <Muted>{skill.description}</Muted>}
                    {skill.examples.length > 0 && <Muted>e.g. "{skill.examples[0]}"</Muted>}
                </Skill>
            ))}
            {hidden > 0 && (
                <ToggleSkills type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
                    <Codicon name={expanded ? "chevron-up" : "chevron-down"} />
                    {expanded ? "Show less" : `Show ${hidden} more`}
                </ToggleSkills>
            )}
        </>
    );
}

// The card's binding names, as people write them
function bindingLabel(binding?: string): string | undefined {
    return binding === "JSONRPC" ? "JSON-RPC" : binding;
}

export interface AgentCardViewProps {
    card?: A2aAgentCardInfo;
    loading: boolean;
    /** Why the card couldn't be read. */
    error?: string;
    /** Why the toolkit can't call this agent, though the card was read. */
    unsupported?: string;
    /** What the form still needs for this card, such as the credential it requires. */
    problem?: string;
    /** Something to know that doesn't stop the save, such as where an OAuth2 credential goes. */
    notice?: string;
    /** Whether the Agent Card field has a value to read the card from. */
    canFetch: boolean;
    onFetch: () => void;
}

export function AgentCardView({ card, loading, error, unsupported, problem, notice, canFetch, onFetch }: AgentCardViewProps) {
    return (
        <ToolsContainer>
            <ToolsHeader>
                <ToolsTitle>
                    {card ? card.name : "Agent Card"}
                    {card?.version && <Muted style={{ fontSize: 12, display: "inline", marginLeft: 6 }}>v{card.version}</Muted>}
                </ToolsTitle>
                <Button onClick={onFetch} appearance="secondary" disabled={!canFetch || loading}>
                    <Icon name="bi-retry" sx={{ marginRight: "6px", width: 16, height: 16, fontSize: 16 }} />
                    {loading ? "Fetching..." : card || error ? "Fetch Again" : "Fetch Card"}
                </Button>
            </ToolsHeader>
            {!loading && !card && problem && <ErrorMessage>{problem}</ErrorMessage>}
            {!loading && !card && !error && !notice && !problem && (
                <InfoMessage style={{ paddingBottom: 12 }}>
                    Enter where the agent serves its card and fetch it to see what the agent does and the credential it needs.
                </InfoMessage>
            )}
            {loading && (
                <LoadingMessage>
                    <InlineSpinner />
                    Reading the Agent Card...
                </LoadingMessage>
            )}
            {!loading && !card && !error && notice && <InfoMessage style={{ paddingBottom: 12 }}>{notice}</InfoMessage>}
            {!loading && error && (
                <>
                    <InfoMessage>Unable to read the Agent Card.</InfoMessage>
                    <ErrorMessage maxHeight="100px">{error}</ErrorMessage>
                </>
            )}
            {!loading && card && (
                <>
                    {card.description && <InfoMessage>{card.description}</InfoMessage>}
                    {unsupported && <ErrorMessage>{unsupported}</ErrorMessage>}
                    {!unsupported && problem && <ErrorMessage>{problem}</ErrorMessage>}
                    {!unsupported && !problem && notice && <InfoMessage>{notice}</InfoMessage>}
                    <Rows>
                        {card.provider && <Row><Label>Provider</Label><Value>{card.provider}</Value></Row>}
                        <Row>
                            <Label>Endpoint</Label>
                            <Value>
                                {card.endpointUrl}
                                <Muted>
                                    {[bindingLabel(card.protocolBinding), card.protocolVersion && `A2A ${card.protocolVersion}`]
                                        .filter(Boolean).join(" · ")}
                                </Muted>
                            </Value>
                        </Row>
                        <Row>
                            <Label>Capabilities</Label>
                            <Value>
                                <List>
                                    <Capability label="Streaming" on={card.streaming} />
                                    <Capability label="Push notifications" on={card.pushNotifications} />
                                    <Capability label="Extended card" on={card.extendedAgentCard} />
                                </List>
                            </Value>
                        </Row>
                        <Row>
                            <Label>Credential</Label>
                            <Value>
                                {card.requiredSchemes.length === 0 ? "None required" : card.requiredSchemes
                                    .map((name) => card.securitySchemes.find((s) => s.name === name)?.kind ?? name)
                                    .join(", ")}
                                {card.requiredSchemes.length > 0 && card.anonymousAllowed && <Muted>Optional</Muted>}
                            </Value>
                        </Row>
                        <Modes label="Input modes" modes={card.inputModes} />
                        <Modes label="Output modes" modes={card.outputModes} />
                        <Row>
                            <Label>Skills ({card.skills.length})</Label>
                            <Value>
                                <Skills key={card.name} skills={card.skills} />
                            </Value>
                        </Row>
                    </Rows>
                </>
            )}
        </ToolsContainer>
    );
}

export default AgentCardView;
