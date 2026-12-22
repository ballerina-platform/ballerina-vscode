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

package io.ballerina.flowmodelgenerator.core.type;

import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.compiler.syntax.tree.BasicLiteralNode;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.NodeParser;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.Token;
import io.ballerina.compiler.syntax.tree.TypeCastExpressionNode;
import org.ballerinalang.diagramutil.connector.models.connector.Type;
import org.ballerinalang.diagramutil.connector.models.connector.TypeInfo;
import org.ballerinalang.diagramutil.connector.models.connector.types.ArrayType;
import org.ballerinalang.diagramutil.connector.models.connector.types.EnumType;
import org.ballerinalang.diagramutil.connector.models.connector.types.IntersectionType;
import org.ballerinalang.diagramutil.connector.models.connector.types.RecordType;
import org.ballerinalang.diagramutil.connector.models.connector.types.UnionType;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.function.Predicate;

/**
 * Analyzes the record value and updates the type configuration.
 *
 * @since 1.0.0
 */
public class TypeSymbolAnalyzerFromTypeModel {

    // `org:module` of the source the value is written in, where a cast names a member without a prefix.
    private final String ownModule;

    private TypeSymbolAnalyzerFromTypeModel(String ownModule) {
        this.ownModule = ownModule;
    }

    public static Type analyze(Symbol typeSymbol, String expr, SemanticModel semanticModel, String ownModule) {
        TypeSymbolAnalyzerFromTypeModel analyzer = new TypeSymbolAnalyzerFromTypeModel(ownModule);
        ExpressionNode expressionNode = NodeParser.parseExpression(expr);
        String castMember = castMemberName(expressionNode);
        // Unwrap to handle cast record types
        if (expressionNode instanceof TypeCastExpressionNode typeCast) {
            expressionNode = typeCast.expression();
        }
        // Collapse `readonly & T` before the walk below: it descends into records, unions and arrays only, so an
        // intersection-typed field would keep neither the values nor the selection parsed out of the expression.
        Type type = IntersectionNormalizer.normalize(Type.fromSemanticSymbolUnshared(typeSymbol, semanticModel, null));

        if (expressionNode instanceof MappingConstructorExpressionNode mapping) {
            if (type instanceof RecordType recordType) {
                analyzer.updateTypeConfig(recordType, mapping);
            } else if (type instanceof UnionType unionType) {
                analyzer.updateUnionTypeConfig(unionType, mapping, castMember);
            } else if (type instanceof IntersectionType intersectionType) {
                analyzer.updateIntersectionTypeConfig(intersectionType, mapping);
            }
        } else {
            throw new IllegalArgumentException("Invalid expression");
        }

        return type;
    }

    /** The members to read a value as, the one a `<T>{...}` cast names first: another may fit the value too. */
    public static <M> List<M> castMemberFirst(String expr, List<M> members, Function<M, String> typeName) {
        M target = castTarget(castMemberName(NodeParser.parseExpression(expr)), members, typeName);
        return members.stream().sorted(Comparator.comparing(member -> member != target)).toList();
    }

    /** The member a cast names: by its full name, else by a local name no other member has, as `a:T|b:T` do. */
    private static <M> M castTarget(String castMember, List<M> members, Function<M, String> typeName) {
        if (castMember == null) {
            return null;
        }
        M exact = onlyMember(members, member -> castMember.equals(typeName.apply(member)));
        return exact != null ? exact
                : onlyMember(members, member -> localName(castMember).equals(localName(typeName.apply(member))));
    }

    private static <M> M onlyMember(List<M> members, Predicate<M> matches) {
        List<M> matching = members.stream().filter(matches).toList();
        return matching.size() == 1 ? matching.getFirst() : null;
    }

    private void updateIntersectionTypeConfig(IntersectionType intersectionType,
                                                     MappingConstructorExpressionNode mappingConstructor) {
        for (Type type : intersectionType.members) {
            if (updateIntersectionMemberConfig(type, mappingConstructor)) {
                intersectionType.selected = true;
                break;
            }
        }
    }

    private boolean updateIntersectionMemberConfig(Type type,
                                                          MappingConstructorExpressionNode mappingConstructor) {
        if (type instanceof RecordType recordType) {
            updateTypeConfig(recordType, mappingConstructor);
            return recordType.selected;
        }
        if (type instanceof IntersectionType nestedIntersectionType) {
            updateIntersectionTypeConfig(nestedIntersectionType, mappingConstructor);
            return nestedIntersectionType.selected;
        }
        return false;
    }

    private void updateUnionTypeConfig(UnionType unionType,
                                             MappingConstructorExpressionNode mappingConstructor,
                                             String castMember) {
        List<Type> selectedTypes = new ArrayList<>();
        Type target = castTarget(castMember, unionType.members, this::castName);
        for (Type type : unionType.members) {
            if (type instanceof RecordType recordType && (target == null || type == target)) {
                updateTypeConfig(recordType, mappingConstructor);
            }
            if (type.selected) {
                selectedTypes.add(type);
            }
        }
        if (selectedTypes.size() == 1) {
            unionType.selected = true;
        } else {
           for (Type type : selectedTypes) {
               reset(type);
           }
        }
    }

