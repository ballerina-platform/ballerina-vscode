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

import styled from "@emotion/styled";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AIMachineEventType, ChoreoIcon, ProductMode } from "@wso2/ballerina-core";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { useCloudName } from "../../../providers/platform-ext-ctx-provider";
import { Icon, ThemeColors, Typography } from "@wso2/ui-toolkit";
import React from "react";
import { Banner } from "../../../components/Banner";
import { CopilotOrb } from "../../../components/AgentStatusOrb/CopilotOrb";
import { useOrbColors } from "../../../components/AgentStatusOrb/orbTheme";
import {
    ACCENT_SPHERE,
    frameTriple,
    IconOverlay,
    OrbAura,
    ORB_ENERGY,
    Sphere,
} from "../../../components/AgentStatusOrb/shared";
import { BotIcon } from "../../../components/AgentStatusOrb/BotIcon";
import { useAssistantName, useAssistantTagline, useProductMode } from "../../../hooks/useProductMode";

const LOGIN_ORB_SIZE = 58;

const WIDE = "@media (min-width: 940px)";

const PanelWrapper = styled.div<{ $embedded?: boolean }>`
    display: flex;
    flex-direction: column;
    height: ${(props: { $embedded?: boolean }) => (props.$embedded ? "auto" : "100vh")};
    overflow-y: ${(props: { $embedded?: boolean }) => (props.$embedded ? "visible" : "auto")};
    padding: ${(props: { $embedded?: boolean }) => (props.$embedded ? "0" : "24px 16px")};
`;

const TopSpacer = styled.div`
    flex-grow: 1;
    min-height: 24px;
`;

const EndSpacer = styled.div`
    flex-grow: 1;
`;

const HeaderContent = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    margin-bottom: 40px;
`;

const Title = styled.h2`
    margin: 20px 0 0;
    font-size: 24px;
    font-weight: 400;
    color: var(--vscode-foreground);
`;

const WelcomeHeaderContent = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    margin-bottom: 32px;
`;

const WelcomeOrbHalo = styled.div`
    position: relative;
    width: 86px;
    height: 86px;
    display: flex;
    align-items: center;
    justify-content: center;

    &::before {
        content: "";
        position: absolute;
        inset: -14px;
        border-radius: 50%;
        background: radial-gradient(
            circle,
            color-mix(in srgb, var(--vscode-button-background) 28%, transparent),
            transparent 70%
        );
        filter: blur(8px);
        pointer-events: none;
    }

    @media (forced-colors: active) {
        &::before {
            display: none;
        }
    }
`;

const WelcomeOrb = styled.div`
    position: relative;
    width: ${LOGIN_ORB_SIZE}px;
    height: ${LOGIN_ORB_SIZE}px;
    flex: none;
`;

const WelcomeTitle = styled.h2`
    display: inline-flex;
    margin-top: 24px;
    margin-bottom: 8px;
    font-size: 18px;
    font-weight: 700;
`;

const Subtitle = styled.p`
    margin: 8px 0 0;
    max-width: 420px;
    font-size: 13px;
    line-height: 1.5;
    color: var(--vscode-descriptionForeground);
`;

const BodyContent = styled.div`
    display: flex;
    flex-direction: column;
    align-items: stretch;
    width: 100%;
    max-width: 380px;
    align-self: center;
    gap: 0;

    ${WIDE} {
        max-width: 680px;
    }
`;

const WSO2LoginButton = styled.button`
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    width: 100%;
    max-width: 420px;
    align-self: center;
    padding: 14px 20px;
    background-color: ${ThemeColors.PRIMARY};
    color: ${ThemeColors.ON_PRIMARY};
    border: none;
    border-radius: 6px;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
    &:hover {
        background-color: var(--vscode-button-hoverBackground);
    }
    &:disabled {
        opacity: 0.6;
        cursor: not-allowed;
    }
`;

const RecommendedBadge = styled.div`
    margin-top: 12px;
    font-size: 12px;
    color: ${ThemeColors.ON_SURFACE_VARIANT};
    text-align: center;
`;

const SectionDivider = styled.div`
    display: flex;
    align-items: center;
    color: var(--vscode-descriptionForeground);
    font-size: 12px;
    width: 100%;
    margin: 40px 0 16px;
    &::before,
    &::after {
        content: "";
        flex: 1;
        border-bottom: 1px solid var(--vscode-widget-border);
        margin: 0 10px;
    }
`;

const ProviderGrid = styled.div`
    display: grid;
    grid-template-columns: 1fr;
    align-items: stretch;
    gap: 8px;
    width: 100%;

    ${WIDE} {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
`;

const ProviderCard = styled.button`
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    padding: 14px 16px;
    background: none;
    border: 1px solid var(--vscode-widget-border);
    border-radius: 8px;
    cursor: pointer;
    text-align: left;
    color: var(--vscode-foreground);
    &:hover {
        background-color: var(--vscode-list-hoverBackground);
    }

    ${WIDE} {
        flex-direction: column;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
        padding: 16px;
    }
`;

