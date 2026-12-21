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

import io.ballerina.compiler.syntax.tree.SyntaxTree;
import io.ballerina.flowmodelgenerator.core.AgentSkills.Kind;
import io.ballerina.flowmodelgenerator.core.AgentSkillsEditor.NewEntry;
import io.ballerina.flowmodelgenerator.core.AgentSkillsEditor.RemovedEntry;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.LineRange;
import io.ballerina.tools.text.TextDocument;
import io.ballerina.tools.text.TextDocuments;
import org.eclipse.lsp4j.TextEdit;
import org.testng.Assert;
import org.testng.annotations.DataProvider;
import org.testng.annotations.Test;

import java.util.Comparator;
import java.util.List;

/**
 * Tests how the designer's skill edits change an agent's {@code skills} list through the syntax tree: comments and
 * formatting around the change are kept, and the result always parses.
 *
 * @since 1.9.0
 */
public class AgentSkillsEditorTest {

    private static final NewEntry FAQ = new NewEntry(Kind.PACKAGED_SKILL_SOURCE, "app/agent/skills/faq");
    private static final String FAQ_ENTRY = "{resourcePath: \"app/agent/skills/faq\"}";

    private static String agent(String args) {
        return "import ballerina/ai;\n\nfinal ai:Agent agent = check new (" + args + ");\n";
    }

    private static String apply(String source, String agentName, LineRange range, List<NewEntry> add,
                                RemovedEntry remove) {
        SyntaxTree tree = SyntaxTree.from(TextDocuments.from(source));
        List<TextEdit> edits = AgentSkillsEditor.edits(tree, agentName, range, add, remove);
        TextDocument document = tree.textDocument();
        StringBuilder result = new StringBuilder(source);
        // Applied from the end, so earlier offsets stay valid.
        edits.stream()
                .sorted(Comparator.comparingInt((TextEdit edit) -> offset(document, edit, true)).reversed())
                .forEach(edit -> result.replace(offset(document, edit, true), offset(document, edit, false),
                        edit.getNewText()));
        String edited = result.toString();
        Assert.assertFalse(SyntaxTree.from(TextDocuments.from(edited)).hasDiagnostics(),
                "The edited source doesn't parse:\n" + edited);
        return edited;
    }

    private static int offset(TextDocument document, TextEdit edit, boolean start) {
        org.eclipse.lsp4j.Position position = start ? edit.getRange().getStart() : edit.getRange().getEnd();
        return document.textPositionFrom(LinePosition.from(position.getLine(), position.getCharacter()));
    }

    private static String add(String source, NewEntry... entries) {
        return apply(source, "agent", null, List.of(entries), null);
    }

    private static String remove(String source, String path) {
        return apply(source, "agent", null, List.of(),
                new RemovedEntry(Kind.PACKAGED_SKILL_SOURCE, path, "{resourcePath: \"" + path + "\"}"));
    }

    // Review: adding after an entry whose line ends in a comment put the comma inside the comment.
    @Test
    public void addKeepsTheCommaOutOfAComment() {
        String source = agent("skills = [\n    {resourcePath: \"a\"} // leave policy\n]");
        Assert.assertEquals(add(source, FAQ),
                agent("skills = [\n    {resourcePath: \"a\"}, // leave policy\n    " + FAQ_ENTRY + "\n]"));
    }

    // Review: removing an entry after a line that ends in a comment did nothing.
    @Test
    public void removeAfterACommentedEntry() {
        String source = agent("skills = [\n    {resourcePath: \"a\"}, // first\n    {resourcePath: \"b\"}\n]");
        Assert.assertEquals(remove(source, "b"), agent("skills = [\n    {resourcePath: \"a\"} // first\n]"));
    }

    @Test
    public void removeTheFirstOfSeveralKeepsTheOthersAndTheirComments() {
        String source = agent("skills = [\n    {resourcePath: \"a\"}, // first\n    // the second\n"
                + "    {resourcePath: \"b\"}\n]");
        Assert.assertEquals(remove(source, "a"),
                agent("skills = [\n    // the second\n    {resourcePath: \"b\"}\n]"));
    }

    @Test
    public void removeFromTheMiddle() {
        String source = agent("skills = [\n    {resourcePath: \"a\"},\n    {resourcePath: \"b\"},\n"
                + "    {resourcePath: \"c\"}\n]");
        Assert.assertEquals(remove(source, "b"),
                agent("skills = [\n    {resourcePath: \"a\"},\n    {resourcePath: \"c\"}\n]"));
    }

