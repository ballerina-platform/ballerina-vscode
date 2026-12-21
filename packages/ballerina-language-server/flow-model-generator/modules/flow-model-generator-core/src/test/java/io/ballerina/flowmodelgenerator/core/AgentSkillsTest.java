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

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.NodeParser;
import io.ballerina.flowmodelgenerator.core.AgentSkills.Kind;
import io.ballerina.flowmodelgenerator.core.AgentSkills.SkillData;
import org.testng.Assert;
import org.testng.annotations.DataProvider;
import org.testng.annotations.Test;

import java.util.List;

/**
 * Tests how the agent's {@code skills} list is read into the entries the designer draws and edits, without a
 * semantic model. {@link AgentSkillsSemanticTest} covers what needs one.
 *
 * @since 1.9.0
 */
public class AgentSkillsTest {

    private static List<SkillData> read(String list) {
        ExpressionNode expression = NodeParser.parseExpression(list);
        return AgentSkills.read(expression, null);
    }

    @DataProvider
    public Object[][] entries() {
        return new Object[][]{
                // entry, kind, path, name, readOnly
                {"{resourcePath: \"hr/hrAgent/skills/leave\"}", Kind.PACKAGED_SKILL_SOURCE, "hr/hrAgent/skills/leave",
                        null, false},
                {"{ 'resourcePath : \"hr/hrAgent/skills\" }", Kind.PACKAGED_SKILL_SOURCE, "hr/hrAgent/skills", null,
                        false},
                {"{path: \"./skills/onboarding\"}", Kind.LOCAL_SKILL_SOURCE, "./skills/onboarding", null, false},
                {"{name: \"tone\", description: \"Be brief\", instructions: \"Say hi\"}", Kind.INLINE_SKILL, null,
                        "tone", false},
                // Without a semantic model, a variable is drawn as a folder: the case that opens and removes safely.
                {"sharedSkills", Kind.LOCAL_SKILL_SOURCE, null, "sharedSkills", false},
                {"config:policySkills", Kind.LOCAL_SKILL_SOURCE, null, "policySkills", false},
                {"self.skill", Kind.LOCAL_SKILL_SOURCE, null, "skill", false},
                // Entries the reader can't classify are shown as written, never dropped.
                {"...moreSkills", Kind.EXPRESSION, null, "moreSkills", true},
                {"... [{path: \"./a\"}]", Kind.EXPRESSION, null, "[{path: \"./a\"}]", true},
                {"loadSkills()", Kind.EXPRESSION, null, "loadSkills()", true},
                {"check getSkill({path: \"/opt/skills\"})", Kind.EXPRESSION, null, "getSkill({path: \"/opt/skills\"})",
                        true},
                {"cond ? a : b", Kind.EXPRESSION, null, "cond ? a : b", true},
                // Escapes in a path are decoded to the folder they name.
                {"{path: \"C:\\\\skills\\\\hr\"}", Kind.LOCAL_SKILL_SOURCE, "C:\\skills\\hr", null, false},
                {"{path: \"./say \\\"hi\\\"\"}", Kind.LOCAL_SKILL_SOURCE, "./say \"hi\"", null, false},
                {"{path: \"./a\\tb\\nc\\rd\"}", Kind.LOCAL_SKILL_SOURCE, "./a\tb\nc\rd", null, false},
                {"{resourcePath: \"p/\\u{61}gent/\\u{1F600}\"}", Kind.PACKAGED_SKILL_SOURCE, "p/agent/\uD83D\uDE00",
                        null, false},
                {"{name: \"t\\u{6F}ne\", description: \"d\", instructions: \"i\"}", Kind.INLINE_SKILL, null, "tone",
                        false},
                // A reference with no semantic model to resolve it: named by the reference, still editable.
                {"{path: SKILLS_DIR}", Kind.LOCAL_SKILL_SOURCE, null, "SKILLS_DIR", false},
                {"{resourcePath: config:SKILLS}", Kind.PACKAGED_SKILL_SOURCE, null, "config:SKILLS", false},
                // A path built at run time: the designer can't know the folder.
                {"{path: string `./skills/${team}`}", Kind.LOCAL_SKILL_SOURCE, null, "string `./skills/${team}`",
                        true},
                {"{path: base + \"/hr\"}", Kind.LOCAL_SKILL_SOURCE, null, "base + \"/hr\"", true},
                {"{resourcePath: skillPath()}", Kind.PACKAGED_SKILL_SOURCE, null, "skillPath()", true},
        };
    }

