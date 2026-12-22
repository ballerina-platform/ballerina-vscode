/*
 *  Copyright (c) 2021, WSO2 Inc. (http://www.wso2.org) All Rights Reserved.
 *
 *  WSO2 Inc. licenses this file to you under the Apache License,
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
package org.ballerinalang.diagramutil.connector.models.connector;

import com.google.gson.annotations.Expose;
import io.ballerina.compiler.api.ModuleID;
import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.ArrayTypeSymbol;
import io.ballerina.compiler.api.symbols.ConstantSymbol;
import io.ballerina.compiler.api.symbols.Documentation;
import io.ballerina.compiler.api.symbols.EnumSymbol;
import io.ballerina.compiler.api.symbols.ErrorTypeSymbol;
import io.ballerina.compiler.api.symbols.IntersectionTypeSymbol;
import io.ballerina.compiler.api.symbols.MapTypeSymbol;
import io.ballerina.compiler.api.symbols.ObjectTypeSymbol;
import io.ballerina.compiler.api.symbols.ParameterKind;
import io.ballerina.compiler.api.symbols.ParameterSymbol;
import io.ballerina.compiler.api.symbols.RecordFieldSymbol;
import io.ballerina.compiler.api.symbols.RecordTypeSymbol;
import io.ballerina.compiler.api.symbols.StreamTypeSymbol;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.compiler.api.symbols.SymbolKind;
import io.ballerina.compiler.api.symbols.TableTypeSymbol;
import io.ballerina.compiler.api.symbols.TypeDefinitionSymbol;
import io.ballerina.compiler.api.symbols.TypeDescKind;
import io.ballerina.compiler.api.symbols.TypeReferenceTypeSymbol;
import io.ballerina.compiler.api.symbols.TypeSymbol;
import io.ballerina.compiler.api.symbols.UnionTypeSymbol;
import io.ballerina.compiler.api.symbols.VariableSymbol;
import io.ballerina.compiler.syntax.tree.ArrayTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.BuiltinSimpleNameReferenceNode;
import io.ballerina.compiler.syntax.tree.IntersectionTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.MapTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.OptionalTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.RecordFieldNode;
import io.ballerina.compiler.syntax.tree.RecordTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.StreamTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.StreamTypeParamsNode;
import io.ballerina.compiler.syntax.tree.SyntaxKind;
import io.ballerina.compiler.syntax.tree.TableTypeDescriptorNode;
import io.ballerina.compiler.syntax.tree.UnionTypeDescriptorNode;
import io.ballerina.modelgenerator.commons.CommonUtils;
import io.ballerina.modelgenerator.commons.PackageUtil;
import io.ballerina.projects.Package;
import org.ballerinalang.diagramutil.connector.models.connector.types.ArrayType;
import org.ballerinalang.diagramutil.connector.models.connector.types.ConstType;
import org.ballerinalang.diagramutil.connector.models.connector.types.EnumType;
import org.ballerinalang.diagramutil.connector.models.connector.types.ErrorType;
import org.ballerinalang.diagramutil.connector.models.connector.types.InclusionType;
import org.ballerinalang.diagramutil.connector.models.connector.types.IntersectionType;
import org.ballerinalang.diagramutil.connector.models.connector.types.MapType;
import org.ballerinalang.diagramutil.connector.models.connector.types.ObjectType;
import org.ballerinalang.diagramutil.connector.models.connector.types.PrimitiveType;
import org.ballerinalang.diagramutil.connector.models.connector.types.RecordType;
import org.ballerinalang.diagramutil.connector.models.connector.types.StreamType;
import org.ballerinalang.diagramutil.connector.models.connector.types.TableType;
import org.ballerinalang.diagramutil.connector.models.connector.types.UnionType;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Type model.
 */
public class Type {

    // Per thread, since concurrent requests convert types and each conversion clears the map when it ends.
    private static final ThreadLocal<Map<String, VisitedType>> visitedTypeMap = ThreadLocal.withInitial(HashMap::new);
    // An unshared build makes each occurrence afresh, so a record shared at many depths multiplies past any response.
    private static final int MAX_NODES = 200_000;
    private static final ThreadLocal<int[]> builtNodes = ThreadLocal.withInitial(() -> new int[1]);
    private static final ThreadLocal<Boolean> unshared = ThreadLocal.withInitial(() -> false);

