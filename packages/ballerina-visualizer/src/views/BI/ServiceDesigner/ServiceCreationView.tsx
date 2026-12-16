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

import { BrowserViewContent } from "../DataBrowser";
import { Banner, Button, Icon, ThemeColors, View, ViewContent } from "@wso2/ui-toolkit";
import { TopNavigationBar } from "../../../components/TopNavigationBar";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { AssistView, TitleBar } from "../../../components/TitleBar";
import { isBetaModule } from "../ComponentListView/componentListUtils";
import { useRpcContext } from "@wso2/ballerina-rpc-client";
import { FormField, FormImports, FormValues } from "@wso2/ballerina-side-panel";
import { AgentEventChannel, AgentKind, DIRECTORY_MAP, EVENT_TYPE, FunctionModel, hasBlockingValidationErrors, isMcpModule, isSamePath, LineRange, ModelResolutionError, ModelResolutionIssue, ParameterModel, ProjectStructureArtifactResponse, PropertyModel, RecordTypeField, ServiceInitModel, ValidationResult } from "@wso2/ballerina-core";
import { FormHeader } from "../../../components/FormHeader";
import ArtifactForm from "../Forms/ArtifactForm";
import { AgentEndpointFields, PromptContinuation } from "./Forms/AgentEndpointFields";
import styled from "@emotion/styled";
import { keyframes } from "@emotion/react";
import { DownloadIcon } from "../../../components/DownloadIcon";
import { RelativeLoader } from "../../../components/RelativeLoader";
import { applyMethod } from "./utils";
import { McpOpenApiImportWizard } from "./McpOpenApiImportWizard";
import { HeaderWrapper, NestedFormWrapper, StatusCard, StatusText } from "./ServiceCreationLayout";
import {
    applyFormValuesToModel,
    disambiguateFormKeys,
    collectRecordTypeFields,
    mapPropertiesToFormFields,
    restoreFormKeys,
    toFormValidationErrors,
    updateChoiceInModel,
} from "./serviceInitModelUtils";

const Container = styled.div`
    display: flex;
    flex-direction: column;
    gap: 10;
    margin: 20px;
    max-width: 600px;
    height: 100%;
    > div:last-child {
        > div:last-child {
            justify-content: flex-start;
        }
    }
`;

const FormContainer = styled.div`
    padding-bottom: 100px;
`;

const StatusContainer = styled.div`
    display: flex;
    justify-content: center;
    align-items: center;
    flex: 1;
    min-height: 0;
    height: 100%;
`;

const formIn = keyframes`
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
`;

const FormReveal = styled.div`
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    animation: ${formIn} 160ms ease-out both;
    > .side-panel-body {
        flex: 1 1 0;
        min-height: 0;
    }

    @media (prefers-reduced-motion: reduce) {
        animation: none;
    }
`;

/** The hidden property a channel sets when it cannot create a service for the target. */
const UNSUPPORTED_REASON_KEY = "unsupportedReason";

export interface ServiceCreationViewProps {
    projectPath: string;
    orgName: string;
    packageName: string;
    moduleName: string;
    version?: string;
    isLocalRepository?: boolean;
    agentName?: string;
    agentOrgName?: string;
    agentKind?: AgentKind;
    agentEvent?: AgentEventChannel;
    /** The listener of an existing trigger whose form is filled in for editing. */
    listenerName?: string;
    /** Called instead of showing the error card when the form cannot load. */
    onLoadError?: () => void;
    isPopup?: boolean;
    defaultValues?: Record<string, string>;
    collectEndpointShape?: boolean;
    /** Content shown right after the field with the given key. */
    fieldAddons?: Record<string, ReactNode>;
    onCreated?: () => void;
}

const INSTRUCTIONS_KEY = "instructions";
const CONFIGURE_ENDPOINT_KEY = "configureEndpoint";
const EXISTING_SERVICE_KEY = "existingService";
const JOIN_EXISTING_BRANCH = 1;
const BASE_PATH_KEY = "basePath";
const AGENT_INPUT_TYPE_KEY = "agentInputType";

