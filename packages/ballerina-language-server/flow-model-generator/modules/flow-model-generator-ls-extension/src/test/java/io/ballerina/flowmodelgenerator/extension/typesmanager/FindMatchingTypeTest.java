/*
 *  Copyright (c) 2025, WSO2 LLC. (http://www.wso2.com)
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

package io.ballerina.flowmodelgenerator.extension.typesmanager;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import io.ballerina.flowmodelgenerator.core.model.PropertyTypeMemberInfo;
import io.ballerina.flowmodelgenerator.extension.request.FindTypeRequest;
import io.ballerina.flowmodelgenerator.extension.request.RecordValueGenerateRequest;
import io.ballerina.modelgenerator.commons.AbstractLSTest;
import org.testng.Assert;
import org.testng.annotations.DataProvider;
import org.testng.annotations.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

/**
 * Test cases for retrieving the record config model.
 *
 * @since 1.0.0
 */
public class FindMatchingTypeTest extends AbstractLSTest {

    @Override
    @Test(dataProvider = "data-provider")
    public void test(Path config) throws IOException {
        Path configJsonPath = configDir.resolve(config);
        TestConfig testConfig = gson.fromJson(Files.newBufferedReader(configJsonPath), TestConfig.class);
        FindTypeRequest request = new FindTypeRequest(getSourcePath(testConfig.filePath()),
                testConfig.typeMembers(), testConfig.expr());
        JsonObject response = getResponse(request);
        if (!response.equals(testConfig.output())) {
            TestConfig updateConfig = new TestConfig(testConfig.filePath(), testConfig.description(),
                    testConfig.typeMembers(), testConfig.expr(), response);
//            updateConfig(configJsonPath, updateConfig);
            compareJsonElements(response, testConfig.output());
            Assert.fail(String.format("Failed test: '%s' (%s)", testConfig.description(), configJsonPath));
        }
    }

    // Back-to-back requests on one type: each response must match its own snapshot, whatever ran before it.
    @Test
    public void testSameTypeInSequence() throws IOException {
        List<String> configs = List.of("config13.json", "negative3.json", "config13.json", "negative2.json",
                "config2.json", "negative2.json", "config2.json");
        for (String config : configs) {
            TestConfig testConfig = gson.fromJson(Files.newBufferedReader(configDir.resolve(config)),
                    TestConfig.class);
            JsonObject response = getResponse(new FindTypeRequest(getSourcePath(testConfig.filePath()),
                    testConfig.typeMembers(), testConfig.expr()));
            Assert.assertEquals(response, testConfig.output(), "Response differs for " + config);
        }
    }

    // The model a value opens with must regenerate that value: nothing borrowed from a sibling, nothing dropped.
    @Test(dataProvider = "round-trip")
    public void testRoundTrip(String config, String expected) throws IOException {
        TestConfig testConfig = gson.fromJson(Files.newBufferedReader(configDir.resolve(config)), TestConfig.class);
        String sourcePath = getSourcePath(testConfig.filePath());
        JsonObject model = getResponse(new FindTypeRequest(sourcePath, testConfig.typeMembers(), testConfig.expr()));
        JsonObject value = getResponse(new RecordValueGenerateRequest(sourcePath, model.get("recordConfig"), null,
                null), "typesManager/generateValue");
        Assert.assertEquals(value.get("recordValue").getAsString().replaceAll("\\s", ""), expected, config);
    }

    @DataProvider(name = "round-trip")
    public Object[][] roundTripData() {
        return new Object[][]{
                {"config13.json", "{name:\"R&D\",location:{city:\"\"},branches:[{country:\"\"}]}"},
                {"config14.json", "{method:{amount:1},extra:{note:\"\"}}"},
                {"config15.json", "{name:\"R&D\",location:{city:\"\"}}"},
                {"config16.json", "{id:\"\",method:{},splits:[{}]}"},
                {"config18.json", "{address:{city:\"\"}}"},
                {"config19.json", "{id:\"\",item:{qty:1,'type:\"a\",label:\"\"}}"}
        };
    }

    @Override
    protected String getResourceDir() {
        return "find_matching_type";
    }

    @Override
    protected Class<? extends AbstractLSTest> clazz() {
        return FindMatchingTypeTest.class;
    }

    @Override
    protected String getApiName() {
        return "findMatchingType";
    }

    @Override
    protected String getServiceName() {
        return "typesManager";
    }

    private record TestConfig(String filePath, String description, List<PropertyTypeMemberInfo> typeMembers,
                              String expr, JsonElement output) {
    }
}