    @Test
    public void removeOnOneLine() {
        Assert.assertEquals(remove(agent("skills = [{resourcePath: \"a\"}, {resourcePath: \"b\"}]"), "b"),
                agent("skills = [{resourcePath: \"a\"}]"));
        Assert.assertEquals(remove(agent("skills = [{resourcePath: \"a\"}, {resourcePath: \"b\"}]"), "a"),
                agent("skills = [{resourcePath: \"b\"}]"));
    }

    @Test
    public void removeTheOnlyEntryLeavesAnEmptyList() {
        Assert.assertEquals(remove(agent("skills = [\n    {resourcePath: \"a\"}\n]"), "a"), agent("skills = []"));
    }

    @Test
    public void removeTheOnlyEntryKeepsACommentInTheList() {
        String source = agent("skills = [\n    // keep me\n    {resourcePath: \"a\"}\n]");
        Assert.assertTrue(remove(source, "a").contains("// keep me"));
    }

    @Test
    public void removeMatchesSpacingAndAnEntryNamedByAConstant() {
        Assert.assertEquals(remove(agent("skills = [{ resourcePath : \"a\" }, {resourcePath: \"b\"}]"), "a"),
                agent("skills = [{resourcePath: \"b\"}]"));
        String source = "import ballerina/ai;\n\nconst DIR = \"a\";\n\n"
                + "final ai:Agent agent = check new (skills = [{resourcePath: DIR}, {resourcePath: \"b\"}]);\n";
        String edited = apply(source, "agent", null, List.of(),
                new RemovedEntry(Kind.PACKAGED_SKILL_SOURCE, "a", "{resourcePath:   DIR}"));
        Assert.assertTrue(edited.contains("skills = [{resourcePath: \"b\"}]"), edited);
    }

    @Test(expectedExceptions = IllegalStateException.class, expectedExceptionsMessageRegExp = ".*no longer in.*")
    public void removeAnEntryThatIsGone() {
        remove(agent("skills = [{resourcePath: \"a\"}]"), "b");
    }

    @Test
    public void addToAnEmptyList() {
        Assert.assertEquals(add(agent("skills = []"), FAQ), agent("skills = [" + FAQ_ENTRY + "]"));
    }

    @Test
    public void addOnOneLine() {
        Assert.assertEquals(add(agent("skills = [{resourcePath: \"a\"}]"), FAQ),
                agent("skills = [{resourcePath: \"a\"}, " + FAQ_ENTRY + "]"));
    }

    @Test
    public void addSeveralOnePerLine() {
        String source = agent("skills = [\n    {resourcePath: \"a\"}\n]");
        Assert.assertEquals(add(source, FAQ, new NewEntry(Kind.LOCAL_SKILL_SOURCE, "./skills/tone")),
                agent("skills = [\n    {resourcePath: \"a\"},\n    " + FAQ_ENTRY
                        + ",\n    {path: \"./skills/tone\"}\n]"));
    }

    @Test
    public void addSkipsFoldersTheAgentHas() {
        String source = agent("skills = [" + FAQ_ENTRY + "]");
        SyntaxTree tree = SyntaxTree.from(TextDocuments.from(source));
        Assert.assertTrue(AgentSkillsEditor.edits(tree, "agent", null, List.of(FAQ, FAQ), null).isEmpty());
        Assert.assertEquals(add(agent("skills = []"), FAQ, FAQ), agent("skills = [" + FAQ_ENTRY + "]"));
    }

    @Test
    public void addTheSkillsArgument() {
        Assert.assertEquals(add(agent("tools = []"), FAQ), agent("tools = [], skills = [" + FAQ_ENTRY + "]"));
        Assert.assertEquals(add(agent(""), FAQ), agent("skills = [" + FAQ_ENTRY + "]"));
        Assert.assertEquals(add(agent("\n    tools = [] // none yet\n"), FAQ),
                agent("\n    tools = [], // none yet\n    skills = [" + FAQ_ENTRY + "]\n"));
    }

    @Test
    public void addEscapesThePath() {
        String edited = add(agent("skills = []"), new NewEntry(Kind.LOCAL_SKILL_SOURCE, "C:\\skills\\\"q\""));
        Assert.assertTrue(edited.contains("{path: \"C:\\\\skills\\\\\\\"q\\\"\"}"), edited);
    }

