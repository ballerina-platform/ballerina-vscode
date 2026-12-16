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

package io.ballerina.flowmodelgenerator.extension;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import io.ballerina.flowmodelgenerator.extension.request.ComponentDeleteRequest;
import io.ballerina.modelgenerator.commons.AbstractLSTest;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Tests for the verifyComponentDelete API, which lists where an architecture diagram component is still referenced
 * before it is deleted.
 *
 * @since 2.0.0
 */
public class VerifyComponentDeleteTest extends AbstractLSTest {

    @Override
    @Test(dataProvider = "data-provider")
    public void test(Path config) throws IOException {
        Path configJsonPath = configDir.resolve(config);
        TestConfig testConfig = gson.fromJson(Files.newBufferedReader(configJsonPath), TestConfig.class);

        String sourcePath = getSourcePath(testConfig.filePath());
        ComponentDeleteRequest request = new ComponentDeleteRequest(sourcePath, gson.toJsonTree(testConfig));
        JsonObject response = getResponse(request);
        Assert.assertFalse(response.has("errorMsg"), "Unexpected error: " + response.get("errorMsg"));

        JsonObject actual = new JsonObject();
        actual.add("canDelete", response.get("canDelete"));
        actual.add("usages", response.get("usages"));
        if (!actual.equals(testConfig.output())) {
            TestConfig updatedConfig = new TestConfig(testConfig.description(), testConfig.filePath(),
                    testConfig.startLine(), testConfig.startColumn(), testConfig.endLine(), testConfig.endColumn(),
                    actual);
//            updateConfig(configJsonPath, updatedConfig);
            Assert.fail(String.format("Failed test: '%s' (%s)%nexpected: %s%nactual: %s", testConfig.description(),
                    configJsonPath, testConfig.output(), actual));
        }
    }

    @Override
    protected String getResourceDir() {
        return "verify_component_delete";
    }

    @Override
    protected Class<? extends AbstractLSTest> clazz() {
        return VerifyComponentDeleteTest.class;
    }

    @Override
    protected String getApiName() {
        return "verifyComponentDelete";
    }

    /**
     * Represents the test configuration for the verify component delete test.
     *
     * @param description The description of the test.
     * @param filePath    The path to the source file that declares the component.
     * @param startLine   The starting line number of the component.
     * @param startColumn The starting column position of the component.
     * @param endLine     The ending line number of the component.
     * @param endColumn   The ending column position of the component.
     * @param output      The expected {@code canDelete} and {@code usages}.
     */
    private record TestConfig(String description, String filePath,
                              int startLine, int startColumn, int endLine, int endColumn,
                              JsonElement output) {
    }
}
