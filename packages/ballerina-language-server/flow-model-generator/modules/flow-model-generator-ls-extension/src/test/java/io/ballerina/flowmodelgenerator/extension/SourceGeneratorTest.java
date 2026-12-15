/*
 *  Copyright (c) 2024, WSO2 LLC. (http://www.wso2.com)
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

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.gson.reflect.TypeToken;
import io.ballerina.flowmodelgenerator.extension.request.FlowModelNodeTemplateRequest;
import io.ballerina.flowmodelgenerator.extension.request.FlowModelSourceGeneratorRequest;
import io.ballerina.modelgenerator.commons.AbstractLSTest;
import io.ballerina.modelgenerator.commons.FileSystemUtils;
import io.ballerina.tools.text.LinePosition;
import io.ballerina.tools.text.TextDocument;
import io.ballerina.tools.text.TextDocuments;
import org.ballerinalang.formatter.core.Formatter;
import org.ballerinalang.formatter.core.FormatterException;
import org.ballerinalang.langserver.util.TestUtil;
import org.eclipse.lsp4j.Position;
import org.eclipse.lsp4j.Range;
import org.eclipse.lsp4j.TextEdit;
import org.testng.Assert;
import org.testng.annotations.AfterClass;
import org.testng.annotations.DataProvider;
import org.testng.annotations.Test;

import java.io.IOException;
import java.lang.reflect.Type;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

/**
 * Tests for the flow model source generator service.
 *
 * @since 1.0.0
 */
public class SourceGeneratorTest extends AbstractLSTest {

    private static final String UNDEFINED_VARIABLE = "undefinedVariable";
    private static final String INSTANCE_ID_KEY = "instanceId";
    private static final String INPUT_KEY = "input";
    private static final String BLANK_INSTANCE_ID = "it is blank";

    private static final Type textEditListType = new TypeToken<Map<String, List<TextEdit>>>() { }.getType();

    @Override
    @Test(dataProvider = "data-provider")
    public void test(Path config) throws IOException {
        Path configJsonPath = configDir.resolve(config);
        TestConfig testConfig = gson.fromJson(Files.newBufferedReader(configJsonPath), TestConfig.class);

        FlowModelSourceGeneratorRequest request =
                new FlowModelSourceGeneratorRequest(sourceDir.resolve(testConfig.source()).toAbsolutePath().toString(),
                        testConfig.diagram());
        JsonObject jsonMap = getResponseAndCloseFile(request, testConfig.source()).getAsJsonObject("textEdits");

        Map<String, List<TextEdit>> actualTextEdits = gson.fromJson(jsonMap, textEditListType);

        boolean assertFailure = false;

        if (actualTextEdits.size() != testConfig.output().size()) {
            log.info("The number of text edits does not match the expected output.");
            assertFailure = true;
        }

        Map<String, List<TextEdit>> newMap = new HashMap<>();
        for (Map.Entry<String, List<TextEdit>> entry : actualTextEdits.entrySet()) {
            Path fullPath = Paths.get(entry.getKey());
            String relativePath = sourceDir.relativize(fullPath).toString();

            List<TextEdit> textEdits = testConfig.output().get(relativePath.replace("\\", "/"));
            if (textEdits == null) {
                log.info("No text edits found for the file: " + relativePath);
                assertFailure = true;
            } else if (!assertArray("text edits", entry.getValue(), textEdits)) {
                assertFailure = true;
            }

            newMap.put(relativePath, entry.getValue());
        }

        if (assertFailure) {
            TestConfig updatedConfig =
                    new TestConfig(testConfig.source(), testConfig.description(), testConfig.diagram(), newMap);
//            updateConfig(configJsonPath, updatedConfig);
            Assert.fail(String.format("Failed test: '%s' (%s)", testConfig.description(), configJsonPath));
        }
    }

