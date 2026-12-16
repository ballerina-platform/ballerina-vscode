/*
 * Copyright (c) 2026, WSO2 LLC. (http://www.wso2.com)
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package org.ballerinalang.langserver.extensions.document;

import org.ballerinalang.langserver.BallerinaLanguageServer;
import org.ballerinalang.langserver.extensions.LSExtensionTestUtil;
import org.ballerinalang.langserver.util.FileUtils;
import org.ballerinalang.langserver.util.TestUtil;
import org.eclipse.lsp4j.jsonrpc.Endpoint;
import org.testng.Assert;
import org.testng.annotations.DataProvider;
import org.testng.annotations.Test;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;

/**
 * Tests that ballerinaDocument/resolveMissingDependencies on a workspace root checks every member.
 *
 * @since 1.8.0
 */
public class ResolveMissingDependenciesTest {

    private static final String PULL_PROGRESS_TITLE = "Pull Module";
    private static final String PULL_FAILED_MESSAGE = "Failed to pull unresolved modules!";

    private final Path resourceRoot = FileUtils.RES_DIR.resolve("extensions").resolve("document")
            .resolve("resolveMissingDependencies");

    @Test(description = "A pull starts exactly when some workspace member has an unresolved module",
            dataProvider = "workspaces")
    public void testWorkspaceMembersAreChecked(String workspace, boolean pullStarted) {
        // A fresh server per case, so the captured client messages belong to this request only
        ByteArrayOutputStream clientMessages = new ByteArrayOutputStream();
        Endpoint serviceEndpoint = TestUtil.initializeLanguageSever(new BallerinaLanguageServer(), clientMessages);
        try {
            LSExtensionTestUtil.resolveMissingDependencies(resourceRoot.resolve(workspace).toString(),
                    serviceEndpoint);
            String messages = clientMessages.toString(StandardCharsets.UTF_8);
            Assert.assertEquals(messages.contains(PULL_PROGRESS_TITLE), pullStarted,
                    "Unexpected pull for workspace: " + workspace);
            // The second member's module isn't on Central, so a check of only the first member reports success
            Assert.assertEquals(messages.contains(PULL_FAILED_MESSAGE), pullStarted,
                    "Unexpected pull result for workspace: " + workspace);
        } finally {
            TestUtil.shutdownLanguageServer(serviceEndpoint);
        }
    }

    @DataProvider(name = "workspaces")
    public Object[][] workspaces() {
        return new Object[][]{
                {"clean-workspace", false},
                // The first member is clean, so a check of only the first member misses the second
                {"unresolved-workspace", true},
        };
    }
}