    @Expose
    public String name;
    @Expose
    public String typeName;
    @Expose
    public boolean optional;
    @Expose
    public TypeInfo typeInfo;
    @Expose
    public boolean defaultable;
    @Expose
    public String defaultValue;
    @Expose
    public Map<String, String> displayAnnotation;
    @Expose
    public String documentation;
    @Expose
    public boolean isRestType;
    @Expose
    public String value;
    @Expose
    public boolean selected = false;

    public Type() {
    }

    public Type(String name, String typeName, boolean optional, TypeInfo typeInfo, boolean defaultable,
                String defaultValue, Map<String, String> displayAnnotation, String documentation) {
        this.name = name;
        this.typeName = typeName;
        this.optional = optional;
        this.typeInfo = typeInfo;
        this.defaultable = defaultable;
        this.defaultValue = defaultValue;
        this.displayAnnotation = displayAnnotation;
        this.documentation = documentation;
    }

    public Type copy() {
        Type copy = new Type();
        copyBaseFields(copy);
        return copy;
    }

    protected void copyBaseFields(Type target) {
        target.name = this.name;
        target.typeName = this.typeName;
        target.optional = this.optional;
        target.typeInfo = this.typeInfo;
        target.defaultable = this.defaultable;
        target.defaultValue = this.defaultValue;
        target.displayAnnotation = this.displayAnnotation == null
                ? null
                : new HashMap<>(this.displayAnnotation);
        target.documentation = this.documentation;
        target.isRestType = this.isRestType;
        target.value = this.value;
        target.selected = this.selected;
    }

    public static void clearVisitedTypeMap() {
        visitedTypeMap.get().clear();
        builtNodes.get()[0] = 0;
    }

    private static void countNode() {
        if (unshared.get() && ++builtNodes.get()[0] > MAX_NODES) {
            throw new TooLargeException();
        }
    }

    /**
     * Thrown when a type expands past {@link #MAX_NODES} nodes, as Microsoft Graph's {@code BaseItem} does.
     */
    public static final class TooLargeException extends RuntimeException {

        public TooLargeException() {
            super("The type has too many nested fields to convert.");
        }
    }

