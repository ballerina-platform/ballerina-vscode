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

package io.ballerina.flowmodelgenerator.core.type;

import org.testng.Assert;
import org.testng.annotations.Test;

import java.util.List;
import java.util.function.Function;

/**
 * Tests for the cast member ordering in {@link TypeSymbolAnalyzerFromTypeModel}.
 */
public class TypeSymbolAnalyzerFromTypeModelTest {

    @Test
    public void theMemberACastNamesIsReadFirst() {
        Assert.assertEquals(TypeSymbolAnalyzerFromTypeModel.castMemberFirst("<b:Config>{x: 1}",
                List.of("a:Other", "b:Config"), Function.identity()), List.of("b:Config", "a:Other"));
    }

    @Test
    public void aCastIsMatchedByItsFullNameWhenTwoMembersShareItsLocalName() {
        // `b:Config` reads as `Config`, as `a:Config` does: by local name alone the value opens as `a:Config`.
        Assert.assertEquals(TypeSymbolAnalyzerFromTypeModel.castMemberFirst("<b:Config>{x: 1}",
                List.of("c:Other", "a:Config", "b:Config"), Function.identity()),
                List.of("b:Config", "c:Other", "a:Config"));
    }

    @Test
    public void aCastWhoseLocalNameTwoMembersShareMovesNeither() {
        Assert.assertEquals(TypeSymbolAnalyzerFromTypeModel.castMemberFirst("<Config>{x: 1}",
                List.of("c:Other", "a:Config", "b:Config"), Function.identity()),
                List.of("c:Other", "a:Config", "b:Config"));
    }
}