interface HeaderInfo {
    title: string;
    moduleName: string;
}

interface McpImportRequest {
    model: ServiceInitModel;
    specPath: string;
}

enum PullingStatus {
    FETCHING = "fetching",
    PULLING = "pulling",
    SUCCESS = "success",
    ERROR = "error",
    UNSUPPORTED_VERSION = "unsupported_version",
    NO_SUPPORTED_VERSION = "no_supported_version",
    UPDATING = "updating",
}

function findSeedableField(properties: Record<string, PropertyModel>, key: string): PropertyModel | undefined {
    if (!properties) {
        return undefined;
    }
    if (properties[key]) {
        return properties[key];
    }
    for (const property of Object.values(properties)) {
        for (const branch of property.choices ?? []) {
            const found = findSeedableField(branch.properties as Record<string, PropertyModel>, key);
            if (found) {
                return found;
            }
        }
        const found = findSeedableField(property.properties as Record<string, PropertyModel>, key);
        if (found) {
            return found;
        }
    }
    return undefined;
}

function servedPathsOf(initModel: ServiceInitModel): string[] {
    return (initModel.properties?.[CONFIGURE_ENDPOINT_KEY]?.choices?.[JOIN_EXISTING_BRANCH]
        ?.properties?.[EXISTING_SERVICE_KEY]?.items ?? []) as string[];
}

function untakenPath(seed: string, taken: string[]): string {
    if (!taken.includes(seed)) {
        return seed;
    }
    for (let suffix = 2; ; suffix++) {
        const candidate = `${seed}-${suffix}`;
        if (!taken.includes(candidate)) {
            return candidate;
        }
    }
}

enum ModelResolutionIssueCode {
    UNSUPPORTED_CONNECTOR_VERSION = "UNSUPPORTED_CONNECTOR_VERSION",
    NO_SUPPORTED_VERSION_AVAILABLE = "NO_SUPPORTED_VERSION_AVAILABLE",
}

/** The design approach choice's properties for whichever option is currently selected (e.g. manual vs. import-from-spec). */
function getEnabledDesignApproachProperties(model: ServiceInitModel) {
    return model?.properties.designApproach?.choices?.find((choice) => choice.enabled)?.properties;
}

interface PackagePullingStatusProps {
    status: PullingStatus;
    isLocalRepository?: boolean;
    packageName: string;
    upgradeIssue?: ModelResolutionIssue;
    resolutionError?: ModelResolutionError;
    onRetry: () => void;
    onUpdateNow: () => void;
}