    @Test(dataProvider = "entries")
    public void readsEachEntryWithItsKindAndSource(String entry, Kind kind, String path, String name,
                                                   boolean readOnly) {
        List<SkillData> skills = read("[" + entry + "]");
        Assert.assertEquals(skills.size(), 1);
        SkillData skill = skills.get(0);
        Assert.assertEquals(skill.kind(), kind);
        Assert.assertEquals(skill.path(), path);
        Assert.assertEquals(skill.name(), name);
        Assert.assertEquals(skill.isReadOnly(), readOnly);
        // The source is what the designer removes by, so it must be the entry exactly as written.
        Assert.assertEquals(skill.source(), entry);
    }

    @DataProvider
    public Object[][] nonListValues() {
        return new Object[][]{
                {"mySkills"},
                {"config:skills"},
                {"loadSkills()"},
                {"check loadSkills()"},
                {"from var s in all where s.enabled select s"},
                {"cond ? a : b"},
        };
    }

    @Test(dataProvider = "nonListValues")
    public void readsAValueThatIsNotAListAsOneReadOnlyExpression(String value) {
        ExpressionNode expression = NodeParser.parseExpression(value);
        Assert.assertTrue(AgentSkills.isReadOnly(expression));
        List<SkillData> skills = AgentSkills.read(expression, null);
        Assert.assertEquals(skills, List.of(new SkillData(Kind.EXPRESSION, null, value, value, true)));
    }

    @Test
    public void aListIsNotReadOnly() {
        Assert.assertFalse(AgentSkills.isReadOnly(NodeParser.parseExpression("[]")));
        Assert.assertFalse(AgentSkills.isReadOnly(NodeParser.parseExpression("[...more]")));
        Assert.assertFalse(AgentSkills.isReadOnly(null));
    }

    @Test
    public void keepsTheOrderOfTheList() {
        List<SkillData> skills = read("[{path: \"./a\"}, sharedSkills, ...more, load(), {resourcePath: \"p/a/b\"}]");
        Assert.assertEquals(skills.stream().map(SkillData::source).toList(),
                List.of("{path: \"./a\"}", "sharedSkills", "...more", "load()", "{resourcePath: \"p/a/b\"}"));
    }

    @Test
    public void readsNothingFromAnEmptyOrMissingList() {
        Assert.assertTrue(read("[]").isEmpty());
        Assert.assertTrue(AgentSkills.read(null, null).isEmpty());
    }

    @DataProvider
    public Object[][] escapes() {
        return new Object[][]{
                {"plain", "plain"},
                {"a\\\\b", "a\\b"},
                {"\\\"q\\\"", "\"q\""},
                {"\\t\\n\\r", "\t\n\r"},
                {"\\u{41}\\u{0042}", "AB"},
                {"\\u{1F600}", "\uD83D\uDE00"},
                // Malformed escapes are kept as written rather than guessed at.
                {"\\u{}", "\\u{}"},
                {"\\u{ZZ}", "\\u{ZZ}"},
                {"\\u{110000}", "\\u{110000}"},
                {"\\u41", "\\u41"},
                {"\\x", "\\x"},
                {"end\\", "end\\"},
        };
    }

    @Test(dataProvider = "escapes")
    public void decodesBallerinaStringEscapes(String body, String expected) {
        Assert.assertEquals(AgentSkills.unescape(body), expected);
    }

    @Test
    public void serializesReadOnlyOnlyWhenSet() {
        Gson gson = new Gson();
        JsonObject editable = gson.toJsonTree(new SkillData(Kind.LOCAL_SKILL_SOURCE, "./a", null, "{path: \"./a\"}"))
                .getAsJsonObject();
        Assert.assertFalse(editable.has("readOnly"), editable.toString());
        Assert.assertFalse(gson.toJsonTree(new SkillData(Kind.LOCAL_SKILL_SOURCE, "./a", null, "s", false))
                .getAsJsonObject().has("readOnly"));

        JsonObject expression = gson.toJsonTree(read("[...more]").get(0)).getAsJsonObject();
        Assert.assertEquals(expression.toString(),
                "{\"kind\":\"EXPRESSION\",\"name\":\"more\",\"source\":\"...more\",\"readOnly\":true}");
    }

    @DataProvider
    public Object[][] aiVersions() {
        return new Object[][]{
                {"1.19.0", true},
                {"1.19.1", true},
                {"1.20.0", true},
                {"2.0.0", true},
                {"1.18.1", false},
                {"1.17.0", false},
                {"1.9.0", false},
                {"", false},
                {null, false},
                {"not-a-version", false}
        };
    }

    @Test(dataProvider = "aiVersions")
    public void offersSkillsFromAi1190(String version, boolean supported) {
        Assert.assertEquals(AgentSkills.isAtLeast(version, AgentSkills.MINIMUM_AI_VERSION), supported);
    }
}
