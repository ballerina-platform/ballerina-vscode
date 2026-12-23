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
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.MappingFieldNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NodeParser;
import io.ballerina.compiler.syntax.tree.SpecificFieldNode;
import io.ballerina.compiler.syntax.tree.TypeCastExpressionNode;
import io.ballerina.modelgenerator.commons.IdentifierUtil;
import org.ballerinalang.diagramutil.connector.models.connector.Type;
import org.ballerinalang.diagramutil.connector.models.connector.types.ArrayType;
import org.ballerinalang.diagramutil.connector.models.connector.types.ConstType;
import org.ballerinalang.diagramutil.connector.models.connector.types.EnumType;
import org.ballerinalang.diagramutil.connector.models.connector.types.ErrorType;
import org.ballerinalang.diagramutil.connector.models.connector.types.IntersectionType;
import org.ballerinalang.diagramutil.connector.models.connector.types.ObjectType;
import org.ballerinalang.diagramutil.connector.models.connector.types.PrimitiveType;
import org.ballerinalang.diagramutil.connector.models.connector.types.RecordType;
import org.ballerinalang.diagramutil.connector.models.connector.types.StreamType;
import org.ballerinalang.diagramutil.connector.models.connector.types.TableType;
import org.ballerinalang.diagramutil.connector.models.connector.types.UnionType;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Analyzes the record value and updates the type configuration.
 *
 * @since 1.0.0
 */
public class TypeSymbolAnalyzerFromTypeModel {

    // Primitive union members that a mapping constructor can still be a value of.
    private static final Set<String> MAPPING_PRIMITIVES = Set.of("json", "anydata", "any", "readonly");

    /**
     * The analyzed type, and whether the value gives every record it reaches all of its required fields.
     *
     * @param type     the type, with the value written into it
     * @param complete whether no required field is missing at any depth
     */
    public record Match(Type type, boolean complete) {
    }

    // Nodes this walk copied and may write into.
    private final Set<Type> owned = Collections.newSetFromMap(new IdentityHashMap<>());

    private TypeSymbolAnalyzerFromTypeModel() {
    }

    // How a value fits a type, worst first: not at all, with required fields missing somewhere, or fully.
    private enum Fit {
        NONE, INCOMPLETE, COMPLETE;

        Fit and(Fit other) {
            return compareTo(other) <= 0 ? this : other;
        }
    }

    public static Type analyze(Symbol typeSymbol, String expr, SemanticModel semanticModel) {
        return match(typeSymbol, expr, semanticModel, false).type();
    }

    // allowMissingRequired lets the root record be selected without all its required fields. Nested values are
    // kept as given; union members are matched strictly first, since that is what picks the member.
    public static Match match(Symbol typeSymbol, String expr, SemanticModel semanticModel,
                              boolean allowMissingRequired) {
        ExpressionNode expressionNode = NodeParser.parseExpression(expr);
        // Unwrap to handle cast record types
        if (expressionNode instanceof TypeCastExpressionNode typeCast) {
            expressionNode = typeCast.expression();
        }
        if (!(expressionNode instanceof MappingConstructorExpressionNode mapping)) {
            throw new IllegalArgumentException("Invalid expression");
        }
        // Collapse `readonly & T` before the walk below: it descends into records, unions and arrays only, so an
        // intersection-typed field would keep neither the values nor the selection parsed out of the expression.
        Type normalized = IntersectionNormalizer.normalize(Type.fromSemanticSymbol(typeSymbol, semanticModel));
        if (normalized == null) {
            return new Match(null, false);
        }
        TypeSymbolAnalyzerFromTypeModel walk = new TypeSymbolAnalyzerFromTypeModel();
        Type type = walk.own(normalized);
        Fit fit = Fit.NONE;
        if (type instanceof RecordType recordType) {
            fit = walk.updateTypeConfig(recordType, mapping, allowMissingRequired);
        } else if (type instanceof UnionType unionType) {
            fit = walk.updateUnionTypeConfig(unionType, mapping, false);
        } else if (type instanceof IntersectionType intersectionType) {
            fit = walk.updateIntersectionTypeConfig(intersectionType, mapping, allowMissingRequired);
        }
        return new Match(type, type.selected && fit == Fit.COMPLETE);
    }

    private Fit updateIntersectionTypeConfig(IntersectionType intersectionType,
                                             MappingConstructorExpressionNode mappingConstructor,
                                             boolean allowMissingRequired) {
        for (int i = 0; i < intersectionType.members.size(); i++) {
            Type type = ownAt(intersectionType.members, i);
            Fit fit = updateIntersectionMemberConfig(type, mappingConstructor, allowMissingRequired);
            if (type.selected) {
                intersectionType.selected = true;
                return fit;
            }
        }
        return Fit.NONE;
    }

