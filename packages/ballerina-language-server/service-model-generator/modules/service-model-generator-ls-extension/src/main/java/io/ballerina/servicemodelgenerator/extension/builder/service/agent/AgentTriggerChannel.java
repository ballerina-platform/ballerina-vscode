/*
 *  Copyright (c) 2026, WSO2 LLC. (http://www.wso2.com)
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

package io.ballerina.servicemodelgenerator.extension.builder.service.agent;

import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.modelgenerator.commons.trigger.models.TriggerUISchemaModel;
import io.ballerina.servicemodelgenerator.extension.builder.service.HttpServiceBuilder;
import io.ballerina.servicemodelgenerator.extension.connector.SchemaDrivenSourceGenerator;
import io.ballerina.servicemodelgenerator.extension.model.PropertyType;
import io.ballerina.servicemodelgenerator.extension.model.ServiceInitModel;
import io.ballerina.servicemodelgenerator.extension.model.ValidationRule;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.model.context.AddServiceInitModelContext;
import io.ballerina.servicemodelgenerator.extension.model.context.GetServiceInitModelContext;
import org.eclipse.lsp4j.TextEdit;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static io.ballerina.servicemodelgenerator.extension.util.Constants.NEW_LINE;

/**
 * The per-channel knowledge an agent trigger needs.
 *
 * @since 1.9.0
 */
public interface AgentTriggerChannel {

    AgentTriggerKind kind();

    default AgentTriggerDeletionScope deletionScope() {
        return AgentTriggerDeletionScope.SERVICE;
    }

    default Map<String, Value> additionalProperties() {
        return Map.of();
    }

    default Map<String, Value> additionalProperties(GetServiceInitModelContext context) {
        return additionalProperties();
    }

    default List<String> imports() {
        return List.of("ballerina/log");
    }

    /** The imports the generated source needs for this filled form; by default the same for every form. */
    default List<String> imports(Map<String, String> formValues) {
        return imports();
    }

    default boolean isSchemaDriven() {
        return true;
    }

    /** Whether the channel is a Ballerina package that its form and source are resolved against. */
    default boolean isPackage() {
        return true;
    }

    default Optional<ServiceInitModel> initModel(GetServiceInitModelContext context) {
        return Optional.empty();
    }

    default Optional<SchemaDrivenSourceGenerator.ResolvedListener> listener(ModulePartNode rootNode, String alias) {
        return Optional.empty();
    }

    default Optional<SchemaDrivenSourceGenerator.ResolvedListener> listener(ModulePartNode rootNode, String alias,
                                                                           Map<String, String> formValues) {
        return listener(rootNode, alias);
    }

    /**
     * Resolves the listener with every file of the integration's module in view, for a channel whose listener may
     * be declared in a file other than the one being edited.
     *
     * @param rootNode    the file the trigger is added to
     * @param moduleRoots every file of the module, the edited one included
     * @param alias       the prefix the edited file uses for the trigger's module
     * @param formValues  the submitted form's values
     * @return the listener to serve on, or empty to declare the form's own
     */
    default Optional<SchemaDrivenSourceGenerator.ResolvedListener> listener(ModulePartNode rootNode,
                                                                           List<ModulePartNode> moduleRoots,
                                                                           String alias,
                                                                           Map<String, String> formValues) {
        return listener(rootNode, alias, formValues);
    }

    default void customizeInitModel(ServiceInitModel initModel, TriggerUISchemaModel triggerModel) {
    }

    record HandlerBinding(String handlerName, String replyMethodName, String offload, String replyMethod,
                          String handler) {
    }

    default Optional<HandlerBinding> handlerBinding(AgentTriggerContext context) {
        return Optional.empty();
    }

    String serviceBlock(AgentTriggerContext context);

    default Optional<List<TextEdit>> appendToExistingService(ModulePartNode rootNode,
                                                             AgentTriggerContext context) {
        return Optional.empty();
    }

    /** Edits the channel writes itself instead of a listener and service, or empty to generate those. */
    default Optional<Map<String, List<TextEdit>>> ownEdits(AddServiceInitModelContext context,
                                                            Map<String, String> formValues, AgentRunShape runShape) {
        return Optional.empty();
    }

    /**
     * Adds to a service the integration already has, with every file of its module in view.
     *
     * @param rootNode    the file the trigger is added to
     * @param moduleRoots every file of the module, the edited one included
     * @param context     the trigger being added
     * @return the edits to the existing service, or empty to declare a new one
     */
    default Optional<List<TextEdit>> appendToExistingService(ModulePartNode rootNode,
                                                             List<ModulePartNode> moduleRoots,
                                                             AgentTriggerContext context) {
        return appendToExistingService(rootNode, context);
    }

    String INSTRUCTIONS = "instructions";
    String INDENT = "    ";

    static Value instructionsField(String description, String defaultValue) {
        return instructionsField("Instructions", description, defaultValue);
    }

    static Value instructionsField(String label, String description, String defaultValue) {
        return new Value.ValueBuilder()
                .metadata(label, description)
                .types(List.of(PropertyType.types(Value.FieldType.DOC_TEXT, "string")))
                .enabled(true)
                .editable(true)
                .optional(false)
                .value(defaultValue)
                .setValidations(List.of(new ValidationRule("common.validate.required")))
                .build();
    }

    static String indent(String source) {
        return INDENT + source.replaceAll("\\R", NEW_LINE + INDENT);
    }

    // Reuses Integrator's own HTTP listener chooser (Shared Listener / Custom Listener) rather than re-authoring it.
    static Value listenerChooser(GetServiceInitModelContext context) {
        if (context.document() == null) {
            return null;
        }
        ServiceInitModel httpModel = new HttpServiceBuilder().getServiceInitModel(context);
        return httpModel == null ? null : httpModel.getProperties().get(ServiceInitModel.KEY_CONFIGURE_LISTENER);
    }
}
