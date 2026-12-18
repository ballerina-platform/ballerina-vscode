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

import io.ballerina.flowmodelgenerator.core.AgentSkills.Kind;
import io.ballerina.flowmodelgenerator.core.AgentSkills.SkillData;
import org.testng.Assert;
import org.testng.annotations.DataProvider;
import org.testng.annotations.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Tests {@link AiUtils#parseSkillsMetadata(Object)}, which reads the {@code skills} that the ai compiler plugin writes
 * into a typed agent class's {@code @display{agentMetadata}}.
 *
 * @since 1.9.0
 */
public class AiUtilsParseSkillsMetadataTest {

    private static Map<String, Object> entry(Object kind, Object path, Object name) {
        Map<String, Object> entry = new HashMap<>();
        if (kind != null) {
            entry.put("kind", kind);
        }
        if (path != null) {
            entry.put("path", path);
        }
        if (name != null) {
            entry.put("name", name);
        }
        return entry;
    }

    @DataProvider
    public Object[][] entries() {
        return new Object[][]{
                {entry("PACKAGED_SKILL_SOURCE", "hr/agent/skills", null),
                        new SkillData(Kind.PACKAGED_SKILL_SOURCE, "hr/agent/skills", null, null)},
                {entry("LOCAL_SKILL_SOURCE", "./skills/hr", null),
                        new SkillData(Kind.LOCAL_SKILL_SOURCE, "./skills/hr", null, null)},
                {entry("INLINE_SKILL", null, "tone"), new SkillData(Kind.INLINE_SKILL, null, "tone", null)},
                // A blank value says nothing.
                {entry("INLINE_SKILL", null, "  "), new SkillData(Kind.INLINE_SKILL, null, null, null)},
                // A kind this designer doesn't know, as from a newer ai module, is still shown, read-only.
                {entry("REMOTE_SKILL_SOURCE", "https://skills", null),
                        new SkillData(Kind.EXPRESSION, null, "https://skills", null, true)},
                {entry("REMOTE_SKILL_SOURCE", "https://skills", "remote"),
                        new SkillData(Kind.EXPRESSION, null, "remote", null, true)},
                {entry("REMOTE_SKILL_SOURCE", null, null),
                        new SkillData(Kind.EXPRESSION, null, "REMOTE_SKILL_SOURCE", null, true)},
                // EXPRESSION is the designer's own kind, not one the plugin writes: read like any unknown kind.
                {entry("EXPRESSION", null, "x"), new SkillData(Kind.EXPRESSION, null, "x", null, true)},
                {entry(null, "./skills/hr", null), new SkillData(Kind.EXPRESSION, null, "./skills/hr", null, true)},
        };
    }

    @Test(dataProvider = "entries")
    public void readsEachEntry(Map<String, Object> entry, SkillData expected) {
        Assert.assertEquals(AiUtils.parseSkillsMetadata(List.of(entry)), List.of(expected));
    }

    @Test
    public void skipsEntriesWithNothingToShow() {
        List<Object> skills = List.of("PACKAGED_SKILL_SOURCE", 3, List.of(), entry(null, null, null),
                entry(null, " ", ""), entry("LOCAL_SKILL_SOURCE", "./kept", null));
        Assert.assertEquals(AiUtils.parseSkillsMetadata(skills),
                List.of(new SkillData(Kind.LOCAL_SKILL_SOURCE, "./kept", null, null)));
    }

    @Test
    public void keepsTheOrderOfTheMetadata() {
        List<SkillData> skills = AiUtils.parseSkillsMetadata(List.of(entry("INLINE_SKILL", null, "a"),
                entry("UNKNOWN", null, "b"), entry("LOCAL_SKILL_SOURCE", "./c", null)));
        Assert.assertEquals(skills.stream().map(skill -> skill.name() != null ? skill.name() : skill.path()).toList(),
                List.of("a", "b", "./c"));
    }

    @Test
    public void saysNothingOfSkillsWhenTheMetadataHasNoList() {
        Assert.assertNull(AiUtils.parseSkillsMetadata(null));
        Assert.assertNull(AiUtils.parseSkillsMetadata("skills"));
        Assert.assertNull(AiUtils.parseSkillsMetadata(Map.of("kind", "INLINE_SKILL")));
        Assert.assertEquals(AiUtils.parseSkillsMetadata(List.of()), List.of());
    }
}
