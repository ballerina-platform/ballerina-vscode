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
import io.ballerina.compiler.syntax.tree.ExpressionNode;
import io.ballerina.compiler.syntax.tree.NamedArgumentNode;
import io.ballerina.compiler.syntax.tree.Node;
import io.ballerina.compiler.syntax.tree.NonTerminalNode;
import io.ballerina.flowmodelgenerator.core.AgentSkills.Kind;
import io.ballerina.flowmodelgenerator.core.AgentSkills.SkillData;
import io.ballerina.projects.BuildOptions;
import io.ballerina.projects.Document;
import io.ballerina.projects.Module;
import io.ballerina.projects.Project;
import io.ballerina.projects.directory.SingleFileProject;
import org.testng.Assert;
import org.testng.annotations.BeforeClass;
import org.testng.annotations.DataProvider;
import org.testng.annotations.Test;

import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Optional;

/**
 * Tests the parts of {@link AgentSkills} that need a semantic model: the version gate, which offers skills only when
 * the agent's module defines {@code SkillSource}, and how variables and constant paths in the {@code skills} list are
 * read. The fixtures stand in for the ai module: each defines an {@code Agent} class, with or without the skill types.
 *
 * @since 1.9.0
 */
public class AgentSkillsSemanticTest {

    private static final Path RES_DIR = Paths.get("src", "test", "resources", "ballerina", "agent_skills")
            .toAbsolutePath();

    private Loaded withSkills;
    private Loaded withoutSkills;

    private record Loaded(SemanticModel semanticModel, Document document) {
    }

    @BeforeClass
    public void setup() {
        withSkills = load("with_skills.bal");
        withoutSkills = load("without_skills.bal");
    }

    private static Loaded load(String file) {
        BuildOptions buildOptions = BuildOptions.builder().setOffline(true).build();
        Project project = SingleFileProject.load(RES_DIR.resolve(file), buildOptions);
        Module module = project.currentPackage().getDefaultModule();
        SemanticModel semanticModel = project.currentPackage().getCompilation().getSemanticModel(module.moduleId());
        Document document = module.document(module.documentIds().iterator().next());
        return new Loaded(semanticModel, document);
    }

    private static ClassSymbol agentClass(Loaded loaded) {
        for (Symbol symbol : loaded.semanticModel().moduleSymbols()) {
            if (symbol instanceof ClassSymbol classSymbol
                    && classSymbol.getName().filter("Agent"::equals).isPresent()) {
                return classSymbol;
            }
        }
        throw new AssertionError("The fixture has no Agent class");
    }

    private static Optional<ExpressionNode> skillsArgument(Node node) {
        if (node instanceof NamedArgumentNode named
                && named.argumentName().name().text().equals(AgentSkills.FIELD_SKILLS)) {
            return Optional.of(named.expression());
        }
        if (node instanceof NonTerminalNode nonTerminal) {
            for (Node child : nonTerminal.children()) {
                Optional<ExpressionNode> found = skillsArgument(child);
                if (found.isPresent()) {
                    return found;
                }
            }
        }
        return Optional.empty();
    }

    @Test
    public void supportsSkillsWhenTheAgentModuleDefinesSkillSource() {
        Assert.assertTrue(AgentSkills.isSupported(agentClass(withSkills)));
    }

    @Test
    public void doesNotSupportSkillsWithoutSkillSource() {
        Assert.assertFalse(AgentSkills.isSupported(agentClass(withoutSkills)));
        Assert.assertFalse(AgentSkills.isSupported(null));
    }

    @DataProvider
    public Object[][] entries() {
        return new Object[][]{
                // source, kind, path, name, readOnly
                {"packaged", Kind.PACKAGED_SKILL_SOURCE, null, "packaged", false},
                {"local", Kind.LOCAL_SKILL_SOURCE, null, "local", false},
                {"inline", Kind.INLINE_SKILL, null, "inline", false},
                {"frozen", Kind.INLINE_SKILL, null, "frozen", false},
                // A path held in a string constant resolves to the folder it names.
                {"{path: SKILLS_DIR}", Kind.LOCAL_SKILL_SOURCE, "./skills/hr", null, false},
                {"{resourcePath: SKILLS_DIR}", Kind.PACKAGED_SKILL_SOURCE, "./skills/hr", null, false},
                // A path held in a variable can change, so it is named by the variable instead.
                {"{path: dynamicDir}", Kind.LOCAL_SKILL_SOURCE, null, "dynamicDir", false},
                {"{path: string `${dynamicDir}/more`}", Kind.LOCAL_SKILL_SOURCE, null,
                        "string `${dynamicDir}/more`", true},
        };
    }

    @Test(dataProvider = "entries")
    public void readsEntriesWithTheSemanticModel(String source, Kind kind, String path, String name,
                                                 boolean readOnly) {
        ExpressionNode skills = skillsArgument(withSkills.document().syntaxTree().rootNode())
                .orElseThrow(() -> new AssertionError("The fixture's agent has no skills argument"));
        SkillData skill = AgentSkills.read(skills, withSkills.semanticModel()).stream()
                .filter(entry -> entry.source().equals(source))
                .findFirst()
                .orElseThrow(() -> new AssertionError("No entry was read for " + source));
        Assert.assertEquals(skill.kind(), kind);
        Assert.assertEquals(skill.path(), path);
        Assert.assertEquals(skill.name(), name);
        Assert.assertEquals(skill.isReadOnly(), readOnly);
    }

    @Test
    public void readsEveryEntryOfTheList() {
        ExpressionNode skills = skillsArgument(withSkills.document().syntaxTree().rootNode()).orElseThrow();
        Assert.assertEquals(AgentSkills.read(skills, withSkills.semanticModel()).size(), entries().length);
    }
}