    public static Optional<Type> fromSyntaxNode(Node node, SemanticModel semanticModel) {
        Optional<Type> type = Optional.empty();

        switch (node.kind()) {
            case SIMPLE_NAME_REFERENCE:
            case QUALIFIED_NAME_REFERENCE:
                Optional<Symbol> optSymbol = Optional.empty();
                try {
                    optSymbol = semanticModel.symbol(node);
                } catch (NullPointerException ignored) {
                }
                if (optSymbol != null && optSymbol.isPresent()) {
                    Symbol symbol = optSymbol.get();
                    type = Optional.of(fromSemanticSymbol(symbol));
                    clearVisitedTypeMap();
                }
                break;
            case OPTIONAL_TYPE_DESC:
                OptionalTypeDescriptorNode optionalTypeDescriptorNode = (OptionalTypeDescriptorNode) node;
                type = fromSyntaxNode(optionalTypeDescriptorNode.typeDescriptor(), semanticModel);
                if (type.isPresent()) {
                    Type optionalType = type.get();
                    optionalType.optional = true;
                    type = Optional.of(optionalType);
                }
                break;
            case UNION_TYPE_DESC:
                UnionType unionType = new UnionType();
                flattenUnionNode(node, semanticModel, unionType.members);
                type = Optional.of(unionType);
                break;
            case INTERSECTION_TYPE_DESC:
                IntersectionType intersectionType = new IntersectionType();
                flattenIntersectionNode(node, semanticModel, intersectionType.members);
                type = Optional.of(intersectionType);
                break;
            case ARRAY_TYPE_DESC:
                ArrayTypeDescriptorNode arrayTypeDescriptorNode = (ArrayTypeDescriptorNode) node;
                Optional<Type> syntaxNode = fromSyntaxNode(arrayTypeDescriptorNode.memberTypeDesc(), semanticModel);
                if (syntaxNode.isPresent()) {
                    type = Optional.of(new ArrayType(syntaxNode.get()));
                }
                break;
            case STREAM_TYPE_DESC:
                StreamTypeDescriptorNode streamNode = (StreamTypeDescriptorNode) node;
                StreamTypeParamsNode streamParams = streamNode.streamTypeParamsNode().isPresent() ?
                        (StreamTypeParamsNode) streamNode.streamTypeParamsNode().get() : null;
                Optional<Type> leftParam = Optional.empty();
                Optional<Type> rightParam = Optional.empty();
                if (streamParams != null) {
                    leftParam = fromSyntaxNode(streamParams.leftTypeDescNode(), semanticModel);
                    if (streamParams.rightTypeDescNode().isPresent()) {
                        rightParam = fromSyntaxNode(streamParams.rightTypeDescNode().get(), semanticModel);
                    }
                }
                type = Optional.of(new StreamType(leftParam, rightParam));
                break;
            case RECORD_TYPE_DESC:
                RecordTypeDescriptorNode recordNode = (RecordTypeDescriptorNode) node;
                List<Type> fields = new ArrayList<>();
                recordNode.fields().forEach(node1 -> {
                    Optional<Type> optionalType = fromSyntaxNode(node1, semanticModel);
                    optionalType.ifPresent(fields::add);
                });

                Optional<Type> restType = recordNode.recordRestDescriptor().isPresent() ?
                        fromSyntaxNode(recordNode.recordRestDescriptor().get().typeName(), semanticModel) :
                        Optional.empty();
                type = Optional.of(new RecordType(fields, restType));
                break;
            case RECORD_FIELD:
                RecordFieldNode recordField = (RecordFieldNode) node;
                type = fromSyntaxNode(recordField.typeName(), semanticModel);
                if (type.isPresent()) {
                    Type recordType = type.get();
                    recordType.name = recordField.fieldName().text();
                    type = Optional.of(recordType);
                }
                break;
            case MAP_TYPE_DESC:
                MapTypeDescriptorNode mapNode = (MapTypeDescriptorNode) node;
                Optional<Type> mapStNode = fromSyntaxNode(mapNode.mapTypeParamsNode().typeNode(), semanticModel);
                if (mapStNode.isPresent()) {
                    type = Optional.of(new MapType(mapStNode.get()));
                }
                break;
            case TABLE_TYPE_DESC:
                TableTypeDescriptorNode tableTypeNode = (TableTypeDescriptorNode) node;
                Optional<Symbol> optTableTypeSymbol = Optional.empty();
                TableTypeSymbol tableTypeSymbol = null;
                List<String> keySpecifiers = null;
                try {
                    optTableTypeSymbol = semanticModel.symbol(tableTypeNode);
                } catch (NullPointerException ignored) {
                }
                if (optTableTypeSymbol != null && optTableTypeSymbol.isPresent()) {
                    tableTypeSymbol = (TableTypeSymbol) optTableTypeSymbol.get();
                }
                if (tableTypeSymbol != null) {
                    keySpecifiers = tableTypeSymbol.keySpecifiers();
                }
                if (tableTypeNode.keyConstraintNode().isEmpty()) {
                    break;
                }
                Node keyConstraint = tableTypeNode.keyConstraintNode().get();
                Optional<Type> tableStNode = fromSyntaxNode(tableTypeNode.rowTypeParameterNode(), semanticModel);
                Optional<Type> constraintStNode = fromSyntaxNode(keyConstraint, semanticModel);
                if (tableStNode.isPresent() && constraintStNode.isPresent()) {
                    type = Optional.of(new TableType(tableStNode.get(), keySpecifiers, constraintStNode.get()));
                }
                break;
            default:
                if (node instanceof BuiltinSimpleNameReferenceNode builtinSimpleNameReferenceNode) {
                    type = Optional.of(new PrimitiveType(builtinSimpleNameReferenceNode.name().text()));
                } else {
                    type = Optional.of(new PrimitiveType(node.toSourceCode()));
                }
                break;
        }

        return type;
    }

