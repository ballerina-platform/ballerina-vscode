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

package io.ballerina.flowmodelgenerator.extension.toolkitmanager;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import io.ballerina.flowmodelgenerator.extension.AbstractConfigurablesTest;
import io.ballerina.flowmodelgenerator.extension.request.FlowModelSourceGeneratorRequest;
import io.ballerina.modelgenerator.commons.AbstractLSTest;
import io.ballerina.modelgenerator.commons.PackageUtil;
import org.testng.Assert;
import org.testng.SkipException;
import org.testng.annotations.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.Map;

/**
 * The MCP server form makes a toolkit's typed values configurables, as a connection's form does.
 */
public class McpToolKitConfigurablesTest extends AbstractConfigurablesTest {

    private static final String TOOLKIT = "mcp_toolkit_generation_without_class.json";
    private static final String V2_TOOLKIT = "mcp_toolkit_generation_v2_with_class.json";
    private static final String MCP_V2_AI_VERSION = "1.17.0";

    @Test
    public void savingMakesTheChosenValuesConfigurables() throws IOException {
        JsonObject textEdits = getResponse(new FlowModelSourceGeneratorRequest(filePath(), formNode()))
                .getAsJsonObject("textEdits");

        String connections = newText(textEdits, "connections.bal");
        Assert.assertTrue(connections.contains("check new (myMcpToolkitServerUrl"), connections);
        Assert.assertTrue(connections.contains("auth = {token: myMcpToolkitAuthToken}"), connections);
        String configBal = newText(textEdits, "config.bal");
        Assert.assertTrue(configBal.contains("configurable string myMcpToolkitServerUrl = ?;"), configBal);
        Assert.assertTrue(configBal.contains("configurable string myMcpToolkitAuthToken = ?;"), configBal);
        String configToml = newText(textEdits, "Config.toml");
        Assert.assertTrue(configToml.contains("myMcpToolkitServerUrl = \"http://localhost:8080\""), configToml);
        Assert.assertTrue(configToml.contains("myMcpToolkitAuthToken = \"t\""), configToml);
        Assert.assertTrue(textEdits.keySet().stream().noneMatch(path -> path.endsWith(".gitignore")),
                "the project's .gitignore already lists Config.toml");
    }

    @Test
    public void savingAnMcpV2ToolkitPutsTheConfigurableAuthInHttpConfig() throws IOException {
        assertV2AuthInHttpConfig("{timeout: 20, auth: {token: \"t\"}}");
    }

    @Test
    public void savingAnMcpV2ToolkitFindsAQuotedAuthField() throws IOException {
        assertV2AuthInHttpConfig("{timeout: 20, \"auth\": {token: \"t\"}}");
    }

    private void assertV2AuthInHttpConfig(String httpConfig) throws IOException {
        if (PackageUtil.getModulePackage(PackageUtil.getSampleProject(), "ballerina", "ai", MCP_V2_AI_VERSION)
                .isEmpty()) {
            throw new SkipException("ballerina/ai " + MCP_V2_AI_VERSION + " (with mcp.v2) can't be loaded");
        }
        JsonObject config = JsonParser.parseString(Files.readString(configDir.resolve(V2_TOOLKIT))).getAsJsonObject();
        JsonObject node = config.getAsJsonObject("flowNode");
        JsonObject properties = node.getAsJsonObject("properties");
        properties.getAsJsonObject("httpConfig").addProperty("value", httpConfig);
        choose(properties, "auth", "token", new JsonObject());
        String file = sourceDir.resolve(config.get("source").getAsString()).toAbsolutePath().toString();
        JsonObject textEdits = getResponse(new FlowModelSourceGeneratorRequest(file, node))
                .getAsJsonObject("textEdits");

        String connections = newText(textEdits, "connections.bal");
        Assert.assertTrue(connections.contains("httpConfig = {timeout: 20, auth: {token: autoServerAuthToken}}")
                || connections.contains("httpConfig = {timeout: 20, \"auth\": {token: autoServerAuthToken}}"),
                connections);
        Assert.assertTrue(newText(textEdits, "config.bal").contains("configurable string autoServerAuthToken = ?;"),
                textEdits.toString());
    }

