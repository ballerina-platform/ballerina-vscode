/*
 *  Copyright (c) 2025, WSO2 LLC. (http://www.wso2.com)
 *
 *  WSO2 LLC. licenses this file to you under the Apache License,
 *  Version 2.0 (the "License"); you may not use this file except
 *  in compliance with the License.
 *  You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 *  Unless required by applicable law or agreed to in writing,
 *  software distributed under the License is distributed on an
 *  "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 *  KIND, either express or implied.  See the License for the
 *  specific language governing permissions and limitations
 *  under the License.
 */

package io.ballerina.servicemodelgenerator.extension.builder;

import io.ballerina.compiler.api.ModuleID;
import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.ServiceDeclarationNode;
import io.ballerina.projects.Document;
import io.ballerina.projects.Project;
import io.ballerina.servicemodelgenerator.extension.builder.service.AgentTriggerServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.builder.service.AiChatServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.builder.service.DefaultServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.builder.service.GraphqlServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.builder.service.HttpServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.builder.service.McpOpenApiSchemaDrivenServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.builder.service.SchemaDrivenServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.builder.service.TCPServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.connector.ModelResolutionException;
import io.ballerina.servicemodelgenerator.extension.connector.TriggerModelReader;
import io.ballerina.servicemodelgenerator.extension.model.Service;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.ServiceMetadata;
import io.ballerina.servicemodelgenerator.extension.model.context.AddModelContext;
import io.ballerina.servicemodelgenerator.extension.model.context.AddServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.model.context.GetModelContext;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.model.context.ModelFromSourceContext;
import io.ballerina.servicemodelgenerator.extension.model.context.UpdateModelContext;
import io.ballerina.servicemodelgenerator.extension.model.request.ServiceModelRequest;
import io.ballerina.servicemodelgenerator.extension.model.response.ModelResolutionError;
import io.ballerina.servicemodelgenerator.extension.util.ServiceModelUtils;
import io.ballerina.servicemodelgenerator.extension.util.Utils;
import org.ballerinalang.langserver.commons.workspace.WorkspaceManager;
import org.eclipse.lsp4j.TextEdit;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Supplier;

import static io.ballerina.servicemodelgenerator.extension.util.Constants.AI;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.GRAPHQL;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.HTTP;
import static io.ballerina.servicemodelgenerator.extension.util.Constants.TCP;

/**
 * ServiceBuilderRouter is responsible for routing service building requests to the appropriate service builder
 * based on the protocol type.
 *
 * @since 1.2.0
 */
public class ServiceBuilderRouter {
    private static final Map<String, Supplier<? extends ServiceNodeBuilder>> CONSTRUCTOR_MAP = new HashMap<>() {{
        put(HTTP, HttpServiceBuilder::new);
        put(AI, AiChatServiceBuilder::new);
        put(TCP, TCPServiceBuilder::new);
        put(GRAPHQL, GraphqlServiceBuilder::new);
    }};

    /** Protocols with dedicated, mature builders that must never fall through to the schema-driven
     * path, regardless of what {@link TriggerModelReader} resolves for them now or in the future. */
    private static final Set<String> NEVER_SCHEMA_DRIVEN = Set.of(HTTP, GRAPHQL, TCP, AI);

    public static ServiceNodeBuilder getServiceBuilder(String protocol) {
        return CONSTRUCTOR_MAP.getOrDefault(protocol, DefaultServiceBuilder::new).get();
    }

    private static ServiceNodeBuilder schemaDrivenServiceBuilder(String moduleName) {
        return Utils.isMcpModule(moduleName)
                ? new McpOpenApiSchemaDrivenServiceBuilder() : new SchemaDrivenServiceBuilder();
    }

    /**
     * Returns {@code true} when the connector's schema is bundled as a classpath resource in this jar,
     * or -- on a miss, when {@code orgName} is known -- synthesizable from the connector's own shipped
     * {@code metadata/trigger-authoring.json} plus semantic-API introspection of its {@code .bala}
     * (see {@link TriggerModelReader#getSchemaDrivenTriggerModel}). The hardcoded builder still wins
     * whenever neither source has a model, so an unrecognized connector's behavior is unchanged.
     * {@link #NEVER_SCHEMA_DRIVEN} short-circuits this to {@code false} unconditionally.
     */
    private static boolean useSchemaDrivenPath(String orgName, String moduleName) {
        return useSchemaDrivenPath(orgName, moduleName, null, false);
    }