    public static void flattenUnionNode(Node node, SemanticModel semanticModel, List<Type> fields) {
        if (node.kind() == SyntaxKind.UNION_TYPE_DESC) {
            UnionTypeDescriptorNode unionTypeNode = (UnionTypeDescriptorNode) node;
            flattenUnionNode(unionTypeNode.leftTypeDesc(), semanticModel, fields);
            flattenUnionNode(unionTypeNode.rightTypeDesc(), semanticModel, fields);
            return;
        }
        Optional<Type> optionalType = fromSyntaxNode(node, semanticModel);
        optionalType.ifPresent(fields::add);
    }

    public static void flattenIntersectionNode(Node node, SemanticModel semanticModel, List<Type> fields) {
        if (node.kind() == SyntaxKind.INTERSECTION_TYPE_DESC) {
            IntersectionTypeDescriptorNode intersectionTypeNode = (IntersectionTypeDescriptorNode) node;
            flattenUnionNode(intersectionTypeNode.leftTypeDesc(), semanticModel, fields);
            flattenUnionNode(intersectionTypeNode.rightTypeDesc(), semanticModel, fields);
            return;
        }
        Optional<Type> optionalType = fromSyntaxNode(node, semanticModel);
        optionalType.ifPresent(fields::add);
    }

    public static VisitedType getVisitedType(String typeName) {
        if (visitedTypeMap.get().containsKey(typeName)) {
            return visitedTypeMap.get().get(typeName);
        }
        return null;
    }

    public static Type fromSemanticSymbol(Symbol symbol) {
        return fromSemanticSymbol(symbol, null);
    }

    public static Type fromSemanticSymbol(Symbol symbol, SemanticModel semanticModel) {
        return fromSemanticSymbol(symbol, semanticModel, null);
    }

    /**
     * Like {@link #fromSemanticSymbol(Symbol, SemanticModel, String)}, but every occurrence of a type gets its own
     * nodes, so the caller can write values into them. Throws {@link TooLargeException} past {@link #MAX_NODES}.
     */
    public static Type fromSemanticSymbolUnshared(Symbol symbol, SemanticModel semanticModel, String packageName) {
        unshared.set(true);
        try {
            return fromSemanticSymbol(symbol, semanticModel, packageName);
        } finally {
            unshared.set(false);
        }
    }

    public static Type fromSemanticSymbol(Symbol symbol, SemanticModel semanticModel, String packageName) {
        // The visited map only guards recursion within one traversal; callers mutate the nodes it holds.
        try {
            return fromSemanticSymbol(symbol, new HashMap<>(), semanticModel, packageName);
        } finally {
            clearVisitedTypeMap();
        }
    }


