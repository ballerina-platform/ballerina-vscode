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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { A2aAgentCardInfo, FlowNode, LineRange, NodePosition, ToolData } from "@wso2/ballerina-core";
import { FormLoadingState } from "@wso2/ballerina-side-panel";
import type { FormHandle } from "@wso2/ballerina-side-panel";
import FlowNodeForm from "../../Forms/FlowNodeForm";
import { Container, LoadError } from "../styles";
import {
    getEndOfFileLineRange, refreshAgentNodeLineRange, removeQuotes, resolveAgentNodePosition, resolveVariableValue,
    withCurrentAgentTools,
} from "../utils";
import { AgentCardView } from "./AgentCardView";
import { credentialCheck, isEmptyRecord, isStringLiteral, quoteBareUrl } from "./remoteAgentConnection";

/**
 * "A2A Agent": the `ai:A2aToolKit` form the language server describes (`A2A_TOOL_KIT`), shown with
 * FlowNodeForm like the MCP server form. The remote agent's Agent Card is read from the Agent Card field when Fetch Card is clicked and
 * shown under it, and it decides whether the toolkit's secret is required.
 */

const A2A_TOOL_KIT = "A2A_TOOL_KIT";
export const A2A_AGENT_TOOL_TYPE = "A2A Agent";

// Properties of the A2A_TOOL_KIT node: the parameters of ai:A2aToolKit's init, and the variable it is assigned to
const VARIABLE_FIELD_KEY = "variable";
const AGENT_FIELD_KEY = "agent";
const SECRET_FIELD_KEY = "secret";
const REQUIRES_APPROVAL_FIELD_KEY = "requiresApproval";
const NAME_FIELD_KEY = "$name";
const CLIENT_CONFIG_FIELD_KEY = "clientConfig";
const HEADERS_FIELD_KEY = "headers";
// Shown above the form in place of ai:A2aToolKit's init documentation, which is written for code
const FORM_DESCRIPTION = "Call an agent that runs anywhere, over the A2A protocol. Its Agent Card is read from the "
    + "Agent Card field and shown below it.";
// Shown when the agent asks for credentials to serve its card
const PROTECTED_CARD_NOTICE = "The agent asks for credentials to show its Agent Card, so it can't be shown here. "
    + "Set them in Client Config (its auth field) under Advanced Configurations: the toolkit sends them when it reads "
    + "the card. A header such as a gateway key goes in code, as the toolkit's headers.";
// Shown when the Agent Card field holds the card itself, or a variable that isn't a URL the form can read
const CARD_IN_CODE_NOTICE = "The Agent Card is given in code, so it isn't shown here. The toolkit reads it when the "
    + "agent starts.";
// Shown when the project's ai package has no ai:A2aToolKit, so the language server's template has no init parameters
const NO_TOOLKIT_ERROR = "This project's ballerina/ai package has no A2aToolKit. Update ballerina/ai to add A2A agents.";
// A new toolkit's variable until the card names it
const DEFAULT_VARIABLE_NAME = "remoteAgent";

interface AddRemoteAgentProps {
    agentNode: FlowNode;
    /** Set to view and edit an A2A tool that is already on the agent, instead of adding one. */
    editToolName?: string;
    onAddTool?: (tool: ToolData, save: () => Promise<NodePosition | undefined>) => void;
    onSave?: () => void;
}

const stringOf = (value: unknown): string => (typeof value === "string" ? value : "");

/** Names already declared at module level, which the toolkit's variable must not reuse. */
function moduleNames(moduleNodes: { flowModel?: { connections?: FlowNode[]; variables?: FlowNode[] } } | undefined): Set<string> {
    const names = new Set<string>();
    for (const node of [...(moduleNodes?.flowModel?.connections ?? []), ...(moduleNodes?.flowModel?.variables ?? [])]) {
        const value = (node.properties as any)?.[VARIABLE_FIELD_KEY]?.value;
        if (typeof value === "string" && value) {
            names.add(value);
        }
    }
    return names;
}

function uniqueName(base: string, reserved: Set<string>): string {
    let name = base;
    for (let i = 1; reserved.has(name); i++) {
        name = `${base}${i}`;
    }
    return name;
}

type TypedProperty = { value?: unknown; types?: { fieldType?: string; selected?: boolean }[] };

