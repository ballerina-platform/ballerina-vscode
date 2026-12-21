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

package io.ballerina.flowmodelgenerator.core;

import io.ballerina.compiler.api.ModuleID;
import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.ClassSymbol;
import io.ballerina.compiler.api.symbols.ConstantSymbol;
import io.ballerina.compiler.api.symbols.IntersectionTypeSymbol;
import io.ballerina.compiler.api.symbols.ModuleSymbol;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.compiler.api.symbols.TypeDefinitionSymbol;
import io.ballerina.compiler.api.symbols.TypeReferenceTypeSymbol;
import io.ballerina.compiler.api.symbols.TypeSymbol;
import io.ballerina.compiler.api.values.ConstantValue;
import io.ballerina.compiler.syntax.tree.BasicLiteralNode;
import io.ballerina.compiler.syntax.tree.CheckExpressionNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.FieldAccessExpressionNode;
import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.QualifiedNameReferenceNode;
import io.ballerina.compiler.syntax.tree.SimpleNameReferenceNode;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.compiler.syntax.tree.SpreadMemberNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.modelgenerator.commons.CommonUtils;
import io.ballerina.projects.SemanticVersion;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Reads an agent's Agent Skills: the entries of the {@code skills} field of {@code ai:AgentConfiguration}, which
 * load {@code SKILL.md} folders, or inline {@code ai:Skill} records, into the agent. Not to be confused with the
 * skills of an A2A agent card.
 */
public final class AgentSkills {

    /** The {@code ai:AgentConfiguration} field that lists the agent's skills. */
    public static final String FIELD_SKILLS = "skills";
    /** The ai module type whose presence means the module supports skills. */
    static final String SKILL_SOURCE_TYPE = "SkillSource";

    /**
     * The first version of {@code ballerina/ai} whose skills the designer supports: the one with
     * {@code ai:PackagedSkillSource}.
     */
    public static final String MINIMUM_AI_VERSION = "1.19.0";

    private static final String PACKAGED_SOURCE_TYPE = "PackagedSkillSource";
    private static final String LOCAL_SOURCE_TYPE = "LocalSkillSource";
    private static final String INLINE_SKILL_TYPE = "Skill";
    private static final String RESOURCE_PATH_FIELD = "resourcePath";
    private static final String PATH_FIELD = "path";
    private static final String NAME_FIELD = "name";

    private AgentSkills() {
    }

    /** How a skill entry is written, as {@code ai:SkillKind} names it, or an expression the designer can't open. */
    public enum Kind {
        PACKAGED_SKILL_SOURCE,
        LOCAL_SKILL_SOURCE,
        INLINE_SKILL,
        /** An entry, or the whole value, that is neither a skill record nor a variable holding one. */
        EXPRESSION
    }

    /**
     * One skill entry of an agent.
     *
     * @param kind     how the entry is written
     * @param path     the {@code resourcePath} of a packaged source or the {@code path} of a local source, when it is
     *                 a string literal or a string constant; otherwise {@code null}
     * @param name     the name of an inline skill when it is a string literal, the variable that holds the entry, the
     *                 reference or expression that gives a source's path, or the expression of an
     *                 {@link Kind#EXPRESSION} entry; otherwise {@code null}
     * @param source   the entry's source text, which identifies it when the designer removes it
     * @param readOnly {@code true} when the designer can show the entry but not open it, as for an expression or a
     *                 path built at run time; {@code null} otherwise, so that the serialized entry carries the key only
     *                 when it is set
     */
    public record SkillData(Kind kind, String path, String name, String source, Boolean readOnly) {

        public SkillData {
            readOnly = Boolean.TRUE.equals(readOnly) ? Boolean.TRUE : null;
        }

        public SkillData(Kind kind, String path, String name, String source) {
            this(kind, path, name, source, null);
        }

        static SkillData expression(String name, String source) {
            return new SkillData(Kind.EXPRESSION, null, name, source, true);
        }

        /**
         * Whether the designer can show the entry but not open it.
         *
         * @return whether the entry is read-only
         */
        public boolean isReadOnly() {
            return Boolean.TRUE.equals(readOnly);
        }
    }

    /**
     * Whether the ai module that defines the agent class has skills as the designer writes them. The ai module offers
     * them from {@value #MINIMUM_AI_VERSION}, the first version with {@code ai:PackagedSkillSource}: an earlier one
     * can define {@code ai:SkillSource} without it, and the {@code resourcePath} entries the designer writes would not
     * compile. A module other than the ai module, such as one that wraps its agent, only needs {@code SkillSource}.
     *
     * @param agentClass the agent's class, such as {@code ai:Agent}
     * @return whether the agent can be given skills
     */
    public static boolean isSupported(ClassSymbol agentClass) {
        if (agentClass == null) {
            return false;
        }
        Optional<ModuleSymbol> module = agentClass.getModule();
        if (module.isEmpty()) {
            return false;
        }
        ModuleID id = module.get().id();
        if (CommonUtils.isAiModule(id.orgName(), id.packageName()) && !isAtLeast(id.version(), MINIMUM_AI_VERSION)) {
            return false;
        }
        return module.get().typeDefinitions().stream()
                .anyMatch(type -> type.getName().filter(SKILL_SOURCE_TYPE::equals).isPresent());
    }