    @Test
    public void testNodesShareOneImport() throws IOException {
        FlowModelSourceGeneratorRequest println = nodeRequest("function_call-io-println.json");
        FlowModelSourceGeneratorRequest readCsv = nodeRequest("function_call-io-fileReadCsv.json");
        FlowModelSourceGeneratorRequest request = new FlowModelSourceGeneratorRequest(println.filePath(),
                println.flowNode(), false, List.of(println, readCsv));
        JsonObject sourceEdits = getResponseAndCloseFile(request, "empty.bal").getAsJsonObject("sourceEdits");

        Map<String, List<TextEdit>> edits = gson.fromJson(sourceEdits, textEditListType);
        Assert.assertEquals(edits.size(), 1);
        Assert.assertEquals(edits.values().iterator().next().stream().map(TextEdit::getNewText).toList(),
                List.of("import ballerina/io;", "io:println();", "Row[] returnType = check io:fileReadCsv(\"\");"));
    }

    @Test
    public void testFormattedSave() throws IOException {
        assertFormattedSave("function_definition1.json");
    }

    @Test
    public void testFormattedSaveAcrossTwoFiles() throws IOException {
        assertFormattedSave("wait_data_existing_to_source.json");
    }

    @Test
    public void testFormatFailureFallsBackToRawEdits() throws IOException {
        FlowModelSourceGeneratorRequest println = nodeRequest("function_call-io-println.json");
        String filePath = sourceDir.resolve("format_failure/main.bal").toAbsolutePath().toString();
        assertRawFallback(getResponseAndCloseFile(new FlowModelSourceGeneratorRequest(filePath, println.flowNode(),
                true, null), "format_failure/main.bal"));
    }

    @Test
    public void testEditOutsideDocumentFallsBackToRawEdits() throws IOException {
        // The diagram inserts at character 4 of an empty line, which the client clamps.
        FlowModelSourceGeneratorRequest node = nodeRequest("resource_action_call-persist-get-albums-create.json");
        assertRawFallback(getResponseAndCloseFile(
                new FlowModelSourceGeneratorRequest(node.filePath(), node.flowNode(), true, null),
                "persist_connector/main.bal"));
    }

    @Test
    public void testNewFileUsesPackageFormatConfig() throws IOException {
        // The package's Format.toml sets a 2-space indent and automation.bal does not exist yet.
        FlowModelSourceGeneratorRequest automation = nodeRequest("non_existence_automation.json");
        Path packageRoot = sourceDir.resolve("format_config").toAbsolutePath();
        JsonObject response = getResponseAndCloseFile(
                new FlowModelSourceGeneratorRequest(packageRoot.toString(), automation.flowNode(), true, null),
                "format_config");
        Assert.assertTrue(response.has("formatted") && response.get("formatted").getAsBoolean(), response.toString());
        String text = response.getAsJsonObject("textEdits")
                .getAsJsonArray(packageRoot.resolve("automation.bal").toString())
                .get(0).getAsJsonObject().get("newText").getAsString().replace("\r\n", "\n");
        Assert.assertTrue(text.contains("\n  do {\n"), text);
        Assert.assertFalse(text.contains("\n    do {"), text);
    }

    private static void assertRawFallback(JsonObject response) {
        Assert.assertFalse(response.has("formatted"), "A failed format must not report formatted edits");
        Assert.assertEquals(response.get("textEdits"), response.get("sourceEdits"));
    }

    private void assertFormattedSave(String configName) throws IOException {
        FlowModelSourceGeneratorRequest node = nodeRequest(configName);
        String source = sourceDir.relativize(Path.of(node.filePath())).toString();
        JsonObject response = getResponseAndCloseFile(
                new FlowModelSourceGeneratorRequest(node.filePath(), node.flowNode(), true, null), source);
        assertFormattedEdits(response, response.getAsJsonObject("sourceEdits"));
    }

