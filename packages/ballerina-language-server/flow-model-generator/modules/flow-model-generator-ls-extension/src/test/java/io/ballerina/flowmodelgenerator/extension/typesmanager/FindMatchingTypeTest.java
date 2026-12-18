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

import java.io.BufferedReader;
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
        TestConfig testConfig = readConfig(configJsonPath);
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
            TestConfig testConfig = readConfig(configDir.resolve(config));
            JsonObject response = getResponse(new FindTypeRequest(getSourcePath(testConfig.filePath()),
                    testConfig.typeMembers(), testConfig.expr()));
            Assert.assertEquals(response, testConfig.output(), "Response differs for " + config);
        }
    }

    // The model a value opens with must regenerate that value: nothing borrowed from a sibling, nothing dropped.
    @Test(dataProvider = "round-trip")
    public void testRoundTrip(String config, String expected) throws IOException {
        TestConfig testConfig = readConfig(configDir.resolve(config));
        String sourcePath = getSourcePath(testConfig.filePath());
        JsonObject model = getResponse(new FindTypeRequest(sourcePath, testConfig.typeMembers(), testConfig.expr()));
        JsonObject value = getResponse(new RecordValueGenerateRequest(sourcePath, model.get("recordConfig"), null,
                null), "typesManager/generateValue");
        Assert.assertEquals(stripLayout(value.get("recordValue").getAsString()), expected, config);
    }

    private TestConfig readConfig(Path configJsonPath) throws IOException {
        try (BufferedReader reader = Files.newBufferedReader(configJsonPath)) {
            return gson.fromJson(reader, TestConfig.class);
        }
    }

    // Drops the generator's layout whitespace, keeping whatever is inside a string literal.
    private static String stripLayout(String source) {
        StringBuilder result = new StringBuilder(source.length());
        boolean inString = false;
        for (int i = 0; i < source.length(); i++) {
            char c = source.charAt(i);
            if (inString) {
                result.append(c);
                if (c == '\\' && i + 1 < source.length()) {
                    result.append(source.charAt(++i));
                } else if (c == '"') {
                    inString = false;
                }
            } else if (!Character.isWhitespace(c)) {
                result.append(c);
                inString = c == '"';
            }
        }
        return result.toString();
    }

    @DataProvider(name = "round-trip")
    public Object[][] roundTripData() {
        return new Object[][]{
                {"config13.json", "{name:\"R&D\",location:{city:\"\"},branches:[{country:\"\"}]}"},
                {"config14.json", "{method:{amount:1},extra:{note:\"\"}}"},
                {"config15.json", "{name:\"R&D\",location:{city:\"\"}}"},
                {"config16.json", "{id:\"\",method:{},splits:[{}]}"},
                {"config18.json", "{address:{city:\"\"}}"},
                {"config19.json", "{id:\"\",item:{qty:1,'type:\"a\",label:\"\"}}"},
                {"config21.json", "{name:\"R & D\",location:{city:\"New York\"}}"},
                {"config22.json", "{children:[{id:2}],parent:{id:1}}"},
                {"issue-351.json", "{employeeId:\"E1\",salary:1000}"}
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
