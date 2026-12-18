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

package io.ballerina.designmodelgenerator.extension;

import io.ballerina.artifactsgenerator.Artifact;
import io.ballerina.artifactsgenerator.ArtifactsCache;
import io.ballerina.artifactsgenerator.ArtifactsGenerator;
import io.ballerina.compiler.api.SemanticModel;
import io.ballerina.modelgenerator.commons.PackageUtil;
import io.ballerina.projects.BuildOptions;
import io.ballerina.projects.Document;
import io.ballerina.projects.Module;
import io.ballerina.projects.Project;
import io.ballerina.projects.directory.BuildProject;
import org.testng.Assert;
import org.testng.annotations.BeforeClass;
import org.testng.annotations.Test;

import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

/**
 * Artifacts of a document in the project's {@code generated} directory carry the document's path relative to the
 * project root, since the compiler reports the document by its file name alone.
 *
 * @since 6.0.2
 */
public class GeneratedDirectoryArtifactsTest {

    private static final Path PROJECT = Path.of("src", "test", "resources", "artifacts", "source", "generated_dir")
            .toAbsolutePath();
    private static final String GENERATED_FILE = "foo.bal";
    private static final String GENERATED_PATH = "generated/foo.bal";
    private static final String ENTRY_POINTS = "Entry Points";
    private static final String LISTENERS = "Listeners";
    private static final String FUNCTIONS = "Functions";
    private static final String ADDITIONS = "additions";
    private static final String UPDATES = "updates";
    private static final String EDITED_SERVICE = """
            import ballerina/http;

            listener http:Listener httpDefaultListener2 = http:getDefaultListener();

            service / on httpDefaultListener2 {
                resource function get test() returns json|error {
                    return {};
                }

                resource function post test() returns json|error {
                    return {};
                }
            }
            """;

    @BeforeClass
    public void initCache() {
        if (ArtifactsCache.getInstance() == null) {
            ArtifactsCache.initialize();
        }
    }

    @Test(description = "Artifacts of a generated document carry its relative path; root artifacts carry none")
    public void testArtifactsCarryRelativePath() {
        Map<String, Map<String, Artifact>> artifacts = ArtifactsGenerator.artifacts(loadProject());

        Artifact service = single(artifacts.get(ENTRY_POINTS));
        Assert.assertEquals(service.location().fileName(), GENERATED_FILE);
        Assert.assertEquals(service.filePath(), GENERATED_PATH);
        Assert.assertFalse(service.children().isEmpty());
        service.children().values().forEach(child -> Assert.assertEquals(child.filePath(), GENERATED_PATH,
                "Child " + child.id() + " must carry the generated path"));

        Assert.assertEquals(single(artifacts.get(LISTENERS)).filePath(), GENERATED_PATH);
        Assert.assertNull(single(artifacts.get(FUNCTIONS)).filePath(),
                "An artifact at the project root needs no path beyond its file name");
    }

    @Test(description = "Project-wide changes carry the relative path of a generated document")
    public void testProjectChangesCarryRelativePath() {
        Map<String, Map<String, Map<String, Artifact>>> changes =
                ArtifactsGenerator.projectArtifactChanges(loadProject());

        Artifact service = single(changesOf(changes, ENTRY_POINTS));
        Assert.assertEquals(service.filePath(), GENERATED_PATH);
        Assert.assertNull(single(changesOf(changes, FUNCTIONS)).filePath());
    }

    @Test(description = "A change to a generated document carries its relative path, found through its module")
    public void testDocumentChangesCarryRelativePath() {
        Project project = loadProject();
        ArtifactsGenerator.artifacts(project);
        Document edited = document(project, GENERATED_FILE).modify().withContent(EDITED_SERVICE).apply();
        Module module = edited.module();

        Map<String, Map<String, Map<String, Artifact>>> changes = ArtifactsGenerator.artifactChanges(
                module.project().sourceRoot().toString(), edited.syntaxTree(), semanticModel(module), module);

        assertServiceChange(changes);
    }

    @Test(description = "Without the module, a file found only under the generated directory is resolved there")
    public void testDocumentChangesWithoutModuleCarryRelativePath() {
        Project project = loadProject();
        ArtifactsGenerator.artifacts(project);
        Document edited = document(project, GENERATED_FILE).modify().withContent(EDITED_SERVICE).apply();
        Module module = edited.module();

        Map<String, Map<String, Map<String, Artifact>>> changes = ArtifactsGenerator.artifactChanges(
                module.project().sourceRoot().toString(), edited.syntaxTree(), semanticModel(module));

        assertServiceChange(changes);
    }

    private static void assertServiceChange(Map<String, Map<String, Map<String, Artifact>>> changes) {
        Artifact service = single(changesOf(changes, ENTRY_POINTS));
        Assert.assertEquals(service.filePath(), GENERATED_PATH);
        Assert.assertEquals(service.children().size(), 2, "Children: " + service.children().keySet());
        service.children().values().forEach(child -> Assert.assertEquals(child.filePath(), GENERATED_PATH));
    }

    private static Map<String, Artifact> changesOf(Map<String, Map<String, Map<String, Artifact>>> changes,
                                                   String category) {
        Map<String, Map<String, Artifact>> categoryChanges = changes.get(category);
        Assert.assertNotNull(categoryChanges, "No changes for " + category + ": " + changes.keySet());
        Map<String, Artifact> changed = new HashMap<>();
        changed.putAll(categoryChanges.getOrDefault(ADDITIONS, Map.of()));
        changed.putAll(categoryChanges.getOrDefault(UPDATES, Map.of()));
        return changed;
    }

    private static SemanticModel semanticModel(Module module) {
        return PackageUtil.getCompilation(module.packageInstance()).getSemanticModel(module.moduleId());
    }

    private static Project loadProject() {
        return BuildProject.load(PROJECT, BuildOptions.builder().setOffline(true).build());
    }

    private static Document document(Project project, String fileName) {
        Module module = project.currentPackage().getDefaultModule();
        return module.documentIds().stream()
                .map(module::document)
                .filter(document -> document.name().equals(fileName))
                .findFirst()
                .orElseThrow();
    }

    private static Artifact single(Map<String, Artifact> artifacts) {
        Assert.assertNotNull(artifacts);
        Assert.assertEquals(artifacts.size(), 1, "Artifacts: " + artifacts.keySet());
        return artifacts.values().iterator().next();
    }
}