    // Moved from the extension, which wrote the entries before the LS did.
    @DataProvider
    public Object[][] paths() {
        return new Object[][]{{"hr/hrAgent/skills/leave"}, {"C:\\skills\\leave policy"}, {"say \"hi\""},
                {"line\nbreak\ttab\rreturn"}, {"\u0000\u0001\u001f\u007f"}, {"\u2028\u2029"},
                {"ünïcode/技能/😀"}, {"${notInterpolated}"}, {""}};
    }

    @Test(dataProvider = "paths")
    public void writesAPathAsABallerinaStringThatReadsBackTheSame(String path) {
        String literal = AgentSkillsEditor.stringLiteral(path);
        Assert.assertEquals(AgentSkills.unescape(literal.substring(1, literal.length() - 1)), path);
        Assert.assertFalse(literal.matches("(?s).*\\\\u[0-9a-fA-F]{4}.*"), "JSON's \\uXXXX escape: " + literal);
        Assert.assertFalse(literal.substring(1, literal.length() - 1).chars().anyMatch(ch -> ch < 0x20),
                "A control character as written: " + literal);
    }

    @Test
    public void writesAControlCharacterAsACodePoint() {
        Assert.assertEquals(AgentSkillsEditor.stringLiteral("\u0001"), "\"\\u{1}\"");
    }

    @Test
    public void editsTheAgentOfAClass() {
        String source = "import ballerina/ai;\n\nisolated class Helper {\n    private final ai:Agent agent;\n\n"
                + "    function init() returns error? {\n        self.agent = check new (skills = []);\n    }\n}\n";
        String edited = apply(source, "self.agent", null, List.of(FAQ), null);
        Assert.assertTrue(edited.contains("self.agent = check new (skills = [" + FAQ_ENTRY + "]);"), edited);
    }

    @Test
    public void editsAnAgentBuiltWithAnExplicitNew() {
        String source = "import ballerina/ai;\n\nfinal ai:Agent agent = check new ai:Agent(skills = []);\n";
        Assert.assertTrue(add(source, FAQ).contains("new ai:Agent(skills = [" + FAQ_ENTRY + "])"));
    }

    @Test
    public void findsTheAgentByNameWhenItsRangeIsOutOfDate() {
        String source = "import ballerina/ai;\n\nfinal ai:Agent other = check new (skills = []);\n\n"
                + "final ai:Agent agent = check new (skills = []);\n";
        LineRange stale = LineRange.from("agents.bal", LinePosition.from(2, 0), LinePosition.from(2, 40));
        String edited = apply(source, "agent", stale, List.of(FAQ), null);
        Assert.assertTrue(edited.contains("other = check new (skills = []);"), edited);
        Assert.assertTrue(edited.contains("agent = check new (skills = [" + FAQ_ENTRY + "]);"), edited);
    }

    @Test
    public void picksTheAgentAtItsRangeWhenTwoShareAName() {
        String source = "import ballerina/ai;\n\nfunction a() returns error? {\n"
                + "    ai:Agent agent = check new (skills = []);\n}\n\nfunction b() returns error? {\n"
                + "    ai:Agent agent = check new (skills = []);\n}\n";
        LineRange second = LineRange.from("agents.bal", LinePosition.from(7, 4), LinePosition.from(7, 45));
        String edited = apply(source, "agent", second, List.of(FAQ), null);
        Assert.assertEquals(edited.indexOf(FAQ_ENTRY), edited.lastIndexOf(FAQ_ENTRY));
        Assert.assertTrue(edited.indexOf(FAQ_ENTRY) > edited.indexOf("function b()"), edited);
    }

    @Test(expectedExceptions = IllegalStateException.class, expectedExceptionsMessageRegExp = ".*More than one.*")
    public void refusesTwoAgentsWithTheSameNameAndNoRange() {
        String source = "import ballerina/ai;\n\nfunction a() returns error? {\n"
                + "    ai:Agent agent = check new (skills = []);\n}\n\nfunction b() returns error? {\n"
                + "    ai:Agent agent = check new (skills = []);\n}\n";
        apply(source, "agent", null, List.of(FAQ), null);
    }

    @Test(expectedExceptions = IllegalStateException.class, expectedExceptionsMessageRegExp = ".*Couldn't find.*")
    public void refusesAnAgentThatIsGone() {
        apply(agent("skills = []"), "missing", null, List.of(FAQ), null);
    }