const ProviderLogoWrapper = styled.div`
    width: 40px;
    height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    ${WIDE} {
        width: auto;
        height: 24px;
        justify-content: flex-start;
    }
`;

const ProviderInfo = styled.div`
    flex: 1;
    min-width: 0;

    ${WIDE} {
        flex: 0 0 auto;
        width: 100%;
    }
`;

const ProviderName = styled.div`
    font-size: 14px;
    font-weight: 500;
    color: var(--vscode-foreground);
`;

const ProviderDesc = styled.div`
    font-size: 12px;
    color: var(--vscode-descriptionForeground);
    margin-top: 2px;
`;

const ChevronIcon = styled.span`
    color: ${ThemeColors.PRIMARY};
    font-size: 16px;
    flex-shrink: 0;

    ${WIDE} {
        display: none;
    }
`;

const Footer = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    margin-top: 40px;
    width: 100%;
    max-width: 380px;
    align-self: center;

    ${WIDE} {
        max-width: 560px;
    }
`;

const FooterDisclaimer = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    font-size: 12px;
    color: var(--vscode-descriptionForeground);
    line-height: 1.5;
    text-align: center;
`;

const FooterLinks = styled.div`
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 12px;
`;

const FooterLink = styled.a`
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--vscode-textLink-foreground);
    text-decoration: none;
    &:hover {
        text-decoration: underline;
    }
`;

const FooterDivider = styled.span`
    color: var(--vscode-widget-border);
`;

const InstallingContainer = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    width: 100%;
    max-width: 420px;
    align-self: center;
`;

const InstallButton = styled.button`
    width: 100%;
    padding: 10px 20px;
    background-color: var(--vscode-button-secondaryBackground);
    color: var(--vscode-button-secondaryForeground);
    border: none;
    border-radius: 4px;
    font-size: 13px;
    cursor: pointer;
    &:hover:not(:disabled) {
        background-color: var(--vscode-button-secondaryHoverBackground);
    }
    &:disabled {
        opacity: 0.6;
        cursor: not-allowed;
    }