    private static Type fromSemanticSymbol(Symbol symbol, Map<String, String> documentationMap,
                                           SemanticModel semanticModel, String packageName) {
        countNode();
        Type type = null;
        if (symbol instanceof TypeReferenceTypeSymbol typeReferenceTypeSymbol) {
            type = getEnumType(typeReferenceTypeSymbol, symbol, documentationMap, semanticModel, packageName);
        } else if (symbol instanceof RecordTypeSymbol recordTypeSymbol) {
            String typeName = String.valueOf(recordTypeSymbol.hashCode());
            VisitedType visitedType = getVisitedType(typeName);
            if (visitedType != null) {
                return getAlreadyVisitedType(symbol, typeName, visitedType, false);
            } else {
                if (typeName.contains("record {")) {
                    type = getRecordType(recordTypeSymbol, documentationMap, semanticModel, packageName);
                } else {
                    visitedTypeMap.get().put(typeName, new VisitedType());
                    type = getRecordType(recordTypeSymbol, documentationMap, semanticModel, packageName);
                    finishVisit(typeName, type);
                }
            }
        } else if (symbol instanceof ArrayTypeSymbol arrayTypeSymbol) {
            type = new ArrayType(fromSemanticSymbol(arrayTypeSymbol.memberTypeDescriptor(), documentationMap,
                    semanticModel, packageName));
        } else if (symbol instanceof MapTypeSymbol mapTypeSymbol) {
            type = new MapType(fromSemanticSymbol(mapTypeSymbol.typeParam(), documentationMap, semanticModel,
                    packageName));
        } else if (symbol instanceof TableTypeSymbol tableTypeSymbol) {
            TypeSymbol keyConstraint = null;
            if (tableTypeSymbol.keyConstraintTypeParameter().isPresent()) {
                keyConstraint = tableTypeSymbol.keyConstraintTypeParameter().get();
            }
            type = new TableType(fromSemanticSymbol(tableTypeSymbol.rowTypeParameter(), documentationMap,
                    semanticModel, packageName),
                    tableTypeSymbol.keySpecifiers(), fromSemanticSymbol(keyConstraint, documentationMap,
                    semanticModel, packageName));
        } else if (symbol instanceof UnionTypeSymbol unionSymbol) {
            String typeName = String.valueOf(unionSymbol.hashCode());
            VisitedType visitedType = getVisitedType(typeName);
            if (visitedType != null) {
                return getAlreadyVisitedType(symbol, typeName, visitedType, true);
            } else {
                visitedTypeMap.get().put(typeName, new VisitedType());
                type = getUnionType(unionSymbol, documentationMap, semanticModel, packageName);
                finishVisit(typeName, type);
            }
        } else if (symbol instanceof ErrorTypeSymbol errSymbol) {
            ErrorType errType = new ErrorType();
            if (errSymbol.detailTypeDescriptor() instanceof TypeReferenceTypeSymbol) {
                errType.detailType = fromSemanticSymbol(errSymbol.detailTypeDescriptor(), documentationMap,
                        semanticModel, packageName);
            }
            type = errType;
        } else if (symbol instanceof IntersectionTypeSymbol intersectionTypeSymbol) {
            String typeName = String.valueOf(intersectionTypeSymbol.hashCode());
            VisitedType visitedType = getVisitedType(typeName);
            if (visitedType != null) {
                return getAlreadyVisitedType(symbol, typeName, visitedType, false);
            } else {
                visitedTypeMap.get().put(typeName, new VisitedType());
                type = getIntersectionType(intersectionTypeSymbol, documentationMap, semanticModel, packageName);
                finishVisit(typeName, type);
            }
        } else if (symbol instanceof StreamTypeSymbol streamTypeSymbol) {
            type = getStreamType(streamTypeSymbol, documentationMap, semanticModel, packageName);
        } else if (symbol instanceof ObjectTypeSymbol objectTypeSymbol) {
            ObjectType objectType = new ObjectType();
            objectTypeSymbol.fieldDescriptors().forEach((typeName, typeSymbol) -> {
                Type semanticSymbol = fromSemanticSymbol(typeSymbol, documentationMap, semanticModel, packageName);
                if (semanticSymbol != null) {
                    objectType.fields.add(semanticSymbol);
                }
            });
            objectTypeSymbol.typeInclusions().forEach(typeSymbol -> {
                Type semanticSymbol = fromSemanticSymbol(typeSymbol, documentationMap, semanticModel, packageName);
                if (semanticSymbol != null) {
                    objectType.fields.add(new InclusionType(semanticSymbol));
                }
            });
            type = objectType;
        } else if (symbol instanceof RecordFieldSymbol recordFieldSymbol) {
            type = fromSemanticSymbol(recordFieldSymbol.typeDescriptor(), documentationMap, semanticModel, packageName);
        } else if (symbol instanceof ParameterSymbol parameterSymbol) {
            type = fromSemanticSymbol(parameterSymbol.typeDescriptor(), documentationMap, semanticModel, packageName);
            if (type != null) {
                type.defaultable = parameterSymbol.paramKind() == ParameterKind.DEFAULTABLE;
            }
        } else if (symbol instanceof VariableSymbol variableSymbol) {
            if (variableSymbol.kind() == SymbolKind.CONSTANT) {
                String name = variableSymbol.getName().orElse(null);
                type = new ConstType(name, ((ConstantSymbol) (variableSymbol)).broaderTypeDescriptor().signature());
                return type;
            }
            type = fromSemanticSymbol(variableSymbol.typeDescriptor(), documentationMap, semanticModel, packageName);
        } else if (symbol instanceof TypeSymbol typeSymbol) {
            type = getLeafType(typeSymbol);
        } else if (symbol instanceof EnumSymbol enumSymbol) {
            type = getEnumType(enumSymbol, documentationMap, semanticModel, packageName);
        } else if (symbol instanceof TypeDefinitionSymbol typeDefinitionSymbol) {
            AtomicReference<String> typeDocumentation = new AtomicReference<>();
            typeDefinitionSymbol.documentation().ifPresent(doc -> {
                documentationMap.putAll(doc.parameterMap());
                typeDocumentation.set(doc.description().orElse(null));
            });
            type = fromSemanticSymbol(typeDefinitionSymbol.typeDescriptor(), documentationMap, semanticModel,
                    packageName);
            type.documentation = typeDocumentation.get();
        }
        return type;
    }