    private void updateTypeConfig(RecordType recordType, MappingConstructorExpressionNode mappingConstructor) {
        Map<String, Type> fieldMap = new HashMap<>();
        Map<String, String> requiredFields = new HashMap<>();
        recordType.fields.forEach(f -> {
            fieldMap.put(f.name, f);
            if (!f.optional && !f.defaultable) {
                requiredFields.put(f.name, f.name);
            }
        });

        boolean matched = true;
        for (MappingFieldNode fieldNode: mappingConstructor.fields()) {
            if (!(fieldNode instanceof SpecificFieldNode specificFieldNode)) {
                matched = false;
                break;
            }
            String fieldName = specificFieldNode.fieldName().toSourceCode().trim();
            Type matchingType = fieldMap.get(fieldName);

            if (Objects.isNull(matchingType)) {
                matched = false;
                break;
            }

            if (specificFieldNode.valueExpr().isPresent()) {
                updateFieldValue(matchingType, specificFieldNode.valueExpr().get());
                requiredFields.remove(fieldName);
            } else {
                matchingType.value = fieldName;
                matchingType.selected = true;
                requiredFields.remove(fieldName);
            }
        }
        if (!requiredFields.values().isEmpty() || !matched) {
            reset(recordType);
        } else {
            recordType.selected = true;
        }
    }

    private void updateFieldValue(Type field, ExpressionNode value) {
        // The record source writes `<T>{...}` for a union member whose fields another member shares; T names it.
        String castMember = castMemberName(value);
        ExpressionNode expr = castMember == null ? value : ((TypeCastExpressionNode) value).expression();
        if (expr instanceof MappingConstructorExpressionNode mapping) {
            if (field instanceof RecordType rt) {
                updateTypeConfig(rt, mapping);
            } else if (field instanceof UnionType ut) {
                updateUnionTypeConfig(ut, mapping, castMember);
            }
        } else if (expr instanceof ListConstructorExpressionNode listExpr && listType(field) instanceof ArrayType at) {
            updateArrayTypeConfig(at, listExpr);
            field.selected = true;
        } else {
            selectMember(field, expr);
        }
        // Whatever the model can't hold field by field (a map, json, extra keys, a recursive record) is kept as is.
        if (!field.selected) {
            field.value = value.toSourceCode();
            field.selected = true;
        }
    }

    // The array a list fills: the field itself, or the one array member of a union such as `string|string[]`.
    private static Type listType(Type field) {
        if (!(field instanceof UnionType ut)) {
            return field;
        }
        List<Type> arrays = ut.members.stream().filter(ArrayType.class::isInstance).toList();
        return arrays.size() == 1 ? arrays.getFirst() : null;
    }

    // The member a value names (a constant, an enum member) or, for a literal, the member of its type.
    private static boolean selectMember(Type field, ExpressionNode expr) {
        String source = expr.toSourceCode().trim();
        String literalType = literalType(expr);
        List<Type> members = field instanceof UnionType ut ? ut.members
                : field instanceof EnumType et ? et.members : List.of();
        // A name (`HIGH`, `mod:HIGH`, `()`) picks the member it names.
        Predicate<Type> named = m -> literalType.isEmpty()
                && (source.equals(m.typeName) || localName(source).equals(m.name));
        // A singleton holds one value, as source (`"int"` is a string, not `int`); a member that is itself a set of
        // constants, such as `Color` in `Color|int`, is picked by its constant.
        var member = members.stream().filter(m -> named.test(m) || (m.defaultValue != null
                        ? source.equals(m.defaultValue) : literalType.equals(m.typeName) || selectMember(m, expr)))
                .findFirst();
        member.ifPresent(m -> m.selected = true);
        return member.isPresent();
    }

    private static String literalType(ExpressionNode expr) {
        return switch (expr.kind()) {
            case STRING_LITERAL, STRING_TEMPLATE_EXPRESSION -> "string";
            case BOOLEAN_LITERAL -> "boolean";
            case NUMERIC_LITERAL -> numericType(((BasicLiteralNode) expr).literalToken());
            default -> "";
        };
    }

    private static String numericType(Token literal) {
        boolean floating = literal.kind() == SyntaxKind.DECIMAL_FLOATING_POINT_LITERAL_TOKEN
                || literal.kind() == SyntaxKind.HEX_FLOATING_POINT_LITERAL_TOKEN;
        return !floating ? "int" : literal.text().matches(".*[dD]") ? "decimal" : "float";
    }

    private static String castMemberName(ExpressionNode value) {
        if (!(value instanceof TypeCastExpressionNode cast)
                || !(cast.expression() instanceof MappingConstructorExpressionNode)) {
            return null;
        }
        return cast.typeCastParam().type().map(type -> type.toSourceCode().trim()).orElse(null);
    }

    // A record member as a cast names it: bare in its own module, else with the module name's last part as prefix.
    private String castName(Type type) {
        if (!(type instanceof RecordType)) {
            return null;
        }
        TypeInfo info = type.typeInfo;
        boolean bare = info == null || info.moduleName == null
                || (info.orgName + ":" + info.moduleName).equals(ownModule);
        return bare ? type.name : info.moduleName.substring(info.moduleName.lastIndexOf('.') + 1) + ":" + type.name;
    }

    private static String localName(String typeName) {
        return typeName == null ? null : typeName.substring(typeName.lastIndexOf(':') + 1);
    }

    private void updateArrayTypeConfig(ArrayType arrayType,
                                              ListConstructorExpressionNode listExpr) {
        // `memberType` is intersection-free by construction: `analyze` normalizes before this walk. That matters
        // because `Type.copy()` drops an intersection's members - `IntersectionType` does not override it.
        arrayType.elements = new ArrayList<>();
        for (var memberExpr : listExpr.expressions()) {
            Type element = arrayType.memberType.copy();
            if (memberExpr instanceof ExpressionNode expr) {
                updateFieldValue(element, expr);
            } else {
                element.value = memberExpr.toSourceCode().trim();
                element.selected = true;
            }
            arrayType.elements.add(element);
        }
        arrayType.selected = true;
    }

    private static void reset(Type type) {
        type.selected = false;
        type.value = "";
        if (type instanceof RecordType rt) {
            for (Type field : rt.fields) {
                reset(field);
            }
        } else if (type instanceof ArrayType at) {
            at.elements = null;
        }
    }
}