    /** {@code isLocalRepository} variant, checking the Ballerina local repository instead. */
    private static boolean useSchemaDrivenPath(String orgName, String moduleName, String version,
                                               boolean isLocalRepository) {
        return !NEVER_SCHEMA_DRIVEN.contains(moduleName) && TriggerModelReader.getInstance()
                .hasSchemaDrivenModel(orgName, moduleName, version, isLocalRepository);
    }

    public static Optional<Service> getModelTemplate(String orgName, String moduleName) {
        NodeBuilder<?> serviceBuilder = useSchemaDrivenPath(orgName, moduleName)
                ? schemaDrivenServiceBuilder(moduleName)
                : getServiceBuilder(moduleName);
        GetModelContext context = GetModelContext.fromOrgAndModule(orgName, moduleName);
        Optional<?> modelTemplate = serviceBuilder.getModelTemplate(context);
        if (modelTemplate.isEmpty() || !(modelTemplate.get() instanceof Service)) {
            return Optional.empty();
        }
        return Optional.of((Service) modelTemplate.get());
    }

    public static Service getServiceFromSource(Node node, Project project,
                                               SemanticModel semanticModel,
                                               WorkspaceManager workspaceManager, String filePath) {
        ServiceMetadata serviceMetadata = ServiceModelUtils.deriveServiceType(
                (ServiceDeclarationNode) node, semanticModel);
        if (Objects.isNull(serviceMetadata.moduleId())) {
            throw new ModelResolutionException(new ModelResolutionError(
                    ModelResolutionError.SERVICE_NOT_FOUND,
                    "The service type could not be resolved from source.", null, null, null));
        }
        ModuleID moduleID = serviceMetadata.moduleId();

        boolean schemaDriven = useSchemaDrivenPath(moduleID.orgName(), moduleID.moduleName());
        NodeBuilder<Service> serviceBuilder = schemaDriven
                        ? schemaDrivenServiceBuilder(moduleID.moduleName())
                        : getServiceBuilder(moduleID.moduleName());
        ModelFromSourceContext context = new ModelFromSourceContext(node, project, semanticModel,
                workspaceManager, filePath, serviceMetadata.serviceType(), moduleID.orgName(),
                moduleID.packageName(), moduleID.moduleName(), moduleID.version());
        Service service;
        try {
            service = serviceBuilder.getModelFromSource(context);
        } catch (Throwable e) {
            sourceResolutionError(moduleID, schemaDriven).ifPresent(error -> {
                throw new ModelResolutionException(error, e);
            });
            if (e instanceof RuntimeException runtimeException) {
                throw runtimeException;
            }
            throw new RuntimeException(e);
        }
        if (service == null) {
            sourceResolutionError(moduleID, schemaDriven).ifPresent(error -> {
                throw new ModelResolutionException(error);
            });
            throw new ModelResolutionException(new ModelResolutionError(
                    ModelResolutionError.SERVICE_NOT_FOUND,
                    "The service model could not be resolved from the selected source range.",
                    moduleID.orgName(), moduleID.packageName(), moduleID.moduleName()));
        }
        service.getProperties().forEach((k, v) -> v.setAdvanced(false));
        return service;
    }

    /**
     * Explains why a service could not be read from source. A connector on the legacy builder is resolved by the
     * compiler rather than from the Central cache, so no cache lookup can explain its failure and it is kept as is.
     */
    private static Optional<ModelResolutionError> sourceResolutionError(ModuleID moduleID, boolean schemaDriven) {
        if (!schemaDriven) {
            return Optional.empty();
        }
        return resolutionError(moduleID.orgName(), moduleID.packageName(), moduleID.moduleName(),
                moduleID.version(), false, true);
    }

    /** Explains why the init model of the requested connector could not be built, as for a service from source. */
    public static Optional<ModelResolutionError> initResolutionError(ServiceModelRequest request) {
        boolean schemaDriven = useSchemaDrivenPath(request.orgName(), request.moduleName(), request.version(),
                request.isLocalRepository());
        return resolutionError(request.orgName(), request.pkgName(), request.moduleName(), request.version(),
                request.isLocalRepository(), schemaDriven);
    }