    @Test
    public void savingWithoutTheFormsChoicesKeepsTheLiterals() throws IOException {
        JsonObject textEdits = getResponse(new FlowModelSourceGeneratorRequest(filePath(), toolkitNode()))
                .getAsJsonObject("textEdits");

        String connections = newText(textEdits, "connections.bal");
        Assert.assertTrue(connections.contains("check new (\"http://localhost:8080\""), connections);
        Assert.assertTrue(connections.contains("auth = {token: \"t\"}"), connections);
        Assert.assertTrue(textEdits.keySet().stream().noneMatch(path -> path.endsWith("config.bal")
                || path.endsWith("Config.toml")), textEdits.toString());
    }

    @Test
    public void previewNamesEachChosenValue() throws IOException {
        JsonObject result = getResponse(new FlowModelSourceGeneratorRequest(filePath(), formNode()),
                getServiceName() + "/getConnectionConfigurables");
        Map<String, JsonObject> byKeyAndPath = new HashMap<>();
        result.getAsJsonArray("configurables").forEach(item -> {
            JsonObject preview = item.getAsJsonObject();
            byKeyAndPath.put(preview.get("key").getAsString() + ":" + preview.get("fieldPath").getAsString(),
                    preview);
        });

        Assert.assertEquals(byKeyAndPath.get("serverUrl:").get("name").getAsString(), "myMcpToolkitServerUrl");
        Assert.assertEquals(byKeyAndPath.get("auth:token").get("name").getAsString(), "myMcpToolkitAuthToken");
        Assert.assertEquals(result.getAsJsonObject("arguments").get("auth").getAsString(),
                "{token: myMcpToolkitAuthToken}");
    }

    /**
     * The toolkit as the form sends it: the server URL and the auth token made configurable.
     */
    private JsonObject formNode() throws IOException {
        JsonObject node = toolkitNode();
        JsonObject properties = node.getAsJsonObject("properties");
        choose(properties, "serverUrl", "", new JsonObject());
        choose(properties, "auth", "token", new JsonObject());
        return node;
    }

    /**
     * A new toolkit on the ai:McpToolKit class with a bearer token, and no client info.
     */
    private JsonObject toolkitNode() throws IOException {
        JsonObject node = JsonParser.parseString(Files.readString(configDir.resolve(TOOLKIT))).getAsJsonObject()
                .getAsJsonObject("flowNode");
        JsonObject properties = node.getAsJsonObject("properties");
        properties.remove("info");
        JsonObject auth = properties.getAsJsonObject("serverUrl").deepCopy();
        auth.addProperty("value", "{token: \"t\"}");
        JsonObject codedata = new JsonObject();
        codedata.addProperty("kind", "INCLUDED_FIELD");
        codedata.addProperty("originalName", "auth");
        auth.add("codedata", codedata);
        properties.add("auth", auth);
        return node;
    }

    private static void choose(JsonObject properties, String key, String path, JsonObject choice) {
        JsonObject codedata = properties.getAsJsonObject(key).getAsJsonObject("codedata");
        JsonObject data = codedata.has("data") ? codedata.getAsJsonObject("data") : new JsonObject();
        JsonObject choices = data.has("configurables") ? data.getAsJsonObject("configurables") : new JsonObject();
        choices.add(path, choice);
        data.add("configurables", choices);
        codedata.add("data", data);
    }

    private String filePath() throws IOException {
        JsonObject config = JsonParser.parseString(Files.readString(configDir.resolve(TOOLKIT))).getAsJsonObject();
        return sourceDir.resolve(config.get("source").getAsString()).toAbsolutePath().toString();
    }

    @Override
    protected String getResourceDir() {
        return "toolkit_manager";
    }

    @Override
    protected Class<? extends AbstractLSTest> clazz() {
        return McpToolKitConfigurablesTest.class;
    }

}