    private static Type getLeafType(TypeSymbol typeSymbol) {
        String signature = typeSymbol.signature();
        boolean stringLiteral = signature.startsWith("\"") && signature.endsWith("\"");
        Type type = new PrimitiveType(stringLiteral ? signature.substring(1, signature.length() - 1) : signature);
        // A singleton's one value, as source: the name drops a string's quotes, so `2` and `"2"` would read alike.
        if (typeSymbol.typeKind() == TypeDescKind.SINGLETON) {
            type.defaultValue = signature;
        }
        return type;
    }

    private static void finishVisit(String typeName, Type type) {
        if (unshared.get()) {
            visitedTypeMap.get().remove(typeName);
            return;
        }
        VisitedType visitedType = visitedTypeMap.get().get(typeName);
        visitedType.setCompleted(true);
        visitedType.setTypeNode(type);
    }

    // Not completed: a recursive reference reached while still being built, so a bare node stands in for it.
    private static Type getAlreadyVisitedType(Symbol symbol, String typeName, VisitedType visitedType,
                                              boolean getClone) {
        if (!visitedType.isCompleted()) {
            Type type = new Type();
            setTypeInfo(typeName, symbol, type);
            return type;
        }
        Type existingType = visitedType.getTypeNode();
        if (getClone) {
            if (existingType instanceof UnionType unionType) {
                return new UnionType(unionType);
            }
            return new Type(existingType.getName(), existingType.getTypeName(), existingType.isOptional(),
                    existingType.getTypeInfo(), existingType.isDefaultable(), existingType.getDefaultValue(),
                    existingType.getDisplayAnnotation(), existingType.getDocumentation());
        }
        if (existingType instanceof RecordType recordType) {
            return new RecordType(recordType);
        }
        if (existingType instanceof IntersectionType intersectionType) {
            return new IntersectionType(intersectionType);
        }
        return existingType;
    }

    private static Type getIntersectionType(IntersectionTypeSymbol intersectionTypeSymbol,
                                            Map<String, String> documentationMap, SemanticModel semanticModel,
                                            String packageName) {
        Type type;
        IntersectionType intersectionType = new IntersectionType();
        intersectionTypeSymbol.memberTypeDescriptors().forEach(typeSymbol -> {
            Type semanticSymbol = fromSemanticSymbol(typeSymbol, documentationMap, semanticModel, packageName);
            if (semanticSymbol != null) {
                intersectionType.members.add(semanticSymbol);
            }
        });

        type = intersectionType;
        return type;
    }

    private static Type getUnionType(UnionTypeSymbol unionSymbol,
                                     Map<String, String> documentationMap, SemanticModel semanticModel,
                                     String packageName) {
        Type type;
        UnionType unionType = new UnionType();
        unionSymbol.memberTypeDescriptors().forEach(typeSymbol -> {
            Type semanticSymbol = fromSemanticSymbol(typeSymbol, documentationMap, semanticModel, packageName);
            if (semanticSymbol != null) {
                unionType.members.add(semanticSymbol);
            }
        });
        if (unionType.members.stream().allMatch(type1 -> type1 instanceof ErrorType)) {
            ErrorType errType = new ErrorType();
            errType.isErrorUnion = true;
            errType.errorUnion = unionType;
            type = errType;
        } else {
            type = unionType;
        }
        return type;
    }