    static void assertFormattedEdits(JsonObject response, JsonObject rawEdits) throws IOException {
        Assert.assertTrue(response.has("formatted") && response.get("formatted").getAsBoolean(), response.toString());
        Gson gson = new Gson();
        Map<String, List<TextEdit>> formatted = gson.fromJson(response.get("textEdits"), textEditListType);
        Map<String, List<TextEdit>> raw = gson.fromJson(rawEdits, textEditListType);
        Assert.assertEquals(formatted.keySet(), raw.keySet());
        for (Map.Entry<String, List<TextEdit>> entry : formatted.entrySet()) {
            Assert.assertEquals(entry.getValue().size(), 1, "Expected one edit for " + entry.getKey());
            TextEdit edit = entry.getValue().get(0);
            Path path = Path.of(entry.getKey());
            String original = Files.exists(path) ? Files.readString(path) : "";
            LinePosition end = TextDocuments.from(original).linePositionFrom(original.length());
            Assert.assertEquals(edit.getRange(),
                    new Range(new Position(0, 0), new Position(end.line(), end.offset())));
            String text = edit.getNewText();
            Assert.assertNotEquals(text, original);
            Assert.assertFalse(text.contains("\r\n") && text.replace("\r\n", "").contains("\n"),
                    "Edit text mixes line endings");
            try {
                // The formatter's own line ending can differ from the document's, which the edit keeps.
                Assert.assertEquals(lf(Formatter.format(text)), lf(text), "Edit text is not formatted");
            } catch (FormatterException e) {
                Assert.fail("Edit text could not be formatted", e);
            }
            try {
                Assert.assertEquals(lf(text), lf(Formatter.format(applied(original, raw.get(entry.getKey())))),
                        "Edit text is not the formatted result of the raw edits");
            } catch (FormatterException e) {
                Assert.fail("Raw edits could not be formatted", e);
            }
        }
    }

    // Mirrors FormattedEdits' ordering; FormattedEditsTest pins that ordering with literal outputs.
    private static String applied(String original, List<TextEdit> edits) {
        TextDocument document = TextDocuments.from(original);
        List<TextEdit> ordered = new ArrayList<>(edits);
        ordered.sort(Comparator.<TextEdit>comparingInt(edit -> offset(document, edit.getRange().getStart()))
                .thenComparingInt(edit -> offset(document, edit.getRange().getEnd())));
        StringBuilder source = new StringBuilder(original);
        for (int i = ordered.size() - 1; i >= 0; i--) {
            TextEdit edit = ordered.get(i);
            source.replace(offset(document, edit.getRange().getStart()), offset(document, edit.getRange().getEnd()),
                    edit.getNewText());
        }
        return source.toString();
    }

    private static int offset(TextDocument document, Position position) {
        return document.textPositionFrom(LinePosition.from(position.getLine(), position.getCharacter()));
    }

    private static String lf(String text) {
        return text.replace("\r\n", "\n");
    }


    private FlowModelSourceGeneratorRequest nodeRequest(String configName) throws IOException {
        TestConfig config = gson.fromJson(Files.newBufferedReader(configDir.resolve(configName)), TestConfig.class);
        return new FlowModelSourceGeneratorRequest(sourceDir.resolve(config.source()).toAbsolutePath().toString(),
                config.diagram());
    }

    @Test(dataProvider = "blank-workflow")
    public void testBlankWorkflowIsReported(String config, String workflowKey, String expectedMessage)
            throws IOException {
        JsonObject response = requestWithBlankWorkflow(config, workflowKey, getApiName());
        Assert.assertEquals(response.get("errorMsg").getAsString(), expectedMessage);
    }