`;


const LoginPanel: React.FC<{ embedded?: boolean; subtitle?: React.ReactNode }> = ({ embedded, subtitle }) => {
    const { rpcClient } = useRpcContext();
    const cloud = useCloudName();
    const assistantName = useAssistantName();
    const tagline = useAssistantTagline();
    const agentBuilder = useProductMode() === ProductMode.AGENT_BUILDER;
    const idleColors = useOrbColors("idle");

    const { data: isPlatformAvailable, refetch: refetchPlatformAvailability } = useQuery({
        queryKey: ["platform-availability"],
        queryFn: () => rpcClient.getAiPanelRpcClient().isPlatformExtensionAvailable(),
        // As below: a restored answer would decide this view before the host has been asked.
        meta: { persist: false },
    });

    // Whether a Choreo Cloud session can be exchanged for a Copilot token here at all: not in the
    // cloud editor unless `WSO2_COPILOT_CLOUD_SIGNIN` turns it on, and not on a deployment with no
    // Copilot backend. Asked apart from whether the extension is installed, because the two decide
    // different things: without the exchange there is nothing to offer and nothing to install
    // towards, and this view offers the person's own AI providers alone.
    const { data: canExchange, refetch: refetchCanExchange } = useQuery({
        queryKey: ["copilot-token-exchange-availability"],
        queryFn: () => rpcClient.getAiPanelRpcClient().isCopilotTokenExchangeAvailable(),
        // The client persists its cache for a week. A restored `true` would show the sign-in on a
        // host that has since switched it off, so this one is always asked afresh.
        meta: { persist: false },
    });

    // Each is drawn only once both queries have answered, so neither the sign-in button nor an
    // install prompt that leads nowhere appears for a moment on a host that offers neither.
    const offerCloudSignIn = canExchange === true && isPlatformAvailable === true;
    const offerInstall = canExchange === true && isPlatformAvailable === false;

    const {
        mutate: installExtension,
        isPending: isInstallingExtension,
        error: installExtensionError,
    } = useMutation({
        mutationFn: async () => {
            return rpcClient.getCommonRpcClient().executeCommand({
                commands: ["workbench.extensions.installExtension", "wso2.wso2-integrator"],
            });
        },
        onSettled: () => {
            refetchPlatformAvailability();
            refetchCanExchange();
        },
    });

    const handleCopilotLogin = () => {
        rpcClient.sendAIStateEvent(AIMachineEventType.LOGIN);
    };

    const handleAnthropicKeyClick = () => {
        rpcClient.sendAIStateEvent(AIMachineEventType.AUTH_WITH_API_KEY);
    };

    const handleAwsClick = () => {
        rpcClient.sendAIStateEvent(AIMachineEventType.AUTH_WITH_AWS);
    };

    const handleVertexAiClick = () => {
        rpcClient.sendAIStateEvent(AIMachineEventType.AUTH_WITH_VERTEX_AI);
    };

    return (
        <PanelWrapper $embedded={embedded}>
            {!embedded && <TopSpacer />}
            {agentBuilder ? (
                <HeaderContent>
                    <OrbAura $colors={frameTriple(ACCENT_SPHERE[0])}>
                        <Sphere colors={ACCENT_SPHERE} energy={ORB_ENERGY.idle} />
                        <IconOverlay>
                            <BotIcon size={26} color="#ffffff" />
                        </IconOverlay>
                    </OrbAura>
                    <Title>{assistantName}</Title>
                    <Subtitle>{subtitle ?? tagline}</Subtitle>
                </HeaderContent>
            ) : (
                <WelcomeHeaderContent>
                    <WelcomeOrbHalo>
                        <WelcomeOrb role="img" aria-label={assistantName}>
                            <CopilotOrb state="idle" colors={idleColors} size={LOGIN_ORB_SIZE} iconSize={24} />
                        </WelcomeOrb>
                    </WelcomeOrbHalo>
                    <WelcomeTitle>Welcome to {assistantName}</WelcomeTitle>
                    <Typography
                        variant="body1"
                        sx={{
                            color: "var(--vscode-descriptionForeground)",
                            textAlign: "center",
                            maxWidth: 350,
                            fontSize: 14,
                        }}
                    >
                        {subtitle ?? tagline}
                    </Typography>
                </WelcomeHeaderContent>
            )}

            <BodyContent>
                {offerCloudSignIn && (
                    <>
                        <WSO2LoginButton onClick={handleCopilotLogin}>
                            <ChoreoIcon size={22} color={ThemeColors.ON_PRIMARY} />
                            Login using your {cloud} account
                        </WSO2LoginButton>
                        <RecommendedBadge>
                            Recommended • Managed authentication • No API keys required
                        </RecommendedBadge>
                    </>
                )}
                {offerInstall && (
                    <InstallingContainer>
                        <Typography variant="body2" sx={{ textAlign: "center", color: "var(--vscode-descriptionForeground)" }}>
                            Install the Choreo Integrator extension to sign in with your Choreo account.
                        </Typography>
                        <InstallButton
                            disabled={isInstallingExtension}
                            onClick={() => installExtension()}
                        >
                            Install Choreo Integrator
                        </InstallButton>
                        {installExtensionError && (
                            <Banner
                                variant="error"
                                message={installExtensionError?.message || "Failed to install Choreo Integrator"}
                            />
                        )}
                    </InstallingContainer>
                )}

                <SectionDivider>
                    {offerCloudSignIn || offerInstall ? "Or use your own AI provider" : "Use your own AI provider"}
                </SectionDivider>

                <ProviderGrid>
                    <ProviderCard onClick={handleAnthropicKeyClick}>
                        <ProviderLogoWrapper>
                            <Icon name="bi-anthropic" sx={{ width: 20, height: 20 }} iconSx={{ fontSize: "20px" }} />
                        </ProviderLogoWrapper>
                        <ProviderInfo>
                            <ProviderName>Anthropic API Key</ProviderName>
                            <ProviderDesc>Use your Anthropic API key</ProviderDesc>
                        </ProviderInfo>
                        <ChevronIcon>›</ChevronIcon>
                    </ProviderCard>

                    <ProviderCard onClick={handleAwsClick}>
                        <ProviderLogoWrapper>
                            <Icon name="bi-aws" sx={{ width: 24, height: 24 }} iconSx={{ fontSize: "24px" }} />
                        </ProviderLogoWrapper>
                        <ProviderInfo>
                            <ProviderName>AWS Bedrock</ProviderName>
                            <ProviderDesc>Use your AWS Bedrock account</ProviderDesc>
                        </ProviderInfo>
                        <ChevronIcon>›</ChevronIcon>
                    </ProviderCard>

                    <ProviderCard onClick={handleVertexAiClick}>
                        <ProviderLogoWrapper>
                            <Icon name="bi-vertex-ai" sx={{ width: 24, height: 24 }} iconSx={{ fontSize: "24px" }} />
                        </ProviderLogoWrapper>
                        <ProviderInfo>
                            <ProviderName>Google Vertex AI</ProviderName>
                            <ProviderDesc>Use your Google Vertex AI account</ProviderDesc>
                        </ProviderInfo>
                        <ChevronIcon>›</ChevronIcon>
                    </ProviderCard>
                </ProviderGrid>
            </BodyContent>

            <Footer>
                <FooterDisclaimer>
                    AI-generated content may contain mistakes. Always review generated changes.
                </FooterDisclaimer>
                <FooterLinks>
                    <FooterLink href="https://choreolabs.com/licenses/choreolabs-ai-services-terms-of-use/" target="_blank" rel="noopener noreferrer">
                        Terms of Use
                    </FooterLink>
                    <FooterDivider>|</FooterDivider>
                    <FooterLink href="https://choreolabs.com/privacy-policy" target="_blank" rel="noopener noreferrer">
                        Data Handling &amp; Privacy
                    </FooterLink>
                </FooterLinks>
            </Footer>

            {!embedded && <EndSpacer />}
        </PanelWrapper>
    );
};

export default LoginPanel;
