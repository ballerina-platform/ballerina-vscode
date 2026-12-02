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
import React, { useEffect, useMemo, useState } from 'react';
import { AssistHeaderButton } from "@wso2/ballerina-side-panel";
import { useRpcContext } from '@wso2/ballerina-rpc-client';
import { AgentTriggerEdit, AgentTriggerKind, DIRECTORY_MAP, PropertyModel, SCHEDULE_MODULE, ServiceInitModel, ServiceModel, TriggerModelsResponse, deriveBasePath, hasBlockingValidationErrors, isSamePath } from '@wso2/ballerina-core';
import { Codicon, Icon, SearchBox } from '@wso2/ui-toolkit';

import { useVisualizerContext } from '../../../Context';
import { CardGrid, PanelViewMore, Title, TitleWrapper } from '../ComponentListView/styles';
import { BodyText } from '../../styles';
import ButtonCard from '../../../components/ButtonCard';
import { RelativeLoader } from '../../../components/RelativeLoader';
import { getIntegrationIcon } from '../ComponentListView/integrationIcon';
import { AutomationAlreadyExistsTooltip, cardMatchesSearch, isBetaModule } from '../ComponentListView/componentListUtils';
import { AUTOMATION_CARD, VOICE_AGENT_ARTIFACT_INFO } from '../components/artifactCards';
import { CentralSearchPanel } from '../ComponentListView/CentralSearchPanel';
import {
    BackButton,
    CloseButton,
    HeaderTitleContainer,
    PopupContent,
    PopupHeader,
    PopupSubtitle,
    PopupTitle,
} from '../Connection/styles';
import { PopupModal, PopupModalStep, PopupModalStepDirection } from '../../../components/PopupModal';
import { ServiceCreationView } from '../ServiceDesigner/ServiceCreationView';
import { A2aServerForm } from './A2aServerForm';
import { AgentScopeProvider, scopeOf, useModuleAgent } from "./agentScope";
import { openServiceConfiguration } from "./utils";
import { AgentEventChannel, AgentKind } from "@wso2/ballerina-core";

const subtitleFor = (agentName: string, channel: CentralChannel | null, agentEvent?: AgentEventChannel) => {
    if (agentEvent) {
        return channel
            ? `Configure the endpoint that will deliver ${agentEvent.name} data to a running ${agentName} instance`
            : `Deliver ${agentEvent.name} data to a ${agentName} instance that is already running`;
    }
    return channel
        ? `Configure the trigger that will call ${agentName}`
        : `Connect ${agentName} to a channel that will call it`;
};

export interface AddAgentTriggerPopupProps {
    agentName: string;
    agentOrgName?: string;
    agentKind?: AgentKind;
    agentEvent?: AgentEventChannel;
    /** Opens the Schedule form filled from this trigger, to edit it. */
    editTrigger?: AgentTriggerEdit;
    projectPath?: string;
    onClose: () => void;
}

const SECTIONS: { kind: AgentTriggerKind; title: string; description: string }[] = [
    {
        kind: "CHAT",
        title: "Chat Channels",
        description: "Incoming messages are passed to the agent and its reply is sent back.",
    },
    {
        kind: "HTTP",
        title: "API Endpoints",
        description: "Expose the agent at a URL. A caller sends a request and gets the agent's answer back.",
    },
    {
        kind: "A2A",
        title: "Agent-to-Agent",
        description: "Attach this agent to A2A so other agents can call it over the A2A protocol.",
    },
    {
        kind: "AI_PLATFORM",
        title: "AI Platforms",
        description: "Run the agent as a hosted agent on an AI platform.",
    },
    {
        kind: "EVENT",
        title: "Event Sources",
        description: "The agent runs when something happens in another system.",
    },
    {
        kind: "FILE",
        title: "File Sources",
        description: "The agent runs when a file becomes available in a location.",
    },
    {
        kind: "SCHEDULE",
        title: "Automations",
        description: "The agent runs without an incoming request: when the integration starts, or on a schedule.",
    },
];