    @Test(dataProvider = "blank-workflow-diagnostics")
    public void testBlankWorkflowStillGetsDiagnostics(String config, String workflowKey, String otherKey)
            throws IOException {
        // The form asks for diagnostics on every edit, before a workflow is picked too: another field with an
        // undefined variable still gets its diagnostic.
        JsonObject response = requestWithBlankWorkflow(config, workflowKey, otherKey, "diagnostics");
        Assert.assertFalse(response.has("errorMsg"), "Diagnostics failed: " + response);
        Assert.assertTrue(response.has("flowNode") && response.get("flowNode").isJsonObject(),
                "Diagnostics returned no flow node: " + response);
        JsonObject properties = response.getAsJsonObject("flowNode").getAsJsonObject("properties");
        // The empty workflow is only reported on save ("Select a workflow..."); the dropdown carries no compiler text.
        JsonObject workflow = properties.getAsJsonObject(workflowKey);
        Assert.assertNotNull(workflow, "No '" + workflowKey + "' field in: " + response);
        Assert.assertFalse(workflow.has("diagnostics") && workflow.getAsJsonObject("diagnostics").get("hasDiagnostics")
                .getAsBoolean(), "The blank '" + workflowKey + "' field carries diagnostics: " + workflow);
        JsonObject other = properties.getAsJsonObject(otherKey);
        Assert.assertNotNull(other, "No '" + otherKey + "' field in: " + response);
        Assert.assertTrue(other.has("diagnostics") && other.getAsJsonObject("diagnostics").get("hasDiagnostics")
                .getAsBoolean(), "No diagnostic on '" + otherKey + "': " + other);
        Assert.assertTrue(other.getAsJsonObject("diagnostics").toString().contains(UNDEFINED_VARIABLE),
                "The diagnostic on '" + otherKey + "' does not name the undefined variable: " + other);
    }

    @Test
    public void testBlankInstanceIdStillGetsDiagnostics() throws IOException {
        // Save refuses a blank id, but the diagnostics pass still writes the call so each field gets its diagnostics.
        JsonObject response = requestWithBlankWorkflow("workflow_run_with_id_to_source.json", INSTANCE_ID_KEY,
                INPUT_KEY, "diagnostics");
        Assert.assertFalse(response.has("errorMsg"), "Diagnostics failed: " + response);
        JsonObject properties = response.getAsJsonObject("flowNode").getAsJsonObject("properties");
        Assert.assertTrue(properties.getAsJsonObject(INPUT_KEY).getAsJsonObject("diagnostics").toString()
                .contains(UNDEFINED_VARIABLE), "No diagnostic on the input: " + response);
        // Text mode does not re-check as the id is typed, so a blank-id error raised here would outlive the fix.
        JsonObject idDiagnostics = properties.getAsJsonObject(INSTANCE_ID_KEY).getAsJsonObject("diagnostics");
        Assert.assertFalse(idDiagnostics != null && idDiagnostics.toString().contains(BLANK_INSTANCE_ID),
                "The unfilled id is reported as blank: " + response);
    }

    @Test
    public void testBlankWorkflowInBlockStillGetsDiagnostics() throws IOException {
        // A block's children are written by child source builders, which must take the diagnostics path too.
        TestConfig testConfig = gson.fromJson(Files.newBufferedReader(configDir.resolve("workflow_run_to_source.json")),
                TestConfig.class);
        JsonObject runNode = testConfig.diagram().getAsJsonObject().deepCopy();
        runNode.getAsJsonObject("codedata").remove("symbol");
        runNode.getAsJsonObject("codedata").remove("isNew");
        runNode.getAsJsonObject("properties").getAsJsonObject("input").addProperty("value", UNDEFINED_VARIABLE);

        JsonObject condition = new JsonObject();
        condition.addProperty("valueType", "EXPRESSION");
        condition.addProperty("value", "true");
        JsonObject branchProperties = new JsonObject();
        branchProperties.add("condition", condition);
        JsonObject branchCodedata = new JsonObject();
        branchCodedata.addProperty("node", "CONDITIONAL");
        JsonArray children = new JsonArray();
        children.add(runNode);
        JsonObject thenBranch = new JsonObject();
        thenBranch.addProperty("label", "Then");
        thenBranch.addProperty("kind", "BLOCK");
        thenBranch.add("codedata", branchCodedata);
        thenBranch.add("properties", branchProperties);
        thenBranch.add("children", children);
        JsonArray branches = new JsonArray();
        branches.add(thenBranch);

        JsonObject ifCodedata = testConfig.diagram().getAsJsonObject().getAsJsonObject("codedata").deepCopy();
        ifCodedata.addProperty("node", "IF");
        ifCodedata.remove("org");
        ifCodedata.remove("module");
        ifCodedata.remove("symbol");
        JsonObject ifNode = new JsonObject();
        ifNode.addProperty("id", "1");
        ifNode.add("codedata", ifCodedata);
        ifNode.add("branches", branches);
        ifNode.add("properties", new JsonObject());

        FlowModelSourceGeneratorRequest request = new FlowModelSourceGeneratorRequest(
                sourceDir.resolve(testConfig.source()).toAbsolutePath().toString(), ifNode);
        CompletableFuture<?> result = serviceEndpoint.request(getServiceName() + "/diagnostics", request);
        JsonObject response = JsonParser.parseString(TestUtil.getResponseString(result))
                .getAsJsonObject().getAsJsonObject("result");
        Assert.assertFalse(response.has("errorMsg"), "Diagnostics failed: " + response);
        Assert.assertTrue(response.has("flowNode") && response.get("flowNode").isJsonObject(),
                "Diagnostics returned no flow node: " + response);
    }