    private Fit updateIntersectionMemberConfig(Type type, MappingConstructorExpressionNode mappingConstructor,
                                               boolean allowMissingRequired) {
        if (type instanceof RecordType recordType) {
            return updateTypeConfig(recordType, mappingConstructor, allowMissingRequired);
        }
        if (type instanceof IntersectionType nestedIntersectionType) {
            return updateIntersectionTypeConfig(nestedIntersectionType, mappingConstructor, allowMissingRequired);
        }
        return Fit.NONE;
    }

    // Selects the one record member that strictly matches. With lenient, a value that fits only one member, missing
    // fields aside, selects it too. Returns NONE only when no member can take a mapping with these fields.
    private Fit updateUnionTypeConfig(UnionType unionType, MappingConstructorExpressionNode mappingConstructor,
                                      boolean lenient) {
        Map<Type, Fit> fits = new IdentityHashMap<>();
        List<RecordType> fitting = new ArrayList<>();
        List<RecordType> strict = new ArrayList<>();
        boolean otherMappingMember = false;
        for (int i = 0; i < unionType.members.size(); i++) {
            Type type = unionType.members.get(i);
            if (type instanceof RecordType) {
                // One pass fills the member; whether it matches strictly is read off its keys, not a second walk.
                RecordType recordType = (RecordType) ownAt(unionType.members, i);
                Fit fit = updateTypeConfig(recordType, mappingConstructor, true);
                if (fit != Fit.NONE) {
                    fits.put(recordType, fit);
                    fitting.add(recordType);
                    if (!missesRequiredField(recordType, mappingConstructor)) {
                        strict.add(recordType);
                    }
                }
            } else if (acceptsMapping(type)) {
                otherMappingMember = true;
            }
        }
        RecordType chosen = null;
        if (strict.size() == 1) {
            chosen = strict.get(0);
        } else if (lenient && strict.isEmpty() && fitting.size() == 1 && !otherMappingMember) {
            chosen = fitting.get(0);
        }
        for (RecordType recordType : fitting) {
            if (recordType != chosen) {
                reset(recordType);
            }
        }
        if (chosen != null) {
            unionType.selected = true;
            return fits.get(chosen);
        }
        if (fitting.isEmpty() && !otherMappingMember) {
            return Fit.NONE;
        }
        // Kept as written: complete if a non-record member takes it or a strict member fits all the way down.
        if (otherMappingMember || strict.stream().anyMatch(r -> fits.get(r) == Fit.COMPLETE)) {
            return Fit.COMPLETE;
        }
        return Fit.INCOMPLETE;
    }

    private static boolean missesRequiredField(RecordType recordType, MappingConstructorExpressionNode mapping) {
        Set<String> keys = new HashSet<>();
        for (MappingFieldNode fieldNode : mapping.fields()) {
            if (fieldNode instanceof SpecificFieldNode specificFieldNode) {
                keys.add(plainName(specificFieldNode.fieldName().toSourceCode().trim()));
            }
        }
        return recordType.fields.stream()
                .anyMatch(f -> !f.optional && !f.defaultable && !keys.contains(plainName(f.name)));
    }

    // Nil, scalars, lists and the like cannot be a mapping. Anything else, such as a map, json or the placeholder
    // for a recursive type, might be, so it keeps a value no record member fits from being rejected.
    private static boolean acceptsMapping(Type type) {
        if (type instanceof PrimitiveType) {
            return MAPPING_PRIMITIVES.contains(type.typeName);
        }
        return !(type instanceof ArrayType || type instanceof EnumType || type instanceof ConstType
                || type instanceof ErrorType || type instanceof ObjectType || type instanceof StreamType
                || type instanceof TableType);
    }

    // Returns NONE when the value has a field the record does not, or a spread, at any depth. Missing required
    // fields make it INCOMPLETE, and also unselect the record unless allowMissingRequired.
    private Fit updateTypeConfig(RecordType recordType, MappingConstructorExpressionNode mappingConstructor,
                                 boolean allowMissingRequired) {
        Map<String, Integer> fieldIndex = new HashMap<>();
        Set<String> requiredFields = new HashSet<>();
        for (int i = 0; i < recordType.fields.size(); i++) {
            Type f = recordType.fields.get(i);
            String name = plainName(f.name);
            fieldIndex.put(name, i);
            if (!f.optional && !f.defaultable) {
                requiredFields.add(name);
            }
        }

        Fit fit = Fit.COMPLETE;
        for (MappingFieldNode fieldNode : mappingConstructor.fields()) {
            if (!(fieldNode instanceof SpecificFieldNode specificFieldNode)) {
                fit = Fit.NONE;
                break;
            }
            String sourceName = specificFieldNode.fieldName().toSourceCode().trim();
            String fieldName = plainName(sourceName);
            Integer index = fieldIndex.get(fieldName);
            if (Objects.isNull(index)) {
                fit = Fit.NONE;
                break;
            }
            Type matchingType = ownAt(recordType.fields, index);
            if (specificFieldNode.valueExpr().isPresent()) {
                fit = fit.and(updateValue(matchingType, specificFieldNode.valueExpr().get(), false));
                if (fit == Fit.NONE) {
                    break;
                }
            } else {
                matchingType.value = sourceName;
                matchingType.selected = true;
            }
            requiredFields.remove(fieldName);
        }
        if (fit == Fit.NONE) {
            reset(recordType);
            return Fit.NONE;
        }
        if (!requiredFields.isEmpty()) {
            fit = Fit.INCOMPLETE;
            if (!allowMissingRequired) {
                reset(recordType);
                return fit;
            }
        }
        recordType.selected = true;
        return fit;
    }

