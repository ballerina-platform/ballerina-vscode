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

import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.NodeParser;
import io.ballerina.flowmodelgenerator.core.utils.AgentToolsList;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.util.List;
import java.util.Optional;

/**
 * Tests that an agent's tools list keeps the comments written beside its entries.
 *
 * @since 1.0.0
 */
public class AgentToolsListTest {

    private static ListConstructorExpressionNode list(String source) {
        return (ListConstructorExpressionNode) NodeParser.parseExpression(source);
    }

    private static final String COMMENTED = "[\n    greet, // first\n    shout // note\n]";

    @Test
    public void testListWithoutCommentsIsWrittenAsUsual() {
        Assert.assertTrue(AgentToolsList.withComments(list("[greet, shout]"), List.of("greet", "shout")).isEmpty());
    }

    @Test
    public void testAddedEntryKeepsTheExistingComments() {
        Optional<String> source = AgentToolsList.withComments(list(COMMENTED), List.of("greet", "shout", "whisper"));

        Assert.assertEquals(source.orElseThrow(),
                "[\n    greet, // first\n    shout, // note\n    whisper\n]");
    }

    @Test
    public void testRemovedEntryTakesItsCommentWithIt() {
        Optional<String> source = AgentToolsList.withComments(list(COMMENTED), List.of("shout"));

        Assert.assertEquals(source.orElseThrow(), "[\n    shout // note\n]");
    }

    @Test
    public void testCommentOnItsOwnLineStaysAboveItsEntry() {
        Optional<String> source = AgentToolsList.withComments(
                list("[\n    // the greeting\n    greet,\n    shout\n]"), List.of("greet", "shout", "whisper"));

        Assert.assertEquals(source.orElseThrow(), "[\n    // the greeting\n    greet,\n    shout,\n    whisper\n]");
    }

    @Test
    public void testEntryWithCommasIsMatchedAsOne() {
        Optional<String> source = AgentToolsList.withComments(
                list("[\n    check getTool(a, b), // x\n    shout\n]"), List.of("check getTool(a, b)", "shout"));

        Assert.assertEquals(source.orElseThrow(), "[\n    check getTool(a, b), // x\n    shout\n]");
    }
}