    @Test
    public void testNewConnectionSavedAfterItsFormGetsTheSameSource() throws IOException {
        // The save reads the connector's types from the init the form's template request loaded. That init sits in a
        // static slot, so other tests' saves may reuse whatever an earlier template request left there; this test
        // fills it right before its own save.
        TestConfig testConfig = gson.fromJson(
                Files.newBufferedReader(configDir.resolve("new_connection-salesforce.json")), TestConfig.class);
        String filePath = sourceDir.resolve(testConfig.source()).toAbsolutePath().toString();
        JsonObject diagram = testConfig.diagram().getAsJsonObject();
        getResponse(new FlowModelNodeTemplateRequest(filePath, LinePosition.from(0, 0),
                diagram.getAsJsonObject("codedata")), getServiceName() + "/getNodeTemplate");
        JsonObject textEdits = getResponseAndCloseFile(new FlowModelSourceGeneratorRequest(filePath,
                diagram.deepCopy()), testConfig.source()).getAsJsonObject("textEdits");

        Map<String, List<TextEdit>> actualTextEdits = gson.fromJson(textEdits, textEditListType);
        Assert.assertEquals(actualTextEdits.keySet().size(), testConfig.output().size());
        actualTextEdits.forEach((path, edits) -> Assert.assertTrue(assertArray("text edits", edits,
                testConfig.output().get(sourceDir.relativize(Paths.get(path)).toString().replace("\\", "/")))));
    }

    @Test(dataProvider = "edited-connection")
    public void testEditedConnectionMakesOnlyChosenLiteralsConfigurable(String config) throws IOException {
        // An edited connection's file is open in the editor, so its project is loaded before the save reads the
        // module's symbols; the form's template request loads it here.
        TestConfig testConfig = gson.fromJson(Files.newBufferedReader(configDir.resolve(config)), TestConfig.class);
        String filePath = sourceDir.resolve(testConfig.source()).toAbsolutePath().toString();
        JsonObject diagram = testConfig.diagram().getAsJsonObject();
        getResponse(new FlowModelNodeTemplateRequest(filePath, LinePosition.from(0, 0),
                diagram.getAsJsonObject("codedata")), getServiceName() + "/getNodeTemplate");
        JsonObject textEdits = getResponseAndCloseFile(new FlowModelSourceGeneratorRequest(filePath,
                diagram.deepCopy()), testConfig.source()).getAsJsonObject("textEdits");

        Map<String, List<TextEdit>> actualTextEdits = gson.fromJson(textEdits, textEditListType);
        Assert.assertEquals(actualTextEdits.keySet().size(), testConfig.output().size(), textEdits.toString());
        actualTextEdits.forEach((path, edits) -> Assert.assertTrue(assertArray("text edits", edits,
                testConfig.output().get(sourceDir.relativize(Paths.get(path)).toString().replace("\\", "/"))),
                textEdits.toString()));
    }

    @DataProvider(name = "edited-connection")
    private Object[][] editedConnections() {
        return new Object[][]{
                {"new_connection-salesforce-edit.json"},
                {"new_connection-salesforce-edit-choices.json"}
        };
    }