function PackagePullingStatus({ status, isLocalRepository, packageName, upgradeIssue, resolutionError, onRetry, onUpdateNow }: PackagePullingStatusProps) {
    switch (status) {
        case PullingStatus.FETCHING:
            return <RelativeLoader message="Loading package..." />;
        case PullingStatus.PULLING:
        case PullingStatus.UPDATING:
            return (
                <StatusCard>
                    {isLocalRepository ? (
                        <Icon name="bi-spinner" sx={{ color: ThemeColors.ON_SURFACE, fontSize: "18px" }} />
                    ) : (
                        <DownloadIcon color={ThemeColors.ON_SURFACE} />
                    )}
                    <StatusText variant="body2">
                        {isLocalRepository
                            ? `Please wait while the ${packageName} package is being loaded from your `
                            + "local repository..."
                            : `Please wait while the ${packageName} package is being pulled...`}
                    </StatusText>
                </StatusCard>
            );
        case PullingStatus.SUCCESS:
            return (
                <StatusCard>
                    <Icon name="bi-success" sx={{ color: ThemeColors.PRIMARY, fontSize: "18px" }} />
                    <StatusText variant="body2">
                        {isLocalRepository ? "Package loaded successfully." : "Package pulled successfully."}
                    </StatusText>
                </StatusCard>
            );
        case PullingStatus.ERROR:
            return (
                <StatusCard>
                    <Icon name="bi-error" sx={{ color: ThemeColors.ERROR, fontSize: "18px" }} />
                    <StatusText variant="body2">
                        {resolutionError?.message || (isLocalRepository
                            ? "Failed to load the package from your local repository. Please try again."
                            : "Failed to pull the package. Please try again.")}
                    </StatusText>
                    <Button appearance="secondary" onClick={onRetry}>Retry</Button>
                </StatusCard>
            );
        case PullingStatus.UNSUPPORTED_VERSION:
            return upgradeIssue ? (
                <StatusCard>
                    <Icon name="bi-error" sx={{ color: ThemeColors.ERROR, fontSize: "18px" }} />
                    <StatusText variant="body2">
                        A newer version of the {packageName} package is required to use this feature.
                    </StatusText>
                    <Button appearance="primary" onClick={onUpdateNow}>Update Now</Button>
                </StatusCard>
            ) : null;
        case PullingStatus.NO_SUPPORTED_VERSION:
            return (
                <StatusCard>
                    <Icon name="bi-error" sx={{ color: ThemeColors.ERROR, fontSize: "18px" }} />
                    <StatusText variant="body2">
                        {`No supported version of the ${packageName} package is available yet.`}
                    </StatusText>
                    <Button appearance="secondary" onClick={onRetry}>Retry</Button>
                </StatusCard>
            );
        default:
            return null;
    }
}

// The slot right after a field: the form counts the fields it shows (not advanced, not hidden, not a view).
function slotAfter(fields: FormField[], key: string): number {
    const position = [...fields]
        .sort((a, b) => (b.groupNo ?? 0) - (a.groupNo ?? 0))
        .filter((field) => field.type !== "VIEW" && !field.advanced && !field.hidden)
        .findIndex((field) => field.key === key);
    return position < 0 ? Infinity : position + 1;
}