    private static Optional<ModelResolutionError> resolutionError(String orgName, String packageName,
                                                                  String moduleName, String version,
                                                                  boolean isLocalRepository, boolean schemaDriven) {
        return TriggerModelReader.getInstance().getSchemaDrivenResolutionError(
                        orgName, packageName, moduleName, version, isLocalRepository)
                .filter(error -> schemaDriven
                        || !ModelResolutionError.TRIGGER_METADATA_NOT_FOUND.equals(error.code()));
    }

    public static Map<String, List<TextEdit>> addService(Service service,
                                                         SemanticModel semanticModel, Project project,
                                                         WorkspaceManager workspaceManager,
                                                         String filePath, Document document) throws Exception {
        NodeBuilder<Service> serviceBuilder = useSchemaDrivenPath(service.getOrgName(), service.getModuleName())
                        ? schemaDrivenServiceBuilder(service.getModuleName())
                        : getServiceBuilder(service.getModuleName());
        AddModelContext context = new AddModelContext(service, null, semanticModel, project,
                workspaceManager, filePath, document, null);
        return serviceBuilder.addModel(context);
    }

    public static Map<String, List<TextEdit>> updateService(Service service,
                                                            SemanticModel semanticModel,
                                                            WorkspaceManager workspaceManager,
                                                            String filePath, Document document,
                                                            ServiceDeclarationNode serviceNode) throws Exception {
        NodeBuilder<?> serviceBuilder = useSchemaDrivenPath(service.getOrgName(), service.getModuleName())
                        ? schemaDrivenServiceBuilder(service.getModuleName())
                        : getServiceBuilder(service.getModuleName());
        UpdateModelContext context = new UpdateModelContext(service, null, semanticModel, null,
                workspaceManager, filePath, document, serviceNode, null);
        return serviceBuilder.updateModel(context);
    }

    public static ServiceInitModel getServiceInitModel(ServiceModelRequest request, Project project,
                                                       SemanticModel semanticModel, Document document) {
        GetServiceInitModelContext context = new GetServiceInitModelContext(
                request.orgName(), request.pkgName(), request.moduleName(), request.version(),
                project, semanticModel, document, request.isLocalRepository(),
                request.agentName(), request.agentOrgName(), request.agentKind(), request.eventChannel(),
                request.eventResponse(), request.listenerName());
        ServiceNodeBuilder serviceBuilder;
        if (AgentTriggerServiceBuilder.handles(request)) {
            serviceBuilder = new AgentTriggerServiceBuilder();
        } else if (useSchemaDrivenPath(request.orgName(), request.moduleName(), request.version(),
                request.isLocalRepository())) {
            serviceBuilder = schemaDrivenServiceBuilder(request.moduleName());
        } else {
            serviceBuilder = getServiceBuilder(request.moduleName());
        }
        return serviceBuilder.getServiceInitModel(context);
    }

    public static Map<String, List<TextEdit>> addServiceInitSource(ServiceInitModel serviceInitModel,
                                                                   SemanticModel semanticModel,
                                                                   Project project, WorkspaceManager workspaceManager,
                                                                   String filePath,
                                                                   Document document)
            throws Exception {
        AddServiceInitModelContext context = new AddServiceInitModelContext(serviceInitModel, semanticModel, project,
                workspaceManager, filePath, document);
        ServiceNodeBuilder serviceBuilder;
        if (AgentTriggerServiceBuilder.handles(serviceInitModel)) {
            serviceBuilder = new AgentTriggerServiceBuilder();
        } else if (useSchemaDrivenPath(serviceInitModel.getOrgName(), serviceInitModel.getModuleName(),
                serviceInitModel.getVersion(), serviceInitModel.isLocalRepository())) {
            serviceBuilder = schemaDrivenServiceBuilder(serviceInitModel.getModuleName());
        } else {
            serviceBuilder = getServiceBuilder(serviceInitModel.getModuleName());
        }
        return serviceBuilder.addServiceInitSource(context);
    }
}