const AGENT_URL_PLACEHOLDER = "\"https://agent.example.com\"";
// The agent field takes the card's address or the card itself, so it is named after the card
const AGENT_FIELD_LABEL = "Agent Card";
const AGENT_FIELD_DESCRIPTION = "Where the agent serves its Agent Card, such as \"https://agent.example.com\", or the "
    + "card itself as an a2a:AgentCard value.";

/** Selects a field's expression input, if it has one. */
function selectExpressionInput(property: TypedProperty | undefined) {
    const wanted = property?.types?.find((t) => t.fieldType === "EXPRESSION");
    if (wanted) {
        for (const type of property.types) {
            type.selected = type === wanted;
        }
    }
}

/**
 * Opens the URL and the secret in their expression inputs. `agent` takes an `a2a:AgentCard` or a URL, so the form
 * would open it in the record editor, but the URL is what the form is for; a card record that is already saved keeps
 * the record editor. The secret's text input would write the credential into the code, while an expression can name
 * a configurable that Config.toml fills.
 */
function selectInputs(node: FlowNode) {
    const properties = node.properties as Record<string, TypedProperty> | undefined;
    const agent = properties?.[AGENT_FIELD_KEY];
    if (agent && !stringOf(agent.value).trim().startsWith("{")) {
        selectExpressionInput(agent);
        // The parameter's placeholder is an empty AgentCard record; the expression input takes a URL
        (agent as { placeholder?: string }).placeholder = AGENT_URL_PLACEHOLDER;
    }
    const metadata = (agent as { metadata?: { label?: string; description?: string } } | undefined)?.metadata;
    if (metadata) {
        metadata.label = AGENT_FIELD_LABEL;
        metadata.description = AGENT_FIELD_DESCRIPTION;
    }
    selectExpressionInput(properties?.[SECRET_FIELD_KEY]);
    // A checkbox, as Requires Approval is in the other tool forms; an approval function can still be written in code
    const approval = properties?.[REQUIRES_APPROVAL_FIELD_KEY];
    const flag = approval?.types?.find((t) => t.fieldType === "FLAG");
    if (approval && flag && (approval.value === undefined || /^(true|false)?$/.test(stringOf(approval.value).trim()))) {
        flag.selected = true;
        approval.types = [flag];
    }
}