export function ServiceCreationView(props: ServiceCreationViewProps) {

    const { projectPath, orgName, packageName, moduleName, version, isLocalRepository,
        agentName, agentOrgName, agentKind, agentEvent, listenerName, onLoadError, isPopup, onCreated,
        defaultValues, collectEndpointShape, fieldAddons } = props;
    const { rpcClient } = useRpcContext();

    const [headerInfo, setHeaderInfo] = useState<HeaderInfo>(null);
    const [model, setServiceInitModel] = useState<ServiceInitModel>(null);
    const [formFields, setFormFields] = useState<FormField[]>([]);

    const [pullingStatus, setPullingStatus] = useState<PullingStatus>(PullingStatus.FETCHING);
    const [upgradeIssue, setUpgradeIssue] = useState<ModelResolutionIssue | undefined>(undefined);
    const [resolutionError, setResolutionError] = useState<ModelResolutionError | undefined>(undefined);
    const [filePath, setFilePath] = useState<string>("");
    const [targetLineRange, setTargetLineRange] = useState<LineRange>();
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [serverValidationErrors, setServerValidationErrors] = useState<ValidationResult[]>([]);
    const [recordTypeFields, setRecordTypeFields] = useState<RecordTypeField[]>([]);
    const [mcpImport, setMcpImport] = useState<McpImportRequest>(null);

    const isMountedRef = useRef(true);

    const MAIN_BALLERINA_FILE = "main.bal";

    const fetchData = async () => {
        setPullingStatus(PullingStatus.FETCHING);
        setResolutionError(undefined);

        try {
            const promise = rpcClient
                .getServiceDesignerRpcClient()
                .getServiceInitModel({
                    filePath: "", orgName: orgName, pkgName: packageName, moduleName: moduleName,
                    listenerName: listenerName ?? "", version: version, isLocalRepository: isLocalRepository,
                    agentName: agentName, agentOrgName: agentOrgName, agentKind: agentKind,
                    eventChannel: agentEvent?.name, eventResponse: agentEvent?.response
                });

            let timer: ReturnType<typeof setTimeout> | null = null;
            let didTimeout = false;

            const timeoutPromise = new Promise<void>((resolve) => {
                timer = setTimeout(() => {
                    didTimeout = true;
                    if (isMountedRef.current) {
                        setPullingStatus(PullingStatus.PULLING);
                    }
                    resolve();
                }, 3000);
            });

            const res = await Promise.race([
                promise.then((result) => {
                    if (timer) {
                        clearTimeout(timer);
                        timer = null;
                    }
                    return result;
                }),
                timeoutPromise.then(() => promise)
            ]);

            if (!isMountedRef.current) {
                return;
            }

            const initModel = res?.serviceInitModel;
            if (!initModel) {
                if (res?.issue?.code === ModelResolutionIssueCode.UNSUPPORTED_CONNECTOR_VERSION) {
                    setUpgradeIssue(res.issue);
                    setPullingStatus(PullingStatus.UNSUPPORTED_VERSION);
                    return;
                }
                if (res?.issue?.code === ModelResolutionIssueCode.NO_SUPPORTED_VERSION_AVAILABLE) {
                    setPullingStatus(PullingStatus.NO_SUPPORTED_VERSION);
                    return;
                }
                failLoad(res?.resolutionError);
                return;
            }

            const takenPaths = servedPathsOf(initModel);
            Object.entries(defaultValues ?? {}).forEach(([key, value]) => {
                const field = findSeedableField(initModel.properties, key);
                if (field) {
                    field.value = key === BASE_PATH_KEY ? untakenPath(value, takenPaths) : value;
                }
            });

            if (didTimeout) {
                setPullingStatus(PullingStatus.SUCCESS);
            }

            const target = await rpcClient
                .getVisualizerRpcClient()
                .joinProjectPath({ segments: [MAIN_BALLERINA_FILE] });
            const endOfFile = await rpcClient
                .getBIDiagramRpcClient()
                .getEndOfFile({ filePath: target.filePath });

            if (!isMountedRef.current) {
                return;
            }

            setHeaderInfo({ title: initModel.displayName, moduleName: initModel.moduleName });
            const formModel = disambiguateFormKeys(initModel);
            setServiceInitModel(formModel);
            setFormFields(mapPropertiesToFormFields(formModel.properties));
            setFilePath(target.filePath);
            setTargetLineRange({ startLine: endOfFile, endLine: endOfFile });
            setPullingStatus(undefined);
        } catch (error) {
            console.error("Error loading the service creation form:", error);
            if (isMountedRef.current) {
                failLoad();
            }
        }
    };

    function failLoad(error?: ModelResolutionError) {
        if (onLoadError) {
            onLoadError();
            return;
        }
        setResolutionError(error);
        setPullingStatus(PullingStatus.ERROR);
    }

    useEffect(() => {
        isMountedRef.current = true;
        fetchData();
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (model) {
            setRecordTypeFields(collectRecordTypeFields(model.properties));
        }
    }, [model]);

function seedAgentEndpoint(shaped: FunctionModel, event?: AgentEventChannel, inputType?: string): FunctionModel {
    let seeded = { ...shaped };
    if (seeded.name && !seeded.name.value) {
        seeded.name = { ...seeded.name, value: event ? `[string instanceId]/${event.name}` : "." };
    }
    if (seeded.accessor) {
        seeded = applyMethod(seeded, "POST");
    }
    const payload = (seeded.schema as Record<string, ParameterModel>)?.["payload"];
    const carries = (seeded.parameters ?? []).some((parameter) => parameter.httpParamType === "PAYLOAD");
    if (payload && !carries) {
        seeded.parameters = [...(seeded.parameters ?? []), {
            ...payload,
            enabled: true,
            httpParamType: "PAYLOAD",
            name: { ...payload.name, value: "payload" },
            type: { ...payload.type, value: event?.request ?? inputType ?? "string" },
        }];
    }
    return event ? withEventResponse(seeded, event) : seeded;
}

function withEventResponse(seeded: FunctionModel, event: AgentEventChannel): FunctionModel {
    const responses = seeded.returnType?.responses;
    if (!responses?.length) {
        return seeded;
    }
    const [success, ...rest] = responses;
    const seededSuccess = event.response
        ? { ...success, body: { ...success.body, value: event.response } }
        : { ...success, statusCode: { ...success.statusCode, value: "202" }, body: { ...success.body, value: "" } };
    return { ...seeded, returnType: { ...seeded.returnType, responses: [seededSuccess, ...rest] } };
}

    const [endpointModel, setEndpointModel] = useState<FunctionModel>(undefined);
    const [endpointHasErrors, setEndpointHasErrors] = useState(false);
    const [joinedService, setJoinedService] = useState<string>(undefined);
    const [projectServices, setProjectServices] = useState<ProjectStructureArtifactResponse[]>([]);

    useEffect(() => {
        if (!collectEndpointShape) {
            return;
        }
        rpcClient.getBIDiagramRpcClient().getProjectStructure().then((res) => {
            if (!isMountedRef.current) {
                return;
            }
            const project = res.projects?.find((candidate) => isSamePath(candidate.projectPath, projectPath));
            setProjectServices(project?.directoryMap?.[DIRECTORY_MAP.SERVICE] ?? []);
        });
    }, [collectEndpointShape, projectPath]);

    const existingResources = useMemo(
        () => joinedService
            ? projectServices.find((service) => service.name === joinedService)?.resources
            : undefined,
        [joinedService, projectServices]
    );

    useEffect(() => {
        if (!collectEndpointShape || endpointModel || !model) {
            return;
        }
        rpcClient.getServiceDesignerRpcClient()
            .getHttpResourceModel({ type: "http", functionName: "resource" })
            .then((res) => {
                if (isMountedRef.current && res?.function) {
                    setEndpointModel(seedAgentEndpoint(res.function, agentEvent,
                        model?.properties?.[AGENT_INPUT_TYPE_KEY]?.value as string | undefined));
                }
            });
    }, [collectEndpointShape, endpointModel, model]);

    // The service the dropdown starts on. Picking the branch arrives before its dropdown has
    // registered a value, so without this the first event reports "joining nothing" and the
    // collision check never runs against the service the user can already see selected.
    const defaultJoinedService = () => model?.properties?.[CONFIGURE_ENDPOINT_KEY]
        ?.choices?.[JOIN_EXISTING_BRANCH]?.properties?.[EXISTING_SERVICE_KEY]?.value as string;

    const handleUpdateNow = async () => {
        if (!upgradeIssue) {
            return;
        }
        setPullingStatus(PullingStatus.UPDATING);
        try {
            const result = await rpcClient.getServiceDesignerRpcClient().pullConnectorUpgrade({
                orgName: upgradeIssue.orgName,
                moduleName: upgradeIssue.moduleName,
                packageName: packageName,
                targetVersion: upgradeIssue.requiredVersion,
            });
            if (!isMountedRef.current) {
                return;
            }
            if (result.success) {
                setUpgradeIssue(undefined);
                fetchData();
            } else {
                setPullingStatus(PullingStatus.UNSUPPORTED_VERSION);
            }
        } catch (error) {
            console.error(">>> Error updating connector", error);
            if (isMountedRef.current) {
                setPullingStatus(PullingStatus.UNSUPPORTED_VERSION);
            }
        }
    };

    const handleOnChange = (fieldKey: string, value: any, allValues?: FormValues) => {
        if (fieldKey === CONFIGURE_ENDPOINT_KEY || fieldKey === EXISTING_SERVICE_KEY) {
            const joining = Number(allValues?.[CONFIGURE_ENDPOINT_KEY]) === JOIN_EXISTING_BRANCH;
            const picked = (allValues?.[EXISTING_SERVICE_KEY] as string) || defaultJoinedService();
            setJoinedService(joining ? picked : undefined);
        }
        const wasUpdated = updateChoiceInModel(model.properties, fieldKey, value);

        if (wasUpdated) {
            const updatedFormFields = mapPropertiesToFormFields(model.properties);
            setFormFields(updatedFormFields);
        }
    };

    const handleOnSubmit = async (data: FormValues, formImports: FormImports) => {
        const updatedModel = applyFormValuesToModel(formFields, model, data, formImports);
        if (collectEndpointShape && endpointModel) {
            updatedModel.resource = endpointModel;
        }

        const specPath = getEnabledDesignApproachProperties(updatedModel)?.spec?.value as string | undefined;
        if (isMcpModule(moduleName) && specPath) {
            setMcpImport({ model: updatedModel, specPath });
            return;
        }

        setIsSaving(true);
        await createService(updatedModel);
    };

    const createService = async (serviceModel: ServiceInitModel) => {
        setIsSaving(true);
        const res = await rpcClient
            .getServiceDesignerRpcClient()
            .createServiceAndListener({ filePath: "", serviceInitModel: restoreFormKeys(serviceModel) });

        if (!isMountedRef.current) {
            return;
        }

        if (hasBlockingValidationErrors(res.validationErrors)) {
            setServerValidationErrors(toFormValidationErrors(serviceModel, res.validationErrors));
            setIsSaving(false);
            return;
        }
        setServerValidationErrors([]);

        if (onCreated) {
            onCreated();
            setIsSaving(false);
            return;
        }

        const strictMatch = res.artifacts.find((artifact) => artifact.isNew && model.moduleName === artifact.moduleName);
        // Only the MCP OpenAPI import falls back to a new SERVICE artifact; its edits may not carry the "mcp"
        // moduleName, and generation can also emit a new TYPE artifact (types.bal) in the same response.
        const newArtifact = strictMatch
            || (isMcpOpenApiImport
                ? res.artifacts.find((artifact) => artifact.isNew && artifact.type === DIRECTORY_MAP.SERVICE)
                : undefined);
        if (newArtifact) {
            rpcClient.getVisualizerRpcClient().openView({ type: EVENT_TYPE.OPEN_VIEW, location: { documentUri: newArtifact.path, position: newArtifact.position } });
            setIsSaving(false);
            return;
        }
        setIsSaving(false);
    };

    const enabledDesignApproachProperties = getEnabledDesignApproachProperties(model);
    // Existence, not value: this also drives field filtering below, so it must be true before a spec is picked.
    const isMcpOpenApiImport = isMcpModule(moduleName) && Boolean(enabledDesignApproachProperties?.spec);
    const visibleFormFields = isMcpOpenApiImport
        ? formFields.filter((field) => field.key === "designApproach")
        : formFields;

    const statusView = pullingStatus && (
        <StatusContainer>
            <PackagePullingStatus
                status={pullingStatus}
                isLocalRepository={isLocalRepository}
                packageName={packageName}
                upgradeIssue={upgradeIssue}
                resolutionError={resolutionError}
                onRetry={fetchData}
                onUpdateNow={handleUpdateNow}
            />
        </StatusContainer>
    );

    const endpointFormFields = useMemo(
        () => (visibleFormFields ?? []).map((field) => field.key === INSTRUCTIONS_KEY
            ? { ...field, growRange: { start: 2, offset: 12 } }
            : field),
        [visibleFormFields]
    );

    const endpointSlots = useMemo(
        () => collectEndpointShape && endpointModel
            ? [
                {
                    component: <AgentEndpointFields
                        existingResources={existingResources}
                        model={endpointModel}
                        onChange={setEndpointModel}
                        onError={setEndpointHasErrors}
                        hideResponses={agentKind === "durable" && !agentEvent}
                    />,
                    index: 1
                },
                ...(agentEvent ? [] : [{ component: <PromptContinuation model={endpointModel} />,
                    index: slotAfter(visibleFormFields, INSTRUCTIONS_KEY) }])
            ]
            : undefined,
        [collectEndpointShape, endpointModel, existingResources, agentEvent, agentKind, visibleFormFields]
    );

    const addonSlots = useMemo(
        () => Object.entries(fieldAddons ?? {}).flatMap(([key, component]) => {
            const index = slotAfter(visibleFormFields, key);
            return index === Infinity ? [] : [{ component, index }];
        }),
        [fieldAddons, visibleFormFields]
    );

    const injectedSlots = [...(endpointSlots ?? []), ...addonSlots];

    const form = !pullingStatus && visibleFormFields && visibleFormFields.length > 0 && filePath && targetLineRange && (
        <ArtifactForm
            fileName={filePath}
            targetLineRange={targetLineRange}
            fields={collectEndpointShape ? endpointFormFields : visibleFormFields}
            isSaving={isSaving}
            nestedForm={!isPopup}
            footerActionButton={isPopup}
            disableSaveButton={endpointHasErrors}
            injectedComponents={injectedSlots.length > 0 ? injectedSlots : undefined}
            onSubmit={handleOnSubmit}
            onChange={handleOnChange}
            serverValidationErrors={serverValidationErrors}
            preserveFieldOrder={true}
            recordTypeFields={recordTypeFields}
            submitText={isMcpOpenApiImport ? "Next" : listenerName ? "Save" : "Create"}
        />
    );

    const mcpImportWizard = mcpImport && (
        <McpOpenApiImportWizard
            initialModel={mcpImport.model}
            specPath={mcpImport.specPath}
            filePath={filePath}
            targetLineRange={targetLineRange}
            recordTypeFields={recordTypeFields}
            isSaving={isSaving}
            serverValidationErrors={serverValidationErrors}
            onBack={() => setMcpImport(null)}
            onCreate={createService}
            inModal={isPopup}
        />
    );

    // A channel can refuse to create a service for this target (an agent already attached to A2A, say) and says why
    // in the model it returns; the reason is shown in place of the form.
    const unsupportedReason = model?.properties?.[UNSUPPORTED_REASON_KEY]?.value;
    if (!pullingStatus && typeof unsupportedReason === "string" && unsupportedReason) {
        const banner = <Banner type="warning" message={unsupportedReason} />;
        return isPopup ? banner : (
            <View>
                <TopNavigationBar projectPath={projectPath} />
                <ViewContent>{banner}</ViewContent>
            </View>
        );
    }

    if (isPopup) {
        return (
            <>
                {statusView}
                {mcpImportWizard || (form && <FormReveal>{form}</FormReveal>)}
            </>
        );
    }

    return (
        <AssistView>
            {statusView}

            {!pullingStatus && (
                <>
                    <TopNavigationBar projectPath={projectPath} />
                    {headerInfo && (
                        <TitleBar
                            title={headerInfo.title}
                            isBetaFeature={isBetaModule(headerInfo.moduleName)}
                            subtitle={model.description}
                        />
                    )}
                    <BrowserViewContent>
                        <Container>
                            {mcpImportWizard || (
                                visibleFormFields && visibleFormFields.length > 0 && (
                                    <FormContainer>
                                        <HeaderWrapper>
                                            <FormHeader title={`Create ${model.displayName}`} />
                                        </HeaderWrapper>
                                        {filePath && targetLineRange && (
                                            <NestedFormWrapper>{form}</NestedFormWrapper>
                                        )}
                                    </FormContainer>
                                )
                            )}
                        </Container>
                    </BrowserViewContent>
                </>
            )}
        </AssistView>
    );
}
