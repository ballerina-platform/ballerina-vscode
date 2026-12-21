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

import io.ballerina.compiler.syntax.tree.ClassDefinitionNode;
import io.ballerina.compiler.syntax.tree.ListConstructorExpressionNode;
import io.ballerina.compiler.syntax.tree.ModulePartNode;
import io.ballerina.compiler.syntax.tree.NodeParser;
import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.flowmodelgenerator.core.utils.AgentListEditor;
import io.ballerina.tools.text.TextDocuments;
import org.testng.Assert;
import org.testng.annotations.DataProvider;
import org.testng.annotations.Test;

import java.util.List;

/**
 * Tests that editing an agent's list changes only the entry added or removed.
 *
 * @since 1.0.0
 */
public class AgentListEditorTest {

    private static final String HEADER = "// keep me\nfinal ai:Agent a = check new (model = m,   // odd spacing\n";

    private static String agent(String arguments) {
        return HEADER + arguments + ");\nfinal ai:Agent b = check new (model = m, tools = [other]); // another\n";
    }

    // An agent whose arguments are all given here, for the forms that take no named argument before them.
    private static String configured(String arguments) {
        return "final ai:Agent a = check new (" + arguments + ");\n";
    }

    private static String apply(String source, String field, List<String> add, List<String> remove) {
        int start = source.indexOf("final");
        return AgentListEditor.edit(source, start, field, add, remove)
                .map(change -> source.substring(0, change.start()) + change.text() + source.substring(change.end()))
                .orElse(source);
    }

    @DataProvider
    public Object[][] additions() {
        return new Object[][]{
                {"tools = []", "tools = [x]"},
                {"tools = ()", "tools = [x]"},
                {"tools = [p, q]", "tools = [p, q, x]"},
                {"tools = [check getTool(a, b)]", "tools = [check getTool(a, b), x]"},
                {"tools = [x, p]", "tools = [x, p]"},
                {"tools = [\n    p, // first\n    q // note\n]",
                        "tools = [\n    p, // first\n    q, // note\n    x\n]"},
                {"tools = [\n    p\n    // more to come\n]", "tools = [\n    p,\n    x\n    // more to come\n]"},
                {"tools = [ // none yet\n]", "tools = [ // none yet\n    x\n]"},
                {"tools = [\n    // none yet\n]", "tools = [\n    // none yet\n    x\n]"},
                {"tools = [p, q\n]", "tools = [p, q, x\n]"},
                {"systemPrompt = s", "systemPrompt = s, tools = [x]"},
                {"    systemPrompt = s // why\n", "    systemPrompt = s, // why\n    tools = [x]\n"},
        };
    }

    @Test(dataProvider = "additions")
    public void testAdd(String before, String after) {
        Assert.assertEquals(apply(agent(before), "tools", List.of("x"), List.of()), agent(after));
    }

    @DataProvider
    public Object[][] removals() {
        return new Object[][]{
                {"tools = [x]", "tools = []"},
                {"tools = [x, p]", "tools = [p]"},
                {"tools = [p, x]", "tools = [p]"},
                {"tools = [p, x, q]", "tools = [p, q]"},
                {"tools = [p, q]", "tools = [p, q]"},
                {"tools = [\n    x, // gone\n    p // stays\n]", "tools = [\n    p // stays\n]"},
                {"tools = [\n    p, // stays\n    x // gone\n]", "tools = [\n    p // stays\n]"},
                {"tools = [ // header\n    x,\n    p\n]", "tools = [ // header\n    p\n]"},
                {"tools = [\n    // group\n    x,\n    p\n]", "tools = [\n    // group\n    p\n]"},
                {"tools = [\n    x // gone\n]", "tools = [\n]"},
                {"tools = [\n    p // stays\n    , x\n]", "tools = [\n    p // stays\n]"},
                {"tools = [\n    x\n    , p\n]", "tools = [\n    p\n]"},
                {"tools = [p, x // gone\n]", "tools = [p\n]"},
                {"tools = [x, // gone\n    p]", "tools = [\n    p]"},
                {"systemPrompt = s", "systemPrompt = s"},
        };
    }

    @Test(dataProvider = "removals")
    public void testRemove(String before, String after) {
        Assert.assertEquals(apply(agent(before), "tools", List.of(), List.of("x")), agent(after));
    }

    @Test
    public void testEntryWithCommasIsRemovedAsOne() {
        Assert.assertEquals(apply(agent("tools = [p, check getTool(a, b)]"), "tools", List.of(),
                List.of("check getTool(a, b)")), agent("tools = [p]"));
    }

    @Test
    public void testCrlfIsKept() {
        String source = agent("tools = [\n    p // note\n]").replace("\n", "\r\n");
        Assert.assertEquals(apply(source, "tools", List.of("x"), List.of()),
                agent("tools = [\n    p, // note\n    x\n]").replace("\n", "\r\n"));
    }