    private JsonObject requestWithBlankWorkflow(String config, String workflowKey, String api) throws IOException {
        return requestWithBlankWorkflow(config, workflowKey, null, api);
    }

    private JsonObject requestWithBlankWorkflow(String config, String workflowKey, String otherKey, String api)
            throws IOException {
        TestConfig testConfig = gson.fromJson(Files.newBufferedReader(configDir.resolve(config)), TestConfig.class);
        // A form opened before a workflow is picked has no symbol and an empty dropdown.
        JsonObject diagram = testConfig.diagram().getAsJsonObject().deepCopy();
        diagram.getAsJsonObject("codedata").remove("symbol");
        JsonObject workflow = diagram.getAsJsonObject("properties").getAsJsonObject(workflowKey);
        if (workflow != null) {
            workflow.addProperty("value", "");
        }
        if (otherKey != null) {
            diagram.getAsJsonObject("properties").getAsJsonObject(otherKey).addProperty("value", UNDEFINED_VARIABLE);
        }

        FlowModelSourceGeneratorRequest request = new FlowModelSourceGeneratorRequest(
                sourceDir.resolve(testConfig.source()).toAbsolutePath().toString(), diagram);
        // getResponse fails the test on any error, so the error response is read directly.
        CompletableFuture<?> result = serviceEndpoint.request(getServiceName() + "/" + api, request);
        return JsonParser.parseString(TestUtil.getResponseString(result)).getAsJsonObject().getAsJsonObject("result");
    }

    @Test(dataProvider = "refused-capability")
    public void testRefusedCapabilityIsExplained(String config, String expectedMessage) throws IOException {
        // The form shows the refusal where it happened, instead of a compiler error far from it.
        TestConfig testConfig = gson.fromJson(Files.newBufferedReader(configDir.resolve(config)), TestConfig.class);
        FlowModelSourceGeneratorRequest request = new FlowModelSourceGeneratorRequest(
                sourceDir.resolve(testConfig.source()).toAbsolutePath().toString(), testConfig.diagram());
        CompletableFuture<?> result = serviceEndpoint.request(getServiceName() + "/" + getApiName(), request);
        JsonObject response = JsonParser.parseString(TestUtil.getResponseString(result)).getAsJsonObject()
                .getAsJsonObject("result");
        Assert.assertEquals(response.get("errorMsg").getAsString(), expectedMessage);
    }

    @Test
    public void testConnectionSummaryIsNotSaved() throws IOException {
        TestConfig testConfig = gson.fromJson(Files.newBufferedReader(configDir.resolve("new_connection-covid.json")),
                TestConfig.class);
        JsonObject diagram = testConfig.diagram().getAsJsonObject().deepCopy();
        JsonObject data = new JsonObject();
        data.addProperty("summary", true);
        diagram.getAsJsonObject("codedata").add("data", data);
        FlowModelSourceGeneratorRequest request = new FlowModelSourceGeneratorRequest(
                sourceDir.resolve(testConfig.source()).toAbsolutePath().toString(), diagram);
        CompletableFuture<?> result = serviceEndpoint.request(getServiceName() + "/" + getApiName(), request);
        JsonObject response = JsonParser.parseString(TestUtil.getResponseString(result)).getAsJsonObject()
                .getAsJsonObject("result");
        Assert.assertEquals(response.get("errorMsg").getAsString(),
                "This connection was loaded for display only. Reopen it to edit it.");
    }