const EVENT_TRIGGER_SECTIONS: Partial<Record<AgentTriggerKind, { available: boolean; description: string }>> = {
    HTTP: {
        available: true,
        description: "Expose the channel at a URL. A caller sends data to a running instance and gets the channel's reply back.",
    },
    EVENT: { available: false, description: "Not available for a data event yet." },
    FILE: { available: false, description: "Not available for a data event yet." },
};

type CentralChannel = ServiceModel & { isLocalRepository?: boolean };

const PATH_SEEDED_MODULES = ["ai", "http"];
const FORM_STEP_MAX_WIDTH = 700;

const channelDefaults = (channel: ServiceModel, agentName: string) =>
    PATH_SEEDED_MODULES.includes(channel.moduleName) && agentName
        ? { basePath: deriveBasePath(agentName) }
        : undefined;

// Chat and voice match their cards on the Integrator's Add Artifact screen, not their module's brand glyph.
const CHANNEL_CODICONS: Record<string, string> = {
    ai: "comment-discussion",
    [VOICE_AGENT_ARTIFACT_INFO.moduleName]: "mic",
};

// The built-in chat and voice channels lead their section, and Choreo Agent Manager leads the AI platforms;
// the rest follow by name.
const PINNED_CHANNELS = ["ai", VOICE_AGENT_ARTIFACT_INFO.moduleName, "amp"];

const pinRank = (channel: ServiceModel) => {
    const rank = PINNED_CHANNELS.indexOf(channel.moduleName);
    return rank === -1 ? PINNED_CHANNELS.length : rank;
};

const byPinThenName = (a: ServiceModel, b: ServiceModel) =>
    pinRank(a) - pinRank(b) || a.name.localeCompare(b.name);

const popupTitle = (channel: CentralChannel | null, triggerListener?: string) => {
    if (triggerListener) {
        return "Edit Schedule";
    }
    return channel ? channel.name : "Add Trigger";
};

const isA2aChannel = (channel: ServiceModel | null) =>
    channel?.orgName === "ballerina" && channel?.moduleName === "a2a";

// Not a package: the agent-trigger channel that writes the integration's main function.
const AUTOMATION_MODULE = "automation";
const AUTOMATION_CHANNEL = {
    id: -1, name: AUTOMATION_CARD.displayName, orgName: "ballerina", packageName: AUTOMATION_MODULE,
    moduleName: AUTOMATION_MODULE, agentTriggerKind: "SCHEDULE",
} as CentralChannel;

const isAutomation = (channel: ServiceModel) => channel.moduleName === AUTOMATION_MODULE;

const hiddenValue = (value?: string) => ({ value, enabled: true }) as PropertyModel;

const automationModel = (agentName: string, agentOrgName?: string, agentKind?: AgentKind) => ({
    id: AUTOMATION_MODULE, displayName: AUTOMATION_CARD.displayName, description: "", orgName: "ballerina",
    packageName: AUTOMATION_MODULE, moduleName: AUTOMATION_MODULE, version: "", type: AUTOMATION_MODULE, icon: "",
    properties: { agentName: hiddenValue(agentName), agentOrg: hiddenValue(agentOrgName), agentKind: hiddenValue(agentKind) },
}) as ServiceInitModel;

const channelIcon = (channel: ServiceModel) =>
    channel.moduleName === SCHEDULE_MODULE || isAutomation(channel)
        ? <Icon name={isAutomation(channel) ? "bi-task" : "bi-clock"} iconSx={{ fontSize: "24px", width: "24px", height: "24px" }} />
        : CHANNEL_CODICONS[channel.moduleName]
        ? (
            <Icon
                name={CHANNEL_CODICONS[channel.moduleName]}
                isCodicon
                sx={{ display: "flex", alignItems: "center", justifyContent: "center" }}
                iconSx={{ fontSize: "24px", width: "24px", height: "24px" }}
            />
        )
        : getIntegrationIcon(channel);