    @Test(expectedExceptions = IllegalStateException.class, expectedExceptionsMessageRegExp = ".*set in code.*")
    public void neverRewritesSkillsSetFromAVariable() {
        add(agent("skills = mySkills"), FAQ);
    }

    @Test(expectedExceptions = IllegalStateException.class, expectedExceptionsMessageRegExp = ".*set in code.*")
    public void neverRemovesFromSkillsSetFromAVariable() {
        remove(agent("skills = mySkills"), "a");
    }

    @Test
    public void reportsWhereTheAgentIsAfterTheEdit() {
        String source = "import ballerina/ai;\n\nfinal ai:Agent agent = check new (skills = [\n"
                + "    {resourcePath: \"a\"} // leave policy\n]);\n\nfunction f() {\n}\n";
        SyntaxTree tree = SyntaxTree.from(TextDocuments.from(source));
        AgentSkillsEditor.Result result = AgentSkillsEditor.edit(tree, "agent", null, List.of(FAQ), null);
        Assert.assertEquals(result.agentRange().startLine(), LinePosition.from(2, 0));
        Assert.assertEquals(result.agentRange().endLine(), LinePosition.from(5, 3));
        result = AgentSkillsEditor.edit(SyntaxTree.from(TextDocuments.from(agent("skills = [{resourcePath: \"a\"}]"))),
                "agent", null, List.of(), new RemovedEntry(Kind.PACKAGED_SKILL_SOURCE, "a", null));
        Assert.assertEquals(result.agentRange().endLine(), LinePosition.from(2, 47));
    }

    @Test
    public void namesAClassAgentWithOrWithoutSelf() {
        String source = "import ballerina/ai;\n\nisolated class Helper {\n    private final ai:Agent agent;\n\n"
                + "    function init() returns error? {\n        self.agent = check new (skills = []);\n    }\n}\n";
        Assert.assertTrue(apply(source, "agent", null, List.of(FAQ), null).contains(FAQ_ENTRY));
    }

    // Review: an agent configured with a record takes its skills in the record; skills = beside it doesn't compile.
    @Test
    public void addsToTheSkillsOfAConfigRecord() {
        Assert.assertEquals(add(agent("{model: m, skills: [{resourcePath: \"a\"}]}"), FAQ),
                agent("{model: m, skills: [{resourcePath: \"a\"}, " + FAQ_ENTRY + "]}"));
        Assert.assertEquals(add(agent("{model: m, \"skills\": []}"), FAQ),
                agent("{model: m, \"skills\": [" + FAQ_ENTRY + "]}"));
    }

    @Test
    public void addsTheSkillsFieldToAConfigRecord() {
        Assert.assertEquals(add(agent("{model: m}"), FAQ), agent("{model: m, skills: [" + FAQ_ENTRY + "]}"));
        Assert.assertEquals(add(agent("{}"), FAQ), agent("{skills: [" + FAQ_ENTRY + "]}"));
        Assert.assertEquals(add(agent("{\n    model: m // the default\n}"), FAQ),
                agent("{\n    model: m, // the default\n    skills: [" + FAQ_ENTRY + "]\n}"));
    }

    @Test
    public void removesFromTheSkillsOfAConfigRecord() {
        Assert.assertEquals(remove(agent("{model: m, skills: [{resourcePath: \"a\"}, {resourcePath: \"b\"}]}"), "a"),
                agent("{model: m, skills: [{resourcePath: \"b\"}]}"));
    }

    @Test(expectedExceptions = IllegalStateException.class, expectedExceptionsMessageRegExp = ".*set in code.*")
    public void neverRewritesSkillsOfAConfigRecordSetFromAVariable() {
        add(agent("{model: m, skills: mySkills}"), FAQ);
    }

    @Test(expectedExceptions = IllegalStateException.class, expectedExceptionsMessageRegExp = ".*configured in code.*")
    public void refusesAnAgentConfiguredByAVariable() {
        add(agent("config"), FAQ);
    }

    @Test(expectedExceptions = IllegalStateException.class, expectedExceptionsMessageRegExp = ".*spreads another.*")
    public void refusesAConfigRecordThatSpreadsAnother() {
        add(agent("{...base, model: m}"), FAQ);
    }

    @Test(expectedExceptions = IllegalArgumentException.class)
    public void refusesAnEntryWithoutAFolder() {
        add(agent("skills = []"), new NewEntry(Kind.INLINE_SKILL, "x"));
    }
}