    @DataProvider(name = "refused-capability")
    private Object[][] refusedCapabilityConfigs() {
        return new Object[][]{
                {"durable_agent_register_event_keyed_duplicate_to_source.json",
                        "The durable agent 'keyedAgent' already declares 'bill' in 'events'"},
                {"durable_agent_register_event_interpolated_name_to_source.json",
                        "A capability name must be a constant: 'string `order-${id}`' interpolates a value"},
                {"durable_agent_register_event_keyed_rename_duplicate_to_source.json",
                        "The durable agent 'keyedAgent' already declares 'bill' in 'events'"},
                {"durable_agent_register_event_list_commented_to_source.json",
                        "The durable agent's 'events' is written as a list, which ballerina/workflow 0.9.0 and later "
                                + "do not accept, and the designer cannot rewrite its entry "
                                + "'{name: \"note\", request: json // the note body }': declare the field as a "
                                + "mapping keyed by name and try again"},
                {"durable_agent_register_event_list_reference_item_to_source.json",
                        "The durable agent's 'events' is written as a list, which ballerina/workflow 0.9.0 and later "
                                + "do not accept, and the designer cannot rewrite its entry 'sharedEvent': declare the "
                                + "field as a mapping keyed by name and try again"},
                {"durable_agent_register_event_list_constant_name_to_source.json",
                        "The durable agent's 'events' is written as a list, which ballerina/workflow 0.9.0 and later "
                                + "do not accept, and the designer cannot rewrite its entry "
                                + "'{name: EVENT_NAME, request: json}': declare the field as a mapping keyed by name "
                                + "and try again"},
                {"durable_agent_register_event_list_stale_edit_to_source.json",
                        "The durable agent's 'events' changed since the form was opened: reopen the entry and try "
                                + "again"}
        };
    }

    @DataProvider(name = "blank-workflow")
    private Object[][] blankWorkflowConfigs() {
        return new Object[][]{
                {"workflow_run_to_source.json", "workflow", "Select a workflow in the Workflow field"},
                {"send_data_to_source.json", "workflow", "Select a workflow in the Workflow Name field"},
                {"workflow_run_with_id_to_source.json", "workflow", "Select a workflow in the Workflow field"},
                {"workflow_run_with_id_to_source.json", "instanceId", "Enter an id in the Instance ID field"},
                {"child_workflow_run_to_source.json", "workflow", "Select a workflow in the Child Workflow field"},
                {"child_workflow_call_to_source.json", "workflow", "Select a workflow in the Child Workflow field"}
        };
    }

    @DataProvider(name = "blank-workflow-diagnostics")
    private Object[][] blankWorkflowDiagnosticsConfigs() {
        return new Object[][]{
                {"workflow_run_to_source.json", "workflow", "input"},
                {"send_data_to_source.json", "workflow", "workflowId"},
                {"workflow_run_with_id_to_source.json", "workflow", "instanceId"},
                {"child_workflow_run_to_source.json", "workflow", "input"},
                {"child_workflow_call_to_source.json", "workflow", "input"}
        };
    }

    @Test(dataProvider = "refused-connection")
    public void testConfigurableNameClashIsRefused(String connection, String expectedMessage) throws IOException {
        // A configurable's name held by any symbol but a configurable of the field's type refuses the connection.
        TestConfig testConfig = gson.fromJson(
                Files.newBufferedReader(configDir.resolve("new_connection-salesforce.json")), TestConfig.class);
        JsonObject diagram = testConfig.diagram().getAsJsonObject().deepCopy();
        diagram.getAsJsonObject("properties").getAsJsonObject("variable").addProperty("value", connection);
        FlowModelSourceGeneratorRequest request = new FlowModelSourceGeneratorRequest(
                sourceDir.resolve("new_connection-salesforce-clash/connections.bal").toAbsolutePath().toString(),
                diagram);
        CompletableFuture<?> result = serviceEndpoint.request(getServiceName() + "/" + getApiName(), request);
        JsonObject response = JsonParser.parseString(TestUtil.getResponseString(result)).getAsJsonObject()
                .getAsJsonObject("result");
        Assert.assertEquals(response.get("errorMsg").getAsString(), expectedMessage);
        Assert.assertFalse(response.has("textEdits"), "A refused connection still has edits: " + response);
    }

    @DataProvider(name = "refused-connection")
    private Object[][] refusedConnections() {
        String message = "'%sBaseUrl' is already used in this module. Choose another connection name.";
        return new Object[][]{
                {"sfVar", message.formatted("sfVar")},
                {"sfConst", message.formatted("sfConst")},
                {"sfFn", message.formatted("sfFn")},
                {"sfInt", message.formatted("sfInt")},
                {"'sfInt", message.formatted("sfInt")}
        };
    }