    @Test
    public void testSkillsAndConfigurationMapping() {
        Assert.assertEquals(apply(agent("skills = [p]"), "skills", List.of("x"), List.of()),
                agent("skills = [p, x]"));
        Assert.assertEquals(apply(configured("{model: m, tools: [p]}"), "tools", List.of("x"), List.of()),
                configured("{model: m, tools: [p, x]}"));
        Assert.assertEquals(apply(configured("{model: m}"), "tools", List.of("x"), List.of()),
                configured("{model: m, tools: [x]}"));
    }

    @Test
    public void testAgentAssignedInAnInitFunction() {
        String source = "class C {\n    function init() returns error? {\n"
                + "        self.agent = check new (tools = [self.p]); // mine\n    }\n}\n";
        int start = source.indexOf("self.agent");
        AgentListEditor.Splice change = AgentListEditor
                .edit(source, start, "tools", List.of("self.x"), List.of()).orElseThrow();

        Assert.assertEquals(source.substring(0, change.start()) + change.text() + source.substring(change.end()),
                source.replace("[self.p]", "[self.p, self.x]"));
    }

    @DataProvider
    public Object[][] refused() {
        return new Object[][]{
                {"tools = myTools"},
                {"tools = [p].filter(f)"},
                {"tools"},
        };
    }

    @Test(dataProvider = "refused", expectedExceptions = UserFacingException.class,
            expectedExceptionsMessageRegExp = ".*not written as a list.*")
    public void testListNotWrittenAsAListIsRefused(String arguments) {
        apply(agent(arguments), "tools", List.of("x"), List.of());
    }

    @DataProvider
    public Object[][] refusedConfigurations() {
        return new Object[][]{
                {"config"},
                {"...configs"},
                {"{...config}"},
        };
    }

    @Test(dataProvider = "refusedConfigurations", expectedExceptions = UserFacingException.class,
            expectedExceptionsMessageRegExp = ".*not written as a list.*")
    public void testConfigurationHeldElsewhereIsRefused(String arguments) {
        apply(configured(arguments), "tools", List.of("x"), List.of());
    }

    @Test(expectedExceptions = UserFacingException.class, expectedExceptionsMessageRegExp = ".*has moved.*")
    public void testAPositionThatStartsNoDeclarationIsRefused() {
        String source = agent("tools = [p]");
        AgentListEditor.edit(source, source.indexOf("final") + 1, "tools", List.of("x"), List.of());
    }

    @Test
    public void testTheFirstDeclarationOfAFileIsFound() {
        Assert.assertEquals(apply(configured("tools = []"), "tools", List.of("x"), List.of()),
                configured("tools = [x]"));
    }

    private static ListConstructorExpressionNode list(String source) {
        return (ListConstructorExpressionNode) NodeParser.parseExpression(source);
    }

    private static final String COMMENTED = "[\n    greet, // first\n    shout // note\n]";

    @Test
    public void testListWithoutCommentsIsWrittenFromItsEntries() {
        Assert.assertTrue(AgentListEditor.withEntries(list("[greet, shout]"), List.of("greet")).isEmpty());
    }

    @Test
    public void testSavingTheAgentKeepsTheComments() {
        Assert.assertEquals(AgentListEditor.withEntries(list(COMMENTED), List.of("greet", "shout")).orElseThrow(),
                COMMENTED);
        Assert.assertEquals(
                AgentListEditor.withEntries(list(COMMENTED), List.of("greet", "shout", "whisper")).orElseThrow(),
                "[\n    greet, // first\n    shout, // note\n    whisper\n]");
        Assert.assertEquals(AgentListEditor.withEntries(list(COMMENTED), List.of("shout")).orElseThrow(),
                "[\n    shout // note\n]");
        Assert.assertEquals(AgentListEditor.withEntries(list(COMMENTED), List.of("greet", "yell")).orElseThrow(),
                "[\n    greet, // first\n    yell // note\n]");
    }

    @Test
    public void testReorderedEntriesAreWrittenFromTheEntries() {
        Assert.assertTrue(AgentListEditor.withEntries(list(COMMENTED), List.of("shout", "greet")).isEmpty());
    }

    @Test
    public void testClassToolListKnowsAnEntryWithAComment() {
        ModulePartNode root = SyntaxTree.from(TextDocuments.from("class C {\n    function init() returns error? {\n"
                + "        self.agent = check new (tools = [\n            self.p // note\n        ]);\n    }\n}\n"))
                .rootNode();

        Assert.assertTrue(ClassMemberManager.wireToolIntoList((ClassDefinitionNode) root.members().get(0), "p")
                .isEmpty());
    }
}