    private static Type getEnumType(EnumSymbol enumSymbol, Map<String, String> documentationMap,
                                    SemanticModel semanticModel, String packageName) {
        Type type;
        List<Type> fields = new ArrayList<>();
        enumSymbol.members().forEach(member -> {
            Type semanticSymbol = fromSemanticSymbol(member.typeDescriptor(), documentationMap, semanticModel,
                    packageName);
            if (semanticSymbol != null) {
                semanticSymbol.setName(member.getName().orElse(null));
                fields.add(semanticSymbol);
            }
        });
        type = new EnumType(fields);
        setTypeInfo(enumSymbol.getName().orElse(null), enumSymbol, type);
        return type;
    }

    private static Type getRecordType(RecordTypeSymbol recordTypeSymbol, Map<String, String> documentationMap,
                                      SemanticModel semanticModel, String packageName) {
        Type type;
        List<Type> fields = new ArrayList<>();
        collectRecordDocumentation(recordTypeSymbol, semanticModel, documentationMap);
        recordTypeSymbol.fieldDescriptors().forEach((name, field) -> {
            Type subType = fromSemanticSymbol(field.typeDescriptor(), documentationMap, semanticModel, packageName);
            if (subType != null) {
                String nameUsed = field.getName().orElse(name);
                subType.setName(nameUsed);
                subType.setOptional(field.isOptional());
                subType.setDefaultable(field.hasDefaultValue());
                if (subType instanceof EnumType enumType && field.hasDefaultValue()) {
                    String defaultValue = getDefaultValue(field, semanticModel);
                    if (defaultValue != null) {
                        // Clean the default value: remove quotes and normalize for comparison
                        String cleanedDefaultValue = defaultValue;
                        if (cleanedDefaultValue.startsWith("\"") && cleanedDefaultValue.endsWith("\"")
                                && cleanedDefaultValue.length() > 1) {
                            cleanedDefaultValue = cleanedDefaultValue.substring(1, cleanedDefaultValue.length() - 1);
                        }

                        // Reorder enum members so the default value appears first
                        reorderEnumMembersByDefaultValue(enumType, cleanedDefaultValue);
                    }
                }
                subType.setDocumentation(documentationMap.get(name));
                fields.add(subType);
            }
        });
        Type restType = recordTypeSymbol.restTypeDescriptor().isPresent() ?
                fromSemanticSymbol(recordTypeSymbol.restTypeDescriptor().get(), documentationMap, semanticModel,
                        packageName) : null;
        type = new RecordType(fields, restType);
        return type;
    }

    private static void collectRecordDocumentation(RecordTypeSymbol recordTypeSymbol, SemanticModel semanticModel,
                                                   Map<String, String> documentationMap) {
        recordTypeSymbol.typeInclusions().forEach(includedType -> {
            if (Objects.nonNull(semanticModel) && includedType.getModule().isPresent()
                    && includedType.getName().isPresent()) {
                ModuleID id = includedType.getModule().get().id();
                Optional<Symbol> typeByName = semanticModel.types().getTypeByName(id.orgName(), id.moduleName(),
                        "", includedType.getName().get());
                if (typeByName.isPresent() && typeByName.get() instanceof TypeDefinitionSymbol typeDefinitionSymbol) {
                    Optional<Documentation> documentation = typeDefinitionSymbol.documentation();
                    documentation.ifPresent(documentation1 -> documentationMap.putAll(documentation1.parameterMap()));
                }
            }
        });
        recordTypeSymbol.fieldDescriptors().forEach((name, field) -> {
            String paramDescription = field.documentation().flatMap(Documentation::description).orElse("");
            if (documentationMap.containsKey(name) && !paramDescription.isEmpty()) {
                documentationMap.put(name, paramDescription);
            } else if (!documentationMap.containsKey(name)) {
                documentationMap.put(name, paramDescription);
            }
        });
    }

