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
 *  KIND, either express or implied. See the License for the
 *  specific language governing permissions and limitations
 *  under the License.
 */

package io.ballerina.servicemodelgenerator.extension.builder.service.agent;

import io.ballerina.compiler.syntax.tree.ExplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.ImplicitNewExpressionNode;
import io.ballerina.compiler.syntax.tree.ListenerDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModuleMemberDeclarationNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.ParenthesizedArgList;
import io.ballerina.compiler.syntax.tree.PositionalArgumentNode;
import io.ballerina.compiler.syntax.tree.ServiceDeclarationNode;
import io.ballerina.compiler.syntax.tree.SimpleNameReferenceNode;
import io.ballerina.projects.DocumentId;
import io.ballerina.projects.Module;
import io.ballerina.projects.Project;
import io.ballerina.servicemodelgenerator.extension.model.PropertyType;
import io.ballerina.servicemodelgenerator.extension.model.Service;
import io.ballerina.servicemodelgenerator.extension.model.Value;
import io.ballerina.servicemodelgenerator.extension.model.context.ModelFromSourceContext;
import io.ballerina.tools.text.LineRange;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * Finds the other A2A services of an agent that are served from the same {@code http:Listener}, so the designer can
 * keep them in step. They publish one Agent Card, so they must define the same capabilities.
 *
 * @since 1.9.0
 */
public final class A2aSharedServices {

    /** The service property that lists the services sharing the listener. */
    public static final String PROPERTY = "sharedServices";
    /** The separator between the parts of a service reference. */
    static final String SEPARATOR = "|";

    private A2aSharedServices() {
    }

    /**
     * Adds the {@link #PROPERTY} property to the model of an A2A service. It is hidden: the designer reads it to
     * delete an operation group from every service that publishes the same card.
     *
     * @param model   the service model
     * @param service the service the model was read from
     * @param context the context the model is read in
     */
    public static void addTo(Service model, ServiceDeclarationNode service, ModelFromSourceContext context) {
        if (!"a2a".equals(context.moduleName())) {
            return;
        }
        List<Object> references = new ArrayList<>(of(service, context.project()));
        model.getProperties().put(PROPERTY, new Value.ValueBuilder()
                .metadata("Shared services", "The services that publish the same Agent Card.")
                .types(List.of(PropertyType.types(Value.FieldType.TEXT_SET, "string")))
                .enabled(true)
                .editable(false)
                .optional(true)
                .setHidden(true)
                .setValues(references)
                .build());
    }

    /**
     * The services that share the {@code http:Listener} of the given service, as
     * {@code fileName|startLine|startOffset|endLine|endOffset}.
     *
     * @param service the service
     * @param project the project the service is in
     * @return the references of the other services, empty when the service has its own listener
     */
    static List<String> of(ServiceDeclarationNode service, Project project) {
        List<ModulePartNode> roots = rootsOf(project);
        if (roots.isEmpty()) {
            return List.of();
        }
        Optional<String> httpListener = serviceListeners(service).stream()
                .map(name -> httpListenerOf(name, roots))
                .flatMap(Optional::stream)
                .findFirst();
        if (httpListener.isEmpty()) {
            return List.of();
        }
        Set<String> listeners = new HashSet<>();
        for (ModulePartNode root : roots) {
            for (ModuleMemberDeclarationNode member : root.members()) {
                if (member instanceof ListenerDeclarationNode declaration
                        && httpListener.get().equals(firstArgument(declaration).orElse(null))) {
                    listeners.add(declaration.variableName().text().strip());
                }
            }
        }
        List<String> siblings = new ArrayList<>();
        for (ModulePartNode root : roots) {
            for (ModuleMemberDeclarationNode member : root.members()) {
                if (member instanceof ServiceDeclarationNode other && !sameService(other, service)
                        && serviceListeners(other).stream().anyMatch(listeners::contains)) {
                    siblings.add(reference(other.lineRange()));
                }
            }
        }
        return siblings;
    }

    private static List<ModulePartNode> rootsOf(Project project) {
        if (project == null) {
            return List.of();
        }
        Module module = project.currentPackage().getDefaultModule();
        List<ModulePartNode> roots = new ArrayList<>();
        for (DocumentId id : module.documentIds()) {
            roots.add(module.document(id).syntaxTree().rootNode());
        }
        return roots;
    }

    private static List<String> serviceListeners(ServiceDeclarationNode service) {
        List<String> names = new ArrayList<>();
        for (ExpressionNode expression : service.expressions()) {
            if (expression instanceof SimpleNameReferenceNode name) {
                names.add(name.name().text().strip());
            }
        }
        return names;
    }

    /** The module variable the listener is built on, when its first argument is a plain name and not a port. */
    private static Optional<String> httpListenerOf(String listenerName, List<ModulePartNode> roots) {
        for (ModulePartNode root : roots) {
            for (ModuleMemberDeclarationNode member : root.members()) {
                if (member instanceof ListenerDeclarationNode declaration
                        && declaration.variableName().text().strip().equals(listenerName)) {
                    return firstArgument(declaration);
                }
            }
        }
        return Optional.empty();
    }

    private static Optional<String> firstArgument(ListenerDeclarationNode declaration) {
        Node initializer = declaration.initializer();
        Optional<ParenthesizedArgList> arguments = Optional.empty();
        if (initializer instanceof ImplicitNewExpressionNode implicit) {
            arguments = implicit.parenthesizedArgList();
        } else if (initializer instanceof ExplicitNewExpressionNode explicit) {
            arguments = Optional.of(explicit.parenthesizedArgList());
        }
        return arguments.flatMap(list -> list.arguments().stream().findFirst())
                .filter(PositionalArgumentNode.class::isInstance)
                .map(argument -> ((PositionalArgumentNode) argument).expression())
                .filter(SimpleNameReferenceNode.class::isInstance)
                .map(expression -> ((SimpleNameReferenceNode) expression).name().text().strip());
    }

    private static boolean sameService(ServiceDeclarationNode first, ServiceDeclarationNode second) {
        return first.lineRange().equals(second.lineRange());
    }

    private static String reference(LineRange range) {
        return String.join(SEPARATOR, range.fileName(),
                String.valueOf(range.startLine().line()), String.valueOf(range.startLine().offset()),
                String.valueOf(range.endLine().line()), String.valueOf(range.endLine().offset()));
    }
}