    @Test
    public void testReAddedConnectionEditsApplyOneByOne() throws IOException {
        // The extension applies Config.toml's edits one by one, each to the text the one before left.
        TestConfig testConfig = gson.fromJson(
                Files.newBufferedReader(configDir.resolve("new_connection-salesforce-readd.json")), TestConfig.class);
        FlowModelSourceGeneratorRequest request = new FlowModelSourceGeneratorRequest(
                sourceDir.resolve(testConfig.source()).toAbsolutePath().toString(), testConfig.diagram());
        Map<String, List<TextEdit>> textEdits = gson.fromJson(
                getResponseAndCloseFile(request, testConfig.source()).getAsJsonObject("textEdits"), textEditListType);
        Path configToml = Path.of("new_connection-salesforce-readd", "Config.toml");
        String text = Files.readString(sourceDir.resolve(configToml));
        for (TextEdit edit : textEdits.entrySet().stream().filter(entry -> Path.of(entry.getKey()).endsWith(configToml))
                .findFirst().orElseThrow().getValue()) {
            text = apply(text, edit);
        }
        Assert.assertEquals(text.replace("\r\n", "\n"), """
                sfSalesAuthClientId1 = "acme-client"
                sfSalesAuthClientSecret = "s3cret"
                sfSalesBaseUrl = "https://acme.my.salesforce.com"
                sfSalesAuthClientId = "old-client"

                [wso2.sfdemo]
                sfSalesAuthTokenUrl = "https://acme.my.salesforce.com/services/oauth2/token"
                """);
    }

    private static String apply(String text, TextEdit edit) {
        return text.substring(0, offset(text, edit.getRange().getStart())) + edit.getNewText()
                + text.substring(offset(text, edit.getRange().getEnd()));
    }

    private static int offset(String text, Position position) {
        int offset = 0;
        for (int line = 0; line < position.getLine(); line++) {
            offset = text.indexOf('\n', offset) + 1;
        }
        return offset + position.getCharacter();
    }

    @AfterClass
    void cleanFiles() {
        FileSystemUtils.deleteCreatedFiles();
    }

    @Override
    protected String getResourceDir() {
        return "to_source";
    }

    @Override
    protected Class<? extends AbstractLSTest> clazz() {
        return SourceGeneratorTest.class;
    }

    @Override
    protected String getApiName() {
        return "getSourceCode";
    }

    @Override
    protected String[] skipList() {
        //TODO: The tests are failing in Windows: https://github.com/ballerina-platform/ballerina-lang/issues/42932
        return new String[]{
                "resource_action_call-http-get6.json",
                "resource_action_call-http-post5.json",
                // Edited connections: covered by testEditedConnectionMakesOnlyChosenLiteralsConfigurable, which loads
                // the project first, as the open editor does
                "new_connection-salesforce-edit.json",
                "new_connection-salesforce-edit-choices.json",
                // Refusals: covered by testRefusedCapabilityIsExplained, no text edits to compare
                "durable_agent_register_event_keyed_duplicate_to_source.json",
                "durable_agent_register_event_interpolated_name_to_source.json",
                "durable_agent_register_event_keyed_rename_duplicate_to_source.json",
                "durable_agent_register_event_list_commented_to_source.json",
                "durable_agent_register_event_list_reference_item_to_source.json",
                "durable_agent_register_event_list_constant_name_to_source.json",
                "durable_agent_register_event_list_stale_edit_to_source.json",
                // The following nodes are deprecated
                "data_mapper1.json",
                "data_mapper2.json",
                "data_mapper-main.json",
                "data_mapper-service.json"
        };
    }

    /**
     * Represents the test configuration for the source generator test.
     *
     * @param source      The source file name
     * @param description The description of the test
     * @param diagram     The diagram to generate the source code
     * @param output      The expected output source code
     */
    private record TestConfig(String source, String description, JsonElement diagram,
                              Map<String, List<TextEdit>> output) {

        public String description() {
            return description == null ? "" : description;
        }
    }
}