    private static Type getEnumType(TypeReferenceTypeSymbol typeReferenceTypeSymbol, Symbol symbol,
                                    Map<String, String> documentationMap, SemanticModel semanticModel,
                                    String packageName) {
        Type type;
        if (typeReferenceTypeSymbol.definition() instanceof EnumSymbol enumSymbol) {
            type = getEnumType(enumSymbol, documentationMap, semanticModel, packageName);
        } else {
            type = fromSemanticSymbol(typeReferenceTypeSymbol.typeDescriptor(), documentationMap, semanticModel,
                    packageName);
        }
        setTypeInfo(typeReferenceTypeSymbol.getName().isPresent() ? typeReferenceTypeSymbol.getName().get()
                : null, symbol, type);
        return type;
    }

    private static Type getStreamType(StreamTypeSymbol streamSymbol, Map<String, String> documentationMap,
                                      SemanticModel semanticModel, String packageName) {
        Type leftType = fromSemanticSymbol(streamSymbol.typeParameter(), documentationMap, semanticModel, packageName);
        Type rightType = fromSemanticSymbol(streamSymbol.completionValueTypeParameter(), documentationMap,
                semanticModel, packageName);
        return new StreamType(leftType, rightType);
    }

    public static void clearParentSymbols() {
        clearVisitedTypeMap();
    }

    private static void setTypeInfo(String typeName, Symbol symbol, Type type) {
        if (type != null && symbol.getName().isPresent() && symbol.getModule().isPresent()) {
            ModuleID moduleID = symbol.getModule().get().id();
            type.typeInfo = new TypeInfo(symbol.getName().get(), moduleID.orgName(), moduleID.moduleName(),
                    null, moduleID.version());
            type.name = typeName;
        }
    }

    private static String getDefaultValue(RecordFieldSymbol fieldSymbol, SemanticModel semanticModel) {
        Package resolvedPackage = null;

        // The field's own package: a lookup in the requested one stalls when the field is declared elsewhere.
        if (fieldSymbol.getModule().isPresent()) {
            ModuleID moduleID = fieldSymbol.getModule().get().id();
            String org = moduleID.orgName();
            String pkgName = moduleID.packageName();
            String version = moduleID.version();

            Optional<Package> packageOpt = PackageUtil.resolveModulePackage(org, pkgName,
                    version);
            resolvedPackage = packageOpt.orElse(null);
        }

        // Use CommonUtils API to extract default values from syntax tree
        String extractedDefaultValue = CommonUtils.resolveDefaultValue(fieldSymbol, semanticModel, resolvedPackage);
        if (extractedDefaultValue != null && !extractedDefaultValue.isEmpty()) {
            return extractedDefaultValue;
        }
        return null;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getTypeName() {
        return typeName;
    }

    public void setTypeName(String typeName) {
        this.typeName = typeName;
    }

    public boolean isOptional() {
        return optional;
    }

    public void setOptional(boolean optional) {
        this.optional = optional;
    }

    public TypeInfo getTypeInfo() {
        return typeInfo;
    }

    public boolean isDefaultable() {
        return defaultable;
    }

    public void setDefaultable(boolean defaultable) {
        this.defaultable = defaultable;
    }

    public String getDefaultValue() {
        return defaultValue;
    }

    public Map<String, String> getDisplayAnnotation() {
        return displayAnnotation;
    }

    public String getDocumentation() {
        return documentation;
    }

    public void setDocumentation(String documentation) {
        this.documentation = documentation;
    }

    public void setRestType(boolean restType) {
        isRestType = restType;
    }

    /**
     * Reorders enum members so that the member matching the defaultValue appears first in the list.
     * This improves user experience by showing the default option at the top of dropdown lists.
     *
     * @param enumType     The EnumType whose members need to be reordered
     * @param defaultValue The default value to prioritize (should already be cleaned of quotes)
     */
    private static void reorderEnumMembersByDefaultValue(EnumType enumType, String defaultValue) {
        if (enumType == null || defaultValue == null || defaultValue.isEmpty()) {
            return;
        }

        List<Type> members = enumType.getMembers();
        if (members == null || members.size() <= 1) {
            return;
        }

        // Find and move matching member to front
        for (int i = 0; i < members.size(); i++) {
            Type member = members.get(i);
            if (defaultValue.equalsIgnoreCase(member.getTypeName())) {
                if (i > 0) {
                    members.remove(i);
                    members.addFirst(member);
                }
                break;
            }
        }
    }
}