    /**
     * Whether {@code version} is {@code minimum} or later. A version that can't be parsed is not.
     *
     * @param version the version to check, such as {@code 1.19.0}
     * @param minimum the lowest version accepted
     * @return whether the version is at least the minimum
     */
    static boolean isAtLeast(String version, String minimum) {
        if (version == null || version.isBlank()) {
            return false;
        }
        try {
            return !SemanticVersion.from(version).lessThan(SemanticVersion.from(minimum));
        } catch (RuntimeException e) {
            return false;
        }
    }

    /**
     * Whether the designer can't edit the agent's skills entry by entry: the {@code skills} value is set, but not
     * as a list constructor, as in {@code skills = mySkills}.
     *
     * @param skillsValue the value of the {@code skills} field, or {@code null} when the agent has none
     * @return whether the skills are read-only in the designer
     */
    public static boolean isReadOnly(ExpressionNode skillsValue) {
        return skillsValue != null && skillsValue.kind() != SyntaxKind.LIST_CONSTRUCTOR;
    }

    /**
     * Reads the skill entries of an agent's {@code skills} value. A list constructor is read entry by entry; any other
     * expression, such as a variable that holds the whole list, is one read-only {@link Kind#EXPRESSION} entry, so
     * the designer still shows that the agent has skills.
     *
     * @param skillsValue   the value of the {@code skills} field, or {@code null} when the agent has none
     * @param semanticModel the semantic model, to classify entries that are variables and resolve constant paths; may
     *                      be {@code null}
     * @return the entries, in order
     */
    public static List<SkillData> read(ExpressionNode skillsValue, SemanticModel semanticModel) {
        List<SkillData> skills = new ArrayList<>();
        if (skillsValue == null) {
            return skills;
        }
        if (isReadOnly(skillsValue)) {
            String source = skillsValue.toSourceCode().trim();
            skills.add(SkillData.expression(source, source));
            return skills;
        }
        for (Node element : ((ListConstructorExpressionNode) skillsValue).expressions()) {
            skills.add(readEntry(element, semanticModel));
        }
        return skills;
    }

    private static SkillData readEntry(Node element, SemanticModel semanticModel) {
        String source = sourceOf(element);
        if (element instanceof SpreadMemberNode spread) {
            return SkillData.expression(spread.expression().toSourceCode().trim(), source);
        }
        Node entry = element instanceof CheckExpressionNode check ? check.expression() : element;
        if (entry instanceof MappingConstructorExpressionNode mapping) {
            Optional<ExpressionNode> resourcePath = fieldValue(mapping, RESOURCE_PATH_FIELD);
            if (resourcePath.isPresent()) {
                return sourceEntry(Kind.PACKAGED_SKILL_SOURCE, resourcePath.get(), source, semanticModel);
            }
            Optional<ExpressionNode> path = fieldValue(mapping, PATH_FIELD);
            if (path.isPresent()) {
                return sourceEntry(Kind.LOCAL_SKILL_SOURCE, path.get(), source, semanticModel);
            }
            return new SkillData(Kind.INLINE_SKILL, null,
                    fieldValue(mapping, NAME_FIELD).map(AgentSkills::stringLiteral).orElse(null), source);
        }
        String variable = switch (entry) {
            case SimpleNameReferenceNode nameRef -> nameRef.name().text();
            case FieldAccessExpressionNode fieldAccess -> fieldAccess.fieldName().toSourceCode().trim();
            case QualifiedNameReferenceNode qualified -> qualified.identifier().text();
            default -> null;
        };
        if (variable == null) {
            // A call, a query or anything else the reader can't classify: shown as written, never dropped.
            return SkillData.expression(entry.toSourceCode().trim(), source);
        }
        Kind kind = semanticModel == null ? null : semanticModel.typeOf(entry).map(AgentSkills::kindOf).orElse(null);
        return new SkillData(kind == null ? Kind.LOCAL_SKILL_SOURCE : kind, null, variable, source);
    }