    // Writes a field's or element's value into its type. Nested records keep a value missing required fields, and
    // a value that resolves to no single member is kept as written, so the user's input survives the round trip.
    private Fit updateValue(Type type, Node expr, boolean trim) {
        if (expr instanceof MappingConstructorExpressionNode mapping) {
            if (type instanceof RecordType recordType) {
                return updateTypeConfig(recordType, mapping, true);
            }
            if (type instanceof UnionType unionType) {
                Fit fit = updateUnionTypeConfig(unionType, mapping, true);
                if (fit != Fit.NONE && !unionType.selected) {
                    unionType.value = mapping.toSourceCode().trim();
                    unionType.selected = true;
                }
                return fit;
            }
            if (type.typeName == null) {
                // The recursive placeholder has no fields to check, so keep the value as written under the type's
                // name and, like a map field, do not count it as missing anything.
                type.typeName = type.typeInfo != null && type.typeInfo.name != null ? type.typeInfo.name : "anydata";
                type.value = mapping.toSourceCode().trim();
                type.selected = true;
                return Fit.COMPLETE;
            }
        } else if (expr instanceof ListConstructorExpressionNode listExpr && type instanceof ArrayType arrayType) {
            return updateArrayTypeConfig(arrayType, listExpr);
        } else if (type instanceof UnionType unionType) {
            String value = sanitizeValue(expr.toSourceCode());
            for (int i = 0; i < unionType.members.size(); i++) {
                if (value.equals(unionType.members.get(i).typeName)) {
                    ownAt(unionType.members, i).selected = true;
                    break;
                }
            }
        }
        type.value = trim ? expr.toSourceCode().trim() : expr.toSourceCode();
        type.selected = true;
        return Fit.COMPLETE;
    }

    // Returns NONE when an element has a field its member type does not.
    private Fit updateArrayTypeConfig(ArrayType arrayType, ListConstructorExpressionNode listExpr) {
        arrayType.elements = new ArrayList<>();
        Fit fit = Fit.COMPLETE;
        for (var memberExpr : listExpr.expressions()) {
            Type element = own(arrayType.memberType);
            fit = fit.and(updateValue(element, memberExpr, true));
            arrayType.elements.add(element);
        }
        arrayType.selected = true;
        return fit;
    }

    // The type tree shares nodes, with other occurrences and with the cache, so a node is copied before the walk
    // first writes into it. Subtrees the value never reaches stay shared and untouched.
    private Type own(Type type) {
        if (type == null || owned.contains(type)) {
            return type;
        }
        Type copy = IntersectionNormalizer.shallowCopy(type);
        switch (copy) {
            case RecordType recordType -> recordType.fields = ownList(recordType.fields);
            case UnionType unionType -> unionType.members = ownList(unionType.members);
            case IntersectionType intersectionType -> intersectionType.members = ownList(intersectionType.members);
            case EnumType enumType -> enumType.members = ownList(enumType.members);
            case ArrayType arrayType -> arrayType.elements = ownList(arrayType.elements);
            default -> {
            }
        }
        owned.add(copy);
        return copy;
    }

    private Type ownAt(List<Type> types, int index) {
        Type type = own(types.get(index));
        types.set(index, type);
        return type;
    }

    private static List<Type> ownList(List<Type> types) {
        return types == null ? null : new ArrayList<>(types);
    }

    // Touches only nodes this walk wrote into; shared ones were never changed.
    private void reset(Type type) {
        if (!owned.contains(type)) {
            return;
        }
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

    // Compares keys by plain name: `'type`, `"type"` and an included field the compiler names `type` are one field.
    private static String plainName(String name) {
        if (name != null && name.length() > 1 && name.startsWith("\"") && name.endsWith("\"")) {
            name = name.substring(1, name.length() - 1);
        }
        return IdentifierUtil.toPlainName(name);
    }

    private static String sanitizeValue(String value) {
        return value.replace("\"", "").trim();
    }
}
