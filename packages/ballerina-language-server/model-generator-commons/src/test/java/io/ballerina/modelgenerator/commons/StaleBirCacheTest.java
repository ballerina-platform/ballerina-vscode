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

package io.ballerina.modelgenerator.commons;

import io.ballerina.projects.BuildOptions;
import io.ballerina.projects.Package;
import io.ballerina.projects.PackageCompilation;
import io.ballerina.projects.Project;
import io.ballerina.projects.ProjectEnvironmentBuilder;
import io.ballerina.projects.ProjectKind;
import io.ballerina.projects.bala.BalaProject;
import io.ballerina.projects.util.ProjectConstants;
import io.ballerina.projects.util.ProjectUtils;
import org.ballerinalang.compiler.BLangCompilerException;
import org.mockito.MockedStatic;
import org.mockito.Mockito;
import org.testng.Assert;
import org.testng.annotations.AfterClass;
import org.testng.annotations.Test;
import org.wso2.ballerinalang.util.RepoUtils;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Tests that {@link PackageUtil#compileBala} clears only the cache of the module whose BIR failed to load, and only
 * for BALA projects.
 */
public class StaleBirCacheTest {

    private static final String ORG = "stalebircachetest";
    private static final String ESCAPED_DIR = ORG + "-escape";
    private static final Project PROJECT = Mockito.mock(Project.class, Mockito.RETURNS_DEEP_STUBS);

    private final Path orgCache = RepoUtils.createAndGetHomeReposPath()
            .resolve(ProjectConstants.REPOSITORIES_DIR).resolve(ProjectConstants.CENTRAL_REPOSITORY_CACHE_NAME)
            .resolve(ProjectConstants.CACHES_DIR_NAME + "-" + RepoUtils.getBallerinaShortVersion()).resolve(ORG);

    @AfterClass(alwaysRun = true)
    public void tearDown() {
        ProjectUtils.deleteDirectory(orgCache);
        ProjectUtils.deleteDirectory(orgCache.resolveSibling(ESCAPED_DIR));
    }

    @Test
    public void testClearsOnlyTheFailedPackageCache() throws IOException {
        Path ai = createCachedBir("ai", "1.12.0");
        Path mcp = createCachedBir("mcp", "1.0.3");
        BLangCompilerException error = new BLangCompilerException("failed to load the module '" + ORG
                + "/ai:1.12.0' from its BIR due to: class BSymbol cannot be cast to class BConstantSymbol");

        Assert.assertTrue(PackageUtil.clearFailedBirCache(error, PROJECT, new HashSet<>()));
        Assert.assertFalse(Files.exists(ai));
        Assert.assertTrue(Files.exists(mcp));
    }

    @Test
    public void testDoesNotClearTheSamePackageTwice() throws IOException {
        BLangCompilerException error = new BLangCompilerException("failed to load the module '" + ORG
                + "/ai:1.11.0' from its BIR due to: invalid magic number");
        Set<String> cleared = new HashSet<>();
        Assert.assertTrue(PackageUtil.clearFailedBirCache(error, PROJECT, cleared));

        Path ai = createCachedBir("ai", "1.11.0");
        Assert.assertFalse(PackageUtil.clearFailedBirCache(error, PROJECT, cleared));
        Assert.assertTrue(Files.exists(ai));
    }

    @Test
    public void testDoesNotClearOutsideThePackageCache() throws IOException {
        Path escaped = Files.createDirectories(orgCache.resolveSibling(ESCAPED_DIR));
        BLangCompilerException error = new BLangCompilerException("failed to load the module '" + ORG + "/..:"
                + ESCAPED_DIR + "' from its BIR due to: invalid magic number");

        PackageUtil.clearFailedBirCache(error, PROJECT, new HashSet<>());
        Assert.assertTrue(Files.exists(escaped));
    }

    @Test
    public void testIgnoresOtherFailures() throws IOException {
        Path ai = createCachedBir("ai", "1.13.0");

        Assert.assertFalse(
                PackageUtil.clearFailedBirCache(new IllegalStateException("unrelated"), PROJECT, new HashSet<>()));
        Assert.assertTrue(Files.exists(ai));
    }

    @Test
    public void testCompileBalaReturnsTheSamePackageOnSuccess() {
        Package pkg = mockPackage(ProjectKind.BALA_PROJECT, "success");
        Mockito.when(pkg.getCompilation()).thenReturn(Mockito.mock(PackageCompilation.class));

        Assert.assertSame(PackageUtil.compileBala(pkg), pkg);
        Mockito.verify(pkg, Mockito.times(1)).getCompilation();
    }

    @Test
    public void testCompileBalaRethrowsOtherFailures() throws IOException {
        Path ai = createCachedBir("ai", "1.14.0");
        IllegalStateException error = new IllegalStateException("unrelated");
        Package pkg = mockPackage(ProjectKind.BALA_PROJECT, "other-failure");
        // Already built offline, so there is no offline retry either.
        Mockito.when(pkg.project().buildOptions()).thenReturn(BuildOptions.builder().setOffline(true).build());
        Mockito.when(pkg.getCompilation()).thenThrow(error);

        Assert.assertSame(Assert.expectThrows(IllegalStateException.class, () -> PackageUtil.compileBala(pkg)), error);
        Assert.assertTrue(Files.exists(ai));
    }

    @Test
    public void testCompileBalaReloadsAnOnlineBuildOffline() throws Exception {
        Package pkg = mockPackage(ProjectKind.BALA_PROJECT, "online-failure");
        Mockito.when(pkg.project().buildOptions()).thenReturn(BuildOptions.builder().setOffline(false).build());
        Mockito.when(pkg.getCompilation()).thenThrow(new IllegalStateException("unresolved dependency"));
        Package reloaded = mockPackage(ProjectKind.BALA_PROJECT, "online-failure");
        Mockito.when(reloaded.getCompilation()).thenReturn(Mockito.mock(PackageCompilation.class));

        List<BuildOptions> reloadOptions = new ArrayList<>();
        try (AutoCloseable ignored = mockBalaReload(reloaded, reloadOptions)) {
            Assert.assertSame(PackageUtil.compileBala(pkg), reloaded);
        }
        Assert.assertEquals(reloadOptions.size(), 1);
        Assert.assertTrue(reloadOptions.getFirst().offlineBuild());
    }

    @Test
    public void testCompileBalaStopsWhenTheOfflineReloadFails() throws Exception {
        Package pkg = mockPackage(ProjectKind.BALA_PROJECT, "offline-failure");
        Mockito.when(pkg.project().buildOptions()).thenReturn(BuildOptions.builder().setOffline(false).build());
        Mockito.when(pkg.getCompilation()).thenThrow(new IllegalStateException("unresolved dependency"));
        IllegalStateException offlineError = new IllegalStateException("still unresolved");
        Package reloaded = mockPackage(ProjectKind.BALA_PROJECT, "offline-failure");
        Mockito.when(reloaded.project().buildOptions()).thenReturn(BuildOptions.builder().setOffline(true).build());
        Mockito.when(reloaded.getCompilation()).thenThrow(offlineError);

        List<BuildOptions> reloadOptions = new ArrayList<>();
        try (AutoCloseable ignored = mockBalaReload(reloaded, reloadOptions)) {
            Assert.assertSame(Assert.expectThrows(IllegalStateException.class, () -> PackageUtil.compileBala(pkg)),
                    offlineError);
        }
        Assert.assertEquals(reloadOptions.size(), 1);
    }

    @Test
    public void testCompileBalaLeavesTheCacheOfNonBalaProjects() throws IOException {
        Path ai = createCachedBir("ai", "1.15.0");
        BLangCompilerException error = new BLangCompilerException("failed to load the module '" + ORG
                + "/ai:1.15.0' from its BIR due to: invalid magic number");
        Package pkg = mockPackage(ProjectKind.BUILD_PROJECT, "user-project");
        Mockito.when(pkg.getCompilation()).thenThrow(error);

        Assert.assertSame(Assert.expectThrows(BLangCompilerException.class, () -> PackageUtil.compileBala(pkg)), error);
        Assert.assertTrue(Files.exists(ai));
    }

    private static Package mockPackage(ProjectKind kind, String root) {
        Project project = Mockito.mock(Project.class);
        Mockito.when(project.kind()).thenReturn(kind);
        Mockito.when(project.sourceRoot()).thenReturn(Path.of(root));
        Package pkg = Mockito.mock(Package.class);
        Mockito.when(pkg.project()).thenReturn(project);
        return pkg;
    }

    /**
     * Stubs the reload in {@code PackageUtil.loadBalaPackage} to return {@code reloaded}, with no real environment.
     */
    private static AutoCloseable mockBalaReload(Package reloaded, List<BuildOptions> reloadOptions) {
        BalaProject project = Mockito.mock(BalaProject.class);
        Mockito.when(project.currentPackage()).thenReturn(reloaded);
        MockedStatic<ProjectEnvironmentBuilder> environment =
                Mockito.mockStatic(ProjectEnvironmentBuilder.class, Mockito.RETURNS_MOCKS);
        MockedStatic<BalaProject> balaProject = Mockito.mockStatic(BalaProject.class);
        balaProject.when(() -> BalaProject.loadProject(Mockito.any(), Mockito.any(), Mockito.any()))
                .thenAnswer(invocation -> {
                    reloadOptions.add(invocation.getArgument(2));
                    return project;
                });
        return () -> {
            balaProject.close();
            environment.close();
        };
    }

    private Path createCachedBir(String name, String version) throws IOException {
        Path bir = orgCache.resolve(name).resolve(version).resolve("bir");
        Files.createDirectories(bir);
        Files.writeString(bir.resolve(name + ".bir"), "");
        return bir.getParent();
    }
}