export function AddRemoteAgent({ agentNode, editToolName, onAddTool, onSave }: AddRemoteAgentProps) {
    const { rpcClient } = useRpcContext();
    const editing = Boolean(editToolName);

    const [isLoading, setIsLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState<string>();
    const [isSaving, setIsSaving] = useState(false);

    const [card, setCard] = useState<A2aAgentCardInfo>();
    const [cardLoading, setCardLoading] = useState(false);
    const [cardError, setCardError] = useState<string>();
    const [unsupported, setUnsupported] = useState<string>();
    // The agent asks for credentials to serve its card, so it can't be shown; the toolkit can still read it
    const [cardProtected, setCardProtected] = useState(false);
    // The Agent Card field holds an a2a:AgentCard value, or a name the form can't resolve to a URL
    const [cardInCode, setCardInCode] = useState(false);
    const [agentValue, setAgentValue] = useState("");
    const [secretValue, setSecretValue] = useState("");
    const [clientConfigValue, setClientConfigValue] = useState("");
    const [headersValue, setHeadersValue] = useState("");

    const templateRef = useRef<FlowNode>();
    const nodeRef = useRef<FlowNode>();
    const fileNameRef = useRef<string>("");
    const targetLineRangeRef = useRef<LineRange>();
    const projectPathRef = useRef<string>("");
    const formRef = useRef<FormHandle>(null);
    const reservedNamesRef = useRef<Set<string>>(new Set());
    // A new toolkit is named after its card until the user names it
    const autoNameRef = useRef<string>();
    const nameEditedRef = useRef(false);
    const fetchSeqRef = useRef(0);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const agentFileName = agentNode?.codedata?.lineRange?.fileName;
                const [location, moduleNodes, agentFile, endLineRange] = await Promise.all([
                    rpcClient.getVisualizerLocation(),
                    rpcClient.getBIDiagramRpcClient().getModuleNodes(),
                    rpcClient.getVisualizerRpcClient().joinProjectPath({ segments: [agentFileName] }),
                    getEndOfFileLineRange(agentFileName, rpcClient),
                ]);
                projectPathRef.current = location.projectPath;
                reservedNamesRef.current = moduleNames(moduleNodes);
                const response = await rpcClient.getBIDiagramRpcClient().getNodeTemplate({
                    position: { line: endLineRange.endLine.line, offset: endLineRange.endLine.offset },
                    filePath: agentFile.filePath,
                    id: { node: A2A_TOOL_KIT },
                });
                // An ai package without ai:A2aToolKit gives a template with none of its init parameters
                if (!(response.flowNode?.properties as Record<string, unknown> | undefined)?.[AGENT_FIELD_KEY]) {
                    throw new Error(NO_TOOLKIT_ERROR);
                }
                selectInputs(response.flowNode);
                if (response.flowNode.metadata) {
                    response.flowNode.metadata.description = FORM_DESCRIPTION;
                }
                templateRef.current = response.flowNode;

                if (editToolName) {
                    const existing = moduleNodes.flowModel?.variables?.find((variable) =>
                        variable.codedata?.node === A2A_TOOL_KIT
                        && variable.properties?.[VARIABLE_FIELD_KEY]?.value === editToolName);
                    if (!existing) {
                        throw new Error(`Couldn't find the declaration of ${editToolName} in the project.`);
                    }
                    if (existing.codedata?.lineRange?.fileName) {
                        existing.codedata.lineRange.fileName = (await rpcClient.getVisualizerRpcClient().joinProjectPath({
                            segments: [existing.codedata.lineRange.fileName],
                        })).filePath;
                    }
                    selectInputs(existing);
                    if (existing.metadata) {
                        existing.metadata.description = FORM_DESCRIPTION;
                    }
                    nodeRef.current = existing;
                    fileNameRef.current = existing.codedata.lineRange.fileName;
                    targetLineRangeRef.current = existing.codedata.lineRange;
                    const properties = existing.properties as Record<string, { value?: unknown }>;
                    setSecretValue(stringOf(properties?.[SECRET_FIELD_KEY]?.value));
                    setClientConfigValue(stringOf(properties?.[CLIENT_CONFIG_FIELD_KEY]?.value));
                    setHeadersValue(stringOf(properties?.[HEADERS_FIELD_KEY]?.value));
                    setAgentValue(stringOf(properties?.[AGENT_FIELD_KEY]?.value));
                } else {
                    const properties = response.flowNode.properties as Record<string, { value?: unknown }>;
                    // A new toolkit starts with no secret, rather than the parameter's nil default
                    if (properties?.[SECRET_FIELD_KEY]) {
                        properties[SECRET_FIELD_KEY].value = "";
                    }
                    const variable = properties?.[VARIABLE_FIELD_KEY];
                    if (variable) {
                        variable.value = uniqueName(DEFAULT_VARIABLE_NAME, reservedNamesRef.current);
                        autoNameRef.current = String(variable.value);
                    }
                    nodeRef.current = response.flowNode;
                    fileNameRef.current = endLineRange.fileName;
                    targetLineRangeRef.current = endLineRange;
                }
            } catch (e) {
                console.error("Error loading the A2A toolkit form:", e);
                if (!cancelled) {
                    const message = (e as Error)?.message;
                    setLoadFailed(message?.startsWith("Couldn't find") || message === NO_TOOLKIT_ERROR
                        ? message
                        : "The remote agent form could not be loaded. Close this panel and try again.");
                }
            }
            if (!cancelled) {
                setIsLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [editToolName]);

    /** Reads the card for the Agent Card field as it has it: a string, or a configurable or variable holding one. */
    const fetchCard = useCallback(async (expression: string) => {
        const seq = ++fetchSeqRef.current;
        const resolved = expression.trim()
            ? await resolveVariableValue(expression, rpcClient, projectPathRef.current, fileNameRef.current)
            : undefined;
        const source = removeQuotes(resolved ?? expression).trim();
        if (seq !== fetchSeqRef.current) {
            return;
        }
        setCard(undefined);
        setUnsupported(undefined);
        setCardProtected(false);
        setCardInCode(false);
        if (!source) {
            setCardError(undefined);
            return;
        }
        // A string is read as the card's URL, and anything else (a card record, or a name the form can't resolve to a
        // URL) is left for the toolkit to read when the agent starts
        if (!isStringLiteral(expression) && !/^https?:\/\//i.test(source)) {
            setCardError(undefined);
            setCardInCode(true);
            return;
        }
        setCardLoading(true);
        setCardError(undefined);
        try {
            const res = await rpcClient.getAIAgentRpcClient().fetchA2aAgentCard({ source });
            if (seq !== fetchSeqRef.current) {
                return;
            }
            if (res.credentialsRequired) {
                setCardProtected(true);
                // No card to name the toolkit after, so a name taken from another card goes back to the default
                if (!editing && !nameEditedRef.current) {
                    const name = uniqueName(DEFAULT_VARIABLE_NAME, reservedNamesRef.current);
                    autoNameRef.current = name;
                    formRef.current?.setFieldValue(VARIABLE_FIELD_KEY, name);
                }
            } else if (res.error || !res.card) {
                setCardError(res.error ?? "Couldn't read an Agent Card from that URL.");
            } else {
                setCard(res.card);
                setUnsupported(res.unsupported);
                // A new toolkit is named after the agent, as the MCP form names one after its server
                if (!editing && !nameEditedRef.current && res.toolkitName) {
                    const name = uniqueName(res.toolkitName, reservedNamesRef.current);
                    autoNameRef.current = name;
                    formRef.current?.setFieldValue(VARIABLE_FIELD_KEY, name);
                }
            }
        } catch (e) {
            console.error("Error reading the Agent Card:", e);
            if (seq === fetchSeqRef.current) {
                setCardError("Couldn't read the Agent Card.");
            }
        }
        if (seq === fetchSeqRef.current) {
            setCardLoading(false);
        }
    }, [rpcClient, editing]);

    // A changed URL drops the card read for the old one, and any read still on its way, until Fetch Card is clicked
    const clearCard = useCallback(() => {
        fetchSeqRef.current++;
        setCard(undefined);
        setUnsupported(undefined);
        setCardProtected(false);
        setCardInCode(false);
        setCardError(undefined);
        setCardLoading(false);
    }, []);

    // An existing toolkit's card is read once the form is ready
    useEffect(() => {
        if (!isLoading && editing && agentValue) {
            fetchCard(agentValue);
        }
    }, [isLoading]);

    const credentials = card
        ? credentialCheck(card, { clientConfig: clientConfigValue, secret: secretValue, headers: headersValue })
        : undefined;
    const secretError = credentials?.problem;
    // The field takes an expression, so a URL without quotes is not valid code; the editor's own error is cryptic
    const unquotedUrl = quoteBareUrl(agentValue) !== agentValue;
    const urlHint = unquotedUrl
        ? `Put the URL in quotes, like ${quoteBareUrl(agentValue).trim()}: this field takes an expression.`
        : undefined;

    const write = async (node: FlowNode): Promise<NodePosition | undefined> => {
        const latest = await withCurrentAgentTools(agentNode, rpcClient);
        if (!latest.current) {
            await refreshAgentNodeLineRange(latest.node, rpcClient);
        }
        await rpcClient.getAIAgentRpcClient().updateA2aToolKit({ agentFlowNode: latest.node, updatedNode: node });
        await rpcClient.getAIAgentRpcClient().fixMissingImports().catch((): undefined => undefined);
        return await resolveAgentNodePosition(latest.node, rpcClient);
    };

    const handleSave = async (node?: FlowNode) => {
        if (!node || (!card && !cardProtected && !cardInCode) || unsupported || secretError) {
            return;
        }
        const properties = node.properties as Record<string, { value?: unknown }> | undefined;
        if (properties?.[AGENT_FIELD_KEY]) {
            properties[AGENT_FIELD_KEY].value = quoteBareUrl(stringOf(properties[AGENT_FIELD_KEY].value));
        }
        for (const key of [CLIENT_CONFIG_FIELD_KEY, HEADERS_FIELD_KEY]) {
            if (properties?.[key] && isEmptyRecord(stringOf(properties[key].value))) {
                properties[key].value = "";
            }
        }
        // Unticked approval is the default, so it is left out of the code
        const approval = properties?.[REQUIRES_APPROVAL_FIELD_KEY];
        if (approval && String(approval.value ?? "").trim() === "false") {
            approval.value = "";
        }
        const name = stringOf(node.properties?.[VARIABLE_FIELD_KEY]?.value);
        if (onAddTool && !editing) {
            // A new tool is saved in the background, so the panel closes at once
            onAddTool({ name, type: A2A_AGENT_TOOL_TYPE } as ToolData, () => write(node));
            return;
        }
        setIsSaving(true);
        try {
            await write(node);
            onSave?.();
        } catch (e) {
            console.error("Error saving the remote agent:", e);
            setLoadFailed("Couldn't save the remote agent. Check the project for errors and try again.");
        }
        setIsSaving(false);
    };

    const injectedComponents = useMemo(() => [{
        component: (
            <AgentCardView
                card={card}
                loading={cardLoading}
                error={cardError}
                unsupported={unsupported}
                problem={urlHint ?? secretError}
                notice={cardProtected ? PROTECTED_CARD_NOTICE : cardInCode ? CARD_IN_CODE_NOTICE : credentials?.notice}
                canFetch={Boolean(removeQuotes(agentValue).trim())}
                // A URL typed without quotes is read as the URL, and quoted when the toolkit is saved
                onFetch={() => fetchCard(quoteBareUrl(agentValue))}
            />
        ),
        index: 1,
    }], [card, cardLoading, cardError, unsupported, secretError, urlHint, cardProtected, cardInCode, agentValue,
        fetchCard, credentials?.notice]);

    // The card decides the credential, and Client Config is where the form takes it
    const clientConfigNeeded = credentials?.needsClientConfig ?? false;
    // The toolkit is named after the card and the tool name keeps its default, so the form asks for the agent's card,
    // a secret when the card asks for one, and (under Advanced Configurations) whether calls need approval
    const fieldOverrides = useMemo(() => ({
        [VARIABLE_FIELD_KEY]: { hidden: true },
        [NAME_FIELD_KEY]: { hidden: true },
        // Secret and Headers are written in code when needed (an API key, a gateway header); Client Config is the one
        // credential the form asks for. Hidden fields keep the values the code already has.
        [SECRET_FIELD_KEY]: { hidden: true },
        [HEADERS_FIELD_KEY]: { hidden: true },
        // Out of Advanced Configurations when the card's credential goes there
        [CLIENT_CONFIG_FIELD_KEY]: clientConfigNeeded ? { advanced: false } : {},
    }), [clientConfigNeeded]);

    // A new card changes the secret's rules, so the secret is checked again against them
    useEffect(() => {
        formRef.current?.revalidate([CLIENT_CONFIG_FIELD_KEY]);
    }, [card, cardProtected, cardInCode, cardError]);

    const customValidator = useCallback((fieldKey: string, value: unknown) =>
        fieldKey === CLIENT_CONFIG_FIELD_KEY && card
            ? credentialCheck(card, { clientConfig: stringOf(value), secret: secretValue, headers: headersValue }).problem
            : undefined, [card, secretValue, headersValue]);

    const disableSave = isSaving || cardLoading || (!card && !cardProtected && !cardInCode) || Boolean(cardError)
        || Boolean(unsupported) || Boolean(secretError);

    if (loadFailed) {
        return <Container><LoadError>{loadFailed}</LoadError></Container>;
    }
    if (isLoading || !nodeRef.current || !targetLineRangeRef.current) {
        return <Container><FormLoadingState /></Container>;
    }
    return (
        <Container>
            <FlowNodeForm
                ref={formRef}
                fileName={fileNameRef.current}
                targetLineRange={targetLineRangeRef.current}
                nodeFormTemplate={templateRef.current}
                node={nodeRef.current}
                submitText={isSaving ? "Saving..." : editing ? "Save" : "Add as Tool"}
                onSubmit={handleSave}
                onChange={(fieldKey, value) => {
                    if (fieldKey === AGENT_FIELD_KEY) {
                        const next = stringOf(value);
                        if (next !== agentValue) {
                            setAgentValue(next);
                            clearCard();
                        }
                    } else if (fieldKey === SECRET_FIELD_KEY) {
                        setSecretValue(stringOf(value));
                    } else if (fieldKey === CLIENT_CONFIG_FIELD_KEY) {
                        setClientConfigValue(stringOf(value));
                    } else if (fieldKey === VARIABLE_FIELD_KEY && value && value !== autoNameRef.current) {
                        nameEditedRef.current = true;
                    }
                }}
                showProgressIndicator={isSaving}
                disableSaveButton={disableSave}
                injectedComponents={injectedComponents}
                fieldOverrides={fieldOverrides}
                customValidator={customValidator}
            />
        </Container>
    );
}

export default AddRemoteAgent;
