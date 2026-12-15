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

package io.ballerina.flowmodelgenerator.core.expressioneditor.services;

import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.flowmodelgenerator.core.expressioneditor.ExpressionEditorContext;
import io.ballerina.flowmodelgenerator.core.expressioneditor.KeptImports;
import io.ballerina.flowmodelgenerator.core.model.NodeKind;
import io.ballerina.flowmodelgenerator.core.model.Property;
import io.ballerina.modelgenerator.commons.CommonUtils;
import org.eclipse.lsp4j.Diagnostic;

import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

/**
 * Represents a request to retrieve diagnostics for a given file and context. This class extends
 * DebouncedExpressionEditorRequest to handle diagnostic information for Ballerina expressions with debouncing
 * capability. This is an abstract class that sets the common functionality to handle syntax and semantic errors for an
 * expression editor. It provides the basic processing workflow to parse the input expression, extract syntax errors,
 * and then, if no syntax issues are found, retrieve semantic diagnostics.
 *
 * @since 1.0.0
 */
public abstract class DiagnosticsRequest extends DebouncedExpressionEditorRequest<DiagnosticsRequest.Diagnostics> {

    private final String fieldKey;

    public DiagnosticsRequest(ExpressionEditorContext context) {
        super(context);
        this.fieldKey = context.info().fieldKey();
    }

    public static DiagnosticsRequest from(ExpressionEditorContext context) {
        ExpressionEditorContext.Property property = context.getProperty();
        if (property == null) {
            throw new IllegalArgumentException("Property cannot be null");
        }

        if (context.isNodeKind(List.of(NodeKind.EXPRESSION))) {
            return new StatementDiagnosticsRequest(context);
        }
        Property.ValueType fieldType = property.propertyType().fieldType();
        return switch (fieldType) {
            // A text or number field's value is sent as the expression it writes, so it is checked as one.
            case EXPRESSION, SQL_QUERY, RECORD_MAP_EXPRESSION, PROMPT, TEXT, NUMBER ->
                    new ExpressionDiagnosticsRequest(context);
            case LV_EXPRESSION -> new LvExpressionDiagnosticRequest(context);
            case ACTION_OR_EXPRESSION -> new ActionOrExpressionDiagnosticsRequest(context);
            case IDENTIFIER -> new IdentifierDiagnosticsRequest(context);
            case TYPE, ACTION_TYPE -> new TypeDiagnosticRequest(context);
            case CLAUSE_EXPRESSION -> new DataMapperClauseDiagnosticsRequest(context);
            default -> throw new IllegalArgumentException("Unsupported property type: " + fieldType);
        };
    }

    /**
     * Parses the provided text and returns the corresponding ST node.
     *
     * @param text the text to be parsed
     * @return the parsed ST node
     */
    protected abstract Node getParsedNode(String text);

    /**
     * Retrieves the set of semantic diagnostics for the given text.
     *
     * @param context the expression editor context to analyze for semantic issues
     * @return a set of diagnostics representing semantic errors
     */
    protected abstract Set<Diagnostic> getSemanticDiagnostics(ExpressionEditorContext context);

    protected Set<Diagnostic> getSyntaxDiagnostics(ExpressionEditorContext context) {
        return getSyntaxDiagnostics(context.info().expression());
    }

    /**
     * The syntax diagnostics of the given text, parsed as this request's kind of node.
     *
     * @param text the text to parse
     * @return the diagnostics the parser reports for it
     */
    protected Set<Diagnostic> getSyntaxDiagnostics(String text) {
        Node parsedNode = getParsedNode(text);
        return StreamSupport.stream(parsedNode.diagnostics().spliterator(), true)
                .map(CommonUtils::transformBallerinaDiagnostic)
                .collect(Collectors.toSet());
    }

    @Override
    public Diagnostics getResponse(ExpressionEditorContext context) {
        // Check for syntax errors
        Set<Diagnostic> syntaxDiagnostics = getSyntaxDiagnostics(context);
        if (!syntaxDiagnostics.isEmpty()) {
            return new Diagnostics(syntaxDiagnostics);
        }

        // Check for semantic errors
        return new Diagnostics(getSemanticDiagnostics(context));
    }

    // A check reports its own statement only, which an import that it never names cannot change.
    @Override
    protected boolean keepsImports(ExpressionEditorContext context, KeptImports.Kept kept) {
        String expression = context.info().expression();
        return super.keepsImports(context, kept) || kept.prefixes().stream()
                .noneMatch(prefix -> Pattern.compile("\\b" + Pattern.quote(prefix) + "\\b").matcher(expression).find());
    }

    // A newer check replaces an older one for the same field only; another field's check runs as well.
    @Override
    public String getKey() {
        return fieldKey == null ? "diagnostics" : "diagnostics:" + fieldKey;
    }

    @Override
    public long getDelay() {
        // The client debounces keystrokes already.
        return 0;
    }

    public record Diagnostics(Set<Diagnostic> diagnostics) {
    }
}