    /**
     * Reads a packaged or local source, whose path is a string literal, a reference (resolved when it names a string
     * constant), or an expression the designer can't know the folder of.
     */
    private static SkillData sourceEntry(Kind kind, ExpressionNode pathValue, String source,
                                         SemanticModel semanticModel) {
        String literal = stringLiteral(pathValue);
        if (literal != null) {
            return new SkillData(kind, literal, null, source);
        }
        String pathSource = pathValue.toSourceCode().trim();
        if (pathValue instanceof SimpleNameReferenceNode || pathValue instanceof QualifiedNameReferenceNode) {
            String constant = stringConstant(pathValue, semanticModel);
            return constant != null
                    ? new SkillData(kind, constant, null, source)
                    : new SkillData(kind, null, pathSource, source);
        }
        return new SkillData(kind, null, pathSource, source, true);
    }

    private static String stringConstant(ExpressionNode reference, SemanticModel semanticModel) {
        if (semanticModel == null) {
            return null;
        }
        Optional<Symbol> symbol = semanticModel.symbol(reference);
        if (symbol.isEmpty() || !(symbol.get() instanceof ConstantSymbol constant)) {
            return null;
        }
        Object value = constant.constValue();
        if (value instanceof ConstantValue constantValue) {
            value = constantValue.value();
        }
        return value instanceof String text ? text : null;
    }

    private static Kind kindOf(TypeSymbol type) {
        if (type instanceof IntersectionTypeSymbol intersection) {
            // `ai:Skill & readonly`: the kind is the one member that names a skill type.
            return intersection.memberTypeDescriptors().stream()
                    .map(AgentSkills::kindOf)
                    .filter(kind -> kind != null)
                    .findFirst()
                    .orElse(null);
        }
        if (!(type instanceof TypeReferenceTypeSymbol reference)) {
            return null;
        }
        Symbol definition = reference.definition();
        String name = definition instanceof TypeDefinitionSymbol ? definition.getName().orElse("") : "";
        return switch (name) {
            case PACKAGED_SOURCE_TYPE -> Kind.PACKAGED_SKILL_SOURCE;
            case LOCAL_SOURCE_TYPE -> Kind.LOCAL_SKILL_SOURCE;
            case INLINE_SKILL_TYPE -> Kind.INLINE_SKILL;
            default -> null;
        };
    }

    private static Optional<ExpressionNode> fieldValue(MappingConstructorExpressionNode mapping, String name) {
        for (MappingFieldNode field : mapping.fields()) {
            if (field instanceof SpecificFieldNode specific
                    && specific.fieldName().toSourceCode().trim().replace("'", "").equals(name)) {
                return specific.valueExpr();
            }
        }
        return Optional.empty();
    }

    /**
     * A node's text without the whitespace and comments around it: a comment on the line above an entry is not part
     * of the entry, and would stop the designer from finding it.
     */
    static String sourceOf(Node node) {
        String text = node.toSourceCode();
        int base = node.textRangeWithMinutiae().startOffset();
        return text.substring(node.textRange().startOffset() - base, node.textRange().endOffset() - base);
    }

    static String stringLiteral(ExpressionNode value) {
        if (value instanceof BasicLiteralNode literal && literal.kind() == SyntaxKind.STRING_LITERAL) {
            String text = literal.literalToken().text();
            return text.length() >= 2 ? unescape(text.substring(1, text.length() - 1)) : null;
        }
        return null;
    }

    /**
     * Decodes the escapes of a Ballerina string literal's body: a backslash followed by a backslash, a double quote,
     * {@code t}, {@code n}, {@code r}, or {@code u} and a hex code point in braces. An escape
     * that isn't one of these is kept as written.
     *
     * @param body the text between the literal's quotes
     * @return the string the literal denotes
     */
    static String unescape(String body) {
        StringBuilder result = new StringBuilder(body.length());
        int i = 0;
        while (i < body.length()) {
            char c = body.charAt(i);
            if (c != '\\' || i + 1 >= body.length()) {
                result.append(c);
                i++;
                continue;
            }
            char next = body.charAt(i + 1);
            switch (next) {
                case '\\', '"' -> result.append(next);
                case 't' -> result.append('\t');
                case 'n' -> result.append('\n');
                case 'r' -> result.append('\r');
                case 'u' -> {
                    int close = body.indexOf('}', i + 2);
                    Integer codePoint = i + 2 < body.length() && body.charAt(i + 2) == '{' && close > i + 3
                            ? parseHex(body.substring(i + 3, close)) : null;
                    if (codePoint == null) {
                        result.append(c).append(next);
                    } else {
                        result.appendCodePoint(codePoint);
                        i = close + 1;
                        continue;
                    }
                }
                default -> result.append(c).append(next);
            }
            i += 2;
        }
        return result.toString();
    }

    private static Integer parseHex(String hex) {
        try {
            int codePoint = Integer.parseInt(hex, 16);
            return Character.isValidCodePoint(codePoint) ? codePoint : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