export function AddAgentTriggerPopup(props: AddAgentTriggerPopupProps) {
    const { agentName, agentOrgName, agentKind, agentEvent, editTrigger, projectPath, onClose } = props;
    const triggerListener = editTrigger?.listenerName;
    const { rpcClient } = useRpcContext();
    const agent = useModuleAgent(agentName, agentKind === "durable");
    const { cacheTriggers, setCacheTriggers } = useVisualizerContext();
    const [triggers, setTriggers] = useState<TriggerModelsResponse>(cacheTriggers);
    const [isLoading, setIsLoading] = useState(cacheTriggers.local.length === 0);
    const [channel, setChannel] = useState<CentralChannel>(null);
    const [direction, setDirection] = useState<PopupModalStepDirection>("forward");
    const [query, setQuery] = useState("");

    const showChannel = (next: CentralChannel, to: PopupModalStepDirection) => {
        setDirection(to);
        setChannel(next);
    };

    useEffect(() => {
        if (cacheTriggers.local.length > 0) {
            setTriggers(cacheTriggers);
            setIsLoading(false);
            return;
        }
        let cancelled = false;
        rpcClient
            .getServiceDesignerRpcClient()
            .getTriggerModels({ query: "" })
            .then((model) => {
                if (cancelled) {
                    return;
                }
                setTriggers(model);
                setCacheTriggers(model);
            })
            .catch((error: unknown) => console.error(">>> Error fetching trigger models", error))
            .finally(() => {
                if (!cancelled) {
                    setIsLoading(false);
                }
            });
        return () => {
            cancelled = true;
        };
    }, [rpcClient]);

    useEffect(() => {
        if (!editTrigger || isLoading) {
            return;
        }
        const schedule = triggers.local?.find((trigger) => trigger.moduleName === SCHEDULE_MODULE);
        if (schedule) {
            setChannel(schedule);
            return;
        }
        onClose();
        openServiceConfiguration(rpcClient, editTrigger);
    }, [editTrigger, isLoading, triggers]);

    const [automationHasCode, setAutomationHasCode] = useState(false);

    useEffect(() => {
        void (async () => {
            const { projectPath: current } = await rpcClient.getVisualizerLocation();
            const { projects } = await rpcClient.getBIDiagramRpcClient().getProjectStructure();
            const main = projects.find((project) => isSamePath(project.projectPath, current))
                ?.directoryMap[DIRECTORY_MAP.AUTOMATION]?.[0]?.position;
            setAutomationHasCode(Boolean(main) && main.endLine - main.startLine > 1);
        })();
    }, [rpcClient]);

    const addAutomation = async (close: () => void) => {
        const res = await rpcClient.getServiceDesignerRpcClient().createServiceAndListener({
            filePath: "", serviceInitModel: automationModel(agentName, agentOrgName, agentKind),
        });
        if (res?.error || hasBlockingValidationErrors(res?.validationErrors)) {
            console.error(">>> Could not add the automation", res?.error ?? res?.validationErrors);
            return;
        }
        close();
    };

    const sections = useMemo(
        () => SECTIONS
            .map((section) => ({
                ...section,
                ...(agentEvent ? EVENT_TRIGGER_SECTIONS[section.kind] : { available: true }),
                channels: [...(triggers.local ?? []), AUTOMATION_CHANNEL]
                    .filter((trigger) => trigger.agentTriggerKind === section.kind
                        && cardMatchesSearch(trigger.name, query, trigger.moduleName))
                    .sort(byPinThenName),
            }))
            .filter((section) => section.channels.length > 0 && (!agentEvent || section.kind in EVENT_TRIGGER_SECTIONS)),
        [triggers, query, agentEvent]
    );

    return (
        <PopupModal
            onClose={onClose}
            expanded
            maxWidth={channel ? FORM_STEP_MAX_WIDTH : undefined}
            dismissOnBackdropClick={!channel}
            dismissOnEscape={!channel}
        >
            {(close, dismiss) => (
                <PopupModalStep key={channel ? channel.moduleName : "picker"} $direction={direction}>
                    <PopupHeader>
                        {channel && !triggerListener && (
                            <BackButton appearance="icon" onClick={() => showChannel(null, "backward")}>
                                <Codicon name="arrow-left" />
                            </BackButton>
                        )}
                        <HeaderTitleContainer>
                            <PopupTitle variant="h2">{popupTitle(channel, triggerListener)}</PopupTitle>
                            <PopupSubtitle variant="body2">{subtitleFor(agentName, channel, agentEvent)}</PopupSubtitle>
                        </HeaderTitleContainer>
                        <AssistHeaderButton />
                        <CloseButton appearance="icon" onClick={dismiss}>
                            <Codicon name="close" />
                        </CloseButton>
                    </PopupHeader>
                    <PopupContent>
                        <AgentScopeProvider value={scopeOf(agent, "TRIGGER", close)}>
                        {channel && isA2aChannel(channel) ? (
                            <A2aServerForm
                                onCreated={close}
                                projectPath={projectPath}
                                orgName={channel.orgName}
                                packageName={channel.packageName}
                                moduleName={channel.moduleName}
                                version={channel.version}
                                agentName={agentName}
                                agentOrgName={agentOrgName}
                                agentKind={agentKind}
                            />
                        ) : channel ? (
                            <ServiceCreationView
                                isPopup
                                onCreated={close}
                                projectPath={projectPath}
                                orgName={channel.orgName}
                                packageName={channel.packageName}
                                moduleName={channel.moduleName}
                                version={channel.version}
                                isLocalRepository={channel.isLocalRepository}
                                collectEndpointShape={channel.moduleName === "http"}
                                agentName={agentName}
                                agentOrgName={agentOrgName}
                                agentKind={agentKind}
                                agentEvent={agentEvent}
                                listenerName={triggerListener}
                                onLoadError={editTrigger && (() => {
                                    close();
                                    openServiceConfiguration(rpcClient, editTrigger);
                                })}
                                defaultValues={channelDefaults(channel, agentName)}
                            />
                        ) : triggerListener ? (
                            <RelativeLoader />
                        ) : (
                            <>
                                {isLoading && <RelativeLoader />}
                                {!isLoading && (
                                    <SearchBox
                                        value={query}
                                        placeholder="Search channels"
                                        iconPosition="end"
                                        onChange={setQuery}
                                        sx={{ width: "100%", marginBottom: "16px" }}
                                    />
                                )}
                                {!isLoading && sections.length === 0 && (
                                    <BodyText>
                                        {query.trim()
                                            ? `No installed channel matches "${query}".`
                                            : "No channels are available in this project."}
                                    </BodyText>
                                )}
                                <div style={{ gap: 28, display: "flex", flexDirection: "column" }}>
                                    {sections.map((section) => (
                                        <PanelViewMore key={section.kind} disabled={!section.available}>
                                            <TitleWrapper>
                                                <Title variant="h2">{section.title}</Title>
                                                <BodyText>{section.description}</BodyText>
                                            </TitleWrapper>
                                            <CardGrid>
                                                {section.channels.map((option) => (
                                                    <ButtonCard
                                                        id={`agent-trigger-${option.moduleName.replace(/\./g, '-')}`}
                                                        key={option.id}
                                                        title={option.name}
                                                        icon={channelIcon(option)}
                                                        isBeta={isBetaModule(option.moduleName)}
                                                        disabled={!section.available
                                                            || (isAutomation(option) && automationHasCode)}
                                                        tooltip={isAutomation(option) && automationHasCode
                                                            ? AutomationAlreadyExistsTooltip : undefined}
                                                        onClick={() => isAutomation(option)
                                                            ? void addAutomation(close)
                                                            : showChannel(option, "forward")}
                                                    />
                                                ))}
                                            </CardGrid>
                                        </PanelViewMore>
                                    ))}
                                </div>
                                {query.trim() && (
                                    <CentralSearchPanel
                                        query={query}
                                        triggers={triggers}
                                        onSelect={(model, isLocalRepository) =>
                                            showChannel({ ...model, isLocalRepository }, "forward")}
                                    />
                                )}
                            </>
                        )}
                        </AgentScopeProvider>
                    </PopupContent>
                </PopupModalStep>
            )}
        </PopupModal>
    );
}

export default AddAgentTriggerPopup;
