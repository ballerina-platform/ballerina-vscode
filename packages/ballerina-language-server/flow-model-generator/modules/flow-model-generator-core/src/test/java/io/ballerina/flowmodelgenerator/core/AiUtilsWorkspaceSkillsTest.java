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

import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.compiler.api.symbols.ClassSymbol;
import io.ballerina.compiler.api.symbols.Symbol;
import io.ballerina.flowmodelgenerator.core.AgentSkills.Kind;
import io.ballerina.flowmodelgenerator.core.AgentSkills.SkillData;
import io.ballerina.projects.BuildOptions;
import io.ballerina.projects.Module;
import io.ballerina.projects.Project;
import io.ballerina.projects.directory.SingleFileProject;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;

/**
 * Tests how the skills of a project's own agent class are read from its source. The compiler plugin records them in
 * {@code @display{agentMetadata}} only when it compiles the class, so a class in the project has none, and its
 * instances must show the skills of the {@code ai:Agent} built in its {@code init} method, as they show its tools.
 *
 * @since 1.9.0
 */
public class AiUtilsWorkspaceSkillsTest {

    private static final Path RES_DIR = Paths.get("src", "test", "resources", "ballerina", "agent_skills")
            .toAbsolutePath();

    private record Loaded(Project project, SemanticModel semanticModel) {
    }

    private static Loaded load(String file) {
        BuildOptions buildOptions = BuildOptions.builder().setOffline(true).build();
        Project project = SingleFileProject.load(RES_DIR.resolve(file), buildOptions);
        Module module = project.currentPackage().getDefaultModule();
        return new Loaded(project, project.currentPackage().getCompilation().getSemanticModel(module.moduleId()));
    }

    private static List<SkillData> skillsOf(String file, String className) {
        Loaded loaded = load(file);
        for (Symbol symbol : loaded.semanticModel().moduleSymbols()) {
            if (symbol instanceof ClassSymbol classSymbol
                    && classSymbol.getName().filter(className::equals).isPresent()) {
                return AiUtils.workspaceSkills(classSymbol, loaded.project());
            }
        }
        throw new AssertionError("No class " + className + " in " + file);
    }

    @Test
    public void readsTheSkillsOfTheAgentBuiltInInit() {
        List<SkillData> skills = skillsOf("agent_classes_with_skills.bal", "HrAgent");
        Assert.assertNotNull(skills);
        Assert.assertEquals(skills.size(), 2);
        Assert.assertEquals(skills.get(0).kind(), Kind.PACKAGED_SKILL_SOURCE);
        Assert.assertEquals(skills.get(0).path(), "hr/HrAgent/skills/leave");
        Assert.assertEquals(skills.get(1).kind(), Kind.LOCAL_SKILL_SOURCE);
        Assert.assertEquals(skills.get(1).path(), "./skills/tone");
    }

    @Test
    public void readsTheSkillsOfTheRecordTheAgentIsConfiguredWith() {
        List<SkillData> skills = skillsOf("agent_classes_with_skills.bal", "RecordAgent");
        Assert.assertNotNull(skills);
        Assert.assertEquals(skills.size(), 1);
        Assert.assertEquals(skills.get(0).path(), "hr/RecordAgent/skills/forms");
    }

    @Test
    public void readsTheAgentBuiltWithoutCheck() {
        List<SkillData> skills = skillsOf("agent_classes_with_skills.bal", "UncheckedAgent");
        Assert.assertNotNull(skills);
        Assert.assertEquals(skills.size(), 1);
        Assert.assertEquals(skills.get(0).path(), "./skills/unchecked");
    }

    @Test
    public void givesAnEmptyListForAnAgentWithoutSkills() {
        Assert.assertEquals(skillsOf("agent_classes_with_skills.bal", "PlainAgent"), List.of());
    }

    @Test
    public void givesSkillsSetByAVariableAsOneReadOnlyExpression() {
        List<SkillData> skills = skillsOf("agent_classes_with_skills.bal", "SharedAgent");
        Assert.assertNotNull(skills);
        Assert.assertEquals(skills.size(), 1);
        Assert.assertEquals(skills.get(0).kind(), Kind.EXPRESSION);
        Assert.assertEquals(skills.get(0).source(), "sharedSkills");
        Assert.assertTrue(skills.get(0).isReadOnly());
    }

    @Test
    public void givesNoneForAClassWithoutAnAgentInInit() {
        Assert.assertNull(skillsOf("agent_classes_with_skills.bal", "NoAgent"));
    }

    @Test
    public void givesNoneWhenTheAiModuleHasNoSkills() {
        Assert.assertNull(skillsOf("agent_classes_without_skills.bal", "OldAgent"));
    }
}
