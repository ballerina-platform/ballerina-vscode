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
package io.ballerina.flowmodelgenerator.extension.modelprovidermanager;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import io.ballerina.flowmodelgenerator.extension.request.FlowModelSourceGeneratorRequest;
import io.ballerina.modelgenerator.commons.AbstractLSTest;
import org.testng.Assert;
import org.testng.annotations.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.stream.StreamSupport;

/**
 * Tests that a model provider's form makes the values it chose configurables, as a connection's does.
 */
public class ModelProviderConfigurablesTest extends AbstractLSTest {

    private static final String PROVIDER = "code_generation_with_anthropic_model_provider.json";

    @Override
    @Test(enabled = false)
    public void test(Path config) {
        // Each case has its own test below.
    }

    @Override
    protected Object[] getConfigsList() {
        return new Object[0][];
    }

    @Test
    public void savingMakesTheChosenValuesConfigurables() throws IOException {
        JsonObject textEdits = getResponse(new FlowModelSourceGeneratorRequest(filePath(), formNode()))
                .getAsJsonObject("textEdits");

        String connections = newText(textEdits, "connections.bal");
        Assert.assertTrue(connections.contains("check new (anthropicModelproviderApiKey,"), connections);
        String configBal = newText(textEdits, "config.bal");
        Assert.assertTrue(configBal.contains("configurable string anthropicModelproviderApiKey = ?;"), configBal);
        String configToml = newText(textEdits, "Config.toml");
        Assert.assertTrue(configToml.contains("anthropicModelproviderApiKey = \"k\""), configToml);
    }

    @Test
    public void savingWithoutTheFormsChoicesKeepsTheLiterals() throws IOException {
        JsonObject textEdits = getResponse(new FlowModelSourceGeneratorRequest(filePath(), providerNode()))
                .getAsJsonObject("textEdits");

        String connections = newText(textEdits, "connections.bal");
        Assert.assertTrue(connections.contains("check new (\"k\","), connections);
        Assert.assertTrue(textEdits.keySet().stream().noneMatch(path -> path.endsWith("config.bal")
                || path.endsWith("Config.toml")), textEdits.toString());
    }

    @Test
    public void previewNamesTheChosenValue() throws IOException {
        JsonObject result = getResponse(new FlowModelSourceGeneratorRequest(filePath(), formNode()),
                getServiceName() + "/getConnectionConfigurables");

        JsonObject preview = StreamSupport.stream(result.getAsJsonArray("configurables").spliterator(), false)
                .map(JsonElement::getAsJsonObject)
                .filter(item -> "apiKey".equals(item.get("key").getAsString()))
                .findFirst().orElseThrow(() -> new AssertionError(result.toString()));
        Assert.assertEquals(preview.get("name").getAsString(), "anthropicModelproviderApiKey");
        Assert.assertEquals(result.getAsJsonObject("arguments").get("apiKey").getAsString(),
                "anthropicModelproviderApiKey");
    }

    /**
     * The provider as the form sends it, with its API key made configurable.
     */
    private JsonObject formNode() throws IOException {
        JsonObject node = providerNode();
        JsonObject codedata = node.getAsJsonObject("properties").getAsJsonObject("apiKey").getAsJsonObject("codedata");
        JsonObject choices = new JsonObject();
        choices.add("", new JsonObject());
        JsonObject data = new JsonObject();
        data.add("configurables", choices);
        codedata.add("data", data);
        return node;
    }

    /**
     * A new Anthropic model provider with an API key typed in.
     */
    private JsonObject providerNode() throws IOException {
        JsonObject node = config().getAsJsonObject("flowNode");
        node.getAsJsonObject("properties").getAsJsonObject("apiKey").addProperty("value", "\"k\"");
        return node;
    }

    private static String newText(JsonObject textEdits, String fileName) {
        StringBuilder text = new StringBuilder();
        textEdits.entrySet().stream()
                .filter(entry -> entry.getKey().endsWith(fileName))
                .map(Map.Entry::getValue)
                .map(JsonElement::getAsJsonArray)
                .flatMap(edits -> StreamSupport.stream(edits.spliterator(), false))
                .forEach(edit -> text.append(edit.getAsJsonObject().get("newText").getAsString()));
        return text.toString();
    }

    private JsonObject config() throws IOException {
        return JsonParser.parseString(Files.readString(configDir.resolve(PROVIDER))).getAsJsonObject();
    }

    private String filePath() throws IOException {
        return sourceDir.resolve(config().get("source").getAsString()).toAbsolutePath().toString();
    }

    @Override
    protected String getResourceDir() {
        return "model_provider_manager";
    }

    @Override
    protected Class<? extends AbstractLSTest> clazz() {
        return ModelProviderConfigurablesTest.class;
    }

    @Override
    protected String getApiName() {
        return "getSourceCode";
    }
}
